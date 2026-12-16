package identitylist

import "time"

// Response is the data block returned by GET /api/v1/genome/identities.
type Response struct {
	Items      []Item `json:"items"`
	Page       int    `json:"page"`
	Limit      int    `json:"limit"`
	PageCount  int    `json:"page_count"`
	TotalCount int    `json:"total_count"`
}

// Item is one mapped baselined Genome identity.
//
// Contract rules:
//   - id = "{account_id}:{source_type}:{baselines.identity_name}"
//   - status = PostgreSQL identities.status
//   - baseline.status = PostgreSQL baselines.status
//   - display_name & service_name:
//       * ECS:     BOTH = ClickHouse log_events.display_name ONLY
//       * Non-ECS: BOTH = PostgreSQL identities.name
//   - parent, mapping, links, event_identity_name, role_arn, and resource_arn
//     are omitted from list items.
type Item struct {
	ID               string          `json:"id"`
	SourceType       string          `json:"source_type"`
	IdentityName     string          `json:"identity_name"`
	DisplayName      string          `json:"display_name"`
	NHIIdentityType  *string         `json:"nhi_identity_type"`
	Status           *string         `json:"status"`
	AccountID        string          `json:"account_id"`
	Region           *string         `json:"region"`
	RoleKind         *string         `json:"role_kind"`
	ServiceName      *string         `json:"service_name"`
	Baseline         BaselineSummary `json:"baseline"`
	Risk             RiskSnapshot    `json:"risk"`
	LastSeen         *time.Time      `json:"last_seen"`
	OpenAnomalyCount *int            `json:"open_anomaly_count"`
}

// BaselineSummary is the item's baselines state.
type BaselineSummary struct {
	Status        *string    `json:"status"`
	BuiltDays     *int       `json:"built_days"`
	RequiredDays  *int       `json:"required_days"`
	DaysRemaining *int       `json:"days_remaining"`
	ActiveSince   *time.Time `json:"active_since"`
}

type RiskSnapshot struct {
	Score    *int    `json:"score"`
	Severity *string `json:"severity"`
}

const (
	MappingMapped   = "mapped"
	MappingUnmapped = "unmapped"
)
