package anomalylist

import (
	"context"
	"encoding/json"
	"fmt"
	"log/slog"
	"sort"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"nhi-backend-api/internal/modules/genome/common"
	"nhi-backend-api/internal/platform/scope"
)

const (
	batchSize           = 2500
	lookupsInFlight     = 6
	severitySampleLimit = 99
	groupCountCap       = 100
)

type Service struct {
	lookup *common.MonitoredIdentityLookup
	repo   *Repository
	events *common.MonitoringEvents
	groups *groupCache
}

func NewService(l *common.MonitoredIdentityLookup, r *Repository, e *common.MonitoringEvents) *Service {
	return &Service{lookup: l, repo: r, events: e, groups: &sharedGroupCache}
}

type Params struct {
	Cursor                                                                                   string
	ScopedKeys                                                                               []common.ScopedMonitoringKey
	IdentityKeys                                                                             []common.MonitoringKey
	Severity, Dimension, State, SourceType, IdentityName, EventID, Search, AccountID, Region string
	From, To                                                                                 *time.Time
	Page, Limit                                                                              int
	GroupPage, GroupLimit                                                                    int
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

func (s *Service) List(ctx context.Context, userID, tenantID, dbName string, p Params) (*Response, *string, error) {
	if p.Page < 1 {
		p.Page = 1
	}
	if p.Limit < 1 {
		p.Limit = 25
	}
	if p.Limit > 100 {
		p.Limit = 100
	}
	if p.GroupLimit > 100 {
		p.GroupLimit = 100
	}
	if p.GroupLimit > 0 && p.GroupPage < 1 {
		p.GroupPage = 1
	}
	from, to, err := boundedWindow(p.From, p.To, time.Now().UTC().Truncate(time.Second))
	p.From, p.To = from, to
	if err != nil {
		return nil, nil, err
	}
	groups, err := s.groupAlerts(ctx, userID, tenantID, dbName, p)
	if err != nil {
		return nil, nil, err
	}
	out := nestedResponseWithGroups(groups, p.Severity, p.Page, p.Limit, p.GroupPage, p.GroupLimit)
	for _, g := range groups {
		addGroupSeverity(&out.SeverityCounts, g.item.Severity)
	}
	if err := common.BudgetExceeded(ctx, "anomaly list"); err != nil {
		return nil, nil, err
	}
	return out, nil, nil
}

type GroupSummary struct {
	Total, Critical  int
	SeverityComplete bool
	ByDimension      map[string]int
}

func (s *Service) Summarize(ctx context.Context, userID, tenantID, dbName string, p Params) (GroupSummary, error) {
	if p.From == nil || p.To == nil || !p.From.Before(*p.To) {
		return GroupSummary{}, fmt.Errorf("invalid anomaly time window")
	}
	groups, err := s.groupAlerts(ctx, userID, tenantID, dbName, p)
	if err != nil {
		return GroupSummary{}, err
	}
	return summarizeGroups(groups), nil
}

func scopeGroupCacheKey(sc *scope.DataScope, p Params) string {
	accts := append([]string(nil), sc.AccountIDs...)
	sort.Strings(accts)
	regs := append([]string(nil), sc.Regions...)
	sort.Strings(regs)
	return groupCacheKey("scope:"+sc.Schema, strings.Join(accts, ","), strings.Join(regs, ","), p)
}

// SummarizeWithScope avoids re-resolving DataScope when the caller (e.g.
// DashboardSummaryService) already resolved it.
func (s *Service) SummarizeWithScope(ctx context.Context, sc *scope.DataScope, p Params) (GroupSummary, error) {
	if p.From == nil || p.To == nil || !p.From.Before(*p.To) {
		return GroupSummary{}, fmt.Errorf("invalid anomaly time window")
	}
	gc := s.groups
	if gc == nil {
		gc = &sharedGroupCache
	}
	key := scopeGroupCacheKey(sc, p)
	groups, err := gc.get(ctx, key, func(c context.Context) (map[groupedKey]*aggregate, error) {
		return s.readGroupsWithScope(c, sc, "", p)
	})
	if err != nil {
		return GroupSummary{}, err
	}
	return summarizeGroups(groups), nil
}

func summarizeGroups(groups map[groupedKey]*aggregate) GroupSummary {
	out := GroupSummary{
		SeverityComplete: true,
		ByDimension:      make(map[string]int, 8),
	}
	for _, g := range groups {
		out.Total++
		out.ByDimension[g.item.Dimension]++
		if g.item.Severity == nil {
			out.SeverityComplete = false
		}
		if g.item.Severity != nil && strings.EqualFold(*g.item.Severity, "Critical") {
			out.Critical++
		}
	}
	return out
}

func (s *Service) groupAlerts(ctx context.Context, userID, tenantID, dbName string, p Params) (map[groupedKey]*aggregate, error) {
	gc := s.groups
	if gc == nil {
		gc = &sharedGroupCache
	}
	if s.lookup != nil {
		sc, err := s.lookup.Scope(ctx, userID, tenantID, dbName)
		if err != nil {
			return nil, err
		}
		key := scopeGroupCacheKey(sc, p)
		return gc.get(ctx, key, func(c context.Context) (map[groupedKey]*aggregate, error) {
			return s.readGroupsWithScope(c, sc, tenantID, p)
		})
	}
	return gc.get(ctx, groupCacheKey(userID, tenantID, dbName, p), func(c context.Context) (map[groupedKey]*aggregate, error) {
		return s.readGroups(c, userID, tenantID, dbName, p)
	})
}

func (s *Service) readGroups(ctx context.Context, userID, tenantID, dbName string, p Params) (map[groupedKey]*aggregate, error) {
	sc, err := s.lookup.Scope(ctx, userID, tenantID, dbName)
	if err != nil {
		return nil, err
	}
	return s.readGroupsWithScope(ctx, sc, tenantID, p)
}

func (s *Service) readGroupsWithScope(ctx context.Context, sc *scope.DataScope, tenantID string, p Params) (map[groupedKey]*aggregate, error) {
	mapped, err := common.MappedBaselines(ctx, sc, s.events)
	if err != nil {
		return nil, &common.StoreUnavailableError{Op: "read genome baselines", Err: err}
	}

	var callerScoped map[identityKey]bool
	if p.ScopedKeys != nil {
		callerScoped = make(map[identityKey]bool, len(p.ScopedKeys))
		for _, k := range p.ScopedKeys {
			callerScoped[identityKey{k.AccountID, k.SourceType, k.IdentityName}] = true
		}
	}

	srcFilter := strings.ToUpper(strings.TrimSpace(p.SourceType))
	accFilter := strings.TrimSpace(p.AccountID)
	regFilter := strings.TrimSpace(p.Region)

	// Option A strict gate: only baselines that successfully mapped to PostgreSQL
	// identities via common.MappedBaselines can contribute anomaly groups.
	fleet := make([]common.MonitoredIdentity, 0, len(mapped))
	scoped := make(map[identityKey]bool, len(mapped)*2)
	allowedScopedKeys := make([]common.ScopedMonitoringKey, 0, len(mapped)*2)

	for _, m := range mapped {
		if srcFilter != "" && m.Baseline.Key.SourceType != srcFilter {
			continue
		}
		if accFilter != "" && m.AccountID != accFilter {
			continue
		}
		if regFilter != "" && !strings.EqualFold(m.Region, regFilter) {
			continue
		}
		fleet = append(fleet, m.ToMonitoredIdentity())
		for _, ak := range m.AlertKeys() {
			ik := identityKey{m.AccountID, ak.SourceType, ak.IdentityName}
			if callerScoped != nil && !callerScoped[ik] {
				continue
			}
			if !scoped[ik] {
				scoped[ik] = true
				allowedScopedKeys = append(allowedScopedKeys, common.ScopedMonitoringKey{
					AccountID:    m.AccountID,
					SourceType:   ak.SourceType,
					IdentityName: ak.IdentityName,
				})
			}
		}
	}

	if len(allowedScopedKeys) == 0 {
		return map[groupedKey]*aggregate{}, nil
	}

	set := common.NewIdentityIndex(fleet)

	filter := Filter{
		Dimension:         p.Dimension,
		Status:            p.State,
		SourceType:        p.SourceType,
		IdentityName:      p.IdentityName,
		Keys:              p.IdentityKeys,
		AllowedScopedKeys: allowedScopedKeys,
		EventID:           p.EventID,
		Search:            p.Search,
		From:              p.From,
		To:                p.To,
		Accounts:          sc.AccountIDs,
	}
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

	// Single PostgreSQL GROUP BY query restricted to mapped baseline keys.
	groupedRows, err := s.repo.GroupedRows(ctx, sc, filter)
	if err != nil {
		return nil, &common.StoreUnavailableError{Op: "read grouped alerts", Err: err}
	}

	type preparedGroup struct {
		gk           groupedKey
		ref          common.AnomalyIdentityRef
		accountID    string
		dimension    string
		state        string
		raw          json.RawMessage
		cappedCount  int64
		latestAt     time.Time
		firstAt      time.Time
		latestID     int64
		sampleEvents []string
		stored       *string
	}

	prepared := make([]preparedGroup, 0, len(groupedRows))
	eventIDsByAccount := map[string][]string{}
	seenEventIDs := map[string]map[string]struct{}{}
	var earliestDetected time.Time

	for _, row := range groupedRows {
		ik := identityKey{row.AccountID, row.SourceType, row.IdentityName}
		if !scoped[ik] {
			continue
		}
		alertProbe := common.AlertRow{
			ID:               row.LatestID,
			AccountID:        row.AccountID,
			Key:              common.MonitoringKey{SourceType: row.SourceType, IdentityName: row.IdentityName},
			IdentityMetadata: row.LatestMetadata,
		}
		ref := common.AnomalyIdentityRefFor(alertProbe, set)
		if p.Search != "" {
			needle := strings.ToLower(strings.TrimSpace(p.Search))
			if needle != "" && !strings.Contains(strings.ToLower(ref.DisplayName), needle) && !strings.Contains(strings.ToLower(row.IdentityName), needle) {
				continue
			}
		}

		vKey, raw, cErr := canonicalJSON(row.ObservedValue)
		if cErr != nil {
			return nil, &common.StoreUnavailableError{Op: "decode alert observed value", Err: cErr}
		}

		gk := groupedKey{
			identity:  ik,
			dimension: row.Dimension,
			state:     row.Status,
			value:     vKey,
		}
		prepared = append(prepared, preparedGroup{
			gk:           gk,
			ref:          ref,
			accountID:    row.AccountID,
			dimension:    row.Dimension,
			state:        row.Status,
			raw:          raw,
			cappedCount:  row.CappedCount,
			latestAt:     row.LatestDetectedAt,
			firstAt:      row.FirstDetectedAt,
			latestID:     row.LatestID,
			sampleEvents: row.SampleEventIDs,
			stored:       storedSeverity(row.Severity),
		})
		if !row.FirstDetectedAt.IsZero() && (earliestDetected.IsZero() || row.FirstDetectedAt.Before(earliestDetected)) {
			earliestDetected = row.FirstDetectedAt
		}

		// Only rows without a stored severity need the ClickHouse lookup.
		if row.SeverityMissing && s.events != nil && s.events.Enabled() {
			if seenEventIDs[row.AccountID] == nil {
				seenEventIDs[row.AccountID] = map[string]struct{}{}
			}
			for i, eid := range row.SampleEventIDs {
				if i >= 5 {
					break
				}
				eid = strings.TrimSpace(eid)
				if eid == "" {
					continue
				}
				if _, dup := seenEventIDs[row.AccountID][eid]; !dup {
					seenEventIDs[row.AccountID][eid] = struct{}{}
					eventIDsByAccount[row.AccountID] = append(eventIDsByAccount[row.AccountID], eid)
				}
			}
		}
	}

	riskByAccount := map[string]map[string]common.AlertRiskEvent{}
	if len(eventIDsByAccount) > 0 && s.events != nil && s.events.Enabled() {
		// SQS keeps a message for at most 14 days, so an event processed from a
		// backlog can be that much older than its alert.
		var eventSince *time.Time
		if !earliestDetected.IsZero() {
			t := earliestDetected.UTC().Add(-15 * 24 * time.Hour)
			eventSince = &t
		} else if p.From != nil && !p.From.IsZero() {
			t := p.From.UTC().Add(-15 * 24 * time.Hour)
			eventSince = &t
		}

		type chTask struct {
			account string
			ids     []string
		}
		var tasks []chTask
		for acct, ids := range eventIDsByAccount {
			for start := 0; start < len(ids); start += batchSize {
				end := start + batchSize
				if end > len(ids) {
					end = len(ids)
				}
				tasks = append(tasks, chTask{account: acct, ids: ids[start:end]})
			}
		}

		var (
			mu           sync.Mutex
			wg           sync.WaitGroup
			sem          = make(chan struct{}, lookupsInFlight)
			severityDown atomic.Bool
		)
		for _, task := range tasks {
			task := task
			wg.Add(1)
			go func() {
				defer wg.Done()
				select {
				case sem <- struct{}{}:
				case <-ctx.Done():
					return
				}
				defer func() { <-sem }()
				if severityDown.Load() {
					return
				}
				ev, chErr := s.events.AlertRiskEventsForAccountSince(ctx, task.account, task.ids, eventSince)
				if chErr != nil {
					if ctx.Err() == nil && severityDown.CompareAndSwap(false, true) {
						slog.WarnContext(ctx, "anomaly list: ClickHouse severity lookup failed, severity shown as unknown", "tenant_id", tenantID, "err", chErr)
					}
					return
				}
				mu.Lock()
				if riskByAccount[task.account] == nil {
					riskByAccount[task.account] = make(map[string]common.AlertRiskEvent, len(ev))
				}
				for k, v := range ev {
					riskByAccount[task.account][k] = v
				}
				mu.Unlock()
			}()
		}
		wg.Wait()
	}

	groups := make(map[groupedKey]*aggregate, len(prepared))
	for _, pg := range prepared {
		bestSev := pg.stored
		acctEvents := riskByAccount[pg.accountID]
		for _, eid := range pg.sampleEvents {
			eid = strings.TrimSpace(eid)
			if eid == "" {
				continue
			}
			ev, ok := acctEvents[eid]
			sev := eventSeverity(ev, ok)
			if severityRank(sev) > severityRank(bestSev) {
				bestSev = sev
			}
		}
		if existing, found := groups[pg.gk]; found {
			// Defensive merge if two JSON representations normalized to same canonical key.
			if severityRank(bestSev) > severityRank(existing.item.Severity) {
				existing.item.Severity = bestSev
			}
			sum := existing.item.Count + pg.cappedCount
			if sum > groupCountCap {
				sum = groupCountCap
			}
			existing.item.Count = sum
			if pg.latestAt.After(existing.item.LatestDetectedAt) || (pg.latestAt.Equal(existing.item.LatestDetectedAt) && pg.latestID > existing.lastID) {
				existing.item.LatestDetectedAt = pg.latestAt
				existing.lastID = pg.latestID
				existing.item.LatestID = pg.latestID
			}
			if pg.firstAt.Before(existing.item.FirstDetectedAt) {
				existing.item.FirstDetectedAt = pg.firstAt
			}
		} else {
			groups[pg.gk] = &aggregate{
				item: aggregateItem{
					Identity:  pg.ref,
					AccountID: pg.accountID,
					Dimension: pg.dimension,
					Group: Group{
						ObservedValue:    pg.raw,
						State:            pg.state,
						Severity:         bestSev,
						Count:            pg.cappedCount,
						LatestDetectedAt: pg.latestAt,
						FirstDetectedAt:  pg.firstAt,
						LatestID:         pg.latestID,
					},
				},
				lastID: pg.latestID,
			}
		}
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

// storedSeverity is the name of an alerts.severity number; nil for 0 (none).
func storedSeverity(v int64) *string {
	var s string
	switch v {
	case 4:
		s = "Critical"
	case 3:
		s = "High"
	case 2:
		s = "Medium"
	case 1:
		s = "Low"
	default:
		return nil
	}
	return &s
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

type stagedAlert struct {
	alert         scopedAlert
	ref           common.AnomalyIdentityRef
	valueKey      string
	raw           json.RawMessage
	needsSeverity bool
}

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

func stageBatch(rows []scopedAlert, refs map[identityKey]common.AnomalyIdentityRef, counts map[groupedKey]int64, search string) ([]stagedAlert, map[string][]string, error) {
	staged := make([]stagedAlert, 0, len(rows))
	ids := map[string][]string{}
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
				ids[a.AccountID] = append(ids[a.AccountID], id)
				seen[a.AccountID][id] = true
			}
		}
	}
	return staged, ids, nil
}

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
		groups[gk] = &aggregate{
			item: aggregateItem{
				Identity:  ref,
				AccountID: a.AccountID,
				Dimension: a.Row.Dimension,
				Group: Group{
					ObservedValue:    raw,
					State:            a.Row.Status,
					Severity:         sev,
					Count:            1,
					LatestDetectedAt: a.Row.CreatedAt,
					FirstDetectedAt:  a.Row.CreatedAt,
					LatestID:         a.Row.ID,
				},
			},
			lastID: a.Row.ID,
		}
	}
}

func nestedResponse(groups map[groupedKey]*aggregate, severity string, page, limit int) *Response {
	return nestedResponseWithGroups(groups, severity, page, limit, 0, 0)
}

func nestedResponseWithGroups(groups map[groupedKey]*aggregate, severity string, page, limit, groupPage, groupLimit int) *Response {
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
		item.item.Dimensions[d].TotalGroups++
		item.item.TotalGroups++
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
	if groupLimit > 100 {
		groupLimit = 100
	}
	if groupLimit > 0 && groupPage < 1 {
		groupPage = 1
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
		it := b.item
		if groupLimit > 0 {
			dims := make([]Dimension, len(it.Dimensions))
			maxDimPages := 0
			for i, dim := range it.Dimensions {
				totalDim := len(dim.Groups)
				dimPages := (totalDim + groupLimit - 1) / groupLimit
				if dimPages > maxDimPages {
					maxDimPages = dimPages
				}
				gStart := totalDim
				if groupPage-1 <= totalDim/groupLimit {
					gStart = (groupPage - 1) * groupLimit
					if gStart > totalDim {
						gStart = totalDim
					}
				}
				gEnd := gStart + groupLimit
				if gEnd > totalDim {
					gEnd = totalDim
				}
				sliced := make([]Group, 0, gEnd-gStart)
				sliced = append(sliced, dim.Groups[gStart:gEnd]...)
				dims[i] = Dimension{
					Dimension:      dim.Dimension,
					TotalGroups:    totalDim,
					GroupPage:      groupPage,
					GroupLimit:     groupLimit,
					GroupPageCount: dimPages,
					HasMoreGroups:  groupPage < dimPages,
					Groups:         sliced,
				}
			}
			it.Dimensions = dims
			it.GroupPageCount = maxDimPages
		}
		items = append(items, it)
	}
	resp := &Response{
		Items:           items,
		Page:            page,
		Limit:           limit,
		PageCount:       pageCount,
		TotalCount:      len(result),
		TotalIdentities: total,
	}
	if groupLimit > 0 {
		resp.GroupPage = groupPage
		resp.GroupLimit = groupLimit
	}
	return resp
}

func addGroupSeverity(c *SeverityCounts, s *string) {
	if s == nil {
		c.Unknown++
		return
	}
	switch strings.ToLower(*s) {
	case "critical":
		c.Critical++
	case "high":
		c.High++
	case "medium":
		c.Medium++
	case "low":
		c.Low++
	case "pending":
		c.Pending++
	default:
		c.Unknown++
	}
}
