package summarycommon

import (
	"context"
	"fmt"
	"strings"
	"time"

	ch "github.com/ClickHouse/clickhouse-go/v2"

	"nhi-backend-api/internal/modules/genome/common"
)

// LatestActivityTime finds the latest event time for the identity without FINAL.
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
	query := `SELECT maxOrNull(event_time) FROM ` + e.tbl(ctx) + `
       WHERE account_id IN {accounts:Array(String)}
         AND source_type = {source_type:String}
         AND ` + common.GenomeIdentityEquals(sourceType, identityName) + `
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

// RecentCallsPage reads one bounded page inside [from, to), deduplicating each
// event_id via ORDER BY ingested_at DESC, event_time DESC LIMIT 1 BY event_id
// without FINAL, argMax(tuple(...)), or cyclic aliases so ClickHouse PREWHERE
// prunes granules cleanly.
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
	where := identityWindowSQL(sourceType, identityName)
	args := identityWindowArgs(accounts, sourceType, identityName, from, to)
	cursor := ""
	if before != nil {
		where += ` AND event_time <= {before_time:DateTime64(3)}`
		cursor = ` WHERE (event_time, event_id) < ({before_time:DateTime64(3)}, {before_id:String})`
		args = append(args, ch.DateNamed("before_time", before.EventTime.UTC(), ch.MilliSeconds), ch.Named("before_id", before.EventID))
	}
	scanLimit := (offset + uint64(limit)) * 6
	if scanLimit < 2000 {
		scanLimit = 2000
	}
	if scanLimit > 50000 {
		scanLimit = 50000
	}
	args = append(args, ch.Named("scan_limit", scanLimit), ch.Named("limit", uint32(limit)), ch.Named("offset", offset))
	query := `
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
				WHERE` + where + `
				ORDER BY event_time DESC, ingested_at DESC
				LIMIT {scan_limit:UInt64}
			)
			ORDER BY ingested_at DESC, event_time DESC
			LIMIT 1 BY event_id
		)` + cursor + `
		ORDER BY event_time DESC, event_id DESC
		LIMIT {limit:UInt32} OFFSET {offset:UInt64}
	`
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

// RecentCallCount counts distinct event_id values in [from, to) without FINAL.
func (e *MonitoringEvents) RecentCallCount(ctx context.Context, accounts []string, sourceType, identityName string, from, to time.Time) (uint64, error) {
	if !e.Enabled() {
		return 0, ErrMonitoringEventsNotConfigured
	}
	if len(accounts) == 0 {
		return 0, nil
	}
	where := identityWindowSQL(sourceType, identityName)
	args := identityWindowArgs(accounts, sourceType, identityName, from, to)
	query := `SELECT uniqCombined64(event_id) FROM ` + e.tbl(ctx) + ` WHERE` + where
	ctx, cancel := e.queryContext(ctx)
	defer cancel()
	var n uint64
	if err := e.conn.QueryRow(ctx, query, args...).Scan(&n); err != nil {
		return 0, fmt.Errorf("recent activity count: %w", err)
	}
	return n, nil
}

// DailyActivityVolume returns UTC daily call counts.
func (e *MonitoringEvents) DailyActivityVolume(ctx context.Context, accounts []string, sourceType, identityName string, from, to time.Time) ([]IdentityVolumePoint, error) {
	return e.Volume(ctx, accounts, sourceType, identityName, from, to, VolumeBucketDay)
}

// HourlyActivityVolume returns UTC hourly call counts.
func (e *MonitoringEvents) HourlyActivityVolume(ctx context.Context, accounts []string, sourceType, identityName string, from, to time.Time) ([]IdentityVolumePoint, error) {
	return e.Volume(ctx, accounts, sourceType, identityName, from, to, VolumeBucketHour)
}
