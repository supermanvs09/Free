package reports

import (
	"bytes"
	"strings"
	"testing"

	"github.com/xuri/excelize/v2"
)

func TestApplyDiscoveryAndState(t *testing.T) {
	list := []ReportIdentity{
		{ID: "p1", ARN: "arn:aws:ecs:task/a"},        // by ARN
		{ID: "d2", ARN: "arn:aws:lambda:fn/missing"}, // ARN unknown, id known
		{ID: "x", ARN: ""},                           // nothing
	}
	byARN := map[string]discoRow{"arn:aws:ecs:task/a": {status: "stopped", roles: []string{"z-role (task_role)", "a-role (execution_role)"}}}
	byID := map[string]discoRow{"d2": {deleted: true, status: "active"}, "": {status: "running"}}
	applyDiscovery(list, byID, byARN)
	if list[0].State != "Stopped" || strings.Join(list[0].Roles, ",") != "a-role (execution_role),z-role (task_role)" {
		t.Fatalf("by ARN: %+v", list[0])
	}
	if list[1].State != "Deleted" || list[2].State != "" {
		t.Fatalf("by id / none: %+v %+v", list[1], list[2])
	}
	if resourceState(true, "terminated") != "Terminated" || resourceState(false, "in_service") != "In service" {
		t.Fatal("state labels")
	}
}

func TestRulesBySeverity(t *testing.T) {
	rep := &PostureReport{
		Identities: []ReportIdentity{{Name: "alice", Human: true}, {Name: "web"}, {Name: "job"}},
		Groups: []CheckGroup{
			{Severity: "high", Title: "Cross-account lateral movement", Items: []GroupItem{{Identity: 1}}},
			{Severity: "critical", Title: "Administrator rights for NHI", Items: []GroupItem{{Identity: 1}, {Identity: 2}}},
			{Severity: "critical", Title: "Policy version escalation", Items: []GroupItem{{Identity: 0}, {Identity: 1}, {Identity: 2}, {Identity: 2}}},
		},
	}
	got := rulesBySeverity(rep)
	if len(got) != 2 || got[0].Title != "Critical" || got[1].Title != "High" {
		t.Fatalf("blocks: %+v", got)
	}
	c := got[0]
	// distinct identities across the severity: alice, web, job
	if c.Total != 3 || c.Human != 1 || c.NHI != 2 {
		t.Fatalf("critical totals: %+v", c)
	}
	if r := c.Rules[0]; r.Title != "Policy version escalation" || r.Total != 3 || r.Human != 1 || r.NHI != 2 {
		t.Fatalf("first rule (most identities, duplicate item once): %+v", r)
	}
	if r := c.Rules[1]; r.Total != 2 || r.Human != 0 || r.NHI != 2 {
		t.Fatalf("second rule: %+v", r)
	}

	// The workbook carries the sheet with severity rows above their rules.
	var buf bytes.Buffer
	full := sample()
	full.Identities[0].State, full.Identities[0].Roles = "Running", []string{"web-role (instance_profile)"}
	if err := WriteExecutiveXLSX(&buf, full); err != nil {
		t.Fatal(err)
	}
	f, err := excelize.OpenReader(&buf)
	if err != nil {
		t.Fatal(err)
	}
	rows, _ := f.GetRows("Rules by severity")
	if len(rows) != 5 || rows[1][0] != "Critical" || rows[2][0] != "Administrator access on a workload role" || rows[2][3] != "1" || rows[3][0] != "High" {
		t.Fatalf("rules sheet: %q", rows)
	}
	ids, _ := f.GetRows("Identities")
	if ids[0][3] != "Resource state" || ids[1][3] != "Running" || ids[0][14] != "Roles held" || ids[1][14] != "web-role (instance_profile)" {
		t.Fatalf("identities sheet: %q / %q", ids[0], ids[1])
	}
}
