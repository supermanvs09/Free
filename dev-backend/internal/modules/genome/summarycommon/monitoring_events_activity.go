package summarycommon

import (
	"context"
	"fmt"
	"time"
)

// VolumeBucket selects the call-volume bucket function.
type VolumeBucket string

const (
	VolumeBucketDay  VolumeBucket = "day"  // toStartOfDay(event_time, 'UTC')
	VolumeBucketHour VolumeBucket = "hour" // toStartOfHour(event_time, 'UTC')
)

// IdentityVolumePoint is one call-volume bucket.
type IdentityVolumePoint struct {
	Bucket time.Time
	Calls  uint64
}

// Volume returns unique call counts per UTC day or UTC hour bucket inside
// [from, to) using HyperLogLog++ uniqCombined64(event_id).
func (e *MonitoringEvents) Volume(ctx context.Context, accounts []string, sourceType, identityName string, from, to time.Time, bucket VolumeBucket) ([]IdentityVolumePoint, error) {
	if !e.Enabled() {
		return nil, ErrMonitoringEventsNotConfigured
	}
	if len(accounts) == 0 {
		return []IdentityVolumePoint{}, nil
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
	rows, err := e.conn.Query(ctx, q, identityWindowArgs(accounts, sourceType, identityName, from, to)...)
	if err != nil {
		return nil, fmt.Errorf("log_events volume: %w", err)
	}
	defer rows.Close()
	out := []IdentityVolumePoint{}
	for rows.Next() {
		var p IdentityVolumePoint
		if err := rows.Scan(&p.Bucket, &p.Calls); err != nil {
			return nil, fmt.Errorf("log_events volume: %w", err)
		}
		p.Bucket = p.Bucket.UTC()
		out = append(out, p)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("log_events volume: %w", err)
	}
	return out, nil
}

// IdentityRecentCall is one row of the recent-calls table (never reading request_parameters).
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

// RecentCallsCursor is the keyset position of a recent-calls page.
type RecentCallsCursor struct {
	EventTime time.Time
	EventID   string
}

// RecentCalls reads the identity's events inside [from, to), newest first,
// deduplicated per event_id via argMax without FINAL.
func (e *MonitoringEvents) RecentCalls(ctx context.Context, accounts []string, sourceType, identityName string, from, to time.Time, before *RecentCallsCursor, limit int) ([]IdentityRecentCall, error) {
	return e.RecentCallsPage(ctx, accounts, sourceType, identityName, from, to, before, 0, limit)
}
