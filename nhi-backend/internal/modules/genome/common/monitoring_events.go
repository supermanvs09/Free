// Package common: the read-only Genome ClickHouse reader shared by every
// endpoint that needs event data. Its table is configurable (default
// log_events), and its schema is the monitoring pipeline's event schema.
package common

import (
	"context"
	"errors"
	"fmt"
	"sort"
	"strings"
	"time"

	ch "github.com/ClickHouse/clickhouse-go/v2"
	"github.com/ClickHouse/clickhouse-go/v2/lib/driver"

	chclient "nhi-backend-api/internal/platform/clickhouse"
)

// MonitoringEvents reads the configured Genome ClickHouse table for the
// genome endpoints. The default table is log_events, using the monitoring
// pipeline's ReplacingMergeTree(ingested_at) ORDER BY event_id schema. It
// shares the backend's ClickHouse connection and configured database with
// the CloudTrail reader, but reads a separately configured table. Read-only.
//
// Because the table is a ReplacingMergeTree, several versions of one event
// can coexist until a merge runs. Every aggregate therefore counts
// uniqExact(event_id) and row reads use FINAL on a bounded time range.
type MonitoringEvents struct {
	conn    driver.Conn
	table   string // quoted configured `database`.`table`
	name    string // the bare table name, for per-tenant databases
	client  *chclient.Client
	timeout time.Duration
}
type AlertRiskEvent struct {
	EventID string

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

// MonitoringEventsTable is the default Genome event table name. It can be
// overridden with NHI_CLICKHOUSE_GENOME_TABLE.
const MonitoringEventsTable = "log_events"

// ErrMonitoringEventsNotConfigured is returned by every reader when
// ClickHouse is not configured (NHI_CLICKHOUSE_HOST empty) or it was
// unreachable at start-up.
var ErrMonitoringEventsNotConfigured = errors.New("clickhouse is not configured")

// Event-store error classification. ClickHouse failures never fail a
// request (event-derived fields degrade to null/empty), but the log line
// must say what is wrong. The server error code travels in *ch.Exception.
var (
	// ErrEventsTableMissing: the configured database or Genome table does not
	// exist (UNKNOWN_TABLE 60 / UNKNOWN_DATABASE 81).
	ErrEventsTableMissing = errors.New("monitoring clickhouse table is not available")
	// ErrEventsSchemaMismatch: the table exists but a column the API reads
	// is missing or has another type.
	ErrEventsSchemaMismatch = errors.New("monitoring clickhouse table schema does not match the API")
	// ErrEventsAccessDenied: wrong credentials or missing grants.
	ErrEventsAccessDenied = errors.New("monitoring clickhouse access denied")
	// ErrEventsTimeout: the query exceeded NHI_CLICKHOUSE_TIMEOUT_SECONDS or
	// the request budget.
	ErrEventsTimeout = errors.New("monitoring clickhouse query timed out")
)

// wrapEventsErr classifies a ClickHouse error and prefixes it with the
// operation name; the driver error stays in the chain.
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
		case 60, 81: // UNKNOWN_TABLE, UNKNOWN_DATABASE
			return fmt.Errorf("%s: %w: %w", op, ErrEventsTableMissing, err)
		case 16, 47, 43, 53: // NO_SUCH_COLUMN_IN_TABLE, UNKNOWN_IDENTIFIER, ILLEGAL_TYPE_OF_ARGUMENT, TYPE_MISMATCH
			return fmt.Errorf("%s: %w: %w", op, ErrEventsSchemaMismatch, err)
		case 192, 193, 194, 497, 516: // UNKNOWN_USER, WRONG_PASSWORD, REQUIRED_PASSWORD, ACCESS_DENIED, AUTHENTICATION_FAILED
			return fmt.Errorf("%s: %w: %w", op, ErrEventsAccessDenied, err)
		case 159, 209: // TIMEOUT_EXCEEDED, SOCKET_TIMEOUT
			return fmt.Errorf("%s: %w: %w", op, ErrEventsTimeout, err)
		}
	}
	return fmt.Errorf("%s: %w", op, err)
}

// NewMonitoringEvents wraps the backend's ClickHouse client. database is
// the configured ClickHouse database (the connection's default database
// when empty); tableName is the configured Genome table and defaults to
// MonitoringEventsTable when empty. A nil client yields a nil
// *MonitoringEvents, on which every method is safe to call and reports
// ErrMonitoringEventsNotConfigured, so callers degrade to null/empty fields.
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
	return &MonitoringEvents{conn: client.Conn(), table: table, name: tableName, client: client, timeout: client.Timeout()}
}

// Enabled reports whether the event table can be queried. Safe on nil.
func (e *MonitoringEvents) Enabled() bool { return e != nil }

// Table is the schema-qualified table the readers query (for logs/tests).
func (e *MonitoringEvents) Table() string {
	if e == nil {
		return ""
	}
	return e.table
}

// namesFrom is this tenant's table when it carries the read projections
// (chclient.IdentityEquals), else "".
func (e *MonitoringEvents) namesFrom(ctx context.Context) string {
	return chclient.ReadProjected(ctx, e.conn, e.tbl(ctx), "p_identity", "p_workload")
}

// queryContext applies the configured per-query timeout.
func (e *MonitoringEvents) queryContext(ctx context.Context) (context.Context, context.CancelFunc) {
	return context.WithTimeout(ctx, e.timeout)
}

// e.identityWindowSQL(ctx, sourceType) is the per-identity predicate: one identity, half-open
// [from, to) on event_time. Values are bound as server-side query
// parameters, never interpolated.
func (e *MonitoringEvents) identityWindowSQL(ctx context.Context, sourceType string) string {
	return ` source_type = {source_type:String}
	  AND ` + chclient.IdentityEquals(sourceType, e.namesFrom(ctx)) + `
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
// Totals and the alert event join
// ---------------------------------------------------------------------------

// TotalCalls is uniqExact(event_id) for the identity inside [from, to).
func (e *MonitoringEvents) TotalCalls(ctx context.Context, sourceType, identityName string, from, to time.Time) (uint64, error) {
	if !e.Enabled() {
		return 0, ErrMonitoringEventsNotConfigured
	}
	q := `SELECT uniqExact(event_id) FROM ` + e.tbl(ctx) + ` WHERE` + e.identityWindowSQL(ctx, sourceType)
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

// EventsByID reads the latest version (FINAL on the event_id key) of every
// requested event in ONE query and returns them keyed by event_id; events
// that are not in the table are simply absent. It is how the anomaly
// endpoints join alerts to log_events without a ClickHouse query per alert.
func (e *MonitoringEvents) EventsByID(
	ctx context.Context,
	eventIDs []string,
) (map[string]AlertEventRow, error) {
	if !e.Enabled() {
		return nil, ErrMonitoringEventsNotConfigured
	}

	out := map[string]AlertEventRow{}

	if len(eventIDs) == 0 {
		return out, nil
	}

	q := `
		SELECT
			event_id,
			event_time,
			source_type,
			identity_name,
			account_id,
			region,
			source_ip,
			user_agent,
			event_source,
			event_name,
			request_id,
			request_parameters,
			resource_arns,
			role_arn,
			provenance_confidence,
			event_risk_score,
			event_risk_severity,
			risk_status,
			risk_reasons_json,
			risk_components_json
		FROM ` + e.tbl(ctx) + ` FINAL
		WHERE event_id IN {ids:Array(String)}`

	queryCtx, cancel := e.queryContext(ctx)
	defer cancel()

	rows, err := e.conn.Query(
		queryCtx,
		q,
		ch.Named("ids", eventIDs),
	)
	if err != nil {
		return nil, wrapEventsErr(
			queryCtx,
			"Genome ClickHouse events by id",
			err,
		)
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
			&row.RequestParameters,
			&row.ResourceARNs,
			&row.RoleARN,
			&row.ProvenanceConfidence,
			&row.EventRiskScore,
			&row.EventRiskSeverity,
			&row.RiskStatus,
			&row.RiskReasonsJSON,
			&row.RiskComponentsJSON,
		); err != nil {
			return nil, wrapEventsErr(
				queryCtx,
				"Genome ClickHouse events by id",
				err,
			)
		}

		row.EventTime = row.EventTime.UTC()
		out[row.EventID] = row
	}

	if err := rows.Err(); err != nil {
		return nil, wrapEventsErr(
			queryCtx,
			"Genome ClickHouse events by id",
			err,
		)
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
// Accounts/Regions are the caller's tenant scope (events outside them are
// never counted); SourceType, AccountID and Region are the optional exact
// query filters.
type FleetVolumeFilter struct {
	Accounts   []string
	Regions    []string
	SourceType string
	AccountID  string
	Region     string
}

// FleetVolume is uniqExact(event_id) per toStartOfDay(event_time) over
// resolved events (is_resolved = 1) inside [from, to), oldest bucket first.
func (e *MonitoringEvents) FleetVolume(ctx context.Context, f FleetVolumeFilter, from, to time.Time) ([]IdentityVolumePoint, error) {
	if !e.Enabled() {
		return nil, ErrMonitoringEventsNotConfigured
	}
	out := []IdentityVolumePoint{}
	if len(f.Accounts) == 0 || len(f.Regions) == 0 {
		return out, nil // nothing is in scope
	}
	where := ` event_time >= {from:DateTime64(3)}
	  AND event_time < {to:DateTime64(3)}
	  AND is_resolved = 1
	  AND has({accounts:Array(String)}, account_id)
	  AND has({regions:Array(String)}, region)`
	args := []any{
		ch.DateNamed("from", from.UTC(), ch.MilliSeconds),
		ch.DateNamed("to", to.UTC(), ch.MilliSeconds),
		ch.Named("accounts", f.Accounts),
		ch.Named("regions", f.Regions),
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
	q := `SELECT toStartOfDay(event_time) AS bucket, uniqExact(event_id) AS calls
	      FROM ` + e.tbl(ctx) + `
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

// LastSeenByIdentity is last_seen for several identities at once: per key,
// MAX(event_time) over the latest row per event_id, resolved events only
// (is_resolved = 1), across all stored history. Keys without a resolved
// event are absent from the map.
func (e *MonitoringEvents) LastSeenByIdentity(ctx context.Context, keys []MonitoringKey) (map[MonitoringKey]time.Time, error) {
	if !e.Enabled() {
		return nil, ErrMonitoringEventsNotConfigured
	}
	out := map[MonitoringKey]time.Time{}
	if len(keys) == 0 {
		return out, nil
	}
	q := `SELECT source_type, ident, max(event_time)
	      FROM (
	          SELECT source_type, ` + chclient.EventIdentity + ` AS ident, event_id,
	                 argMax(event_time, ingested_at)  AS event_time,
	                 argMax(is_resolved, ingested_at) AS is_resolved
	          FROM ` + e.tbl(ctx) + `
	          WHERE` + KeyFilterSQL + `
	          GROUP BY source_type, ident, event_id
	      )
	      WHERE is_resolved = 1
	      GROUP BY source_type, ident`
	ctx, cancel := e.queryContext(ctx)
	defer cancel()
	rows, err := e.conn.Query(ctx, q, KeyFilterArgs(keys)...)
	if err != nil {
		return nil, wrapEventsErr(ctx, "Genome ClickHouse events last seen by identity", err)
	}
	defer rows.Close()
	want := KeySet(keys)
	for rows.Next() {
		var (
			k    MonitoringKey
			last time.Time
		)
		if err := rows.Scan(&k.SourceType, &k.IdentityName, &last); err != nil {
			return nil, wrapEventsErr(ctx, "Genome ClickHouse events last seen by identity", err)
		}
		if _, ok := want[k]; ok {
			out[k] = last.UTC()
		}
	}
	if err := rows.Err(); err != nil {
		return nil, wrapEventsErr(ctx, "Genome ClickHouse events last seen by identity", err)
	}
	return out, nil
}

// LastSeen is MAX(event_time) over the identity's resolved events
// (is_resolved = 1), across all stored history. nil when the identity has no
// resolved event.
func (e *MonitoringEvents) LastSeen(ctx context.Context, sourceType, identityName string) (*time.Time, error) {
	if !e.Enabled() {
		return nil, ErrMonitoringEventsNotConfigured
	}
	// Written as the p_workload projection's aggregate (as WorkloadFacts reads
	// last_seen), so ClickHouse answers it from one row per workload instead
	// of the identity's whole history. The pipeline writes is_resolved with
	// the event and its risk re-inserts keep it.
	q := `SELECT maxOrNullIf(event_time, is_resolved = 1)
	      FROM ` + e.tbl(ctx) + `
	      WHERE source_type = {source_type:String} AND ` + chclient.IdentityEquals(sourceType, e.namesFrom(ctx))
	ctx, cancel := e.queryContext(ctx)
	defer cancel()
	var last *time.Time
	if err := e.conn.QueryRow(ctx, q, ch.Named("source_type", sourceType), ch.Named("identity_name", identityName)).Scan(&last); err != nil {
		return nil, wrapEventsErr(ctx, "Genome ClickHouse events last seen", err)
	}
	if last == nil {
		return nil, nil
	}
	t := last.UTC()
	return &t, nil
}

// ---------------------------------------------------------------------------
// Identity activity: volume buckets and the recent-calls keyset page
// ---------------------------------------------------------------------------

// VolumeBucket selects the call-volume bucket function.
type VolumeBucket string

const (
	VolumeBucketDay  VolumeBucket = "day"  // toStartOfDay(event_time)
	VolumeBucketHour VolumeBucket = "hour" // toStartOfHour(event_time)
)

// Volume is the identity activity call-volume query: uniqExact(event_id)
// per day or hour bucket of event_time inside [from, to), oldest bucket
// first.
func (e *MonitoringEvents) Volume(ctx context.Context, sourceType, identityName string, from, to time.Time, bucket VolumeBucket) ([]IdentityVolumePoint, error) {
	if !e.Enabled() {
		return nil, ErrMonitoringEventsNotConfigured
	}
	fn := "toStartOfDay"
	if bucket == VolumeBucketHour {
		fn = "toStartOfHour"
	}
	q := `SELECT ` + fn + `(event_time) AS bucket, uniqExact(event_id) AS calls
	      FROM ` + e.tbl(ctx) + `
	      WHERE` + e.identityWindowSQL(ctx, sourceType) + `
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

// IdentityRecentCall is one row of the recent-calls table — only the
// columns the response uses (never request_parameters).
type IdentityRecentCall struct {
	EventID        string
	EventTime      time.Time
	EventName      string
	EventSource    string
	SourceIP       string
	Region         string
	ResourceARNs   string // joined string as stored; the service splits it
	RiskStatus     string
	EventRiskScore *uint8 // event_risk_score, Nullable
}

// RecentCallsCursor is the keyset position of a recent-calls page: rows
// strictly before (EventTime, EventID) in the DESC ordering are returned.
type RecentCallsCursor struct {
	EventTime time.Time
	EventID   string
}

// RecentCalls is the identity activity recent-calls query: the identity's
// events inside [from, to), newest first (event_time DESC, event_id DESC),
// read with FINAL on that bounded range so each event appears once with its
// latest version. before, when set, continues after a previous page; limit
// rows are returned (callers ask for one more than the page size to detect
// a next page).
func (e *MonitoringEvents) RecentCalls(ctx context.Context, sourceType, identityName string, from, to time.Time, before *RecentCallsCursor, limit int) ([]IdentityRecentCall, error) {
	if !e.Enabled() {
		return nil, ErrMonitoringEventsNotConfigured
	}
	if limit < 1 {
		return []IdentityRecentCall{}, nil
	}
	args := identityWindowArgs(sourceType, identityName, from, to)
	cursor := ""
	if before != nil {
		cursor = ` AND (event_time, event_id) < ({before_time:DateTime64(3)}, {before_id:String})`
		args = append(args, ch.DateNamed("before_time", before.EventTime.UTC(), ch.MilliSeconds), ch.Named("before_id", before.EventID))
	}
	args = append(args, ch.Named("limit", uint32(limit)))
	q := `SELECT event_id, event_time, event_name, event_source, source_ip, region, resource_arns, risk_status, event_risk_score
	      FROM ` + e.tbl(ctx) + `
	      WHERE` + e.identityWindowSQL(ctx, sourceType) + cursor + `
	      ORDER BY event_time DESC, event_id DESC, ingested_at DESC
	      LIMIT 1 BY event_id -- each event's newest version; FINAL would stop ClickHouse using the p_identity projection
	      LIMIT {limit:UInt32}`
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

// IdentityActionCount is one typical_actions group.
type IdentityActionCount struct {
	EventSource string
	EventName   string
	Calls       uint64
}

// TypicalActions groups the identity's events by event_source + event_name,
// most-called first, limit rows.
func (e *MonitoringEvents) TypicalActions(ctx context.Context, sourceType, identityName string, from, to time.Time, limit int) ([]IdentityActionCount, error) {
	if !e.Enabled() {
		return nil, ErrMonitoringEventsNotConfigured
	}
	q := `SELECT event_source, event_name, uniqExact(event_id) AS calls
	      FROM ` + e.tbl(ctx) + `
	      WHERE` + e.identityWindowSQL(ctx, sourceType) + `
	      GROUP BY event_source, event_name
	      ORDER BY calls DESC, event_source, event_name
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

// IdentityResourceCount is one typical_resources row.
type IdentityResourceCount struct {
	ResourceARN  string
	Calls        uint64
	ResourceType string // most frequent dimensions_json.resource_type of the events touching the ARN; "" when the key is absent
}

// TypicalResources splits the comma-joined resource_arns of every event and
// counts distinct events per ARN, most-used first, limit rows.
// resource_type is the dimensions_json.resource_type value seen most often
// with that ARN.
func (e *MonitoringEvents) TypicalResources(ctx context.Context, sourceType, identityName string, from, to time.Time, limit int) ([]IdentityResourceCount, error) {
	if !e.Enabled() {
		return nil, ErrMonitoringEventsNotConfigured
	}
	q := `SELECT resource_arn, sum(type_calls) AS calls, argMax(resource_type, type_calls) AS resource_type
	      FROM (
	          SELECT resource_arn, resource_type, uniqExact(event_id) AS type_calls
	          FROM (
	              SELECT event_id,
	                     trim(arrayJoin(splitByChar(',', resource_arns))) AS resource_arn,
	                     JSONExtractString(dimensions_json, 'resource_type') AS resource_type
	              FROM ` + e.tbl(ctx) + `
	              WHERE` + e.identityWindowSQL(ctx, sourceType) + `
	                AND resource_arns != ''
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

// IdentityScheduleCell is one activity_schedule cell.
type IdentityScheduleCell struct {
	DayOfWeek uint8 // toDayOfWeek: 1 = Monday … 7 = Sunday
	Hour      uint8 // toHour: 0–23 UTC
	Calls     uint64
}

// ActivitySchedule is the toDayOfWeek × toHour schedule query.
func (e *MonitoringEvents) ActivitySchedule(ctx context.Context, sourceType, identityName string, from, to time.Time) ([]IdentityScheduleCell, error) {
	if !e.Enabled() {
		return nil, ErrMonitoringEventsNotConfigured
	}
	q := `SELECT toDayOfWeek(event_time) AS day_of_week, toHour(event_time) AS hour, uniqExact(event_id) AS calls
	      FROM ` + e.tbl(ctx) + `
	      WHERE` + e.identityWindowSQL(ctx, sourceType) + `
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

// IdentityDimensionValueCount is one fingerprint point: distinct events
// whose dimensions_json has value for dimension.
type IdentityDimensionValueCount struct {
	Dimension string
	Value     string
	Calls     uint64
}

// Fingerprint parses dimensions_json (only the keys in dimensions are
// parsed) and counts distinct events per (dimension, value), keeping the
// perDimension most frequent values of each dimension. Numeric JSON values
// (e.g. hour_of_week_utc) are returned as their text form.
func (e *MonitoringEvents) Fingerprint(ctx context.Context, sourceType, identityName string, from, to time.Time, dimensions []string, perDimension int) ([]IdentityDimensionValueCount, error) {
	if !e.Enabled() {
		return nil, ErrMonitoringEventsNotConfigured
	}
	if len(dimensions) == 0 || perDimension < 1 {
		return []IdentityDimensionValueCount{}, nil
	}
	q := `SELECT dimension, value, uniqExact(event_id) AS calls
	      FROM (
	          SELECT event_id, kv.1 AS dimension, kv.2 AS raw,
	                 if(startsWith(raw, '"'), JSONExtractString(raw), raw) AS value
	          FROM (
	              SELECT event_id, arrayJoin(JSONExtractKeysAndValuesRaw(dimensions_json)) AS kv
	              FROM ` + e.tbl(ctx) + `
	              WHERE` + e.identityWindowSQL(ctx, sourceType) + `
	          )
	          WHERE has({dimensions:Array(String)}, kv.1)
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

// ---------------------------------------------------------------------------
// Identity peers: grouped call counts
// ---------------------------------------------------------------------------

// CallCountsByIdentity is the grouped uniqExact(event_id) per key inside
// [from, to) — one query for the whole peer set. Keys without events in the
// window are absent from the map.
func (e *MonitoringEvents) CallCountsByIdentity(ctx context.Context, keys []MonitoringKey, from, to time.Time) (map[MonitoringKey]uint64, error) {
	if !e.Enabled() {
		return nil, ErrMonitoringEventsNotConfigured
	}
	out := map[MonitoringKey]uint64{}
	if len(keys) == 0 {
		return out, nil
	}
	q := `SELECT source_type, ` + chclient.EventIdentity + ` AS ident, uniqExact(event_id)
	      FROM ` + e.tbl(ctx) + `
	      WHERE` + KeyFilterSQL + `
	        AND event_time >= {from:DateTime64(3)}
	        AND event_time < {to:DateTime64(3)}
	      GROUP BY source_type, ident`
	args := append(KeyFilterArgs(keys),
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

// MeanProvenanceConfidence returns the event-weighted mean of the latest
// log_events.provenance_confidence value in the requested time window. It is
// scoped to the caller's account/region selection and exact normalized keys.
// A nil result means there were no matching resolved events.
func (e *MonitoringEvents) MeanProvenanceConfidence(ctx context.Context, keys []MonitoringKey, accounts, regions []string, from, to time.Time) (*float64, error) {
	if !e.Enabled() {
		return nil, ErrMonitoringEventsNotConfigured
	}
	if len(keys) == 0 || len(accounts) == 0 || len(regions) == 0 {
		return nil, nil
	}
	q := `SELECT source_type, ident, avg(confidence), count()
	      FROM (
	          SELECT event_id, source_type, ` + chclient.EventIdentity + ` AS ident,
	                 argMax(provenance_confidence, ingested_at) AS confidence,
	                 argMax(is_resolved, ingested_at) AS is_resolved
	          FROM ` + e.tbl(ctx) + `
	          WHERE event_time >= {from:DateTime64(3)}
	            AND event_time < {to:DateTime64(3)}
	            AND has({accounts:Array(String)}, account_id)
	            AND has({regions:Array(String)}, region)
	            AND` + KeyFilterSQL + `
	          GROUP BY event_id, source_type, ident
	      )
	      WHERE is_resolved = 1
	      GROUP BY source_type, ident`
	args := []any{
		ch.DateNamed("from", from.UTC(), ch.MilliSeconds),
		ch.DateNamed("to", to.UTC(), ch.MilliSeconds),
		ch.Named("accounts", accounts),
		ch.Named("regions", regions),
	}
	args = append(args, KeyFilterArgs(keys)...)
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

// ---------------------------------------------------------------------------
// Baseline keys: workload facts
// ---------------------------------------------------------------------------

// WorkloadFacts reads, for every baseline key at once, the log_events facts
// of the workload (chclient.ReadWorkloadFacts) in the given accounts: the
// event identity names its alerts and risk scores are stored under, its last
// resolved event and the labels of its newest event. Keys without events are
// absent from the map.
func (e *MonitoringEvents) WorkloadFacts(ctx context.Context, accounts []string, keys []MonitoringKey) (map[MonitoringKey]chclient.WorkloadFacts, error) {
	if !e.Enabled() {
		return nil, ErrMonitoringEventsNotConfigured
	}
	out := map[MonitoringKey]chclient.WorkloadFacts{}
	want := make(map[MonitoringKey]struct{}, len(keys))
	names := make([]string, 0, len(keys))
	seenName := make(map[string]struct{}, len(keys))
	for _, k := range keys {
		want[k] = struct{}{}
		if _, dup := seenName[k.IdentityName]; !dup && k.IdentityName != "" {
			seenName[k.IdentityName] = struct{}{}
			names = append(names, k.IdentityName)
		}
	}
	table := e.tbl(ctx)
	ctx, cancel := e.queryContext(ctx)
	defer cancel()
	facts, err := chclient.ReadWorkloadFacts(ctx, e.conn, table, accounts, names)
	if err != nil {
		return nil, wrapEventsErr(ctx, "Genome ClickHouse events workload facts", err)
	}
	for _, f := range facts {
		k := MonitoringKey{SourceType: f.SourceType, IdentityName: f.Key}
		if _, ok := want[k]; ok {
			out[k] = f
		}
	}
	return out, nil
}

// AlertEventRef is one alert's event_id and the time its event can have.
// The pipeline sets an alert's window_start to the event time (catch-up) or
// to the time it processed the event (live), and created_at is when it wrote
// the alert, so the event lies around [min(window_start, created_at),
// max(window_end, created_at)].
type AlertEventRef struct {
	AccountID, EventID string
	From, To           time.Time
}

// AlertEventRefFor is the AlertEventRef of one alert row of accountID.
func AlertEventRefFor(accountID string, a AlertRow) AlertEventRef {
	from, to := a.WindowStart, a.WindowEnd
	if a.CreatedAt.Before(from) {
		from = a.CreatedAt
	}
	if a.CreatedAt.After(to) {
		to = a.CreatedAt
	}
	return AlertEventRef{AccountID: accountID, EventID: strings.TrimSpace(a.EventID), From: from, To: to}
}

// riskEventPad widens every alert's range for events delivered late
// (CloudTrail delivers within minutes); an event later than that is found by
// the by-id read. riskEventRanges caps how many time ranges one lookup
// filters on.
const (
	riskEventPad    = time.Hour
	riskEventRanges = 32
)

// AlertRiskEvents reads the latest risk_status, severity and region of the
// alerts' events, by account and event_id. log_events is ORDER BY (account_id,
// event_id) and event ids are random, so a read by id alone opened one
// granule per id: every lookup of a few thousand alerts read the account's
// whole history (10M rows). The read is therefore bounded to the alerts'
// time ranges first, which the p_event_time projection
// (migrations/clickhouse/001_read_projections.sql) answers from those hours
// only; without it, the bounds still prune months. Events outside their
// alert's padded range are then read by id, so none is missed.
func (e *MonitoringEvents) AlertRiskEvents(ctx context.Context, refs []AlertEventRef) (map[string]map[string]AlertRiskEvent, error) {
	return e.alertRiskEvents(ctx, refs, 0)
}

// riskEventLatePad is how far AlertRiskEventsBounded looks for an event
// outside its alert's padded range.
const riskEventLatePad = 24 * time.Hour

// AlertRiskEventsBounded is AlertRiskEvents for the background severity sync:
// an event outside its alert's padded range is looked for within a day of it
// rather than across the account's history, and further away counts as not
// found. The unbounded read of 2500 ids that are not in ClickHouse at all
// (expired, never ingested) outlasted the query timeout on every retry.
func (e *MonitoringEvents) AlertRiskEventsBounded(ctx context.Context, refs []AlertEventRef) (map[string]map[string]AlertRiskEvent, error) {
	return e.alertRiskEvents(ctx, refs, riskEventLatePad)
}

// alertRiskEvents reads misses by id alone when latePad is 0.
func (e *MonitoringEvents) alertRiskEvents(ctx context.Context, refs []AlertEventRef, latePad time.Duration) (map[string]map[string]AlertRiskEvent, error) {
	out := map[string]map[string]AlertRiskEvent{}
	if len(refs) == 0 || !e.Enabled() {
		return out, nil
	}
	ctx, cancel := e.queryContext(ctx)
	defer cancel()
	if err := e.readRiskEvents(ctx, out, refs, mergeRanges(refs, riskEventPad, riskEventRanges)); err != nil {
		return nil, err
	}
	var missing []AlertEventRef
	for _, r := range refs {
		if _, ok := out[r.AccountID][r.EventID]; !ok {
			missing = append(missing, r)
		}
	}
	if len(missing) == 0 {
		return out, nil
	}
	var late []timeRange
	if latePad > 0 {
		late = mergeRanges(missing, latePad, riskEventRanges)
	}
	if err := e.readRiskEvents(ctx, out, missing, late); err != nil {
		return nil, err
	}
	return out, nil
}

// timeRange is a closed [from, to] on event_time.
type timeRange struct{ from, to time.Time }

// mergeRanges is the refs' ranges widened by pad, overlaps merged, and then
// the closest neighbours merged until at most max remain.
func mergeRanges(refs []AlertEventRef, pad time.Duration, max int) []timeRange {
	rs := make([]timeRange, 0, len(refs))
	for _, r := range refs {
		rs = append(rs, timeRange{r.From.Add(-pad), r.To.Add(pad)})
	}
	sort.Slice(rs, func(i, j int) bool { return rs[i].from.Before(rs[j].from) })
	var out []timeRange
	for _, r := range rs {
		if n := len(out); n > 0 && !r.from.After(out[n-1].to) {
			if r.to.After(out[n-1].to) {
				out[n-1].to = r.to
			}
			continue
		}
		out = append(out, r)
	}
	// ponytail: quadratic in the ranges left after merging overlaps, a few
	// dozen for a month of alerts.
	for len(out) > max {
		best := 1
		for i := 2; i < len(out); i++ {
			if out[i].from.Sub(out[i-1].to) < out[best].from.Sub(out[best-1].to) {
				best = i
			}
		}
		out[best-1].to = out[best].to
		out = append(out[:best], out[best+1:]...)
	}
	return out
}

// readRiskEvents adds to out the latest risk columns of the refs' events,
// restricted to ranges when there are any.
func (e *MonitoringEvents) readRiskEvents(ctx context.Context, out map[string]map[string]AlertRiskEvent, refs []AlertEventRef, ranges []timeRange) error {
	ids := make([]string, 0, len(refs))
	var accounts []string
	want := make(map[string]map[string]bool)
	for _, r := range refs {
		if want[r.AccountID] == nil {
			want[r.AccountID] = map[string]bool{}
			accounts = append(accounts, r.AccountID)
		}
		if !want[r.AccountID][r.EventID] {
			want[r.AccountID][r.EventID] = true
			ids = append(ids, r.EventID)
		}
	}
	args := []any{ch.Named("event_ids", ids), ch.Named("accounts", accounts)}
	var within []string
	for i, r := range ranges {
		within = append(within, fmt.Sprintf("event_time BETWEEN {f%d:DateTime64(3)} AND {t%d:DateTime64(3)}", i, i))
		args = append(args, ch.DateNamed(fmt.Sprintf("f%d", i), r.from.UTC(), ch.MilliSeconds), ch.DateNamed(fmt.Sprintf("t%d", i), r.to.UTC(), ch.MilliSeconds))
	}
	where := ""
	if len(within) > 0 {
		where = " AND (" + strings.Join(within, " OR ") + ")"
	}
	query := `
		SELECT acct, toString(eid), latest.1, latest.2, latest.3
		FROM (
			SELECT account_id AS acct, event_id AS eid, -- not aliased as the columns: WHERE would resolve to the alias and miss the key
			       argMax((ifNull(risk_status, ''), ifNull(event_risk_severity, ''), ifNull(region, '')),
			              (ingested_at, event_time)) AS latest
			FROM ` + e.tbl(ctx) + `
			WHERE account_id IN {accounts:Array(String)}
			  AND event_id IN {event_ids:Array(String)}` + where + `
			GROUP BY account_id, event_id
		)`
	rows, err := e.client.Conn().Query(ctx, query, args...)
	if err != nil {
		return err
	}
	defer rows.Close()
	for rows.Next() {
		var (
			ev   AlertRiskEvent
			acct string
		)
		if err := rows.Scan(&acct, &ev.EventID, &ev.RiskStatus, &ev.EventRiskSeverity, &ev.Region); err != nil {
			return err
		}
		ev.EventID = strings.TrimSpace(ev.EventID)
		ev.RiskStatus = strings.TrimSpace(ev.RiskStatus)
		ev.EventRiskSeverity = strings.TrimSpace(ev.EventRiskSeverity)
		ev.Region = strings.TrimSpace(ev.Region)
		if !want[acct][ev.EventID] {
			continue // another account's event of a requested id
		}
		if out[acct] == nil {
			out[acct] = map[string]AlertRiskEvent{}
		}
		out[acct][ev.EventID] = ev
	}
	return rows.Err()
}

// EventsByID reads the latest version (FINAL on the event_id key) of every
// requested event in ONE query and returns them keyed by event_id; events
// that are not in the table are simply absent. It is how the anomaly
// endpoints join alerts to log_events without a ClickHouse query per alert.
