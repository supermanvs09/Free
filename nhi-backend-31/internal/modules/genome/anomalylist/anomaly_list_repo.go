package anomalylist

import (
	"context"
	"database/sql"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/lib/pq"

	"nhi-backend-api/internal/modules/genome/common"
	"nhi-backend-api/internal/modules/genome/workloadtypes"
	"nhi-backend-api/internal/platform/scope"
)

type Repository struct{}

func NewRepository() *Repository { return &Repository{} }

type Filter struct {
	AccountID         string
	Dimension         string
	Status            string
	SourceType        string
	IdentityName      string
	Keys              []common.MonitoringKey
	AllowedScopedKeys []common.ScopedMonitoringKey
	EventID           string
	Accounts          []string

	Search     string
	SearchKeys []common.MonitoringKey
	From       *time.Time
	To         *time.Time
	After      *common.AlertCursor
	Limit      int
	Offset     int
}

func filterSQL(f Filter, includeCursor bool) ([]string, []any) {
	var where []string
	var args []any
	arg := func(value any) string {
		args = append(args, value)
		return "$" + strconv.Itoa(len(args))
	}

	where = append(where, "a.account_id = ANY("+arg(pq.Array(f.Accounts))+"::text[])")
	if f.AccountID != "" {
		where = append(where, "a.account_id = "+arg(f.AccountID))
	}
	if f.Dimension != "" {
		where = append(where, "a.dimension = "+arg(f.Dimension))
	}
	if f.Status != "" {
		where = append(where, "a.status = "+arg(f.Status))
	}
	if f.SourceType != "" {
		where = append(where, "a.source_type = "+arg(f.SourceType))
	}
	if f.IdentityName != "" {
		where = append(where, "a.identity_name = "+arg(f.IdentityName))
	}
	if len(f.Keys) > 0 {
		types, names := common.KeyArrays(f.Keys)
		where = append(where, "(a.source_type, a.identity_name) IN (SELECT * FROM unnest("+arg(types)+"::text[], "+arg(names)+"::text[]))")
	}
	if families, all := workloadtypes.Enabled(); !all {
		where = append(where, "a.source_type = ANY("+arg(pq.Array(families))+"::text[])")
	}
	if f.From != nil {
		where = append(where, "a.created_at >= "+arg(*f.From))
	}
	if f.To != nil {
		where = append(where, "a.created_at < "+arg(*f.To))
	}
	if includeCursor && f.After != nil {
		where = append(where, "(a.created_at, a.id) < ("+arg(f.After.CreatedAt)+", "+arg(f.After.ID)+")")
	}
	if f.EventID != "" {
		where = append(where, "a.event_id = "+arg(f.EventID))
	}
	if f.Search != "" {
		pattern := "%" + common.EscapeLike(f.Search) + "%"
		types, names := common.KeyArrays(f.SearchKeys)
		where = append(where,
			"(a.identity_name ILIKE "+arg(pattern)+
				" OR a.identity_metadata->>'display_name' ILIKE "+arg(pattern)+
				" OR (a.source_type, a.identity_name) IN (SELECT * FROM unnest("+
				arg(types)+"::text[], "+arg(names)+"::text[])))")
	}
	return where, args
}

func (r *Repository) Page(ctx context.Context, resolved *scope.DataScope, f Filter) ([]common.AlertRow, error) {
	out := []common.AlertRow{}
	if f.Limit < 1 {
		return out, nil
	}
	where, args := filterSQL(f, true)
	arg := func(value any) string {
		args = append(args, value)
		return "$" + strconv.Itoa(len(args))
	}
	q := `SELECT ` + common.AlertColumns + ` FROM ` + resolved.Table("alerts") + ` a`
	if len(where) > 0 {
		q += ` WHERE ` + strings.Join(where, " AND ")
	}
	q += ` ORDER BY a.created_at DESC, a.id DESC LIMIT ` + arg(f.Limit)
	if f.Offset > 0 && f.After == nil {
		q += ` OFFSET ` + arg(f.Offset)
	}
	rows, err := resolved.DB.QueryContext(ctx, q, args...)
	if err != nil {
		return nil, common.WrapMonitoringErr(ctx, "anomaly list", err)
	}
	defer rows.Close()
	for rows.Next() {
		row, scanErr := common.ScanAlert(rows)
		if scanErr != nil {
			return nil, common.WrapMonitoringErr(ctx, "anomaly list", scanErr)
		}
		out = append(out, row)
	}
	return out, common.WrapMonitoringErr(ctx, "anomaly list", rows.Err())
}

func (r *Repository) Count(ctx context.Context, resolved *scope.DataScope, f Filter) (int, error) {
	where, args := filterSQL(f, false)
	q := `SELECT COUNT(*) FROM ` + resolved.Table("alerts") + ` a`
	if len(where) > 0 {
		q += ` WHERE ` + strings.Join(where, " AND ")
	}
	var total int
	if err := resolved.DB.QueryRowContext(ctx, q, args...).Scan(&total); err != nil {
		return 0, common.WrapMonitoringErr(ctx, "anomaly count", err)
	}
	return total, nil
}

func (r *Repository) All(ctx context.Context, resolved *scope.DataScope, f Filter, limit int) ([]common.AlertRow, error) {
	f.After = nil
	f.Offset = 0
	f.Limit = limit
	return r.Page(ctx, resolved, f)
}

type scopedAlert struct {
	AccountID string
	Row       common.AlertRow
}
type scopedScanner struct {
	rows    *sql.Rows
	account *string
}

func (s scopedScanner) Scan(dest ...any) error {
	return s.rows.Scan(append([]any{s.account}, dest...)...)
}

func (r *Repository) Batch(ctx context.Context, sc *scope.DataScope, f Filter, after *common.AlertCursor, limit int) ([]scopedAlert, error) {
	out := []scopedAlert{}
	if sc == nil || len(f.Accounts) == 0 || limit < 1 {
		return out, nil
	}
	f.After = after
	where, args := filterSQL(f, true)
	args = append(args, limit)
	q := `SELECT a.account_id, ` + common.AlertColumns + ` FROM ` + sc.Table("alerts") + ` a WHERE ` + strings.Join(where, " AND ") + ` ORDER BY a.created_at DESC,a.id DESC LIMIT $` + strconv.Itoa(len(args))
	rows, err := sc.DB.QueryContext(ctx, q, args...)
	if err != nil {
		return nil, common.WrapMonitoringErr(ctx, "group anomaly batch", err)
	}
	defer rows.Close()
	for rows.Next() {
		var a scopedAlert
		row, err := common.ScanAlert(scopedScanner{rows, &a.AccountID})
		if err != nil {
			return nil, err
		}
		row.AccountID = a.AccountID
		a.Row = row
		out = append(out, a)
	}
	return out, rows.Err()
}

// GroupedAlertRow is one pre-grouped anomaly bucket aggregated directly inside
// PostgreSQL, avoiding streaming hundreds of thousands of raw alert rows over
// the network on 7–30 day windows.
type GroupedAlertRow struct {
	AccountID        string
	SourceType       string
	IdentityName     string
	Dimension        string
	Status           string
	ObservedValue    []byte
	CappedCount      int64
	LatestDetectedAt time.Time
	FirstDetectedAt  time.Time
	LatestID         int64
	LatestMetadata   []byte
	SampleEventIDs   []string
	// Severity is the highest alerts.severity of the group (1 Low, 2 Medium,
	// 3 High, 4 Critical; 0 when no row has one). SeverityMissing is true when
	// at least one row has none: it was written before the column was filled,
	// so its severity must come from ClickHouse.
	Severity        int64
	SeverityMissing bool
}

func filterScopedKeysForGroupedRows(f Filter) (pq.StringArray, pq.StringArray, pq.StringArray) {
	acctAllowed := make(map[string]struct{}, len(f.Accounts))
	for _, a := range f.Accounts {
		if a != "" {
			acctAllowed[a] = struct{}{}
		}
	}
	var keySet map[common.MonitoringKey]struct{}
	if len(f.Keys) > 0 {
		keySet = make(map[common.MonitoringKey]struct{}, len(f.Keys))
		for _, k := range f.Keys {
			keySet[k] = struct{}{}
		}
	}
	var familySet map[string]struct{}
	if families, all := workloadtypes.Enabled(); !all {
		familySet = make(map[string]struct{}, len(families))
		for _, fam := range families {
			familySet[fam] = struct{}{}
		}
	}

	accts := make(pq.StringArray, 0, len(f.AllowedScopedKeys))
	types := make(pq.StringArray, 0, len(f.AllowedScopedKeys))
	names := make(pq.StringArray, 0, len(f.AllowedScopedKeys))
	seen := make(map[common.ScopedMonitoringKey]struct{}, len(f.AllowedScopedKeys))
	for _, k := range f.AllowedScopedKeys {
		if k.AccountID == "" || k.SourceType == "" || k.IdentityName == "" {
			continue
		}
		if _, ok := acctAllowed[k.AccountID]; !ok {
			continue
		}
		if f.AccountID != "" && k.AccountID != f.AccountID {
			continue
		}
		if f.SourceType != "" && k.SourceType != f.SourceType {
			continue
		}
		if f.IdentityName != "" && k.IdentityName != f.IdentityName {
			continue
		}
		if keySet != nil {
			if _, ok := keySet[common.MonitoringKey{SourceType: k.SourceType, IdentityName: k.IdentityName}]; !ok {
				continue
			}
		}
		if familySet != nil {
			if _, ok := familySet[k.SourceType]; !ok {
				continue
			}
		}
		if _, dup := seen[k]; dup {
			continue
		}
		seen[k] = struct{}{}
		accts = append(accts, k.AccountID)
		types = append(types, k.SourceType)
		names = append(names, k.IdentityName)
	}
	return accts, types, names
}

func (r *Repository) GroupedRows(ctx context.Context, sc *scope.DataScope, f Filter) ([]GroupedAlertRow, error) {
	out := []GroupedAlertRow{}
	if sc == nil || len(f.Accounts) == 0 {
		return out, nil
	}
	f.After = nil

	// Fast B-tree skip-scan + bounded slice path on alerts_account_identity_dim_created_id_idx
	// whenever AllowedScopedKeys is populated and EventID is not pinning a single event.
	// On 60M+ row alerts tables where a handful of Lambdas emit millions of identical rows per
	// (identity, dimension, status), this jumps across (dimension, status) keys in O(log N) via
	// Index Only Scans and bounds each (identity, dimension, status) window slice to 500 newest
	// alerts instead of sequential-scanning 50 GB of heap pages.
	if len(f.AllowedScopedKeys) > 0 && strings.TrimSpace(f.EventID) == "" {
		return r.groupedRowsSkipScan(ctx, sc, f)
	}

	where, args := filterSQL(f, false)
	cte := ""
	joinAllowed := ""
	if len(f.AllowedScopedKeys) > 0 {
		accts, types, names := filterScopedKeysForGroupedRows(f)
		if len(accts) == 0 {
			return out, nil
		}
		args = append(args, accts, types, names)
		pAcct := "$" + strconv.Itoa(len(args)-2)
		pType := "$" + strconv.Itoa(len(args)-1)
		pName := "$" + strconv.Itoa(len(args))
		cte = `WITH allowed_identities AS (
			SELECT DISTINCT account_id, source_type, identity_name
			FROM unnest(` + pAcct + `::text[], ` + pType + `::text[], ` + pName + `::text[]) AS u(account_id, source_type, identity_name)
		) `
		joinAllowed = ` JOIN allowed_identities ai
			ON ai.account_id = a.account_id
			AND ai.source_type = a.source_type
			AND ai.identity_name = a.identity_name`
	}

	needMeta := strings.TrimSpace(f.Search) != ""
	metaExpr := "NULL::bytea"
	if needMeta {
		metaExpr = "latest_row.identity_metadata"
	}

	q := cte + `
		SELECT
			bg.account_id,
			bg.source_type,
			bg.identity_name,
			bg.dimension,
			bg.status,
			bg.obs_val::text AS observed_value,
			bg.capped_count,
			bg.latest_detected_at,
			bg.first_detected_at,
			latest_row.id AS latest_id,
			` + metaExpr + ` AS latest_metadata,
			ARRAY_REMOVE(
				ARRAY[COALESCE(latest_row.event_id, '')] || COALESCE(samp.ids, ARRAY[]::text[]),
				''
			) AS sample_event_ids,
			bg.max_severity,
			bg.severity_missing
		FROM (
			SELECT
				a.account_id,
				a.source_type,
				a.identity_name,
				a.dimension,
				a.status,
				COALESCE(a.observed_value, 'null'::jsonb) AS obs_val,
				LEAST(COUNT(*), 100)::bigint AS capped_count,
				MAX(a.created_at) AS latest_detected_at,
				MIN(a.created_at) AS first_detected_at,
				COALESCE(MAX(a.severity), 0)::bigint AS max_severity,
				BOOL_OR(a.severity IS NULL) AS severity_missing
			FROM ` + sc.Table("alerts") + ` a` + joinAllowed + `
			WHERE ` + strings.Join(where, " AND ") + `
			GROUP BY
				a.account_id,
				a.source_type,
				a.identity_name,
				a.dimension,
				a.status,
				COALESCE(a.observed_value, 'null'::jsonb)
		) bg
		CROSS JOIN LATERAL (
			SELECT
				a_top.id,
				a_top.event_id,
				a_top.identity_metadata
			FROM ` + sc.Table("alerts") + ` a_top
			WHERE a_top.account_id = bg.account_id
			  AND a_top.source_type = bg.source_type
			  AND a_top.identity_name = bg.identity_name
			  AND a_top.dimension = bg.dimension
			  AND a_top.status = bg.status
			  AND a_top.created_at = bg.latest_detected_at
			  AND COALESCE(a_top.observed_value, 'null'::jsonb) = bg.obs_val
			ORDER BY a_top.id DESC
			LIMIT 1
		) latest_row
		LEFT JOIN LATERAL (
			SELECT ARRAY_AGG(COALESCE(m.event_id, '')) AS ids
			FROM (
				SELECT cand.event_id
				FROM (
					SELECT a2.id, a2.event_id, a2.observed_value
					FROM ` + sc.Table("alerts") + ` a2
					WHERE a2.account_id = bg.account_id
					  AND a2.source_type = bg.source_type
					  AND a2.identity_name = bg.identity_name
					  AND a2.dimension = bg.dimension
					  AND a2.status = bg.status
					  AND a2.created_at >= bg.first_detected_at
					  AND a2.created_at <= bg.latest_detected_at
					ORDER BY a2.created_at DESC, a2.id DESC
					LIMIT 500
				) cand
				WHERE cand.id <> latest_row.id
				  AND COALESCE(cand.observed_value, 'null'::jsonb) = bg.obs_val
				LIMIT 4
			) m
		) samp ON bg.capped_count > 1
	`
	return scanGroupedAlertRows(ctx, sc, q, args)
}

const groupedRowsSliceCap = 120

func (r *Repository) groupedRowsSkipScan(ctx context.Context, sc *scope.DataScope, f Filter) ([]GroupedAlertRow, error) {
	accts, types, names := filterScopedKeysForGroupedRows(f)
	if len(accts) == 0 {
		return []GroupedAlertRow{}, nil
	}

	scopedKeys := make([]common.ScopedMonitoringKey, len(accts))
	for i := range accts {
		scopedKeys[i] = common.ScopedMonitoringKey{
			AccountID:    accts[i],
			SourceType:   types[i],
			IdentityName: names[i],
		}
	}

	allSlices, err := common.ActiveAlertDimStatuses(ctx, sc, scopedKeys)
	if err != nil {
		return nil, err
	}
	if len(allSlices) == 0 {
		return []GroupedAlertRow{}, nil
	}

	slices := make([]common.AlertDimStatusSlice, 0, len(allSlices))
	for _, sl := range allSlices {
		if f.Dimension != "" && sl.Dimension != f.Dimension {
			continue
		}
		if f.Status != "" && sl.Status != f.Status {
			continue
		}
		slices = append(slices, sl)
	}
	if len(slices) == 0 {
		return []GroupedAlertRow{}, nil
	}

	shards := common.PartitionAlertSlices(slices, 10)
	tbl := sc.Table("alerts")
	needMeta := strings.TrimSpace(f.Search) != ""

	buildQuery := func(sl []common.AlertDimStatusSlice) (string, []any) {
		var args []any
		arg := func(v any) string {
			args = append(args, v)
			return "$" + strconv.Itoa(len(args))
		}
		sAccts, sTypes, sNames, sDims, sStatuses := common.SliceArrays(sl)
		pAcct := arg(sAccts)
		pType := arg(sTypes)
		pName := arg(sNames)
		pDim := arg(sDims)
		pStatus := arg(sStatuses)

		var slicePreds []string
		var floorPreds []string
		if f.From != nil {
			pFrom := arg(*f.From)
			slicePreds = append(slicePreds, "a.created_at >= "+pFrom)
			floorPreds = append(floorPreds, "a_min.created_at >= "+pFrom)
		}
		if f.To != nil {
			pTo := arg(*f.To)
			slicePreds = append(slicePreds, "a.created_at < "+pTo)
			floorPreds = append(floorPreds, "a_min.created_at < "+pTo)
		}

		sliceMetaCol := "NULL::bytea AS meta_bytes"
		aggMetaExpr := "NULL::bytea AS latest_metadata"
		if needMeta {
			pattern := "%" + common.EscapeLike(f.Search) + "%"
			kTypes, kNames := common.KeyArrays(f.SearchKeys)
			pPat1 := arg(pattern)
			pPat2 := arg(pattern)
			pSTypes := arg(kTypes)
			pSNames := arg(kNames)
			slicePreds = append(slicePreds,
				"(a.identity_name ILIKE "+pPat1+
					" OR a.identity_metadata->>'display_name' ILIKE "+pPat2+
					" OR (a.source_type, a.identity_name) IN (SELECT * FROM unnest("+pSTypes+"::text[], "+pSNames+"::text[])))",
			)
			sliceMetaCol = "a.identity_metadata::text::bytea AS meta_bytes"
			aggMetaExpr = "(ARRAY_AGG(s.meta_bytes ORDER BY s.created_at DESC, s.id DESC))[1] AS latest_metadata"
		}

		extraSliceWhere := ""
		if len(slicePreds) > 0 {
			extraSliceWhere = " AND " + strings.Join(slicePreds, " AND ")
		}
		extraFloorWhere := ""
		if len(floorPreds) > 0 {
			extraFloorWhere = " AND " + strings.Join(floorPreds, " AND ")
		}

		q := `
			WITH dim_status AS (
				SELECT account_id, source_type, identity_name, dimension, status
				FROM unnest(` + pAcct + `::text[], ` + pType + `::text[], ` + pName + `::text[], ` + pDim + `::text[], ` + pStatus + `::text[])
					AS u(account_id, source_type, identity_name, dimension, status)
			),
			bg AS (
				SELECT
					ds.account_id,
					ds.source_type,
					ds.identity_name,
					ds.dimension,
					ds.status,
					s.obs_val,
					LEAST(COUNT(*), 100)::bigint AS capped_count,
					MAX(s.created_at) AS latest_detected_at,
					MIN(s.created_at) AS slice_min_at,
					(ARRAY_AGG(s.id ORDER BY s.created_at DESC, s.id DESC))[1] AS latest_id,
					` + aggMetaExpr + `,
					(ARRAY_REMOVE(ARRAY_AGG(COALESCE(s.event_id, '') ORDER BY s.created_at DESC, s.id DESC), ''))[1:5] AS sample_event_ids,
					COALESCE(MAX(s.severity), 0)::bigint AS max_severity,
					BOOL_OR(s.severity IS NULL) AS severity_missing
				FROM dim_status ds
				CROSS JOIN LATERAL (
					SELECT
						a.id,
						a.event_id,
						COALESCE(a.observed_value, 'null'::jsonb) AS obs_val,
						a.created_at,
						a.severity,
						` + sliceMetaCol + `
					FROM ` + tbl + ` a
					WHERE a.account_id = ds.account_id
					  AND a.source_type = ds.source_type
					  AND a.identity_name = ds.identity_name
					  AND a.dimension = ds.dimension
					  AND a.status = ds.status` + extraSliceWhere + `
					ORDER BY a.created_at DESC, a.id DESC
					LIMIT ` + strconv.Itoa(groupedRowsSliceCap) + `
				) s
				GROUP BY
					ds.account_id,
					ds.source_type,
					ds.identity_name,
					ds.dimension,
					ds.status,
					s.obs_val
			)
			SELECT
				bg.account_id,
				bg.source_type,
				bg.identity_name,
				bg.dimension,
				bg.status,
				bg.obs_val::text AS observed_value,
				bg.capped_count,
				bg.latest_detected_at,
				LEAST(bg.slice_min_at, COALESCE(win_floor.earliest_at, bg.slice_min_at)) AS first_detected_at,
				bg.latest_id,
				bg.latest_metadata,
				COALESCE(bg.sample_event_ids, ARRAY[]::text[]) AS sample_event_ids,
				bg.max_severity,
				bg.severity_missing
			FROM bg
			LEFT JOIN LATERAL (
				SELECT a_min.created_at AS earliest_at
				FROM ` + tbl + ` a_min
				WHERE bg.capped_count >= 100
				  AND a_min.account_id = bg.account_id
				  AND a_min.source_type = bg.source_type
				  AND a_min.identity_name = bg.identity_name
				  AND a_min.dimension = bg.dimension
				  AND a_min.status = bg.status` + extraFloorWhere + `
				ORDER BY a_min.created_at ASC, a_min.id ASC
				LIMIT 1
			) win_floor ON true
		`
		return q, args
	}

	if len(shards) == 1 {
		if sErr := common.AcquireAlertShardSlot(ctx); sErr != nil {
			return nil, common.WrapMonitoringErr(ctx, "group anomalies", sErr)
		}
		defer common.ReleaseAlertShardSlot()
		q, args := buildQuery(shards[0])
		return scanGroupedAlertRows(ctx, sc, q, args)
	}

	shardRows := make([][]GroupedAlertRow, len(shards))
	shardErrs := make([]error, len(shards))
	var wg sync.WaitGroup
	for idx, shard := range shards {
		wg.Add(1)
		go func(i int, sl []common.AlertDimStatusSlice) {
			defer wg.Done()
			if sErr := common.AcquireAlertShardSlot(ctx); sErr != nil {
				shardErrs[i] = common.WrapMonitoringErr(ctx, "group anomalies", sErr)
				return
			}
			defer common.ReleaseAlertShardSlot()
			q, args := buildQuery(sl)
			res, qErr := scanGroupedAlertRows(ctx, sc, q, args)
			if qErr != nil {
				shardErrs[i] = qErr
				return
			}
			shardRows[i] = res
		}(idx, shard)
	}
	wg.Wait()

	total := 0
	for i, sErr := range shardErrs {
		if sErr != nil {
			return nil, sErr
		}
		total += len(shardRows[i])
	}
	out := make([]GroupedAlertRow, 0, total)
	for _, part := range shardRows {
		out = append(out, part...)
	}
	return out, nil
}

func scanGroupedAlertRows(ctx context.Context, sc *scope.DataScope, q string, args []any) ([]GroupedAlertRow, error) {
	out := []GroupedAlertRow{}
	rows, err := sc.DB.QueryContext(ctx, q, args...)
	if err != nil {
		return nil, common.WrapMonitoringErr(ctx, "group anomalies", err)
	}
	defer rows.Close()
	for rows.Next() {
		var (
			row         GroupedAlertRow
			observedTxt string
		)
		if err := rows.Scan(
			&row.AccountID,
			&row.SourceType,
			&row.IdentityName,
			&row.Dimension,
			&row.Status,
			&observedTxt,
			&row.CappedCount,
			&row.LatestDetectedAt,
			&row.FirstDetectedAt,
			&row.LatestID,
			&row.LatestMetadata,
			pq.Array(&row.SampleEventIDs),
			&row.Severity,
			&row.SeverityMissing,
		); err != nil {
			return nil, common.WrapMonitoringErr(ctx, "group anomalies scan", err)
		}
		row.ObservedValue = []byte(observedTxt)
		row.LatestDetectedAt = row.LatestDetectedAt.UTC()
		row.FirstDetectedAt = row.FirstDetectedAt.UTC()
		out = append(out, row)
	}
	return out, common.WrapMonitoringErr(ctx, "group anomalies", rows.Err())
}
