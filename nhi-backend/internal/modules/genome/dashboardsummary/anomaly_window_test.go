package dashboardsummary

import (
	"net/url"
	"testing"
	"time"
)

func TestDashboardAnomalyWindows(t *testing.T) {
	now := time.Date(2026, 1, 4, 12, 0, 0, 0, time.UTC)
	for _, q := range []url.Values{{}, {"from": {"2026-01-03T00:00:00Z"}, "to": {"2026-01-04T00:00:00Z"}}} {
		charts, cards, err := parseSummaryWindows(q, now)
		if err != nil {
			t.Fatal(err)
		}
		if charts != cards || charts.To.Sub(charts.From) != 24*time.Hour {
			t.Fatalf("windows differ %v %v", charts, cards)
		}
	}
	if _, _, err := parseSummaryWindows(url.Values{"from": {"2025-01-01"}}, now); err == nil {
		t.Fatal("expected 31-day limit")
	}
}
