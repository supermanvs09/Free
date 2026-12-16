package anomalyevidence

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

type Params struct {
	IncludeRequestParameters bool
	IncludeRawRisk           bool
}

func (s *Service) GetEvidence(ctx context.Context, userID, tenantID, dbName string, alertID int64, p Params) (*Response, error) {
	sc, err := s.lookup.Scope(ctx, userID, tenantID, dbName)
	if err != nil {
		return nil, err
	}
	a, err := s.repo.Alert(ctx, sc, alertID)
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
	accountID := common.AnomalyAccountID(*a, nil)

	var (
		wg     sync.WaitGroup
		fleet  []common.MonitoredIdentity
		mapErr error
		evMap  map[string]common.AlertEventRow
		fbRow  *common.FeedbackRow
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
		evMap = common.AlertEventsForAccounts(ctx, s.events, "anomaly evidence event", accounts, []common.AlertRow{*a})
	}()
	if accountID != nil {
		wg.Add(1)
		go func() {
			defer wg.Done()
			if fb, fbErr := s.repo.Feedback(ctx, sc, *accountID, a.Key.SourceType, a.EventID); common.ReadOK("anomaly evidence feedback", fbErr) && fb != nil {
				fbRow = fb
			}
		}()
	}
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
		AlertID: a.ID,
		Comparison: Comparison{
			Dimension:     a.Dimension,
			Reason:        a.Reason,
			BaselineValue: common.RawJSON(a.BaselineValue),
			ObservedValue: common.RawJSON(a.ObservedValue),
			Score01:       a.Score,
		},
	}
	if ev != nil {
		out.Event = &Event{
			EventID:      ev.EventID,
			EventTime:    ev.EventTime,
			EventSource:  ev.EventSource,
			EventName:    ev.EventName,
			RequestID:    ev.RequestID,
			AccountID:    ev.AccountID,
			Region:       ev.Region,
			SourceIP:     ev.SourceIP,
			UserAgent:    ev.UserAgent,
			ResourceARNs: common.SplitResourceARNs(ev.ResourceARNs),
		}
		if out.Event.ResourceARNs == nil {
			out.Event.ResourceARNs = []string{}
		}
		out.Risk = &Risk{
			Status:     ev.RiskStatus,
			Score:      common.EventRiskScoreOf(ev),
			Severity:   ev.EventRiskSeverity,
			Reasons:    common.RiskReasons(ev, a.Reason),
			Components: common.RiskComponents(ev),
		}
		if p.IncludeRawRisk {
			reasons, components := ev.RiskReasonsJSON, ev.RiskComponentsJSON
			out.Risk.RawReasonsJSON, out.Risk.RawComponentsJSON = &reasons, &components
		}
	}
	if fbRow != nil {
		out.Feedback = &common.Feedback{
			Decision:            fbRow.Decision,
			Reviewer:            fbRow.Reviewer,
			Reason:              fbRow.Reason,
			ApprovedForBaseline: fbRow.ApprovedForBaseline,
		}
	}
	if p.IncludeRequestParameters {
		out.RequestParameters = &Unavailable{
			Available: false,
			Reason:    "NEEDS CONFIRMATION: request_parameters is not returned until its redaction policy is confirmed",
		}
	}
	if err := common.BudgetExceeded(ctx, "anomaly evidence"); err != nil {
		return nil, err
	}
	return out, nil
}
