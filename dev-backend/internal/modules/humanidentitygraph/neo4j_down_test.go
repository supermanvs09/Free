package humanidentitygraph

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"

	"nhi-backend-api/internal/modules/humanidentitygraph/engine"
	"nhi-backend-api/internal/platform/config"
	"nhi-backend-api/internal/platform/neo4jdb"
)

// With Neo4j down the feature still starts, and requests that need the graph
// answer 503. Nothing listens on the address used here.
func TestNeo4jDown(t *testing.T) {
	db, err := neo4jdb.New(config.Neo4jConfig{URI: "bolt://127.0.0.1:1", User: "neo4j", Password: "unused-password", Database: "neo4j"})
	if err != nil {
		t.Fatal(err)
	}
	ctx := context.Background()
	defer db.Close(ctx)

	h, err := New(nil, config.HumanIdentityGraphConfig{Enabled: true}, db)
	if err != nil || h == nil {
		t.Fatalf("an unreachable Neo4j must not stop startup: %v", err)
	}

	graph := engine.NewGraphClient(db)
	_, readErr := graph.Subgraph(ctx, "t1", "human:1", 1)
	writeErr := graph.Write(ctx, "t1", "run", nil, nil)
	for what, err := range map[string]error{"read": readErr, "write": writeErr} {
		w := httptest.NewRecorder()
		if err == nil {
			t.Fatalf("%s: no error", what)
		}
		fail(w, what, err)
		if w.Code != http.StatusServiceUnavailable {
			t.Errorf("%s: status %d for %T %v", what, w.Code, err, err)
		}
	}
}

func TestNeo4jRequiredUnlessDryRun(t *testing.T) {
	if _, err := New(nil, config.HumanIdentityGraphConfig{Enabled: true}, nil); err == nil {
		t.Error("writing needs Neo4j")
	}
	if h, err := New(nil, config.HumanIdentityGraphConfig{Enabled: true, DryRun: true}, nil); err != nil || h == nil {
		t.Errorf("a dry run needs none: %v", err)
	}
}
