package engine

import (
	"context"
	"database/sql"
	"os"
	"testing"

	_ "github.com/jackc/pgx/v5/stdlib"
)

// Only one sync runs at a time. Takes an advisory lock and changes no data.
//
//	NHI_TEST_DSN=postgres://... go test ./internal/modules/humanidentitygraph/engine/ -run SyncLock -v
func TestSyncLock(t *testing.T) {
	dsn := os.Getenv("NHI_TEST_DSN")
	if dsn == "" {
		t.Skip("NHI_TEST_DSN not set")
	}
	db, err := sql.Open("pgx", dsn)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = db.Close() })

	ctx := context.Background()
	repo := NewRepo(db)
	release, ok, err := repo.LockSync(ctx)
	if err != nil || !ok {
		t.Fatalf("first lock: %v %v", ok, err)
	}
	if _, ok, err := repo.LockSync(ctx); err != nil || ok {
		t.Fatalf("a second sync must be refused: %v %v", ok, err)
	}
	release()
	release, ok, err = repo.LockSync(ctx)
	if err != nil || !ok {
		t.Fatalf("free again after release: %v %v", ok, err)
	}
	release()
}
