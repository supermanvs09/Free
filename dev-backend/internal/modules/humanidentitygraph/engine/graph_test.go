package engine

import (
	"context"
	"fmt"
	"os"
	"testing"
	"time"

	"github.com/neo4j/neo4j-go-driver/v5/neo4j"

	"nhi-backend-api/internal/platform/config"
	"nhi-backend-api/internal/platform/neo4jdb"
)

func TestBatches(t *testing.T) {
	for _, n := range []int{0, 1, 1000, 1001, 2500} {
		edges := make([]Edge, n)
		for i := range edges {
			edges[i].RuleID = i
		}
		next := 0
		for _, b := range batches(edges, 1000) {
			if len(b) == 0 || len(b) > 1000 {
				t.Fatalf("n=%d: batch of %d", n, len(b))
			}
			for _, e := range b {
				if e.RuleID != next {
					t.Fatalf("n=%d: got edge %d, want %d", n, e.RuleID, next)
				}
				next++
			}
		}
		if next != n {
			t.Fatalf("n=%d: batched %d edges", n, next)
		}
	}
}

func TestEdgeRows(t *testing.T) {
	at := time.Date(2026, 1, 2, 3, 4, 5, 0, time.UTC)
	e := Edge{
		RuleID: 6, RuleName: "ATTACHED_TO", Relationship: "ATTACHED_TO",
		SourceType: "IAMRole", SourceKey: "role:a", TargetType: "ManagedPolicy", TargetKey: "policy:p",
		SourceRecordID: "1", RunID: "run", FirstSeen: at, LastSeen: at,
		Evidence: `{"policy_arn":"arn:aws:iam::aws:policy/P","policy_name":"P","policy_document":{"Statement":{"Effect":"Allow","Action":"s3:*","Resource":"*"}}}`,
	}
	rows := edgeRows([]Edge{e})
	if len(rows) != 1 {
		t.Fatalf("rows = %d", len(rows))
	}
	row := rows[0]
	for key, want := range map[string]any{
		"sourceKey": "role:a", "targetKey": "policy:p", "edgeKey": edgeKey(e),
		"ruleId": 6, "sourceRecordId": "1", "runId": "run", "firstSeen": "2026-01-02T03:04:05Z",
	} {
		if row[key] != want {
			t.Errorf("%s = %v, want %v", key, row[key], want)
		}
	}
	if props := row["policyProperties"].(map[string]any); props["policyName"] != "P" {
		t.Errorf("policyProperties = %v", props)
	}
}

// Writes to and deletes every HiEntity in the Neo4j it is pointed at: use a
// throwaway one only.
//
//	NHI_HIGRAPH_TEST_NEO4J_URI=bolt://localhost:17687 \
//	NHI_HIGRAPH_TEST_NEO4J_PASSWORD=... go test ./internal/modules/humanidentitygraph/engine/
func TestWriteNeo4j(t *testing.T) {
	uri := os.Getenv("NHI_HIGRAPH_TEST_NEO4J_URI")
	if uri == "" {
		t.Skip("NHI_HIGRAPH_TEST_NEO4J_URI not set")
	}
	ctx := context.Background()
	c := testClient(t, uri)

	query := func(cypher string) []any {
		t.Helper()
		records, err := testQuery(ctx, c, cypher)
		if err != nil {
			t.Fatal(err)
		}
		if len(records) == 0 {
			return nil
		}
		return records[0].Values
	}
	query(`MATCH (n:HiEntity) DETACH DELETE n`)

	for range 2 { // safe to run again
		if err := c.EnsureSchema(ctx); err != nil {
			t.Fatal(err)
		}
	}

	const n = 2500 // more than two batches
	edges := func(at time.Time, runID string) []Edge {
		out := make([]Edge, n)
		for i := range out {
			out[i] = Edge{
				RuleID: 1, Relationship: "R", SourceType: "Human", SourceKey: "human:1",
				TargetType: "First", TargetKey: fmt.Sprintf("t:%d", i), SourceRecordID: fmt.Sprint(i),
				RunID: runID, FirstSeen: at, LastSeen: at, Tenant: "t1",
			}
		}
		// The same node written again in a later batch: the last type wins.
		out[n-1].TargetKey, out[n-1].TargetType = "t:0", "Last"
		return out
	}
	first := time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC)
	for i, runID := range []string{"one", "two"} {
		if err := c.Write(ctx, "t1", runID, edges(first.AddDate(0, 0, i), runID), nil); err != nil {
			t.Fatal(err)
		}
	}

	counts, err := c.Counts(ctx, "t1")
	if err != nil {
		t.Fatal(err)
	}
	// human:1 plus t:0..t:2498; every edge once.
	if counts["nodes"] != n || counts["relationships"] != n {
		t.Errorf("counts = %v, want %d nodes and %d relationships", counts, n, n)
	}
	got := query(`MATCH ()-[r:HI_RELATED]->() RETURN min(r.firstSeenAt), max(r.firstSeenAt), min(r.lastSeenAt), min(r.runId)`)
	want := []any{"2026-01-01T00:00:00Z", "2026-01-01T00:00:00Z", "2026-01-02T00:00:00Z", "two"}
	if fmt.Sprint(got) != fmt.Sprint(want) {
		t.Errorf("edge times = %v, want %v", got, want)
	}
	if got := query(`MATCH (t:HiEntity {key:'t:0'}) RETURN t.entityType`); got[0] != "Last" {
		t.Errorf("entityType = %v, want Last", got[0])
	}
}

// testClient connects to the throwaway Neo4j of the tests.
func testClient(t *testing.T, uri string) *GraphClient {
	t.Helper()
	db, err := neo4jdb.New(config.Neo4jConfig{URI: uri, User: "neo4j",
		Password: os.Getenv("NHI_HIGRAPH_TEST_NEO4J_PASSWORD"), Database: "neo4j"})
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = db.Close(context.Background()) })
	if err := db.Ping(context.Background()); err != nil {
		t.Fatal(err)
	}
	return NewGraphClient(db)
}

// testQuery runs one statement and returns its rows.
func testQuery(ctx context.Context, c *GraphClient, cypher string) ([]*neo4j.Record, error) {
	s := c.db.Session(ctx, neo4j.AccessModeWrite)
	defer s.Close(ctx)
	res, err := s.Run(ctx, cypher, nil)
	if err != nil {
		return nil, err
	}
	return res.Collect(ctx)
}
