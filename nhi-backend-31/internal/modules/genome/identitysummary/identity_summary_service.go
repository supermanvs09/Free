package identitysummary

import (
	"context"
	"net/url"
	"sync"
	"time"

	"nhi-backend-api/internal/modules/genome/common"
	"nhi-backend-api/internal/modules/genome/summarycommon"
)

type IdentitySummaryService struct {
	lookup *summarycommon.MonitoredIdentityLookup
	repo   *IdentitySummaryRepository
	events *summarycommon.MonitoringEvents
}

func NewIdentitySummaryService(lookup *summarycommon.MonitoredIdentityLookup, repo *IdentitySummaryRepository, events *summarycommon.MonitoringEvents) *IdentitySummaryService {
	return &IdentitySummaryService{lookup: lookup, repo: repo, events: events}
}

type IdentitySummaryParams struct {
	Window                 summarycommon.TimeWindow
	AnomalyFrom, AnomalyTo time.Time
}

func buildSummaryLinks(sourceType, identityName string) IdentitySummaryLinks {
	base := "/api/v1/genome/identities/" + url.PathEscape(sourceType) + "/" + url.PathEscape(identityName)
	return IdentitySummaryLinks{
		Summary:  base,
		Baseline: base + "/baseline",
		Activity: base + "/activity",
		Genome:   base + "/genome",
		Timeline: base + "/timeline",
	}
}

func (s *IdentitySummaryService) GetIdentity(ctx context.Context, userID, tenantID, dbName, sourceType, identityName string, p IdentitySummaryParams) (*IdentitySummaryResponse, error) {
	res, err := s.lookup.Resolve(ctx, userID, tenantID, dbName, sourceType, identityName)
	if err != nil {
		return nil, err
	}
	id, sc, accounts := res.Identity, res.Scope, res.Accounts()
	eventName := res.EventName(ctx, s.events)

	recordID := id.AccountID + ":" + id.Key.SourceType + ":" + id.Key.IdentityName
	eventIdentityName := eventName
	var mappedLastSeen *time.Time
	hasMappedFacts := false

	var baselineSummary *IdentityBaselineSummary
	if res.Mapped != nil {
		recordID = res.Mapped.ID
		eventIdentityName = res.Mapped.EventIdentityName
		mappedLastSeen = res.Mapped.LastSeen
		hasMappedFacts = res.Mapped.HasFacts
		baselineSummary = &IdentityBaselineSummary{
			Status:       res.Mapped.Baseline.Status,
			BuiltDays:    res.Mapped.Baseline.BuiltDays,
			RequiredDays: res.Mapped.Baseline.RequiredDays,
		}
	}

	out := &IdentitySummaryResponse{
		Identity: IdentityRecord{
			ID:                recordID,
			SourceType:        id.Key.SourceType,
			NHIIdentityType:   id.Subtype,
			IdentityName:      id.Key.IdentityName,
			EventIdentityName: eventIdentityName,
			DisplayName:       id.DisplayName,
			ServiceName:       id.ServiceName,
			Status:            id.Status,
			AccountID:         id.AccountID,
			Region:            id.Region,
			RoleKind:          id.RoleKind,
			RoleType:          id.RoleType,
			InventoryID:       id.DiscoveryIdentityID,
			ResourceARN:       id.ResourceARN,
			Links:             buildSummaryLinks(id.Key.SourceType, id.Key.IdentityName),
		},
		BaselineSummary: baselineSummary,
	}

	if out.BaselineSummary == nil {
		if b, bErr := s.repo.BaselineSummary(ctx, sc, accounts, res.BaselineKeys()); summarycommon.ReadOK(ctx, "identity baseline summary", bErr) && b != nil {
			out.BaselineSummary = &IdentityBaselineSummary{Status: b.Status, BuiltDays: b.BuiltDays, RequiredDays: b.RequiredDays}
		}
	}

	hasExplicitAnomalyWindow := !p.AnomalyFrom.IsZero() && !p.AnomalyTo.IsZero()
	alertKeys := res.AlertKeys(ctx, s.events)
	scopedKeys := make([]common.ScopedMonitoringKey, 0, len(accounts)*len(alertKeys))
	for _, account := range accounts {
		for _, key := range alertKeys {
			scopedKeys = append(scopedKeys, common.ScopedMonitoringKey{
				AccountID:    account,
				SourceType:   key.SourceType,
				IdentityName: key.IdentityName,
			})
		}
	}

	var (
		wg            sync.WaitGroup
		openAnomalies *int
		callsInWin    *uint64
		lastSeen      *time.Time
	)

	wg.Add(1)
	go func() {
		defer wg.Done()
		if hasExplicitAnomalyWindow {
			if stats, aErr := common.GroupedAnomalyStats(ctx, sc, scopedKeys, p.AnomalyFrom, p.AnomalyTo); summarycommon.ReadOK(ctx, "identity open anomaly groups", aErr) {
				n := 0
				for _, v := range stats {
					if v.State == "open" {
						n += v.Count
					}
				}
				openAnomalies = summarycommon.IntPtr(n)
			}
			return
		}
		// Default contract: total all-time open anomalies (not 24h), matching /genome/identities.
		if totals, aErr := common.TotalOpenAnomalyGroupCounts(ctx, sc, scopedKeys); summarycommon.ReadOK(ctx, "identity total open anomaly groups", aErr) {
			n := 0
			for _, v := range totals {
				n += v
			}
			openAnomalies = summarycommon.IntPtr(n)
		}
	}()

	if s.events != nil {
		wg.Add(1)
		go func() {
			defer wg.Done()
			if calls, cErr := s.events.TotalCalls(ctx, accounts, id.Key.SourceType, eventName, p.Window.From, p.Window.To); summarycommon.EventsReadOK(ctx, "identity calls in window", cErr) {
				callsInWin = &calls
			}
		}()

		if hasMappedFacts && mappedLastSeen != nil {
			lastSeen = mappedLastSeen
		} else {
			wg.Add(1)
			go func() {
				defer wg.Done()
				if ls, lsErr := s.events.LastSeen(ctx, accounts, id.Key.SourceType, eventName); summarycommon.EventsReadOK(ctx, "identity last seen", lsErr) {
					lastSeen = ls
				}
			}()
		}
	}

	wg.Wait()
	out.HeadlineMetrics.OpenAnomalies = openAnomalies
	out.HeadlineMetrics.CallsInWindow = callsInWin
	out.HeadlineMetrics.LastSeen = lastSeen
	return out, nil
}
