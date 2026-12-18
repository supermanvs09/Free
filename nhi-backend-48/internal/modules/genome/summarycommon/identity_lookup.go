package summarycommon

import (
	"context"
	"errors"
	"strings"

	"nhi-backend-api/internal/modules/genome/common"
	"nhi-backend-api/internal/modules/genome/workloadtypes"
	"nhi-backend-api/internal/platform/logging"
	"nhi-backend-api/internal/platform/scope"
)

// MonitoredIdentityLookup resolves the {source_type}/{identity_name} path used
// by the Genome identity endpoints via the shared 3-step pipeline:
// PostgreSQL baselines -> ClickHouse GenomeWorkloadFacts -> PostgreSQL
// ecs_task_registry / identities.
type MonitoredIdentityLookup struct {
	discovery discoveryReader
	resolver  ScopeResolver
}

type discoveryReader interface {
	LatestIdentities(
		ctx context.Context,
		resolved *scope.DataScope,
	) ([]DiscoveryIdentityRow, error)

	IdentityCredentials(
		ctx context.Context,
		resolved *scope.DataScope,
		identityIDs []string,
	) (
		map[string][]IdentityCredentialRow,
		error,
	)

	Baselines(
		ctx context.Context,
		resolved *scope.DataScope,
		f BaselineFilter,
	) ([]BaselineIdentity, error)
}

// NewMonitoredIdentityLookup creates a monitored identity lookup.
func NewMonitoredIdentityLookup(
	discovery *DashboardSummaryRepository,
	resolver ScopeResolver,
) *MonitoredIdentityLookup {
	return &MonitoredIdentityLookup{
		discovery: discovery,
		resolver:  resolver,
	}
}

// ErrIdentityNotFound reports an unknown monitoring identity inside the
// caller's tenant scope.
var ErrIdentityNotFound = errors.New("identity not found")

type resolvedIdentity struct {
	Scope    *scope.DataScope
	Identity MonitoredIdentity
	Baseline *BaselineIdentity
	Mapped   *common.MappedBaselineIdentity
}

func (r resolvedIdentity) eventKeys() []MonitoringKey {
	if r.Baseline == nil {
		return nil
	}
	var extra []string
	if r.Baseline.Key.SourceType != "ECS" && strings.HasPrefix(r.Identity.ResourceARN, "arn:") {
		extra = append(extra, r.Identity.ResourceARN)
	}
	return BaselineEventKeys(r.Baseline.Key, workloadtypes.ARNPartition(r.Identity.ResourceARN), extra...)
}

// EventName returns the ClickHouse lookup key for log_events queries.
func (r resolvedIdentity) EventName(ctx context.Context, events *MonitoringEvents) string {
	if r.Mapped != nil && r.Mapped.ClickHouseName != "" {
		return r.Mapped.ClickHouseName
	}
	if r.Baseline == nil {
		return r.Identity.EventName()
	}
	keys := r.eventKeys()
	if len(keys) > 1 && events != nil {
		facts, err := events.WorkloadFacts(ctx, r.Accounts(), keys)
		if EventsReadOK(ctx, "identity event name", err) {
			for _, k := range keys {
				if _, ok := facts[k]; ok {
					return k.IdentityName
				}
			}
		}
	}
	return r.Baseline.Key.IdentityName
}

// Accounts returns the account(s) owning this identity's monitoring rows.
func (r resolvedIdentity) Accounts() []string {
	if r.Mapped != nil && r.Mapped.AccountID != "" {
		return []string{r.Mapped.AccountID}
	}
	if r.Baseline != nil && r.Baseline.AccountID != "" {
		return []string{r.Baseline.AccountID}
	}
	if r.Scope == nil {
		return nil
	}
	return r.Scope.AccountIDs
}

// BaselineKeys returns the MonitoringKey(s) for baselines / baseline_versions.
func (r resolvedIdentity) BaselineKeys() []MonitoringKey {
	if r.Mapped != nil {
		return []MonitoringKey{{
			SourceType:   r.Mapped.Baseline.Key.SourceType,
			IdentityName: r.Mapped.Baseline.Key.IdentityName,
		}}
	}
	if r.Baseline != nil {
		return []MonitoringKey{r.Baseline.Key}
	}
	return r.Identity.AllKeys()
}

// AlertKeys returns every MonitoringKey under which alerts or risk scores are
// recorded for this identity.
func (r resolvedIdentity) AlertKeys(ctx context.Context, events *MonitoringEvents) []MonitoringKey {
	if r.Mapped != nil {
		ckeys := r.Mapped.AlertKeys()
		out := make([]MonitoringKey, 0, len(ckeys))
		for _, k := range ckeys {
			out = append(out, MonitoringKey{SourceType: k.SourceType, IdentityName: k.IdentityName})
		}
		return out
	}
	groups := [][]MonitoringKey{r.eventKeys()}
	if r.Baseline == nil {
		groups = nil
		for _, k := range r.Identity.AllKeys() {
			groups = append(groups, []MonitoringKey{k})
		}
	}
	var all []MonitoringKey
	for _, g := range groups {
		all = append(all, g...)
	}
	chFacts, err := events.WorkloadFacts(ctx, r.Accounts(), all)
	if !EventsReadOK(ctx, "identity alert keys", err) {
		chFacts = nil
	}
	var out []MonitoringKey
	seen := map[MonitoringKey]struct{}{}
	for _, g := range groups {
		for _, k := range BaselineAlertKeys(g, chFacts) {
			if _, dup := seen[k]; !dup {
				seen[k] = struct{}{}
				out = append(out, k)
			}
		}
	}
	return out
}

// MappedFleet returns the tenant scope and the shared cached 3-step mapped
// baseline identities.
func (l *MonitoredIdentityLookup) MappedFleet(
	ctx context.Context,
	userID string,
	tenantID string,
	dbName string,
) (*scope.DataScope, []common.MappedBaselineIdentity, error) {
	resolvedScope, err := l.resolver.Resolve(ctx, userID, tenantID, dbName)
	if err != nil {
		return nil, nil, &StoreUnavailableError{Op: "resolve tenant scope", Err: err}
	}
	mapped, err := common.MappedBaselines(ctx, resolvedScope, common.DefaultMonitoringEvents())
	if err != nil {
		return nil, nil, &StoreUnavailableError{Op: "read mapped baselines", Err: err}
	}
	return resolvedScope, mapped, nil
}

// Resolve resolves {source_type}/{identity_name} against the cached 3-step
// mapped baseline identities.
func (l *MonitoredIdentityLookup) Resolve(
	ctx context.Context,
	userID string,
	tenantID string,
	dbName string,
	sourceType string,
	identityName string,
) (resolvedIdentity, error) {
	resolvedScope, mapped, err := l.MappedFleet(ctx, userID, tenantID, dbName)
	if err != nil {
		return resolvedIdentity{}, err
	}
	item, ok := common.ResolveMappedIdentity(mapped, sourceType, identityName)
	if !ok {
		return resolvedIdentity{}, ErrIdentityNotFound
	}
	updatedAt := item.Baseline.UpdatedAt
	base := BaselineIdentity{
		AccountID:     item.Baseline.AccountID,
		Key:           MonitoringKey{SourceType: item.Baseline.Key.SourceType, IdentityName: item.Baseline.Key.IdentityName},
		Status:        item.Baseline.Status,
		BuiltDays:     item.Baseline.BuiltDays,
		RequiredDays:  item.Baseline.RequiredDays,
		DaysRemaining: item.Baseline.DaysRemaining,
		FirstSeenDate: item.Baseline.FirstSeenDate,
		ActiveSince:   item.Baseline.ActiveSince,
		UpdatedAt:     &updatedAt,
	}
	itemCopy := item
	return resolvedIdentity{
		Scope:    resolvedScope,
		Identity: summaryMonitoredFromMapped(item),
		Baseline: &base,
		Mapped:   &itemCopy,
	}, nil
}

// Fleet returns every mapped baseline identity in the caller's tenant scope.
func (l *MonitoredIdentityLookup) Fleet(
	ctx context.Context,
	userID string,
	tenantID string,
	dbName string,
) (*scope.DataScope, []MonitoredIdentity, error) {
	resolvedScope, mapped, err := l.MappedFleet(ctx, userID, tenantID, dbName)
	if err != nil {
		return nil, nil, err
	}
	out := make([]MonitoredIdentity, 0, len(mapped))
	for _, m := range mapped {
		out = append(out, summaryMonitoredFromMapped(m))
	}
	return resolvedScope, out, nil
}

// APIBasePath is where the Genome API is mounted.
const APIBasePath = "/api/v1/genome"

// EventsReadOK reports whether a ClickHouse monitoring-event read succeeded.
func EventsReadOK(ctx context.Context, op string, err error) bool {
	if err == nil {
		return true
	}
	if !errors.Is(err, ErrMonitoringEventsNotConfigured) {
		logging.FromContext(ctx).Warn(
			"monitoring clickhouse read failed, field left null",
			"op", op,
			"err", err,
			"degraded", true,
		)
	}
	return false
}

func summaryMonitoredFromMapped(m common.MappedBaselineIdentity) MonitoredIdentity {
	subtype := m.Inventory.Subtype
	if subtype == "" {
		subtype = strings.ToLower(m.Baseline.Key.SourceType)
	}
	return MonitoredIdentity{
		Key:                 MonitoringKey{SourceType: m.Baseline.Key.SourceType, IdentityName: m.Baseline.Key.IdentityName},
		Subtype:             subtype,
		DisplayName:         m.DisplayName,
		Status:              m.Inventory.Status,
		AccountID:           m.AccountID,
		Region:              m.Region,
		ServiceName:         m.ServiceName,
		ClusterName:         m.ClusterName,
		RoleARN:             m.RoleARN,
		RoleType:            m.RoleType,
		TaskDefinition:      m.TaskDefinition,
		WorkloadKey:         m.ClickHouseName,
		DiscoveryIdentityID: m.Inventory.ID,
		ResourceARN:         m.Inventory.ARN,
		RoleKind:            m.RoleKind,
	}
}
