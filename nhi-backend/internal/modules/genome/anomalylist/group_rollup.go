package anomalylist

import (
	"context"
	"encoding/json"
	"sort"
	"strconv"
	"strings"

	"nhi-backend-api/internal/modules/genome/common"
	"nhi-backend-api/internal/platform/scope"
)

// rankOf is the alert_hourly_severity rank of a severity filter value (-1: none).
func rankOf(severity string) int {
	if severity == "" {
		return -1
	}
	for r := 1; r <= 6; r++ {
		if s := common.SeverityOfRank(r); strings.EqualFold(*s, severity) {
			return r
		}
	}
	return -2 // matches nothing, as an unknown severity did
}

// rollupList is List from the hourly rollup (see Repository.GroupPage).
// It differs from the raw read in two ways, both deliberate: counts are
// exact (a group still shows 99+ from 100), and a group's severity is the
// highest of ALL its alerts in the window (raw: of its newest 99).
func (s *Service) rollupList(ctx context.Context, sc *scope.DataScope, set *common.IdentityIndex, f Filter, scoped []common.ScopedMonitoringKey, p Params) (*Response, error) {
	res, err := s.repo.GroupPage(ctx, sc, f, pageQuery{Severity: rankOf(p.Severity), Page: p.Page, Limit: p.Limit, GroupPage: p.GroupPage, GroupLimit: p.GroupLimit, Scoped: scoped})
	if err != nil {
		return nil, &common.StoreUnavailableError{Op: "read anomaly groups", Err: err}
	}
	out := &Response{Items: make([]IdentityItem, 0, len(res.Page)), Page: p.Page, Limit: p.Limit, TotalCount: res.Total, TotalIdentities: res.Identities}
	out.PageCount = (res.Identities + p.Limit - 1) / p.Limit
	for rank, n := range res.Severity {
		r, _ := strconv.Atoi(rank)
		addGroupSeverity(&out.SeverityCounts, common.SeverityOfRank(r), n)
	}
	type key struct{ account, source, name string }
	items := map[key]*IdentityItem{}
	dimIndex := map[key]map[string]int{}
	for _, id := range res.Page {
		var meta []byte
		if id.DisplayName != nil {
			meta, _ = json.Marshal(map[string]string{"display_name": *id.DisplayName})
		}
		ref := common.AnomalyIdentityRefFor(common.AlertRow{Key: common.MonitoringKey{SourceType: id.SourceType, IdentityName: id.IdentityName}, IdentityMetadata: meta}, set)
		out.Items = append(out.Items, IdentityItem{Identity: ref, AccountID: id.AccountID, Dimensions: []Dimension{}})
	}
	for i := range out.Items {
		it := &out.Items[i]
		items[key{it.AccountID, it.Identity.SourceType, it.Identity.IdentityName}] = it
	}
	// Dimensions newest first, as the raw read orders them.
	sort.SliceStable(res.Dims, func(a, b int) bool {
		if !res.Dims[a].LastAt.Equal(res.Dims[b].LastAt) {
			return res.Dims[a].LastAt.After(res.Dims[b].LastAt)
		}
		return res.Dims[a].Dimension < res.Dims[b].Dimension
	})
	for _, d := range res.Dims {
		k := key{d.AccountID, d.SourceType, d.IdentityName}
		it := items[k]
		if it == nil {
			continue
		}
		if dimIndex[k] == nil {
			dimIndex[k] = map[string]int{}
		}
		dimIndex[k][d.Dimension] = len(it.Dimensions)
		it.Dimensions = append(it.Dimensions, Dimension{Dimension: d.Dimension, Groups: []Group{}, GroupCount: d.Groups, AlertCount: d.Alerts,
			Severity: common.SeverityOfRank(d.Rank), UnratedCount: d.Unrated, LatestDetectedAt: d.LastAt.UTC()})
	}
	for _, g := range res.Groups {
		k := key{g.AccountID, g.SourceType, g.IdentityName}
		it, ok := items[k]
		if !ok {
			continue
		}
		di, ok := dimIndex[k][g.Dimension]
		if !ok {
			continue
		}
		_, raw, err := canonicalJSON(g.Observed)
		if err != nil {
			return nil, &common.StoreUnavailableError{Op: "decode alert observed value", Err: err}
		}
		it.Dimensions[di].Groups = append(it.Dimensions[di].Groups, Group{ObservedValue: raw, State: g.Status, Severity: common.SeverityOfRank(g.Rank),
			Count: min(g.Alerts, groupCountCap), LatestDetectedAt: g.LastAt.UTC(), FirstDetectedAt: g.FirstAt.UTC(), LatestID: g.LastID})
	}
	return out, nil
}

// rollupSummary is Summarize from the rollup: the totals only.
func (s *Service) rollupSummary(ctx context.Context, sc *scope.DataScope, f Filter, scoped []common.ScopedMonitoringKey) (GroupSummary, error) {
	res, err := s.repo.GroupPage(ctx, sc, f, pageQuery{Severity: -1, Page: 1, Limit: 0, Scoped: scoped})
	if err != nil {
		return GroupSummary{}, &common.StoreUnavailableError{Op: "read anomaly groups", Err: err}
	}
	return GroupSummary{Total: res.Total, Critical: res.Critical, SeverityComplete: res.Complete}, nil
}
