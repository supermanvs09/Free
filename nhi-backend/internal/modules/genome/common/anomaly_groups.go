package common

import (
	"context"
	"database/sql"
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
	// Critical and Unranked count the groups whose highest stored severity
	// (alert_hourly_severity) is Critical, or not known yet. Ranked: the rollup was
	// ready, so the severity sync covers these alerts and the counts stand
	// in for a separate severity read.
	Critical, Unranked int
	Ranked             bool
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
	h1, h2, rollup := anomalyHours(ctx, sc, from, to)
	q := `WITH requested AS (
 SELECT DISTINCT account_id, source_type, identity_name
 FROM unnest($1::text[], $2::text[], $3::text[]) AS k(account_id, source_type, identity_name)
), src AS (` + rollupBranch(sc, rollup, "g.last_at") + `
 SELECT a.account_id,a.source_type,a.identity_name,a.dimension,a.status,` + AlertGroupHashSQL + ` AS value_hash,a.created_at AS at,COALESCE(s.rank,0) AS rank
 FROM ` + sc.Table("alerts") + ` a
 JOIN requested k ON k.account_id=a.account_id AND k.source_type=a.source_type AND k.identity_name=a.identity_name
 LEFT JOIN ` + sc.Table("alert_hourly_severity") + ` s ON s.alert_id=a.id
 WHERE a.account_id=ANY($4::text[]) AND ((a.created_at >= $5 AND a.created_at < $7) OR (a.created_at >= $8 AND a.created_at < $6))
), groups AS (
 SELECT account_id,source_type,identity_name,dimension,status,MAX(at) AS latest_at,MAX(rank) AS rank
 FROM src GROUP BY account_id,source_type,identity_name,dimension,status,value_hash
)
SELECT account_id,source_type,identity_name,dimension,status,
       date_trunc('day',latest_at AT TIME ZONE 'UTC') AS day, COUNT(*),
       COUNT(*) FILTER (WHERE rank = 6), COUNT(*) FILTER (WHERE rank = 0)
FROM groups
GROUP BY account_id,source_type,identity_name,dimension,status,date_trunc('day',latest_at AT TIME ZONE 'UTC')`
	err := HashGrouped(ctx, sc.DB, func(tx *sql.Tx) error {
		rows, err := tx.QueryContext(ctx, q, accounts, types, names, pq.Array(sc.AccountIDs), from, to, h1, h2)
		if err != nil {
			return err
		}
		defer rows.Close()
		for rows.Next() {
			var r GroupedAnomalyStat
			if err := rows.Scan(&r.Key.AccountID, &r.Key.SourceType, &r.Key.IdentityName, &r.Dimension, &r.State, &r.LatestDay, &r.Count, &r.Critical, &r.Unranked); err != nil {
				return err
			}
			r.LatestDay = time.Date(r.LatestDay.Year(), r.LatestDay.Month(), r.LatestDay.Day(), 0, 0, 0, 0, time.UTC)
			r.Ranked = rollup
			out = append(out, r)
		}
		return rows.Err()
	})
	if err != nil {
		return nil, WrapMonitoringErr(ctx, "group anomaly counts", err)
	}
	return out, nil
}

// DailyAnomalyGroups counts, per UTC day, the distinct anomaly groups (as
// GroupedAnomalyStats groups them) with at least one alert that day. A group
// that recurs is counted on every day it fired; GroupedAnomalyStats' LatestDay
// put every recurring group on today and drew a false spike.
func DailyAnomalyGroups(ctx context.Context, sc *scope.DataScope, keys []ScopedMonitoringKey, from, to time.Time) (map[string]int, error) {
	out := map[string]int{}
	if sc == nil || len(sc.AccountIDs) == 0 || len(keys) == 0 {
		return out, nil
	}
	if !from.Before(to) {
		return nil, fmt.Errorf("invalid anomaly window")
	}
	accounts := make(pq.StringArray, 0, len(keys))
	types := make(pq.StringArray, 0, len(keys))
	names := make(pq.StringArray, 0, len(keys))
	for _, k := range keys {
		if k.AccountID != "" && k.SourceType != "" && k.IdentityName != "" {
			accounts, types, names = append(accounts, k.AccountID), append(types, k.SourceType), append(names, k.IdentityName)
		}
	}
	h1, h2, rollup := anomalyHours(ctx, sc, from, to)
	dayRollup := ""
	if rollup {
		dayRollup = `
   SELECT g.account_id,g.source_type,g.identity_name,g.dimension,g.status,g.value_hash
   FROM ` + sc.Table("alert_hourly_groups") + ` g
   JOIN requested k ON k.account_id=g.account_id AND k.source_type=g.source_type AND k.identity_name=g.identity_name
   WHERE g.account_id=ANY($4::text[]) AND g.hour >= $7 AND g.hour < $8 AND g.hour >= d.day_from AND g.hour < d.day_to
  UNION ALL`
	}
	// One DISTINCT per UTC day: each day's hash table fits in work_mem,
	// where one over the whole window spilled (30 days: 16s -> 7s). The
	// partial edge hours are read from alerts once (edge), not per day.
	q := `WITH requested AS (
 SELECT DISTINCT account_id, source_type, identity_name
 FROM unnest($1::text[], $2::text[], $3::text[]) AS k(account_id, source_type, identity_name)
), edge AS MATERIALIZED (
 SELECT date_trunc('day', a.created_at AT TIME ZONE 'UTC') AS day,
        a.account_id,a.source_type,a.identity_name,a.dimension,a.status,` + AlertGroupHashSQL + ` AS value_hash
 FROM ` + sc.Table("alerts") + ` a
 JOIN requested k ON k.account_id=a.account_id AND k.source_type=a.source_type AND k.identity_name=a.identity_name
 WHERE a.account_id=ANY($4::text[]) AND ((a.created_at >= $5 AND a.created_at < $7) OR (a.created_at >= $8 AND a.created_at < $6))
), days AS (
 SELECT d AT TIME ZONE 'UTC' AS day_from, (d + interval '1 day') AT TIME ZONE 'UTC' AS day_to, d AS day
 FROM generate_series(date_trunc('day', $5::timestamptz AT TIME ZONE 'UTC'), $6::timestamptz AT TIME ZONE 'UTC', interval '1 day') AS d
)
SELECT d.day, c.n FROM days d CROSS JOIN LATERAL (
 SELECT count(*) AS n FROM (
  SELECT DISTINCT account_id,source_type,identity_name,dimension,status,value_hash FROM (` + dayRollup + `
   SELECT account_id,source_type,identity_name,dimension,status,value_hash FROM edge e WHERE e.day = d.day
  ) s
 ) x
) c WHERE c.n > 0`
	err := HashGrouped(ctx, sc.DB, func(tx *sql.Tx) error {
		rows, err := tx.QueryContext(ctx, q, accounts, types, names, pq.Array(sc.AccountIDs), from, to, h1, h2)
		if err != nil {
			return err
		}
		defer rows.Close()
		for rows.Next() {
			var day time.Time
			var n int
			if err := rows.Scan(&day, &n); err != nil {
				return err
			}
			out[day.Format("2006-01-02")] = n
		}
		return rows.Err()
	})
	if err != nil {
		return nil, WrapMonitoringErr(ctx, "daily anomaly groups", err)
	}
	return out, nil
}

// anomalyHours is the rollup's share of [from, to): its full UTC hours when
// the tenant's rollup is ready, none otherwise (h1 = h2 = to: raw alerts
// cover the whole window).
func anomalyHours(ctx context.Context, sc *scope.DataScope, from, to time.Time) (h1, h2 time.Time, rollup bool) {
	if RollupReady(ctx, sc) {
		h1, h2 = HourEdges(from, to)
		return h1, h2, true
	}
	return to.UTC(), to.UTC(), false
}

// rollupBranch selects the requested keys' rollup rows of the full hours
// [$7, $8) as src rows (key, value_hash, at), followed by UNION ALL; "" when
// the rollup is not used.
func rollupBranch(sc *scope.DataScope, rollup bool, at string) string {
	if !rollup {
		return ""
	}
	return `
 SELECT g.account_id,g.source_type,g.identity_name,g.dimension,g.status,g.value_hash,` + at + ` AS at,g.max_rank AS rank
 FROM ` + sc.Table("alert_hourly_groups") + ` g
 JOIN requested k ON k.account_id=g.account_id AND k.source_type=g.source_type AND k.identity_name=g.identity_name
 WHERE g.account_id=ANY($4::text[]) AND g.hour >= $7 AND g.hour < $8
 UNION ALL`
}
