package common

import (
	"context"
	"fmt"
	"time"

	"github.com/lib/pq"
	"nhi-backend-api/internal/platform/scope"
)

// ScopedMonitoringKey makes account isolation part of the grouping key.
type ScopedMonitoringKey struct{ AccountID, SourceType, IdentityName string }

type GroupedAnomalyStat struct {
	Key       ScopedMonitoringKey
	Dimension string
	State     string
	LatestDay time.Time
	Count     int
}

// NormalizeAnomalyWindow ensures the anomaly count has a bounded range.
// No bounds means last 24h. End-only means preceding 24h. Start-only ends now.
func NormalizeAnomalyWindow(from, to *time.Time, now time.Time) (time.Time, time.Time, error) {
	now = now.UTC().Truncate(time.Second)
	if from == nil && to == nil {
		f, t := now.Add(-24*time.Hour), now
		from, to = &f, &t
	} else if from == nil {
		f := to.Add(-24 * time.Hour)
		from = &f
	} else if to == nil {
		t := now
		to = &t
	}
	if !from.Before(*to) || to.Sub(*from) > 31*24*time.Hour {
		return time.Time{}, time.Time{}, fmt.Errorf("from must be before to and the window must not exceed 31 days")
	}
	return from.UTC(), to.UTC(), nil
}

// GroupedAnomalyStats groups exactly like the anomalies API: account,
// source, baseline identity, dimension, jsonb observed value and state.
// For the daily chart the group is assigned to the UTC day of its newest
// alert within the window (so adding daily buckets does not double-count a
// group). Results are grouped again to avoid transferring one row per alert.
// A caller-provided key must also be in the authenticated account scope.
func GroupedAnomalyStats(ctx context.Context, sc *scope.DataScope, keys []ScopedMonitoringKey, from, to time.Time) ([]GroupedAnomalyStat, error) {
	out := []GroupedAnomalyStat{}
	if sc == nil || len(sc.AccountIDs) == 0 || len(keys) == 0 {
		return out, nil
	}
	if !from.Before(to) {
		return nil, fmt.Errorf("invalid anomaly window")
	}
	accounts := make(pq.StringArray, 0, len(keys))
	types := make(pq.StringArray, 0, len(keys))
	names := make(pq.StringArray, 0, len(keys))
	seen := map[ScopedMonitoringKey]bool{}
	for _, k := range keys {
		if k.AccountID == "" || k.SourceType == "" || k.IdentityName == "" || seen[k] {
			continue
		}
		seen[k] = true
		accounts = append(accounts, k.AccountID)
		types = append(types, k.SourceType)
		names = append(names, k.IdentityName)
	}
	if len(accounts) == 0 {
		return out, nil
	}
	q := `WITH requested AS (
 SELECT DISTINCT account_id, source_type, identity_name
 FROM unnest($1::text[], $2::text[], $3::text[]) AS k(account_id, source_type, identity_name)
), groups AS (
 SELECT a.account_id,a.source_type,a.identity_name,a.dimension,a.status,
        COALESCE(a.observed_value::jsonb,'null'::jsonb) AS observed,MAX(a.created_at) AS latest_at
 FROM ` + sc.Table("alerts") + ` a
 JOIN requested k ON k.account_id=a.account_id AND k.source_type=a.source_type AND k.identity_name=a.identity_name
 WHERE a.account_id=ANY($4::text[]) AND a.created_at >= $5 AND a.created_at < $6
 GROUP BY a.account_id,a.source_type,a.identity_name,a.dimension,a.status,COALESCE(a.observed_value::jsonb,'null'::jsonb)
)
SELECT account_id,source_type,identity_name,dimension,status,
       date_trunc('day',latest_at AT TIME ZONE 'UTC') AS day, COUNT(*)
FROM groups
GROUP BY account_id,source_type,identity_name,dimension,status,date_trunc('day',latest_at AT TIME ZONE 'UTC')`
	rows, err := sc.DB.QueryContext(ctx, q, accounts, types, names, pq.Array(sc.AccountIDs), from, to)
	if err != nil {
		return nil, WrapMonitoringErr(ctx, "group anomaly counts", err)
	}
	defer rows.Close()
	for rows.Next() {
		var r GroupedAnomalyStat
		if err := rows.Scan(&r.Key.AccountID, &r.Key.SourceType, &r.Key.IdentityName, &r.Dimension, &r.State, &r.LatestDay, &r.Count); err != nil {
			return nil, WrapMonitoringErr(ctx, "scan anomaly groups", err)
		}
		r.LatestDay = time.Date(r.LatestDay.Year(), r.LatestDay.Month(), r.LatestDay.Day(), 0, 0, 0, 0, time.UTC)
		out = append(out, r)
	}
	return out, WrapMonitoringErr(ctx, "group anomaly counts", rows.Err())
}
