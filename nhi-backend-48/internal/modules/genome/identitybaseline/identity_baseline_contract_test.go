package identitybaseline

import (
	"encoding/json"
	"testing"
	"time"
)

func TestIdentityBaselineJSONContractOmitsProfileAndDimensions(t *testing.T) {
	status := "active"
	req := 14
	built := 14
	rem := 0
	resp := Response{
		Status:        &status,
		RequiredDays:  &req,
		BuiltDays:     &built,
		DaysRemaining: &rem,
		Versions: []Version{
			{Version: 3, PublishedAt: time.Date(2026, 11, 20, 0, 0, 0, 0, time.UTC)},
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
	for _, forbidden := range []string{"profile", "dimensions"} {
		if _, exists := root[forbidden]; exists {
			t.Fatalf("baseline response must omit %q: %s", forbidden, raw)
		}
	}
	versions, _ := root["versions"].([]any)
	if len(versions) != 1 {
		t.Fatalf("expected 1 version, got %v", versions)
	}
	v0, _ := versions[0].(map[string]any)
	if _, exists := v0["profile"]; exists {
		t.Fatalf("version item must omit profile: %s", raw)
	}
}
