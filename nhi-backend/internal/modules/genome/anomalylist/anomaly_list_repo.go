package anomalylist

import (
	"context"
	"database/sql"
	"encoding/json"
	"fmt"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/lib/pq"

	"nhi-backend-api/internal/modules/genome/common"
	"nhi-backend-api/internal/modules/genome/workloadtypes"
	"nhi-backend-api/internal/platform/scope"
)

type Repository struct {
	mu    sync.Mutex
	index map[string]windowIndex // see GroupPage
	keys  int                    // identities held in index
}

// windowIndex is a window's totals and its identities in list order, kept
// from page 1 so the pages after it group only their own identities.
type windowIndex struct {
	at                          time.Time
	total, identities, critical int
	complete                    bool
	severity                    map[string]int
	order                       []common.ScopedMonitoringKey
}

// indexTTL: the console asks for windows ending on a whole minute, so a
// page-1 read answers the clicks through the other pages for that minute.
const indexTTL = time.Minute

const indexKeys = 200_000

func NewRepository() *Repository { return &Repository{} }

type Filter struct {
	AccountID    string
	Dimension    string
	Status       string
	SourceType   string
	IdentityName string
	// Keys, when set, limits the alerts to these (source_type, identity_name)
	// pairs: one genome identity's alert keys (see Handler.ResolveKeys).
	Keys    []common.MonitoringKey
	EventID string
	// Accounts is the caller's account scope. The summary cards and the
	// identity list count only these accounts' alerts, so the list does too;
	// without it the list counted every account in the tenant.
	Accounts []string

	Search     string
	SearchKeys []common.MonitoringKey
	From       *time.Time
	To         *time.Time
	After      *common.AlertCursor
	Limit      int
	Offset     int
}

func filterSQL(f Filter, includeCursor bool) ([]string, []any) {
	return filterSQLOn(f, includeCursor, "a.identity_metadata->>'display_name'")
}

// filterSQLOn is filterSQL with the display-name column searched (the rollup
// keeps the newest alert's display_name as a column).
func filterSQLOn(f Filter, includeCursor bool, displayName string) ([]string, []any) {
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
		where = append(
			where,
			"a.event_id = "+
				arg(f.EventID),
		)
	}
	if f.Search != "" {
		pattern := "%" + common.EscapeLike(f.Search) + "%"
		types, names := common.KeyArrays(f.SearchKeys)
		where = append(where,
			"(a.identity_name ILIKE "+arg(pattern)+
				" OR "+displayName+" ILIKE "+arg(pattern)+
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

// All returns all alerts matching non-pagination filters. It is used only for
// exact collection-wide severity aggregation in bounded ClickHouse batches.
func (r *Repository) All(ctx context.Context, resolved *scope.DataScope, f Filter, limit int) ([]common.AlertRow, error) {
	f.After = nil
	f.Offset = 0
	f.Limit = limit
	return r.Page(ctx, resolved, f)
}

// scopedAlert retains the authoritative PostgreSQL account in grouping keys.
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
		a.Row = row
		out = append(out, a)
	}
	return out, rows.Err()
}

// pageQuery is what GroupPage returns of the window's groups.
type pageQuery struct {
	Severity              int                          // keep only this rank; -1 keeps all
	Page, Limit           int                          // identities; Limit 0 reads only the totals
	GroupPage, GroupLimit int                          // > 0: each identity's groups worst first, one page; else the newest groupSample per dimension
	Scoped                []common.ScopedMonitoringKey // nil: every identity
	pageOnly              bool                         // pageFrom's read: no index, no cache
}

type pageIdentity struct {
	AccountID    string  `json:"account_id"`
	SourceType   string  `json:"source_type"`
	IdentityName string  `json:"identity_name"`
	DisplayName  *string `json:"display_name"`
}

type pageDim struct {
	pageIdentity
	Dimension string    `json:"dimension"`
	Groups    int       `json:"groups"`
	Alerts    int64     `json:"alerts"`
	Rank      int       `json:"rank"`
	Unrated   int       `json:"unrated"`
	LastAt    time.Time `json:"last_at"`
}

type pageGroup struct {
	pageIdentity
	Dimension string          `json:"dimension"`
	Status    string          `json:"status"`
	Alerts    int64           `json:"alerts"`
	FirstAt   time.Time       `json:"first_at"`
	LastAt    time.Time       `json:"last_at"`
	LastID    int64           `json:"last_id"`
	Rank      int             `json:"rank"`
	Observed  json.RawMessage `json:"observed"`
}

type pageResult struct {
	Total, Identities, Critical int
	Complete                    bool
	Severity                    map[string]int // rank -> groups, before the severity filter
	Page                        []pageIdentity
	Dims                        []pageDim
	Groups                      []pageGroup
}

// GroupPage groups the window [f.From, f.To) in one statement: full UTC
// hours from alert_hourly_groups, the partial first and last hour from
// alerts (severity from alert_hourly_severity). Postgres counts, orders and pages;
// only the page's identities, their dimension totals and the groups shown
// come back, so the cost no longer includes shipping every group (2M on a
// 30-day worst case) to the API. f.EventID and the cursor are not supported.
func (r *Repository) GroupPage(ctx context.Context, sc *scope.DataScope, f Filter, opt pageQuery) (*pageResult, error) {
	out := &pageResult{Complete: true, Severity: map[string]int{}}
	if f.From == nil || f.To == nil || len(f.Accounts) == 0 || (opt.Scoped != nil && len(opt.Scoped) == 0) {
		return out, nil
	}
	whole := f // pageFrom regroups with the caller's filter
	from, to := f.From.UTC(), f.To.UTC()
	h1, h2 := common.HourEdges(from, to)
	f.From, f.To, f.After, f.EventID = nil, nil, nil, ""
	where, args := filterSQLOn(f, false, "a.display_name")
	arg := func(value any) string {
		args = append(args, value)
		return "$" + strconv.Itoa(len(args))
	}
	if opt.Scoped != nil {
		accounts := make(pq.StringArray, 0, len(opt.Scoped))
		types := make(pq.StringArray, 0, len(opt.Scoped))
		names := make(pq.StringArray, 0, len(opt.Scoped))
		for _, k := range opt.Scoped {
			accounts, types, names = append(accounts, k.AccountID), append(types, k.SourceType), append(names, k.IdentityName)
		}
		where = append(where, "(a.account_id, a.source_type, a.identity_name) IN (SELECT * FROM unnest("+arg(accounts)+"::text[], "+arg(types)+"::text[], "+arg(names)+"::text[]))")
	}
	cond := strings.Join(where, " AND ")
	// Pages after the first, within a minute of it: the window's totals and
	// identity order come from page 1, and only this page's identities are
	// grouped (30 days: one identity page instead of 1.9M groups). Page 1
	// always groups the whole window, so a refetch after a verdict is fresh.
	var key strings.Builder
	fmt.Fprint(&key, sc.Schema, "|", cond, "|", from.UnixNano(), "|", to.UnixNano(), "|", opt.Severity)
	for _, a := range args { // one by one: fmt prints a nested pq.Array pointer as its address
		fmt.Fprint(&key, "|", a)
	}
	if opt.Page > 1 && opt.Limit > 0 && !opt.pageOnly {
		if idx, ok := r.cached(key.String()); ok {
			return r.pageFrom(ctx, sc, whole, opt, idx)
		}
	}
	ph1, ph2 := arg(h1), arg(h2)
	sev := arg(opt.Severity)
	limit, offset := arg(opt.Limit), arg(max(0, (opt.Page-1)*opt.Limit))
	// picked: which of the page identities' groups are returned.
	partition, order, keep := "account_id, source_type, identity_name, dimension", "last_at DESC, status, value_hash", "rn <= "+strconv.Itoa(groupSample)
	if opt.GroupPage > 0 {
		partition = "account_id, source_type, identity_name"
		order = "CASE rank WHEN 6 THEN 0 WHEN 5 THEN 1 WHEN 4 THEN 2 WHEN 3 THEN 3 ELSE 4 END, last_at DESC, status, value_hash"
		keep = "rn > " + strconv.Itoa((opt.GroupPage-1)*opt.GroupLimit) + " AND rn <= " + strconv.Itoa(opt.GroupPage*opt.GroupLimit)
	}
	alerts := sc.Table("alerts")
	kept := sev + "::int = -1 OR rank = " + sev + "::int"
	indexJSON := "NULL"
	if opt.Limit > 0 && !opt.pageOnly {
		indexJSON = `(SELECT json_agg(json_build_object('AccountID', account_id, 'SourceType', source_type, 'IdentityName', identity_name)
	         ORDER BY last_at DESC, account_id, source_type, identity_name) FROM ident)`
	}
	// g aggregates only what a hash table holds cheaply: on a 30-day worst
	// case it is 5M hourly rows into 1.9M groups. The newest alert of a
	// group (its id, observed value, display name) is looked up afterwards
	// for the groups returned only, by the exact created_at = last_at.
	q := `WITH src AS (
	SELECT a.account_id, a.source_type, a.identity_name, a.dimension, a.status, a.value_hash,
	       a.alerts, a.first_at, a.last_at, a.max_rank
	FROM ` + sc.Table("alert_hourly_groups") + ` a
	WHERE a.hour >= ` + ph1 + ` AND a.hour < ` + ph2 + ` AND ` + cond + `
	UNION ALL
	SELECT a.account_id, a.source_type, a.identity_name, a.dimension, a.status, ` + common.AlertGroupHashSQL + `,
	       1, a.created_at, a.created_at, COALESCE(s.rank, 0)
	FROM (SELECT al.*, al.identity_metadata->>'display_name' AS display_name FROM ` + alerts + ` al
	      WHERE (al.created_at >= ` + arg(from) + ` AND al.created_at < ` + ph1 + `)
	         OR (al.created_at >= ` + ph2 + ` AND al.created_at < ` + arg(to) + `)) a
	LEFT JOIN ` + sc.Table("alert_hourly_severity") + ` s ON s.alert_id = a.id
	WHERE ` + cond + `
), g AS MATERIALIZED (
	SELECT account_id, source_type, identity_name, dimension, status, value_hash,
	       sum(alerts)::bigint AS alerts, min(first_at) AS first_at, max(last_at) AS last_at, max(max_rank)::int AS rank
	FROM src GROUP BY 1, 2, 3, 4, 5, 6
), ranks AS MATERIALIZED (
	SELECT rank, count(*) AS n FROM g GROUP BY rank
), f AS NOT MATERIALIZED (
	SELECT * FROM g WHERE ` + kept + `
), ident AS MATERIALIZED (
	SELECT account_id, source_type, identity_name, max(last_at) AS last_at FROM f GROUP BY 1, 2, 3
), page AS MATERIALIZED (
	SELECT i.*, row_number() OVER (ORDER BY i.last_at DESC, i.account_id, i.source_type, i.identity_name) AS pos
	FROM ident i ORDER BY pos LIMIT ` + limit + ` OFFSET ` + offset + `
), pf AS MATERIALIZED (
	SELECT f.* FROM f JOIN page p USING (account_id, source_type, identity_name)
), picked AS MATERIALIZED (
	SELECT * FROM (SELECT pf.*, row_number() OVER (PARTITION BY ` + partition + ` ORDER BY ` + order + `) AS rn FROM pf) x WHERE ` + keep + `
)
SELECT json_build_object(
	'index', ` + indexJSON + `,
	'total', (SELECT COALESCE(sum(n), 0) FROM ranks WHERE ` + kept + `),
	'identities', (SELECT count(*) FROM ident),
	'critical', (SELECT COALESCE(sum(n), 0) FROM ranks WHERE (` + kept + `) AND rank = 6),
	'complete', NOT EXISTS (SELECT 1 FROM ranks WHERE (` + kept + `) AND rank = 0),
	'severity', (SELECT COALESCE(json_object_agg(rank, n), '{}'::json) FROM ranks),
	'page', (SELECT COALESCE(json_agg(json_build_object('account_id', p.account_id, 'source_type', p.source_type, 'identity_name', p.identity_name,
	         'display_name', l.display_name) ORDER BY p.pos), '[]'::json)
	         FROM page p LEFT JOIN LATERAL (SELECT a.identity_metadata->>'display_name' AS display_name FROM ` + alerts + ` a
	           WHERE a.source_type = p.source_type AND a.identity_name = p.identity_name AND a.created_at = p.last_at AND a.account_id = p.account_id
	           ORDER BY a.id DESC LIMIT 1) l ON true),
	'dims', (SELECT COALESCE(json_agg(d), '[]'::json) FROM (SELECT account_id, source_type, identity_name, dimension, count(*) AS groups,
	         sum(alerts) AS alerts, max(rank) AS rank, count(*) FILTER (WHERE rank <= 2) AS unrated, max(last_at) AS last_at FROM pf GROUP BY 1, 2, 3, 4) d),
	'groups', (SELECT COALESCE(json_agg(json_build_object('account_id', x.account_id, 'source_type', x.source_type, 'identity_name', x.identity_name,
	         'dimension', x.dimension, 'status', x.status, 'alerts', x.alerts, 'first_at', x.first_at, 'last_at', x.last_at, 'last_id', COALESCE(l.id, 0),
	         'rank', x.rank, 'observed', COALESCE(l.observed_value, 'null'::jsonb)) ORDER BY x.account_id, x.source_type, x.identity_name, x.rn), '[]'::json)
	         FROM picked x LEFT JOIN LATERAL (SELECT a.id, a.observed_value FROM ` + alerts + ` a
	           WHERE a.source_type = x.source_type AND a.identity_name = x.identity_name AND a.created_at = x.last_at
	             AND a.account_id = x.account_id AND a.dimension = x.dimension AND a.status = x.status
	             AND ` + common.AlertGroupHashSQL + ` = x.value_hash
	           ORDER BY a.id DESC LIMIT 1) l ON true))`
	var raw []byte
	err := common.HashGrouped(ctx, sc.DB, func(tx *sql.Tx) error { return tx.QueryRowContext(ctx, q, args...).Scan(&raw) })
	if err != nil {
		return nil, common.WrapMonitoringErr(ctx, "anomaly groups", err)
	}
	var doc struct {
		Total, Identities, Critical int
		Complete                    bool
		Severity                    map[string]int
		Page                        []pageIdentity
		Dims                        []pageDim
		Groups                      []pageGroup
		Index                       []common.ScopedMonitoringKey
	}
	if err := json.Unmarshal(raw, &doc); err != nil {
		return nil, fmt.Errorf("decode anomaly groups: %w", err)
	}
	if doc.Index != nil {
		r.store(key.String(), windowIndex{total: doc.Total, identities: doc.Identities, critical: doc.Critical, complete: doc.Complete, severity: doc.Severity, order: doc.Index})
	}
	*out = pageResult{Total: doc.Total, Identities: doc.Identities, Critical: doc.Critical, Complete: doc.Complete, Severity: doc.Severity,
		Page: doc.Page, Dims: doc.Dims, Groups: doc.Groups}
	return out, nil
}

// pageFrom answers a page from a window's index: its identities are grouped
// alone (their order within the page is the window's: last alert first),
// the totals are the index's.
func (r *Repository) pageFrom(ctx context.Context, sc *scope.DataScope, f Filter, opt pageQuery, idx windowIndex) (*pageResult, error) {
	start := min((opt.Page-1)*opt.Limit, len(idx.order))
	keys := idx.order[start:min(start+opt.Limit, len(idx.order))]
	res := &pageResult{Severity: map[string]int{}}
	if len(keys) > 0 {
		one := opt
		one.Page, one.Limit, one.Scoped, one.pageOnly = 1, len(keys), keys, true
		var err error
		if res, err = r.GroupPage(ctx, sc, f, one); err != nil {
			return nil, err
		}
	}
	res.Total, res.Identities, res.Critical, res.Complete, res.Severity = idx.total, idx.identities, idx.critical, idx.complete, idx.severity
	return res, nil
}

func (r *Repository) cached(key string) (windowIndex, bool) {
	r.mu.Lock()
	defer r.mu.Unlock()
	idx, ok := r.index[key]
	return idx, ok && time.Since(idx.at) < indexTTL
}

// ponytail: one map per API process, emptied when it would hold more than
// indexKeys identities (tens of MB); with several API instances a page
// click served by another one regroups the window (correct, slower).
func (r *Repository) store(key string, idx windowIndex) {
	r.mu.Lock()
	defer r.mu.Unlock()
	if r.index == nil || r.keys+len(idx.order) > indexKeys {
		r.index, r.keys = map[string]windowIndex{}, 0
	}
	r.keys += len(idx.order) - len(r.index[key].order)
	idx.at = time.Now()
	r.index[key] = idx
}
