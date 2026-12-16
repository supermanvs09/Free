package engine

import (
	"context"
	"fmt"
	"os"
	"testing"

	"github.com/neo4j/neo4j-go-driver/v5/neo4j"

	"nhi-backend-api/internal/platform/config"
	"nhi-backend-api/internal/platform/neo4jdb"
)

// The access graph shares its Neo4j database with the human identity graph
// (docs/neo4j-shared.md). Building and cleaning up one tenant's access graph must
// leave the other graph exactly as it was, even for the same tenant name and ARN.
//
// Writes to the Neo4j it is pointed at: use a throwaway one.
//
//	NHI_TEST_NEO4J_URI=bolt://127.0.0.1:17687 NHI_TEST_NEO4J_PASSWORD=... \
//	go test ./internal/modules/correlation/engine/ -run SharedNeo4j -v
func TestAccessGraphSharedNeo4j(t *testing.T) {
	uri := os.Getenv("NHI_TEST_NEO4J_URI")
	if uri == "" {
		t.Skip("NHI_TEST_NEO4J_URI not set")
	}
	cfg := config.Neo4jConfig{URI: uri, User: os.Getenv("NHI_TEST_NEO4J_USER"),
		Password: os.Getenv("NHI_TEST_NEO4J_PASSWORD"), Database: os.Getenv("NHI_TEST_NEO4J_DATABASE")}
	if cfg.User == "" {
		cfg.User = "neo4j"
	}
	if cfg.Database == "" {
		cfg.Database = "neo4j"
	}
	client, err := neo4jdb.New(cfg)
	if err != nil {
		t.Fatal(err)
	}
	ctx := context.Background()
	t.Cleanup(func() { _ = client.Close(ctx) })

	const tenant = "zz_isolation"
	const alice = "arn:aws:iam::111111111111:user/zz-alice"
	const role = "arn:aws:iam::111111111111:role/zz-dev"
	const old = "arn:aws:iam::111111111111:role/zz-old"

	run := func(q string) string {
		t.Helper()
		s := client.Session(ctx, neo4j.AccessModeWrite)
		defer s.Close(ctx)
		res, err := s.Run(ctx, q, map[string]any{"t": tenant, "arn": role})
		if err != nil {
			t.Fatalf("%v\n%s", err, q)
		}
		records, err := res.Collect(ctx)
		if err != nil {
			t.Fatalf("%v\n%s", err, q)
		}
		out := ""
		for _, r := range records {
			out += fmt.Sprintln(r.Values...)
		}
		return out
	}
	reset := func() {
		run(`MATCH (n) WHERE (n:NhiNode OR n:NhiGraphVersion) AND n.tenant = $t DETACH DELETE n`)
		run(`MATCH (n:HiEntity) WHERE n.zzIsolation DETACH DELETE n`)
	}
	reset()
	t.Cleanup(reset)

	// The other graph, made as easy to hit by mistake as it can be: same tenant,
	// same ARN, a foreign scan_id, and a node with no relationships.
	run(`CREATE (a:HiEntity {key: 'zz-iso:a', tenant: $t, arn: $arn, scan_id: 'foreign', zzIsolation: true}),
	            (b:HiEntity {key: 'zz-iso:b', tenant: $t, scan_id: 'foreign', zzIsolation: true}),
	            (:HiEntity {key: 'zz-iso:alone', tenant: $t, scan_id: 'foreign', zzIsolation: true}),
	            (a)-[:HI_RELATED {tenant: $t, scan_id: 'foreign'}]->(b)`)
	snapshot := func() string {
		t.Helper()
		return run(`MATCH (n:HiEntity) WHERE n.zzIsolation
			OPTIONAL MATCH (n)-[r]-(m)
			RETURN labels(n), properties(n), type(r), properties(r), properties(m)
			ORDER BY n.key, m.key`)
	}
	before := snapshot()

	f := NewFactGraph(client)
	for i := 0; i < 2; i++ { // safe to run again
		f.schemaReady = false
		if err := f.ensureSchema(ctx); err != nil {
			t.Fatal(err)
		}
	}
	build := func(id string, targets ...string) {
		t.Helper()
		w := newFGWriter(ctx, f, tenant, id)
		for _, to := range targets {
			if err := w.edge(fgEdge{From: alice, To: to, Rel: "CAN_ASSUME", Src: "trust"}); err != nil {
				t.Fatal(err)
			}
		}
		if err := w.publish("zz-scan"); err != nil {
			t.Fatal(err)
		}
		w.cleanup()
	}
	build("one", role, old)
	build("two", role) // its cleanup removes the first version

	if got := run(`MATCH (n:NhiNode {tenant: $t}) RETURN n.arn ORDER BY n.arn`); got != fmt.Sprintln(role)+fmt.Sprintln(alice) {
		t.Errorf("the second build replaces the first: %q", got)
	}
	if got := snapshot(); got != before {
		t.Errorf("the other graph changed:\nbefore:\n%s\nafter:\n%s", before, got)
	}

	// Reads work on this server and see only the access graph.
	res, err := f.Expand(ctx, tenant, alice, ExpandOptions{}, nil)
	if err != nil {
		t.Fatal(err)
	}
	if !res.Found || len(res.Edges) != 1 || len(res.Nodes) != 1 || res.Nodes[0].ARN != role {
		t.Errorf("expand: %+v", res)
	}
	impact, err := f.Impact(ctx, tenant, alice, 3, 100, nil)
	if err != nil {
		t.Fatal(err)
	}
	if impact == nil || impact.Totals.Identities != 1 {
		t.Errorf("impact: %+v", impact)
	}
}
