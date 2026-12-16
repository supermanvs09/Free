package identitybaseline

import (
	"time"
)

// Response is the data block of
// GET /api/v1/genome/identities/{source_type}/{identity_name}/baseline.
//
// Contract rules:
//   - profile (profile_json), versions[].profile, and dimensions are omitted.
//   - Scalar summary fields + versions [{version, published_at}] are returned.
type Response struct {
	Status                   *string    `json:"status"`
	RequiredDays             *int       `json:"required_days"`
	BuiltDays                *int       `json:"built_days"`
	DaysRemaining            *int       `json:"days_remaining"`
	FirstSeenDate            *string    `json:"first_seen_date"`
	ActiveSince              *time.Time `json:"active_since"`
	UpdatedAt                *time.Time `json:"updated_at"`
	DataPoints               *int64     `json:"data_points"`
	ModelConfidencePercent   *float64   `json:"model_confidence_percent"`
	ModelConfidenceAvailable bool       `json:"model_confidence_available"`
	Versions                 []Version  `json:"versions"`
}

// Version is one published baseline_versions row (without profile_json).
type Version struct {
	Version     int64     `json:"version"`
	PublishedAt time.Time `json:"published_at"`
}
