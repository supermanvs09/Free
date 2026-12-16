package dashboardsummary

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"sort"
	"strings"
	"sync"
	"time"

	"nhi-backend-api/internal/modules/genome/anomalylist"
	"nhi-backend-api/internal/modules/genome/common"
	"nhi-backend-api/internal/modules/genome/summarycommon"
	"nhi-backend-api/internal/platform/scope"
)

var dashboardSummaryCache = common.NewSWRCache[*DashboardSummaryResponse](
	128,
	30*time.Second,
	5*time.Minute,
)

type DashboardSummaryService struct {
	repo        *summarycommon.DashboardSummaryRepository
	resolver    summarycommon.ScopeResolver
	events      *summarycommon.MonitoringEvents
	alertEvents *common.MonitoringEvents
	anomalies   *anomalylist.Service
}

func NewDashboardSummaryService(
	repo *summarycommon.DashboardSummaryRepository,
	resolver summarycommon.ScopeResolver,
	events *summarycommon.MonitoringEvents,
	alertEvents *common.MonitoringEvents,
) *DashboardSummaryService {
	return &DashboardSummaryService{
		anomalies:   anomalylist.NewService(common.NewMonitoredIdentityLookup(resolver), anomalylist.NewRepository(), alertEvents),
		repo:        repo,
		resolver:    resolver,
		events:      events,
		alertEvents: alertEvents,
	}
}

type DashboardSummaryParams struct {
	Charts     summarycommon.TimeWindow
	Cards      summarycommon.TimeWindow
	SourceType string
	AccountID  string
	Region     string
}

const (
	summaryTopN           = 10
	summaryRecentFeedRows = 50
)

type summaryIdentity struct {
	mapped common.MappedBaselineIdentity
}

func (id summaryIdentity) ref() summarycommon.DashboardIdentityRef {
	key := id.mapped.Baseline.Key
	return summarycommon.DashboardIdentityRef{
		ID:           id.mapped.AccountID + ":" + key.SourceType + ":" + key.IdentityName,
		SourceType:   key.SourceType,
		IdentityName: key.IdentityName,
		DisplayName:  id.mapped.DisplayName,
	}
}

func (s *DashboardSummaryService) GetSummary(
	ctx context.Context,
	userID string,
	tenantID string,
	dbName string,
	p DashboardSummaryParams,
) (*DashboardSummaryResponse, error) {
	sc, err := s.resolver.Resolve(ctx, userID, tenantID, dbName)
	if err != nil {
		return nil, &summarycommon.StoreUnavailableError{Op: "resolve tenant scope", Err: err}
	}

	cacheKey := buildDashboardSummaryCacheKey(s, sc, p)
	cached, err := dashboardSummaryCache.GetOrLoad(ctx, cacheKey, func(loadCtx context.Context) (*DashboardSummaryResponse, error) {
		return s.computeSummary(loadCtx, sc, p)
	})
	if err != nil {
		return nil, err
	}
	return cloneDashboardSummaryResponse(cached), nil
}

func buildDashboardSummaryCacheKey(s *DashboardSummaryService, sc *scope.DataScope, p DashboardSummaryParams) string {
	windowStamps := func(w summarycommon.TimeWindow) (int64, int64) {
		fStamp, tStamp := w.From.UTC().UnixNano(), w.To.UTC().UnixNano()
		diff := time.Since(w.To.UTC())
		if diff < 0 {
			diff = -diff
		}
		if diff < 2*time.Minute {
			fStamp = w.From.UTC().Truncate(30 * time.Second).UnixNano()
			tStamp = w.To.UTC().Truncate(30 * time.Second).UnixNano()
		}
		return fStamp, tStamp
	}
	chartsFrom, chartsTo := windowStamps(p.Charts)
	cardsFrom, cardsTo := windowStamps(p.Cards)
	accts := append([]string(nil), sc.AccountIDs...)
	sort.Strings(accts)
	regs := append([]string(nil), sc.Regions...)
	sort.Strings(regs)
	chTbl := ""
	if s.alertEvents != nil && s.alertEvents.Enabled() {
		chTbl = s.alertEvents.Table()
	}
	h := sha256.New()
	fmt.Fprintf(
		h,
		"dash_summary|%p|%s|%s|%s|%s|%d|%d|%d|%d|%s|%s|%s",
		s,
		sc.Schema,
		strings.Join(accts, ","),
		strings.Join(regs, ","),
		chTbl,
		chartsFrom,
		chartsTo,
		cardsFrom,
		cardsTo,
		strings.ToUpper(strings.TrimSpace(p.SourceType)),
		strings.TrimSpace(p.AccountID),
		strings.ToLower(strings.TrimSpace(p.Region)),
	)
	return hex.EncodeToString(h.Sum(nil))
}

func cloneDashboardSummaryResponse(in *DashboardSummaryResponse) *DashboardSummaryResponse {
	if in == nil {
		return nil
	}
	cp := *in
	if in.Cards.IdentitiesWatched != nil {
		v := *in.Cards.IdentitiesWatched
		cp.Cards.IdentitiesWatched = &v
	}
	if in.Cards.BaselinesEstablished != nil {
		v := *in.Cards.BaselinesEstablished
		cp.Cards.BaselinesEstablished = &v
	}
	if in.Cards.StillLearning != nil {
		v := *in.Cards.StillLearning
		cp.Cards.StillLearning = &v
	}
	if in.Cards.BaselineCoveragePercent != nil {
		v := *in.Cards.BaselineCoveragePercent
		cp.Cards.BaselineCoveragePercent = &v
	}
	if in.Cards.OpenAnomalies != nil {
		v := *in.Cards.OpenAnomalies
		cp.Cards.OpenAnomalies = &v
	}
	if in.Cards.CriticalAnomalies != nil {
		v := *in.Cards.CriticalAnomalies
		cp.Cards.CriticalAnomalies = &v
	}
	if in.DeparturesByDimension != nil {
		cp.DeparturesByDimension = append([]DashboardDimensionCount(nil), in.DeparturesByDimension...)
	}
	if in.AnomaliesByDay != nil {
		cp.AnomaliesByDay = append([]DashboardDayCount(nil), in.AnomaliesByDay...)
	}
	if in.MostAnomalousIdentities != nil {
		cp.MostAnomalousIdentities = append([]DashboardAnomalousIdentity(nil), in.MostAnomalousIdentities...)
	}
	if in.RecentlyBaselined != nil {
		cp.RecentlyBaselined = append([]DashboardRecentlyBaselined(nil), in.RecentlyBaselined...)
	}
	return &cp
}

func (s *DashboardSummaryService) computeSummary(
	ctx context.Context,
	sc *scope.DataScope,
	p DashboardSummaryParams,
) (*DashboardSummaryResponse, error) {

	out := &DashboardSummaryResponse{
		DeparturesByDimension:   []DashboardDimensionCount{},
		AnomaliesByDay:          []DashboardDayCount{},
		MostAnomalousIdentities: []DashboardAnomalousIdentity{},
		RecentlyBaselined:       []DashboardRecentlyBaselined{},
	}
	out.Cards.WindowHours = int(p.Cards.To.Sub(p.Cards.From).Hours())

	chEvents := s.alertEvents
	if chEvents == nil {
		chEvents = common.DefaultMonitoringEvents()
	}
	mappedAll, err := common.MappedBaselines(ctx, sc, chEvents)
	if summarycommon.IsMonitoringTableMissing(err) || common.IsMonitoringTableMissing(err) {
		return out, nil
	}
	if err != nil {
		return nil, &summarycommon.StoreUnavailableError{Op: "read baselines", Err: err}
	}

	ids := make([]summaryIdentity, 0, len(mappedAll))
	keys := make([]summarycommon.MonitoringKey, 0, len(mappedAll))
	owner := map[summarycommon.MonitoringKey]int{}
	byBaseline := map[string]int{}
	alertKeys := make([]summarycommon.MonitoringKey, 0, len(mappedAll))
	scopedKeys := make([]common.ScopedMonitoringKey, 0, len(mappedAll))

	srcFilter := strings.ToUpper(strings.TrimSpace(p.SourceType))
	accFilter := strings.TrimSpace(p.AccountID)
	regFilter := strings.TrimSpace(p.Region)

	for _, m := range mappedAll {
		if srcFilter != "" && m.Baseline.Key.SourceType != srcFilter {
			continue
		}
		if accFilter != "" && m.AccountID != accFilter {
			continue
		}
		if regFilter != "" && !strings.EqualFold(m.Region, regFilter) {
			continue
		}
		idx := len(ids)
		ids = append(ids, summaryIdentity{mapped: m})
		keys = append(keys, summarycommon.MonitoringKey{SourceType: m.Baseline.Key.SourceType, IdentityName: m.Baseline.Key.IdentityName})
		byBaseline[m.AccountID+"|"+m.Baseline.Key.SourceType+"|"+m.Baseline.Key.IdentityName] = idx

		for _, ak := range m.AlertKeys() {
			scopedKeys = append(scopedKeys, common.ScopedMonitoringKey{
				AccountID:    m.AccountID,
				SourceType:   ak.SourceType,
				IdentityName: ak.IdentityName,
			})
			sk := summarycommon.MonitoringKey{SourceType: ak.SourceType, IdentityName: ak.IdentityName}
			if _, claimed := owner[sk]; !claimed {
				owner[sk] = idx
				alertKeys = append(alertKeys, sk)
			}
		}
	}

	established := 0
	for _, id := range ids {
		if strings.EqualFold(strings.TrimSpace(id.mapped.Baseline.Status), "active") {
			established++
		}
	}
	out.Cards.IdentitiesWatched = summarycommon.IntPtr(len(ids))
	out.Cards.BaselinesEstablished = summarycommon.IntPtr(established)
	out.Cards.StillLearning = summarycommon.IntPtr(len(ids) - established)
	if len(ids) > 0 {
		out.Cards.BaselineCoveragePercent = summarycommon.FloatPtr(summarycommon.Round1(float64(established) / float64(len(ids)) * 100))
	}

	sameWindow := p.Charts.From.Equal(p.Cards.From) && p.Charts.To.Equal(p.Cards.To)
	useSummarizerOnly := sameWindow && s.anomalies != nil

	var (
		wg          sync.WaitGroup
		cardStats   []common.GroupedAnomalyStat
		cardErr     error
		chartStats  []common.GroupedAnomalyStat
		chartErr    error
		riskRows    map[summarycommon.MonitoringKey]summarycommon.IdentityRiskRow
		riskErr     error
		daysMap     map[string]int
		daysErr     error
		recentRows  []summarycommon.BaselineEventRow
		recentErr   error
		critCounts  anomalylist.GroupSummary
		critErr     error
		ranCritical bool
	)

	if !useSummarizerOnly {
		wg.Add(1)
		go func() {
			defer wg.Done()
			cardStats, cardErr = common.GroupedAnomalyStats(ctx, sc, scopedKeys, p.Cards.From, p.Cards.To)
			if !sameWindow {
				chartStats, chartErr = common.GroupedAnomalyStats(ctx, sc, scopedKeys, p.Charts.From, p.Charts.To)
			} else {
				chartStats, chartErr = cardStats, cardErr
			}
		}()
	}

	wg.Add(3)
	go func() {
		defer wg.Done()
		riskRows, riskErr = s.repo.LatestRiskScores(ctx, sc, sc.AccountIDs, alertKeys)
	}()
	go func() {
		defer wg.Done()
		daysMap, daysErr = common.DailyAnomalyGroups(ctx, sc, scopedKeys, p.Charts.From, p.Charts.To)
	}()
	go func() {
		defer wg.Done()
		recentRows, recentErr = s.repo.RecentlyBaselined(ctx, sc, sc.AccountIDs, keys, summaryRecentFeedRows)
	}()

	if len(scopedKeys) > 0 && s.anomalies != nil {
		ranCritical = true
		wg.Add(1)
		go func() {
			defer wg.Done()
			from, to := p.Cards.From, p.Cards.To
			critCounts, critErr = s.anomalies.SummarizeWithScope(ctx, sc, anomalylist.Params{
				From:       &from,
				To:         &to,
				State:      "open",
				SourceType: p.SourceType,
				AccountID:  p.AccountID,
				Region:     p.Region,
			})
		}()
	}
	wg.Wait()

	if useSummarizerOnly {
		if len(scopedKeys) == 0 {
			out.Cards.OpenAnomalies = summarycommon.IntPtr(0)
		} else if summarycommon.ReadOK(ctx, "dashboard grouped open anomalies", critErr) {
			out.Cards.OpenAnomalies = summarycommon.IntPtr(critCounts.Total)
		}
	} else if summarycommon.ReadOK(ctx, "dashboard grouped open anomalies", cardErr) {
		n := 0
		for _, g := range cardStats {
			if g.State == "open" {
				n += g.Count
			}
		}
		out.Cards.OpenAnomalies = summarycommon.IntPtr(n)
	}

	if !summarycommon.ReadOK(ctx, "dashboard summary risk scores", riskErr) {
		out.MostAnomalousIdentities = nil
	} else {
		best := map[int]summarycommon.IdentityRiskRow{}
		for key, row := range riskRows {
			i, ok := owner[key]
			if !ok || row.RiskScore == nil {
				continue
			}
			if current, seen := best[i]; !seen || betterRisk(row, current) {
				best[i] = row
			}
		}
		ranked := make([]int, 0, len(best))
		for i := range best {
			ranked = append(ranked, i)
		}
		sort.SliceStable(ranked, func(a, b int) bool {
			left, right := best[ranked[a]], best[ranked[b]]
			if *left.RiskScore != *right.RiskScore {
				return *left.RiskScore > *right.RiskScore
			}
			if left.AnomalousEventCount != right.AnomalousEventCount {
				return left.AnomalousEventCount > right.AnomalousEventCount
			}
			if ids[ranked[a]].mapped.DisplayName != ids[ranked[b]].mapped.DisplayName {
				return ids[ranked[a]].mapped.DisplayName < ids[ranked[b]].mapped.DisplayName
			}
			return ids[ranked[a]].mapped.Baseline.Key.IdentityName < ids[ranked[b]].mapped.Baseline.Key.IdentityName
		})
		for n, i := range ranked {
			if n >= summaryTopN {
				break
			}
			id, row := ids[i], best[i]
			out.MostAnomalousIdentities = append(out.MostAnomalousIdentities, DashboardAnomalousIdentity{
				DashboardIdentityRef: id.ref(),
				AccountID:            id.mapped.AccountID,
				Region:               id.mapped.Region,
				ServiceName:          id.mapped.ServiceName,
				WorkloadKey:          id.mapped.Baseline.Key.IdentityName,
				RiskScore:            row.RiskScore,
				Severity:             row.Severity,
				ScoreStatus:          row.ScoreStatus,
				EventCount:           row.EventCount,
				AnomalousEventCount:  row.AnomalousEventCount,
				WindowStart:          row.WindowStart.UTC(),
				WindowEnd:            row.WindowEnd.UTC(),
				ComputedAt:           row.ComputedAt.UTC(),
			})
		}
	}

	if useSummarizerOnly {
		if len(scopedKeys) > 0 && !summarycommon.ReadOK(ctx, "dashboard anomaly charts", critErr) {
			out.DeparturesByDimension = nil
		} else if len(scopedKeys) > 0 {
			for d, n := range critCounts.ByDimension {
				if n > 0 {
					out.DeparturesByDimension = append(out.DeparturesByDimension, DashboardDimensionCount{Dimension: d, Count: n})
				}
			}
			sort.Slice(out.DeparturesByDimension, func(i, j int) bool {
				a, b := out.DeparturesByDimension[i], out.DeparturesByDimension[j]
				if a.Count != b.Count {
					return a.Count > b.Count
				}
				return a.Dimension < b.Dimension
			})
		}
	} else if !summarycommon.ReadOK(ctx, "dashboard anomaly charts", chartErr) {
		out.DeparturesByDimension = nil
	} else {
		dimensions := map[string]int{}
		for _, g := range chartStats {
			if g.State == "open" {
				dimensions[g.Dimension] += g.Count
			}
		}
		for d, n := range dimensions {
			out.DeparturesByDimension = append(out.DeparturesByDimension, DashboardDimensionCount{Dimension: d, Count: n})
		}
		sort.Slice(out.DeparturesByDimension, func(i, j int) bool {
			a, b := out.DeparturesByDimension[i], out.DeparturesByDimension[j]
			if a.Count != b.Count {
				return a.Count > b.Count
			}
			return a.Dimension < b.Dimension
		})
	}

	if !summarycommon.ReadOK(ctx, "dashboard anomalies by day", daysErr) {
		out.AnomaliesByDay = nil
	} else {
		for d, n := range daysMap {
			out.AnomaliesByDay = append(out.AnomaliesByDay, DashboardDayCount{Day: d, Count: n})
		}
		sort.Slice(out.AnomaliesByDay, func(i, j int) bool { return out.AnomaliesByDay[i].Day < out.AnomaliesByDay[j].Day })
	}

	if !summarycommon.ReadOK(ctx, "dashboard summary recently baselined", recentErr) {
		out.RecentlyBaselined = nil
	} else {
		seen := map[int]struct{}{}
		for _, event := range recentRows {
			i, ok := byBaseline[event.AccountID+"|"+event.Key.SourceType+"|"+event.Key.IdentityName]
			if !ok {
				continue
			}
			if _, duplicate := seen[i]; duplicate {
				continue
			}
			seen[i] = struct{}{}
			id := ids[i]
			out.RecentlyBaselined = append(out.RecentlyBaselined, DashboardRecentlyBaselined{
				DashboardIdentityRef: id.ref(),
				AccountID:            id.mapped.AccountID,
				Region:               id.mapped.Region,
				Event:                event.Event,
				OccurredAt:           event.OccurredAt,
				Version:              event.Version,
			})
			if len(out.RecentlyBaselined) >= summaryTopN {
				break
			}
		}
	}

	if len(scopedKeys) == 0 && cardErr == nil {
		out.Cards.CriticalAnomalies = summarycommon.IntPtr(0)
	} else if ranCritical && summarycommon.ReadOK(ctx, "dashboard critical anomaly groups", critErr) && critCounts.SeverityComplete {
		out.Cards.CriticalAnomalies = summarycommon.IntPtr(critCounts.Critical)
	}

	return out, nil
}

func betterRisk(a, b summarycommon.IdentityRiskRow) bool {
	if *a.RiskScore != *b.RiskScore {
		return *a.RiskScore > *b.RiskScore
	}
	return a.WindowEnd.After(b.WindowEnd)
}
