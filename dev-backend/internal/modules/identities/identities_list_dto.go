package identities

import (
	"time"
)

// ─────────────────────────────────────────────────────────────────────────
// GET /api/v1/identities ("ENDPOINT 4: Identities List")
// ─────────────────────────────────────────────────────────────────────────

// IdentityListFilter holds the parsed & validated query parameters.
type IdentityListFilter struct {
	Page     int
	PageSize int

	Search            string
	IdentityTypes     []string // comma-separated
	FunctionalClasses []string // comma-separated
	Environments      []string // comma-separated
	Statuses          []string // comma-separated
	Owner             string
	VPCID             string

	IsPubliclyAccessible *bool
	MinIdleDays          *int
	// Shadow keeps identities "created outside your normal process", by the
	// dashboard's rule: no owner tag and no creator known from CloudTrail
	// (without CloudTrail, no owner tag alone).
	Shadow bool
	// Light asks for the cheap form of the list: last_activity_at and idle_days
	// only. created_by and permission_utilization_pct are then left null and the
	// permission grants are not read, which is most of the cost of a list
	// sorted by last activity. For callers that show just who was active last
	// (the dashboard's latest-activity panel). It is ignored when the request
	// needs the skipped fields: shadow (needs created_by) or
	// sort_by=permission_utilization_pct.
	Light bool

	SortBy    string
	SortOrder string
}

// IdentityListItem is a single row of the GET /api/v1/identities response.
type IdentityListItem struct {
	ID              string  `json:"id"`
	Name            string  `json:"name"`
	ARN             string  `json:"arn"`
	IdentityType    string  `json:"identity_type"`
	FunctionalClass *string `json:"functional_class"`
	AccountID       string  `json:"account_id"`
	Region          string  `json:"region"`
	Environment     *string `json:"environment"`
	Owner           *string `json:"owner"`
	// OwnerReason says why the scanner suggested this owner; null when it
	// gave none (or the tenant's identities table has no owner_reason yet).
	OwnerReason *string `json:"owner_reason"`
	// OwnerState is what the console should do with the owner: direct,
	// assigned, suggested, conflicting or needs_review (see ClassifyOwner).
	OwnerState      string           `json:"owner_state"`
	OwnerCandidates []OwnerCandidate `json:"owner_candidates"`
	// Set when a person assigned the owner from the console.
	OwnerSetBy            *string    `json:"owner_set_by"`
	OwnerSetReason        *string    `json:"owner_set_reason"`
	OwnerSetAt            *time.Time `json:"owner_set_at"`
	Status                string     `json:"status"`
	IsPubliclyAccessible  bool       `json:"is_publicly_accessible"`
	VPCID                 *string    `json:"vpc_id"`
	BoundCredentialsCount int        `json:"bound_credentials_count"`
	LastActivityAt        *time.Time `json:"last_activity_at"`
	CreatedAtAWS          *time.Time `json:"created_at_aws"`
	// FirstSeenAt is when discovery first found it: the age shown when AWS
	// gives no creation date for this kind of resource.
	FirstSeenAt              *time.Time `json:"first_seen_at"`
	AgeDays                  *int       `json:"age_days"`
	IdleDays                 *int       `json:"idle_days"`
	CreatedBy                *string    `json:"created_by"`
	PermissionUtilizationPct *int       `json:"permission_utilization_pct"`
	// RecentChange is what the latest discovery scan did to this row:
	// "CREATED", "MODIFIED" (it or its permissions, bindings or trust), or null.
	RecentChange *string `json:"recent_change"`
}

// IdentityListPagination mirrors the spec's "pagination" block exactly.
type IdentityListPagination struct {
	Page       int `json:"page"`
	PageSize   int `json:"page_size"`
	TotalCount int `json:"total_count"`
	TotalPages int `json:"total_pages"`
}

// IdentityListResponse is the payload returned by GET /api/v1/identities.
type IdentityListResponse struct {
	Pagination IdentityListPagination `json:"pagination"`
	Data       []IdentityListItem     `json:"data"`
	// ActivityDataAvailable is false when CloudTrail data could not be read:
	// last_activity_at, idle_days, created_by and permission utilisation are
	// then unknown, not zero.
	ActivityDataAvailable bool `json:"activity_data_available"`
}
