package dashboardactivity

import (
	"context"
	"sort"
	"strings"
	"sync"
	"time"

	"nhi-backend-api/internal/modules/genome/common"
	"nhi-backend-api/internal/platform/scope"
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
	AnomalyFrom, AnomalyTo time.Time
	Window                 common.TimeWindow
	SourceType             string
	AccountID              string
	Region                 string
}

func (s *Service) GetActivity(ctx context.Context, userID, tenantID, dbName string, p Params) (*Response, error) {
	sc, err := s.lookup.Scope(ctx, userID, tenantID, dbName)
	if err != nil {
		return nil, err
	}

	out := &Response{
		CallVolume: []CallVolumePoint{},
		Anomalies:  []AnomalyPoint{},
	}

	// Option A strict gate: both anomalies and call_volume reflect only
	// baselines mapped via common.MappedBaselines.
	scopedAlertKeys, volumeKeys := s.mappedKeys(ctx, sc, p)
	if len(scopedAlertKeys) == 0 && len(volumeKeys) == 0 {
		if err := common.BudgetExceeded(ctx, "dashboard activity"); err != nil {
			return nil, err
		}
		return out, nil
	}

	var (
		wg        sync.WaitGroup
		stats     []common.GroupedAnomalyStat
		statsOK   bool
		volPoints []common.IdentityVolumePoint
		volOK     bool
	)

	if len(scopedAlertKeys) > 0 {
		wg.Add(1)
		go func() {
			defer wg.Done()
			from, to := p.AnomalyFrom, p.AnomalyTo
			if from.IsZero() || to.IsZero() {
				from, to, _ = common.NormalizeAnomalyWindow(nil, nil, time.Now())
			}
			if st, sErr := common.GroupedAnomalyStats(ctx, sc, scopedAlertKeys, from, to); common.ReadOK("dashboard activity anomaly groups", sErr) {
				stats = st
				statsOK = true
			}
		}()
	}

	if len(volumeKeys) > 0 {
		wg.Add(1)
		go func() {
			defer wg.Done()
			filter := common.FleetVolumeFilter{
				Accounts:   sc.AccountIDs,
				Regions:    sc.Regions,
				Keys:       volumeKeys,
				SourceType: p.SourceType,
				AccountID:  p.AccountID,
				Region:     p.Region,
			}
			if pts, vErr := s.events.FleetVolume(ctx, filter, p.Window.From, p.Window.To); common.EventsReadOK("dashboard activity call volume", vErr) {
				volPoints = pts
				volOK = true
			}
		}()
	}

	wg.Wait()

	if statsOK {
		days := map[string]int{}
		for _, g := range stats {
			days[g.LatestDay.Format("2006-01-02")] += g.Count
		}
		for d, n := range days {
			out.Anomalies = append(out.Anomalies, AnomalyPoint{Bucket: d, Count: n})
		}
		sort.Slice(out.Anomalies, func(i, j int) bool { return out.Anomalies[i].Bucket < out.Anomalies[j].Bucket })
	}

	if volOK {
		for _, pt := range volPoints {
			out.CallVolume = append(out.CallVolume, CallVolumePoint{Bucket: pt.Bucket, Calls: pt.Calls})
		}
	}

	if err := common.BudgetExceeded(ctx, "dashboard activity"); err != nil {
		return nil, err
	}
	return out, nil
}

func (s *Service) mappedKeys(ctx context.Context, sc *scope.DataScope, p Params) ([]common.ScopedMonitoringKey, []common.MonitoringKey) {
	mappedAll, err := common.MappedBaselines(ctx, sc, s.events)
	if !common.ReadOK("dashboard activity baselines", err) {
		return nil, nil
	}
	srcFilter := strings.ToUpper(strings.TrimSpace(p.SourceType))
	accFilter := strings.TrimSpace(p.AccountID)
	regFilter := strings.TrimSpace(p.Region)

	seenAlert := map[common.ScopedMonitoringKey]struct{}{}
	seenVol := map[common.MonitoringKey]struct{}{}
	alertOut := make([]common.ScopedMonitoringKey, 0, len(mappedAll)*2)
	volOut := make([]common.MonitoringKey, 0, len(mappedAll)*2)

	addVol := func(src, name string) {
		src = strings.TrimSpace(src)
		name = strings.TrimSpace(name)
		if src == "" || name == "" {
			return
		}
		k := common.MonitoringKey{SourceType: src, IdentityName: name}
		if _, dup := seenVol[k]; !dup {
			seenVol[k] = struct{}{}
			volOut = append(volOut, k)
		}
	}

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
		src := m.Baseline.Key.SourceType
		addVol(src, m.Baseline.Key.IdentityName)
		addVol(src, m.ClickHouseName)
		addVol(src, m.EventIdentityName)
		addVol(src, m.Inventory.ARN)
		for _, ak := range m.AlertKeys() {
			addVol(ak.SourceType, ak.IdentityName)
			scoped := common.ScopedMonitoringKey{
				AccountID:    m.AccountID,
				SourceType:   ak.SourceType,
				IdentityName: ak.IdentityName,
			}
			if _, ok := seenAlert[scoped]; !ok {
				seenAlert[scoped] = struct{}{}
				alertOut = append(alertOut, scoped)
			}
		}
	}
	return alertOut, volOut
}
