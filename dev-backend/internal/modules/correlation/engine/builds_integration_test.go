package engine

import (
	"context"
	"database/sql"
	"os"
	"strings"
	"testing"

	_ "github.com/jackc/pgx/v5/stdlib"
)

// One tenant never has two access-graph builds running (each ends by deleting
// what is not its own version), and a build left by a dead instance does not
// block the queue for good.
//
// Creates and drops the schema zz_build_lock: use a throwaway database.
//
//	NHI_TEST_DSN=postgres://... go test ./internal/modules/correlation/engine/ -run OneRunningBuild -v
func TestOneRunningBuild(t *testing.T) {
	dsn := os.Getenv("NHI_TEST_DSN")
	if dsn == "" {
		t.Skip("NHI_TEST_DSN not set")
	}
	db, err := sql.Open("pgx", dsn)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = db.Close() })

	const schema = "zz_build_lock"
	ctx := context.Background()
	exec := func(q string) {
		t.Helper()
		if _, err := db.ExecContext(ctx, q); err != nil {
			t.Fatalf("%v\n%s", err, q)
		}
	}
	migrate := func(name string) {
		t.Helper()
		raw, err := os.ReadFile("../../../../migrations/tenant/" + name)
		if err != nil {
			t.Fatal(err)
		}
		exec(strings.ReplaceAll(string(raw), `:"schema"`, `"`+schema+`"`))
	}
	exec(`DROP SCHEMA IF EXISTS ` + schema + ` CASCADE; CREATE SCHEMA ` + schema)
	t.Cleanup(func() { exec(`DROP SCHEMA IF EXISTS ` + schema + ` CASCADE`) })
	migrate("020_correlation_graph_builds.sql")
	// Duplicates from before the rule: the migration keeps the newest.
	exec(`INSERT INTO ` + schema + `.correlation_graph_builds (status, reason, started_at) VALUES
		('running', 'old', now() - interval '1 minute'), ('running', 'new', now())`)
	migrate("021_correlation_one_running_build.sql")
	migrate("021_correlation_one_running_build.sql") // safe to run again

	s := NewBuildStore(db)
	running, err := s.List(ctx, schema, "running", 10)
	if err != nil || len(running) != 1 || running[0].Reason != "new" {
		t.Fatalf("running after the migration: %+v, %v", running, err)
	}
	queued, err := s.Enqueue(ctx, schema, "manual", "", "")
	if err != nil {
		t.Fatal(err)
	}
	claim := func() *Build {
		t.Helper()
		b, err := s.claim(ctx, schema)
		if err != nil {
			t.Fatal(err)
		}
		return b
	}
	if b := claim(); b != nil {
		t.Fatalf("a second build must not start: %+v", b)
	}
	if b, err := s.Get(ctx, schema, queued.ID); err != nil || b.Status != "pending" {
		t.Fatalf("the queued build waits: %+v, %v", b, err)
	}

	// The running build is older than any live one can be: released, then claimed.
	exec(`UPDATE ` + schema + `.correlation_graph_builds SET started_at = now() - interval '1 day' WHERE status = 'running'`)
	if b := claim(); b != nil {
		t.Fatalf("the first claim only releases the dead build: %+v", b)
	}
	if b := claim(); b == nil || b.ID != queued.ID {
		t.Fatalf("then the queued build starts: %+v", b)
	}
}
