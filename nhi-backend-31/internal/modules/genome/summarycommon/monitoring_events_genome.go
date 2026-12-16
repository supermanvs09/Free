package summarycommon

import (
	"context"
	"fmt"
	"time"

	ch "github.com/ClickHouse/clickhouse-go/v2"
)

// IdentityActionCount is one typical_actions group.
type IdentityActionCount struct {
	EventSource string
	EventName   string
	Calls       uint64
}

func (e *MonitoringEvents) TypicalActions(ctx context.Context, accounts []string, sourceType, identityName string, from, to time.Time, limit int) ([]IdentityActionCount, error) {
	if !e.Enabled() {
		return nil, ErrMonitoringEventsNotConfigured
	}
	if len(accounts) == 0 {
		return []IdentityActionCount{}, nil
	}
	q := `SELECT toString(event_source) AS ev_source, toString(event_name) AS ev_name, uniqCombined64(event_id) AS calls
	      FROM ` + e.tbl(ctx) + `
	      WHERE` + identityWindowSQL(sourceType, identityName) + `
	      GROUP BY ev_source, ev_name
	      ORDER BY calls DESC, ev_source, ev_name
	      LIMIT {limit:UInt32}`
	args := append(identityWindowArgs(accounts, sourceType, identityName, from, to), ch.Named("limit", uint32(limit)))
	ctx, cancel := e.queryContext(ctx)
	defer cancel()
	rows, err := e.conn.Query(ctx, q, args...)
	if err != nil {
		return nil, fmt.Errorf("log_events typical actions: %w", err)
	}
	defer rows.Close()
	out := []IdentityActionCount{}
	for rows.Next() {
		var a IdentityActionCount
		if err := rows.Scan(&a.EventSource, &a.EventName, &a.Calls); err != nil {
			return nil, fmt.Errorf("log_events typical actions: %w", err)
		}
		out = append(out, a)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("log_events typical actions: %w", err)
	}
	return out, nil
}

// IdentityResourceCount is one typical_resources row.
type IdentityResourceCount struct {
	ResourceARN  string
	Calls        uint64
	ResourceType string
}

func (e *MonitoringEvents) TypicalResources(ctx context.Context, accounts []string, sourceType, identityName string, from, to time.Time, limit int) ([]IdentityResourceCount, error) {
	if !e.Enabled() {
		return nil, ErrMonitoringEventsNotConfigured
	}
	if len(accounts) == 0 {
		return []IdentityResourceCount{}, nil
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
	args := append(identityWindowArgs(accounts, sourceType, identityName, from, to), ch.Named("limit", uint32(limit)))
	ctx, cancel := e.queryContext(ctx)
	defer cancel()
	rows, err := e.conn.Query(ctx, q, args...)
	if err != nil {
		return nil, fmt.Errorf("log_events typical resources: %w", err)
	}
	defer rows.Close()
	out := []IdentityResourceCount{}
	for rows.Next() {
		var r IdentityResourceCount
		if err := rows.Scan(&r.ResourceARN, &r.Calls, &r.ResourceType); err != nil {
			return nil, fmt.Errorf("log_events typical resources: %w", err)
		}
		out = append(out, r)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("log_events typical resources: %w", err)
	}
	return out, nil
}

// IdentityScheduleCell is one activity_schedule cell.
type IdentityScheduleCell struct {
	DayOfWeek uint8
	Hour      uint8
	Calls     uint64
}

func (e *MonitoringEvents) ActivitySchedule(ctx context.Context, accounts []string, sourceType, identityName string, from, to time.Time) ([]IdentityScheduleCell, error) {
	if !e.Enabled() {
		return nil, ErrMonitoringEventsNotConfigured
	}
	if len(accounts) == 0 {
		return []IdentityScheduleCell{}, nil
	}
	q := `SELECT toDayOfWeek(event_time) AS day_of_week, toHour(event_time) AS hour, uniqCombined64(event_id) AS calls
	      FROM ` + e.tbl(ctx) + `
	      WHERE` + identityWindowSQL(sourceType, identityName) + `
	      GROUP BY day_of_week, hour
	      ORDER BY day_of_week, hour`
	ctx, cancel := e.queryContext(ctx)
	defer cancel()
	rows, err := e.conn.Query(ctx, q, identityWindowArgs(accounts, sourceType, identityName, from, to)...)
	if err != nil {
		return nil, fmt.Errorf("log_events activity schedule: %w", err)
	}
	defer rows.Close()
	out := []IdentityScheduleCell{}
	for rows.Next() {
		var c IdentityScheduleCell
		if err := rows.Scan(&c.DayOfWeek, &c.Hour, &c.Calls); err != nil {
			return nil, fmt.Errorf("log_events activity schedule: %w", err)
		}
		out = append(out, c)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("log_events activity schedule: %w", err)
	}
	return out, nil
}

// IdentityDimensionValueCount is one fingerprint point.
type IdentityDimensionValueCount struct {
	Dimension string
	Value     string
	Calls     uint64
}

func (e *MonitoringEvents) Fingerprint(ctx context.Context, accounts []string, sourceType, identityName string, from, to time.Time, dimensions []string, perDimension int) ([]IdentityDimensionValueCount, error) {
	if !e.Enabled() {
		return nil, ErrMonitoringEventsNotConfigured
	}
	if len(accounts) == 0 || len(dimensions) == 0 || perDimension < 1 {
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
	args := append(identityWindowArgs(accounts, sourceType, identityName, from, to),
		ch.Named("dimensions", dimensions), ch.Named("per_dimension", uint32(perDimension)))
	ctx, cancel := e.queryContext(ctx)
	defer cancel()
	rows, err := e.conn.Query(ctx, q, args...)
	if err != nil {
		return nil, fmt.Errorf("log_events fingerprint: %w", err)
	}
	defer rows.Close()
	out := []IdentityDimensionValueCount{}
	for rows.Next() {
		var p IdentityDimensionValueCount
		if err := rows.Scan(&p.Dimension, &p.Value, &p.Calls); err != nil {
			return nil, fmt.Errorf("log_events fingerprint: %w", err)
		}
		out = append(out, p)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("log_events fingerprint: %w", err)
	}
	return out, nil
}
