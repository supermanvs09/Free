package anomalylist

import (
	"encoding/json"
	"nhi-backend-api/internal/modules/genome/common"
	"time"
)

// Items are paginated identities. TotalCount counts observed-value/state
// groups over all matching identities; TotalIdentities counts those identities.
// When GroupLimit > 0 (HTTP /api/v1/genome/anomalies), groups inside each
// dimension are paginated by GroupPage and GroupLimit.
type SeverityCounts struct {
	Critical int `json:"critical"`
	High     int `json:"high"`
	Medium   int `json:"medium"`
	Low      int `json:"low"`
	Pending  int `json:"pending"`
	Unknown  int `json:"unknown"`
}

type Response struct {
	SeverityCounts  SeverityCounts `json:"severity_counts"`
	Items           []IdentityItem `json:"items"`
	Page            int            `json:"page"`
	Limit           int            `json:"limit"`
	PageCount       int            `json:"page_count"`
	GroupPage       int            `json:"group_page,omitempty"`
	GroupLimit      int            `json:"group_limit,omitempty"`
	TotalCount      int            `json:"total_count"`
	TotalIdentities int            `json:"total_identities"`
}

type IdentityItem struct {
	Identity       common.AnomalyIdentityRef `json:"identity"`
	AccountID      string                    `json:"account_id"`
	TotalGroups    int                       `json:"total_groups"`
	GroupPageCount int                       `json:"group_page_count,omitempty"`
	Dimensions     []Dimension               `json:"dimensions"`
}

type Dimension struct {
	Dimension      string  `json:"dimension"`
	TotalGroups    int     `json:"total_groups"`
	GroupPage      int     `json:"group_page,omitempty"`
	GroupLimit     int     `json:"group_limit,omitempty"`
	GroupPageCount int     `json:"group_page_count,omitempty"`
	HasMoreGroups  bool    `json:"has_more_groups,omitempty"`
	Groups         []Group `json:"groups"`
}

type Group struct {
	ObservedValue    json.RawMessage `json:"observed_value"`
	State            string          `json:"state"`
	Severity         *string         `json:"severity"`
	Count            int64           `json:"count"`
	LatestDetectedAt time.Time       `json:"latest_detected_at"`
	// FirstDetectedAt is the group's oldest alert in the window; LatestID is
	// its newest alert, which /anomalies/{id} (detail, evidence, verdict) opens.
	FirstDetectedAt time.Time `json:"first_detected_at"`
	LatestID        int64     `json:"latest_id"`
}

// MarshalJSON keeps the numeric cap for grouping internally, while the API
// renders any capped count as the literal string "99+" in the count field.
// Counts below 100 remain JSON numbers; no count_display field is emitted.
func (g Group) MarshalJSON() ([]byte, error) {
	var count any = g.Count
	if g.Count >= 100 {
		count = "99+"
	}
	return json.Marshal(struct {
		ObservedValue    json.RawMessage `json:"observed_value"`
		State            string          `json:"state"`
		Severity         *string         `json:"severity"`
		Count            any             `json:"count"`
		LatestDetectedAt time.Time       `json:"latest_detected_at"`
		FirstDetectedAt  time.Time       `json:"first_detected_at"`
		LatestID         int64           `json:"latest_id"`
	}{g.ObservedValue, g.State, g.Severity, count, g.LatestDetectedAt, g.FirstDetectedAt, g.LatestID})
}
