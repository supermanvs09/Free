package anomalydetail

import (
	"context"
	"strings"
	"sync"

	"nhi-backend-api/internal/modules/genome/common"
)

type Service struct {
	lookup *common.MonitoredIdentityLookup
	repo   *Repository
	events *common.MonitoringEvents
}

func NewService(lookup *common.MonitoredIdentityLookup, repo *Repository, events *common.MonitoringEvents) *Service {
	return &Service{lookup: lookup, repo: repo, events: events}
}

func (s *Service) GetDetail(ctx context.Context, userID, tenantID, dbName string, alertID int64) (*Response, error) {
	sc, err := s.lookup.Scope(ctx, userID, tenantID, dbName)
	if err != nil {
		return nil, err
	}
	a, err := s.repo.ByID(ctx, sc, alertID)
	if err != nil {
		return nil, &common.StoreUnavailableError{Op: "read alert", Err: err}
	}
	if a == nil {
		return nil, common.ErrAnomalyNotFound
	}

	accounts := sc.AccountIDs
	if strings.TrimSpace(a.AccountID) != "" {
		accounts = []string{strings.TrimSpace(a.AccountID)}
	}

	var (
		wg      sync.WaitGroup
		fleet   []common.MonitoredIdentity
		mapErr  error
		evMap   map[string]common.AlertEventRow
	)

	wg.Add(2)
	go func() {
		defer wg.Done()
		mapped, mErr := common.MappedBaselines(ctx, sc, s.events)
		if mErr != nil {
			mapErr = mErr
			return
		}
		fleet = make([]common.MonitoredIdentity, 0, len(mapped))
		for _, m := range mapped {
			fleet = append(fleet, m.ToMonitoredIdentity())
		}
	}()
	go func() {
		defer wg.Done()
		evMap = common.AlertEventsForAccounts(ctx, s.events, "anomaly detail event", accounts, []common.AlertRow{*a})
	}()
	wg.Wait()

	if mapErr != nil {
		return nil, &common.StoreUnavailableError{Op: "read mapped baselines", Err: mapErr}
	}
	set := common.NewIdentityIndex(fleet)
	if _, ok := set.IndexOfAccount(a.AccountID, a.Key); !ok {
		return nil, common.ErrAnomalyNotFound
	}

	ev := common.EventOf(evMap, *a)

	out := &Response{
		ID:       a.ID,
		Identity: common.AnomalyIdentityRefFor(*a, set),
		WhatChanged: WhatChanged{
			Dimension: a.Dimension,
			Baseline:  common.RawJSON(a.BaselineValue),
			Observed:  common.RawJSON(a.ObservedValue),
		},
		ProvenanceConfidence: common.AnomalyProvenance(ev),
		Severity:             common.AnomalySeverity(ev),
		State:                a.Status,
		Detail: Context{
			AccountID:  common.AnomalyAccountID(*a, ev),
			Region:     common.AnomalyRegion(*a, ev),
			DetectedAt: a.CreatedAt,
		},
		Evidence: Evidence{
			EventID:        a.EventID,
			RequestID:      a.RequestID,
			BaselineValue:  common.RawJSON(a.BaselineValue),
			ObservedValue:  common.RawJSON(a.ObservedValue),
			RiskComponents: common.RiskComponents(ev),
		},
	}
	if ev != nil {
		if strings.TrimSpace(ev.AccountID) != "" {
			out.Detail.AccountID = common.OptionalString(ev.AccountID)
		}
		out.Detail.API = common.OptionalString(common.APIOperation(ev.EventSource, ev.EventName))
		out.Detail.Resource = common.OptionalString(common.FirstResourceARN(ev.ResourceARNs))
		out.Detail.SourceIP = common.OptionalString(ev.SourceIP)
		if out.Evidence.RequestID == nil {
			out.Evidence.RequestID = common.OptionalString(ev.RequestID)
		}
	}
	if err := common.BudgetExceeded(ctx, "anomaly detail"); err != nil {
		return nil, err
	}
	return out, nil
}
