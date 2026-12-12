package anomalylist

import (
	"context"
	"encoding/json"
	"fmt"
	"log/slog"
	"sort"
	"strings"
	"sync/atomic"
	"time"

	"nhi-backend-api/internal/modules/genome/common"
	"nhi-backend-api/internal/platform/scope"
)

const (
	// ponytail: one ClickHouse severity lookup per batch, so the batch is as
	// large as the lookup allows: 2500 event ids (~98 KB) stay under
	// ClickHouse's 128 KB HTTP parameter limit (http_max_field_value_size).
	batchSize           = 2500
	lookupsInFlight     = 4 // of the ClickHouse pool's 10 connections
	severitySampleLimit = 99
	groupCountCap       = 100
)

type Service struct {
	lookup *common.MonitoredIdentityLookup
	repo   *Repository
	events *common.MonitoringEvents
	groups groupCache
}

func NewService(l *common.MonitoredIdentityLookup, r *Repository, e *common.MonitoringEvents) *Service {
	return &Service{lookup: l, repo: r, events: e}
}

type Params struct {
	Cursor                                                                                   string
	ScopedKeys                                                                               []common.ScopedMonitoringKey
	IdentityKeys                                                                             []common.MonitoringKey // one identity's alert keys
	Severity, Dimension, State, SourceType, IdentityName, EventID, Search, AccountID, Region string
	From, To                                                                                 *time.Time
	Page, Limit                                                                              int
	GroupPage, GroupLimit                                                                    int // see shapeGroups; GroupPage 1, GroupLimit 0: dimension totals, no groups
}
type identityKey struct{ account, source, name string }
type groupedKey struct {
	identity                identityKey
	dimension, state, value string
}
type aggregateItem struct {
	Identity  common.AnomalyIdentityRef
	AccountID string
	Dimension string
	Group
}
type aggregate struct {
	item   aggregateItem
	lastID int64
}

// List groups all matching alerts, not only the latest 1000. It uses the
// previous mapped identity gate and ClickHouse event severity (no canonical
// columns, and no PostgreSQL severity or region columns).
func (s *Service) List(ctx context.Context, userID, tenantID, dbName string, p Params) (*Response, *string, error) {
	if p.Page < 1 {
		p.Page = 1
	}
	if p.Limit < 1 {
		p.Limit = 25
	}
	// HTTP callers are held to common.IdentityPageMax by the handler; the
	// alerts inbox reads its identities (up to 1000) in one call.
	if p.Limit > 1000 {
		p.Limit = 1000
	}
	from, to, err := boundedWindow(p.From, p.To, time.Now().UTC().Truncate(time.Second))
	p.From, p.To = from, to
	if err != nil {
		return nil, nil, err
	}
	sc, set, filter, err := s.prepare(ctx, userID, tenantID, dbName, p)
	if err != nil {
		return nil, nil, err
	}
	// An event id is not in the rollup; everything else reads it when built.
	if p.EventID == "" && common.RollupReady(ctx, sc) {
		out, err := s.rollupList(ctx, sc, set, filter, p.ScopedKeys, p)
		if err == nil {
			err = common.BudgetExceeded(ctx, "anomaly list")
		}
		return out, nil, err
	}
	groups, err := s.groupAlerts(ctx, userID, tenantID, dbName, p, sc, set, filter)
	if err != nil {
		return nil, nil, err
	}
	out := nestedResponse(groups, p.Severity, p.Page, p.Limit)
	shapeGroups(out, p.GroupPage, p.GroupLimit)
	for _, g := range groups {
		addGroupSeverity(&out.SeverityCounts, g.item.Severity, 1)
	}
	if err := common.BudgetExceeded(ctx, "anomaly list"); err != nil {
		return nil, nil, err
	}
	return out, nil, nil
}

// GroupSummary returns matching group counts without page limits; severity is
// the same newest-99 sample used by the anomaly list response.
type GroupSummary struct {
	Total, Critical  int
	SeverityComplete bool
}

func (s *Service) Summarize(ctx context.Context, userID, tenantID, dbName string, p Params) (GroupSummary, error) {
	if p.From == nil || p.To == nil || !p.From.Before(*p.To) {
		return GroupSummary{}, fmt.Errorf("invalid anomaly time window")
	}
	sc, set, filter, err := s.prepare(ctx, userID, tenantID, dbName, p)
	if err != nil {
		return GroupSummary{}, err
	}
	if p.EventID == "" && common.RollupReady(ctx, sc) {
		return s.rollupSummary(ctx, sc, filter, p.ScopedKeys)
	}
	groups, err := s.groupAlerts(ctx, userID, tenantID, dbName, p, sc, set, filter)
	if err != nil {
		return GroupSummary{}, err
	}
	out := GroupSummary{SeverityComplete: true}
	for _, g := range groups {
		out.Total++
		if g.item.Severity == nil {
			out.SeverityComplete = false
		}
		if g.item.Severity != nil && strings.EqualFold(*g.item.Severity, "Critical") {
			out.Critical++
		}
	}
	return out, nil
}

// groupAlerts is readGroups shared: the list, its count badge, the alerts
// inbox and the dashboard ask for the same window within seconds.
func (s *Service) groupAlerts(ctx context.Context, userID, tenantID, dbName string, p Params, sc *scope.DataScope, set *common.IdentityIndex, filter Filter) (map[groupedKey]*aggregate, error) {
	return s.groups.get(ctx, groupCacheKey(userID, tenantID, dbName, p), func(c context.Context) (map[groupedKey]*aggregate, error) {
		return s.readGroups(c, sc, set, filter, p)
	})
}

// prepare resolves the caller's scope and fleet and the alert filter of p.
func (s *Service) prepare(ctx context.Context, userID, tenantID, dbName string, p Params) (*scope.DataScope, *common.IdentityIndex, Filter, error) {
	sc, fleet, err := s.lookup.Fleet(ctx, userID, tenantID, dbName)
	if err != nil {
		return nil, nil, Filter{}, err
	}
	set := common.NewIdentityIndex(fleet)
	filter := Filter{Dimension: p.Dimension, Status: p.State, SourceType: p.SourceType, IdentityName: p.IdentityName, Keys: p.IdentityKeys, EventID: p.EventID, Search: p.Search, From: p.From, To: p.To, Accounts: sc.AccountIDs}
	if p.AccountID != "" {
		filter.AccountID = p.AccountID
	}
	if p.Search != "" {
		needle := strings.ToLower(strings.TrimSpace(p.Search))
		for _, identity := range fleet {
			if strings.Contains(strings.ToLower(identity.DisplayName), needle) {
				filter.SearchKeys = append(filter.SearchKeys, identity.AllKeys()...)
			}
		}
	}
	return sc, set, filter, nil
}

func (s *Service) readGroups(ctx context.Context, sc *scope.DataScope, set *common.IdentityIndex, filter Filter, p Params) (map[groupedKey]*aggregate, error) {
	// Batches are read and staged in order; their ClickHouse severity lookups
	// run up to lookupsInFlight at a time and are applied in batch order, so
	// the result is the sequential one. One lookup after another was ~20 s of
	// a 30-day list (232 lookups of 2500 ids).
	type pending struct {
		staged []stagedAlert
		events map[string]map[string]common.AlertRiskEvent
		done   chan struct{}
	}
	ctx, cancel := context.WithCancel(ctx)
	defer cancel()
	queue := make(chan *pending, lookupsInFlight)
	sem := make(chan struct{}, lookupsInFlight)
	var readErr error // written before close(queue), read after it
	var severityDown atomic.Bool
	// ScopedKeys is applied here, not in SQL: as an IN (unnest ...) filter
	// Postgres ran one index scan per key over every remaining alert for each
	// batch (0.4 s a batch, 82 s for a 30-day dashboard summary). Unscoped,
	// a batch walks the (created_at, id) index and stops at batchSize.
	var scoped map[identityKey]bool
	if p.ScopedKeys != nil {
		scoped = make(map[identityKey]bool, len(p.ScopedKeys))
		for _, k := range p.ScopedKeys {
			scoped[identityKey{k.AccountID, k.SourceType, k.IdentityName}] = true
		}
	}
	go func() {
		defer close(queue)
		refs := map[identityKey]common.AnomalyIdentityRef{}
		counts := map[groupedKey]int64{}
		var after *common.AlertCursor
		for {
			rows, e := s.repo.Batch(ctx, sc, filter, after, batchSize)
			if e != nil {
				readErr = &common.StoreUnavailableError{Op: "read alerts for grouping", Err: e}
				return
			}
			if len(rows) == 0 {
				return
			}
			last := rows[len(rows)-1].Row
			after = &common.AlertCursor{CreatedAt: last.CreatedAt, ID: last.ID}
			full := len(rows) == batchSize
			rows = keepScoped(rows, scoped)
			for _, row := range rows {
				k := identityKey{row.AccountID, row.Row.Key.SourceType, row.Row.Key.IdentityName}
				if _, ok := refs[k]; !ok {
					refs[k] = common.AnomalyIdentityRefFor(row.Row, set)
				}
			}
			// Rows are newest-first. Plan the batch before CH lookups so that
			// only the first 99 alerts of each group need severity enrichment.
			staged, ids, err := stageBatch(rows, refs, counts, "")
			if err != nil {
				readErr = &common.StoreUnavailableError{Op: "decode alert observed value", Err: err}
				return
			}
			// Severity is decoration on groups Postgres already counted: without
			// ClickHouse, or once one lookup fails, the rest show Unknown rather
			// than the whole list failing (a 9 s ClickHouse timeout used to
			// turn the anomalies tab into a 503).
			if len(ids) > 0 && (s.events == nil || !s.events.Enabled() || severityDown.Load()) {
				ids = nil
			}
			p := &pending{staged: staged, events: map[string]map[string]common.AlertRiskEvent{}, done: make(chan struct{})}
			select {
			case sem <- struct{}{}:
			case <-ctx.Done():
				return
			}
			go func() {
				defer func() { <-sem; close(p.done) }()
				if len(ids) == 0 || severityDown.Load() {
					return
				}
				ev, err := s.events.AlertRiskEvents(ctx, ids)
				if err != nil {
					if ctx.Err() == nil && severityDown.CompareAndSwap(false, true) {
						slog.WarnContext(ctx, "anomaly list: ClickHouse severity lookup failed, severity shown as unknown", "tenant_id", sc.TenantID, "err", err)
					}
					return
				}
				p.events = ev
			}()
			select {
			case queue <- p:
			case <-ctx.Done():
				return
			}
			if !full {
				return
			}
		}
	}()

	groups := map[groupedKey]*aggregate{}
	for p := range queue {
		<-p.done
		for _, entry := range p.staged {
			var sev *string
			if entry.needsSeverity {
				ev, ok := p.events[entry.alert.AccountID][strings.TrimSpace(entry.alert.Row.EventID)]
				sev = eventSeverity(ev, ok)
			}
			addGroupedAlert(groups, entry.alert, entry.ref, entry.valueKey, entry.raw, sev)
		}
	}
	if readErr != nil {
		return nil, readErr
	}
	return groups, nil
}

func eventSeverity(e common.AlertRiskEvent, ok bool) *string {
	if !ok {
		return nil
	}
	switch strings.ToLower(strings.TrimSpace(e.EventRiskSeverity)) {
	case "critical":
		s := "Critical"
		return &s
	case "high":
		s := "High"
		return &s
	case "medium":
		s := "Medium"
		return &s
	case "low":
		s := "Low"
		return &s
	case "pending":
		s := "Pending"
		return &s
	case "unknown":
		s := "Unknown"
		return &s
	}
	return nil
}
func severityRank(v *string) int {
	if v == nil {
		return 0
	}
	switch strings.ToLower(*v) {
	case "critical":
		return 6
	case "high":
		return 5
	case "medium":
		return 4
	case "low":
		return 3
	case "pending":
		return 2
	case "unknown":
		return 1
	}
	return 0
}

// stagedAlert is one mapped row. needsSeverity is true only for the 99
// newest rows in its group, independent of event-id presence.
type stagedAlert struct {
	alert         scopedAlert
	ref           common.AnomalyIdentityRef
	valueKey      string
	raw           json.RawMessage
	needsSeverity bool
}

// keepScoped drops rows outside scoped; nil keeps every row, an empty
// non-nil scope keeps none (as the SQL IN filter it replaces did).
func keepScoped(rows []scopedAlert, scoped map[identityKey]bool) []scopedAlert {
	if scoped == nil {
		return rows
	}
	kept := rows[:0]
	for _, row := range rows {
		if scoped[identityKey{row.AccountID, row.Row.Key.SourceType, row.Row.Key.IdentityName}] {
			kept = append(kept, row)
		}
	}
	return kept
}

// stageBatch expects the repository's descending (created_at,id) order.
// counts is each group's capped count so far; the caller keeps one map for
// the whole scan and stageBatch advances it, so a batch can be staged before
// the previous one is applied.
func stageBatch(rows []scopedAlert, refs map[identityKey]common.AnomalyIdentityRef, counts map[groupedKey]int64, search string) ([]stagedAlert, []common.AlertEventRef, error) {
	staged := make([]stagedAlert, 0, len(rows))
	var ids []common.AlertEventRef
	seen := map[string]map[string]bool{}
	needle := strings.ToLower(search)
	for _, a := range rows {
		key := identityKey{a.AccountID, a.Row.Key.SourceType, a.Row.Key.IdentityName}
		ref, ok := refs[key]
		if !ok {
			continue
		}
		if needle != "" && !strings.Contains(strings.ToLower(ref.DisplayName), needle) && !strings.Contains(strings.ToLower(a.Row.Key.IdentityName), needle) {
			fallback := common.AnomalyIdentityRefFor(a.Row, common.NewIdentityIndex(nil))
			if !strings.Contains(strings.ToLower(fallback.DisplayName), needle) {
				continue
			}
		}
		value, raw, err := canonicalJSON(a.Row.ObservedValue)
		if err != nil {
			return nil, nil, err
		}
		if a.Row.Dimension == common.FrequencyDimension {
			value = "" // a running count: one group per identity, showing the newest
		}
		gk := groupedKey{key, a.Row.Dimension, a.Row.Status, value}
		count := counts[gk]
		needs := count < severitySampleLimit
		if count < groupCountCap {
			count++
		}
		counts[gk] = count
		staged = append(staged, stagedAlert{alert: a, ref: ref, valueKey: value, raw: raw, needsSeverity: needs})
		id := strings.TrimSpace(a.Row.EventID)
		if needs && id != "" {
			if seen[a.AccountID] == nil {
				seen[a.AccountID] = map[string]bool{}
			}
			if !seen[a.AccountID][id] {
				ids = append(ids, common.AlertEventRefFor(a.AccountID, a.Row))
				seen[a.AccountID][id] = true
			}
		}
	}
	return staged, ids, nil
}

// addGroupedAlert must be called in descending (created_at,id) order.
// Severity covers only the newest 99 matching alert rows; count saturates at
// 100 (meaning 99+). Latest timestamp is independent of severity.
func addGroupedAlert(groups map[groupedKey]*aggregate, a scopedAlert, ref common.AnomalyIdentityRef, valueKey string, raw json.RawMessage, sev *string) {
	k := identityKey{a.AccountID, a.Row.Key.SourceType, a.Row.Key.IdentityName}
	gk := groupedKey{k, a.Row.Dimension, a.Row.Status, valueKey}
	if g, found := groups[gk]; found {
		if g.item.Count < severitySampleLimit && severityRank(sev) > severityRank(g.item.Severity) {
			g.item.Severity = sev
		}
		if g.item.Count < groupCountCap {
			g.item.Count++
		}
		if a.Row.CreatedAt.After(g.item.LatestDetectedAt) || (a.Row.CreatedAt.Equal(g.item.LatestDetectedAt) && a.Row.ID > g.lastID) {
			g.item.LatestDetectedAt = a.Row.CreatedAt
			g.lastID = a.Row.ID
			g.item.LatestID = a.Row.ID
		}
		if a.Row.CreatedAt.Before(g.item.FirstDetectedAt) {
			g.item.FirstDetectedAt = a.Row.CreatedAt
		}
	} else {
		groups[gk] = &aggregate{item: aggregateItem{Identity: ref, AccountID: a.AccountID, Dimension: a.Row.Dimension, Group: Group{ObservedValue: raw, State: a.Row.Status, Severity: sev, Count: 1, LatestDetectedAt: a.Row.CreatedAt, FirstDetectedAt: a.Row.CreatedAt, LatestID: a.Row.ID}}, lastID: a.Row.ID}
	}
}

// nestedResponse pages identities, not groups. The sorted input order ensures
// identity, dimension and group order all follow latest occurrence first.
func nestedResponse(groups map[groupedKey]*aggregate, severity string, page, limit int) *Response {
	result := make([]*aggregate, 0, len(groups))
	for _, g := range groups {
		if severity == "" || (g.item.Severity != nil && strings.EqualFold(*g.item.Severity, severity)) {
			result = append(result, g)
		}
	}
	sort.Slice(result, func(i, j int) bool {
		a, b := result[i], result[j]
		if !a.item.LatestDetectedAt.Equal(b.item.LatestDetectedAt) {
			return a.item.LatestDetectedAt.After(b.item.LatestDetectedAt)
		}
		if a.lastID != b.lastID {
			return a.lastID > b.lastID
		}
		if a.item.AccountID != b.item.AccountID {
			return a.item.AccountID < b.item.AccountID
		}
		if a.item.Identity.SourceType != b.item.Identity.SourceType {
			return a.item.Identity.SourceType < b.item.Identity.SourceType
		}
		if a.item.Identity.IdentityName != b.item.Identity.IdentityName {
			return a.item.Identity.IdentityName < b.item.Identity.IdentityName
		}
		if a.item.Dimension != b.item.Dimension {
			return a.item.Dimension < b.item.Dimension
		}
		if a.item.State != b.item.State {
			return a.item.State < b.item.State
		}
		return string(a.item.ObservedValue) < string(b.item.ObservedValue)
	})
	type builder struct {
		item       IdentityItem
		dimensions map[string]int
	}
	identities := make([]*builder, 0)
	index := map[identityKey]*builder{}
	for _, g := range result {
		v := g.item
		k := identityKey{account: v.AccountID, source: v.Identity.SourceType, name: v.Identity.IdentityName}
		item, ok := index[k]
		if !ok {
			item = &builder{item: IdentityItem{Identity: v.Identity, AccountID: v.AccountID, Dimensions: []Dimension{}}, dimensions: map[string]int{}}
			index[k] = item
			identities = append(identities, item)
		}
		d, ok := item.dimensions[v.Dimension]
		if !ok {
			d = len(item.item.Dimensions)
			item.dimensions[v.Dimension] = d
			item.item.Dimensions = append(item.item.Dimensions, Dimension{Dimension: v.Dimension, Groups: []Group{}})
		}
		item.item.Dimensions[d].Groups = append(item.item.Dimensions[d].Groups, v.Group)
	}
	if page < 1 {
		page = 1
	}
	if limit < 1 {
		limit = 25
	}
	if limit > 100 {
		limit = 100
	}
	total := len(identities)
	pageCount := (total + limit - 1) / limit
	start := total
	if page-1 <= total/limit {
		start = (page - 1) * limit
		if start > total {
			start = total
		}
	}
	end := start + limit
	if end > total {
		end = total
	}
	items := make([]IdentityItem, 0, end-start)
	for _, b := range identities[start:end] {
		items = append(items, b.item)
	}
	return &Response{Items: items, Page: page, Limit: limit, PageCount: pageCount, TotalCount: len(result), TotalIdentities: total}
}

// SeverityCounts remain available, now counting distinct groups rather than alert rows.
func addGroupSeverity(c *SeverityCounts, s *string, n int) {
	if s == nil {
		c.Unknown += n
		return
	}
	switch strings.ToLower(*s) {
	case "critical":
		c.Critical += n
	case "high":
		c.High += n
	case "medium":
		c.Medium += n
	case "low":
		c.Low += n
	case "pending":
		c.Pending += n
	default:
		c.Unknown += n
	}
}
