package anomalylist

import (
	"encoding/json"
	"nhi-backend-api/internal/modules/genome/common"
	"time"
)

// Items are paginated identities. TotalCount counts observed-value/state
// groups over all matching identities; TotalIdentities counts those identities.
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
	TotalCount      int            `json:"total_count"`
	TotalIdentities int            `json:"total_identities"`
}

type IdentityItem struct {
	Identity   common.AnomalyIdentityRef `json:"identity"`
	AccountID  string                    `json:"account_id"`
	Dimensions []Dimension               `json:"dimensions"`
}

type Dimension struct {
	Dimension string  `json:"dimension"`
	Groups    []Group `json:"groups"`
}

type Group struct {
	ObservedValue    json.RawMessage `json:"observed_value"`
	State            string          `json:"state"`
	Severity         *string         `json:"severity"`
	Count            int64           `json:"count"`
	LatestDetectedAt time.Time       `json:"latest_detected_at"`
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
	}{g.ObservedValue, g.State, g.Severity, count, g.LatestDetectedAt})
}

// Item remains the production flat-row shape for the separate identity-anomalies endpoint.
type Item struct {
	ID          int64                     `json:"id"`
	EventID     string                    `json:"event_id"`
	Identity    common.AnomalyIdentityRef `json:"identity"`
	WhatChanged string                    `json:"what_changed"`
	Dimension   string                    `json:"dimension"`
	Severity    *string                   `json:"severity"`
	State       string                    `json:"state"`
	DetectedAt  time.Time                 `json:"detected_at"`
	Region      *string                   `json:"region"`
}
