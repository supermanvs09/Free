// Package common: the read-only Genome ClickHouse reader shared by every
// endpoint that needs event data. Its table is configurable (default
// log_events), and its schema is the monitoring pipeline's event schema.
package common

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"sort"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	ch "github.com/ClickHouse/clickhouse-go/v2"
	"github.com/ClickHouse/clickhouse-go/v2/lib/driver"

	chclient "nhi-backend-api/internal/platform/clickhouse"
)

var defaultMonitoringEvents atomic.Pointer[MonitoringEvents]

// DefaultMonitoringEvents returns the process-wide Genome ClickHouse reader
// registered during server wiring (nil when ClickHouse is not configured).
func DefaultMonitoringEvents() *MonitoringEvents {
	return defaultMonitoringEvents.Load()
}

// SetDefaultMonitoringEvents registers a process-wide Genome ClickHouse reader
// when none has been registered yet.
func SetDefaultMonitoringEvents(e *MonitoringEvents) {
	if e != nil && e.conn != nil {
		defaultMonitoringEvents.Store(e)
	}
}

// MonitoringEvents reads the configured Genome ClickHouse table for the
// genome endpoints. Read-only.
type MonitoringEvents struct {
	conn    driver.Conn
	table   string // quoted configured `database`.`table`
	name    string // the bare table name, for per-tenant databases
	client  *chclient.Client
	timeout time.Duration
}

type AlertRiskEvent struct {
	EventID           string
	RiskStatus        string
	EventRiskSeverity string
	Region            string
}

// tbl is the table for this request's tenant: `<tenant>_clickhouse`.`table`
// when the monitoring ClickHouse is configured per tenant, else the fixed one.
func (e *MonitoringEvents) tbl(ctx context.Context) string {
	if e.client != nil {
		if db := e.client.Database(ctx); db != "" {
			return "`" + db + "`.`" + e.name + "`"
		}
	}
	return e.table
}

// MonitoringEventsTable is the default Genome event table name.
const MonitoringEventsTable = "log_events"

// ErrMonitoringEventsNotConfigured is returned by every reader when
// ClickHouse is not configured or unreachable at start-up.
var ErrMonitoringEventsNotConfigured = errors.New("clickhouse is not configured")

var (
	ErrEventsTableMissing   = errors.New("monitoring clickhouse table is not available")
	ErrEventsSchemaMismatch = errors.New("monitoring clickhouse table schema does not match the API")
	ErrEventsAccessDenied   = errors.New("monitoring clickhouse access denied")
	ErrEventsTimeout        = errors.New("monitoring clickhouse query timed out")
)

func wrapEventsErr(ctx context.Context, op string, err error) error {
	if err == nil {
		return nil
	}
	if ctxErr := ctx.Err(); ctxErr != nil {
		if errors.Is(ctxErr, context.DeadlineExceeded) {
			return fmt.Errorf("%s: %w: %w", op, ErrEventsTimeout, ctxErr)
		}
		return fmt.Errorf("%s: %w", op, ctxErr)
	}
	if errors.Is(err, context.DeadlineExceeded) {
		return fmt.Errorf("%s: %w: %w", op, ErrEventsTimeout, err)
	}
	var chErr *ch.Exception
	if errors.As(err, &chErr) {
		switch chErr.Code {
		case 60, 81:
			return fmt.Errorf("%s: %w: %w", op, ErrEventsTableMissing, err)
		case 16, 47, 43, 53:
			return fmt.Errorf("%s: %w: %w", op, ErrEventsSchemaMismatch, err)
		case 192, 193, 194, 497, 516:
			return fmt.Errorf("%s: %w: %w", op, ErrEventsAccessDenied, err)
		case 159, 209:
			return fmt.Errorf("%s: %w: %w", op, ErrEventsTimeout, err)
		}
	}
	return fmt.Errorf("%s: %w", op, err)
}

// NewMonitoringEvents wraps the backend's ClickHouse client.
func NewMonitoringEvents(client *chclient.Client, database, tableName string) *MonitoringEvents {
	if client == nil {
		return nil
	}
	tableName = strings.TrimSpace(tableName)
	if tableName == "" {
		tableName = MonitoringEventsTable
	}
	table := "`" + tableName + "`"
	if database != "" {
		table = "`" + database + "`." + table
	}
	e := &MonitoringEvents{
		conn:    client.Conn(),
		table:   table,
		name:    tableName,
		client:  client,
		timeout: client.Timeout(),
	}
	SetDefaultMonitoringEvents(e)
	return e
}

// NewMonitoringEventsWithConn builds a MonitoringEvents reader directly from a
// driver.Conn (used by summarycommon so both packages share the same cache and
// GenomeWorkloadFacts engine).
func NewMonitoringEventsWithConn(conn driver.Conn, database, tableName string, timeout time.Duration, client *chclient.Client) *MonitoringEvents {
	if conn == nil {
		return nil
	}
	tableName = strings.TrimSpace(tableName)
	if tableName == "" {
		tableName = MonitoringEventsTable
	}
	table := "`" + tableName + "`"
	if database != "" {
		table = "`" + database + "`." + table
	}
	if timeout <= 0 {
		timeout = 5 * time.Second
	}
	e := &MonitoringEvents{
		conn:    conn,
		table:   table,
		name:    tableName,
		client:  client,
		timeout: timeout,
	}
	if DefaultMonitoringEvents() == nil {
		SetDefaultMonitoringEvents(e)
	}
	return e
}

// Enabled reports whether the event table can be queried. Safe on nil.
func (e *MonitoringEvents) Enabled() bool { return e != nil && e.conn != nil }

// Table is the schema-qualified table the readers query.
func (e *MonitoringEvents) Table() string {
	if e == nil {
		return ""
	}
	return e.table
}

func (e *MonitoringEvents) queryContext(ctx context.Context) (context.Context, context.CancelFunc) {
	return context.WithTimeout(ctx, e.timeout)
}

func identityWindowSQL(sourceType, identityName string) string {
	return ` source_type = {source_type:String}
	  AND ` + GenomeIdentityEquals(sourceType, identityName) + `
	  AND event_time >= {from:DateTime64(3)}
	  AND event_time < {to:DateTime64(3)} `
}

func identityWindowArgs(sourceType, identityName string, from, to time.Time) []any {
	return []any{
		ch.Named("source_type", sourceType),
		ch.Named("identity_name", identityName),
		ch.DateNamed("from", from.UTC(), ch.MilliSeconds),
		ch.DateNamed("to", to.UTC(), ch.MilliSeconds),
	}
}

// ---------------------------------------------------------------------------
// Shared cached GenomeWorkloadFacts
// ---------------------------------------------------------------------------

// GenomeWorkloadFacts reads cached ClickHouse workload metadata (task_id,
// instance_profile_arn, instance_arn, display_name, event identity names,
// last_seen) for the given accounts and baseline keys.
func (e *MonitoringEvents) GenomeWorkloadFacts(
	ctx context.Context,
	accounts []string,
	keys []MonitoringKey,
) (map[MonitoringKey]GenomeWorkloadFact, error) {
	if !e.Enabled() {
		return nil, ErrMonitoringEventsNotConfigured
	}
	return ReadGenomeWorkloadFactsCached(ctx, e.conn, e.tbl(ctx), e.timeout, accounts, keys)
}

// WorkloadFacts preserves backwards compatibility for any caller expecting
// chclient.WorkloadFacts while routing through the cached GenomeWorkloadFacts
// reader (no has(), no request_parameters).
func (e *MonitoringEvents) WorkloadFacts(ctx context.Context, accounts []string, keys []MonitoringKey) (map[MonitoringKey]chclient.WorkloadFacts, error) {
	facts, err := e.GenomeWorkloadFacts(ctx, accounts, keys)
	if err != nil {
		return nil, err
	}
	out := make(map[MonitoringKey]chclient.WorkloadFacts, len(facts))
	for k, f := range facts {
		out[k] = chclient.WorkloadFacts{
			SourceType:    f.SourceType,
			Key:           f.Key,
			IdentityNames: append([]string(nil), f.IdentityNames...),
			LastSeen:      f.LastSeen,
			DisplayName:   f.DisplayName,
			ServiceName:   f.ServiceName,
			ClusterName:   f.ClusterName,
		}
	}
	return out, nil
}

// ---------------------------------------------------------------------------
// Totals and the alert event join
// ---------------------------------------------------------------------------

// TotalCalls returns unique call count for the identity inside [from, to)
// using HyperLogLog++ uniqCombined64(event_id).
func (e *MonitoringEvents) TotalCalls(ctx context.Context, sourceType, identityName string, from, to time.Time) (uint64, error) {
	if !e.Enabled() {
		return 0, ErrMonitoringEventsNotConfigured
	}
	q := `SELECT uniqCombined64(event_id) FROM ` + e.tbl(ctx) + ` WHERE` + identityWindowSQL(sourceType, identityName)
	ctx, cancel := e.queryContext(ctx)
	defer cancel()
	var total uint64
	if err := e.conn.QueryRow(ctx, q, identityWindowArgs(sourceType, identityName, from, to)...).Scan(&total); err != nil {
		return 0, wrapEventsErr(ctx, "Genome ClickHouse events total calls", err)
	}
	return total, nil
}

// AlertEventRow is the log_events row of one alerts.event_id — the columns
// the anomaly endpoints use. request_parameters is never read.
type AlertEventRow struct {
	EventID              string
	EventTime            time.Time
	SourceType           string
	IdentityName         string
	AccountID            string
	Region               string
	SourceIP             string
	UserAgent            string
	EventSource          string
	EventName            string
	RequestID            string
	RequestParameters    string
	ResourceARNs         string
	RoleARN              string
	ProvenanceConfidence uint8
	EventRiskScore       *uint8
	EventRiskSeverity    string
	RiskStatus           string
	RiskReasonsJSON      string
	RiskComponentsJSON   string
}

func (e *MonitoringEvents) AlertRiskEvents(
	ctx context.Context,
	eventIDs []string,
) (map[string]AlertRiskEvent, error) {
	return e.AlertRiskEventsForAccounts(ctx, nil, eventIDs)
}

func (e *MonitoringEvents) AlertRiskEventsForAccount(
	ctx context.Context,
	accountID string,
	eventIDs []string,
) (map[string]AlertRiskEvent, error) {
	return e.AlertRiskEventsForAccountSince(ctx, accountID, eventIDs, nil)
}

// AlertRiskEventsForAccountSince narrows event_id lookup by event_time >= since
// first (pruning historical monthly partitions on PARTITION BY toYYYYMM(event_time)),
// and falls back to event_time < since only for any missing event_ids.
func (e *MonitoringEvents) AlertRiskEventsForAccountSince(
	ctx context.Context,
	accountID string,
	eventIDs []string,
	since *time.Time,
) (map[string]AlertRiskEvent, error) {
	var accts []string
	if strings.TrimSpace(accountID) != "" {
		accts = []string{strings.TrimSpace(accountID)}
	}
	return e.AlertRiskEventsForAccountsSince(ctx, accts, eventIDs, since)
}

func (e *MonitoringEvents) AlertRiskEventsForAccounts(
	ctx context.Context,
	accounts []string,
	eventIDs []string,
) (map[string]AlertRiskEvent, error) {
	return e.AlertRiskEventsForAccountsSince(ctx, accounts, eventIDs, nil)
}

type cachedAlertRiskEntry struct {
	ev      AlertRiskEvent
	present bool
	exp     time.Time
}

const (
	alertRiskCacheMaxEntries = 65536
	alertRiskPositiveTTL     = 30 * time.Minute
	alertRiskNegativeTTL     = 2 * time.Minute
	alertRiskArchiveTimeout  = 5 * time.Second
)

var (
	alertRiskCacheMu sync.RWMutex
	alertRiskCache   = make(map[string]cachedAlertRiskEntry, 4096)
)

func alertRiskScopePrefix(table string, accounts []string) string {
	if len(accounts) == 0 {
		return table + "|*|"
	}
	if len(accounts) == 1 {
		return table + "|" + accounts[0] + "|"
	}
	cp := append([]string(nil), accounts...)
	sort.Strings(cp)
	return table + "|" + strings.Join(cp, ",") + "|"
}

func (e *MonitoringEvents) AlertRiskEventsForAccountsSince(
	ctx context.Context,
	accounts []string,
	eventIDs []string,
	since *time.Time,
) (map[string]AlertRiskEvent, error) {
	out := make(map[string]AlertRiskEvent, len(eventIDs))
	if len(eventIDs) == 0 || !e.Enabled() {
		return out, nil
	}

	prefix := alertRiskScopePrefix(e.table, accounts)
	now := time.Now()
	unchecked := make([]string, 0, len(eventIDs))
	seen := make(map[string]struct{}, len(eventIDs))

	alertRiskCacheMu.RLock()
	for _, rawID := range eventIDs {
		id := strings.TrimSpace(rawID)
		if id == "" {
			continue
		}
		if _, dup := seen[id]; dup {
			continue
		}
		seen[id] = struct{}{}
		if entry, ok := alertRiskCache[prefix+id]; ok && now.Before(entry.exp) {
			if entry.present {
				out[id] = entry.ev
			}
			continue
		}
		unchecked = append(unchecked, id)
	}
	alertRiskCacheMu.RUnlock()

	if len(unchecked) == 0 {
		return out, nil
	}

	fetched := make(map[string]AlertRiskEvent, len(unchecked))
	if since == nil || since.IsZero() {
		res, err := e.queryAlertRiskEventsWindow(ctx, accounts, unchecked, nil, nil)
		if err != nil {
			return nil, err
		}
		for k, v := range res {
			fetched[k] = v
		}
	} else {
		// Partition-pruned primary-key lookup: log_events PRIMARY KEY is
		// (account_id, event_id), and [since, now) covers the alert window plus
		// lookback without triggering multi-year archive scans when synthetic or
		// purged alert event_ids are absent from ClickHouse.
		t := since.UTC()
		recent, err := e.queryAlertRiskEventsWindow(ctx, accounts, unchecked, &t, nil)
		if err != nil {
			return nil, err
		}
		for k, v := range recent {
			fetched[k] = v
		}
	}

	posExp := now.Add(alertRiskPositiveTTL)
	negExp := now.Add(alertRiskNegativeTTL)
	alertRiskCacheMu.Lock()
	if len(alertRiskCache)+len(unchecked) > alertRiskCacheMaxEntries {
		for k, v := range alertRiskCache {
			if !now.Before(v.exp) {
				delete(alertRiskCache, k)
			}
		}
		if len(alertRiskCache)+len(unchecked) > alertRiskCacheMaxEntries {
			alertRiskCache = make(map[string]cachedAlertRiskEntry, 4096)
		}
	}
	for _, id := range unchecked {
		if ev, ok := fetched[id]; ok {
			out[id] = ev
			alertRiskCache[prefix+id] = cachedAlertRiskEntry{ev: ev, present: true, exp: posExp}
		} else {
			alertRiskCache[prefix+id] = cachedAlertRiskEntry{present: false, exp: negExp}
		}
	}
	alertRiskCacheMu.Unlock()

	return out, nil
}

func (e *MonitoringEvents) queryAlertRiskEventsWindow(
	ctx context.Context,
	accounts []string,
	eventIDs []string,
	from *time.Time,
	before *time.Time,
) (map[string]AlertRiskEvent, error) {
	out := make(map[string]AlertRiskEvent, len(eventIDs))
	queryCtx, cancel := e.queryContext(ctx)
	defer cancel()

	where := `event_id IN {event_ids:Array(String)}`
	args := []any{ch.Named("event_ids", eventIDs)}
	if len(accounts) > 0 {
		where += ` AND account_id IN {accounts:Array(String)}`
		args = append(args, ch.Named("accounts", accounts))
	}
	if from != nil {
		where += ` AND event_time >= {from_time:DateTime64(3)}`
		args = append(args, ch.DateNamed("from_time", from.UTC(), ch.MilliSeconds))
	}
	if before != nil {
		where += ` AND event_time < {before_time:DateTime64(3)}`
		args = append(args, ch.DateNamed("before_time", before.UTC(), ch.MilliSeconds))
	}

	query := `
		SELECT
			event_id,
			toString(risk_status) AS ev_risk_status,
			toString(event_risk_severity) AS ev_risk_severity,
			toString(region) AS ev_region
		FROM ` + e.tbl(queryCtx) + `
		WHERE ` + where + `
		ORDER BY ingested_at DESC, event_time DESC
		LIMIT 1 BY event_id
	`

	rows, err := e.conn.Query(queryCtx, query, args...)
	if err != nil {
		return nil, wrapEventsErr(queryCtx, "Genome ClickHouse alert risk events", err)
	}
	defer rows.Close()

	for rows.Next() {
		var event AlertRiskEvent
		if err := rows.Scan(
			&event.EventID,
			&event.RiskStatus,
			&event.EventRiskSeverity,
			&event.Region,
		); err != nil {
			return nil, wrapEventsErr(queryCtx, "Genome ClickHouse alert risk events", err)
		}
		event.EventID = strings.TrimSpace(event.EventID)
		event.RiskStatus = strings.TrimSpace(event.RiskStatus)
		event.EventRiskSeverity = strings.TrimSpace(event.EventRiskSeverity)
		event.Region = strings.TrimSpace(event.Region)
		if event.EventID != "" {
			out[event.EventID] = event
		}
	}
	if err := rows.Err(); err != nil {
		return nil, wrapEventsErr(queryCtx, "Genome ClickHouse alert risk events", err)
	}
	return out, nil
}

// EventsByID reads the latest version of every requested event_id in ONE query
// using primary-key pruning (event_id IN {event_ids}) and LIMIT 1 BY event_id
// deduplication without FINAL, argMax(tuple(...)), or request_parameters.
func (e *MonitoringEvents) EventsByID(
	ctx context.Context,
	eventIDs []string,
) (map[string]AlertEventRow, error) {
	return e.EventsByIDForAccounts(ctx, nil, eventIDs)
}

// EventsByIDForAccounts is EventsByID additionally narrowed by account_id IN {accounts}.
func (e *MonitoringEvents) EventsByIDForAccounts(
	ctx context.Context,
	accounts []string,
	eventIDs []string,
) (map[string]AlertEventRow, error) {
	return e.EventsByIDForAccountsSince(ctx, accounts, eventIDs, nil)
}

// EventsByIDForAccountsSince narrows primary-key event_id lookup by
// event_time >= since first (pruning historical monthly partitions) and falls
// back to event_time < since only for any missing event_ids.
func (e *MonitoringEvents) EventsByIDForAccountsSince(
	ctx context.Context,
	accounts []string,
	eventIDs []string,
	since *time.Time,
) (map[string]AlertEventRow, error) {
	if !e.Enabled() {
		return nil, ErrMonitoringEventsNotConfigured
	}
	out := make(map[string]AlertEventRow, len(eventIDs))
	if len(eventIDs) == 0 {
		return out, nil
	}
	if since == nil || since.IsZero() {
		return e.queryEventsByIDWindow(ctx, accounts, eventIDs, nil, nil)
	}

	t := since.UTC()
	recent, err := e.queryEventsByIDWindow(ctx, accounts, eventIDs, &t, nil)
	if err != nil {
		return nil, err
	}
	for k, v := range recent {
		out[k] = v
	}

	missing := missingEventIDs(eventIDs, out)
	if len(missing) == 0 {
		return out, nil
	}

	older, err := e.queryEventsByIDWindow(ctx, accounts, missing, nil, &t)
	if err != nil {
		if len(out) > 0 {
			return out, nil
		}
		return nil, err
	}
	for k, v := range older {
		out[k] = v
	}
	return out, nil
}

func missingEventIDs[V any](requested []string, found map[string]V) []string {
	var missing []string
	seen := make(map[string]struct{}, len(requested))
	for _, raw := range requested {
		id := strings.TrimSpace(raw)
		if id == "" {
			continue
		}
		if _, dup := seen[id]; dup {
			continue
		}
		seen[id] = struct{}{}
		if _, ok := found[id]; !ok {
			missing = append(missing, id)
		}
	}
	return missing
}

func (e *MonitoringEvents) queryEventsByIDWindow(
	ctx context.Context,
	accounts []string,
	eventIDs []string,
	from *time.Time,
	before *time.Time,
) (map[string]AlertEventRow, error) {
	out := make(map[string]AlertEventRow, len(eventIDs))
	where := `event_id IN {event_ids:Array(String)}`
	args := []any{ch.Named("event_ids", eventIDs)}
	if len(accounts) > 0 {
		where += ` AND account_id IN {accounts:Array(String)}`
		args = append(args, ch.Named("accounts", accounts))
	}
	if from != nil {
		where += ` AND event_time >= {from_time:DateTime64(3)}`
		args = append(args, ch.DateNamed("from_time", from.UTC(), ch.MilliSeconds))
	}
	if before != nil {
		where += ` AND event_time < {before_time:DateTime64(3)}`
		args = append(args, ch.DateNamed("before_time", before.UTC(), ch.MilliSeconds))
	}

	q := `
		SELECT
			event_id,
			event_time,
			toString(source_type) AS ev_source_type,
			identity_name,
			account_id,
			toString(region) AS ev_region,
			source_ip,
			user_agent,
			toString(event_source) AS ev_source,
			toString(event_name) AS ev_name,
			request_id,
			resource_arns,
			role_arn,
			provenance_confidence,
			event_risk_score,
			toString(event_risk_severity) AS ev_risk_severity,
			toString(risk_status) AS ev_risk_status,
			risk_reasons_json,
			risk_components_json
		FROM ` + e.tbl(ctx) + `
		WHERE ` + where + `
		ORDER BY ingested_at DESC, event_time DESC
		LIMIT 1 BY event_id
	`

	queryCtx, cancel := e.queryContext(ctx)
	defer cancel()

	rows, err := e.conn.Query(queryCtx, q, args...)
	if err != nil {
		return nil, wrapEventsErr(queryCtx, "Genome ClickHouse events by id", err)
	}
	defer rows.Close()

	for rows.Next() {
		var row AlertEventRow
		if err := rows.Scan(
			&row.EventID,
			&row.EventTime,
			&row.SourceType,
			&row.IdentityName,
			&row.AccountID,
			&row.Region,
			&row.SourceIP,
			&row.UserAgent,
			&row.EventSource,
			&row.EventName,
			&row.RequestID,
			&row.ResourceARNs,
			&row.RoleARN,
			&row.ProvenanceConfidence,
			&row.EventRiskScore,
			&row.EventRiskSeverity,
			&row.RiskStatus,
			&row.RiskReasonsJSON,
			&row.RiskComponentsJSON,
		); err != nil {
			return nil, wrapEventsErr(queryCtx, "Genome ClickHouse events by id", err)
		}
		row.EventTime = row.EventTime.UTC()
		out[row.EventID] = row
	}
	if err := rows.Err(); err != nil {
		return nil, wrapEventsErr(queryCtx, "Genome ClickHouse events by id", err)
	}
	return out, nil
}

// ---------------------------------------------------------------------------
// Dashboard fleet volume
// ---------------------------------------------------------------------------

// IdentityVolumePoint is one call-volume bucket.
type IdentityVolumePoint struct {
	Bucket time.Time
	Calls  uint64
}

// FleetVolumeFilter narrows the dashboard activity call-volume series.
type FleetVolumeFilter struct {
	Accounts   []string
	Regions    []string
	Keys       []MonitoringKey
	SourceType string
	AccountID  string
	Region     string
}

var sharedFleetVolumeCache = NewSWRCache[[]IdentityVolumePoint](
	128,
	60*time.Second,
	10*time.Minute,
)

func buildFleetVolumeCacheKey(e *MonitoringEvents, tbl string, f FleetVolumeFilter, from, to time.Time) string {
	fStamp, tStamp := from.UTC().UnixNano(), to.UTC().UnixNano()
	diff := time.Since(to.UTC())
	if diff < 0 {
		diff = -diff
	}
	if diff < 2*time.Minute {
		fStamp = from.UTC().Truncate(30 * time.Second).UnixNano()
		tStamp = to.UTC().Truncate(30 * time.Second).UnixNano()
	}
	h := sha256.New()
	fmt.Fprintf(h, "fleet_vol|%p|%s|%d|%d|%s|%s|%s|", e, tbl, fStamp, tStamp, f.SourceType, f.AccountID, f.Region)
	for _, a := range cleanSortedStrings(f.Accounts) {
		h.Write([]byte(a))
		h.Write([]byte{1})
	}
	h.Write([]byte{0})
	for _, r := range cleanSortedStrings(f.Regions) {
		h.Write([]byte(r))
		h.Write([]byte{1})
	}
	h.Write([]byte{0})
	for _, k := range normalizeMonitoringKeys(f.Keys) {
		h.Write([]byte(k.SourceType))
		h.Write([]byte{2})
		h.Write([]byte(k.IdentityName))
		h.Write([]byte{1})
	}
	return hex.EncodeToString(h.Sum(nil))
}

// FleetVolume returns unique call counts per toStartOfDay(event_time) inside
// [from, to), backed by SWR caching.
func (e *MonitoringEvents) FleetVolume(ctx context.Context, f FleetVolumeFilter, from, to time.Time) ([]IdentityVolumePoint, error) {
	if !e.Enabled() {
		return nil, ErrMonitoringEventsNotConfigured
	}
	if len(f.Accounts) == 0 || len(f.Regions) == 0 {
		return []IdentityVolumePoint{}, nil
	}
	baseTbl := e.tbl(ctx)
	cacheKey := buildFleetVolumeCacheKey(e, baseTbl, f, from, to)
	cached, err := sharedFleetVolumeCache.GetOrLoad(ctx, cacheKey, func(loadCtx context.Context) ([]IdentityVolumePoint, error) {
		return e.queryFleetVolumeUncached(loadCtx, baseTbl, f, from, to)
	})
	if err != nil {
		return nil, err
	}
	cp := make([]IdentityVolumePoint, len(cached))
	copy(cp, cached)
	return cp, nil
}

func (e *MonitoringEvents) queryFleetVolumeUncached(ctx context.Context, baseTbl string, f FleetVolumeFilter, from, to time.Time) ([]IdentityVolumePoint, error) {
	out := []IdentityVolumePoint{}
	where := ` event_time >= {from:DateTime64(3)}
	  AND event_time < {to:DateTime64(3)}
	  AND account_id IN {accounts:Array(String)}
	  AND region IN {regions:Array(String)}`
	args := []any{
		ch.DateNamed("from", from.UTC(), ch.MilliSeconds),
		ch.DateNamed("to", to.UTC(), ch.MilliSeconds),
		ch.Named("accounts", f.Accounts),
		ch.Named("regions", f.Regions),
	}
	if len(f.Keys) > 0 {
		var ecsNames []string
		var nonECSTypes []string
		var nonECSNames []string
		ecsSeen := make(map[string]struct{}, len(f.Keys))
		nonECSTypeSeen := make(map[string]struct{}, 8)
		nonECSNameSeen := make(map[string]struct{}, len(f.Keys))
		for _, k := range f.Keys {
			st := strings.TrimSpace(k.SourceType)
			nm := strings.TrimSpace(k.IdentityName)
			if st == "" || nm == "" {
				continue
			}
			if st == "ECS" {
				if _, ok := ecsSeen[nm]; !ok {
					ecsSeen[nm] = struct{}{}
					ecsNames = append(ecsNames, nm)
				}
			} else {
				if _, ok := nonECSTypeSeen[st]; !ok {
					nonECSTypeSeen[st] = struct{}{}
					nonECSTypes = append(nonECSTypes, st)
				}
				if _, ok := nonECSNameSeen[nm]; !ok {
					nonECSNameSeen[nm] = struct{}{}
					nonECSNames = append(nonECSNames, nm)
				}
			}
		}
		if len(ecsNames) == 0 && len(nonECSNames) == 0 {
			return out, nil
		}
		var branches []string
		if len(ecsNames) > 0 {
			branches = append(branches, `(source_type = 'ECS' AND workload_key IN {fv_ecs_names:Array(String)})`)
			args = append(args, ch.Named("fv_ecs_names", ecsNames))
		}
		if len(nonECSNames) > 0 {
			branches = append(branches, `(source_type IN {fv_non_ecs_types:Array(String)} AND (identity_name IN {fv_non_ecs_names:Array(String)} OR workload_key IN {fv_non_ecs_names:Array(String)} OR instance_arn IN {fv_non_ecs_names:Array(String)} OR instance_profile_arn IN {fv_non_ecs_names:Array(String)}))`)
			args = append(args, ch.Named("fv_non_ecs_types", nonECSTypes), ch.Named("fv_non_ecs_names", nonECSNames))
		}
		if len(branches) == 1 {
			where += ` AND ` + branches[0]
		} else {
			where += ` AND (` + strings.Join(branches, ` OR `) + `)`
		}
	}
	if f.SourceType != "" {
		where += ` AND source_type = {source_type:String}`
		args = append(args, ch.Named("source_type", f.SourceType))
	}
	if f.AccountID != "" {
		where += ` AND account_id = {account_id:String}`
		args = append(args, ch.Named("account_id", f.AccountID))
	}
	if f.Region != "" {
		where += ` AND region = {region:String}`
		args = append(args, ch.Named("region", f.Region))
	}
	q := `SELECT toStartOfDay(event_time, 'UTC') AS bucket, uniqCombined64(event_id) AS calls
	      FROM ` + baseTbl + `
	      WHERE` + where + `
	      GROUP BY bucket
	      ORDER BY bucket`
	ctx, cancel := e.queryContext(ctx)
	defer cancel()
	rows, err := e.conn.Query(ctx, q, args...)
	if err != nil {
		return nil, wrapEventsErr(ctx, "Genome ClickHouse events fleet volume", err)
	}
	defer rows.Close()
	for rows.Next() {
		var p IdentityVolumePoint
		if err := rows.Scan(&p.Bucket, &p.Calls); err != nil {
			return nil, wrapEventsErr(ctx, "Genome ClickHouse events fleet volume", err)
		}
		p.Bucket = p.Bucket.UTC()
		out = append(out, p)
	}
	if err := rows.Err(); err != nil {
		return nil, wrapEventsErr(ctx, "Genome ClickHouse events fleet volume", err)
	}
	return out, nil
}

// ---------------------------------------------------------------------------
// Identity list / summary: last_seen
// ---------------------------------------------------------------------------

func (e *MonitoringEvents) LastSeenByIdentity(ctx context.Context, keys []MonitoringKey) (map[MonitoringKey]time.Time, error) {
	if !e.Enabled() {
		return nil, ErrMonitoringEventsNotConfigured
	}
	out := map[MonitoringKey]time.Time{}
	if len(keys) == 0 {
		return out, nil
	}
	cutoff := time.Now().UTC().Add(-35 * 24 * time.Hour)
	hot, err := e.queryLastSeenByIdentityWindow(ctx, keys, &cutoff, nil)
	if err != nil {
		return nil, err
	}
	for k, t := range hot {
		out[k] = t
	}

	var missing []MonitoringKey
	for _, k := range keys {
		if _, ok := out[k]; !ok {
			missing = append(missing, k)
		}
	}
	if len(missing) == 0 {
		return out, nil
	}

	cold, err := e.queryLastSeenByIdentityWindow(ctx, missing, nil, &cutoff)
	if err != nil {
		if len(out) > 0 {
			return out, nil
		}
		return nil, err
	}
	for k, t := range cold {
		if cur, ok := out[k]; !ok || t.After(cur) {
			out[k] = t
		}
	}
	return out, nil
}

func (e *MonitoringEvents) queryLastSeenByIdentityWindow(
	ctx context.Context,
	keys []MonitoringKey,
	from *time.Time,
	before *time.Time,
) (map[MonitoringKey]time.Time, error) {
	out := map[MonitoringKey]time.Time{}
	clause, args := KeyFilterClause(keys)
	if len(args) == 0 {
		return out, nil
	}
	where := clause
	if from != nil {
		where += ` AND event_time >= {ls_from:DateTime64(3)}`
		args = append(args, ch.DateNamed("ls_from", from.UTC(), ch.MilliSeconds))
	}
	if before != nil {
		where += ` AND event_time < {ls_before:DateTime64(3)}`
		args = append(args, ch.DateNamed("ls_before", before.UTC(), ch.MilliSeconds))
	}
	q := `SELECT toString(source_type) AS src, ` + GenomeEventIdentityExpr + ` AS ident, max(event_time) AS last_ev
	      FROM ` + e.tbl(ctx) + `
	      WHERE ` + where + `
	      GROUP BY src, ident`
	qCtx, cancel := e.queryContext(ctx)
	defer cancel()
	rows, err := e.conn.Query(qCtx, q, args...)
	if err != nil {
		return nil, wrapEventsErr(qCtx, "Genome ClickHouse events last seen by identity", err)
	}
	defer rows.Close()
	want := KeySet(keys)
	for rows.Next() {
		var (
			k    MonitoringKey
			last time.Time
		)
		if err := rows.Scan(&k.SourceType, &k.IdentityName, &last); err != nil {
			return nil, wrapEventsErr(qCtx, "Genome ClickHouse events last seen by identity", err)
		}
		if _, ok := want[k]; ok {
			out[k] = last.UTC()
		}
	}
	if err := rows.Err(); err != nil {
		return nil, wrapEventsErr(qCtx, "Genome ClickHouse events last seen by identity", err)
	}
	return out, nil
}

func (e *MonitoringEvents) LastSeen(ctx context.Context, sourceType, identityName string) (*time.Time, error) {
	if !e.Enabled() {
		return nil, ErrMonitoringEventsNotConfigured
	}
	cutoff := time.Now().UTC().Add(-35 * 24 * time.Hour)
	baseWhere := `source_type = {source_type:String} AND ` + GenomeIdentityEquals(sourceType, identityName)

	hotQ := `SELECT maxOrNull(event_time)
	      FROM ` + e.tbl(ctx) + `
	      WHERE ` + baseWhere + `
	        AND event_time >= {cutoff:DateTime64(3)}`
	hotCtx, hotCancel := e.queryContext(ctx)
	defer hotCancel()
	var last *time.Time
	if err := e.conn.QueryRow(
		hotCtx,
		hotQ,
		ch.Named("source_type", sourceType),
		ch.Named("identity_name", identityName),
		ch.DateNamed("cutoff", cutoff, ch.MilliSeconds),
	).Scan(&last); err != nil {
		return nil, wrapEventsErr(hotCtx, "Genome ClickHouse events last seen", err)
	}
	if last != nil && !last.IsZero() && last.Year() > 1970 {
		t := last.UTC()
		return &t, nil
	}

	coldQ := `SELECT maxOrNull(event_time)
	      FROM ` + e.tbl(ctx) + `
	      WHERE ` + baseWhere + `
	        AND event_time < {cutoff:DateTime64(3)}`
	coldCtx, coldCancel := e.queryContext(ctx)
	defer coldCancel()
	if err := e.conn.QueryRow(
		coldCtx,
		coldQ,
		ch.Named("source_type", sourceType),
		ch.Named("identity_name", identityName),
		ch.DateNamed("cutoff", cutoff, ch.MilliSeconds),
	).Scan(&last); err != nil {
		return nil, wrapEventsErr(coldCtx, "Genome ClickHouse events last seen", err)
	}
	if last == nil || last.IsZero() || last.Year() <= 1970 {
		return nil, nil
	}
	t := last.UTC()
	return &t, nil
}

// ---------------------------------------------------------------------------
// Identity activity: volume buckets and recent calls
// ---------------------------------------------------------------------------

type VolumeBucket string

const (
	VolumeBucketDay  VolumeBucket = "day"
	VolumeBucketHour VolumeBucket = "hour"
)

func (e *MonitoringEvents) Volume(ctx context.Context, sourceType, identityName string, from, to time.Time, bucket VolumeBucket) ([]IdentityVolumePoint, error) {
	if !e.Enabled() {
		return nil, ErrMonitoringEventsNotConfigured
	}
	fn := "toStartOfDay"
	if bucket == VolumeBucketHour {
		fn = "toStartOfHour"
	}
	q := `SELECT ` + fn + `(event_time, 'UTC') AS bucket, uniqCombined64(event_id) AS calls
	      FROM ` + e.tbl(ctx) + `
	      WHERE` + identityWindowSQL(sourceType, identityName) + `
	      GROUP BY bucket
	      ORDER BY bucket`
	ctx, cancel := e.queryContext(ctx)
	defer cancel()
	rows, err := e.conn.Query(ctx, q, identityWindowArgs(sourceType, identityName, from, to)...)
	if err != nil {
		return nil, wrapEventsErr(ctx, "Genome ClickHouse events volume", err)
	}
	defer rows.Close()
	out := []IdentityVolumePoint{}
	for rows.Next() {
		var p IdentityVolumePoint
		if err := rows.Scan(&p.Bucket, &p.Calls); err != nil {
			return nil, wrapEventsErr(ctx, "Genome ClickHouse events volume", err)
		}
		p.Bucket = p.Bucket.UTC()
		out = append(out, p)
	}
	if err := rows.Err(); err != nil {
		return nil, wrapEventsErr(ctx, "Genome ClickHouse events volume", err)
	}
	return out, nil
}

type IdentityRecentCall struct {
	EventID        string
	EventTime      time.Time
	EventName      string
	EventSource    string
	SourceIP       string
	Region         string
	ResourceARNs   string
	RiskStatus     string
	EventRiskScore *uint8
}

type RecentCallsCursor struct {
	EventTime time.Time
	EventID   string
}

func (e *MonitoringEvents) RecentCalls(ctx context.Context, sourceType, identityName string, from, to time.Time, before *RecentCallsCursor, limit int) ([]IdentityRecentCall, error) {
	if !e.Enabled() {
		return nil, ErrMonitoringEventsNotConfigured
	}
	if limit < 1 {
		return []IdentityRecentCall{}, nil
	}
	args := identityWindowArgs(sourceType, identityName, from, to)
	innerWhere := identityWindowSQL(sourceType, identityName)
	cursor := ""
	if before != nil {
		innerWhere += ` AND event_time <= {before_time:DateTime64(3)}`
		cursor = ` WHERE (event_time, event_id) < ({before_time:DateTime64(3)}, {before_id:String})`
		args = append(args, ch.DateNamed("before_time", before.EventTime.UTC(), ch.MilliSeconds), ch.Named("before_id", before.EventID))
	}
	scanLimit := uint64(limit) * 6
	if scanLimit < 2000 {
		scanLimit = 2000
	}
	if scanLimit > 50000 {
		scanLimit = 50000
	}
	args = append(args, ch.Named("scan_limit", scanLimit), ch.Named("limit", uint32(limit)))
	q := `
		SELECT
			event_id,
			event_time,
			ev_name,
			ev_source,
			source_ip,
			ev_region,
			resource_arns,
			ev_risk_status,
			event_risk_score
		FROM (
			SELECT
				event_id,
				event_time,
				ingested_at,
				ev_name,
				ev_source,
				source_ip,
				ev_region,
				resource_arns,
				ev_risk_status,
				event_risk_score
			FROM (
				SELECT
					event_id,
					event_time,
					ingested_at,
					toString(event_name) AS ev_name,
					toString(event_source) AS ev_source,
					source_ip,
					toString(region) AS ev_region,
					resource_arns,
					toString(risk_status) AS ev_risk_status,
					event_risk_score
				FROM ` + e.tbl(ctx) + `
				WHERE` + innerWhere + `
				ORDER BY event_time DESC, ingested_at DESC
				LIMIT {scan_limit:UInt64}
			)
			ORDER BY ingested_at DESC, event_time DESC
			LIMIT 1 BY event_id
		)` + cursor + `
		ORDER BY event_time DESC, event_id DESC
		LIMIT {limit:UInt32}
	`
	ctx, cancel := e.queryContext(ctx)
	defer cancel()
	rows, err := e.conn.Query(ctx, q, args...)
	if err != nil {
		return nil, wrapEventsErr(ctx, "Genome ClickHouse events recent calls", err)
	}
	defer rows.Close()
	out := []IdentityRecentCall{}
	for rows.Next() {
		var r IdentityRecentCall
		if err := rows.Scan(&r.EventID, &r.EventTime, &r.EventName, &r.EventSource, &r.SourceIP, &r.Region, &r.ResourceARNs, &r.RiskStatus, &r.EventRiskScore); err != nil {
			return nil, wrapEventsErr(ctx, "Genome ClickHouse events recent calls", err)
		}
		r.EventTime = r.EventTime.UTC()
		out = append(out, r)
	}
	if err := rows.Err(); err != nil {
		return nil, wrapEventsErr(ctx, "Genome ClickHouse events recent calls", err)
	}
	return out, nil
}

// ---------------------------------------------------------------------------
// Identity genome: typical actions/resources, schedule, fingerprint
// ---------------------------------------------------------------------------

type IdentityActionCount struct {
	EventSource string
	EventName   string
	Calls       uint64
}

func (e *MonitoringEvents) TypicalActions(ctx context.Context, sourceType, identityName string, from, to time.Time, limit int) ([]IdentityActionCount, error) {
	if !e.Enabled() {
		return nil, ErrMonitoringEventsNotConfigured
	}
	q := `SELECT toString(event_source) AS ev_source, toString(event_name) AS ev_name, uniqCombined64(event_id) AS calls
	      FROM ` + e.tbl(ctx) + `
	      WHERE` + identityWindowSQL(sourceType, identityName) + `
	      GROUP BY ev_source, ev_name
	      ORDER BY calls DESC, ev_source, ev_name
	      LIMIT {limit:UInt32}`
	args := append(identityWindowArgs(sourceType, identityName, from, to), ch.Named("limit", uint32(limit)))
	ctx, cancel := e.queryContext(ctx)
	defer cancel()
	rows, err := e.conn.Query(ctx, q, args...)
	if err != nil {
		return nil, wrapEventsErr(ctx, "Genome ClickHouse events typical actions", err)
	}
	defer rows.Close()
	out := []IdentityActionCount{}
	for rows.Next() {
		var a IdentityActionCount
		if err := rows.Scan(&a.EventSource, &a.EventName, &a.Calls); err != nil {
			return nil, wrapEventsErr(ctx, "Genome ClickHouse events typical actions", err)
		}
		out = append(out, a)
	}
	if err := rows.Err(); err != nil {
		return nil, wrapEventsErr(ctx, "Genome ClickHouse events typical actions", err)
	}
	return out, nil
}

type IdentityResourceCount struct {
	ResourceARN  string
	Calls        uint64
	ResourceType string
}

func (e *MonitoringEvents) TypicalResources(ctx context.Context, sourceType, identityName string, from, to time.Time, limit int) ([]IdentityResourceCount, error) {
	if !e.Enabled() {
		return nil, ErrMonitoringEventsNotConfigured
	}
	q := `SELECT resource_arn, sum(type_calls) AS calls, argMax(resource_type, type_calls) AS top_resource_type
	      FROM (
	          SELECT resource_arn, resource_type, uniqCombined64(event_id) AS type_calls
	          FROM (
	              SELECT event_id,
	                     trim(arrayJoin(splitByChar(',', resource_arns))) AS resource_arn,
	                     JSONExtractString(dimensions_json, 'resource_type') AS resource_type
	              FROM (
	                  SELECT event_id, resource_arns, dimensions_json
	                  FROM ` + e.tbl(ctx) + `
	                  WHERE` + identityWindowSQL(sourceType, identityName) + `
	                    AND resource_arns != ''
	                  ORDER BY event_time DESC
	                  LIMIT 100000
	              )
	          )
	          WHERE resource_arn != ''
	          GROUP BY resource_arn, resource_type
	      )
	      GROUP BY resource_arn
	      ORDER BY calls DESC, resource_arn
	      LIMIT {limit:UInt32}`
	args := append(identityWindowArgs(sourceType, identityName, from, to), ch.Named("limit", uint32(limit)))
	ctx, cancel := e.queryContext(ctx)
	defer cancel()
	rows, err := e.conn.Query(ctx, q, args...)
	if err != nil {
		return nil, wrapEventsErr(ctx, "Genome ClickHouse events typical resources", err)
	}
	defer rows.Close()
	out := []IdentityResourceCount{}
	for rows.Next() {
		var r IdentityResourceCount
		if err := rows.Scan(&r.ResourceARN, &r.Calls, &r.ResourceType); err != nil {
			return nil, wrapEventsErr(ctx, "Genome ClickHouse events typical resources", err)
		}
		out = append(out, r)
	}
	if err := rows.Err(); err != nil {
		return nil, wrapEventsErr(ctx, "Genome ClickHouse events typical resources", err)
	}
	return out, nil
}

type IdentityScheduleCell struct {
	DayOfWeek uint8
	Hour      uint8
	Calls     uint64
}

func (e *MonitoringEvents) ActivitySchedule(ctx context.Context, sourceType, identityName string, from, to time.Time) ([]IdentityScheduleCell, error) {
	if !e.Enabled() {
		return nil, ErrMonitoringEventsNotConfigured
	}
	q := `SELECT toDayOfWeek(event_time) AS day_of_week, toHour(event_time) AS hour, uniqCombined64(event_id) AS calls
	      FROM ` + e.tbl(ctx) + `
	      WHERE` + identityWindowSQL(sourceType, identityName) + `
	      GROUP BY day_of_week, hour
	      ORDER BY day_of_week, hour`
	ctx, cancel := e.queryContext(ctx)
	defer cancel()
	rows, err := e.conn.Query(ctx, q, identityWindowArgs(sourceType, identityName, from, to)...)
	if err != nil {
		return nil, wrapEventsErr(ctx, "Genome ClickHouse events activity schedule", err)
	}
	defer rows.Close()
	out := []IdentityScheduleCell{}
	for rows.Next() {
		var c IdentityScheduleCell
		if err := rows.Scan(&c.DayOfWeek, &c.Hour, &c.Calls); err != nil {
			return nil, wrapEventsErr(ctx, "Genome ClickHouse events activity schedule", err)
		}
		out = append(out, c)
	}
	if err := rows.Err(); err != nil {
		return nil, wrapEventsErr(ctx, "Genome ClickHouse events activity schedule", err)
	}
	return out, nil
}

type IdentityDimensionValueCount struct {
	Dimension string
	Value     string
	Calls     uint64
}

func (e *MonitoringEvents) Fingerprint(ctx context.Context, sourceType, identityName string, from, to time.Time, dimensions []string, perDimension int) ([]IdentityDimensionValueCount, error) {
	if !e.Enabled() {
		return nil, ErrMonitoringEventsNotConfigured
	}
	if len(dimensions) == 0 || perDimension < 1 {
		return []IdentityDimensionValueCount{}, nil
	}
	q := `SELECT dimension, value, uniqCombined64(event_id) AS calls
	      FROM (
	          SELECT event_id, kv.1 AS dimension, kv.2 AS raw,
	                 if(startsWith(raw, '"'), JSONExtractString(raw), raw) AS value
	          FROM (
	              SELECT event_id, arrayJoin(JSONExtractKeysAndValuesRaw(dimensions_json)) AS kv
	              FROM (
	                  SELECT event_id, dimensions_json
	                  FROM ` + e.tbl(ctx) + `
	                  WHERE` + identityWindowSQL(sourceType, identityName) + `
	                  ORDER BY event_time DESC
	                  LIMIT 100000
	              )
	          )
	          WHERE kv.1 IN {dimensions:Array(String)}
	      )
	      WHERE value != '' AND value != 'null'
	      GROUP BY dimension, value
	      ORDER BY dimension, calls DESC, value
	      LIMIT {per_dimension:UInt32} BY dimension`
	args := append(identityWindowArgs(sourceType, identityName, from, to),
		ch.Named("dimensions", dimensions), ch.Named("per_dimension", uint32(perDimension)))
	ctx, cancel := e.queryContext(ctx)
	defer cancel()
	rows, err := e.conn.Query(ctx, q, args...)
	if err != nil {
		return nil, wrapEventsErr(ctx, "Genome ClickHouse events fingerprint", err)
	}
	defer rows.Close()
	out := []IdentityDimensionValueCount{}
	for rows.Next() {
		var p IdentityDimensionValueCount
		if err := rows.Scan(&p.Dimension, &p.Value, &p.Calls); err != nil {
			return nil, wrapEventsErr(ctx, "Genome ClickHouse events fingerprint", err)
		}
		out = append(out, p)
	}
	if err := rows.Err(); err != nil {
		return nil, wrapEventsErr(ctx, "Genome ClickHouse events fingerprint", err)
	}
	return out, nil
}

func (e *MonitoringEvents) CallCountsByIdentity(ctx context.Context, keys []MonitoringKey, from, to time.Time) (map[MonitoringKey]uint64, error) {
	if !e.Enabled() {
		return nil, ErrMonitoringEventsNotConfigured
	}
	out := map[MonitoringKey]uint64{}
	if len(keys) == 0 {
		return out, nil
	}
	clause, keyArgs := KeyFilterClause(keys)
	if len(keyArgs) == 0 {
		return out, nil
	}
	q := `SELECT toString(source_type) AS src, ` + GenomeEventIdentityExpr + ` AS ident, uniqCombined64(event_id)
	      FROM ` + e.tbl(ctx) + `
	      WHERE ` + clause + `
	        AND event_time >= {from:DateTime64(3)}
	        AND event_time < {to:DateTime64(3)}
	      GROUP BY src, ident`
	args := append(keyArgs,
		ch.DateNamed("from", from.UTC(), ch.MilliSeconds),
		ch.DateNamed("to", to.UTC(), ch.MilliSeconds))
	ctx, cancel := e.queryContext(ctx)
	defer cancel()
	rows, err := e.conn.Query(ctx, q, args...)
	if err != nil {
		return nil, wrapEventsErr(ctx, "Genome ClickHouse events call counts by identity", err)
	}
	defer rows.Close()
	want := KeySet(keys)
	for rows.Next() {
		var (
			k MonitoringKey
			n uint64
		)
		if err := rows.Scan(&k.SourceType, &k.IdentityName, &n); err != nil {
			return nil, wrapEventsErr(ctx, "Genome ClickHouse events call counts by identity", err)
		}
		if _, ok := want[k]; ok {
			out[k] = n
		}
	}
	if err := rows.Err(); err != nil {
		return nil, wrapEventsErr(ctx, "Genome ClickHouse events call counts by identity", err)
	}
	return out, nil
}

func (e *MonitoringEvents) MeanProvenanceConfidence(ctx context.Context, keys []MonitoringKey, accounts, regions []string, from, to time.Time) (*float64, error) {
	if !e.Enabled() {
		return nil, ErrMonitoringEventsNotConfigured
	}
	if len(keys) == 0 || len(accounts) == 0 || len(regions) == 0 {
		return nil, nil
	}
	clause, keyArgs := KeyFilterClause(keys)
	if len(keyArgs) == 0 {
		return nil, nil
	}
	q := `SELECT toString(source_type) AS src, ident, avg(confidence), count()
	      FROM (
	          SELECT event_id, source_type, ` + GenomeEventIdentityExpr + ` AS ident,
	                 argMax(provenance_confidence, ingested_at) AS confidence,
	                 argMax(is_resolved, ingested_at) AS ev_resolved
	          FROM ` + e.tbl(ctx) + `
	          WHERE event_time >= {from:DateTime64(3)}
	            AND event_time < {to:DateTime64(3)}
	            AND account_id IN {accounts:Array(String)}
	            AND region IN {regions:Array(String)}
	            AND ` + clause + `
	          GROUP BY event_id, source_type, ident
	      )
	      WHERE ev_resolved = 1
	      GROUP BY src, ident`
	args := []any{
		ch.DateNamed("from", from.UTC(), ch.MilliSeconds),
		ch.DateNamed("to", to.UTC(), ch.MilliSeconds),
		ch.Named("accounts", accounts),
		ch.Named("regions", regions),
	}
	args = append(args, keyArgs...)
	ctx, cancel := e.queryContext(ctx)
	defer cancel()
	rows, err := e.conn.Query(ctx, q, args...)
	if err != nil {
		return nil, wrapEventsErr(ctx, "Genome ClickHouse events mean provenance confidence", err)
	}
	defer rows.Close()
	want := KeySet(keys)
	var weighted float64
	var count uint64
	for rows.Next() {
		var key MonitoringKey
		var mean float64
		var n uint64
		if err := rows.Scan(&key.SourceType, &key.IdentityName, &mean, &n); err != nil {
			return nil, wrapEventsErr(ctx, "Genome ClickHouse events mean provenance confidence", err)
		}
		if _, ok := want[key]; ok {
			weighted += mean * float64(n)
			count += n
		}
	}
	if err := rows.Err(); err != nil {
		return nil, wrapEventsErr(ctx, "Genome ClickHouse events mean provenance confidence", err)
	}
	if count == 0 {
		return nil, nil
	}
	mean := weighted / float64(count)
	return &mean, nil
}
