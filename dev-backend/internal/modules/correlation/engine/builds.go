package engine

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"log"
	"time"

	"github.com/jackc/pgx/v5/pgconn"
)

// Build is one queued access-graph build (correlation_graph_builds row): it
// writes the tenant's whole fact graph into Neo4j.
type Build struct {
	ID          string     `json:"id"`
	Status      string     `json:"status"` // pending, running, completed, failed
	Reason      string     `json:"reason"` // scan, manual, stale, missing
	ScanID      string     `json:"scan_id,omitempty"`
	RequestedBy string     `json:"requested_by,omitempty"`
	Error       *string    `json:"error,omitempty"`
	NodeCount   *int       `json:"node_count,omitempty"`
	EdgeCount   *int       `json:"edge_count,omitempty"`
	RequestedAt time.Time  `json:"requested_at"`
	StartedAt   *time.Time `json:"started_at,omitempty"`
	FinishedAt  *time.Time `json:"finished_at,omitempty"`
}

var ErrBuildNotFound = errors.New("build not found")

// oneRunningBuildIndex is the unique index of migrations/tenant/021.
const oneRunningBuildIndex = "uq_correlation_graph_builds_one_running"

// BuildStore reads and writes the correlation_graph_builds queue. One store
// serves every tenant: each call names the tenant schema.
type BuildStore struct {
	db *sql.DB
}

func NewBuildStore(db *sql.DB) *BuildStore { return &BuildStore{db: db} }

const buildCols = `id::text, status, reason, scan_id, requested_by, error, node_count, edge_count,
	requested_at, started_at, finished_at`

func buildsTable(schema string) string { return QualifiedTable(schema, "correlation_graph_builds") }

func scanBuild(sc interface{ Scan(...any) error }) (*Build, error) {
	var b Build
	if err := sc.Scan(&b.ID, &b.Status, &b.Reason, &b.ScanID, &b.RequestedBy, &b.Error,
		&b.NodeCount, &b.EdgeCount, &b.RequestedAt, &b.StartedAt, &b.FinishedAt); err != nil {
		return nil, err
	}
	return &b, nil
}

// Enqueue adds a pending build. A pending build is reused, so a burst of scans
// or clicks queues one build, not many; the newest scan id and reason win.
func (s *BuildStore) Enqueue(ctx context.Context, schema, reason, scanID, by string) (*Build, error) {
	t := buildsTable(schema)
	row := s.db.QueryRowContext(ctx, fmt.Sprintf(`
		UPDATE %[1]s SET reason = $1, scan_id = CASE WHEN $2 <> '' THEN $2 ELSE scan_id END,
		       requested_by = CASE WHEN $3 <> '' THEN $3 ELSE requested_by END
		WHERE id = (SELECT id FROM %[1]s WHERE status = 'pending' ORDER BY requested_at LIMIT 1)
		RETURNING %[2]s`, t, buildCols), reason, scanID, by)
	if b, err := scanBuild(row); err == nil {
		return b, nil
	} else if !errors.Is(err, sql.ErrNoRows) {
		return nil, fmt.Errorf("reuse pending build: %w", err)
	}
	row = s.db.QueryRowContext(ctx, fmt.Sprintf(
		`INSERT INTO %s (reason, scan_id, requested_by) VALUES ($1, $2, $3) RETURNING %s`, t, buildCols),
		reason, scanID, by)
	return scanBuild(row)
}

func (s *BuildStore) Get(ctx context.Context, schema, id string) (*Build, error) {
	row := s.db.QueryRowContext(ctx, fmt.Sprintf(`SELECT %s FROM %s WHERE id::text = $1`, buildCols, buildsTable(schema)), id)
	b, err := scanBuild(row)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, ErrBuildNotFound
	}
	return b, err
}

// List returns the newest builds first.
func (s *BuildStore) List(ctx context.Context, schema, status string, limit int, offsets ...int) ([]Build, error) {
	if limit <= 0 || limit > 200 {
		limit = 20
	}
	offset := 0
	if len(offsets) > 0 && offsets[0] > 0 {
		offset = offsets[0]
	}
	rows, err := s.db.QueryContext(ctx, fmt.Sprintf(
		`SELECT %s FROM %s WHERE ($1 = '' OR status = $1) ORDER BY requested_at DESC LIMIT $2 OFFSET $3`,
		buildCols, buildsTable(schema)), status, limit, offset)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []Build{}
	for rows.Next() {
		b, err := scanBuild(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, *b)
	}
	return out, rows.Err()
}

func (s *BuildStore) Count(ctx context.Context, schema, status string) (int, error) {
	var n int
	err := s.db.QueryRowContext(ctx, fmt.Sprintf(`SELECT count(*) FROM %s WHERE ($1 = '' OR status = $1)`, buildsTable(schema)), status).Scan(&n)
	return n, err
}

// Active reports whether a build is pending or running for the tenant.
func (s *BuildStore) Active(ctx context.Context, schema string) (bool, error) {
	var n int
	err := s.db.QueryRowContext(ctx, fmt.Sprintf(
		`SELECT count(*) FROM %s WHERE status IN ('pending', 'running')`, buildsTable(schema))).Scan(&n)
	return n > 0, err
}

// claim atomically takes the oldest pending build (SKIP LOCKED lets several
// instances share the queue). It returns nil when there is none, or when a build
// of this tenant is already running: two at once would delete each other's data.
// The database enforces that (migrations/tenant/021).
func (s *BuildStore) claim(ctx context.Context, schema string) (*Build, error) {
	t := buildsTable(schema)
	row := s.db.QueryRowContext(ctx, fmt.Sprintf(`
		UPDATE %[1]s SET status = 'running', started_at = now()
		WHERE id = (
			SELECT id FROM %[1]s WHERE status = 'pending'
			ORDER BY requested_at FOR UPDATE SKIP LOCKED LIMIT 1)
		RETURNING %[2]s`, t, buildCols))
	b, err := scanBuild(row)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, nil
	}
	var pgErr *pgconn.PgError
	if errors.As(err, &pgErr) && pgErr.Code == "23505" && pgErr.ConstraintName == oneRunningBuildIndex {
		// The running build may belong to an instance that died. Release it once it
		// is old enough, so it cannot block this tenant until the next restart.
		s.failStale(ctx, schema, 2*buildTimeout)
		return nil, nil
	}
	return b, err
}

func (s *BuildStore) finish(ctx context.Context, schema, id string, nodes, edges int, buildErr error) error {
	t := buildsTable(schema)
	if buildErr != nil {
		_, err := s.db.ExecContext(ctx, fmt.Sprintf(
			`UPDATE %s SET status = 'failed', error = $2, finished_at = now() WHERE id::text = $1`, t),
			id, buildErr.Error())
		return err
	}
	_, err := s.db.ExecContext(ctx, fmt.Sprintf(
		`UPDATE %s SET status = 'completed', node_count = $2, edge_count = $3, finished_at = now() WHERE id::text = $1`, t),
		id, nodes, edges)
	return err
}

// failStale marks builds stuck in 'running' (the instance died) as failed, and
// trims old finished rows so the table does not grow without bound.
func (s *BuildStore) failStale(ctx context.Context, schema string, olderThan time.Duration) {
	t := buildsTable(schema)
	if _, err := s.db.ExecContext(ctx, fmt.Sprintf(`
		UPDATE %s SET status = 'failed', error = 'abandoned: worker stopped', finished_at = now()
		WHERE status = 'running' AND started_at < now() - ($1 * interval '1 second')`, t),
		int(olderThan.Seconds())); err != nil && !isMissingTable(err) {
		log.Printf("WARNING: correlation: fail stale builds in %s: %v", schema, err)
	}
	if _, err := s.db.ExecContext(ctx, fmt.Sprintf(
		`DELETE FROM %s WHERE status IN ('completed', 'failed') AND finished_at < now() - interval '30 days'`, t)); err != nil && !isMissingTable(err) {
		log.Printf("WARNING: correlation: trim builds in %s: %v", schema, err)
	}
}
