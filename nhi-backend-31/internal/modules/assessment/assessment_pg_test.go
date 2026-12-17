package assessment

import (
	"bytes"
	"compress/zlib"
	"context"
	"database/sql"
	"encoding/json"
	"io"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"strings"
	"testing"

	"github.com/gorilla/mux"

	"nhi-backend-api/internal/platform/jwt"
	"nhi-backend-api/internal/platform/middleware"
)

// Runs against a real PostgreSQL with row security on, as the guide sets it:
//
//	AWSCA_TEST_DSN=postgres://postgres:pw@127.0.0.1:5432/awsca_test go test ./internal/modules/assessment/
//
// The API side connects as awsca_reader (no BYPASSRLS), so a missing
// set_config shows up as zero rows. AWSCA_TEST_KEEP=1 leaves the data for a
// manual or browser run.
const (
	tenantA = "aaaaaaaa-0000-0000-0000-000000000001"
	tenantB = "bbbbbbbb-0000-0000-0000-000000000002"
	tenantC = "cccccccc-0000-0000-0000-000000000003"
	caseA   = "c00000000a1"
	caseA2  = "c00000000a2"
	caseB   = "c00000000b1"
)

func zjson(t *testing.T, v any) []byte {
	t.Helper()
	var b bytes.Buffer
	zw := zlib.NewWriter(&b)
	_ = json.NewEncoder(zw).Encode(v)
	_ = zw.Close()
	return b.Bytes()
}

// Seed fills tenant_a and tenant_b. Exported for the browser test's setup.
func seed(t *testing.T, admin *sql.DB) {
	t.Helper()
	schema, err := os.ReadFile("testdata/schema.sql")
	if err != nil {
		t.Fatal(err)
	}
	if _, err := admin.Exec(string(schema)); err != nil {
		t.Fatal("schema:", err)
	}
	analysis, _ := json.Marshal(map[string]any{
		"ran_at": "2026-12-04T08:00:00Z", "verdict": "Compromised",
		"reasons": []string{"Data was read from a bucket by a role assumed from an unknown address."},
		"counts":  map[string]int{"critical": 1, "high": 1, "medium": 0, "low": 0, "info": 1},
		"stories": 1, "events_analyzed": 6, "set_aside": 1, "identities": map[string]int{"total": 3, "human": 2, "non_human": 1},
		"rules": 120, "seconds": 3.2, "review_rev": 2, "coverage": map[string]any{"missing": []string{"VPC Flow Logs"}},
		"accounts": map[string]any{"in_logs": []string{"111111111111"}},
	})
	settings, _ := json.Marshal(map[string]string{"analysis": string(analysis), "review_rev": "2", "our_accounts": `[{"id":"111111111111","name":"Prod"}]`})
	exec := func(q string, args ...any) {
		t.Helper()
		if _, err := admin.Exec(q, args...); err != nil {
			t.Fatalf("%v\n%s", err, q)
		}
	}
	exec(`INSERT INTO tenant_a.awsca_cases VALUES ($1, $3, 'Bimasugam Dec breach', '2026-12-04T07:00:00Z', $2),
		($4, $3, 'Empty case', '2026-12-05T07:00:00Z', '{}')`, caseA, string(settings), tenantA, caseA2)
	exec(`INSERT INTO tenant_a.awsca_files (case_id, id, parent_id, rel_path, size, sha256, kind, status, note, records, new_events, rejected, account, region, oldest, newest, uploaded_at) VALUES
		($1, 1, NULL, 'logs.zip', 9000, 'aa', 'archive', 'parsed', NULL, NULL, 6, 0, NULL, NULL, NULL, NULL, '2026-12-04T07:01:00Z'),
		($1, 2, 1, 'logs/111111111111_CloudTrail_us-east-1_1.json.gz', 4000, 'bb', 'cloudtrail_trail', 'parsed', NULL, 6, 6, 0, '111111111111', 'us-east-1', '2026-12-01T10:00:00Z', '2026-12-03T09:59:00Z', '2026-12-04T07:01:00Z'),
		($1, 3, 1, 'logs/111111111111_CloudTrail-Digest_us-east-1_1.json.gz', 900, 'cc', 'cloudtrail_digest', 'parsed', NULL, 0, 0, 0, '111111111111', 'us-east-1', NULL, NULL, '2026-12-04T07:01:00Z'),
		($1, 4, 1, 'logs/readme.txt', 10, 'dd', 'unknown', 'skipped', 'Not a log file', 0, 0, 0, NULL, NULL, NULL, NULL, '2026-12-04T07:01:00Z')`, caseA)
	exec(`INSERT INTO tenant_a.awsca_allowlist (case_id, rule_id, actor, ip, note, created) VALUES ($1, 'r-deny', '', '10.0.0.1', 'Scanner', '2026-12-04T09:00:00Z')`, caseA)
	exec(`INSERT INTO tenant_a.awsca_digests (case_id, file_id, account, region) VALUES ($1, 3, '111111111111', 'us-east-1')`, caseA)
	type ev struct {
		id, at, actor, name, src, ip, errCode, category, key, session string
		ro, sources                                                   int
		raw                                                           bool
	}
	events := []ev{
		{"e1", "2026-12-01T10:00:00Z", "111111111111:user/alice", "ConsoleLogin", "signin.amazonaws.com", "1.1.1.1", "", "Management", "", "", 0, 1, true},
		{"e2", "2026-12-01T10:05:00Z", "111111111111:user/alice", "CreateAccessKey", "iam.amazonaws.com", "1.1.1.1", "", "Management", "AKIA1", "", 0, 1, true},
		{"e3", "2026-12-01T10:06:00Z", "111111111111:user/bob", "ListBuckets", "s3.amazonaws.com", "2.2.2.2", "AccessDenied", "Management", "", "", 1, 1, true},
		{"e4", "2026-12-03T09:00:00Z", "111111111111:role/attacker", "GetObject", "s3.amazonaws.com", "6.6.6.6", "", "Data", "ASIA9", "sess1", 1, 3, true},
		{"e5", "2026-12-03T09:30:00Z", "111111111111:role/attacker", "PutBucketPolicy", "s3.amazonaws.com", "6.6.6.6", "", "Management", "ASIA9", "sess1", 0, 1, false},
		{"e6", "2026-12-03T09:59:00Z", "111111111111:user/alice", "DescribeInstances", "ec2.amazonaws.com", "1.1.1.1", "", "Management", "", "", 1, 1, true},
	}
	for i, e := range events {
		var raw []byte
		if e.raw {
			raw = zjson(t, map[string]any{"eventID": e.id, "eventTime": e.at, "eventName": e.name, "eventSource": e.src, "sourceIPAddress": e.ip,
				"awsRegion": "us-east-1", "recipientAccountId": "111111111111", "userAgent": "aws-cli/2", "userIdentity": map[string]any{"accessKeyId": e.key}})
		}
		exec(`INSERT INTO tenant_a.awsca_events (case_id, event_id, rowid, event_time, event_source, event_name, aws_region, source_ip, user_agent,
				error_code, read_only, event_category, recipient_account, ui_type, access_key_id, session_name, actor, partial, sources, file_id, raw)
			VALUES ($1, $2, $3, $4, $5, $6, 'us-east-1', $7, 'aws-cli/2', NULLIF($8, ''), $9, $10, '111111111111', $11, NULLIF($12, ''), NULLIF($13, ''), $14, 0, $15, 2, $16)`,
			caseA, e.id, i+1, e.at, e.src, e.name, e.ip, e.errCode, e.ro, e.category, map[bool]string{true: "AssumedRole", false: "IAMUser"}[strings.Contains(e.actor, "role/")],
			e.key, e.session, e.actor, e.sources, raw)
	}
	exec(`INSERT INTO tenant_a.awsca_findings (case_id, id, rule_id, title, severity, sev, tactic, technique, actor, grp, first, last, count, confidence, attempted,
			summary, description, remediation, source, evidence, ips, keys, sessions, details, origin, story_id) VALUES
		($1, 1, 'r-exfil', 'Bucket data read by a foreign role', 'critical', 4, 'Exfiltration', 'T1530', '111111111111:role/attacker', 'bucket1', '2026-12-03T09:00:00Z', '2026-12-03T09:30:00Z', 2, 'Confirmed', 0,
		 'The role read and opened bucket1.', 'Detects reads by roles assumed from unknown places.', 'Revoke the role sessions.', 'cloudtrail', '["e4","e5"]', '["6.6.6.6"]', '["ASIA9"]', '["sess1"]', '{"accounts":["111111111111"]}', '111111111111:user/alice', 1),
		($1, 2, 'r-key', 'Access key created', 'high', 3, 'Persistence', 'T1098.001', '111111111111:user/alice', 'AKIA1', '2026-12-01T10:05:00Z', '2026-12-01T10:05:00Z', 1, 'Probable', 0,
		 'Alice made a new access key.', 'New long-term keys.', 'Check with Alice.', 'cloudtrail', '["e2"]', '["1.1.1.1"]', '["AKIA1"]', '[]', '{}', NULL, 1),
		($1, 3, 'r-deny', 'Denied bucket listing', 'low', 1, 'Discovery', NULL, '111111111111:user/bob', 'grp3', '2026-12-01T10:06:00Z', '2026-12-01T10:06:00Z', 1, 'Possible', 1,
		 'Bob was refused.', 'Refused discovery calls.', 'None.', 'cloudtrail', '["e3"]', '["2.2.2.2"]', '[]', '[]', '{}', NULL, NULL),
		($1, 4, 'r-info', 'Console sign-in', 'info', 0, 'Initial Access', NULL, '111111111111:user/alice', 'g4', '2026-12-01T10:00:00Z', '2026-12-01T10:00:00Z', 1, 'Possible', 0,
		 'A sign-in.', 'Sign-ins.', 'None.', 'cloudtrail', '["e1"]', '[]', '[]', '[]', '{}', NULL, NULL)`, caseA)
	exec(`INSERT INTO tenant_a.awsca_review VALUES ($1, 'r-deny|111111111111:user/bob|grp3', 'benign', 'Bob tests permissions', '2026-12-04T09:00:00Z')`, caseA)
	exec(`INSERT INTO tenant_a.awsca_stories VALUES ($1, 1, 'Access key theft + Data exfiltration', 'critical', 'Confirmed', '["Persistence","Exfiltration"]', '["Stolen key"]',
		'["111111111111:user/alice","111111111111:role/attacker"]', '["6.6.6.6"]', '2026-12-01T10:05:00Z', '2026-12-03T09:30:00Z',
		'[{"time":"2026-12-01T10:05:00Z","tactic":"Persistence","title":"Access key created","summary":"Alice made a key","severity":"high","finding_id":2},
		  {"time":"2026-12-03T09:00:00Z","tactic":"Exfiltration","title":"Bucket read","summary":"Role read bucket1","severity":"critical","finding_id":1}]')`, caseA)
	exec(`INSERT INTO tenant_a.awsca_identities VALUES
		($1, '111111111111:user/alice', 'IAM user', 'human', 'IAMUser', '2026-12-01T10:00:00Z', '2026-12-03T09:59:00Z', 3, 0, 1, 1, 0, 3, 'aws-cli/2', 1, 'high', NULL),
		($1, '111111111111:role/attacker', 'role session', 'non-human', 'AssumedRole', '2026-12-03T09:00:00Z', '2026-12-03T09:30:00Z', 2, 0, 1, 1, 1, 1, 'aws-cli/2', 1, 'critical', '111111111111:user/alice'),
		($1, '111111111111:user/bob', 'IAM user', 'human', 'IAMUser', '2026-12-01T10:06:00Z', '2026-12-01T10:06:00Z', 1, 1, 1, 0, 0, 1, 'aws-cli/2', 0, NULL, NULL)`, caseA)
	exec(`INSERT INTO tenant_b.awsca_cases VALUES ($1, $2, 'Other company case', '2026-12-01T00:00:00Z', '{}')`, caseB, tenantB)
	exec(`INSERT INTO tenant_b.awsca_events (case_id, event_id, rowid, event_time, event_name, actor) VALUES ($1, 'b1', 1, '2026-12-01T00:00:00Z', 'SecretB', 'b-user')`, caseB)
}

type harness struct {
	t        *testing.T
	router   *mux.Router
	upstream []string // method path body seen by the fake service
	lastBody string
}

func newHarness(t *testing.T) *harness {
	dsn := os.Getenv("AWSCA_TEST_DSN")
	if dsn == "" {
		t.Skip("AWSCA_TEST_DSN not set")
	}
	admin, err := sql.Open("pgx", dsn)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { admin.Close() })
	seed(t, admin)
	if os.Getenv("AWSCA_TEST_KEEP") == "" {
		t.Cleanup(func() { _, _ = admin.Exec(`DROP SCHEMA tenant_a, tenant_b, tenant_c CASCADE`) })
	}
	reader, err := sql.Open("pgx", readerDSN(t, dsn))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { reader.Close() })
	hs := &harness{t: t}
	svc := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		b, _ := io.ReadAll(r.Body)
		hs.lastBody = string(b)
		hs.upstream = append(hs.upstream, r.Method+" "+r.URL.RequestURI())
		switch {
		case r.URL.Path == "/api/cases" && r.Method == http.MethodPost:
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write([]byte(`{"id":"c0000000new","name":"x"}`))
		case strings.HasSuffix(r.URL.Path, "/export/case.xlsx"):
			w.Header().Set("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
			w.Header().Set("Content-Disposition", `attachment; filename="case.xlsx"`)
			_, _ = w.Write([]byte("PK-xlsx"))
		case strings.HasSuffix(r.URL.Path, "/analyze"):
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusConflict)
			_, _ = w.Write([]byte(`{"error":"An analysis is already running"}`))
		default:
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write([]byte(`{"ok":true}`))
		}
	}))
	t.Cleanup(svc.Close)
	h := &Handler{db: reader, global: "nhi_global", service: svc.URL, client: svc.Client()}
	r := mux.NewRouter()
	h.Register(r.PathPrefix("/api/v1").Subrouter())
	hs.router = r
	return hs
}

func (hs *harness) do(tenant, method, path string, body io.Reader, ct string) (int, map[string]any, *httptest.ResponseRecorder) {
	hs.t.Helper()
	req := httptest.NewRequest(method, path, body)
	if ct != "" {
		req.Header.Set("Content-Type", ct)
	}
	req = req.WithContext(context.WithValue(req.Context(), middleware.UserClaimsKey, &jwt.CustomClaims{UserID: "u1", TenantID: tenant, DBName: "tenant_b", Role: "admin"}))
	rec := httptest.NewRecorder()
	hs.router.ServeHTTP(rec, req)
	var out map[string]any
	_ = json.Unmarshal(rec.Body.Bytes(), &out)
	return rec.Code, out, rec
}

func (hs *harness) get(tenant, path string) map[string]any {
	hs.t.Helper()
	code, out, rec := hs.do(tenant, http.MethodGet, path, nil, "")
	if code != http.StatusOK {
		hs.t.Fatalf("GET %s: %d %s", path, code, rec.Body.String())
	}
	d, _ := out["data"].(map[string]any)
	return d
}

// readerDSN is the same database as the fixture's own login, as awsca_reader.
func readerDSN(t *testing.T, dsn string) string {
	u, err := url.Parse(dsn)
	if err != nil {
		t.Fatal(err)
	}
	u.User = url.UserPassword("awsca_reader", "awsca_reader")
	return u.String()
}

func list(v any) []any { l, _ := v.([]any); return l }

func TestAssessmentReads(t *testing.T) {
	hs := newHarness(t)
	const A = "/api/v1/assessment/cases/" + caseA

	// Cases: only the caller's company; counts from the files, archives left out.
	// The navigation flag: on for a and b, off for c.
	for tenant, want := range map[string]bool{tenantA: true, tenantB: true, tenantC: false} {
		if got := hs.get(tenant, "/api/v1/assessment/enabled")["enabled"]; got != want {
			t.Errorf("enabled for %s = %v, want %v", tenant, got, want)
		}
	}
	caseList := hs.get(tenantA, "/api/v1/assessment/cases")
	if caseList["client"] != "tenant_a" {
		t.Fatalf("client %v", caseList["client"])
	}
	cases := list(caseList["cases"])
	if len(cases) != 2 {
		t.Fatalf("cases %v", cases)
	}
	first := cases[1].(map[string]any)
	if first["id"] != caseA || first["events"] != 6.0 || first["files"] != 3.0 || first["verdict"] != "Compromised" {
		t.Fatalf("case row %v", first)
	}

	// Another company's case does not exist for this caller; nor does the page
	// for a company without the product. The JWT's own db_name is never used.
	if code, _, _ := hs.do(tenantA, http.MethodGet, "/api/v1/assessment/cases/"+caseB+"/summary", nil, ""); code != http.StatusNotFound {
		t.Fatalf("cross-company read: %d", code)
	}
	if code, out, _ := hs.do(tenantC, http.MethodGet, "/api/v1/assessment/cases", nil, ""); code != http.StatusForbidden || out["error"] != "ASSESSMENT_NOT_ENABLED" {
		t.Fatalf("not enabled: %d %v", code, out)
	}
	if code, _, _ := hs.do(tenantA, http.MethodGet, "/api/v1/assessment/cases/'x'/summary", nil, ""); code != http.StatusBadRequest {
		t.Fatalf("bad case id: %d", code)
	}

	// Summary: one scan's worth of numbers, the 2 Dec gap, the declared name.
	s := hs.get(tenantA, A+"/summary")
	if s["events"] != 6.0 || s["errors"] != 1.0 || s["distinct_actors"] != 3.0 || s["days_total"] != 3.0 || s["digests"] != 1.0 {
		t.Fatalf("summary %v", s)
	}
	if g := list(s["gap_days"]); len(g) != 1 || g[0] != "2026-12-02" {
		t.Fatalf("gap days %v", g)
	}
	if top := list(s["top_actors"])[0].(map[string]any); top["v"] != "111111111111:user/alice" || top["n"] != 3.0 {
		t.Fatalf("top actor %v", top)
	}
	if acct := list(s["accounts"])[0].(map[string]any); acct["name"] != "Prod" {
		t.Fatalf("account name %v", acct)
	}
	if bs := s["by_source"].(map[string]any); bs["trail"] != 6.0 || bs["event_history"] != 1.0 {
		t.Fatalf("by source %v", bs)
	}
	if len(list(s["daily"])) != 2 {
		t.Fatalf("daily %v", s["daily"])
	}

	// Analysis: header, stories parsed, not stale (6 analysed, 6 now).
	a := hs.get(tenantA, A+"/analysis")
	if a["verdict"] != "Compromised" || a["stale"] != false || a["review_pending"] != false || a["cleared"] != 1.0 {
		t.Fatalf("analysis %v", a)
	}
	st := list(a["stories"])[0].(map[string]any)
	if len(list(st["steps"])) != 2 || list(st["ips"])[0].(map[string]any)["ip"] != "6.6.6.6" {
		t.Fatalf("story %v", st)
	}
	cov := a["coverage"].(map[string]any)
	if cov["level"] != "partial" || len(list(cov["notes"])) == 0 {
		t.Fatalf("coverage %v", cov)
	}
	if code, out, _ := hs.do(tenantA, http.MethodGet, "/api/v1/assessment/cases/"+caseA2+"/analysis", nil, ""); code != 200 || out["data"] != nil {
		t.Fatalf("no analysis yet: %d %v", code, out)
	}

	// Findings: open by default (the benign one is set aside), worst first.
	fl := list(hs.get(tenantA, A+"/findings")["findings"])
	if len(fl) != 2 || fl[0].(map[string]any)["id"] != "1" || fl[1].(map[string]any)["id"] != "2" {
		t.Fatalf("open findings %v", fl)
	}
	cl := list(hs.get(tenantA, A+"/findings?status=cleared")["findings"])
	if len(cl) != 1 || cl[0].(map[string]any)["cleared"].(map[string]any)["note"] != "Bob tests permissions" {
		t.Fatalf("cleared %v", cl)
	}
	if n := len(list(hs.get(tenantA, A+"/findings?status=all&min=info")["findings"])); n != 4 {
		t.Fatalf("all findings with info: %d", n)
	}
	if n := len(list(hs.get(tenantA, A+"/findings?min=critical")["findings"])); n != 1 {
		t.Fatalf("critical only: %d", n)
	}
	if n := len(list(hs.get(tenantA, A+"/findings?q=access%20key")["findings"])); n != 1 {
		t.Fatalf("search: %d", n)
	}
	f := hs.get(tenantA, A+"/findings/1")
	if f["evidence_total"] != 2.0 || len(list(f["evidence_events"])) != 2 || f["origin"] != "111111111111:user/alice" || f["technique"] != "T1530" {
		t.Fatalf("finding %v", f)
	}
	if code, _, _ := hs.do(tenantA, http.MethodGet, A+"/findings/99", nil, ""); code != http.StatusNotFound {
		t.Fatalf("missing finding: %d", code)
	}

	// Events: filters, negation, presets counted from the last event, sorting.
	ev := func(q string) (float64, []any) {
		d := hs.get(tenantA, A+"/events?"+q)
		return d["total"].(float64), list(d["rows"])
	}
	for q, want := range map[string]float64{
		"":                                  6,
		"actor=111111111111:user/alice":     3,
		"not_actor=111111111111:user/alice": 3,
		"errors=1":                          1,
		"writes=1":                          3,
		"range=1h":                          3, // 08:59 .. 09:59 on 3 Dec
		"from=2026-12-03":                   3,
		"to=2026-12-01":                     3,
		"from=2026-12-01T10:05:00Z&to=2026-12-01T10:06:00Z": 2,
		"finding=1":                      2,
		"source=s3":                      3,
		"not_source=s3.amazonaws.com":    3,
		"q=AKIA1":                        1,
		"file=2":                         6,
		"session=sess1&region=us-east-1": 2,
	} {
		if got, rows := ev(q); got != want || len(rows) != int(want) {
			t.Errorf("events?%s: total %v rows %d, want %v", q, got, len(rows), want)
		}
	}
	if _, rows := ev(""); rows[0].(map[string]any)["event_id"] != "e6" {
		t.Errorf("default order is newest first: %v", rows[0])
	}
	if _, rows := ev("sort=actor"); rows[0].(map[string]any)["actor"] != "111111111111:role/attacker" {
		t.Errorf("sort by actor: %v", rows[0])
	}
	if _, rows := ev("limit=2&offset=4"); len(rows) != 2 || rows[1].(map[string]any)["event_id"] != "e1" {
		t.Errorf("paging: %v", rows)
	}
	if code, _, _ := hs.do(tenantA, http.MethodGet, A+"/events?range=2y", nil, ""); code != http.StatusBadRequest {
		t.Errorf("bad range: %d", code)
	}
	vals := list(hs.get(tenantA, A+"/event-values?field=actor&errors=1")["values"])
	if len(vals) != 1 || vals[0].(map[string]any)["value"] != "111111111111:user/bob" {
		t.Errorf("values %v", vals)
	}

	// One event: the zlib record, its file, and the findings it backs.
	e := hs.get(tenantA, A+"/events/e4")
	if e["event"].(map[string]any)["eventName"] != "GetObject" || e["sources"] != "Trail, Event history" || e["file_id"] != 2.0 || len(list(e["findings"])) != 1 {
		t.Errorf("event %v", e)
	}
	// e5 has no raw record: rebuilt from its columns.
	if e5 := hs.get(tenantA, A+"/events/e5"); e5["event"].(map[string]any)["eventName"] != "PutBucketPolicy" {
		t.Errorf("event without raw %v", e5)
	}

	// Files and identities.
	files := hs.get(tenantA, A+"/files")
	if files["total"] != 3.0 || files["counts"].(map[string]any)["skipped"] != 1.0 || files["sums"].(map[string]any)["new_events"] != 6.0 {
		t.Errorf("files %v", files)
	}
	if n := hs.get(tenantA, A+"/files?status=skipped")["total"]; n != 1.0 {
		t.Errorf("files by status %v", n)
	}
	_, out, _ := hs.do(tenantA, http.MethodGet, A+"/identities", nil, "")
	ids := list(out["data"])
	if len(ids) != 3 || ids[0].(map[string]any)["actor"] != "111111111111:role/attacker" || ids[2].(map[string]any)["origin"] != "111111111111:user/bob" {
		t.Errorf("identities %v", ids)
	}

	// Settings: accounts seen (named from our_accounts) and the allow-list.
	settings := hs.get(tenantA, A+"/settings")
	accts := list(settings["accounts"])
	if len(accts) != 1 || accts[0].(map[string]any)["id"] != "111111111111" || accts[0].(map[string]any)["name"] != "Prod" {
		t.Errorf("settings accounts %v", accts)
	}
	al := list(settings["allowlist"])
	if len(al) != 1 || al[0].(map[string]any)["ip"] != "10.0.0.1" || al[0].(map[string]any)["actor"] != "" {
		t.Errorf("settings allowlist %v", al)
	}
}

func TestAssessmentServiceCalls(t *testing.T) {
	hs := newHarness(t)
	const A = "/api/v1/assessment/cases/" + caseA

	// Create: the company comes from the registry, not the body or the JWT.
	code, out, _ := hs.do(tenantA, http.MethodPost, "/api/v1/assessment/cases", strings.NewReader(`{"name":"New one","client":"tenant_b"}`), "application/json")
	if code != 200 || out["data"].(map[string]any)["id"] != "c0000000new" || !strings.Contains(hs.lastBody, `"client":"tenant_a"`) {
		t.Fatalf("create %d %v body %s", code, out, hs.lastBody)
	}
	// Another company's case never reaches the service.
	before := len(hs.upstream)
	for _, c := range []struct{ m, p string }{
		{http.MethodDelete, "/api/v1/assessment/cases/" + caseB},
		{http.MethodPost, "/api/v1/assessment/cases/" + caseB + "/analyze"},
		{http.MethodGet, "/api/v1/assessment/cases/" + caseB + "/export/case.xlsx"},
	} {
		if code, _, _ := hs.do(tenantA, c.m, c.p, nil, ""); code != http.StatusNotFound {
			t.Errorf("%s %s: %d", c.m, c.p, code)
		}
	}
	if len(hs.upstream) != before {
		t.Fatalf("service was called for another company's case: %v", hs.upstream[before:])
	}

	// Upload: the multipart body arrives at the service as sent.
	var buf bytes.Buffer
	mw := multipart.NewWriter(&buf)
	fw, _ := mw.CreateFormFile("files", "a.json")
	_, _ = fw.Write([]byte(`{"Records":[]}`))
	_ = mw.WriteField("paths", `["logs/a.json"]`)
	_ = mw.Close()
	if code, _, rec := hs.do(tenantA, http.MethodPost, A+"/upload", &buf, mw.FormDataContentType()); code != 200 || !strings.Contains(hs.lastBody, `{"Records":[]}`) || !strings.Contains(hs.lastBody, "logs/a.json") {
		t.Fatalf("upload %d %s / %s", code, rec.Body.String(), hs.lastBody)
	}
	if code, _, _ := hs.do(tenantA, http.MethodPost, A+"/upload", strings.NewReader("{}"), "application/json"); code != http.StatusBadRequest {
		t.Errorf("upload without multipart: %d", code)
	}

	// The service's own refusal comes back with its reason.
	if code, out, _ := hs.do(tenantA, http.MethodPost, A+"/analyze", nil, ""); code != http.StatusConflict || out["message"] != "An analysis is already running" {
		t.Errorf("analyze conflict %d %v", code, out)
	}
	// Review: checked here, then sent on.
	if code, _, _ := hs.do(tenantA, http.MethodPut, A+"/findings/1/review", strings.NewReader(`{"status":"benign","note":"ok"}`), "application/json"); code != 200 || hs.upstream[len(hs.upstream)-1] != "PUT /api/cases/"+caseA+"/findings/1/review" {
		t.Errorf("review %d %v", code, hs.upstream)
	}
	if code, _, _ := hs.do(tenantA, http.MethodPut, A+"/findings/1/review", strings.NewReader(`{"status":"delete"}`), "application/json"); code != http.StatusBadRequest {
		t.Errorf("bad review status: %d", code)
	}
	// Files stream through with their headers; unknown export names do not.
	if code, _, rec := hs.do(tenantA, http.MethodGet, A+"/export/case.xlsx", nil, ""); code != 200 || rec.Body.String() != "PK-xlsx" || !strings.Contains(rec.Header().Get("Content-Disposition"), "case.xlsx") {
		t.Errorf("export %d %q %v", code, rec.Body.String(), rec.Header())
	}
	if code, _, _ := hs.do(tenantA, http.MethodGet, A+"/export/..%2f..%2fetc", nil, ""); code == 200 {
		t.Errorf("export name not checked")
	}
	if code, _, _ := hs.do(tenantA, http.MethodGet, A+"/report", nil, ""); code != 200 || hs.upstream[len(hs.upstream)-1] != "GET /api/cases/"+caseA+"/report?download=1" {
		t.Errorf("report %d %v", code, hs.upstream[len(hs.upstream)-1])
	}
}

// Row security is really on for the API's login: without the setting, nothing.
func TestAssessmentRowSecurityHolds(t *testing.T) {
	hs := newHarness(t)
	_ = hs
	reader, _ := sql.Open("pgx", readerDSN(t, os.Getenv("AWSCA_TEST_DSN")))
	defer reader.Close()
	var n int
	if err := reader.QueryRow(`SELECT count(*) FROM tenant_a.awsca_events`).Scan(&n); err != nil || n != 0 {
		t.Fatalf("events visible without awsca.case_id: %d %v", n, err)
	}
}
