package alerts

import (
	"testing"
	"time"

	"nhi-backend-api/internal/modules/genome/anomalylist"
	"nhi-backend-api/internal/modules/genome/common"
)

// The inbox counts every group from the dimension totals (the read carries
// no groups), and an unrated group still makes the identity medium.
func TestGenomeAlertsFromDimensionTotals(t *testing.T) {
	low := "Low"
	t0 := time.Date(2026, 12, 1, 0, 0, 0, 0, time.UTC)
	items := []anomalylist.IdentityItem{{
		AccountID: "1", Identity: common.AnomalyIdentityRef{SourceType: "LAMBDA", IdentityName: "fn"},
		Dimensions: []anomalylist.Dimension{
			{Dimension: "source_ip", GroupCount: 120000, Severity: &low, UnratedCount: 3, LatestDetectedAt: t0.Add(time.Hour)},
			{Dimension: "region", GroupCount: 2, Severity: &low, LatestDetectedAt: t0},
		},
	}}
	got := genomeAlerts(items)
	if len(got) != 1 {
		t.Fatalf("alerts = %d", len(got))
	}
	a := got[0]
	if a.Count != 120002 || a.Severity != "medium" || a.Facts["worst_dimension"] != "source_ip" || a.Facts["latest"] != "source_ip" || !a.DetectedAt.Equal(t0.Add(time.Hour)) {
		t.Fatalf("got %+v", a)
	}
	if a.Summary != "2 kinds: region, source ip" {
		t.Fatalf("summary = %q", a.Summary)
	}
	items[0].Dimensions[0].UnratedCount = 0
	if got := genomeAlerts(items); got[0].Severity != "low" {
		t.Fatalf("all rated Low: severity = %q", got[0].Severity)
	}
}
