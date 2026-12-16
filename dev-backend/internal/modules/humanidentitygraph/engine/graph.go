package engine

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"strings"
	"sync"
	"time"

	"github.com/neo4j/neo4j-go-driver/v5/neo4j"

	"nhi-backend-api/internal/platform/neo4jdb"
)

// Edge is one relationship produced by a rule, ready to be written to Neo4j.
type Edge struct {
	RuleID                                                                                                       int
	RuleName, Relationship, SourceType, SourceKey, TargetType, TargetKey, SourceTable, SourceRecordID, Evidence string
	EvidenceType, Origin, RunID                                                                                 string
	Tenant                                                                                                      string // the tenant schema the edge came from
	AccountID                                                                                                   string // the AWS account the edge belongs to; "" when none can be worked out
	FirstSeen, LastSeen                                                                                         time.Time
}

// GraphClient writes the correlation graph into Neo4j and serves read-only
// subgraph traversals, on the backend's shared connection. Its data is labelled
// HiEntity / HI_RELATED (docs/neo4j-shared.md).
type GraphClient struct {
	db *neo4jdb.Client
	// schemaReady is set once the constraint exists; until then every write tries
	// again.
	schemaMu    sync.Mutex
	schemaReady bool
}

// NewGraphClient returns nil when Neo4j is not configured. It does not connect:
// an unreachable Neo4j is reported by the request that needs it.
func NewGraphClient(db *neo4jdb.Client) *GraphClient {
	if db == nil {
		return nil
	}
	return &GraphClient{db: db}
}

func edgeKey(e Edge) string {
	b := []byte(fmt.Sprintf(
		"%d|%s|%s|%s|%s|%s",
		e.RuleID, e.SourceKey, e.TargetKey, e.SourceTable, e.SourceRecordID, e.Relationship,
	))
	h := sha256.Sum256(b)
	return hex.EncodeToString(h[:])
}

// ── Managed policy enrichment ────────────────────────────────────────────────

type policyEvidence struct {
	PolicyType     string          `json:"policy_type"`
	PolicyARN      string          `json:"policy_arn"`
	PolicyName     string          `json:"policy_name"`
	PolicyDocument json.RawMessage `json:"policy_document"`
}

type managedPolicyDocument struct {
	Version   string          `json:"Version"`
	Statement json.RawMessage `json:"Statement"`
}

type managedPolicyStatement struct {
	Sid         string          `json:"Sid"`
	Effect      string          `json:"Effect"`
	Action      json.RawMessage `json:"Action"`
	NotAction   json.RawMessage `json:"NotAction"`
	Resource    json.RawMessage `json:"Resource"`
	NotResource json.RawMessage `json:"NotResource"`
	Condition   json.RawMessage `json:"Condition"`
}

// parseJSONValue handles JSON values that may themselves be JSON strings.
func parseJSONValue(raw json.RawMessage) json.RawMessage {
	if len(raw) == 0 {
		return nil
	}
	var decoded string
	if err := json.Unmarshal(raw, &decoded); err == nil {
		return json.RawMessage(decoded)
	}
	return raw
}

// normalizeIAMValues converts IAM string or array values into []string.
func normalizeIAMValues(raw json.RawMessage) []string {
	raw = parseJSONValue(raw)
	if len(raw) == 0 {
		return nil
	}
	var single string
	if err := json.Unmarshal(raw, &single); err == nil {
		if strings.TrimSpace(single) == "" {
			return nil
		}
		return []string{single}
	}
	var multiple []string
	if err := json.Unmarshal(raw, &multiple); err == nil {
		result := make([]string, 0, len(multiple))
		for _, value := range multiple {
			if strings.TrimSpace(value) != "" {
				result = append(result, value)
			}
		}
		return result
	}
	return nil
}

func uniqueStrings(values []string) []string {
	seen := make(map[string]struct{})
	result := make([]string, 0, len(values))
	for _, value := range values {
		value = strings.TrimSpace(value)
		if value == "" {
			continue
		}
		if _, exists := seen[value]; exists {
			continue
		}
		seen[value] = struct{}{}
		result = append(result, value)
	}
	return result
}

func policyAccountID(policyARN string) string {
	parts := strings.Split(policyARN, ":")
	if len(parts) < 6 {
		return ""
	}
	return parts[4]
}

// policyManagedType determines whether the policy is AWS-managed or
// customer-managed based on the policy ARN.
func policyManagedType(policyARN string) string {
	accountID := policyAccountID(policyARN)
	if accountID == "aws" {
		return "AWS-managed"
	}
	return "Customer-managed"
}

func extractServiceName(action string) string {
	action = strings.TrimSpace(action)
	if action == "*" {
		return "*"
	}
	parts := strings.SplitN(action, ":", 2)
	if len(parts) != 2 {
		return ""
	}
	return strings.TrimSpace(parts[0])
}

func countWildcards(values []string) int {
	count := 0
	for _, value := range values {
		if strings.Contains(value, "*") {
			count++
		}
	}
	return count
}

// buildManagedPolicyProperties builds the Neo4j node properties for a
// ManagedPolicy target, derived from the edge's evidence JSON.
func buildManagedPolicyProperties(e Edge) map[string]any {
	if e.TargetType != "ManagedPolicy" {
		return map[string]any{}
	}
	if strings.TrimSpace(e.Evidence) == "" {
		return map[string]any{}
	}

	var evidence policyEvidence
	if err := json.Unmarshal([]byte(e.Evidence), &evidence); err != nil {
		return map[string]any{}
	}

	policyARN := strings.TrimSpace(evidence.PolicyARN)
	policyName := strings.TrimSpace(evidence.PolicyName)
	documentRaw := parseJSONValue(evidence.PolicyDocument)

	if policyARN == "" || len(documentRaw) == 0 {
		return map[string]any{}
	}

	var document managedPolicyDocument
	if err := json.Unmarshal(documentRaw, &document); err != nil {
		return map[string]any{}
	}

	var statements []managedPolicyStatement
	if err := json.Unmarshal(document.Statement, &statements); err != nil {
		var single managedPolicyStatement
		if err := json.Unmarshal(document.Statement, &single); err == nil {
			statements = []managedPolicyStatement{single}
		}
	}

	var (
		actions, notActions, resources, notResources, serviceNames []string
		allowCount, denyCount                                       int
		actionEntries, notActionEntries                              int
		resourceEntries, notResourceEntries                          int
		conditionCount                                               int
	)

	for _, statement := range statements {
		effect := strings.ToUpper(strings.TrimSpace(statement.Effect))
		switch effect {
		case "ALLOW":
			allowCount++
		case "DENY":
			denyCount++
		}

		statementActions := normalizeIAMValues(statement.Action)
		statementNotActions := normalizeIAMValues(statement.NotAction)
		statementResources := normalizeIAMValues(statement.Resource)
		statementNotResources := normalizeIAMValues(statement.NotResource)

		actions = append(actions, statementActions...)
		notActions = append(notActions, statementNotActions...)
		resources = append(resources, statementResources...)
		notResources = append(notResources, statementNotResources...)

		actionEntries += len(statementActions)
		notActionEntries += len(statementNotActions)
		resourceEntries += len(statementResources)
		notResourceEntries += len(statementNotResources)

		if len(statement.Condition) > 0 && string(statement.Condition) != "null" && string(statement.Condition) != "{}" {
			conditionCount++
		}

		for _, action := range statementActions {
			if service := extractServiceName(action); service != "" {
				serviceNames = append(serviceNames, service)
			}
		}
		for _, action := range statementNotActions {
			if service := extractServiceName(action); service != "" {
				serviceNames = append(serviceNames, service)
			}
		}
	}

	actions = uniqueStrings(actions)
	notActions = uniqueStrings(notActions)
	resources = uniqueStrings(resources)
	notResources = uniqueStrings(notResources)
	serviceNames = uniqueStrings(serviceNames)

	wildcardActionCount := countWildcards(actions)
	wildcardResourceCount := countWildcards(resources)
	policyDocumentJSON := string(documentRaw)

	return map[string]any{
		"policyArn":              policyARN,
		"policyName":             policyName,
		"policyType":             policyManagedType(policyARN),
		"policyAttachmentType":   evidence.PolicyType,
		"policyAccountId":        policyAccountID(policyARN),
		"policyDocument":         policyDocumentJSON,
		"policyDocumentVersion":  document.Version,
		"statementCount":         len(statements),
		"allowStatementCount":    allowCount,
		"denyStatementCount":     denyCount,
		"actionEntryCount":       actionEntries,
		"notActionEntryCount":    notActionEntries,
		"resourceEntryCount":     resourceEntries,
		"notResourceEntryCount":  notResourceEntries,
		"actions":                actions,
		"notActions":             notActions,
		"resources":              resources,
		"notResources":           notResources,
		"serviceNames":           serviceNames,
		"serviceCount":           len(serviceNames),
		"wildcardActionCount":    wildcardActionCount,
		"wildcardResourceCount":  wildcardResourceCount,
		"conditionCount":         conditionCount,
		"hasWildcardAction":      wildcardActionCount > 0,
		"hasWildcardResource":    wildcardResourceCount > 0,
		"hasConditions":          conditionCount > 0,
		"lastEnrichedAt":         time.Now().UTC().Format(time.RFC3339),
		"policyDetailSource":     "edge_evidence",
		"policyDetailEnrichmentStatus": "ENRICHED",
	}
}

// EnsureSchema creates the uniqueness constraint on HiEntity.key. Its index
// is what lets every MERGE in Write find a node without scanning all of them.
// Safe to run again.
func (c *GraphClient) EnsureSchema(ctx context.Context) error {
	c.schemaMu.Lock()
	defer c.schemaMu.Unlock()
	if c.schemaReady {
		return nil
	}
	session := c.db.Session(ctx, neo4j.AccessModeWrite)
	defer session.Close(ctx)

	res, err := session.Run(ctx, `CREATE CONSTRAINT hi_entity_key IF NOT EXISTS
		FOR (n:HiEntity) REQUIRE n.key IS UNIQUE`, nil)
	if err != nil {
		return err
	}
	if _, err = res.Consume(ctx); err != nil {
		return err
	}
	c.schemaReady = true
	return nil
}

// writeBatchSize is how many edges one Cypher statement carries.
const writeBatchSize = 1000

const writeEdgesCypher = `
	UNWIND $rows AS row

	MERGE (s:HiEntity {key:row.sourceKey})
	SET s.entityType=row.sourceType,
	    s.updatedAt=datetime()

	MERGE (t:HiEntity {key:row.targetKey})
	SET t.entityType=row.targetType,
	    t.updatedAt=datetime()

	SET t += row.policyProperties

	MERGE (s)-[r:HI_RELATED {edgeKey:row.edgeKey, tenant:row.tenant}]->(t)
	SET r.relationshipType=row.relationship,
	    r.ruleId=row.ruleId,
	    r.ruleName=row.ruleName,
	    r.evidenceType=row.evidenceType,
	    r.origin=row.origin,
	    r.sourceTable=row.sourceTable,
	    r.sourceRecordId=row.sourceRecordId,
	    r.evidence=row.evidence,
	    r.runId=row.runId,
	    r.accountId=row.accountId,
	    r.firstSeenAt=coalesce(r.firstSeenAt,row.firstSeen),
	    r.lastSeenAt=row.lastSeen,
	    r.confidence=coalesce(r.confidence,1.0),
	    r.updatedAt=datetime()
`

// edgeRows turns edges into the parameters of writeEdgesCypher, in order.
func edgeRows(edges []Edge) []map[string]any {
	rows := make([]map[string]any, 0, len(edges))
	for _, e := range edges {
		rows = append(rows, map[string]any{
			"sourceKey":        e.SourceKey,
			"sourceType":       e.SourceType,
			"targetKey":        e.TargetKey,
			"targetType":       e.TargetType,
			"edgeKey":          edgeKey(e),
			"tenant":           e.Tenant,
			"accountId":        e.AccountID,
			"relationship":     e.Relationship,
			"ruleId":           e.RuleID,
			"ruleName":         e.RuleName,
			"evidenceType":     e.EvidenceType,
			"origin":           e.Origin,
			"sourceTable":      e.SourceTable,
			"sourceRecordId":   e.SourceRecordID,
			"evidence":         e.Evidence,
			"runId":            e.RunID,
			"firstSeen":        e.FirstSeen.Format(time.RFC3339),
			"lastSeen":         e.LastSeen.Format(time.RFC3339),
			"policyProperties": buildManagedPolicyProperties(e),
		})
	}
	return rows
}

// batches splits edges into consecutive slices of at most size, keeping their
// order (the last write of a node decides its entityType).
func batches(edges []Edge, size int) [][]Edge {
	var out [][]Edge
	for start := 0; start < len(edges); start += size {
		out = append(out, edges[start:min(start+size, len(edges))])
	}
	return out
}

// Stale edges are the tenant's edges that this run did not write again.
const deleteStaleCypher = `
	MATCH (:HiEntity)-[r:HI_RELATED {tenant:$tenant}]->(:HiEntity)
	WHERE r.runId <> $runId AND NOT r.ruleId IN $keepRules
	DELETE r
`

// A scoped sync removes only stale edges of its own accounts. Edges written
// before accounts were stored have none, so only a full sync removes those.
const deleteStaleScopedCypher = `
	MATCH (:HiEntity)-[r:HI_RELATED {tenant:$tenant}]->(:HiEntity)
	WHERE r.runId <> $runId AND NOT r.ruleId IN $keepRules AND r.accountId IN $accounts
	DELETE r
`

const deleteOrphansCypher =`MATCH (n:HiEntity) WHERE NOT (n)--() DELETE n`

// Write makes the tenant's stored edges match this run: it upserts every edge
// (and its endpoint nodes), then removes the tenant's edges from earlier runs,
// except those of keepRules (rules that could not be read completely). It all
// happens in one transaction, so a failed write changes nothing.
func (c *GraphClient) Write(ctx context.Context, tenant, runID string, edges []Edge, keepRules []int) error {
	return c.WriteScoped(ctx, tenant, runID, edges, keepRules, nil)
}

// WriteScoped is Write for the AWS accounts given: stale edges are removed only
// when they belong to those accounts, so the other accounts' edges stay as they
// are. No accounts means the whole tenant, exactly as Write.
func (c *GraphClient) WriteScoped(ctx context.Context, tenant, runID string, edges []Edge, keepRules []int, accounts []string) error {
	// Without the constraint a MERGE scans every node and may create duplicates.
	if err := c.EnsureSchema(ctx); err != nil {
		return fmt.Errorf("neo4j schema: %w", err)
	}
	session := c.db.Session(ctx, neo4j.AccessModeWrite)
	defer session.Close(ctx)

	if keepRules == nil {
		keepRules = []int{} // a null list would match nothing
	}

	_, err := session.ExecuteWrite(ctx, func(tx neo4j.ManagedTransaction) (any, error) {
		run := func(cypher string, params map[string]any) error {
			res, err := tx.Run(ctx, cypher, params)
			if err != nil {
				return err
			}
			_, err = res.Consume(ctx)
			return err
		}
		for _, batch := range batches(edges, writeBatchSize) {
			if err := run(writeEdgesCypher, map[string]any{"rows": edgeRows(batch)}); err != nil {
				return nil, err
			}
		}
		stale, params := deleteStaleCypher, map[string]any{"tenant": tenant, "runId": runID, "keepRules": keepRules}
		if len(accounts) > 0 {
			stale, params["accounts"] = deleteStaleScopedCypher, anyStrings(accounts)
		}
		if err := run(stale, params); err != nil {
			return nil, err
		}
		return nil, run(deleteOrphansCypher, nil)
	})

	return err
}

// anyStrings converts a string list for a Neo4j parameter.
func anyStrings(in []string) []any {
	out := make([]any, len(in))
	for i, s := range in {
		out[i] = s
	}
	return out
}

// Counts returns the tenant's node and relationship counts in the graph.
func (c *GraphClient) Counts(ctx context.Context, tenant string) (map[string]int64, error) {
	s := c.db.Session(ctx, neo4j.AccessModeWrite)
	defer s.Close(ctx)

	res, err := s.Run(ctx, `
		MATCH (a:HiEntity)-[r:HI_RELATED {tenant:$tenant}]->(b:HiEntity)
		UNWIND [a, b] AS n
		RETURN count(DISTINCT n) AS nodes, count(DISTINCT r) AS relationships`,
		map[string]any{"tenant": tenant})
	if err != nil {
		return nil, err
	}
	rec, err := res.Single(ctx)
	if err != nil {
		return nil, err
	}
	nodes, _ := rec.Get("nodes")
	relationships, _ := rec.Get("relationships")

	return map[string]int64{
		"nodes":         nodes.(int64),
		"relationships": relationships.(int64),
	}, nil
}

// ── Subgraph (read-only traversal) ───────────────────────────────────────────

type SubgraphNode struct {
	Key        string `json:"key"`
	EntityType string `json:"entityType"`
}

type SubgraphEdge struct {
	SourceKey        string `json:"sourceKey"`
	SourceType       string `json:"sourceType"`
	TargetKey        string `json:"targetKey"`
	TargetType       string `json:"targetType"`
	RelationshipType string `json:"relationshipType"`
	RuleName         string `json:"ruleName"`
	Evidence         string `json:"evidence"`
}

type Subgraph struct {
	Nodes []SubgraphNode `json:"nodes"`
	Edges []SubgraphEdge `json:"edges"`
}

// Subgraph traverses outward from the HiEntity whose key is rootKey, up to
// maxHops HI_RELATED hops of the tenant's edges, following edge direction only,
// and returns every distinct node and edge touched. It never steps onto another
// person, so their access is not shown as this person's.
//
// It expands one hop at a time and visits each node once: listing every path
// instead grows very fast once roles, users and findings are interconnected.
func (c *GraphClient) Subgraph(ctx context.Context, tenant, rootKey string, maxHops int) (*Subgraph, error) {
	if maxHops < 1 {
		maxHops = 1
	}

	s := c.db.Session(ctx, neo4j.AccessModeRead)
	defer s.Close(ctx)

	query := func(cypher string, params map[string]any) ([]*neo4j.Record, error) {
		res, err := s.Run(ctx, cypher, params)
		if err != nil {
			return nil, err
		}
		return res.Collect(ctx)
	}
	text := func(rec *neo4j.Record, name string) string {
		v, _ := rec.Get(name)
		s, _ := v.(string)
		return s
	}

	nodes := map[string]SubgraphNode{}
	seenEdges := map[string]bool{}
	out := &Subgraph{}

	roots, err := query(`MATCH (root:HiEntity {key:$key}) RETURN root.entityType AS type`,
		map[string]any{"key": rootKey})
	if err != nil {
		return nil, err
	}

	var frontier []string
	if len(roots) > 0 {
		nodes[rootKey] = SubgraphNode{Key: rootKey, EntityType: text(roots[0], "type")}
		frontier = []string{rootKey}
	}

	for hop := 0; hop < maxHops && len(frontier) > 0; hop++ {
		records, err := query(`
			MATCH (a:HiEntity)-[r:HI_RELATED]->(b:HiEntity)
			WHERE a.key IN $keys AND r.tenant = $tenant
			  AND (b.entityType <> 'Human' OR b.key = $root)
			RETURN a.key AS srcKey, a.entityType AS srcType,
				b.key AS tgtKey, b.entityType AS tgtType,
				r.relationshipType AS relationshipType, r.ruleName AS ruleName, r.evidence AS evidence`,
			map[string]any{"keys": frontier, "tenant": tenant, "root": rootKey})
		if err != nil {
			return nil, err
		}

		var next []string
		for _, rec := range records {
			sk, tk := text(rec, "srcKey"), text(rec, "tgtKey")
			st, tt := text(rec, "srcType"), text(rec, "tgtType")
			rt, rn := text(rec, "relationshipType"), text(rec, "ruleName")

			if _, ok := nodes[sk]; !ok {
				nodes[sk] = SubgraphNode{Key: sk, EntityType: st}
			}
			if _, ok := nodes[tk]; !ok {
				nodes[tk] = SubgraphNode{Key: tk, EntityType: tt}
				next = append(next, tk)
			}

			dedupeKey := sk + "|" + tk + "|" + rt + "|" + rn
			if seenEdges[dedupeKey] {
				continue
			}
			seenEdges[dedupeKey] = true

			out.Edges = append(out.Edges, SubgraphEdge{
				SourceKey: sk, SourceType: st, TargetKey: tk, TargetType: tt,
				RelationshipType: rt, RuleName: rn, Evidence: text(rec, "evidence"),
			})
		}
		frontier = next
	}

	for _, n := range nodes {
		out.Nodes = append(out.Nodes, n)
	}

	sg := collapseSessions(out, rootKey)
	sg = dropAccountInventory(sg)
	sg = pruneOrphanNodes(sg, rootKey)
	return sg, nil
}

// dropAccountInventory removes CONTAINS_RESOURCE edges (rule 17: AWSAccount
// -CONTAINS-> Resource), which is account-wide inventory with no join to any
// identity, role, or policy. Real per-identity access is represented
// separately by CAN_ACCESS and ACCESSES, which this does not touch.
func dropAccountInventory(sg *Subgraph) *Subgraph {
	edges := make([]SubgraphEdge, 0, len(sg.Edges))
	for _, e := range sg.Edges {
		if e.SourceType == "AWSAccount" && e.TargetType == "Resource" && e.RelationshipType == "CONTAINS" {
			continue
		}
		edges = append(edges, e)
	}
	return &Subgraph{Nodes: sg.Nodes, Edges: edges}
}

// pruneOrphanNodes keeps only nodes actually reachable from rootKey by
// following edges outward (BFS), and only edges between two kept nodes.
func pruneOrphanNodes(sg *Subgraph, rootKey string) *Subgraph {
	byKey := make(map[string]SubgraphNode, len(sg.Nodes))
	for _, n := range sg.Nodes {
		byKey[n.Key] = n
	}

	adj := make(map[string][]string, len(sg.Nodes))
	for _, e := range sg.Edges {
		adj[e.SourceKey] = append(adj[e.SourceKey], e.TargetKey)
	}

	reachable := map[string]bool{rootKey: true}
	queue := []string{rootKey}
	for len(queue) > 0 {
		k := queue[0]
		queue = queue[1:]
		for _, next := range adj[k] {
			if !reachable[next] {
				reachable[next] = true
				queue = append(queue, next)
			}
		}
	}

	nodes := make([]SubgraphNode, 0, len(reachable))
	for k := range reachable {
		if n, ok := byKey[k]; ok {
			nodes = append(nodes, n)
		}
	}

	edges := make([]SubgraphEdge, 0, len(sg.Edges))
	for _, e := range sg.Edges {
		if reachable[e.SourceKey] && reachable[e.TargetKey] {
			edges = append(edges, e)
		}
	}

	return &Subgraph{Nodes: nodes, Edges: edges}
}

// collapseSessions removes Session nodes from a human-rooted subgraph,
// replacing the role assumption of any session the root person initiated (Session -ASSUMES-> IAMRole) with a
// direct Human -ASSUMES-> IAMRole edge from the root, for a readable subgraph
// (otherwise one node per login session, often dozens per person).
func collapseSessions(sg *Subgraph, rootKey string) *Subgraph {
	own := map[string]bool{}
	for _, e := range sg.Edges {
		if e.SourceKey == rootKey && e.RelationshipType == "INITIATES" {
			own[e.TargetKey] = true
		}
	}

	assumedRoles := map[string]SubgraphEdge{}

	edges := make([]SubgraphEdge, 0, len(sg.Edges))
	for _, e := range sg.Edges {
		if own[e.SourceKey] && e.RelationshipType == "ASSUMES" {
			if _, ok := assumedRoles[e.TargetKey]; !ok {
				assumedRoles[e.TargetKey] = SubgraphEdge{
					SourceKey: rootKey, SourceType: "Human",
					TargetKey: e.TargetKey, TargetType: e.TargetType,
					RelationshipType: "ASSUMES",
					RuleName:         "ASSUMES (via session, collapsed)",
					Evidence:         e.Evidence,
				}
			}
		}
		if e.SourceType == "Session" || e.TargetType == "Session" {
			continue
		}
		edges = append(edges, e)
	}
	for _, e := range assumedRoles {
		edges = append(edges, e)
	}

	nodes := make([]SubgraphNode, 0, len(sg.Nodes))
	for _, n := range sg.Nodes {
		if n.EntityType == "Session" {
			continue
		}
		nodes = append(nodes, n)
	}

	return &Subgraph{Nodes: nodes, Edges: edges}
}
