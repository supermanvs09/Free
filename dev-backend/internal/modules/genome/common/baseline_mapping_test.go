package common

import (
	"context"
	"go/ast"
	"go/parser"
	"go/token"
	"os"
	"regexp"
	"strconv"
	"strings"
	"sync/atomic"
	"testing"
	"time"
)

func TestMappedBaselineECSAlertKeysExcludeSharedTaskARN(t *testing.T) {
	taskMapped := MappedBaselineIdentity{
		ID:                "123456789012:ECS:ecs:ap-south-2:prod:payments:payments-api:task",
		AccountID:         "123456789012",
		DisplayName:       "payments-api:task",
		ServiceName:       "payments-api:task",
		HasFacts:          true,
		EventIdentityName: "arn:aws:iam::123456789012:role/payments-task-role",
		EventNames:        []string{"arn:aws:iam::123456789012:role/payments-task-role"},
		Baseline: BaselineSummaryRow{
			AccountID: "123456789012",
			Key:       MonitoringKey{SourceType: "ECS", IdentityName: "ecs:ap-south-2:prod:payments:payments-api:task"},
		},
		Inventory: MappedInventoryRow{
			ID:     "uuid-1",
			ARN:    "arn:aws:ecs:ap-south-2:123456789012:task/prod/0123456789abcdef",
			Name:   "payments-task",
			Status: "active",
		},
	}

	keys := taskMapped.AlertKeys()
	for _, k := range keys {
		if k.IdentityName == taskMapped.Inventory.ARN {
			t.Fatalf("ECS AlertKeys must not include shared ECS task ARN %q: %+v", taskMapped.Inventory.ARN, keys)
		}
	}

	set := NewIdentityIndex([]MonitoredIdentity{taskMapped.ToMonitoredIdentity()})
	ref := AnomalyIdentityRefFor(AlertRow{
		AccountID: "123456789012",
		Key:       MonitoringKey{SourceType: "ECS", IdentityName: "arn:aws:iam::123456789012:role/payments-task-role"},
	}, set)
	if ref.DisplayName != "payments-api:task" {
		t.Fatalf("expected ECS anomaly display_name %q, got %q", "payments-api:task", ref.DisplayName)
	}
}

func TestMappedBaselineNonECSNamingUsesInventoryName(t *testing.T) {
	lambdaMapped := MappedBaselineIdentity{
		ID:          "123456789012:LAMBDA:lambda:ap-south-2:billing-processor",
		AccountID:   "123456789012",
		DisplayName: "billing-processor",
		ServiceName: "billing-processor",
		Baseline: BaselineSummaryRow{
			AccountID: "123456789012",
			Key:       MonitoringKey{SourceType: "LAMBDA", IdentityName: "lambda:ap-south-2:billing-processor"},
		},
		Inventory: MappedInventoryRow{
			ID:     "uuid-2",
			ARN:    "arn:aws:lambda:ap-south-2:123456789012:function:billing-processor",
			Name:   "billing-processor",
			Status: "active",
		},
	}

	set := NewIdentityIndex([]MonitoredIdentity{lambdaMapped.ToMonitoredIdentity()})
	ref := AnomalyIdentityRefFor(AlertRow{
		AccountID: "123456789012",
		Key:       MonitoringKey{SourceType: "LAMBDA", IdentityName: "arn:aws:lambda:ap-south-2:123456789012:function:billing-processor"},
	}, set)
	if ref.DisplayName != "billing-processor" {
		t.Fatalf("expected non-ECS anomaly display_name %q, got %q", "billing-processor", ref.DisplayName)
	}
}

func TestSWRCacheSingleflightAndTTL(t *testing.T) {
	c := NewSWRCache[string](32, time.Minute, 5*time.Minute)
	var calls atomic.Int32
	v, err := c.GetOrLoad(context.Background(), "k1", func(context.Context) (string, error) {
		calls.Add(1)
		return "ok", nil
	})
	if err != nil || v != "ok" || calls.Load() != 1 {
		t.Fatalf("unexpected first load: v=%q err=%v calls=%d", v, err, calls.Load())
	}
	v2, err := c.GetOrLoad(context.Background(), "k1", func(context.Context) (string, error) {
		calls.Add(1)
		return "stale", nil
	})
	if err != nil || v2 != "ok" || calls.Load() != 1 {
		t.Fatalf("expected cache hit: v=%q err=%v calls=%d", v2, err, calls.Load())
	}
}

func TestIdentityIndexStrictAccountIsolation(t *testing.T) {
	mapped := MappedBaselineIdentity{
		ID:          "111111111111:LAMBDA:lambda:ap-south-2:fn",
		AccountID:   "111111111111",
		DisplayName: "fn",
		ServiceName: "fn",
		Baseline: BaselineSummaryRow{
			AccountID: "111111111111",
			Key:       MonitoringKey{SourceType: "LAMBDA", IdentityName: "lambda:ap-south-2:fn"},
		},
		Inventory: MappedInventoryRow{
			ID:     "uuid-fn",
			ARN:    "arn:aws:lambda:ap-south-2:111111111111:function:fn",
			Name:   "fn",
			Status: "active",
		},
	}

	idx := NewIdentityIndex([]MonitoredIdentity{mapped.ToMonitoredIdentity()})
	if _, ok := idx.IndexOfAccount("111111111111", MonitoringKey{SourceType: "LAMBDA", IdentityName: "lambda:ap-south-2:fn"}); !ok {
		t.Fatal("expected mapped account lookup to succeed")
	}
	if _, ok := idx.IndexOfAccount("222222222222", MonitoringKey{SourceType: "LAMBDA", IdentityName: "lambda:ap-south-2:fn"}); ok {
		t.Fatal("expected different account lookup to fail under Option A")
	}
	if _, ok := idx.IndexOfAccount("111111111111", MonitoringKey{SourceType: "LAMBDA", IdentityName: "lambda:ap-south-2:unmapped"}); ok {
		t.Fatal("expected unmapped baseline lookup to fail under Option A")
	}
}

func TestClickHouseQueriesAvoidCyclicAliasesTupleArgMaxAndFinal(t *testing.T) {
	finalRE := regexp.MustCompile(`(?i)\bFINAL\b`)
	argMaxTupleRE := regexp.MustCompile(`(?is)argMax\s*\(\s*tuple\s*\(`)
	cyclicAliases := []*regexp.Regexp{
		regexp.MustCompile(`(?is)\b(?:argMax|toString)\s*\([^)]*\bevent_time\b[^)]*\)\s+AS\s+event_time\b`),
		regexp.MustCompile(`(?is)\b(?:argMax|toString)\s*\([^)]*\bis_resolved\b[^)]*\)\s+AS\s+is_resolved\b`),
		regexp.MustCompile(`(?is)\b(?:argMax|toString)\s*\([^)]*\bsource_type\b[^)]*\)\s+AS\s+source_type\b`),
		regexp.MustCompile(`(?is)\b(?:argMax|toString)\s*\([^)]*\bresource_type\b[^)]*\)\s+AS\s+resource_type\b`),
	}

	files := []string{
		"monitoring_events.go",
		"genome_workload_facts.go",
		"../summarycommon/activity_recent_window.go",
		"../summarycommon/monitoring_events_store.go",
		"../summarycommon/monitoring_events_genome.go",
		"../summarycommon/inventory_activity.go",
	}
	for _, f := range files {
		fset := token.NewFileSet()
		af, err := parser.ParseFile(fset, f, nil, 0)
		if err != nil {
			t.Fatalf("parse %s: %v", f, err)
		}
		var literals strings.Builder
		ast.Inspect(af, func(n ast.Node) bool {
			bl, ok := n.(*ast.BasicLit)
			if ok && bl.Kind == token.STRING {
				if s, uErr := strconv.Unquote(bl.Value); uErr == nil {
					literals.WriteString(s)
					literals.WriteByte('\n')
				}
			}
			return true
		})
		txt := literals.String()
		if finalRE.MatchString(txt) {
			t.Errorf("%s contains FINAL inside a SQL literal", f)
		}
		if argMaxTupleRE.MatchString(txt) {
			t.Errorf("%s contains argMax(tuple(...)) which fails on LowCardinality columns", f)
		}
		for _, re := range cyclicAliases {
			if re.MatchString(txt) {
				t.Errorf("%s contains cyclic ClickHouse alias matching %s", f, re.String())
			}
		}
		if strings.Contains(txt, "canonical_identity") || strings.Contains(txt, "identity_resolution_status") {
			t.Errorf("%s references forbidden canonical_identity/identity_resolution_status columns", f)
		}
	}

	for _, dedupFile := range []string{
		"monitoring_events.go",
		"../summarycommon/activity_recent_window.go",
		"../summarycommon/monitoring_events_store.go",
	} {
		raw, err := os.ReadFile(dedupFile)
		if err != nil {
			t.Fatal(err)
		}
		if !strings.Contains(string(raw), "LIMIT 1 BY event_id") {
			t.Errorf("%s expected LIMIT 1 BY event_id deduplication", dedupFile)
		}
	}

	factsRaw, err := os.ReadFile("genome_workload_facts.go")
	if err != nil {
		t.Fatal(err)
	}
	factsTxt := string(factsRaw)
	for _, mustContain := range []string{
		"toString(source_type)",
		"toString(region)",
		"toString(cluster_name)",
		"workload_key IN {ecs_keys:Array(String)}",
		"identity_name IN {non_ecs_keys:Array(String)}",
	} {
		if !strings.Contains(factsTxt, mustContain) {
			t.Errorf("genome_workload_facts.go missing expected ClickHouse optimization/type-safety fragment %q", mustContain)
		}
	}
}

func TestKeyFilterClausePushesDirectBloomFilterPredicates(t *testing.T) {
	if clause, args := KeyFilterClause(nil); strings.TrimSpace(clause) != "1 = 0" || len(args) != 0 {
		t.Fatalf("expected safe-false clause/empty args on nil keys, got %q (%d args)", clause, len(args))
	}

	ecsClause, ecsArgs := KeyFilterClause([]MonitoringKey{
		{SourceType: "ECS", IdentityName: "ecs:ap-south-2:prod:api"},
	})
	if strings.Contains(ecsClause, "if(") || !strings.Contains(ecsClause, "workload_key IN") {
		t.Fatalf("expected direct ECS workload_key IN predicate without if(...), got %q", ecsClause)
	}
	if len(ecsArgs) != 1 {
		t.Fatalf("expected 1 named arg for ECS-only filter, got %d", len(ecsArgs))
	}

	mixedClause, mixedArgs := KeyFilterClause([]MonitoringKey{
		{SourceType: "ECS", IdentityName: "ecs:ap-south-2:prod:api"},
		{SourceType: "IAMRole", IdentityName: "arn:aws:iam::123456789012:role/app"},
		{SourceType: "EC2", IdentityName: "i-0123456789abcdef0"},
	})
	if strings.Contains(mixedClause, "if(") {
		t.Fatalf("KeyFilterClause must not wrap columns in if(...): %q", mixedClause)
	}
	if !strings.Contains(mixedClause, "workload_key IN") || !strings.Contains(mixedClause, "identity_name IN") {
		t.Fatalf("expected both workload_key IN and identity_name IN in mixed clause, got %q", mixedClause)
	}
	if len(mixedArgs) != 3 {
		t.Fatalf("expected 3 named args for mixed ECS + non-ECS filter, got %d", len(mixedArgs))
	}
}

func TestFactCompletenessAndProgressiveWindowMerge(t *testing.T) {
	tOlder := time.Date(2026, 10, 1, 12, 0, 0, 0, time.UTC)
	tNewer := time.Date(2026, 11, 26, 8, 0, 0, 0, time.UTC)

	ecsIncomplete := GenomeWorkloadFact{
		SourceType: "ECS",
		Key:        "ecs:ap-south-2:prod:svc",
		LastSeen:   &tNewer,
	}
	if factIsComplete(MonitoringKey{SourceType: "ECS", IdentityName: "ecs:ap-south-2:prod:svc"}, ecsIncomplete) {
		t.Fatal("ECS fact without TaskID must not be marked complete")
	}

	ecsOlderWithTask := GenomeWorkloadFact{
		SourceType:        "ECS",
		Key:               "ecs:ap-south-2:prod:svc",
		TaskID:            "0123456789abcdef",
		EventIdentityName: "arn:aws:iam::123456789012:role/svc-role",
		ClusterName:       "prod",
		ServiceName:       "svc",
		IdentityNames:     []string{"arn:aws:iam::123456789012:role/svc-role"},
		LastSeen:          &tOlder,
	}
	merged := mergeGenomeWorkloadFact(ecsIncomplete, ecsOlderWithTask)
	if merged.TaskID != "0123456789abcdef" {
		t.Fatalf("expected older archive pass to backfill TaskID, got %q", merged.TaskID)
	}
	if merged.LastSeen == nil || !merged.LastSeen.Equal(tNewer) {
		t.Fatalf("expected merged LastSeen to preserve newer timestamp %v, got %v", tNewer, merged.LastSeen)
	}
	if !factIsComplete(MonitoringKey{SourceType: "ECS", IdentityName: "ecs:ap-south-2:prod:svc"}, merged) {
		t.Fatal("expected merged ECS fact with TaskID to be complete")
	}

	ec2Key := MonitoringKey{SourceType: "EC2", IdentityName: "i-0abc123"}
	ec2NoARN := GenomeWorkloadFact{SourceType: "EC2", Key: "i-0abc123", LastSeen: &tNewer}
	if factIsComplete(ec2Key, ec2NoARN) {
		t.Fatal("EC2 non-ARN baseline without InstanceARN must not be marked complete")
	}
	ec2WithARN := mergeGenomeWorkloadFact(ec2NoARN, GenomeWorkloadFact{
		SourceType:  "EC2",
		Key:         "i-0abc123",
		InstanceARN: "arn:aws:ec2:ap-south-2:123456789012:instance/i-0abc123",
		LastSeen:    &tOlder,
	})
	if !factIsComplete(ec2Key, ec2WithARN) {
		t.Fatal("EC2 fact with InstanceARN must be marked complete")
	}
}

func TestMissingEventIDsDeduplicatesAndPreservesMissing(t *testing.T) {
	found := map[string]AlertRiskEvent{
		"ev-1": {EventID: "ev-1"},
	}
	missing := missingEventIDs([]string{"ev-1", "ev-2", "ev-2", " ", "ev-3"}, found)
	if len(missing) != 2 || missing[0] != "ev-2" || missing[1] != "ev-3" {
		t.Fatalf("unexpected missingEventIDs result: %+v", missing)
	}
}


