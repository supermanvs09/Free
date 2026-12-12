package summarycommon

import (
	"context"
	"fmt"
	"strings"
	"time"

	ch "github.com/ClickHouse/clickhouse-go/v2"
	chclient "nhi-backend-api/internal/platform/clickhouse"
)

// LatestActivityTime finds the latest event visible to the same account,
// source type and exact previous-code identity key used by RecentCallsPage.
// It is independent of the volume window. Every version of an event has the
// same event_time, so it reads without FINAL (which would stop ClickHouse
// using the p_identity projection).
func (e *MonitoringEvents) LatestActivityTime(ctx context.Context, accounts []string, sourceType, identityName string, asOf time.Time) (*time.Time, error) {
	if !e.Enabled() {
		return nil, ErrMonitoringEventsNotConfigured
	}
	if len(accounts) == 0 {
		return nil, nil
	}
	if strings.TrimSpace(sourceType) == "" || strings.TrimSpace(identityName) == "" {
		return nil, fmt.Errorf("source type and identity name are required")
	}
	predicate := chclient.IdentityEquals(sourceType, e.namesFrom(ctx))
	query := `SELECT maxOrNull(event_time) FROM ` + e.tbl(ctx) + `
       WHERE source_type = {source_type:String}
         AND has({accounts:Array(String)}, account_id)
         AND ` + predicate + `
         AND event_time <= {as_of:DateTime64(3)}`
	ctx, cancel := e.queryContext(ctx)
	defer cancel()
	var last *time.Time
	if err := e.conn.QueryRow(ctx, query, ch.Named("source_type", sourceType), ch.Named("accounts", accounts), ch.Named("identity_name", identityName), ch.DateNamed("as_of", asOf.UTC(), ch.MilliSeconds)).Scan(&last); err != nil {
		return nil, fmt.Errorf("latest activity: %w", err)
	}
	if last == nil {
		return nil, nil
	}
	t := last.UTC()
	return &t, nil
}

// RecentCallsPage reads one bounded page; OFFSET is used for page-number
// pagination and the cursor is used for keyset continuation, never both.
func (e *MonitoringEvents) RecentCallsPage(ctx context.Context, accounts []string, sourceType, identityName string, from, to time.Time, before *RecentCallsCursor, offset uint64, limit int) ([]IdentityRecentCall, error) {
	if !e.Enabled() {
		return nil, ErrMonitoringEventsNotConfigured
	}
	if limit < 1 {
		return []IdentityRecentCall{}, nil
	}
	if before != nil && offset != 0 {
		return nil, fmt.Errorf("cursor and offset cannot be combined")
	}
	if len(accounts) == 0 {
		return []IdentityRecentCall{}, nil
	}
	where := e.identityWindowSQL(ctx, sourceType)
	args := identityWindowArgs(accounts, sourceType, identityName, from, to)
	cursor := ""
	if before != nil {
		cursor = ` AND (event_time, event_id) < ({before_time:DateTime64(3)}, {before_id:String})`
		args = append(args, ch.DateNamed("before_time", before.EventTime.UTC(), ch.MilliSeconds), ch.Named("before_id", before.EventID))
	}
	args = append(args, ch.Named("limit", uint32(limit)), ch.Named("offset", offset))
	query := `SELECT event_id, event_time, event_name, event_source, source_ip, region, resource_arns, risk_status, event_risk_score
      FROM ` + e.tbl(ctx) + ` WHERE` + where + cursor + `
      ORDER BY event_time DESC, event_id DESC, ingested_at DESC
      LIMIT 1 BY event_id -- each event's newest version; FINAL would stop ClickHouse using the p_identity projection
      LIMIT {limit:UInt32} OFFSET {offset:UInt64}`
	ctx, cancel := e.queryContext(ctx)
	defer cancel()
	rows, err := e.conn.Query(ctx, query, args...)
	if err != nil {
		return nil, fmt.Errorf("recent activity page: %w", err)
	}
	defer rows.Close()
	out := []IdentityRecentCall{}
	for rows.Next() {
		var r IdentityRecentCall
		if err := rows.Scan(&r.EventID, &r.EventTime, &r.EventName, &r.EventSource, &r.SourceIP, &r.Region, &r.ResourceARNs, &r.RiskStatus, &r.EventRiskScore); err != nil {
			return nil, fmt.Errorf("recent activity row: %w", err)
		}
		r.EventTime = r.EventTime.UTC()
		out = append(out, r)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("recent activity rows: %w", err)
	}
	return out, nil
}

// RecentCallCount counts the events of the same window as RecentCallsPage.
func (e *MonitoringEvents) RecentCallCount(ctx context.Context, accounts []string, sourceType, identityName string, from, to time.Time) (uint64, error) {
	if !e.Enabled() {
		return 0, ErrMonitoringEventsNotConfigured
	}
	if len(accounts) == 0 {
		return 0, nil
	}
	where := e.identityWindowSQL(ctx, sourceType)
	args := identityWindowArgs(accounts, sourceType, identityName, from, to)
	query := `SELECT uniqExact(event_id) FROM ` + e.tbl(ctx) + ` WHERE` + where
	ctx, cancel := e.queryContext(ctx)
	defer cancel()
	var n uint64
	if err := e.conn.QueryRow(ctx, query, args...).Scan(&n); err != nil {
		return 0, fmt.Errorf("recent activity count: %w", err)
	}
	return n, nil
}

// DailyActivityVolume uses UTC calendar days without changing other volume APIs.
func (e *MonitoringEvents) DailyActivityVolume(ctx context.Context, accounts []string, sourceType, identityName string, from, to time.Time) ([]IdentityVolumePoint, error) {
	if !e.Enabled() {
		return nil, ErrMonitoringEventsNotConfigured
	}
	if len(accounts) == 0 {
		return []IdentityVolumePoint{}, nil
	}
	q := `SELECT toStartOfDay(event_time, 'UTC') AS bucket, uniqExact(event_id) AS calls FROM ` + e.tbl(ctx) + ` WHERE` + e.identityWindowSQL(ctx, sourceType) + ` GROUP BY bucket ORDER BY bucket`
	ctx, cancel := e.queryContext(ctx)
	defer cancel()
	rows, err := e.conn.Query(ctx, q, identityWindowArgs(accounts, sourceType, identityName, from, to)...)
	if err != nil {
		return nil, fmt.Errorf("daily activity volume: %w", err)
	}
	defer rows.Close()
	out := []IdentityVolumePoint{}
	for rows.Next() {
		var p IdentityVolumePoint
		if err := rows.Scan(&p.Bucket, &p.Calls); err != nil {
			return nil, err
		}
		p.Bucket = p.Bucket.UTC()
		out = append(out, p)
	}
	return out, rows.Err()
}
