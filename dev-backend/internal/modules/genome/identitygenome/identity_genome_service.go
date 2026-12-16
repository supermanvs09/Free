package identitygenome

import (
	"context"
	"sync"

	"nhi-backend-api/internal/modules/genome/summarycommon"
)

type IdentityGenomeService struct {
	lookup *summarycommon.MonitoredIdentityLookup
	events *summarycommon.MonitoringEvents
}

func NewIdentityGenomeService(lookup *summarycommon.MonitoredIdentityLookup, events *summarycommon.MonitoringEvents) *IdentityGenomeService {
	return &IdentityGenomeService{lookup: lookup, events: events}
}

type IdentityGenomeParams struct {
	Window summarycommon.TimeWindow
	Limit  int
}

var genomeFingerprintDimensions = []string{
	"api_operation", "api_service", "region", "read_write", "result", "resource_type", "resource_pattern",
	"source_network_class", "user_agent_family", "hour_of_week_utc", "timing",
	"cluster_name", "launch_type", "task_definition_family",
	"state_machine_name", "execution_status",
}

func (s *IdentityGenomeService) GetGenome(ctx context.Context, userID, tenantID, dbName, sourceType, identityName string, p IdentityGenomeParams) (*IdentityGenomeResponse, error) {
	res, err := s.lookup.Resolve(ctx, userID, tenantID, dbName, sourceType, identityName)
	if err != nil {
		return nil, err
	}
	key := res.Identity.Key
	eventName := res.EventName(ctx, s.events)
	accounts := res.Accounts()
	from, to := p.Window.From, p.Window.To

	out := &IdentityGenomeResponse{
		Fingerprint:      []IdentityFingerprintPoint{},
		TypicalActions:   []IdentityTypicalAction{},
		TypicalResources: []IdentityTypicalResource{},
		ActivitySchedule: []IdentityScheduleCell{},
	}

	if s.events == nil || !s.events.Enabled() {
		return out, nil
	}

	var (
		wg        sync.WaitGroup
		total     uint64
		totalOK   bool
		fpPoints  []summarycommon.IdentityDimensionValueCount
		fpOK      bool
		actions   []summarycommon.IdentityActionCount
		actionsOK bool
		resources []summarycommon.IdentityResourceCount
		resOK     bool
		cells     []summarycommon.IdentityScheduleCell
		cellsOK   bool
	)

	wg.Add(5)
	go func() {
		defer wg.Done()
		t, tErr := s.events.TotalCalls(ctx, accounts, key.SourceType, eventName, from, to)
		if summarycommon.EventsReadOK(ctx, "identity genome total calls", tErr) {
			total = t
			totalOK = true
		}
	}()
	go func() {
		defer wg.Done()
		pts, fpErr := s.events.Fingerprint(ctx, accounts, key.SourceType, eventName, from, to, genomeFingerprintDimensions, p.Limit)
		if summarycommon.EventsReadOK(ctx, "identity fingerprint", fpErr) {
			fpPoints = pts
			fpOK = true
		}
	}()
	go func() {
		defer wg.Done()
		act, aErr := s.events.TypicalActions(ctx, accounts, key.SourceType, eventName, from, to, p.Limit)
		if summarycommon.EventsReadOK(ctx, "identity typical actions", aErr) {
			actions = act
			actionsOK = true
		}
	}()
	go func() {
		defer wg.Done()
		rc, rErr := s.events.TypicalResources(ctx, accounts, key.SourceType, eventName, from, to, p.Limit)
		if summarycommon.EventsReadOK(ctx, "identity typical resources", rErr) {
			resources = rc
			resOK = true
		}
	}()
	go func() {
		defer wg.Done()
		sc, sErr := s.events.ActivitySchedule(ctx, accounts, key.SourceType, eventName, from, to)
		if summarycommon.EventsReadOK(ctx, "identity activity schedule", sErr) {
			cells = sc
			cellsOK = true
		}
	}()
	wg.Wait()

	if !totalOK {
		return out, nil
	}
	if fpOK && total > 0 {
		for _, pt := range fpPoints {
			out.Fingerprint = append(out.Fingerprint, IdentityFingerprintPoint{
				Dimension:    pt.Dimension,
				Value:        pt.Value,
				SharePercent: sharePercent(pt.Calls, total),
			})
		}
	}
	if actionsOK {
		for _, a := range actions {
			out.TypicalActions = append(out.TypicalActions, IdentityTypicalAction{
				APIOperation: summarycommon.ApiOperation(a.EventSource, a.EventName),
				Calls:        a.Calls,
				SharePercent: sharePercent(a.Calls, total),
			})
		}
	}
	if resOK {
		for _, r := range resources {
			out.TypicalResources = append(out.TypicalResources, IdentityTypicalResource{
				Resource:     r.ResourceARN,
				ResourceType: summarycommon.OptionalString(r.ResourceType),
				Calls:        r.Calls,
			})
		}
	}
	if cellsOK {
		for _, c := range cells {
			out.ActivitySchedule = append(out.ActivitySchedule, IdentityScheduleCell{
				DayOfWeek: int(c.DayOfWeek),
				Hour:      int(c.Hour),
				Calls:     c.Calls,
			})
		}
	}
	return out, nil
}

func sharePercent(part, total uint64) float64 {
	if total == 0 {
		return 0
	}
	return summarycommon.Round1(float64(part) / float64(total) * 100)
}
