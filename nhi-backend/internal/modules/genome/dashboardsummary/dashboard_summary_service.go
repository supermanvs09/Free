package dashboardsummary

import (
	"context"
	"fmt"
	"sort"
	"strings"

	"nhi-backend-api/internal/modules/genome/anomalylist"
	"nhi-backend-api/internal/modules/genome/common"
	"nhi-backend-api/internal/modules/genome/summarycommon"
	"nhi-backend-api/internal/modules/genome/workloadtypes"
	chclient "nhi-backend-api/internal/platform/clickhouse"
)

// DashboardSummaryService implements GET /api/v1/genome/dashboard/summary.
//
// The identities of the dashboard are the pipeline's baselines rows (the
// same identities the genome identity list shows), in the caller's accounts
// and regions, restricted to the enabled workload families:
//
//   - baselines / baseline_versions are read by the baseline key
//     (baselines.identity_name, which is log_events.workload_key);
//   - alerts and identity_risk_scores are stored under the event identity
//     name, so they are read by the identity names log_events recorded under
//     each baseline key (summarycommon.BaselineAlertKeys).
type DashboardSummaryService struct {
	repo      *summarycommon.DashboardSummaryRepository
	resolver  summarycommon.ScopeResolver
	events    *summarycommon.MonitoringEvents
	anomalies *anomalylist.Service
}

// NewDashboardSummaryService wires the service. events may be nil: alert
// keys are then derived from the baseline keys alone and display names from
// the keys.
func NewDashboardSummaryService(
	repo *summarycommon.DashboardSummaryRepository,
	resolver summarycommon.ScopeResolver,
	events *summarycommon.MonitoringEvents,
	alertEvents *common.MonitoringEvents,
) *DashboardSummaryService {
	return &DashboardSummaryService{
		anomalies: anomalylist.NewService(common.NewMonitoredIdentityLookup(resolver), anomalylist.NewRepository(), alertEvents),
		repo:      repo,
		resolver:  resolver,
		events:    events,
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

// summaryIdentity is one baselines row of the dashboard with its labels.
type summaryIdentity struct {
	baseline    summarycommon.BaselineIdentity
	eventKeys   []summarycommon.MonitoringKey // names its log_events rows carry, baseline key first
	region      string
	displayName string
	serviceName string
}

func (id summaryIdentity) ref() summarycommon.DashboardIdentityRef {
	key := id.baseline.Key
	return summarycommon.DashboardIdentityRef{
		ID:           key.SourceType + ":" + key.IdentityName,
		SourceType:   key.SourceType,
		IdentityName: key.IdentityName,
		DisplayName:  id.displayName,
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

	out := &DashboardSummaryResponse{
		DeparturesByDimension:   []DashboardDimensionCount{},
		AnomaliesByDay:          []DashboardDayCount{},
		MostAnomalousIdentities: []DashboardAnomalousIdentity{},
		RecentlyBaselined:       []DashboardRecentlyBaselined{},
	}
	out.Cards.WindowHours = int(p.Cards.To.Sub(p.Cards.From).Hours())

	var families []string
	if enabled, all := workloadtypes.Enabled(); !all {
		families = enabled
	}
	rows, err := s.repo.Baselines(ctx, sc, summarycommon.BaselineFilter{SourceType: p.SourceType, Families: families})
	if summarycommon.IsMonitoringTableMissing(err) {
		// The pipeline has not provisioned this tenant yet: nothing is watched.
		return out, nil
	}
	if err != nil {
		return nil, &summarycommon.StoreUnavailableError{Op: "read baselines", Err: err}
	}

	regions := make(map[string]bool, len(sc.Regions))
	for _, r := range sc.Regions {
		regions[strings.ToLower(r)] = true
	}
	ids := make([]summaryIdentity, 0, len(rows))
	keys := make([]summarycommon.MonitoringKey, 0, len(rows))
	var eventKeys []summarycommon.MonitoringKey
	for _, row := range rows {
		if workloadtypes.IsGhostECSBaseline(row.Key.SourceType, row.Key.IdentityName, row.BuiltDays) {
			continue
		}
		if p.AccountID != "" && row.AccountID != strings.TrimSpace(p.AccountID) {
			continue
		}
		region := workloadtypes.KeyRegion(row.Key.IdentityName)
		if region != "" && len(regions) > 0 && !regions[strings.ToLower(region)] {
			continue
		}
		if p.Region != "" && !strings.EqualFold(region, strings.TrimSpace(p.Region)) {
			continue
		}
		id := summaryIdentity{baseline: row, region: region, eventKeys: summarycommon.BaselineEventKeys(row.Key, "")}
		ids = append(ids, id)
		keys = append(keys, row.Key)
		eventKeys = append(eventKeys, id.eventKeys...)
	}

	facts, err := s.events.WorkloadFacts(
		ctx,
		sc.AccountIDs,
		eventKeys,
	)
	if !summarycommon.EventsReadOK(
		ctx,
		"dashboard summary workload facts",
		err,
	) {
		facts = map[summarycommon.MonitoringKey]chclient.WorkloadFacts{}
	}

	// owner maps every alert / risk key to the dashboard identity it belongs
	// to; the first baseline claiming a key keeps it.
	owner := map[summarycommon.MonitoringKey]int{}
	byBaseline := map[string]int{}
	alertKeys := make([]summarycommon.MonitoringKey, 0, len(ids))
	scopedKeys := make([]common.ScopedMonitoringKey, 0, len(ids))
	for i := range ids {
		id := &ids[i]
		f, _ := summarycommon.MergedFacts(id.eventKeys, facts)
		id.displayName = strings.TrimSpace(f.DisplayName)
		if id.displayName == "" {
			id.displayName = workloadtypes.KeyDisplayName(id.baseline.Key.IdentityName)
		}
		id.serviceName = strings.TrimSpace(f.ServiceName)
		if ecsKey, ok := workloadtypes.ParseECSKey(id.baseline.Key.IdentityName); ok && id.serviceName == "" {
			id.serviceName = strings.TrimPrefix(ecsKey.Service, "standalone:")
		}
		byBaseline[id.baseline.AccountID+"|"+id.baseline.Key.SourceType+"|"+id.baseline.Key.IdentityName] = i
		for _, k := range summarycommon.BaselineAlertKeys(id.eventKeys, facts) {
			scopedKeys = append(scopedKeys, common.ScopedMonitoringKey{AccountID: id.baseline.AccountID, SourceType: k.SourceType, IdentityName: k.IdentityName})
			if _, claimed := owner[k]; !claimed {
				owner[k] = i
				alertKeys = append(alertKeys, k)
			}
		}
	}

	// ---- cards ---------------------------------------------------------------
	established := 0
	for _, id := range ids {
		if strings.EqualFold(strings.TrimSpace(id.baseline.Status), "active") {
			established++
		}
	}
	out.Cards.IdentitiesWatched = summarycommon.IntPtr(len(ids))
	out.Cards.BaselinesEstablished = summarycommon.IntPtr(established)
	out.Cards.StillLearning = summarycommon.IntPtr(len(ids) - established)
	if len(ids) > 0 {
		out.Cards.BaselineCoveragePercent = summarycommon.FloatPtr(summarycommon.Round1(float64(established) / float64(len(ids)) * 100))
	}

	cardStats, cardErr := common.GroupedAnomalyStats(ctx, sc, scopedKeys, p.Cards.From, p.Cards.To)
	if summarycommon.ReadOK(ctx, "dashboard grouped open anomalies", cardErr) {
		n := 0
		for _, g := range cardStats {
			if g.State == "open" {
				n += g.Count
			}
		}
		out.Cards.OpenAnomalies = summarycommon.IntPtr(n)
	}

	// ---- most anomalous identities -----------------------------------------
	riskRows, err := s.repo.LatestRiskScores(ctx, sc, sc.AccountIDs, alertKeys)
	if !summarycommon.ReadOK(ctx, "dashboard summary risk scores", err) {
		out.MostAnomalousIdentities = nil // null: not measured, not "none"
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
			if ids[ranked[a]].displayName != ids[ranked[b]].displayName {
				return ids[ranked[a]].displayName < ids[ranked[b]].displayName
			}
			return ids[ranked[a]].baseline.Key.IdentityName < ids[ranked[b]].baseline.Key.IdentityName
		})
		for n, i := range ranked {
			if n >= summaryTopN {
				break
			}
			id, row := ids[i], best[i]
			out.MostAnomalousIdentities = append(out.MostAnomalousIdentities, DashboardAnomalousIdentity{
				DashboardIdentityRef: id.ref(),
				AccountID:            id.baseline.AccountID,
				Region:               id.region,
				ServiceName:          id.serviceName,
				WorkloadKey:          id.baseline.Key.IdentityName,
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

	// Cards and charts share one window (TestDashboardAnomalyWindows), so the
	// card read answers the charts too; a second scan of the same rows only
	// spent the request budget.
	chartStats, chartErr := cardStats, cardErr
	if !p.Charts.From.Equal(p.Cards.From) || !p.Charts.To.Equal(p.Cards.To) {
		chartStats, chartErr = common.GroupedAnomalyStats(ctx, sc, scopedKeys, p.Charts.From, p.Charts.To)
	}
	if !summarycommon.ReadOK(ctx, "dashboard anomaly charts", chartErr) {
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
	// Distinct anomalies seen on each UTC day.
	if days, err := common.DailyAnomalyGroups(ctx, sc, scopedKeys, p.Charts.From, p.Charts.To); !summarycommon.ReadOK(ctx, "dashboard anomalies by day", err) {
		out.AnomaliesByDay = nil
	} else {
		for d, n := range days {
			out.AnomaliesByDay = append(out.AnomaliesByDay, DashboardDayCount{Day: d, Count: n})
		}
		sort.Slice(out.AnomaliesByDay, func(i, j int) bool { return out.AnomaliesByDay[i].Day < out.AnomaliesByDay[j].Day })
	}

	// ---- recently baselined --------------------------------------------------
	if events, err := s.repo.RecentlyBaselined(ctx, sc, sc.AccountIDs, keys, summaryRecentFeedRows); !summarycommon.ReadOK(ctx, "dashboard summary recently baselined", err) {
		out.RecentlyBaselined = nil
	} else {
		seen := map[int]struct{}{}
		for _, event := range events {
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
				AccountID:            id.baseline.AccountID,
				Region:               id.region,
				Event:                event.Event,
				OccurredAt:           event.OccurredAt,
				Version:              event.Version,
			})
			if len(out.RecentlyBaselined) >= summaryTopN {
				break
			}
		}
	}

	// Last: grading every open group's severity is the costliest read (a
	// ClickHouse lookup per group), so when it overruns the budget only this
	// card goes blank instead of starving the reads after it.
	if len(scopedKeys) == 0 && cardErr == nil {
		out.Cards.CriticalAnomalies = summarycommon.IntPtr(0)
	} else if s.anomalies != nil {
		from, to := p.Cards.From, p.Cards.To
		counts, err := s.anomalies.Summarize(ctx, userID, tenantID, dbName, anomalylist.Params{From: &from, To: &to, State: "open", ScopedKeys: scopedKeys})
		if summarycommon.ReadOK(ctx, "dashboard critical anomaly groups", err) && counts.SeverityComplete {
			out.Cards.CriticalAnomalies = summarycommon.IntPtr(counts.Critical)
		}
	}

	return out, nil
}

func uniqueAlertEventIDs(
	alerts []common.AlertRow,
) []string {
	seen := make(map[string]struct{}, len(alerts))
	eventIDs := make([]string, 0, len(alerts))

	for _, alert := range alerts {
		eventID := strings.TrimSpace(alert.EventID)
		if eventID == "" {
			continue
		}
		if _, exists := seen[eventID]; exists {
			continue
		}
		seen[eventID] = struct{}{}
		eventIDs = append(eventIDs, eventID)
	}

	return eventIDs
}

func (
	s *DashboardSummaryService,
) alertRiskEvents(
	ctx context.Context,
	alerts []common.AlertRow,
) (
	map[string]summarycommon.AlertRiskEvent,
	error,
) {
	result := make(
		map[string]summarycommon.AlertRiskEvent,
	)

	if len(alerts) == 0 {
		return result, nil
	}

	if s.events == nil ||
		!s.events.Enabled() {
		return nil,
			fmt.Errorf(
				"ClickHouse monitoring events are unavailable",
			)
	}

	// Deduplicate only the ClickHouse lookup. The final Critical count still
	// counts every PostgreSQL alert row, including multiple dimensions that
	// share the same event_id.
	eventIDs := uniqueAlertEventIDs(
		alerts,
	)

	for start := 0; start < len(eventIDs); start += dashboardEventBatchSize {
		end := start +
			dashboardEventBatchSize

		if end > len(eventIDs) {
			end = len(eventIDs)
		}

		batch, err :=
			s.events.AlertRiskEvents(
				ctx,
				eventIDs[start:end],
			)
		if err != nil {
			return nil, err
		}

		for eventID, event := range batch {
			eventID =
				strings.TrimSpace(
					eventID,
				)

			if eventID == "" {
				continue
			}

			result[eventID] =
				event
		}
	}

	return result, nil
}

const dashboardEventBatchSize = 1000

func (
	s *DashboardSummaryService,
) criticalAnomalyCount(
	ctx context.Context,
	alerts []common.AlertRow,
) (
	int,
	bool,
) {
	if len(alerts) == 0 {
		return 0, true
	}

	events, err :=
		s.alertRiskEvents(
			ctx,
			alerts,
		)
	if err != nil {
		return 0, false
	}

	critical := 0

	for _, alert := range alerts {
		eventID := strings.TrimSpace(
			alert.EventID,
		)

		event, found :=
			events[eventID]
		if !found {
			continue
		}

		if !strings.EqualFold(
			strings.TrimSpace(
				event.RiskStatus,
			),
			"scored",
		) {
			continue
		}

		if !strings.EqualFold(
			strings.TrimSpace(
				event.EventRiskSeverity,
			),
			"Critical",
		) {
			continue
		}

		// Count the PostgreSQL alert row. One ClickHouse event can produce
		// several alerts for different baseline dimensions.
		critical++
	}

	return critical, true
}

// betterRisk orders two snapshots of one identity: a higher score wins,
// then the later window.
func betterRisk(a, b summarycommon.IdentityRiskRow) bool {
	if *a.RiskScore != *b.RiskScore {
		return *a.RiskScore > *b.RiskScore
	}
	return a.WindowEnd.After(b.WindowEnd)
}
