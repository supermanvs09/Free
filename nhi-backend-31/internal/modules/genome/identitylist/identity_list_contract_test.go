package identitylist

import (
	"encoding/json"
	"testing"

	"nhi-backend-api/internal/modules/genome/common"
)

func TestIdentityListItemJSONContract(t *testing.T) {
	status := "active"
	svc := "fam:task"
	openCount := 2
	item := Item{
		ID:               "123456789012:ECS:ecs:ap-south-2:cluster:svc:fam:task",
		SourceType:       "ECS",
		IdentityName:     "ecs:ap-south-2:cluster:svc:fam:task",
		DisplayName:      "fam:task",
		ServiceName:      &svc,
		AccountID:        "123456789012",
		Status:           &status,
		Baseline:         BaselineSummary{Status: &status},
		OpenAnomalyCount: &openCount,
	}

	raw, err := json.Marshal(item)
	if err != nil {
		t.Fatal(err)
	}
	var m map[string]any
	if err := json.Unmarshal(raw, &m); err != nil {
		t.Fatal(err)
	}

	for _, forbidden := range []string{"parent", "mapping", "links", "event_identity_name", "role_arn", "resource_arn"} {
		if _, exists := m[forbidden]; exists {
			t.Fatalf("identity list item must omit %q: %s", forbidden, raw)
		}
	}
	for _, required := range []string{"id", "source_type", "identity_name", "display_name", "service_name", "status", "baseline"} {
		if _, exists := m[required]; !exists {
			t.Fatalf("identity list item missing %q: %s", required, raw)
		}
	}
}

func TestSumOpenAnomalyGroupsForIdentityUsesScopedGroupedCounts(t *testing.T) {
	mapped := common.MappedBaselineIdentity{
		ID:                "123456789012:LAMBDA:lambda:123456789012:ap-south-2:orders-fn",
		AccountID:         "123456789012",
		EventIdentityName: "arn:aws:lambda:ap-south-2:123456789012:function:orders-fn",
		Baseline: common.BaselineSummaryRow{
			AccountID: "123456789012",
			Key:       common.MonitoringKey{SourceType: "LAMBDA", IdentityName: "lambda:123456789012:ap-south-2:orders-fn"},
		},
		Inventory: common.MappedInventoryRow{
			ID:     "inv-1",
			ARN:    "arn:aws:lambda:ap-south-2:123456789012:function:orders-fn",
			Name:   "orders-fn",
			Status: "active",
		},
	}

	groupedOpen := map[common.ScopedMonitoringKey]int{
		{AccountID: "123456789012", SourceType: "LAMBDA", IdentityName: "arn:aws:lambda:ap-south-2:123456789012:function:orders-fn"}: 2,
		{AccountID: "999999999999", SourceType: "LAMBDA", IdentityName: "arn:aws:lambda:ap-south-2:123456789012:function:orders-fn"}: 19,
	}

	got := sumOpenAnomalyGroupsForIdentity(groupedOpen, mapped)
	if got != 2 {
		t.Fatalf("sumOpenAnomalyGroupsForIdentity = %d, want 2 (must not double-count duplicate ARN aliases or other accounts)", got)
	}
}

