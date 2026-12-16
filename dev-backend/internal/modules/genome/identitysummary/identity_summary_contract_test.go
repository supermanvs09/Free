package identitysummary

import (
	"encoding/json"
	"testing"
)

func TestIdentitySummaryJSONContract(t *testing.T) {
	resARN := "arn:aws:lambda:ap-south-2:123456789012:function:fn"
	resp := IdentitySummaryResponse{
		Identity: IdentityRecord{
			ID:                "123456789012:LAMBDA:lambda:ap-south-2:fn",
			SourceType:        "LAMBDA",
			NHIIdentityType:   "lambda_function",
			IdentityName:      "lambda:ap-south-2:fn",
			EventIdentityName: resARN,
			DisplayName:       "fn",
			ServiceName:       "fn",
			Status:            "active",
			InventoryID:       "uuid-123",
			ResourceARN:       resARN,
			AccountID:         "123456789012",
			Region:            "ap-south-2",
			Links: IdentitySummaryLinks{
				Summary:  "/api/v1/genome/identities/LAMBDA/lambda%3Aap-south-2%3Afn",
				Baseline: "/api/v1/genome/identities/LAMBDA/lambda%3Aap-south-2%3Afn/baseline",
				Activity: "/api/v1/genome/identities/LAMBDA/lambda%3Aap-south-2%3Afn/activity",
				Genome:   "/api/v1/genome/identities/LAMBDA/lambda%3Aap-south-2%3Afn/genome",
				Timeline: "/api/v1/genome/identities/LAMBDA/lambda%3Aap-south-2%3Afn/timeline",
			},
		},
	}

	raw, err := json.Marshal(resp)
	if err != nil {
		t.Fatal(err)
	}
	var root map[string]any
	if err := json.Unmarshal(raw, &root); err != nil {
		t.Fatal(err)
	}
	idMap, _ := root["identity"].(map[string]any)
	for _, forbidden := range []string{"workload_key", "role_arn", "principal_arn", "cluster_arn"} {
		if _, exists := idMap[forbidden]; exists {
			t.Fatalf("identity summary must omit %q: %s", forbidden, raw)
		}
	}
	for _, required := range []string{"id", "identity_name", "event_identity_name", "inventory_id", "resource_arn", "display_name", "service_name", "links"} {
		if _, exists := idMap[required]; !exists {
			t.Fatalf("identity summary missing %q: %s", required, raw)
		}
	}
}
