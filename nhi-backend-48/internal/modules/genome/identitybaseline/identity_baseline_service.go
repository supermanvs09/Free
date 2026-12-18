package identitybaseline

import (
	"context"
	"sync"

	"nhi-backend-api/internal/modules/genome/common"
)

type Service struct {
	lookup *common.MonitoredIdentityLookup
	repo   *Repository
}

func NewService(
	lookup *common.MonitoredIdentityLookup,
	repo *Repository,
) *Service {
	return &Service{
		lookup: lookup,
		repo:   repo,
	}
}

type Params struct {
	VersionsLimit int
}

func (s *Service) GetBaseline(
	ctx context.Context,
	userID string,
	tenantID string,
	dbName string,
	sourceType string,
	identityName string,
	params Params,
) (*Response, error) {
	resolvedScope, mapped, err := s.lookup.ResolveMapped(ctx, userID, tenantID, dbName, sourceType, identityName)
	if err != nil {
		return nil, err
	}

	b := mapped.Baseline
	updatedAt := b.UpdatedAt
	var firstSeenStr *string
	if b.FirstSeenDate != nil {
		fs := b.FirstSeenDate.Format("2006-01-02")
		firstSeenStr = &fs
	}

	response := &Response{
		Status:                   common.OptionalString(b.Status),
		RequiredDays:             common.IntPtr(b.RequiredDays),
		BuiltDays:                common.IntPtr(b.BuiltDays),
		DaysRemaining:            common.IntPtr(b.DaysRemaining),
		FirstSeenDate:            firstSeenStr,
		ActiveSince:              b.ActiveSince,
		UpdatedAt:                &updatedAt,
		ModelConfidencePercent:   nil,
		ModelConfidenceAvailable: false,
		Versions:                 []Version{},
	}

	baselineKeys := []common.MonitoringKey{b.Key}
	statsKeys := mapped.AlertKeys()
	periods := b.RequiredDays
	if periods < 1 {
		periods = 14
	}
	vLimit := params.VersionsLimit
	if vLimit < 1 {
		vLimit = 25
	}

	var (
		wg          sync.WaitGroup
		versionRows []BaselineVersionRow
		versionsOK  bool
		dataPoints  int64
		dpOK        bool
		modelConf   *float64
		mcOK        bool
	)

	wg.Add(3)
	go func() {
		defer wg.Done()
		vr, vErr := s.repo.Versions(ctx, resolvedScope, mapped.AccountID, baselineKeys, vLimit)
		if common.ReadOK("identity baseline versions", vErr) {
			versionRows = vr
			versionsOK = true
		}
	}()
	go func() {
		defer wg.Done()
		dp, dpErr := s.repo.DataPoints(ctx, resolvedScope, mapped.AccountID, statsKeys, periods)
		if common.ReadOK("identity baseline daily stats", dpErr) {
			dataPoints = dp
			dpOK = true
		}
	}()
	go func() {
		defer wg.Done()
		mc, mcErr := s.repo.ModelConfidence(ctx, resolvedScope, statsKeys)
		if common.ReadOK("identity baseline model confidence", mcErr) {
			modelConf = mc
			mcOK = true
		}
	}()
	wg.Wait()

	if versionsOK {
		for _, v := range versionRows {
			response.Versions = append(response.Versions, Version{
				Version:     v.Version,
				PublishedAt: v.PublishedAt,
			})
		}
	}
	if dpOK {
		response.DataPoints = &dataPoints
	}
	if mcOK && modelConf != nil {
		response.ModelConfidencePercent = modelConf
		response.ModelConfidenceAvailable = true
	}

	if err := common.BudgetExceeded(ctx, "identity baseline"); err != nil {
		return nil, err
	}
	return response, nil
}
