package identitylist

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"sort"
	"strings"
	"time"

	"nhi-backend-api/internal/modules/genome/common"
	"nhi-backend-api/internal/modules/genome/workloadtypes"
	"nhi-backend-api/internal/platform/scope"
)

const (
	SortRiskDesc     = "risk_desc"
	SortLastSeenDesc = "last_seen_desc"
	SortNameAsc      = "name_asc"
)

type Service struct {
	lookup *common.MonitoredIdentityLookup
	repo   *Repository
	events *common.MonitoringEvents
}

func NewService(
	lookup *common.MonitoredIdentityLookup,
	repo *Repository,
	events *common.MonitoringEvents,
) *Service {
	return &Service{
		lookup: lookup,
		repo:   repo,
		events: events,
	}
}

type Params struct {
	SourceType     string
	IdentityName   string
	Search         string
	AccountID      string
	Region         string
	Status         string
	BaselineStatus string
	Mapping        string
	Sort           string
	Page           int
	Limit          int
	Cursor         string
	AnomalyFrom    *time.Time
	AnomalyTo      *time.Time
}

type listEntry struct {
	mapped common.MappedBaselineIdentity
	score  *int
}

func (s *Service) List(
	ctx context.Context,
	userID string,
	tenantID string,
	dbName string,
	params Params,
) (*Response, *string, error) {
	if params.Sort == "" {
		params.Sort = SortRiskDesc
	}
	if params.Page < 1 {
		params.Page = 1
	}
	if params.Limit < 1 {
		params.Limit = 25
	}

	after, err := decodeListCursor(params.Cursor, params.Sort)
	if err != nil {
		return nil, nil, err
	}

	resolvedScope, err := s.lookup.Scope(ctx, userID, tenantID, dbName)
	if err != nil {
		return nil, nil, err
	}

	if params.Mapping == MappingUnmapped {
		return &Response{
			Items:      []Item{},
			Page:       params.Page,
			Limit:      params.Limit,
			PageCount:  0,
			TotalCount: 0,
		}, nil, nil
	}

	mapped, err := common.MappedBaselines(ctx, resolvedScope, s.events)
	if err != nil {
		return nil, nil, &common.StoreUnavailableError{Op: "read mapped baselines", Err: err}
	}

	canonicalFilterSrc := ""
	if params.SourceType != "" {
		if c, ok := workloadtypes.NormalizeFamily(params.SourceType); ok {
			canonicalFilterSrc = c
		} else {
			canonicalFilterSrc = params.SourceType
		}
	}

	entries := make([]listEntry, 0, len(mapped))
	for _, m := range mapped {
		if !matchesListFilter(m, params, canonicalFilterSrc) {
			continue
		}
		entries = append(entries, listEntry{mapped: m})
	}

	var riskMap map[common.MonitoringKey]common.IdentityRiskSnapshotRow
	if params.Sort == SortRiskDesc && len(entries) > 0 {
		riskMap = loadRiskForEntries(ctx, resolvedScope, entries)
		for i := range entries {
			if row, ok := bestRiskForEntry(riskMap, entries[i].mapped); ok {
				entries[i].score = row.RiskScore
			}
		}
	}

	sort.SliceStable(entries, func(i, j int) bool {
		return compareListEntries(params.Sort, entries[i], entries[j]) < 0
	})

	totalCount := len(entries)
	pageCount := 0
	if params.Limit > 0 && totalCount > 0 {
		pageCount = (totalCount + params.Limit - 1) / params.Limit
	}

	var nextCursor *string
	if params.Cursor != "" {
		if after != nil {
			cut := sort.Search(len(entries), func(idx int) bool {
				return compareCursorEntry(params.Sort, entries[idx], *after) > 0
			})
			entries = entries[cut:]
		}
		if len(entries) > params.Limit {
			entries = entries[:params.Limit]
			nextCursor = encodeListCursor(params.Sort, entries[len(entries)-1])
		}
	} else {
		start := (params.Page - 1) * params.Limit
		if start >= len(entries) {
			entries = nil
		} else {
			end := start + params.Limit
			if end > len(entries) {
				end = len(entries)
			}
			entries = entries[start:end]
		}
	}

	if riskMap == nil && len(entries) > 0 {
		riskMap = loadRiskForEntries(ctx, resolvedScope, entries)
	}

	pageScopedKeys := collectPageScopedAlertKeys(entries)
	var (
		openAlerts map[common.ScopedMonitoringKey]int
		alertsErr  error
	)
	hasExplicitWindow := (params.AnomalyFrom != nil && !params.AnomalyFrom.IsZero()) ||
		(params.AnomalyTo != nil && !params.AnomalyTo.IsZero())
	if hasExplicitWindow {
		var from, to time.Time
		if params.AnomalyFrom != nil && params.AnomalyTo != nil && !params.AnomalyFrom.IsZero() && !params.AnomalyTo.IsZero() && params.AnomalyFrom.UTC().Before(params.AnomalyTo.UTC()) {
			from, to = params.AnomalyFrom.UTC(), params.AnomalyTo.UTC()
		} else {
			var wErr error
			from, to, wErr = common.NormalizeAnomalyWindow(params.AnomalyFrom, params.AnomalyTo, time.Now())
			if wErr != nil {
				return nil, nil, wErr
			}
		}
		openAlerts, alertsErr = s.repo.OpenAnomalyGroupCounts(ctx, resolvedScope, pageScopedKeys, from, to)
	} else {
		// Default contract: return total all-time open anomalies (not 24h).
		openAlerts, alertsErr = s.repo.TotalOpenAnomalyGroupCounts(ctx, resolvedScope, pageScopedKeys)
	}
	alertsOK := common.ReadOK("identity list open anomaly groups", alertsErr)

	items := make([]Item, 0, len(entries))
	for _, e := range entries {
		it := buildListItem(e.mapped)
		if row, ok := bestRiskForEntry(riskMap, e.mapped); ok {
			it.Risk = RiskSnapshot{
				Score:    row.RiskScore,
				Severity: common.OptionalString(row.Severity),
			}
		}
		if alertsOK {
			it.OpenAnomalyCount = common.IntPtr(sumOpenAnomalyGroupsForIdentity(openAlerts, e.mapped))
		}
		items = append(items, it)
	}

	if err := common.BudgetExceeded(ctx, "identity list"); err != nil {
		return nil, nil, err
	}

	return &Response{
		Items:      items,
		Page:       params.Page,
		Limit:      params.Limit,
		PageCount:  pageCount,
		TotalCount: totalCount,
	}, nextCursor, nil
}

func buildListItem(m common.MappedBaselineIdentity) Item {
	var serviceName *string
	if m.Baseline.Key.SourceType == "ECS" {
		// ECS rule: BOTH display_name and service_name = ch.display_name ONLY.
		s := m.ServiceName
		serviceName = &s
	} else {
		// Non-ECS rule: BOTH display_name and service_name = PostgreSQL identities.name.
		serviceName = common.OptionalString(m.ServiceName)
	}

	return Item{
		ID:              m.ID,
		SourceType:      m.Baseline.Key.SourceType,
		IdentityName:    m.Baseline.Key.IdentityName,
		DisplayName:     m.DisplayName,
		NHIIdentityType: common.OptionalString(m.Inventory.Subtype),
		Status:          common.OptionalString(m.Inventory.Status),
		AccountID:       m.AccountID,
		Region:          common.OptionalString(m.Region),
		RoleKind:        common.OptionalString(m.RoleKind),
		ServiceName:     serviceName,
		Baseline: BaselineSummary{
			Status:        common.OptionalString(m.Baseline.Status),
			BuiltDays:     common.IntPtr(m.Baseline.BuiltDays),
			RequiredDays:  common.IntPtr(m.Baseline.RequiredDays),
			DaysRemaining: common.IntPtr(m.Baseline.DaysRemaining),
			ActiveSince:   m.Baseline.ActiveSince,
		},
		LastSeen: m.LastSeen,
	}
}

func matchesListFilter(m common.MappedBaselineIdentity, p Params, canonicalSrc string) bool {
	if canonicalSrc != "" && m.Baseline.Key.SourceType != canonicalSrc {
		return false
	}
	if p.IdentityName != "" && !strings.EqualFold(m.Baseline.Key.IdentityName, p.IdentityName) {
		return false
	}
	if p.AccountID != "" && m.AccountID != p.AccountID {
		return false
	}
	if p.Region != "" && !strings.EqualFold(m.Region, p.Region) {
		return false
	}
	if p.Status != "" && !strings.EqualFold(m.Inventory.Status, p.Status) {
		return false
	}
	if p.BaselineStatus != "" && !strings.EqualFold(m.Baseline.Status, p.BaselineStatus) {
		return false
	}
	if p.Search != "" {
		needle := strings.ToLower(p.Search)
		matched := strings.Contains(strings.ToLower(m.DisplayName), needle) ||
			strings.Contains(strings.ToLower(m.ServiceName), needle) ||
			strings.Contains(strings.ToLower(m.Baseline.Key.IdentityName), needle) ||
			strings.Contains(strings.ToLower(m.Inventory.ARN), needle) ||
			strings.Contains(strings.ToLower(m.AccountID), needle)
		if !matched {
			return false
		}
	}
	return true
}

func loadRiskForEntries(ctx context.Context, sc *scope.DataScope, entries []listEntry) map[common.MonitoringKey]common.IdentityRiskSnapshotRow {
	keys := collectPageAlertKeys(entries)
	if len(keys) == 0 {
		return nil
	}
	m, err := common.LatestRiskSnapshots(ctx, sc, keys)
	if !common.ReadOK("identity list risk scores", err) {
		return nil
	}
	return m
}

func collectPageAlertKeys(entries []listEntry) []common.MonitoringKey {
	seen := make(map[common.MonitoringKey]struct{}, len(entries)*2)
	out := make([]common.MonitoringKey, 0, len(entries)*2)
	for _, e := range entries {
		for _, k := range e.mapped.AlertKeys() {
			if _, dup := seen[k]; !dup {
				seen[k] = struct{}{}
				out = append(out, k)
			}
		}
	}
	return out
}

func collectPageScopedAlertKeys(entries []listEntry) []common.ScopedMonitoringKey {
	seen := make(map[common.ScopedMonitoringKey]struct{}, len(entries)*2)
	out := make([]common.ScopedMonitoringKey, 0, len(entries)*2)
	for _, e := range entries {
		acct := strings.TrimSpace(e.mapped.AccountID)
		if acct == "" {
			continue
		}
		for _, k := range e.mapped.AlertKeys() {
			sk := common.ScopedMonitoringKey{
				AccountID:    acct,
				SourceType:   k.SourceType,
				IdentityName: k.IdentityName,
			}
			if _, dup := seen[sk]; !dup {
				seen[sk] = struct{}{}
				out = append(out, sk)
			}
		}
	}
	return out
}

func sumOpenAnomalyGroupsForIdentity(openAlerts map[common.ScopedMonitoringKey]int, m common.MappedBaselineIdentity) int {
	if len(openAlerts) == 0 {
		return 0
	}
	acct := strings.TrimSpace(m.AccountID)
	if acct == "" {
		return 0
	}
	seen := make(map[common.ScopedMonitoringKey]struct{}, 4)
	total := 0
	for _, ak := range m.AlertKeys() {
		sk := common.ScopedMonitoringKey{
			AccountID:    acct,
			SourceType:   ak.SourceType,
			IdentityName: ak.IdentityName,
		}
		if _, dup := seen[sk]; dup {
			continue
		}
		seen[sk] = struct{}{}
		total += openAlerts[sk]
	}
	return total
}

func bestRiskForEntry(riskMap map[common.MonitoringKey]common.IdentityRiskSnapshotRow, m common.MappedBaselineIdentity) (common.IdentityRiskSnapshotRow, bool) {
	if len(riskMap) == 0 {
		return common.IdentityRiskSnapshotRow{}, false
	}
	var best common.IdentityRiskSnapshotRow
	found := false
	for _, k := range m.AlertKeys() {
		r, ok := riskMap[k]
		if !ok {
			continue
		}
		if !found {
			best = r
			found = true
			continue
		}
		if r.RiskScore != nil && (best.RiskScore == nil || *r.RiskScore > *best.RiskScore) {
			best = r
		}
	}
	return best, found
}

func compareListEntries(sortBy string, a, b listEntry) int {
	switch sortBy {
	case SortLastSeenDesc:
		if c := common.CompareDesc(a.mapped.LastSeen != nil, b.mapped.LastSeen != nil, func() int {
			switch {
			case a.mapped.LastSeen.Before(*b.mapped.LastSeen):
				return -1
			case a.mapped.LastSeen.After(*b.mapped.LastSeen):
				return 1
			default:
				return 0
			}
		}); c != 0 {
			return c
		}
	case SortNameAsc:
		if c := strings.Compare(strings.ToLower(a.mapped.DisplayName), strings.ToLower(b.mapped.DisplayName)); c != 0 {
			return c
		}
	default: // SortRiskDesc
		if c := common.CompareDesc(a.score != nil, b.score != nil, func() int {
			switch {
			case *a.score < *b.score:
				return -1
			case *a.score > *b.score:
				return 1
			default:
				return 0
			}
		}); c != 0 {
			return c
		}
	}
	return strings.Compare(a.mapped.ID, b.mapped.ID)
}

type listCursorPayload struct {
	Sort        string `json:"s"`
	ID          string `json:"id"`
	DisplayName string `json:"dn,omitempty"`
	Score       *int   `json:"sc,omitempty"`
	LastSeenMS  *int64 `json:"ls,omitempty"`
}

func encodeListCursor(sortBy string, e listEntry) *string {
	p := listCursorPayload{
		Sort:        sortBy,
		ID:          e.mapped.ID,
		DisplayName: e.mapped.DisplayName,
		Score:       e.score,
	}
	if e.mapped.LastSeen != nil {
		ms := e.mapped.LastSeen.UTC().UnixMilli()
		p.LastSeenMS = &ms
	}
	raw, err := json.Marshal(p)
	if err != nil {
		return nil
	}
	s := base64.RawURLEncoding.EncodeToString(raw)
	return &s
}

func decodeListCursor(rawCursor, sortBy string) (*listCursorPayload, error) {
	if rawCursor == "" {
		return nil, nil
	}
	if len(rawCursor) > 2048 {
		return nil, common.ErrInvalidCursor
	}
	raw, err := base64.RawURLEncoding.DecodeString(rawCursor)
	if err != nil {
		return nil, common.ErrInvalidCursor
	}
	var p listCursorPayload
	if json.Unmarshal(raw, &p) != nil || p.Sort != sortBy || strings.TrimSpace(p.ID) == "" {
		return nil, common.ErrInvalidCursor
	}
	return &p, nil
}

func compareCursorEntry(sortBy string, e listEntry, c listCursorPayload) int {
	var curLastSeen *time.Time
	if c.LastSeenMS != nil {
		t := time.UnixMilli(*c.LastSeenMS).UTC()
		curLastSeen = &t
	}
	cur := listEntry{
		mapped: common.MappedBaselineIdentity{
			ID:          c.ID,
			DisplayName: c.DisplayName,
			LastSeen:    curLastSeen,
		},
		score: c.Score,
	}
	return compareListEntries(sortBy, e, cur)
}
