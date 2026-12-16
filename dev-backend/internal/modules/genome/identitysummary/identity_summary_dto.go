package identitysummary

import (
	"time"
)

// IdentitySummaryResponse is the data block of
// GET /api/v1/genome/identities/{source_type}/{identity_name}.
type IdentitySummaryResponse struct {
	Identity        IdentityRecord           `json:"identity"`
	BaselineSummary *IdentityBaselineSummary `json:"baseline_summary,omitempty"`
	HeadlineMetrics IdentityHeadlineMetrics  `json:"headline_metrics"`
}

// IdentitySummaryLinks are the sub-resource endpoints for this Genome identity.
type IdentitySummaryLinks struct {
	Summary  string `json:"summary"`
	Baseline string `json:"baseline"`
	Activity string `json:"activity"`
	Genome   string `json:"genome"`
	Timeline string `json:"timeline"`
}

// IdentityRecord describes the resolved Genome baseline identity and its
// mapped inventory resource.
//
// Contract rules:
//   - id = "{account_id}:{source_type}:{baselines.identity_name}"
//   - identity_name = baselines.identity_name
//   - event_identity_name and links are included here
//   - workload_key, role_arn, principal_arn, and cluster_arn are omitted
//   - inventory_id = identities.id, resource_arn = identities.arn
//   - display_name & service_name:
//       * ECS:     BOTH = ClickHouse log_events.display_name ONLY
//       * Non-ECS: BOTH = PostgreSQL identities.name
type IdentityRecord struct {
	ID                string               `json:"id"`
	SourceType        string               `json:"source_type"`
	NHIIdentityType   string               `json:"nhi_identity_type"`
	IdentityName      string               `json:"identity_name"`
	EventIdentityName string               `json:"event_identity_name"`
	DisplayName       string               `json:"display_name"`
	ServiceName       string               `json:"service_name"`
	Status            string               `json:"status,omitempty"`
	AccountID         string               `json:"account_id"`
	Region            string               `json:"region,omitempty"`
	RoleKind          string               `json:"role_kind,omitempty"`
	RoleType          string               `json:"role_type,omitempty"`
	InventoryID       string               `json:"inventory_id,omitempty"`
	ResourceARN       string               `json:"resource_arn,omitempty"`
	Links             IdentitySummaryLinks `json:"links"`
}

// IdentityBaselineSummary is the scalar baselines state of the identity.
type IdentityBaselineSummary struct {
	Status       string `json:"status"`
	BuiltDays    int    `json:"built_days"`
	RequiredDays int    `json:"required_days"`
}

// IdentityHeadlineMetrics summarizes recent call volume, open anomalies, and last seen.
type IdentityHeadlineMetrics struct {
	CallsInWindow *uint64    `json:"calls_in_window,omitempty"`
	OpenAnomalies *int       `json:"open_anomalies,omitempty"`
	LastSeen      *time.Time `json:"last_seen,omitempty"`
}
