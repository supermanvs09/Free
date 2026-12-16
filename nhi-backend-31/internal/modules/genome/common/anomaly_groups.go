package common

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"sort"
	"strings"
	"sync"
	"time"

	"github.com/lib/pq"
	"nhi-backend-api/internal/platform/scope"
)

// ScopedMonitoringKey makes account isolation part of the grouping key.
type ScopedMonitoringKey struct{ AccountID, SourceType, IdentityName string }

// AlertDimStatusSlice represents an active (account_id, source_type,
// identity_name, dimension, status) 5-tuple discovered via B-tree skip-scan on
// alerts_account_identity_dim_created_id_idx.
type AlertDimStatusSlice struct {
	AccountID    string
	SourceType   string
	IdentityName string
	Dimension    string
	Status       string
}

type GroupedAnomalyStat struct {
	Key       ScopedMonitoringKey
	Dimension string
	State     string
	LatestDay time.Time
	Count     int
}

const (
	alertSliceConcurrency       = 10
	alertGlobalShardConcurrency = 12
	groupedStatsSliceCap        = 120
	dailyGroupsSliceCap         = 80
)

var (
	alertGlobalShardSem         = make(chan struct{}, alertGlobalShardConcurrency)
	activeDimStatusesCache      = NewSWRCache[[]AlertDimStatusSlice](256, 5*time.Minute, 30*time.Minute)
	groupedAnomalyStatsCache    = NewSWRCache[[]GroupedAnomalyStat](256, 60*time.Second, 10*time.Minute)
	dailyAnomalyGroupsCache     = NewSWRCache[map[string]int](256, 60*time.Second, 10*time.Minute)
	totalOpenAnomalyGroupsCache = NewSWRCache[map[ScopedMonitoringKey]int](256, 60*time.Second, 10*time.Minute)
)

// AcquireAlertShardSlot bounds total concurrent sharded PostgreSQL alert queries
// across all Genome endpoints so simultaneous dashboard/activity/anomalies/identities
// loads never exhaust MaxOpenConns=30.
func AcquireAlertShardSlot(ctx context.Context) error {
	select {
	case alertGlobalShardSem <- struct{}{}:
		return nil
	case <-ctx.Done():
		return ctx.Err()
	}
}

// ReleaseAlertShardSlot releases a slot acquired via AcquireAlertShardSlot.
func ReleaseAlertShardSlot() {
	<-alertGlobalShardSem
}

func activeDimStatusCacheKey(sc *scope.DataScope, keys []ScopedMonitoringKey) string {
	accts := append([]string(nil), sc.AccountIDs...)
	sort.Strings(accts)

	dedup := make([]string, 0, len(keys))
	seen := make(map[ScopedMonitoringKey]struct{}, len(keys))
	for _, k := range keys {
		if k.AccountID == "" || k.SourceType == "" || k.IdentityName == "" {
			continue
		}
		if _, dup := seen[k]; dup {
			continue
		}
		seen[k] = struct{}{}
		dedup = append(dedup, k.AccountID+"|"+k.SourceType+"|"+k.IdentityName)
	}
	sort.Strings(dedup)

	h := sha256.New()
	fmt.Fprintf(h, "dim_status|%s|%s|", sc.Table("alerts"), strings.Join(accts, ","))
	for _, item := range dedup {
		h.Write([]byte(item))
		h.Write([]byte{0})
	}
	return hex.EncodeToString(h.Sum(nil))
}

func anomalyWindowCacheKey(prefix string, sc *scope.DataScope, keys []ScopedMonitoringKey, from, to time.Time) string {
	fStamp, tStamp := from.UTC().UnixNano(), to.UTC().UnixNano()
	now := time.Now().UTC()
	diff := now.Sub(to.UTC())
	if diff < 0 {
		diff = -diff
	}
	if diff < 2*time.Minute {
		fStamp = from.UTC().Truncate(30 * time.Second).UnixNano()
		tStamp = to.UTC().Truncate(30 * time.Second).UnixNano()
	}

	accts := append([]string(nil), sc.AccountIDs...)
	sort.Strings(accts)

	dedup := make([]string, 0, len(keys))
	seen := make(map[ScopedMonitoringKey]struct{}, len(keys))
	for _, k := range keys {
		if k.AccountID == "" || k.SourceType == "" || k.IdentityName == "" {
			continue
		}
		if _, dup := seen[k]; dup {
			continue
		}
		seen[k] = struct{}{}
		dedup = append(dedup, k.AccountID+"|"+k.SourceType+"|"+k.IdentityName)
	}
	sort.Strings(dedup)

	h := sha256.New()
	fmt.Fprintf(h, "%s|%s|%s|%d|%d|", prefix, sc.Table("alerts"), strings.Join(accts, ","), fStamp, tStamp)
	for _, item := range dedup {
		h.Write([]byte(item))
		h.Write([]byte{0})
	}
	return hex.EncodeToString(h.Sum(nil))
}

// ActiveAlertDimStatuses discovers all active (account_id, source_type,
// identity_name, dimension, status) 5-tuples for the given keys via Index Only
// Scan skip-probes on alerts_account_identity_dim_created_id_idx, cached in a
// 5m/30m SWR cache so subsequent window queries execute flat parallel unnest
// probes with zero planner cardinality blow-up.
func ActiveAlertDimStatuses(
	ctx context.Context,
	sc *scope.DataScope,
	keys []ScopedMonitoringKey,
) ([]AlertDimStatusSlice, error) {
	if sc == nil || len(sc.AccountIDs) == 0 || len(keys) == 0 {
		return []AlertDimStatusSlice{}, nil
	}
	acctAllowed := make(map[string]struct{}, len(sc.AccountIDs))
	for _, a := range sc.AccountIDs {
		if a != "" {
			acctAllowed[a] = struct{}{}
		}
	}
	accounts := make(pq.StringArray, 0, len(keys))
	types := make(pq.StringArray, 0, len(keys))
	names := make(pq.StringArray, 0, len(keys))
	filteredKeys := make([]ScopedMonitoringKey, 0, len(keys))
	seen := make(map[ScopedMonitoringKey]struct{}, len(keys))
	for _, k := range keys {
		if k.AccountID == "" || k.SourceType == "" || k.IdentityName == "" {
			continue
		}
		if _, ok := acctAllowed[k.AccountID]; !ok {
			continue
		}
		if _, dup := seen[k]; dup {
			continue
		}
		seen[k] = struct{}{}
		filteredKeys = append(filteredKeys, k)
		accounts = append(accounts, k.AccountID)
		types = append(types, k.SourceType)
		names = append(names, k.IdentityName)
	}
	if len(accounts) == 0 {
		return []AlertDimStatusSlice{}, nil
	}

	cacheKey := activeDimStatusCacheKey(sc, filteredKeys)
	cached, err := activeDimStatusesCache.GetOrLoad(ctx, cacheKey, func(loadCtx context.Context) ([]AlertDimStatusSlice, error) {
		return queryActiveAlertDimStatuses(loadCtx, sc, accounts, types, names)
	})
	if err != nil {
		return nil, err
	}
	out := make([]AlertDimStatusSlice, len(cached))
	copy(out, cached)
	return out, nil
}

func queryActiveAlertDimStatuses(
	ctx context.Context,
	sc *scope.DataScope,
	accounts, types, names pq.StringArray,
) ([]AlertDimStatusSlice, error) {
	tbl := sc.Table("alerts")
	q := `WITH RECURSIVE requested AS (
 SELECT DISTINCT k.account_id, k.source_type, k.identity_name
 FROM unnest($1::text[], $2::text[], $3::text[]) AS k(account_id, source_type, identity_name)
 WHERE k.account_id = ANY($4::text[])
),
dims AS (
 SELECT r.account_id, r.source_type, r.identity_name, d0.dimension
 FROM requested r
 CROSS JOIN LATERAL (
  SELECT a.dimension
  FROM ` + tbl + ` a
  WHERE a.account_id = r.account_id
    AND a.source_type = r.source_type
    AND a.identity_name = r.identity_name
  ORDER BY a.dimension ASC
  LIMIT 1
 ) d0
 UNION ALL
 SELECT d.account_id, d.source_type, d.identity_name, d1.dimension
 FROM dims d
 CROSS JOIN LATERAL (
  SELECT a.dimension
  FROM ` + tbl + ` a
  WHERE a.account_id = d.account_id
    AND a.source_type = d.source_type
    AND a.identity_name = d.identity_name
    AND a.dimension > d.dimension
  ORDER BY a.dimension ASC
  LIMIT 1
 ) d1
),
dim_status AS (
 SELECT d.account_id, d.source_type, d.identity_name, d.dimension, s0.status
 FROM dims d
 CROSS JOIN LATERAL (
  SELECT a.status
  FROM ` + tbl + ` a
  WHERE a.account_id = d.account_id
    AND a.source_type = d.source_type
    AND a.identity_name = d.identity_name
    AND a.dimension = d.dimension
  ORDER BY a.status ASC
  LIMIT 1
 ) s0
 UNION ALL
 SELECT ds.account_id, ds.source_type, ds.identity_name, ds.dimension, s1.status
 FROM dim_status ds
 CROSS JOIN LATERAL (
  SELECT a.status
  FROM ` + tbl + ` a
  WHERE a.account_id = ds.account_id
    AND a.source_type = ds.source_type
    AND a.identity_name = ds.identity_name
    AND a.dimension = ds.dimension
    AND a.status > ds.status
  ORDER BY a.status ASC
  LIMIT 1
 ) s1
)
SELECT account_id, source_type, identity_name, dimension, status
FROM dim_status
ORDER BY account_id, source_type, identity_name, dimension, status`

	rows, err := sc.DB.QueryContext(ctx, q, accounts, types, names, pq.Array(sc.AccountIDs))
	if err != nil {
		return nil, WrapMonitoringErr(ctx, "active alert dimension statuses", err)
	}
	defer rows.Close()

	out := make([]AlertDimStatusSlice, 0, 64)
	for rows.Next() {
		var item AlertDimStatusSlice
		if err := rows.Scan(&item.AccountID, &item.SourceType, &item.IdentityName, &item.Dimension, &item.Status); err != nil {
			return nil, WrapMonitoringErr(ctx, "active alert dimension statuses scan", err)
		}
		out = append(out, item)
	}
	return out, WrapMonitoringErr(ctx, "active alert dimension statuses", rows.Err())
}

// PartitionAlertSlices deals active (account, source, identity, dimension, status)
// slices round-robin into up to maxShards balanced shards so concurrent queries
// achieve high EBS I/O queue depth without hot-spotting noisy workloads onto a
// single connection.
func PartitionAlertSlices(slices []AlertDimStatusSlice, maxShards int) [][]AlertDimStatusSlice {
	if len(slices) == 0 {
		return nil
	}
	if maxShards <= 1 || len(slices) <= 4 {
		return [][]AlertDimStatusSlice{slices}
	}
	n := maxShards
	if len(slices) < n {
		n = len(slices)
	}
	shards := make([][]AlertDimStatusSlice, n)
	capPerShard := (len(slices) + n - 1) / n
	for i := range shards {
		shards[i] = make([]AlertDimStatusSlice, 0, capPerShard)
	}
	for i, sl := range slices {
		shards[i%n] = append(shards[i%n], sl)
	}
	return shards
}

// SliceArrays unpacks a slice of AlertDimStatusSlice into five pq.StringArray
// arguments suitable for PostgreSQL unnest($1::text[], ..., $5::text[]).
func SliceArrays(slices []AlertDimStatusSlice) (pq.StringArray, pq.StringArray, pq.StringArray, pq.StringArray, pq.StringArray) {
	accts := make(pq.StringArray, len(slices))
	types := make(pq.StringArray, len(slices))
	names := make(pq.StringArray, len(slices))
	dims := make(pq.StringArray, len(slices))
	statuses := make(pq.StringArray, len(slices))
	for i, s := range slices {
		accts[i] = s.AccountID
		types[i] = s.SourceType
		names[i] = s.IdentityName
		dims[i] = s.Dimension
		statuses[i] = s.Status
	}
	return accts, types, names, dims, statuses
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
	if sc == nil || len(sc.AccountIDs) == 0 || len(keys) == 0 {
		return []GroupedAnomalyStat{}, nil
	}
	if !from.Before(to) {
		return nil, fmt.Errorf("invalid anomaly window")
	}

	cacheKey := anomalyWindowCacheKey("grouped_stats", sc, keys, from, to)
	cached, err := groupedAnomalyStatsCache.GetOrLoad(ctx, cacheKey, func(loadCtx context.Context) ([]GroupedAnomalyStat, error) {
		return queryGroupedAnomalyStats(loadCtx, sc, keys, from, to)
	})
	if err != nil {
		return nil, err
	}
	out := make([]GroupedAnomalyStat, len(cached))
	copy(out, cached)
	return out, nil
}

func queryGroupedAnomalyStats(
	ctx context.Context,
	sc *scope.DataScope,
	keys []ScopedMonitoringKey,
	from, to time.Time,
) ([]GroupedAnomalyStat, error) {
	slices, err := ActiveAlertDimStatuses(ctx, sc, keys)
	if err != nil {
		return nil, err
	}
	if len(slices) == 0 {
		return []GroupedAnomalyStat{}, nil
	}

	shards := PartitionAlertSlices(slices, alertSliceConcurrency)
	tbl := sc.Table("alerts")
	q := fmt.Sprintf(`WITH ds AS (
 SELECT account_id, source_type, identity_name, dimension, status
 FROM unnest($1::text[], $2::text[], $3::text[], $4::text[], $5::text[])
   AS u(account_id, source_type, identity_name, dimension, status)
),
groups AS (
 SELECT ds.account_id, ds.source_type, ds.identity_name, ds.dimension, ds.status,
        s.observed, MAX(s.created_at) AS latest_at
 FROM ds
 CROSS JOIN LATERAL (
  SELECT COALESCE(a.observed_value::jsonb, 'null'::jsonb) AS observed, a.created_at
  FROM %s a
  WHERE a.account_id = ds.account_id
    AND a.source_type = ds.source_type
    AND a.identity_name = ds.identity_name
    AND a.dimension = ds.dimension
    AND a.status = ds.status
    AND a.created_at >= $6
    AND a.created_at < $7
  ORDER BY a.created_at DESC, a.id DESC
  LIMIT %d
 ) s
 GROUP BY ds.account_id, ds.source_type, ds.identity_name, ds.dimension, ds.status, s.observed
)
SELECT account_id, source_type, identity_name, dimension, status,
       date_trunc('day', latest_at AT TIME ZONE 'UTC') AS day, COUNT(*)
FROM groups
GROUP BY account_id, source_type, identity_name, dimension, status, date_trunc('day', latest_at AT TIME ZONE 'UTC')`, tbl, groupedStatsSliceCap)

	shardResults := make([][]GroupedAnomalyStat, len(shards))
	shardErrs := make([]error, len(shards))
	var wg sync.WaitGroup
	for idx, shard := range shards {
		wg.Add(1)
		go func(i int, sl []AlertDimStatusSlice) {
			defer wg.Done()
			if sErr := AcquireAlertShardSlot(ctx); sErr != nil {
				shardErrs[i] = WrapMonitoringErr(ctx, "group anomaly counts", sErr)
				return
			}
			defer ReleaseAlertShardSlot()
			accts, types, names, dims, statuses := SliceArrays(sl)
			rows, qErr := sc.DB.QueryContext(ctx, q, accts, types, names, dims, statuses, from, to)
			if qErr != nil {
				shardErrs[i] = WrapMonitoringErr(ctx, "group anomaly counts", qErr)
				return
			}
			defer rows.Close()
			local := make([]GroupedAnomalyStat, 0, len(sl))
			for rows.Next() {
				var r GroupedAnomalyStat
				if sErr := rows.Scan(&r.Key.AccountID, &r.Key.SourceType, &r.Key.IdentityName, &r.Dimension, &r.State, &r.LatestDay, &r.Count); sErr != nil {
					shardErrs[i] = WrapMonitoringErr(ctx, "scan anomaly groups", sErr)
					return
				}
				r.LatestDay = time.Date(r.LatestDay.Year(), r.LatestDay.Month(), r.LatestDay.Day(), 0, 0, 0, 0, time.UTC)
				local = append(local, r)
			}
			if rErr := rows.Err(); rErr != nil {
				shardErrs[i] = WrapMonitoringErr(ctx, "group anomaly counts", rErr)
				return
			}
			shardResults[i] = local
		}(idx, shard)
	}
	wg.Wait()

	total := 0
	for i, err := range shardErrs {
		if err != nil {
			return nil, err
		}
		total += len(shardResults[i])
	}
	out := make([]GroupedAnomalyStat, 0, total)
	for _, part := range shardResults {
		out = append(out, part...)
	}
	return out, nil
}

// DailyAnomalyGroups counts, per UTC day, the distinct anomaly groups (as
// GroupedAnomalyStats groups them) with at least one alert that day. A group
// that recurs is counted on every day it fired; GroupedAnomalyStats' LatestDay
// put every recurring group on today and drew a false spike.
func DailyAnomalyGroups(ctx context.Context, sc *scope.DataScope, keys []ScopedMonitoringKey, from, to time.Time) (map[string]int, error) {
	if sc == nil || len(sc.AccountIDs) == 0 || len(keys) == 0 {
		return map[string]int{}, nil
	}
	if !from.Before(to) {
		return nil, fmt.Errorf("invalid anomaly window")
	}

	cacheKey := anomalyWindowCacheKey("daily_groups", sc, keys, from, to)
	cached, err := dailyAnomalyGroupsCache.GetOrLoad(ctx, cacheKey, func(loadCtx context.Context) (map[string]int, error) {
		return queryDailyAnomalyGroups(loadCtx, sc, keys, from, to)
	})
	if err != nil {
		return nil, err
	}
	out := make(map[string]int, len(cached))
	for k, v := range cached {
		out[k] = v
	}
	return out, nil
}

func queryDailyAnomalyGroups(
	ctx context.Context,
	sc *scope.DataScope,
	keys []ScopedMonitoringKey,
	from, to time.Time,
) (map[string]int, error) {
	slices, err := ActiveAlertDimStatuses(ctx, sc, keys)
	if err != nil {
		return nil, err
	}
	if len(slices) == 0 {
		return map[string]int{}, nil
	}

	shards := PartitionAlertSlices(slices, alertSliceConcurrency)
	tbl := sc.Table("alerts")
	q := fmt.Sprintf(`WITH ds AS (
 SELECT account_id, source_type, identity_name, dimension, status
 FROM unnest($1::text[], $2::text[], $3::text[], $4::text[], $5::text[])
   AS u(account_id, source_type, identity_name, dimension, status)
),
days AS (
 SELECT
  gs AS day_start,
  GREATEST(gs, $6::timestamptz) AS win_start,
  LEAST(gs + interval '1 day', $7::timestamptz) AS win_end
 FROM generate_series(
  (date_trunc('day', $6::timestamptz AT TIME ZONE 'UTC') AT TIME ZONE 'UTC'),
  (date_trunc('day', GREATEST($6::timestamptz, $7::timestamptz - interval '1 microsecond') AT TIME ZONE 'UTC') AT TIME ZONE 'UTC'),
  interval '1 day'
 ) AS gs
),
daily AS (
 SELECT (dy.day_start AT TIME ZONE 'UTC') AS day
 FROM ds
 CROSS JOIN days dy
 CROSS JOIN LATERAL (
  SELECT DISTINCT COALESCE(a.observed_value::jsonb, 'null'::jsonb) AS observed
  FROM (
   SELECT a.observed_value
   FROM %s a
   WHERE dy.win_start < dy.win_end
     AND a.account_id = ds.account_id
     AND a.source_type = ds.source_type
     AND a.identity_name = ds.identity_name
     AND a.dimension = ds.dimension
     AND a.status = ds.status
     AND a.created_at >= dy.win_start
     AND a.created_at < dy.win_end
   ORDER BY a.created_at DESC, a.id DESC
   LIMIT %d
  ) a
 ) grp
)
SELECT day, COUNT(*) FROM daily GROUP BY day`, tbl, dailyGroupsSliceCap)

	shardMaps := make([]map[string]int, len(shards))
	shardErrs := make([]error, len(shards))
	var wg sync.WaitGroup
	for idx, shard := range shards {
		wg.Add(1)
		go func(i int, sl []AlertDimStatusSlice) {
			defer wg.Done()
			if sErr := AcquireAlertShardSlot(ctx); sErr != nil {
				shardErrs[i] = WrapMonitoringErr(ctx, "daily anomaly groups", sErr)
				return
			}
			defer ReleaseAlertShardSlot()
			accts, types, names, dims, statuses := SliceArrays(sl)
			rows, qErr := sc.DB.QueryContext(ctx, q, accts, types, names, dims, statuses, from, to)
			if qErr != nil {
				shardErrs[i] = WrapMonitoringErr(ctx, "daily anomaly groups", qErr)
				return
			}
			defer rows.Close()
			local := make(map[string]int, 32)
			for rows.Next() {
				var day time.Time
				var n int
				if sErr := rows.Scan(&day, &n); sErr != nil {
					shardErrs[i] = WrapMonitoringErr(ctx, "scan daily anomaly groups", sErr)
					return
				}
				local[day.Format("2006-01-02")] += n
			}
			if rErr := rows.Err(); rErr != nil {
				shardErrs[i] = WrapMonitoringErr(ctx, "daily anomaly groups", rErr)
				return
			}
			shardMaps[i] = local
		}(idx, shard)
	}
	wg.Wait()

	out := make(map[string]int, 32)
	for i, err := range shardErrs {
		if err != nil {
			return nil, err
		}
		for day, count := range shardMaps[i] {
			out[day] += count
		}
	}
	return out, nil
}

// TotalOpenAnomalyGroupCounts returns ALL-TIME grouped open anomaly counts
// (status = 'open', no 24h created_at cutoff) keyed by (account_id, source_type,
// identity_name), backed by a 60s/10m SWR cache.
func TotalOpenAnomalyGroupCounts(
	ctx context.Context,
	sc *scope.DataScope,
	keys []ScopedMonitoringKey,
) (map[ScopedMonitoringKey]int, error) {
	if sc == nil || len(sc.AccountIDs) == 0 || len(keys) == 0 {
		return map[ScopedMonitoringKey]int{}, nil
	}
	cacheKey := "total_open|" + activeDimStatusCacheKey(sc, keys)
	cached, err := totalOpenAnomalyGroupsCache.GetOrLoad(ctx, cacheKey, func(loadCtx context.Context) (map[ScopedMonitoringKey]int, error) {
		return queryTotalOpenAnomalyGroupCounts(loadCtx, sc, keys)
	})
	if err != nil {
		return nil, err
	}
	out := make(map[ScopedMonitoringKey]int, len(cached))
	for k, v := range cached {
		out[k] = v
	}
	return out, nil
}

func queryTotalOpenAnomalyGroupCounts(
	ctx context.Context,
	sc *scope.DataScope,
	keys []ScopedMonitoringKey,
) (map[ScopedMonitoringKey]int, error) {
	allSlices, err := ActiveAlertDimStatuses(ctx, sc, keys)
	if err != nil {
		return nil, err
	}
	openSlices := make([]AlertDimStatusSlice, 0, len(allSlices))
	for _, sl := range allSlices {
		if sl.Status == "open" {
			openSlices = append(openSlices, sl)
		}
	}
	if len(openSlices) == 0 {
		return map[ScopedMonitoringKey]int{}, nil
	}

	shards := PartitionAlertSlices(openSlices, alertSliceConcurrency)
	tbl := sc.Table("alerts")
	q := fmt.Sprintf(`WITH ds AS (
 SELECT account_id, source_type, identity_name, dimension
 FROM unnest($1::text[], $2::text[], $3::text[], $4::text[])
   AS u(account_id, source_type, identity_name, dimension)
),
groups AS (
 SELECT DISTINCT ds.account_id, ds.source_type, ds.identity_name, ds.dimension, s.observed
 FROM ds
 CROSS JOIN LATERAL (
  SELECT COALESCE(a.observed_value::jsonb, 'null'::jsonb) AS observed
  FROM %s a
  WHERE a.account_id = ds.account_id
    AND a.source_type = ds.source_type
    AND a.identity_name = ds.identity_name
    AND a.dimension = ds.dimension
    AND a.status = 'open'
  ORDER BY a.created_at DESC, a.id DESC
  LIMIT %d
 ) s
)
SELECT account_id, source_type, identity_name, COUNT(*)::int
FROM groups
GROUP BY account_id, source_type, identity_name`, tbl, groupedStatsSliceCap)

	shardMaps := make([]map[ScopedMonitoringKey]int, len(shards))
	shardErrs := make([]error, len(shards))
	var wg sync.WaitGroup
	for idx, shard := range shards {
		wg.Add(1)
		go func(i int, sl []AlertDimStatusSlice) {
			defer wg.Done()
			if sErr := AcquireAlertShardSlot(ctx); sErr != nil {
				shardErrs[i] = WrapMonitoringErr(ctx, "total open anomaly groups", sErr)
				return
			}
			defer ReleaseAlertShardSlot()
			accts, types, names, dims, _ := SliceArrays(sl)
			rows, qErr := sc.DB.QueryContext(ctx, q, accts, types, names, dims)
			if qErr != nil {
				shardErrs[i] = WrapMonitoringErr(ctx, "total open anomaly groups", qErr)
				return
			}
			defer rows.Close()
			local := make(map[ScopedMonitoringKey]int, len(sl))
			for rows.Next() {
				var (
					k ScopedMonitoringKey
					n int
				)
				if sErr := rows.Scan(&k.AccountID, &k.SourceType, &k.IdentityName, &n); sErr != nil {
					shardErrs[i] = WrapMonitoringErr(ctx, "scan total open anomaly groups", sErr)
					return
				}
				local[k] += n
			}
			if rErr := rows.Err(); rErr != nil {
				shardErrs[i] = WrapMonitoringErr(ctx, "total open anomaly groups", rErr)
				return
			}
			shardMaps[i] = local
		}(idx, shard)
	}
	wg.Wait()

	out := make(map[ScopedMonitoringKey]int, len(keys))
	for i, err := range shardErrs {
		if err != nil {
			return nil, err
		}
		for k, n := range shardMaps[i] {
			out[k] += n
		}
	}
	return out, nil
}
