package anomalylist

import (
	"encoding/json"
	"strings"
	"testing"
	"time"

	"nhi-backend-api/internal/modules/genome/common"
)

// A group carries its newest alert's id (what the review drawer opens) and
// the window's oldest detection, and both reach the JSON.
func TestGroupCarriesLatestIDAndFirstDetection(t *testing.T) {
	base := time.Date(2026, 12, 1, 0, 0, 0, 0, time.UTC)
	groups := map[groupedKey]*aggregate{}
	sev := "High"
	for _, id := range []int64{30, 20, 10} { // newest first, as the batches arrive
		a := scopedAlert{AccountID: "a", Row: common.AlertRow{ID: id, Key: common.MonitoringKey{SourceType: "EC2", IdentityName: "i"}, Dimension: "frequency", Status: "open", CreatedAt: base.Add(time.Duration(id) * time.Minute)}}
		addGroupedAlert(groups, a, common.AnomalyIdentityRef{}, "k", json.RawMessage(`1`), &sev)
	}
	if len(groups) != 1 {
		t.Fatalf("%d groups", len(groups))
	}
	for _, g := range groups {
		if g.item.LatestID != 30 || !g.item.FirstDetectedAt.Equal(base.Add(10*time.Minute)) || g.item.Count != 3 {
			t.Fatalf("latest id %d first %v count %d", g.item.LatestID, g.item.FirstDetectedAt, g.item.Count)
		}
		raw, _ := json.Marshal(g.item.Group)
		if !strings.Contains(string(raw), `"latest_id":30`) || !strings.Contains(string(raw), `"first_detected_at":"2026-12-01T00:10:00Z"`) {
			t.Fatalf("json %s", raw)
		}
	}
}

// One identity's resolved alert keys filter in SQL as a pair list.
func TestFilterSQLMatchesResolvedKeys(t *testing.T) {
	where, args := filterSQL(Filter{Keys: []common.MonitoringKey{{SourceType: "EC2", IdentityName: "ec2:web"}, {SourceType: "EC2", IdentityName: "i-1"}}}, false)
	clause := strings.Join(where, " AND ")
	if !strings.Contains(clause, "(a.source_type, a.identity_name) IN (SELECT * FROM unnest(") || len(args) < 3 {
		t.Fatalf("where %s args %d", clause, len(args))
	}
}

func TestKeepScopedExcludesUnmappedIdentities(t *testing.T) {
	rows := []scopedAlert{
		{AccountID: "111", Row: common.AlertRow{ID: 1, Key: common.MonitoringKey{SourceType: "EC2", IdentityName: "arn:aws:ec2:ap-south-2:111:instance/i-mapped"}}},
		{AccountID: "111", Row: common.AlertRow{ID: 2, Key: common.MonitoringKey{SourceType: "EC2", IdentityName: "arn:aws:ec2:ap-south-2:111:instance/i-unmapped"}}},
	}
	scoped := map[identityKey]bool{
		{"111", "EC2", "arn:aws:ec2:ap-south-2:111:instance/i-mapped"}: true,
	}
	kept := keepScoped(rows, scoped)
	if len(kept) != 1 || kept[0].Row.ID != 1 {
		t.Fatalf("expected only mapped alert kept, got %+v", kept)
	}
}

