package engine

import (
	"context"
	"fmt"
	"log/slog"
	"strings"
	"time"

	"nhi-backend-api/internal/platform/database"
)

// Engine runs the 36-rule registry against one tenant schema and, unless
// dryRun, writes the resulting edges into Neo4j.
type Engine struct {
	repo   *Repo
	neo    *GraphClient // nil when dryRun (or Neo4j not configured)
	dryRun bool
}

func NewEngine(repo *Repo, neo *GraphClient, dryRun bool) *Engine {
	return &Engine{repo: repo, neo: neo, dryRun: dryRun}
}

// RuleResult is one rule's execution outcome within a run.
type RuleResult struct {
	RuleID         int    `json:"rule_id"`
	RuleName       string `json:"rule_name"`
	RegistryStatus string `json:"registry_status"`
	SourceRows     int    `json:"source_rows"`
	GeneratedEdges int    `json:"generated_edges"`
	InvalidRows    int    `json:"invalid_rows"`
	Status         string `json:"status"`
	Error          string `json:"error,omitempty"`
}

// RunResult is the outcome of one sync run, returned by POST
// /human-identity-graph/sync.
type RunResult struct {
	RunID          string            `json:"run_id"`
	Schema         string            `json:"schema"`
	DryRun         bool              `json:"dry_run"`
	TotalRules     int               `json:"total_rules"`
	CandidateEdges int               `json:"candidate_edges"`
	SyncEdges      int               `json:"sync_edges"`
	GraphCounts    map[string]int64  `json:"graph_counts,omitempty"`
	Rules          []RuleResult      `json:"rules"`
	// Meta says which accounts the synced edges belong to. CandidateEdges and
	// Rules still describe the whole tenant: every rule runs whatever the accounts.
	Meta RunMeta `json:"meta"`
}

// Run executes every rule in the registry against schema. READY rules'
// edges are collected for Neo4j sync; SOURCE_GAP rules run exploratively (to
// report data availability) but never contribute edges to the sync set.
//
// With accountIDs, only the edges of those AWS accounts are written and only
// their stale edges removed (see scopeEdges); the rules still read the whole
// tenant. No accountIDs syncs every account.
func (e *Engine) Run(ctx context.Context, schema string, accountIDs []string) (*RunResult, error) {
	if err := ValidateSchema(schema); err != nil {
		return nil, err
	}

	// The account of a person comes from human_identities; a tenant without
	// that table has no people, so their edges simply have no account.
	humanAccounts := map[string]string{}
	people, err := e.repo.ListHumans(ctx, schema, nil)
	if err != nil && !database.IsMissingTable(err) {
		return nil, fmt.Errorf("list humans: %w", err)
	}
	for _, p := range people {
		humanAccounts[p.ID] = p.AccountID
	}

	started := time.Now().UTC()
	runID := fmt.Sprintf("hi-graph-%s-%d", schema, started.UnixNano())
	rules := Registry(schema)

	result := &RunResult{
		RunID:      runID,
		Schema:     schema,
		DryRun:     e.dryRun,
		TotalRules: len(rules),
		Rules:      make([]RuleResult, 0, len(rules)),
	}

	var syncEdges []Edge
	edgeKeys := map[string]bool{}

	// Rules whose result is incomplete this run: their stored edges are kept.
	var keepRules []int

	for _, rule := range rules {
		rr := RuleResult{RuleID: rule.ID, RuleName: rule.Name, RegistryStatus: rule.Status}

		if strings.TrimSpace(rule.SQL) == "" {
			rr.Status = "NO_SQL"
			result.Rules = append(result.Rules, rr)
			continue
		}

		rows, err := e.repo.Query(ctx, rule.SQL)
		if err != nil {
			rr.Status = "ERROR"
			rr.Error = err.Error()
			keepRules = append(keepRules, rule.ID)
			slog.Warn("human identity graph: rule failed", "rule_id", rule.ID, "rule_name", rule.Name, "err", err)
			result.Rules = append(result.Rules, rr)
			continue
		}
		rr.SourceRows = len(rows)

		if len(rows) == 0 {
			rr.Status = "NO_DATA"
			result.Rules = append(result.Rules, rr)
			continue
		}

		for _, row := range rows {
			row = normalizeRow(row)
			if strings.TrimSpace(row.SrcKey) == "" || strings.TrimSpace(row.TgtKey) == "" ||
				strings.TrimSpace(row.SrcType) == "" || strings.TrimSpace(row.TgtType) == "" {
				rr.InvalidRows++
				continue
			}

			edge := Edge{
				RuleID: rule.ID, RuleName: rule.Name, Relationship: rule.Relationship,
				SourceType: row.SrcType, SourceKey: row.SrcKey,
				TargetType: row.TgtType, TargetKey: row.TgtKey,
				SourceRecordID: row.SourceRecordID, Evidence: row.EvidenceJSON,
				EvidenceType: "configured_or_collected", Origin: "DERIVED",
				RunID: runID, FirstSeen: started, LastSeen: started,
				Tenant: schema,
			}
			edge.AccountID = edgeAccount(edge, humanAccounts)

			key := fmt.Sprintf("%d|%s|%s", rule.ID, row.SrcKey, row.TgtKey)
			if !edgeKeys[key] {
				edgeKeys[key] = true
			}

			result.CandidateEdges++
			rr.GeneratedEdges++

			if rule.Status == "READY" {
				syncEdges = append(syncEdges, edge)
			}
		}

		if rr.InvalidRows > 0 {
			keepRules = append(keepRules, rule.ID)
		}

		switch {
		case rr.InvalidRows > 0:
			rr.Status = "DATA_VALIDATION_FAILED"
		case rr.GeneratedEdges == 0:
			rr.Status = "NO_VALID_EDGES"
		default:
			rr.Status = "DATA_AVAILABLE"
		}
		result.Rules = append(result.Rules, rr)
	}

	syncEdges = scopeEdges(syncEdges, accountIDs)
	result.SyncEdges = len(syncEdges)
	result.Meta = newRunMeta(syncEdges, accountIDs)

	slog.Info("human identity graph: run complete", "run_id", runID, "schema", schema,
		"dry_run", e.dryRun, "candidate_edges", result.CandidateEdges, "sync_edges", result.SyncEdges)

	if e.dryRun {
		return result, nil
	}
	if e.neo == nil {
		return nil, fmt.Errorf("human identity graph: Neo4j is not configured but NHI_HIGRAPH_DRY_RUN=false")
	}

	if err := e.neo.WriteScoped(ctx, schema, runID, syncEdges, keepRules, accountIDs); err != nil {
		return nil, fmt.Errorf("human identity graph: Neo4j sync: %w", err)
	}

	counts, err := e.neo.Counts(ctx, schema)
	if err != nil {
		return nil, fmt.Errorf("human identity graph: Neo4j counts: %w", err)
	}
	result.GraphCounts = counts

	return result, nil
}
