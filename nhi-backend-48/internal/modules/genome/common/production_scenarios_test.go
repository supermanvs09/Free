package common

import (
	"context"
	"database/sql"
	"database/sql/driver"
	"errors"
	"fmt"
	"io"
	"reflect"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	chdriver "github.com/ClickHouse/clickhouse-go/v2/lib/driver"
	"nhi-backend-api/internal/platform/scope"
)

// ---------------------------------------------------------------------------
// In-process mock PostgreSQL sql/driver + mock ClickHouse driver.Conn
// ---------------------------------------------------------------------------

type mockPGQueryHandler func(query string, args []driver.NamedValue) (cols []string, rows [][]driver.Value, err error)

type mockPGDriver struct {
	mu       sync.RWMutex
	handlers map[string]mockPGQueryHandler
}

var (
	testPGDriverOnce sync.Once
	testPGDriverInst = &mockPGDriver{handlers: map[string]mockPGQueryHandler{}}
	testPGSeq        atomic.Uint64
)

func openMockPG(t *testing.T, fn mockPGQueryHandler) *sql.DB {
	t.Helper()
	testPGDriverOnce.Do(func() {
		sql.Register("genome_test_pg", testPGDriverInst)
	})
	dsn := fmt.Sprintf("dsn_%d", testPGSeq.Add(1))
	testPGDriverInst.mu.Lock()
	testPGDriverInst.handlers[dsn] = fn
	testPGDriverInst.mu.Unlock()

	db, err := sql.Open("genome_test_pg", dsn)
	if err != nil {
		t.Fatalf("open mock pg: %v", err)
	}
	db.SetMaxOpenConns(30)
	t.Cleanup(func() {
		_ = db.Close()
		testPGDriverInst.mu.Lock()
		delete(testPGDriverInst.handlers, dsn)
		testPGDriverInst.mu.Unlock()
	})
	return db
}

func (d *mockPGDriver) Open(name string) (driver.Conn, error) {
	d.mu.RLock()
	fn := d.handlers[name]
	d.mu.RUnlock()
	if fn == nil {
		return nil, fmt.Errorf("missing mock pg handler for %s", name)
	}
	return &mockPGConn{fn: fn}, nil
}

type mockPGConn struct {
	fn mockPGQueryHandler
}

func (c *mockPGConn) Prepare(query string) (driver.Stmt, error) {
	return nil, errors.New("prepare not used")
}
func (c *mockPGConn) Close() error              { return nil }
func (c *mockPGConn) Begin() (driver.Tx, error) { return &mockPGTx{}, nil }
func (c *mockPGConn) BeginTx(_ context.Context, _ driver.TxOptions) (driver.Tx, error) {
	return &mockPGTx{}, nil
}
func (c *mockPGConn) QueryContext(_ context.Context, query string, args []driver.NamedValue) (driver.Rows, error) {
	cols, rows, err := c.fn(query, args)
	if err != nil {
		return nil, err
	}
	return &mockPGRows{cols: cols, rows: rows}, nil
}

type mockPGTx struct{}

func (t *mockPGTx) Commit() error   { return nil }
func (t *mockPGTx) Rollback() error { return nil }

type mockPGRows struct {
	cols []string
	rows [][]driver.Value
	idx  int
}

func (r *mockPGRows) Columns() []string { return r.cols }
func (r *mockPGRows) Close() error      { return nil }
func (r *mockPGRows) Next(dest []driver.Value) error {
	if r.idx >= len(r.rows) {
		return io.EOF
	}
	row := r.rows[r.idx]
	r.idx++
	for i := range dest {
		if i < len(row) {
			dest[i] = row[i]
		}
	}
	return nil
}

type mockCHConn struct {
	chdriver.Conn
	queryFn    func(ctx context.Context, query string, args ...any) (chdriver.Rows, error)
	queryRowFn func(ctx context.Context, query string, args ...any) chdriver.Row
}

func (m *mockCHConn) Query(ctx context.Context, query string, args ...any) (chdriver.Rows, error) {
	if m.queryFn != nil {
		return m.queryFn(ctx, query, args...)
	}
	return &mockCHRows{}, nil
}

func (m *mockCHConn) QueryRow(ctx context.Context, query string, args ...any) chdriver.Row {
	if m.queryRowFn != nil {
		return m.queryRowFn(ctx, query, args...)
	}
	return &mockCHRow{err: sql.ErrNoRows}
}

type mockCHRows struct {
	chdriver.Rows
	rows [][]any
	idx  int
	err  error
}

func (r *mockCHRows) Next() bool {
	if r.idx >= len(r.rows) {
		return false
	}
	r.idx++
	return true
}

func (r *mockCHRows) Scan(dest ...any) error {
	row := r.rows[r.idx-1]
	for i := range dest {
		if i < len(row) {
			if err := assignDest(dest[i], row[i]); err != nil {
				return err
			}
		}
	}
	return nil
}

func (r *mockCHRows) Close() error { return nil }
func (r *mockCHRows) Err() error   { return r.err }

type mockCHRow struct {
	chdriver.Row
	vals []any
	err  error
}

func (r *mockCHRow) Scan(dest ...any) error {
	if r.err != nil {
		return r.err
	}
	for i := range dest {
		if i < len(r.vals) {
			if err := assignDest(dest[i], r.vals[i]); err != nil {
				return err
			}
		}
	}
	return nil
}

func (r *mockCHRow) Err() error { return r.err }

func assignDest(dst any, src any) error {
	dv := reflect.ValueOf(dst)
	if dv.Kind() != reflect.Ptr || dv.IsNil() {
		return fmt.Errorf("dest must be non-nil pointer, got %T", dst)
	}
	elem := dv.Elem()
	if src == nil {
		elem.Set(reflect.Zero(elem.Type()))
		return nil
	}
	sv := reflect.ValueOf(src)
	if sv.Type().AssignableTo(elem.Type()) {
		elem.Set(sv)
		return nil
	}
	if elem.Kind() == reflect.Ptr && sv.Type().AssignableTo(elem.Type().Elem()) {
		ptr := reflect.New(elem.Type().Elem())
		ptr.Elem().Set(sv)
		elem.Set(ptr)
		return nil
	}
	if sv.Type().ConvertibleTo(elem.Type()) {
		elem.Set(sv.Convert(elem.Type()))
		return nil
	}
	return fmt.Errorf("cannot assign %T to %T", src, dst)
}

func namedArgValue(args []any, name string) (any, bool) {
	for _, a := range args {
		switch v := a.(type) {
		case chdriver.NamedValue:
			if v.Name == name {
				return v.Value, true
			}
		case chdriver.NamedDateValue:
			if v.Name == name {
				return v.Value, true
			}
		}
	}
	return nil, false
}

// ---------------------------------------------------------------------------
// 1. Strict EC2 Mapping Rule: ClickHouse instance_arn == identities.arn ONLY
// ---------------------------------------------------------------------------

func TestEC2StrictInstanceARNMappingOnly(t *testing.T) {
	now := time.Date(2026, 11, 26, 10, 0, 0, 0, time.UTC)

	// Verify factIsComplete strictly rejects EC2 without InstanceARN even when EventIdentityName != "".
	ec2MissingInstARN := GenomeWorkloadFact{
		SourceType:        "EC2",
		Key:               "arn:aws:ec2:ap-south-1:123456789012:instance/i-0noinst",
		EventIdentityName: "arn:aws:ec2:ap-south-1:123456789012:instance/i-0noinst",
		InstanceARN:       "",
		LastSeen:          &now,
	}
	if factIsComplete(MonitoringKey{SourceType: "EC2", IdentityName: ec2MissingInstARN.Key}, ec2MissingInstARN) {
		t.Fatal("factIsComplete(EC2) must be false when InstanceARN is empty, even if EventIdentityName is set")
	}

	ec2WithInstARN := ec2MissingInstARN
	ec2WithInstARN.InstanceARN = "arn:aws:ec2:ap-south-1:123456789012:instance/i-0good"
	if !factIsComplete(MonitoringKey{SourceType: "EC2", IdentityName: "ec2:123456789012:ap-south-1:web"}, ec2WithInstARN) {
		t.Fatal("factIsComplete(EC2) must be true when InstanceARN and LastSeen are present")
	}

	// Verify GenomeIdentityEquals("EC2", arn) matches instance_arn.
	pred := GenomeIdentityEquals("EC2", "arn:aws:ec2:ap-south-1:123456789012:instance/i-0good")
	if !strings.Contains(pred, "instance_arn = {identity_name:String}") {
		t.Fatalf("GenomeIdentityEquals(EC2) must match instance_arn, got: %s", pred)
	}

	// Full MappedBaselines integration test:
	// - EC2 #1 ("ec2:123456789012:ap-south-1:good"): CH has instance_arn == identities.arn -> MAPPED!
	// - EC2 #2 ("arn:aws:ec2:ap-south-1:123456789012:instance/i-0fallback"): baseline key AND CH identity_name
	//   BOTH match an existing identities.arn in Postgres, BUT CH instance_arn == "" -> MUST BE EXCLUDED!
	// - EC2 #3 ("ec2:123456789012:ap-south-1:stale"): CH instance_arn points to an instance NOT in identities -> EXCLUDED!
	db := openMockPG(t, func(q string, args []driver.NamedValue) ([]string, [][]driver.Value, error) {
		switch {
		case strings.Contains(q, `"baselines"`):
			return []string{
					"account_id", "source_type", "identity_name", "status",
					"required_days", "built_days", "days_remaining",
					"first_seen_date", "active_since", "updated_at",
				}, [][]driver.Value{
					{"123456789012", "EC2", "ec2:123456789012:ap-south-1:good", "active", int64(14), int64(14), int64(0), now, now, now},
					{"123456789012", "EC2", "arn:aws:ec2:ap-south-1:123456789012:instance/i-0fallback", "active", int64(14), int64(14), int64(0), now, now, now},
					{"123456789012", "EC2", "ec2:123456789012:ap-south-1:stale", "active", int64(14), int64(14), int64(0), now, now, now},
				}, nil
		case strings.Contains(q, `"identities"`):
			return []string{"id", "arn", "name", "identity_type", "account_id", "region", "status", "last_seen_at"}, [][]driver.Value{
				{"inv-good", "arn:aws:ec2:ap-south-1:123456789012:instance/i-0good", "prod-ec2-good", "ec2_instance", "123456789012", "ap-south-1", "active", now},
				{"inv-fallback", "arn:aws:ec2:ap-south-1:123456789012:instance/i-0fallback", "prod-ec2-fallback", "ec2_instance", "123456789012", "ap-south-1", "active", now},
			}, nil
		default:
			return nil, nil, fmt.Errorf("unexpected PG query: %s", q)
		}
	})

	chConn := &mockCHConn{
		queryRowFn: func(ctx context.Context, q string, args ...any) chdriver.Row {
			return &mockCHRow{err: sql.ErrNoRows}
		},
		queryFn: func(ctx context.Context, q string, args ...any) (chdriver.Rows, error) {
			// Pass 1 returns facts for all 3 EC2 keys; Pass 2/3 return empty for incomplete keys.
			if strings.Contains(q, "event_time <") && !strings.Contains(q, "event_time >=") {
				return &mockCHRows{}, nil
			}
			return &mockCHRows{
				rows: [][]any{
					{
						"EC2", "ec2:123456789012:ap-south-1:good",
						[]string{"arn:aws:sts::123456789012:assumed-role/web/i-0good"},
						&now, "arn:aws:sts::123456789012:assumed-role/web/i-0good",
						"ec2:123456789012:ap-south-1:good", "", "", "", "", "",
						"arn:aws:iam::123456789012:role/web", "EC2_INSTANCE_PROFILE", "",
						"", "arn:aws:ec2:ap-south-1:123456789012:instance/i-0good",
						"123456789012", "ap-south-1",
					},
					{
						// Has matching EventIdentityName + baseline key, but NO instance_arn!
						"EC2", "arn:aws:ec2:ap-south-1:123456789012:instance/i-0fallback",
						[]string{"arn:aws:ec2:ap-south-1:123456789012:instance/i-0fallback"},
						&now, "arn:aws:ec2:ap-south-1:123456789012:instance/i-0fallback",
						"", "", "", "", "", "", "", "", "",
						"", "", // <-- empty instance_arn!
						"123456789012", "ap-south-1",
					},
					{
						// Has instance_arn, but not in PostgreSQL identities!
						"EC2", "ec2:123456789012:ap-south-1:stale",
						[]string{"i-0missing"},
						&now, "i-0missing",
						"ec2:123456789012:ap-south-1:stale", "", "", "", "", "", "", "", "",
						"", "arn:aws:ec2:ap-south-1:123456789012:instance/i-0missing",
						"123456789012", "ap-south-1",
					},
				},
			}, nil
		},
	}

	events := NewMonitoringEventsWithConn(chConn, "ec2_strict_db", "log_events", 5*time.Second, nil)
	sc := &scope.DataScope{DB: db, Schema: "ec2_strict_schema", AccountIDs: []string{"123456789012"}}

	got, err := MappedBaselines(context.Background(), sc, events)
	if err != nil {
		t.Fatalf("MappedBaselines: %v", err)
	}
	if len(got) != 1 {
		t.Fatalf("expected strictly 1 mapped EC2 identity, got %d: %+v", len(got), got)
	}
	if got[0].Baseline.Key.IdentityName != "ec2:123456789012:ap-south-1:good" {
		t.Fatalf("unexpected mapped EC2 key: %s", got[0].Baseline.Key.IdentityName)
	}
	if got[0].Inventory.ARN != "arn:aws:ec2:ap-south-1:123456789012:instance/i-0good" {
		t.Fatalf("unexpected inventory ARN: %s", got[0].Inventory.ARN)
	}
	if got[0].ClickHouseName != "arn:aws:ec2:ap-south-1:123456789012:instance/i-0good" {
		t.Fatalf("EC2 ClickHouseName must be instance_arn so Activity/LastSeen queries match instance_arn, got %q", got[0].ClickHouseName)
	}
	if got[0].DisplayName != "prod-ec2-good" || got[0].ServiceName != "prod-ec2-good" {
		t.Fatalf("EC2 display/service name mismatch: %q / %q", got[0].DisplayName, got[0].ServiceName)
	}
	if got[0].LastSeen == nil || !got[0].LastSeen.Equal(now) {
		t.Fatalf("EC2 LastSeen = %v, want %v", got[0].LastSeen, now)
	}
}

// ---------------------------------------------------------------------------
// 1B. Strict Others Mapping Rule (LAMBDA, GLUE, STEP_FUNCTIONS, etc.):
//     ClickHouse identity_name == identities.arn ONLY (Zero Fallbacks)
// ---------------------------------------------------------------------------

func TestNonECSStrictClickHouseIdentityNameEqualsIdentitiesARNOnly(t *testing.T) {
	now := time.Date(2026, 11, 26, 10, 0, 0, 0, time.UTC)

	db := openMockPG(t, func(q string, args []driver.NamedValue) ([]string, [][]driver.Value, error) {
		switch {
		case strings.Contains(q, `"baselines"`):
			return []string{
					"account_id", "source_type", "identity_name", "status",
					"required_days", "built_days", "days_remaining",
					"first_seen_date", "active_since", "updated_at",
				}, [][]driver.Value{
					// 1. Exact ch.identity_name == identities.arn -> MAPPED!
					{"123456789012", "LAMBDA", "lambda:123456789012:ap-south-1:good-fn", "active", int64(14), int64(14), int64(0), now, now, now},
					// 2. Baseline key == identities.arn, BUT ch.identity_name is bare "no-ch-arn" -> MUST FAIL CLOSED!
					{"123456789012", "LAMBDA", "arn:aws:lambda:ap-south-1:123456789012:function:no-ch-arn", "active", int64(14), int64(14), int64(0), now, now, now},
					// 3. GLUE baseline with matching identities.arn via ServerlessARNs, BUT no ClickHouse fact -> MUST FAIL CLOSED!
					{"123456789012", "GLUE", "glue:123456789012:ap-south-1:etl-job", "active", int64(14), int64(14), int64(0), now, now, now},
					// 4. STEP_FUNCTIONS where ch.identity_name is an execution ARN != stateMachine identities.arn -> MUST FAIL CLOSED!
					{"123456789012", "STEP_FUNCTIONS", "arn:aws:states:ap-south-1:123456789012:stateMachine:order-sm", "active", int64(14), int64(14), int64(0), now, now, now},
				}, nil
		case strings.Contains(q, `"identities"`):
			return []string{"id", "arn", "name", "identity_type", "account_id", "region", "status", "last_seen_at"}, [][]driver.Value{
				{"id-good", "arn:aws:lambda:ap-south-1:123456789012:function:good-fn", "good-fn", "lambda_function", "123456789012", "ap-south-1", "active", now},
				{"id-no-arn", "arn:aws:lambda:ap-south-1:123456789012:function:no-ch-arn", "no-ch-arn", "lambda_function", "123456789012", "ap-south-1", "active", now},
				{"id-glue", "arn:aws:glue:ap-south-1:123456789012:job/etl-job", "etl-job", "glue_job", "123456789012", "ap-south-1", "active", now},
				{"id-sfn", "arn:aws:states:ap-south-1:123456789012:stateMachine:order-sm", "order-sm", "step_function", "123456789012", "ap-south-1", "active", now},
			}, nil
		default:
			return nil, nil, fmt.Errorf("unexpected PG query: %s", q)
		}
	})

	chConn := &mockCHConn{
		queryRowFn: func(ctx context.Context, q string, args ...any) chdriver.Row {
			return &mockCHRow{err: sql.ErrNoRows}
		},
		queryFn: func(ctx context.Context, q string, args ...any) (chdriver.Rows, error) {
			if strings.Contains(q, "event_time <") && !strings.Contains(q, "event_time >=") {
				return &mockCHRows{}, nil
			}
			return &mockCHRows{
				rows: [][]any{
					{
						"LAMBDA", "lambda:123456789012:ap-south-1:good-fn",
						[]string{"arn:aws:lambda:ap-south-1:123456789012:function:good-fn"},
						&now, "arn:aws:lambda:ap-south-1:123456789012:function:good-fn",
						"lambda:123456789012:ap-south-1:good-fn", "123456789012", "ap-south-1",
					},
					{
						"LAMBDA", "arn:aws:lambda:ap-south-1:123456789012:function:no-ch-arn",
						[]string{"no-ch-arn"},
						&now, "no-ch-arn",
						"", "123456789012", "ap-south-1",
					},
					{
						"STEP_FUNCTIONS", "arn:aws:states:ap-south-1:123456789012:stateMachine:order-sm",
						[]string{"arn:aws:states:ap-south-1:123456789012:execution:order-sm:run-1"},
						&now, "arn:aws:states:ap-south-1:123456789012:execution:order-sm:run-1",
						"", "123456789012", "ap-south-1",
					},
				},
			}, nil
		},
	}

	events := NewMonitoringEventsWithConn(chConn, "strict_others_db", "log_events", 5*time.Second, nil)
	sc := &scope.DataScope{DB: db, Schema: "strict_others_schema", AccountIDs: []string{"123456789012"}}

	got, err := MappedBaselines(context.Background(), sc, events)
	if err != nil {
		t.Fatalf("MappedBaselines: %v", err)
	}
	if len(got) != 1 {
		t.Fatalf("expected strictly 1 mapped identity (exact ch.identity_name == identities.arn), got %d: %+v", len(got), got)
	}
	if got[0].Inventory.ARN != "arn:aws:lambda:ap-south-1:123456789012:function:good-fn" {
		t.Fatalf("unexpected mapped ARN: %s", got[0].Inventory.ARN)
	}
	if got[0].ClickHouseName != "arn:aws:lambda:ap-south-1:123456789012:function:good-fn" {
		t.Fatalf("expected ClickHouseName == ch.identity_name, got %q", got[0].ClickHouseName)
	}
}

// ---------------------------------------------------------------------------
// 2. last_seen Bug Fix: Unresolved Events + Reverse Serverless Aliases + Inventory Backfill
// ---------------------------------------------------------------------------

func TestLastSeenNeverNullAcrossUnresolvedAndAliasedWorkloads(t *testing.T) {
	evTime1 := time.Date(2026, 11, 26, 9, 30, 0, 0, time.UTC)
	evTime2 := time.Date(2026, 11, 26, 8, 15, 0, 0, time.UTC)
	evTime3 := time.Date(2026, 11, 25, 22, 0, 0, 0, time.UTC)
	epochZero := time.Unix(0, 0).UTC()

	db := openMockPG(t, func(q string, args []driver.NamedValue) ([]string, [][]driver.Value, error) {
		switch {
		case strings.Contains(q, `"baselines"`):
			return []string{
					"account_id", "source_type", "identity_name", "status",
					"required_days", "built_days", "days_remaining",
					"first_seen_date", "active_since", "updated_at",
				}, [][]driver.Value{
					// 1. Workload-form Lambda whose CH events use full ARN (ch.identity_name == identities.arn):
					{"123456789012", "LAMBDA", "lambda:123456789012:ap-south-1:orders-fn", "active", int64(14), int64(14), int64(0), evTime1, evTime1, evTime1},
					// 2. Lambda with both ARN and newer bare-name event in CH -> maps via ch.identity_name ARN and keeps newest evTime2:
					{"123456789012", "LAMBDA", "lambda:123456789012:ap-south-1:payments-fn", "active", int64(14), int64(14), int64(0), evTime2, evTime2, evTime2},
					// 3. IAM role mapped via baseline ARN whose CH events only match identities.name:
					{"123456789012", "IAM", "arn:aws:iam::123456789012:role/custom-worker", "active", int64(14), int64(14), int64(0), evTime3, evTime3, evTime3},
					// 4. Silent Lambda with ch.identity_name == identities.arn returning 1970-01-01 epoch from CH -> must stay nil:
					{"123456789012", "LAMBDA", "lambda:123456789012:ap-south-1:silent-fn", "learning", int64(14), int64(2), int64(12), evTime3, nil, evTime3},
				}, nil
		case strings.Contains(q, `"identities"`):
			return []string{"id", "arn", "name", "identity_type", "account_id", "region", "status", "last_seen_at"}, [][]driver.Value{
				{"id-1", "arn:aws:lambda:ap-south-1:123456789012:function:orders-fn", "orders-fn", "lambda_function", "123456789012", "ap-south-1", "active", nil},
				{"id-2", "arn:aws:lambda:ap-south-1:123456789012:function:payments-fn", "payments-fn", "lambda_function", "123456789012", "ap-south-1", "active", nil},
				{"id-3", "arn:aws:iam::123456789012:role/custom-worker", "custom-worker-session", "iam_role", "123456789012", "global", "active", nil},
				{"id-4", "arn:aws:lambda:ap-south-1:123456789012:function:silent-fn", "silent-fn", "lambda_function", "123456789012", "ap-south-1", "active", nil},
			}, nil
		default:
			return nil, nil, fmt.Errorf("unexpected PG query: %s", q)
		}
	})

	var sawIsResolvedFilter atomic.Bool
	chConn := &mockCHConn{
		queryRowFn: func(ctx context.Context, q string, args ...any) chdriver.Row {
			if strings.Contains(q, "is_resolved") {
				sawIsResolvedFilter.Store(true)
			}
			// Direct LastSeen query check:
			return &mockCHRow{vals: []any{&evTime1}}
		},
		queryFn: func(ctx context.Context, q string, args ...any) (chdriver.Rows, error) {
			if strings.Contains(q, "is_resolved") {
				sawIsResolvedFilter.Store(true)
			}
			rawKeys, _ := namedArgValue(args, "non_ecs_keys")
			keySlice, _ := rawKeys.([]string)
			keySet := map[string]bool{}
			for _, k := range keySlice {
				keySet[k] = true
			}

			// Light serverless query returns 8 columns:
			// src, k, names, last_seen_at, latest_identity_name, latest_workload_key, latest_account_id, latest_region
			if !strings.Contains(q, "latest_instance_arn") {
				var rows [][]any
				if keySet["arn:aws:lambda:ap-south-1:123456789012:function:orders-fn"] {
					rows = append(rows, []any{
						"LAMBDA", "arn:aws:lambda:ap-south-1:123456789012:function:orders-fn",
						[]string{"arn:aws:lambda:ap-south-1:123456789012:function:orders-fn"},
						&evTime1, "arn:aws:lambda:ap-south-1:123456789012:function:orders-fn",
						"", "123456789012", "ap-south-1",
					})
				}
				if keySet["payments-fn"] {
					rows = append(rows, []any{
						"LAMBDA", "payments-fn",
						[]string{"arn:aws:lambda:ap-south-1:123456789012:function:payments-fn", "payments-fn"},
						&evTime2, "arn:aws:lambda:ap-south-1:123456789012:function:payments-fn",
						"", "123456789012", "ap-south-1",
					})
				}
				if keySet["lambda:123456789012:ap-south-1:silent-fn"] {
					rows = append(rows, []any{
						"LAMBDA", "lambda:123456789012:ap-south-1:silent-fn",
						[]string{"arn:aws:lambda:ap-south-1:123456789012:function:silent-fn"},
						&epochZero, "arn:aws:lambda:ap-south-1:123456789012:function:silent-fn", "", "123456789012", "ap-south-1",
					})
				}
				return &mockCHRows{rows: rows}, nil
			}

			// Rich IAM query: matches ONLY on inventory name "custom-worker-session" during backfillMappedInventoryLastSeen!
			var rows [][]any
			if keySet["custom-worker-session"] {
				rows = append(rows, []any{
					"IAM", "custom-worker-session",
					[]string{"custom-worker-session"},
					&evTime3, "custom-worker-session",
					"", "", "", "", "", "", "", "", "", "", "",
					"123456789012", "global",
				})
			}
			return &mockCHRows{rows: rows}, nil
		},
	}

	events := NewMonitoringEventsWithConn(chConn, "last_seen_db", "log_events", 5*time.Second, nil)
	sc := &scope.DataScope{DB: db, Schema: "last_seen_schema", AccountIDs: []string{"123456789012"}}

	mapped, err := MappedBaselines(context.Background(), sc, events)
	if err != nil {
		t.Fatalf("MappedBaselines: %v", err)
	}
	if sawIsResolvedFilter.Load() {
		t.Fatal("LastSeen / GenomeWorkloadFacts queries must NEVER filter on is_resolved = 1")
	}
	if len(mapped) != 4 {
		t.Fatalf("expected 4 mapped identities, got %d", len(mapped))
	}

	byKey := map[string]MappedBaselineIdentity{}
	for _, m := range mapped {
		byKey[m.Baseline.Key.IdentityName] = m
	}

	if got := byKey["lambda:123456789012:ap-south-1:orders-fn"].LastSeen; got == nil || !got.Equal(evTime1) {
		t.Fatalf("orders-fn LastSeen = %v, want %v", got, evTime1)
	}
	if got := byKey["lambda:123456789012:ap-south-1:payments-fn"].LastSeen; got == nil || !got.Equal(evTime2) {
		t.Fatalf("payments-fn LastSeen = %v, want %v", got, evTime2)
	}
	if got := byKey["arn:aws:iam::123456789012:role/custom-worker"].LastSeen; got == nil || !got.Equal(evTime3) {
		t.Fatalf("custom-worker (inventory name backfill) LastSeen = %v, want %v", got, evTime3)
	}
	if got := byKey["lambda:123456789012:ap-south-1:silent-fn"].LastSeen; got != nil {
		t.Fatalf("silent-fn with 1970 epoch sentinel must have nil LastSeen, got %v", got)
	}

	// Also verify direct MonitoringEvents.LastSeen does not use is_resolved = 1:
	ls, err := events.LastSeen(context.Background(), "LAMBDA", "orders-fn")
	if err != nil || ls == nil || !ls.Equal(evTime1) {
		t.Fatalf("events.LastSeen = %v, %v", ls, err)
	}
	if sawIsResolvedFilter.Load() {
		t.Fatal("events.LastSeen must not reference is_resolved")
	}
}

// ---------------------------------------------------------------------------
// 3. Cache Poisoning Protection When ClickHouse Blips / Times Out
// ---------------------------------------------------------------------------

func TestMappedBaselinesNeverPoisonsCacheOnClickHouseTimeout(t *testing.T) {
	evTime := time.Date(2026, 11, 26, 10, 0, 0, 0, time.UTC)

	db := openMockPG(t, func(q string, args []driver.NamedValue) ([]string, [][]driver.Value, error) {
		switch {
		case strings.Contains(q, `"baselines"`):
			return []string{
					"account_id", "source_type", "identity_name", "status",
					"required_days", "built_days", "days_remaining",
					"first_seen_date", "active_since", "updated_at",
				}, [][]driver.Value{
					{"123456789012", "LAMBDA", "lambda:123456789012:ap-south-1:resilient-fn", "active", int64(14), int64(14), int64(0), evTime, evTime, evTime},
				}, nil
		case strings.Contains(q, `"identities"`):
			return []string{"id", "arn", "name", "identity_type", "account_id", "region", "status", "last_seen_at"}, [][]driver.Value{
				{"id-res", "arn:aws:lambda:ap-south-1:123456789012:function:resilient-fn", "resilient-fn", "lambda_function", "123456789012", "ap-south-1", "active", evTime},
			}, nil
		default:
			return nil, nil, fmt.Errorf("unexpected PG query: %s", q)
		}
	})

	var chBroken atomic.Bool
	chBroken.Store(true)

	chConn := &mockCHConn{
		queryRowFn: func(ctx context.Context, q string, args ...any) chdriver.Row {
			return &mockCHRow{vals: []any{uint64(0)}}
		},
		queryFn: func(ctx context.Context, q string, args ...any) (chdriver.Rows, error) {
			if chBroken.Load() {
				return nil, context.DeadlineExceeded
			}
			return &mockCHRows{
				rows: [][]any{
					{
						"LAMBDA", "lambda:123456789012:ap-south-1:resilient-fn",
						[]string{"arn:aws:lambda:ap-south-1:123456789012:function:resilient-fn"},
						&evTime, "arn:aws:lambda:ap-south-1:123456789012:function:resilient-fn",
						"lambda:123456789012:ap-south-1:resilient-fn", "123456789012", "ap-south-1",
					},
				},
			}, nil
		},
	}

	events := NewMonitoringEventsWithConn(chConn, "degraded_cache_db", "log_events", 2*time.Second, nil)
	sc := &scope.DataScope{DB: db, Schema: "degraded_cache_schema", AccountIDs: []string{"123456789012"}}

	// Call 1 while ClickHouse is down: must NOT return 503, must fail closed (0 items because
	// strict ch.identity_name == identities.arn requires ClickHouse facts), AND must NOT poison cache!
	degraded, err := MappedBaselines(context.Background(), sc, events)
	if err != nil {
		t.Fatalf("expected graceful degraded response, got error: %v", err)
	}
	if len(degraded) != 0 {
		t.Fatalf("expected fail-closed 0 items when ClickHouse is unreachable, got: %+v", degraded)
	}

	// Call 2 immediately after ClickHouse recovers: must immediately map and populate LastSeen!
	chBroken.Store(false)
	recovered, err := MappedBaselines(context.Background(), sc, events)
	if err != nil {
		t.Fatalf("recovered MappedBaselines error: %v", err)
	}
	if len(recovered) != 1 || recovered[0].LastSeen == nil || !recovered[0].LastSeen.Equal(evTime) {
		t.Fatalf("degraded result poisoned cache! recovered = %+v", recovered)
	}
}

// ---------------------------------------------------------------------------
// 4. FleetVolume SWR Cache + HyperLogLog++ uniqCombined64(event_id) Readers
// ---------------------------------------------------------------------------

func TestFleetVolumeSWRCacheAndHyperLogLogLogEventsQueries(t *testing.T) {
	now := time.Date(2026, 11, 26, 12, 0, 0, 0, time.UTC)
	from := now.Add(-24 * time.Hour)

	var fleetHits atomic.Int32
	chConn := &mockCHConn{
		queryRowFn: func(ctx context.Context, q string, args ...any) chdriver.Row {
			if !strings.Contains(q, "uniqCombined64(event_id)") {
				t.Fatalf("expected uniqCombined64(event_id) in TotalCalls query, got: %s", q)
			}
			if strings.Contains(q, "is_resolved") {
				t.Fatalf("TotalCalls must NOT filter by is_resolved = 1: %s", q)
			}
			return &mockCHRow{vals: []any{uint64(420)}}
		},
		queryFn: func(ctx context.Context, q string, args ...any) (chdriver.Rows, error) {
			if strings.Contains(q, "is_resolved") {
				t.Fatalf("ClickHouse log_events reader must NOT filter by is_resolved = 1: %s", q)
			}
			if !strings.Contains(q, "uniqCombined64(event_id)") {
				t.Fatalf("expected uniqCombined64(event_id), got: %s", q)
			}
			switch {
			case strings.Contains(q, "toDayOfWeek"):
				return &mockCHRows{rows: [][]any{{uint8(4), uint8(10), uint64(55)}}}, nil
			case strings.Contains(q, "ev_source"):
				return &mockCHRows{rows: [][]any{{"s3.amazonaws.com", "GetObject", uint64(321)}}}, nil
			default:
				fleetHits.Add(1)
				return &mockCHRows{rows: [][]any{{now.Truncate(24 * time.Hour), uint64(777)}}}, nil
			}
		},
	}

	ev := NewMonitoringEventsWithConn(chConn, "hll_test_db", "log_events", 3*time.Second, nil)

	if tot, err := ev.TotalCalls(context.Background(), "EC2", "arn:aws:ec2:ap-south-1:123456789012:instance/i-0abc", from, now); err != nil || tot != 420 {
		t.Fatalf("TotalCalls = %d, %v", tot, err)
	}
	fFilter := FleetVolumeFilter{Accounts: []string{"123456789012"}, Regions: []string{"ap-south-1"}}
	fvol1, err := ev.FleetVolume(context.Background(), fFilter, from, now)
	if err != nil || len(fvol1) != 1 || fvol1[0].Calls != 777 {
		t.Fatalf("FleetVolume 1 = %+v, %v", fvol1, err)
	}
	fvol2, err := ev.FleetVolume(context.Background(), fFilter, from, now)
	if err != nil || len(fvol2) != 1 || fleetHits.Load() != 1 {
		t.Fatalf("expected FleetVolume SWR cache to serve second call without hitting ClickHouse, hits=%d err=%v", fleetHits.Load(), err)
	}
	if sched, err := ev.ActivitySchedule(context.Background(), "EC2", "arn:aws:ec2:ap-south-1:123456789012:instance/i-0abc", from, now); err != nil || len(sched) != 1 || sched[0].Calls != 55 {
		t.Fatalf("ActivitySchedule = %+v, %v", sched, err)
	}
	if acts, err := ev.TypicalActions(context.Background(), "EC2", "arn:aws:ec2:ap-south-1:123456789012:instance/i-0abc", from, now, 10); err != nil || len(acts) != 1 || acts[0].Calls != 321 {
		t.Fatalf("TypicalActions = %+v, %v", acts, err)
	}
}

// ---------------------------------------------------------------------------
// 5. Total Open Anomalies (No 24h Cutoff) via B-Tree Skip-Scan + SWR Cache
// ---------------------------------------------------------------------------

func TestTotalOpenAnomaliesSkipScanNo24hCutoff(t *testing.T) {
	var sawCreatedAtFilter atomic.Bool
	var lateralQueries atomic.Int32
	skipDB := openMockPG(t, func(q string, args []driver.NamedValue) ([]string, [][]driver.Value, error) {
		switch {
		case strings.Contains(q, "WITH RECURSIVE"):
			return []string{"account_id", "source_type", "identity_name", "dimension", "status"}, [][]driver.Value{
				{"123456789012", "LAMBDA", "orders-fn", "action", "open"},
				{"123456789012", "LAMBDA", "orders-fn", "resource", "open"},
				{"123456789012", "LAMBDA", "orders-fn", "action", "acknowledged"}, // must be ignored!
			}, nil
		case strings.Contains(q, "a.status = 'open'"):
			lateralQueries.Add(1)
			if strings.Contains(q, "a.created_at >=") || strings.Contains(q, "a.created_at <") {
				sawCreatedAtFilter.Store(true)
			}
			return []string{"account_id", "source_type", "identity_name", "count"}, [][]driver.Value{
				{"123456789012", "LAMBDA", "orders-fn", int64(7)}, // includes 45-day-old open anomalies!
			}, nil
		default:
			return nil, nil, fmt.Errorf("unexpected skip-scan query: %s", q)
		}
	})

	skipScope := &scope.DataScope{DB: skipDB, Schema: "total_open_skip_schema", AccountIDs: []string{"123456789012"}}
	key := ScopedMonitoringKey{AccountID: "123456789012", SourceType: "LAMBDA", IdentityName: "orders-fn"}
	totals, err := TotalOpenAnomalyGroupCounts(context.Background(), skipScope, []ScopedMonitoringKey{key})
	if err != nil {
		t.Fatalf("TotalOpenAnomalyGroupCounts skip-scan: %v", err)
	}
	if sawCreatedAtFilter.Load() {
		t.Fatal("TotalOpenAnomalyGroupCounts MUST NOT filter open anomalies to 24 hours")
	}
	if totals[key] != 7 {
		t.Fatalf("TotalOpenAnomalyGroupCounts = %d, want 7", totals[key])
	}

	// Verify second call hits the 60s/10m SWR cache with zero additional PG lateral queries.
	totals2, err := TotalOpenAnomalyGroupCounts(context.Background(), skipScope, []ScopedMonitoringKey{key})
	if err != nil || totals2[key] != 7 || lateralQueries.Load() != 1 {
		t.Fatalf("expected TotalOpenAnomalyGroupCounts SWR cache hit, got=%v queries=%d err=%v", totals2, lateralQueries.Load(), err)
	}
}

// ---------------------------------------------------------------------------
// 6. ClickHouse Severity Negative-Cache (No Multi-Year Archive Stall) &
//    Global PG Shard Semaphore (Max 12 Concurrent Connections)
// ---------------------------------------------------------------------------

func TestAlertRiskEventsSinglePassAndNegativeCache(t *testing.T) {
	since := time.Date(2026, 11, 19, 0, 0, 0, 0, time.UTC)
	var chQueries atomic.Int32

	chConn := &mockCHConn{
		queryFn: func(ctx context.Context, q string, args ...any) (chdriver.Rows, error) {
			if strings.Contains(q, "before_time") {
				t.Fatalf("AlertRiskEventsForAccountsSince must NOT run multi-year < since archive fallback: %s", q)
			}
			chQueries.Add(1)
			return &mockCHRows{
				rows: [][]any{
					{"ev-found", "anomalous", "Critical", "ap-south-1"},
				},
			}, nil
		},
	}
	ev := NewMonitoringEventsWithConn(chConn, "neg_cache_db", "log_events", 3*time.Second, nil)

	// First call: "ev-found" exists, "ev-missing" is absent from ClickHouse.
	got1, err := ev.AlertRiskEventsForAccountSince(context.Background(), "123456789012", []string{"ev-found", "ev-missing"}, &since)
	if err != nil {
		t.Fatalf("first AlertRiskEventsForAccountSince: %v", err)
	}
	if got1["ev-found"].EventRiskSeverity != "Critical" {
		t.Fatalf("unexpected found event: %+v", got1)
	}
	if chQueries.Load() != 1 {
		t.Fatalf("expected 1 ClickHouse query, got %d", chQueries.Load())
	}

	// Second call with both IDs: BOTH positive AND negative entries are cached -> ZERO ClickHouse queries!
	got2, err := ev.AlertRiskEventsForAccountSince(context.Background(), "123456789012", []string{"ev-found", "ev-missing"}, &since)
	if err != nil || got2["ev-found"].EventRiskSeverity != "Critical" || chQueries.Load() != 1 {
		t.Fatalf("expected 0 extra ClickHouse queries due to positive+negative cache, got queries=%d err=%v", chQueries.Load(), err)
	}
}

func TestGlobalPGShardSemaphoreCapsConcurrentDBLoad(t *testing.T) {
	var inFlight atomic.Int32
	var peak atomic.Int32

	db := openMockPG(t, func(q string, args []driver.NamedValue) ([]string, [][]driver.Value, error) {
		cur := inFlight.Add(1)
		for {
			old := peak.Load()
			if cur <= old || peak.CompareAndSwap(old, cur) {
				break
			}
		}
		defer inFlight.Add(-1)

		if strings.Contains(q, "WITH RECURSIVE") {
			var rows [][]driver.Value
			for i := 0; i < 30; i++ {
				rows = append(rows, []driver.Value{
					"123456789012", "LAMBDA", fmt.Sprintf("fn-%d", i), "action", "open",
				})
			}
			return []string{"account_id", "source_type", "identity_name", "dimension", "status"}, rows, nil
		}
		time.Sleep(8 * time.Millisecond)
		if strings.Contains(q, "date_trunc('day'") {
			return []string{"account_id", "source_type", "identity_name", "dimension", "status", "day", "count"}, nil, nil
		}
		if strings.Contains(q, "SELECT day, COUNT(*)") {
			return []string{"day", "count"}, nil, nil
		}
		return []string{"account_id", "source_type", "identity_name", "count"}, nil, nil
	})

	var wg sync.WaitGroup
	now := time.Date(2026, 11, 26, 12, 0, 0, 0, time.UTC)
	for g := 0; g < 6; g++ {
		wg.Add(3)
		sc := &scope.DataScope{DB: db, Schema: fmt.Sprintf("sem_schema_%d", g), AccountIDs: []string{"123456789012"}}
		keys := []ScopedMonitoringKey{{AccountID: "123456789012", SourceType: "LAMBDA", IdentityName: "fn-0"}}
		go func() {
			defer wg.Done()
			_, _ = GroupedAnomalyStats(context.Background(), sc, keys, now.Add(-24*time.Hour), now)
		}()
		go func() {
			defer wg.Done()
			_, _ = DailyAnomalyGroups(context.Background(), sc, keys, now.Add(-7*24*time.Hour), now)
		}()
		go func() {
			defer wg.Done()
			_, _ = TotalOpenAnomalyGroupCounts(context.Background(), sc, keys)
		}()
	}
	wg.Wait()

	// Note: up to 6 non-sharded WITH RECURSIVE discovery queries can run briefly before
	// acquiring shard slots, while the 180 shard queries are strictly capped at 12.
	if peak.Load() > alertGlobalShardConcurrency+6 {
		t.Fatalf("concurrent PG load exceeded safe pool cap: peak=%d", peak.Load())
	}
}

// ---------------------------------------------------------------------------
// 7. Leading Account Index on identity_risk_scores & Bounded RecentCalls Scan
// ---------------------------------------------------------------------------

func TestRiskSnapshotsLeadingAccountIndexAndRecentCallsBoundedScan(t *testing.T) {
	now := time.Date(2026, 11, 26, 12, 0, 0, 0, time.UTC)
	var pgCalls atomic.Int32

	db := openMockPG(t, func(q string, args []driver.NamedValue) ([]string, [][]driver.Value, error) {
		pgCalls.Add(1)
		if !strings.Contains(q, "s.account_id = k.account_id") {
			t.Fatalf("LatestRiskSnapshots must probe leading s.account_id = k.account_id on identity_risk_scores_account_key_window_idx: %s", q)
		}
		if strings.Contains(q, "risk_factors") || strings.Contains(q, "s.id ") || strings.Contains(q, "s.id,") || strings.Contains(q, "s.id\n") {
			return nil, nil, fmt.Errorf("LatestRiskSnapshots must NOT reference non-existent risk_factors or s.id columns: %s", q)
		}
		return []string{
				"source_type", "identity_name", "risk_score", "severity", "score_status",
				"event_count", "anomalous_event_count", "window_start", "window_end", "computed_at",
			}, [][]driver.Value{
				{"LAMBDA", "orders-fn", int64(88), "Critical", "scored", int64(500), int64(12), now.Add(-time.Hour), now, now},
			}, nil
	})

	sc := &scope.DataScope{DB: db, Schema: "risk_idx_schema", AccountIDs: []string{"123456789012"}}
	keys := []MonitoringKey{{SourceType: "LAMBDA", IdentityName: "orders-fn"}}

	r1, err := LatestRiskSnapshots(context.Background(), sc, keys)
	if err != nil || r1[keys[0]].RiskScore == nil || *r1[keys[0]].RiskScore != 88 {
		t.Fatalf("LatestRiskSnapshots = %+v, %v", r1, err)
	}
	// Second call hits sharedRiskSnapshotsCache -> 0 extra DB queries!
	r2, err := LatestRiskSnapshots(context.Background(), sc, keys)
	if err != nil || *r2[keys[0]].RiskScore != 88 || pgCalls.Load() != 1 {
		t.Fatalf("expected 1 PG query due to SWR risk cache, got %d", pgCalls.Load())
	}

	// Verify RecentCalls bounds inner raw scan with LIMIT {scan_limit:UInt64} before LIMIT 1 BY event_id.
	var capturedCHQuery string
	chConn := &mockCHConn{
		queryFn: func(ctx context.Context, q string, args ...any) (chdriver.Rows, error) {
			capturedCHQuery = q
			return &mockCHRows{}, nil
		},
	}
	ev := NewMonitoringEventsWithConn(chConn, "recent_bound_db", "log_events", 3*time.Second, nil)
	_, err = ev.RecentCalls(context.Background(), "LAMBDA", "orders-fn", now.Add(-24*time.Hour), now, nil, 50)
	if err != nil {
		t.Fatalf("RecentCalls: %v", err)
	}
	if !strings.Contains(capturedCHQuery, "LIMIT {scan_limit:UInt64}") || !strings.Contains(capturedCHQuery, "LIMIT 1 BY event_id") {
		t.Fatalf("RecentCalls must bound inner scan before LIMIT 1 BY event_id, got:\n%s", capturedCHQuery)
	}
}
