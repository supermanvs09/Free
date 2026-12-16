package summarycommon

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"

	ch "github.com/ClickHouse/clickhouse-go/v2"
	"github.com/ClickHouse/clickhouse-go/v2/lib/driver"

	"nhi-backend-api/internal/modules/genome/common"
	chclient "nhi-backend-api/internal/platform/clickhouse"
)

// MonitoringEvents reads the behaviour pipeline's ClickHouse event table
// (log_events) for the NHI Genome endpoints. Read-only.
type MonitoringEvents struct {
	conn    driver.Conn
	table   string
	timeout time.Duration
	client  *chclient.Client
}

type AlertRiskEvent struct {
	EventID           string
	RiskStatus        string
	EventRiskSeverity string
	Region            string
}

// ErrMonitoringEventsNotConfigured is returned by every reader when no
// monitoring ClickHouse is configured or answering right now.
var ErrMonitoringEventsNotConfigured = errors.New("monitoring clickhouse is not configured")

func (e *MonitoringEvents) AlertRiskEvents(
	ctx context.Context,
	eventIDs []string,
) (map[string]AlertRiskEvent, error) {
	output := make(map[string]AlertRiskEvent, len(eventIDs))
	if len(eventIDs) == 0 || !e.Enabled() {
		return output, nil
	}

	queryCtx, cancel := e.queryContext(ctx)
	defer cancel()

	query := `
		SELECT
			event_id,
			toString(risk_status) AS ev_risk_status,
			toString(event_risk_severity) AS ev_risk_severity
		FROM ` + e.tbl(queryCtx) + `
		WHERE event_id IN {event_ids:Array(String)}
		ORDER BY ingested_at DESC, event_time DESC
		LIMIT 1 BY event_id
	`

	rows, err := e.conn.Query(queryCtx, query, ch.Named("event_ids", eventIDs))
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	for rows.Next() {
		var event AlertRiskEvent
		if err := rows.Scan(&event.EventID, &event.RiskStatus, &event.EventRiskSeverity); err != nil {
			return nil, err
		}
		event.EventID = strings.TrimSpace(event.EventID)
		event.RiskStatus = strings.TrimSpace(event.RiskStatus)
		event.EventRiskSeverity = strings.TrimSpace(event.EventRiskSeverity)
		if event.EventID != "" {
			output[event.EventID] = event
		}
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	return output, nil
}

// NewMonitoringEvents wraps the monitoring ClickHouse client and registers a
// default shared Genome ClickHouse handle in genome/common when needed.
func NewMonitoringEvents(client *chclient.Client, database string) *MonitoringEvents {
	if client == nil {
		return nil
	}
	table := "`" + client.Table() + "`"
	if database != "" {
		table = "`" + database + "`." + table
	}
	_ = common.NewMonitoringEventsWithConn(client.Conn(), database, client.Table(), client.Timeout(), client)
	return &MonitoringEvents{conn: client.Conn(), table: table, timeout: client.Timeout(), client: client}
}

// NewMonitoringEventsWithConn constructs a summarycommon ClickHouse reader from
// an explicit driver.Conn (used in tests and custom wiring).
func NewMonitoringEventsWithConn(conn driver.Conn, database, tableName string, timeout time.Duration) *MonitoringEvents {
	if conn == nil {
		return nil
	}
	tableName = strings.TrimSpace(tableName)
	if tableName == "" {
		tableName = common.MonitoringEventsTable
	}
	table := "`" + tableName + "`"
	if database != "" {
		table = "`" + database + "`." + table
	}
	if timeout <= 0 {
		timeout = 5 * time.Second
	}
	return &MonitoringEvents{conn: conn, table: table, timeout: timeout}
}

// Enabled reports whether the event table can be queried. Safe on nil.
func (e *MonitoringEvents) Enabled() bool {
	if e == nil || e.conn == nil {
		return false
	}
	if e.client != nil {
		return e.client.Up()
	}
	return true
}

func (e *MonitoringEvents) tbl(ctx context.Context) string {
	if e.client != nil && e.client.PerTenant() {
		return e.client.TableFor(ctx)
	}
	return e.table
}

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
	return ` account_id IN {accounts:Array(String)}
	  AND source_type = {source_type:String}
	  AND ` + common.GenomeIdentityEquals(sourceType, identityName) + `
	  AND event_time >= {from:DateTime64(3)}
	  AND event_time < {to:DateTime64(3)} `
}

func identityWindowArgs(accounts []string, sourceType, identityName string, from, to time.Time) []any {
	return []any{
		ch.Named("accounts", accounts),
		ch.Named("source_type", sourceType),
		ch.Named("identity_name", identityName),
		ch.DateNamed("from", from.UTC(), ch.MilliSeconds),
		ch.DateNamed("to", to.UTC(), ch.MilliSeconds),
	}
}

// TotalCalls returns unique call count for the identity inside [from, to)
// using HyperLogLog++ uniqCombined64(event_id).
func (e *MonitoringEvents) TotalCalls(ctx context.Context, accounts []string, sourceType, identityName string, from, to time.Time) (uint64, error) {
	if !e.Enabled() {
		return 0, ErrMonitoringEventsNotConfigured
	}
	if len(accounts) == 0 {
		return 0, nil
	}
	q := `SELECT uniqCombined64(event_id) FROM ` + e.tbl(ctx) + ` WHERE` + identityWindowSQL(sourceType, identityName)
	ctx, cancel := e.queryContext(ctx)
	defer cancel()
	var total uint64
	if err := e.conn.QueryRow(ctx, q, identityWindowArgs(accounts, sourceType, identityName, from, to)...).Scan(&total); err != nil {
		return 0, fmt.Errorf("log_events total calls: %w", err)
	}
	return total, nil
}

// LastSeen returns maxOrNull(event_time) for the identity, checking the recent
// 35-day monthly partitions first before scanning older archive partitions.
func (e *MonitoringEvents) LastSeen(ctx context.Context, accounts []string, sourceType, identityName string) (*time.Time, error) {
	if !e.Enabled() {
		return nil, ErrMonitoringEventsNotConfigured
	}
	if len(accounts) == 0 {
		return nil, nil
	}
	cutoff := time.Now().UTC().Add(-35 * 24 * time.Hour)
	baseWhere := `account_id IN {accounts:Array(String)}
	        AND source_type = {source_type:String}
	        AND ` + common.GenomeIdentityEquals(sourceType, identityName)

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
		ch.Named("accounts", accounts),
		ch.Named("source_type", sourceType),
		ch.Named("identity_name", identityName),
		ch.DateNamed("cutoff", cutoff, ch.MilliSeconds),
	).Scan(&last); err != nil {
		return nil, fmt.Errorf("log_events last seen: %w", err)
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
		ch.Named("accounts", accounts),
		ch.Named("source_type", sourceType),
		ch.Named("identity_name", identityName),
		ch.DateNamed("cutoff", cutoff, ch.MilliSeconds),
	).Scan(&last); err != nil {
		return nil, fmt.Errorf("log_events last seen: %w", err)
	}
	if last == nil || last.IsZero() || last.Year() <= 1970 {
		return nil, nil
	}
	t := last.UTC()
	return &t, nil
}

// GenomeWorkloadFacts delegates to common.ReadGenomeWorkloadFactsCached so
// summarycommon and common share a single 2m/30m SWR cache.
func (e *MonitoringEvents) GenomeWorkloadFacts(
	ctx context.Context,
	accounts []string,
	keys []MonitoringKey,
) (map[MonitoringKey]common.GenomeWorkloadFact, error) {
	if !e.Enabled() {
		return nil, ErrMonitoringEventsNotConfigured
	}
	ckeys := make([]common.MonitoringKey, 0, len(keys))
	for _, k := range keys {
		ckeys = append(ckeys, common.MonitoringKey{SourceType: k.SourceType, IdentityName: k.IdentityName})
	}
	facts, err := common.ReadGenomeWorkloadFactsCached(ctx, e.conn, e.tbl(ctx), e.timeout, accounts, ckeys)
	if err != nil {
		return nil, err
	}
	out := make(map[MonitoringKey]common.GenomeWorkloadFact, len(facts))
	for k, f := range facts {
		out[MonitoringKey{SourceType: k.SourceType, IdentityName: k.IdentityName}] = f
	}
	return out, nil
}

// WorkloadFacts preserves chclient.WorkloadFacts compatibility via the shared
// cached GenomeWorkloadFacts reader.
func (e *MonitoringEvents) WorkloadFacts(ctx context.Context, accounts []string, keys []MonitoringKey) (map[MonitoringKey]chclient.WorkloadFacts, error) {
	facts, err := e.GenomeWorkloadFacts(ctx, accounts, keys)
	if err != nil {
		return nil, fmt.Errorf("log_events workload facts: %w", err)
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
