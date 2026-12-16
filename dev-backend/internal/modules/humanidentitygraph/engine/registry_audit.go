package engine

import (
	"encoding/json"
	"fmt"
	"os"
	"sort"
	"strings"
)

// RegistryAuditItem describes the static audit of one correlation rule.
// This audit does not execute rule SQL or validate graph edge counts.
type RegistryAuditItem struct {
	ID            int      `json:"id"`
	Name          string   `json:"name"`
	Relationship  string   `json:"relationship"`
	Source        string   `json:"source_node_type"`
	Target        string   `json:"target_node_type"`
	Status        string   `json:"registry_status"`
	HasSQL        bool     `json:"has_sql"`
	MetadataValid bool     `json:"metadata_valid"`
	Findings      []string `json:"findings,omitempty"`
	Notes         string   `json:"notes,omitempty"`
}

// RegistryAuditReport is a machine-readable registry audit summary.
type RegistryAuditReport struct {
	TotalRules       int                 `json:"total_rules"`
	ReadyRules       int                 `json:"ready_rules"`
	SourceGapRules   int                 `json:"source_gap_rules"`
	RulesWithSQL     int                 `json:"rules_with_sql"`
	RulesWithoutSQL  int                 `json:"rules_without_sql"`
	MetadataIssues   int                 `json:"metadata_issues"`
	MissingRuleIDs   []int               `json:"missing_rule_ids,omitempty"`
	DuplicateRuleIDs []int               `json:"duplicate_rule_ids,omitempty"`
	Items            []RegistryAuditItem `json:"items"`
}

// AuditRegistry performs a static audit of Registry(schema):
//
// - Rule ID coverage (expected IDs 1-36)
// - Duplicate IDs
// - Required metadata
// - Valid registry status
// - SQL presence
// - READY rules having SQL
//
// This function does not execute SQL or validate generated edge counts.
func AuditRegistry(schema string) RegistryAuditReport {
	rules := Registry(schema)

	report := RegistryAuditReport{
		TotalRules: len(rules),
	}

	seen := make(map[int]int)

	for _, rule := range rules {
		item := RegistryAuditItem{
			ID:            rule.ID,
			Name:          rule.Name,
			Relationship:  rule.Relationship,
			Source:        rule.Source,
			Target:        rule.Target,
			Status:        rule.Status,
			HasSQL:        strings.TrimSpace(rule.SQL) != "",
			MetadataValid: true,
			Notes:         rule.Notes,
		}

		addFinding := func(message string) {
			item.MetadataValid = false
			item.Findings = append(item.Findings, message)
		}

		seen[rule.ID]++

		if seen[rule.ID] > 1 {
			report.DuplicateRuleIDs = append(report.DuplicateRuleIDs, rule.ID)
			addFinding("Duplicate rule ID")
		}

		switch strings.ToUpper(strings.TrimSpace(rule.Status)) {
		case "READY":
			report.ReadyRules++
			if !item.HasSQL {
				addFinding("READY rule has no SQL")
			}
		case "SOURCE_GAP":
			report.SourceGapRules++
			if item.HasSQL {
				item.Findings = append(item.Findings, "SOURCE_GAP rule contains SQL; review whether status is stale")
			}
		default:
			addFinding("Unknown or empty status: " + rule.Status)
		}

		if item.HasSQL {
			report.RulesWithSQL++
		} else {
			report.RulesWithoutSQL++
		}

		if strings.TrimSpace(rule.Name) == "" {
			addFinding("Missing rule name")
		}
		if strings.TrimSpace(rule.Relationship) == "" {
			addFinding("Missing relationship")
		}
		if strings.TrimSpace(rule.Source) == "" {
			addFinding("Missing source node type")
		}
		if strings.TrimSpace(rule.Target) == "" {
			addFinding("Missing target node type")
		}

		if !item.MetadataValid {
			report.MetadataIssues++
		}

		report.Items = append(report.Items, item)
	}

	for id := 1; id <= 36; id++ {
		if seen[id] == 0 {
			report.MissingRuleIDs = append(report.MissingRuleIDs, id)
		}
	}

	sort.Ints(report.DuplicateRuleIDs)
	report.DuplicateRuleIDs = uniqueInts(report.DuplicateRuleIDs)

	return report
}

// uniqueInts removes duplicate values from a sorted integer slice.
func uniqueInts(in []int) []int {
	if len(in) == 0 {
		return in
	}
	out := make([]int, 0, len(in))
	last := in[0]
	out = append(out, last)
	for _, n := range in[1:] {
		if n != last {
			out = append(out, n)
			last = n
		}
	}
	return out
}

// PrintRegistryAudit prints a concise human-readable registry audit.
func PrintRegistryAudit(report RegistryAuditReport) {
	fmt.Println()
	fmt.Println("===========================================================")
	fmt.Println("              CORRELATION REGISTRY AUDIT")
	fmt.Println("===========================================================")

	fmt.Printf("Total rules       : %d\n", report.TotalRules)
	fmt.Printf("READY             : %d\n", report.ReadyRules)
	fmt.Printf("SOURCE_GAP        : %d\n", report.SourceGapRules)
	fmt.Printf("Rules with SQL    : %d\n", report.RulesWithSQL)
	fmt.Printf("Rules without SQL : %d\n", report.RulesWithoutSQL)
	fmt.Printf("Metadata issues   : %d\n", report.MetadataIssues)

	fmt.Println("-----------------------------------------------------------")
	fmt.Printf("%-3s %-36s %-12s %-5s %-5s\n", "ID", "RULE", "STATUS", "SQL", "META")

	for _, item := range report.Items {
		sqlStatus := "NO"
		if item.HasSQL {
			sqlStatus = "YES"
		}
		metaStatus := "OK"
		if !item.MetadataValid {
			metaStatus = "ISSUE"
		}
		fmt.Printf("%-3d %-36s %-12s %-5s %-5s\n", item.ID, item.Name, item.Status, sqlStatus, metaStatus)
		for _, finding := range item.Findings {
			fmt.Printf("    - %s\n", finding)
		}
	}

	if len(report.MissingRuleIDs) > 0 {
		fmt.Printf("Missing rule IDs: %v\n", report.MissingRuleIDs)
	}
	if len(report.DuplicateRuleIDs) > 0 {
		fmt.Printf("Duplicate rule IDs: %v\n", report.DuplicateRuleIDs)
	}

	fmt.Println("-----------------------------------------------------------")
	fmt.Println("This report validates registry metadata only.")
	fmt.Println("It does not validate rule execution or generated edges.")
	fmt.Println("===========================================================")
}

// WriteRegistryAuditJSON writes the registry audit report to JSON.
func WriteRegistryAuditJSON(report RegistryAuditReport, path string) error {
	data, err := json.MarshalIndent(report, "", "  ")
	if err != nil {
		return err
	}
	return os.WriteFile(path, data, 0644)
}
