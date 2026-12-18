package e2etest

import (
	"bytes"
	"context"
	"database/sql"
	"database/sql/driver"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"reflect"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	chdriver "github.com/ClickHouse/clickhouse-go/v2/lib/driver"
	"github.com/gorilla/mux"

	"nhi-backend-api/internal/modules/genome/anomalydetail"
	"nhi-backend-api/internal/modules/genome/anomalyevidence"
	"nhi-backend-api/internal/modules/genome/anomalyfeedback"
	"nhi-backend-api/internal/modules/genome/anomalylist"
	"nhi-backend-api/internal/modules/genome/common"
	"nhi-backend-api/internal/modules/genome/dashboardactivity"
	"nhi-backend-api/internal/modules/genome/dashboardsummary"
	"nhi-backend-api/internal/modules/genome/identityactivity"
	"nhi-backend-api/internal/modules/genome/identitybaseline"
	"nhi-backend-api/internal/modules/genome/identitygenome"
	"nhi-backend-api/internal/modules/genome/identitylist"
	"nhi-backend-api/internal/modules/genome/identitysummary"
	"nhi-backend-api/internal/modules/genome/identitytimeline"
	"nhi-backend-api/internal/modules/genome/summarycommon"
	"nhi-backend-api/internal/platform/jwt"
	"nhi-backend-api/internal/platform/middleware"
	"nhi-backend-api/internal/platform/scope"
)

// ---------------------------------------------------------------------------
// Mock PostgreSQL + ClickHouse harness for full 12-endpoint E2E matrix
// ---------------------------------------------------------------------------

type e2ePGQueryFunc func(ctx context.Context, query string, args []driver.NamedValue) (driver.Rows, error)

type e2ePGDriver struct{ fn e2ePGQueryFunc }
type e2ePGConn struct{ fn e2ePGQueryFunc }
type e2ePGRows struct {
	cols []string
	data [][]driver.Value
	idx  int
}

type e2ePGTx struct{}

func (t *e2ePGTx) Commit() error   { return nil }
func (t *e2ePGTx) Rollback() error { return nil }

func (d *e2ePGDriver) Open(string) (driver.Conn, error) { return &e2ePGConn{fn: d.fn}, nil }
func (c *e2ePGConn) Prepare(string) (driver.Stmt, error) {
	return nil, errors.New("prepare unused")
}
func (c *e2ePGConn) Close() error              { return nil }
func (c *e2ePGConn) Begin() (driver.Tx, error) { return &e2ePGTx{}, nil }
func (c *e2ePGConn) BeginTx(_ context.Context, _ driver.TxOptions) (driver.Tx, error) {
	return &e2ePGTx{}, nil
}
func (c *e2ePGConn) QueryContext(ctx context.Context, q string, args []driver.NamedValue) (driver.Rows, error) {
	return c.fn(ctx, q, args)
}
func (r *e2ePGRows) Columns() []string { return r.cols }
func (r *e2ePGRows) Close() error      { return nil }
func (r *e2ePGRows) Next(dest []driver.Value) error {
	if r.idx >= len(r.data) {
		return io.EOF
	}
	copy(dest, r.data[r.idx])
	r.idx++
	return nil
}

var e2ePGSeq atomic.Int64

func openE2EPG(t *testing.T, fn e2ePGQueryFunc) *sql.DB {
	t.Helper()
	name := fmt.Sprintf("e2e_pg_%d", e2ePGSeq.Add(1))
	sql.Register(name, &e2ePGDriver{fn: fn})
	db, err := sql.Open(name, "")
	if err != nil {
		t.Fatalf("sql.Open: %v", err)
	}
	db.SetMaxOpenConns(32)
	t.Cleanup(func() { _ = db.Close() })
	return db
}

type e2eCHConn struct {
	chdriver.Conn
	queryFn    func(ctx context.Context, query string, args ...any) (chdriver.Rows, error)
	queryRowFn func(ctx context.Context, query string, args ...any) chdriver.Row
}

func (c *e2eCHConn) Contributors() []string                                  { return nil }
func (c *e2eCHConn) ServerVersion() (*chdriver.ServerVersion, error)         { return nil, nil }
func (c *e2eCHConn) Select(context.Context, any, string, ...any) error       { return nil }
func (c *e2eCHConn) Exec(context.Context, string, ...any) error              { return nil }
func (c *e2eCHConn) AsyncInsert(context.Context, string, bool, ...any) error { return nil }
func (c *e2eCHConn) Ping(context.Context) error                              { return nil }
func (c *e2eCHConn) Stats() chdriver.Stats                                   { return chdriver.Stats{} }
func (c *e2eCHConn) Close() error                                            { return nil }
func (c *e2eCHConn) PrepareBatch(context.Context, string, ...chdriver.PrepareBatchOption) (chdriver.Batch, error) {
	return nil, errors.New("unused")
}
func (c *e2eCHConn) Query(ctx context.Context, q string, args ...any) (chdriver.Rows, error) {
	return c.queryFn(ctx, q, args...)
}
func (c *e2eCHConn) QueryRow(ctx context.Context, q string, args ...any) chdriver.Row {
	return c.queryRowFn(ctx, q, args...)
}

type e2eCHRow struct {
	vals []any
	err  error
}

func (r *e2eCHRow) Err() error { return r.err }
func (r *e2eCHRow) ScanStruct(any) error {
	return errors.New("unused")
}
func (r *e2eCHRow) Scan(dest ...any) error {
	if r.err != nil {
		return r.err
	}
	for i := range dest {
		if i < len(r.vals) {
			if err := assignE2EVal(dest[i], r.vals[i]); err != nil {
				return err
			}
		}
	}
	return nil
}

type e2eCHRows struct {
	cols []string
	data [][]any
	idx  int
}

func (r *e2eCHRows) Next() bool {
	if r.idx >= len(r.data) {
		return false
	}
	r.idx++
	return true
}
func (r *e2eCHRows) Scan(dest ...any) error {
	row := r.data[r.idx-1]
	for i := range dest {
		if i < len(row) {
			if err := assignE2EVal(dest[i], row[i]); err != nil {
				return err
			}
		}
	}
	return nil
}
func (r *e2eCHRows) ScanStruct(any) error               { return errors.New("unused") }
func (r *e2eCHRows) ColumnTypes() []chdriver.ColumnType { return nil }
func (r *e2eCHRows) Totals(...any) error                { return nil }
func (r *e2eCHRows) Columns() []string                  { return r.cols }
func (r *e2eCHRows) Close() error                       { return nil }
func (r *e2eCHRows) Err() error                         { return nil }
func (r *e2eCHRows) HasData() bool                      { return len(r.data) > 0 }

func assignE2EVal(dest any, src any) error {
	dv := reflect.ValueOf(dest)
	if dv.Kind() != reflect.Ptr || dv.IsNil() {
		return fmt.Errorf("dest %T not ptr", dest)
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
	return fmt.Errorf("cannot assign %T to %T", src, dest)
}

type e2eScopeResolver struct {
	sc *scope.DataScope
}

func (r e2eScopeResolver) Resolve(_ context.Context, _, _, _ string) (*scope.DataScope, error) {
	return r.sc, nil
}

// ---------------------------------------------------------------------------
// Fixture state & router wiring matching internal/routes/genome_full.go
// ---------------------------------------------------------------------------

type e2eHarness struct {
	router           http.Handler
	chDegraded       atomic.Bool
	storedSeverity   atomic.Int64 // alerts.severity of the group; 0 = none stored
	severityFilled   atomic.Bool  // true = every row of the group has a severity
	pgSummaryQueries atomic.Int64
	pgAnomalyQueries atomic.Int64
	chSeverityCalls  atomic.Int64
}

func newE2EHarness(t *testing.T, schemaName string) *e2eHarness {
	t.Helper()
	h := &e2eHarness{}

	now := time.Date(2026, 11, 26, 10, 0, 0, 0, time.UTC)
	lastSeen := now.Add(-15 * time.Minute)
	firstSeen := now.Add(-45 * 24 * time.Hour)
	activeSince := now.Add(-14 * 24 * time.Hour)
	alertCreatedRecent := now.Add(-2 * time.Hour)
	alertCreatedHistorical := now.Add(-60 * 24 * time.Hour)

	lambdaKey := "lambda:253726539249:ap-south-1:prod-order-fn"
	lambdaARN := "arn:aws:lambda:ap-south-1:253726539249:function:prod-order-fn"
	ec2Key := "ec2:253726539249:ap-south-1:prod-ec2-role"
	ec2FallbackKey := "arn:aws:ec2:ap-south-1:253726539249:instance/i-0def2222222222222"

	db := openE2EPG(t, func(ctx context.Context, q string, args []driver.NamedValue) (driver.Rows, error) {
		switch {
		// ActiveAlertDimStatuses (5 cols)
		case strings.Contains(q, "SELECT account_id, source_type, identity_name, dimension, status\nFROM dim_status"):
			rows := [][]driver.Value{{"253726539249", "LAMBDA", lambdaKey, "action_novelty", "open"}}
			if len(args) >= 2 && strings.Contains(fmt.Sprint(args[1].Value), "EC2") {
				rows = append(rows, []driver.Value{"253726539249", "EC2", ec2Key, "action_novelty", "open"})
			}
			return &e2ePGRows{
				cols: []string{"account_id", "source_type", "identity_name", "dimension", "status"},
				data: rows,
			}, nil

		// TotalOpenAnomalyGroupCounts lateral slice (4 cols)
		case strings.Contains(q, "SELECT account_id, source_type, identity_name, COUNT(*)::int\nFROM groups"):
			rows := [][]driver.Value{{"253726539249", "LAMBDA", lambdaKey, int64(7)}}
			if len(args) >= 2 && strings.Contains(fmt.Sprint(args[1].Value), "EC2") {
				rows = append(rows, []driver.Value{"253726539249", "EC2", ec2Key, int64(2)})
			}
			return &e2ePGRows{
				cols: []string{"account_id", "source_type", "identity_name", "cnt"},
				data: rows,
			}, nil

		// GroupedAnomalyStats lateral slice (7 cols)
		case strings.Contains(q, "date_trunc('day', latest_at AT TIME ZONE 'UTC') AS day, COUNT(*)"):
			return &e2ePGRows{
				cols: []string{"account_id", "source_type", "identity_name", "dimension", "status", "day", "cnt"},
				data: [][]driver.Value{
					{"253726539249", "LAMBDA", lambdaKey, "action_novelty", "open", time.Date(2026, 11, 26, 0, 0, 0, 0, time.UTC), int64(3)},
				},
			}, nil

		// DailyAnomalyGroups lateral slice (2 cols)
		case strings.Contains(q, "SELECT day, COUNT(*) FROM daily GROUP BY day"):
			return &e2ePGRows{
				cols: []string{"day", "cnt"},
				data: [][]driver.Value{
					{time.Date(2026, 11, 26, 0, 0, 0, 0, time.UTC), int64(3)},
				},
			}, nil

		// anomalylist groupedRowsSkipScan lateral slice (14 cols)
		case strings.Contains(q, "LEAST(bg.slice_min_at, COALESCE(win_floor.earliest_at, bg.slice_min_at)) AS first_detected_at"):
			h.pgAnomalyQueries.Add(1)
			return &e2ePGRows{
				cols: []string{
					"account_id", "source_type", "identity_name", "dimension", "status",
					"observed_value", "capped_count", "latest_detected_at", "first_detected_at",
					"latest_id", "latest_metadata", "sample_event_ids",
					"max_severity", "severity_missing",
				},
				data: [][]driver.Value{
					{
						"253726539249", "LAMBDA", lambdaKey, "action_novelty", "open",
						`{"action":"iam:PassRole"}`, int64(4), alertCreatedRecent, alertCreatedHistorical,
						int64(501), []byte(`{"severity":"critical","region":"ap-south-1"}`),
						"{ev-501,ev-502,ev-503,ev-504}",
						h.storedSeverity.Load(), !h.severityFilled.Load(),
					},
				},
			}, nil

		// queryIdentitiesByARNBatch (8 columns!)
		case strings.Contains(q, "SELECT DISTINCT ON (i.account_id, i.arn)") && strings.Contains(q, `"identities"`):
			return &e2ePGRows{
				cols: []string{"id", "arn", "name", "identity_type", "account_id", "region", "status", "last_seen_at"},
				data: [][]driver.Value{
					{
						"id-lambda-1", lambdaARN,
						"prod-order-fn", "lambda_function", "253726539249", "ap-south-1", "active",
						lastSeen.Add(-1 * time.Hour),
					},
					{
						"id-ec2-1", "arn:aws:ec2:ap-south-1:253726539249:instance/i-0abc1111111111111",
						"prod-worker-a", "ec2_instance", "253726539249", "ap-south-1", "active",
						lastSeen.Add(-2 * time.Hour),
					},
					{
						"id-ec2-2", ec2FallbackKey,
						"prod-worker-b", "ec2_instance", "253726539249", "ap-south-1", "active",
						lastSeen.Add(-3 * time.Hour),
					},
				},
			}, nil

		// LatestIdentities (9 columns including type_attributes!)
		case strings.Contains(q, `FROM "`+schemaName+`"."identities"`):
			return &e2ePGRows{
				cols: []string{"id", "arn", "name", "identity_type", "account_id", "region", "status", "type_attributes", "last_seen_at"},
				data: [][]driver.Value{
					{
						"id-lambda-1", lambdaARN,
						"prod-order-fn", "lambda_function", "253726539249", "ap-south-1", "active",
						[]byte(`{"function_name":"prod-order-fn"}`), lastSeen.Add(-1 * time.Hour),
					},
					{
						"id-ec2-1", "arn:aws:ec2:ap-south-1:253726539249:instance/i-0abc1111111111111",
						"prod-worker-a", "ec2_instance", "253726539249", "ap-south-1", "active",
						[]byte(`{"role_name":"prod-ec2-role"}`), lastSeen.Add(-2 * time.Hour),
					},
					{
						"id-ec2-2", ec2FallbackKey,
						"prod-worker-b", "ec2_instance", "253726539249", "ap-south-1", "active",
						[]byte(`{"role_name":"prod-ec2-role"}`), lastSeen.Add(-3 * time.Hour),
					},
				},
			}, nil

		case strings.Contains(q, `"identity_credentials"`):
			return &e2ePGRows{
				cols: []string{"identity_id", "binding_type", "binding_source", "credential_arn", "is_primary"},
				data: [][]driver.Value{
					{"id-lambda-1", "execution_role", "lambda", "arn:aws:iam::253726539249:role/prod-order-exec-role", true},
					{"id-ec2-1", "task_role", "ec2", "arn:aws:iam::253726539249:role/prod-ec2-role", true},
					{"id-ec2-2", "task_role", "ec2", "arn:aws:iam::253726539249:role/prod-ec2-role", true},
				},
			}, nil

		case strings.Contains(q, "baseline_established") && strings.Contains(q, `"baseline_versions"`):
			h.pgSummaryQueries.Add(1)
			return &e2ePGRows{
				cols: []string{"account_id", "source_type", "identity_name", "event", "occurred_at", "version"},
				data: [][]driver.Value{
					{"253726539249", "LAMBDA", lambdaKey, "baseline_version_published", activeSince, int64(3)},
				},
			}, nil

		case strings.Contains(q, `"baseline_versions"`):
			return &e2ePGRows{
				cols: []string{"source_type", "identity_name", "version", "published_at"},
				data: [][]driver.Value{
					{"LAMBDA", lambdaKey, int64(3), activeSince},
				},
			}, nil

		case strings.Contains(q, "SELECT b.source_type, b.identity_name, b.status, b.built_days, b.required_days"):
			return &e2ePGRows{
				cols: []string{"source_type", "identity_name", "status", "built_days", "required_days"},
				data: [][]driver.Value{
					{"LAMBDA", lambdaKey, "ACTIVE", int64(14), int64(14)},
				},
			}, nil

		case strings.Contains(q, "SELECT b.source_type, b.identity_name, b.first_seen_date, b.active_since"):
			return &e2ePGRows{
				cols: []string{"source_type", "identity_name", "first_seen_date", "active_since"},
				data: [][]driver.Value{
					{"LAMBDA", lambdaKey, firstSeen, activeSince},
				},
			}, nil

		case strings.Contains(q, `"baselines"`):
			return &e2ePGRows{
				cols: []string{
					"account_id", "source_type", "identity_name", "status",
					"built_days", "required_days", "days_remaining",
					"first_seen_date", "active_since", "updated_at",
				},
				data: [][]driver.Value{
					{"253726539249", "LAMBDA", lambdaKey, "ACTIVE", int64(14), int64(14), int64(0), firstSeen, activeSince, now},
					{"253726539249", "EC2", ec2Key, "ACTIVE", int64(14), int64(14), int64(0), firstSeen, activeSince, now},
					{"253726539249", "EC2", ec2FallbackKey, "ACTIVE", int64(14), int64(14), int64(0), firstSeen, activeSince, now},
				},
			}, nil

		case strings.Contains(q, `"identity_risk_scores"`):
			if strings.Contains(q, "risk_factors") || strings.Contains(q, "s.id ") || strings.Contains(q, "s.id,") || strings.Contains(q, "s.id\n") {
				return nil, fmt.Errorf("identity_risk_scores query referenced non-existent column: %s", q)
			}
			return &e2ePGRows{
				cols: []string{
					"source_type", "identity_name", "risk_score", "severity", "score_status",
					"event_count", "anomalous_event_count",
					"window_start", "window_end", "computed_at",
				},
				data: [][]driver.Value{
					{"LAMBDA", lambdaKey, int64(83), "CRITICAL", "computed", int64(480), int64(7), now.Add(-24 * time.Hour), now, now},
					{"EC2", ec2Key, int64(48), "MEDIUM", "computed", int64(120), int64(2), now.Add(-24 * time.Hour), now, now},
				},
			}, nil

		case strings.Contains(q, `"daily_stats"`):
			return &e2ePGRows{
				cols: []string{"coalesce"},
				data: [][]driver.Value{{int64(12500)}},
			}, nil

		case strings.Contains(q, `"identity_drift_scores"`):
			return &e2ePGRows{
				cols: []string{"model_confidence"},
				data: [][]driver.Value{{"0.94"}},
			}, nil

		case strings.Contains(q, `INSERT INTO "`+schemaName+`"."alert_feedback"`):
			return &e2ePGRows{
				cols: []string{"source_type", "event_id", "decision", "approved_for_baseline", "reviewer", "reason", "baseline_version", "created_at", "updated_at"},
				data: [][]driver.Value{
					{"LAMBDA", "ev-501", "legitimate", true, "secops@arena.test", "scheduled migration", nil, now, now},
				},
			}, nil

		case strings.Contains(q, `FROM "`+schemaName+`"."alert_feedback"`):
			return &e2ePGRows{
				cols: []string{"source_type", "event_id", "decision", "approved_for_baseline", "reviewer", "reason", "baseline_version", "created_at", "updated_at"},
				data: [][]driver.Value{
					{"LAMBDA", "ev-501", "legitimate", true, "secops@arena.test", "scheduled migration", nil, now, now},
				},
			}, nil

		case strings.Contains(q, `WHERE a.id = $1 AND a.account_id = ANY($2::text[])`):
			return &e2ePGRows{
				cols: []string{
					"account_id", "id", "source_type", "identity_name", "event_id", "request_id",
					"dimension", "score", "reason", "baseline_value", "observed_value",
					"identity_metadata", "window_start", "window_end", "status", "created_at",
				},
				data: [][]driver.Value{
					{
						"253726539249", int64(501), "LAMBDA", lambdaKey, "ev-501", "req-501",
						"action_novelty", float64(91.2), "unusual iam:PassRole call",
						[]byte(`{"allowed":["s3:GetObject"]}`), []byte(`{"action":"iam:PassRole"}`),
						[]byte(`{"severity":"critical","region":"ap-south-1"}`),
						alertCreatedRecent.Add(-5 * time.Minute), alertCreatedRecent, "open", alertCreatedRecent,
					},
				},
			}, nil

		// identitytimeline recursive dimension breakdown
		case strings.Contains(q, "dg.latest_occurred_at") && strings.Contains(q, "latest_row.id AS latest_id"):
			return &e2ePGRows{
				cols: []string{"dimension", "alert_count", "open_count", "latest_occurred_at", "latest_id", "latest_reason"},
				data: [][]driver.Value{
					{"action_novelty", int64(9), int64(7), alertCreatedRecent, int64(501), "unusual iam:PassRole call"},
				},
			}, nil

		// dashboardsummary / identitysummary open count
		case strings.Contains(q, "SELECT COUNT(*) FROM") && strings.Contains(q, `"alerts"`):
			return &e2ePGRows{
				cols: []string{"count"},
				data: [][]driver.Value{{int64(7)}},
			}, nil

		// OpenAlertsByDimension
		case strings.Contains(q, "SELECT a.dimension, COUNT(*) FROM"):
			return &e2ePGRows{
				cols: []string{"dimension", "count"},
				data: [][]driver.Value{{"action_novelty", int64(4)}},
			}, nil

		// AlertsByDay / AnomaliesByDay
		case strings.Contains(q, "date_trunc('day', a.created_at AT TIME ZONE 'UTC')"):
			return &e2ePGRows{
				cols: []string{"day", "count"},
				data: [][]driver.Value{{time.Date(2026, 11, 26, 0, 0, 0, 0, time.UTC), int64(4)}},
			}, nil

		// dashboardsummary OpenAlertRows
		case strings.Contains(q, "LOWER(\n\t\t\tTRIM(a.status)\n\t\t) = 'open'"):
			return &e2ePGRows{
				cols: []string{
					"id", "source_type", "identity_name", "event_id", "request_id",
					"dimension", "score", "reason", "baseline_value", "observed_value",
					"identity_metadata", "window_start", "window_end", "status", "created_at",
				},
				data: [][]driver.Value{
					{
						int64(501), "LAMBDA", lambdaKey, "ev-501", "req-501",
						"action_novelty", float64(91.2), "unusual iam:PassRole call",
						[]byte(`{"allowed":["s3:GetObject"]}`), []byte(`{"action":"iam:PassRole"}`),
						[]byte(`{"severity":"critical"}`),
						alertCreatedRecent.Add(-5 * time.Minute), alertCreatedRecent, "open", alertCreatedRecent,
					},
				},
			}, nil
		}
		return &e2ePGRows{cols: []string{"ok"}, data: nil}, nil
	})

	serverlessFactRows := [][]any{
		{
			"LAMBDA", lambdaARN,
			[]string{lambdaARN, "prod-order-fn"},
			&lastSeen, lambdaARN,
			lambdaKey, "253726539249", "ap-south-1",
		},
	}

	richFactRows := [][]any{
		{
			"EC2", ec2Key,
			[]string{"arn:aws:sts::253726539249:assumed-role/prod-ec2-role/i-0abc1111111111111"},
			&lastSeen, "arn:aws:sts::253726539249:assumed-role/prod-ec2-role/i-0abc1111111111111",
			ec2Key, "prod-worker-a", "", "", "", "",
			"arn:aws:iam::253726539249:role/prod-ec2-role", "EC2_INSTANCE_PROFILE", "",
			"", "arn:aws:ec2:ap-south-1:253726539249:instance/i-0abc1111111111111",
			"253726539249", "ap-south-1",
		},
		{
			// Has baseline key == identities.arn (prod-worker-b), BUT empty instance_arn -> MUST fail closed!
			"EC2", ec2FallbackKey,
			[]string{ec2FallbackKey},
			&lastSeen, ec2FallbackKey,
			"", "", "", "", "", "", "", "", "",
			"", "",
			"253726539249", "ap-south-1",
		},
	}

	chConn := &e2eCHConn{
		queryRowFn: func(ctx context.Context, q string, args ...any) chdriver.Row {
			if h.chDegraded.Load() {
				return &e2eCHRow{err: context.DeadlineExceeded}
			}
			switch {
			case strings.Contains(q, "uniqCombined64(event_id)"):
				return &e2eCHRow{vals: []any{uint64(480)}}
			case strings.Contains(q, "maxOrNull(event_time)"):
				return &e2eCHRow{vals: []any{&lastSeen}}
			}
			return &e2eCHRow{vals: []any{uint64(0)}}
		},
		queryFn: func(ctx context.Context, q string, args ...any) (chdriver.Rows, error) {
			if h.chDegraded.Load() {
				return nil, context.DeadlineExceeded
			}
			switch {
			// TypicalActions on log_events
			case strings.Contains(q, "GROUP BY ev_source, ev_name"):
				return &e2eCHRows{
					cols: []string{"ev_source", "ev_name", "calls"},
					data: [][]any{
						{"s3.amazonaws.com", "GetObject", uint64(420)},
						{"dynamodb.amazonaws.com", "PutItem", uint64(60)},
					},
				}, nil

			// ActivitySchedule on log_events
			case strings.Contains(q, "GROUP BY day_of_week, hour"):
				return &e2eCHRows{
					cols: []string{"day_of_week", "hour", "calls"},
					data: [][]any{{uint8(4), uint8(10), uint64(480)}},
				}, nil

			// Volume / FleetVolume on log_events
			case strings.Contains(q, "GROUP BY bucket"):
				return &e2eCHRows{
					cols: []string{"bucket", "calls"},
					data: [][]any{
						{now.Truncate(time.Hour).Add(-1 * time.Hour), uint64(210)},
						{now.Truncate(time.Hour), uint64(270)},
					},
				}, nil

			// TypicalResources (bounded LIMIT 100000)
			case strings.Contains(q, "top_resource_type"):
				return &e2eCHRows{
					cols: []string{"resource_arn", "calls", "top_resource_type"},
					data: [][]any{{"arn:aws:s3:::orders-bucket", uint64(420), "s3_bucket"}},
				}, nil

			// Fingerprint (bounded LIMIT 100000)
			case strings.Contains(q, "JSONExtractKeysAndValuesRaw"):
				return &e2eCHRows{
					cols: []string{"dimension", "value", "calls"},
					data: [][]any{{"region", "ap-south-1", uint64(480)}},
				}, nil

			// RecentCalls (bounded inner_limit)
			case strings.Contains(q, "LIMIT {page_limit:UInt32}"):
				score := uint8(15)
				return &e2eCHRows{
					cols: []string{"event_id", "event_time", "ev_name", "ev_source", "source_ip", "region", "resource_arns", "ev_risk_status", "event_risk_score"},
					data: [][]any{
						{"ev-900", lastSeen, "GetObject", "s3.amazonaws.com", "10.0.1.12", "ap-south-1", "arn:aws:s3:::orders-bucket", "normal", &score},
					},
				}, nil

			// EventsByID (anomalydetail / anomalyevidence)
			case strings.Contains(q, "provenance_confidence") && strings.Contains(q, "risk_reasons_json"):
				score := uint8(92)
				return &e2eCHRows{
					cols: []string{
						"event_id", "event_time", "src", "identity_name", "account_id", "region",
						"source_ip", "user_agent", "ev_source", "ev_name", "request_id", "resource_arns",
						"role_arn", "provenance_confidence", "event_risk_score", "ev_risk_severity",
						"ev_risk_status", "risk_reasons_json", "risk_components_json",
					},
					data: [][]any{
						{
							"ev-501", alertCreatedRecent, "LAMBDA", lambdaARN, "253726539249", "ap-south-1",
							"10.0.4.9", "aws-sdk-go/v2", "iam.amazonaws.com", "PassRole", "req-501",
							"arn:aws:iam::253726539249:role/admin", "arn:aws:iam::253726539249:role/prod-order-exec-role",
							uint8(95), &score, "critical", "anomalous", `["action_novelty"]`, `{"novelty":92}`,
						},
					},
				}, nil

			// AlertRiskEventsForAccountsSince (single PK-ordered query + negative caching!)
			case strings.Contains(q, "ev_risk_severity") && strings.Contains(q, "LIMIT 1 BY event_id"):
				h.chSeverityCalls.Add(1)
				return &e2eCHRows{
					cols: []string{"event_id", "ev_risk_status", "ev_risk_severity", "ev_region"},
					data: [][]any{
						{"ev-501", "anomalous", "critical", "ap-south-1"},
					},
				}, nil

			// Rich GenomeWorkloadFacts (ECS/EC2/IAM -> 18 cols)
			case strings.Contains(q, "instance_profile_arn"):
				if strings.Contains(q, "event_time <") && !strings.Contains(q, "event_time >=") {
					return &e2eCHRows{data: nil}, nil
				}
				return &e2eCHRows{data: richFactRows}, nil

			// Serverless GenomeWorkloadFacts (LAMBDA -> 8 cols)
			case strings.Contains(q, "maxOrNull(event_time) AS last_seen"):
				return &e2eCHRows{data: serverlessFactRows}, nil
			}
			return &e2eCHRows{cols: []string{"ok"}, data: nil}, nil
		},
	}

	events := common.NewMonitoringEventsWithConn(chConn, "bimasugam_clickhouse", schemaName+"_events", 2*time.Second, nil)
	common.SetDefaultMonitoringEvents(events)
	sumEvents := summarycommon.NewMonitoringEventsWithConn(chConn, "bimasugam_clickhouse", schemaName+"_events", 2*time.Second)

	sc := &scope.DataScope{
		DB:         db,
		Schema:     schemaName,
		AccountIDs: []string{"253726539249"},
		Regions:    []string{"", "ap-south-1", "us-east-1"},
	}
	resolver := e2eScopeResolver{sc: sc}

	// Wire all 12 Genome endpoints identically to internal/routes/{routes,genome_full}.go
	commonLookup := common.NewMonitoredIdentityLookupWithEvents(resolver, events)
	dashRepo := summarycommon.NewDashboardSummaryRepository()
	sumLookup := summarycommon.NewMonitoredIdentityLookup(dashRepo, resolver)

	dashSumH := dashboardsummary.NewDashboardSummaryHandler(
		dashboardsummary.NewDashboardSummaryService(dashRepo, resolver, sumEvents, events),
	)
	dashActH := dashboardactivity.NewHandler(
		dashboardactivity.NewService(commonLookup, dashboardactivity.NewRepository(), events),
	)
	idListH := identitylist.NewHandler(
		identitylist.NewService(commonLookup, identitylist.NewRepository(), events),
	)
	idSumH := identitysummary.NewIdentitySummaryHandler(
		identitysummary.NewIdentitySummaryService(sumLookup, identitysummary.NewIdentitySummaryRepository(), sumEvents),
	)
	idGenomeH := identitygenome.NewIdentityGenomeHandler(
		identitygenome.NewIdentityGenomeService(sumLookup, sumEvents),
	)
	idActH := identityactivity.NewIdentityActivityHandler(
		identityactivity.NewIdentityActivityService(sumLookup, sumEvents),
	)
	idBaseH := identitybaseline.NewHandler(
		identitybaseline.NewService(commonLookup, identitybaseline.NewRepository()),
	)
	idTimeH := identitytimeline.NewIdentityTimelineHandler(
		identitytimeline.NewIdentityTimelineService(sumLookup, identitytimeline.NewIdentityTimelineRepository(), sumEvents),
	)
	anomListH := anomalylist.NewHandler(
		anomalylist.NewService(commonLookup, anomalylist.NewRepository(), events),
	)
	anomDetailH := anomalydetail.NewHandler(
		anomalydetail.NewService(commonLookup, anomalydetail.NewRepository(), events),
	)
	anomEvidH := anomalyevidence.NewHandler(
		anomalyevidence.NewService(commonLookup, anomalyevidence.NewRepository(), events),
	)
	anomFbH := anomalyfeedback.NewHandler(
		anomalyfeedback.NewService(anomalyfeedback.NewRepository(), resolver),
	)

	root := mux.NewRouter()
	root.Use(func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, req *http.Request) {
			claims := &jwt.CustomClaims{
				UserID:   "secops@arena.test",
				Email:    "secops@arena.test",
				TenantID: "tenant-" + schemaName,
				DBName:   schemaName,
				Role:     "admin",
			}
			ctx := context.WithValue(req.Context(), middleware.UserClaimsKey, claims)
			next.ServeHTTP(w, req.WithContext(ctx))
		})
	})

	r := root.PathPrefix("/api/v1/genome").Subrouter()
	r.HandleFunc("/dashboard/summary", dashSumH.Get).Methods(http.MethodGet)
	r.HandleFunc("/dashboard/activity", dashActH.Get).Methods(http.MethodGet)
	r.HandleFunc("/identities", idListH.Get).Methods(http.MethodGet)
	r.HandleFunc("/identities/{source_type}/{identity_name:.+}/baseline", idBaseH.Get).Methods(http.MethodGet)
	r.HandleFunc("/anomalies", anomListH.Get).Methods(http.MethodGet)
	r.HandleFunc("/anomalies/{alert_id}", anomDetailH.Get).Methods(http.MethodGet)
	r.HandleFunc("/anomalies/{alert_id}/evidence", anomEvidH.Get).Methods(http.MethodGet)
	r.HandleFunc("/anomalies/{alert_id}/feedback", anomFbH.Post).Methods(http.MethodPost)
	r.HandleFunc("/identities/{source_type}/{identity_name:.+}/activity", idActH.Get).Methods(http.MethodGet)
	r.HandleFunc("/identities/{source_type}/{identity_name:.+}/genome", idGenomeH.Get).Methods(http.MethodGet)
	r.HandleFunc("/identities/{source_type}/{identity_name:.+}/timeline", idTimeH.Get).Methods(http.MethodGet)
	r.HandleFunc("/identities/{source_type}/{identity_name:.+}", idSumH.Get).Methods(http.MethodGet)

	h.router = root
	return h
}

func doReq(t *testing.T, router http.Handler, method, path string, body []byte) (int, map[string]any) {
	t.Helper()
	var rdr io.Reader
	if body != nil {
		rdr = bytes.NewReader(body)
	}
	req := httptest.NewRequest(method, path, rdr)
	if body != nil {
		req.Header.Set("Content-Type", "application/json")
	}
	req.Header.Set("X-Request-ID", "req_e2e_test")
	rec := httptest.NewRecorder()
	router.ServeHTTP(rec, req)

	var decoded map[string]any
	if err := json.Unmarshal(rec.Body.Bytes(), &decoded); err != nil {
		t.Fatalf("%s %s (status=%d) invalid JSON %q: %v", method, path, rec.Code, rec.Body.String(), err)
	}
	return rec.Code, decoded
}

// ---------------------------------------------------------------------------
// E2E Test 1: All 12 Genome HTTP Endpoints Contract, Consistency & Guardrails
// ---------------------------------------------------------------------------

func TestAll12GenomeEndpointsEndToEndContractAndConsistency(t *testing.T) {
	h := newE2EHarness(t, "tenant_e2e_12ep")

	// 1. GET /api/v1/genome/dashboard/summary
	code, sumBody := doReq(t, h.router, http.MethodGet, "/api/v1/genome/dashboard/summary", nil)
	if code != http.StatusOK {
		t.Fatalf("dashboard/summary status=%d body=%v", code, sumBody)
	}
	if sumBody["data"] == nil {
		t.Fatalf("dashboard/summary missing data envelope: %v", sumBody)
	}

	// 2. GET /api/v1/genome/dashboard/activity
	code, actBody := doReq(t, h.router, http.MethodGet, "/api/v1/genome/dashboard/activity?from=2026-11-25T00:00:00Z&to=2026-11-26T12:00:00Z", nil)
	if code != http.StatusOK {
		t.Fatalf("dashboard/activity status=%d body=%v", code, actBody)
	}

	// 3. GET /api/v1/genome/identities (default omitted from/to -> all-time open_anomaly_count)
	code, listBody := doReq(t, h.router, http.MethodGet, "/api/v1/genome/identities", nil)
	if code != http.StatusOK {
		t.Fatalf("identities list status=%d body=%v", code, listBody)
	}
	listData, _ := listBody["data"].(map[string]any)
	items, _ := listData["items"].([]any)
	if len(items) != 2 {
		// Strict EC2 mapping check: prod-worker-a matches instance_arn i-0abc1111111111111,
		// whereas prod-worker-b (i-0def2222222222222) MUST NOT match without CH instance_arn!
		// So mapped identities are strictly [prod-order-fn, prod-worker-a] = 2!
		t.Fatalf("expected strictly 2 mapped identities (1 lambda + 1 exact-instance EC2), got %d: %v", len(items), items)
	}

	const lambdaRouteKey = "lambda:253726539249:ap-south-1:prod-order-fn"
	var lambdaListItem map[string]any
	for _, raw := range items {
		m, _ := raw.(map[string]any)
		if m["identity_name"] == lambdaRouteKey {
			lambdaListItem = m
		}
		if m["display_name"] == "prod-worker-b" {
			t.Fatalf("prod-worker-b must NOT be mapped without CH instance_arn: %v", m)
		}
	}
	if lambdaListItem == nil {
		t.Fatalf("prod-order-fn missing from identity list: %v", items)
	}
	listOpenCount, _ := lambdaListItem["open_anomaly_count"].(float64)
	if int(listOpenCount) != 7 {
		t.Fatalf("expected all-time open_anomaly_count=7 when from/to omitted, got %v", lambdaListItem["open_anomaly_count"])
	}
	listLastSeen, _ := lambdaListItem["last_seen"].(string)
	if listLastSeen == "" {
		t.Fatalf("expected non-empty last_seen on identity list item: %v", lambdaListItem)
	}

	// 3b. GET /api/v1/genome/identities?from=...&to=... (explicit window -> windowed open_anomaly_count=3)
	code, winListBody := doReq(t, h.router, http.MethodGet, "/api/v1/genome/identities?from=2026-11-26T00:00:00Z&to=2026-11-26T12:00:00Z", nil)
	if code != http.StatusOK {
		t.Fatalf("windowed identities list status=%d body=%v", code, winListBody)
	}
	winItems, _ := winListBody["data"].(map[string]any)["items"].([]any)
	for _, raw := range winItems {
		m, _ := raw.(map[string]any)
		if m["identity_name"] == lambdaRouteKey {
			if int(m["open_anomaly_count"].(float64)) != 3 {
				t.Fatalf("expected windowed open_anomaly_count=3, got %v", m["open_anomaly_count"])
			}
		}
	}

	// 4. GET /api/v1/genome/identities/{source_type}/{identity_name} (identitysummary parity check!)
	code, idSumBody := doReq(t, h.router, http.MethodGet, "/api/v1/genome/identities/LAMBDA/"+lambdaRouteKey, nil)
	if code != http.StatusOK {
		t.Fatalf("identity summary status=%d body=%v", code, idSumBody)
	}
	idSumData, _ := idSumBody["data"].(map[string]any)
	headline, _ := idSumData["headline_metrics"].(map[string]any)
	if headline["last_seen"] != listLastSeen {
		t.Fatalf("last_seen mismatch between identitylist (%v) and identitysummary (%v)", listLastSeen, headline["last_seen"])
	}
	if int(headline["open_anomalies"].(float64)) != int(listOpenCount) {
		t.Fatalf("open anomaly parity mismatch: identitylist=%v vs identitysummary=%v", listOpenCount, headline["open_anomalies"])
	}

	// 5. GET /api/v1/genome/identities/{source_type}/{identity_name}/genome
	code, genomeBody := doReq(t, h.router, http.MethodGet, "/api/v1/genome/identities/LAMBDA/"+lambdaRouteKey+"/genome", nil)
	if code != http.StatusOK {
		t.Fatalf("identity genome status=%d body=%v", code, genomeBody)
	}

	// 6. GET /api/v1/genome/identities/{source_type}/{identity_name}/activity
	code, idActBody := doReq(t, h.router, http.MethodGet, "/api/v1/genome/identities/LAMBDA/"+lambdaRouteKey+"/activity", nil)
	if code != http.StatusOK {
		t.Fatalf("identity activity status=%d body=%v", code, idActBody)
	}

	// 7. GET /api/v1/genome/identities/{source_type}/{identity_name}/baseline
	code, idBaseBody := doReq(t, h.router, http.MethodGet, "/api/v1/genome/identities/LAMBDA/"+lambdaRouteKey+"/baseline", nil)
	if code != http.StatusOK {
		t.Fatalf("identity baseline status=%d body=%v", code, idBaseBody)
	}

	// 8. GET /api/v1/genome/identities/{source_type}/{identity_name}/timeline
	code, idTimeBody := doReq(t, h.router, http.MethodGet, "/api/v1/genome/identities/LAMBDA/"+lambdaRouteKey+"/timeline", nil)
	if code != http.StatusOK {
		t.Fatalf("identity timeline status=%d body=%v", code, idTimeBody)
	}

	// 9. GET /api/v1/genome/anomalies (verifies single PK-ordered CH batch + negative cache!)
	chSevBefore := h.chSeverityCalls.Load()
	code, anomBody := doReq(t, h.router, http.MethodGet, "/api/v1/genome/anomalies", nil)
	if code != http.StatusOK {
		t.Fatalf("anomalies list status=%d body=%v", code, anomBody)
	}
	if h.chSeverityCalls.Load()-chSevBefore > 1 {
		t.Fatalf("expected at most 1 ClickHouse PK batch for /anomalies, got %d", h.chSeverityCalls.Load()-chSevBefore)
	}

	// 10. GET /api/v1/genome/anomalies/{alert_id}
	code, detailBody := doReq(t, h.router, http.MethodGet, "/api/v1/genome/anomalies/501", nil)
	if code != http.StatusOK {
		t.Fatalf("anomaly detail status=%d body=%v", code, detailBody)
	}

	// 11. GET /api/v1/genome/anomalies/{alert_id}/evidence
	code, evidBody := doReq(t, h.router, http.MethodGet, "/api/v1/genome/anomalies/501/evidence", nil)
	if code != http.StatusOK {
		t.Fatalf("anomaly evidence status=%d body=%v", code, evidBody)
	}

	// 12. POST /api/v1/genome/anomalies/{alert_id}/feedback
	fbPayload := []byte(`{"decision":"legitimate","approved_for_baseline":true,"reason":"scheduled migration"}`)
	code, fbBody := doReq(t, h.router, http.MethodPost, "/api/v1/genome/anomalies/501/feedback", fbPayload)
	if code != http.StatusOK {
		t.Fatalf("anomaly feedback status=%d body=%v", code, fbBody)
	}
}

// ---------------------------------------------------------------------------
// E2E Test 2: 40-Goroutine Concurrent Fan-Out Stress & SWR Singleflight Dedup
// ---------------------------------------------------------------------------

func TestConcurrent40RequestDashboardFanOutRaceAndSWRDedup(t *testing.T) {
	h := newE2EHarness(t, "tenant_e2e_fanout")
	const lambdaRouteKey = "lambda:253726539249:ap-south-1:prod-order-fn"

	endpoints := []string{
		"/api/v1/genome/dashboard/summary",
		"/api/v1/genome/dashboard/activity?from=2026-11-25T00:00:00Z&to=2026-11-26T12:00:00Z",
		"/api/v1/genome/identities",
		"/api/v1/genome/identities/LAMBDA/" + lambdaRouteKey,
		"/api/v1/genome/identities/LAMBDA/" + lambdaRouteKey + "/genome",
		"/api/v1/genome/identities/LAMBDA/" + lambdaRouteKey + "/activity",
		"/api/v1/genome/identities/LAMBDA/" + lambdaRouteKey + "/baseline",
		"/api/v1/genome/identities/LAMBDA/" + lambdaRouteKey + "/timeline",
		"/api/v1/genome/anomalies",
		"/api/v1/genome/anomalies/501",
	}

	var wg sync.WaitGroup
	errs := make(chan error, 40)
	for i := 0; i < 40; i++ {
		ep := endpoints[i%len(endpoints)]
		wg.Add(1)
		go func(path string) {
			defer wg.Done()
			req := httptest.NewRequest(http.MethodGet, path, nil)
			rec := httptest.NewRecorder()
			h.router.ServeHTTP(rec, req)
			if rec.Code != http.StatusOK {
				errs <- fmt.Errorf("GET %s failed with status=%d body=%s", path, rec.Code, rec.Body.String())
			}
		}(ep)
	}
	wg.Wait()
	close(errs)
	for err := range errs {
		t.Fatal(err)
	}

	// 4 concurrent requests hit /dashboard/summary (which also queries 24h anomalies)
	// and 4 hit /anomalies (omitted 30d window):
	// SWR cache + singleflight must deduplicate PG work to 1 query for /dashboard/summary
	// and at most 2 group queries across all 8 anomaly-reading calls (1 per distinct window)!
	if got := h.pgSummaryQueries.Load(); got != 1 {
		t.Fatalf("expected SWR singleflight to deduplicate 4 concurrent dashboard/summary calls into 1 PG query, got %d", got)
	}
	if got := h.pgAnomalyQueries.Load(); got < 1 || got > 2 {
		t.Fatalf("expected SWR singleflight to deduplicate 8 concurrent anomaly-reading calls (2 windows x 4 calls) into <=2 PG queries, got %d", got)
	}
}

// ---------------------------------------------------------------------------
// E2E Test 3: Degraded ClickHouse Timeout & Cache-Poison Protection
// ---------------------------------------------------------------------------

func TestDegradedClickHouseResilienceAndCacheRecovery(t *testing.T) {
	h := newE2EHarness(t, "tenant_e2e_degraded")
	h.chDegraded.Store(true)

	// Under complete ClickHouse timeout on cold cache:
	// Both LAMBDA (ch.identity_name == identities.arn ONLY) and EC2 (ch.instance_arn == identities.arn ONLY)
	// fail closed cleanly with 200 OK and 0 false mappings, without poisoning the SWR cache!
	code, listBody := doReq(t, h.router, http.MethodGet, "/api/v1/genome/identities", nil)
	if code != http.StatusOK {
		t.Fatalf("expected 200 OK on /identities during ClickHouse timeout, got %d: %v", code, listBody)
	}
	items, _ := listBody["data"].(map[string]any)["items"].([]any)
	if len(items) != 0 {
		t.Fatalf("expected 0 fail-closed identities during cold-cache CH outage, got %d: %v", len(items), items)
	}

	code, anomBody := doReq(t, h.router, http.MethodGet, "/api/v1/genome/anomalies", nil)
	if code != http.StatusOK {
		t.Fatalf("expected 200 OK on /anomalies during ClickHouse timeout, got %d: %v", code, anomBody)
	}

	// Now recover ClickHouse: verify caches were NOT poisoned during outage!
	h.chDegraded.Store(false)

	code, recoveredBody := doReq(t, h.router, http.MethodGet, "/api/v1/genome/identities", nil)
	if code != http.StatusOK {
		t.Fatalf("expected 200 OK after ClickHouse recovery, got %d", code)
	}
	recoveredItems, _ := recoveredBody["data"].(map[string]any)["items"].([]any)
	if len(recoveredItems) != 2 {
		t.Fatalf("expected immediate recovery to 2 mapped identities (no poisoned cache), got %d: %v", len(recoveredItems), recoveredItems)
	}
}

// ---------------------------------------------------------------------------
// E2E Test 4: Severity comes from alerts.severity; ClickHouse only fills gaps
// ---------------------------------------------------------------------------

func TestAnomalyListSeverityFromAlertsRow(t *testing.T) {
	for _, tc := range []struct {
		name    string
		stored  int64
		filled  bool
		want    string
		chReads int64
	}{
		{"stored", 3, true, "High", 0},
		{"empty", 0, false, "Critical", 1}, // the fake ClickHouse event is critical
		{"mixed", 2, false, "Critical", 1},
	} {
		t.Run(tc.name, func(t *testing.T) {
			h := newE2EHarness(t, "tenant_e2e_severity_"+tc.name)
			h.storedSeverity.Store(tc.stored)
			h.severityFilled.Store(tc.filled)
			code, body := doReq(t, h.router, http.MethodGet, "/api/v1/genome/anomalies", nil)
			if code != http.StatusOK {
				t.Fatalf("status=%d body=%v", code, body)
			}
			data, _ := json.Marshal(body["data"])
			if !strings.Contains(string(data), `"severity":"`+tc.want+`"`) {
				t.Fatalf("want severity %s, got %s", tc.want, data)
			}
			if got := int64(h.chSeverityCalls.Load()); got != tc.chReads {
				t.Fatalf("want %d ClickHouse severity reads, got %d", tc.chReads, got)
			}
		})
	}
}
