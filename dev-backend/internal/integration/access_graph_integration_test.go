package integration

import (
	"context"
	"database/sql"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/gorilla/mux"
	_ "github.com/jackc/pgx/v5/stdlib"
	"github.com/neo4j/neo4j-go-driver/v5/neo4j"

	"nhi-backend-api/internal/modules/correlation"
	"nhi-backend-api/internal/platform/config"
	"nhi-backend-api/internal/platform/jwt"
	"nhi-backend-api/internal/platform/middleware"
	"nhi-backend-api/internal/platform/neo4jdb"
)

// TestAccessGraphAPI drives the whole access-graph pipeline over HTTP against a real
// PostgreSQL and a real Neo4j: the live answer while no graph exists, a read
// queueing a build, the poller building it, expand and impact answering from the
// graph, a manual refresh, and a finished scan NOT rebuilding it by itself.
//
// It WRITES to both: use throwaway servers only.
//
//	NHI_TEST_DSN                  postgres://... of the throwaway database
//	NHI_TEST_CORRELATION_TENANT   a tenant schema holding the demo estate (see TestCorrelationAPI),
//	                              migrations 012-020 and the scanner's nhi_scans_aws / nhi_fetch_status
//	NHI_TEST_CORRELATION_OTHER    a second tenant schema, empty
//	NHI_TEST_NEO4J_URI            bolt://... of the throwaway Neo4j (+ _USER, _PASSWORD, _DATABASE)
//
// It shares the tenant schema with the engine package's database tests: run the
// packages one after the other (go test -p 1), not in parallel.
func TestAccessGraphAPI(t *testing.T) {
	dsn := os.Getenv("NHI_TEST_DSN")
	tenant := os.Getenv("NHI_TEST_CORRELATION_TENANT")
	other := os.Getenv("NHI_TEST_CORRELATION_OTHER")
	uri := os.Getenv("NHI_TEST_NEO4J_URI")
	if dsn == "" || tenant == "" || other == "" || uri == "" {
		t.Skip("NHI_TEST_DSN, NHI_TEST_CORRELATION_TENANT, NHI_TEST_CORRELATION_OTHER and NHI_TEST_NEO4J_URI are not all set")
	}
	user := os.Getenv("NHI_TEST_NEO4J_USER")
	if user == "" {
		user = "neo4j"
	}
	pass := os.Getenv("NHI_TEST_NEO4J_PASSWORD")
	database := os.Getenv("NHI_TEST_NEO4J_DATABASE")
	if database == "" {
		database = "neo4j"
	}

	db, err := sql.Open("pgx", dsn)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = db.Close() })
	if err := db.Ping(); err != nil {
		t.Fatalf("ping: %v", err)
	}
	driver, err := neo4j.NewDriverWithContext(uri, neo4j.BasicAuth(user, pass, ""))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = driver.Close(context.Background()) })

	ctx0 := context.Background()
	cypher := func(q string, params map[string]any) {
		t.Helper()
		s := driver.NewSession(ctx0, neo4j.SessionConfig{DatabaseName: database})
		defer s.Close(ctx0)
		res, err := s.Run(ctx0, q, params)
		if err == nil {
			_, err = res.Consume(ctx0)
		}
		if err != nil {
			t.Fatalf("%v\n%s", err, q)
		}
	}
	reset := func() {
		for _, s := range []string{tenant, other} {
			if _, err := db.Exec(`DELETE FROM "` + s + `".correlation_graph_builds`); err != nil {
				t.Fatalf("reset builds: %v", err)
			}
			cypher(`MATCH (n) WHERE (n:NhiNode OR n:NhiGraphVersion) AND n.tenant = $t DETACH DELETE n`, map[string]any{"t": s})
		}
		if _, err := db.Exec(`DELETE FROM "` + tenant + `".nhi_scans_aws WHERE scan_id LIKE 'zz-%'`); err != nil {
			t.Fatalf("reset scans: %v", err)
		}
	}
	for _, ddl := range []string{
		`CREATE TABLE IF NOT EXISTS "` + tenant + `".nhi_scans_aws (scan_id text, status text, scan_end timestamptz)`,
		`CREATE TABLE IF NOT EXISTS "` + tenant + `".nhi_fetch_status (account_id text, finished_at timestamptz)`,
	} {
		if _, err := db.Exec(ddl); err != nil {
			t.Fatal(err)
		}
	}
	reset()
	t.Cleanup(reset)

	graph, err := neo4jdb.New(config.Neo4jConfig{URI: uri, User: user, Password: pass, Database: database})
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = graph.Close(context.Background()) })
	handler, poller := correlation.New(db, "nhi_global", nil, config.CorrelationConfig{
		Enabled: true, PollInterval: 100 * time.Millisecond,
	}, graph, nil)
	router := mux.NewRouter()
	base := router.PathPrefix("/api/v1/correlation").Subrouter()
	base.HandleFunc("/graph/expand", handler.Expand).Methods(http.MethodGet)
	base.HandleFunc("/graph/impact", handler.Impact).Methods(http.MethodGet)
	base.HandleFunc("/refresh", handler.Refresh).Methods(http.MethodPost)
	base.HandleFunc("/builds", handler.Builds).Methods(http.MethodGet)

	call := func(method, target, who, body string) (int, map[string]any) {
		t.Helper()
		r := httptest.NewRequest(method, target, strings.NewReader(body))
		claims := &jwt.CustomClaims{TenantID: "id-" + who, DBName: who}
		r = r.WithContext(context.WithValue(r.Context(), middleware.UserClaimsKey, claims))
		w := httptest.NewRecorder()
		router.ServeHTTP(w, r)
		var out map[string]any
		if err := json.Unmarshal(w.Body.Bytes(), &out); err != nil {
			t.Fatalf("%s %s: not JSON (%d): %s", method, target, w.Code, w.Body.String())
		}
		return w.Code, out
	}
	data := func(m map[string]any) map[string]any {
		t.Helper()
		d, ok := m["data"].(map[string]any)
		if !ok {
			t.Fatalf("no data object in %v", m)
		}
		return d
	}
	list := func(v any) []map[string]any {
		var out []map[string]any
		arr, _ := v.([]any)
		for _, e := range arr {
			if m, ok := e.(map[string]any); ok {
				out = append(out, m)
			}
		}
		return out
	}
	hasEdge := func(m map[string]any, typ, src, tgt string) bool {
		for _, e := range list(m["edges"]) {
			if e["type"] == typ && e["source"] == src && e["target"] == tgt {
				return true
			}
		}
		return false
	}
	expand := func(who, arn string) map[string]any {
		t.Helper()
		code, m := call("GET", "/api/v1/correlation/graph/expand?arn="+corrURLEscape(arn), who, "")
		if code != 200 {
			t.Fatalf("expand %s: %d %v", arn, code, m)
		}
		return data(m)
	}
	builds := func(status string) []map[string]any {
		t.Helper()
		_, m := call("GET", "/api/v1/correlation/builds?limit=20&status="+status, tenant, "")
		return list(data(m)["builds"])
	}
	waitFor := func(what string, d time.Duration, cond func() bool) {
		t.Helper()
		deadline := time.Now().Add(d)
		for time.Now().Before(deadline) {
			if cond() {
				return
			}
			time.Sleep(100 * time.Millisecond)
		}
		t.Fatalf("timed out waiting for: %s", what)
	}

	// 1. No graph yet: the answer is live and at once; the impact asks to come back.
	live := expand(tenant, corrDev)
	if live["source"] != "live" || live["found"] != nil {
		t.Errorf("no graph yet means the live view: source=%v", live["source"])
	}
	if node, _ := live["node"].(map[string]any); node["arn"] != corrDev || node["kind"] != "role" {
		t.Errorf("the live node: %v", live["node"])
	}
	if !hasEdge(live, "CAN_ASSUME", corrAlice, corrDev) || !hasEdge(live, "CAN_ASSUME", corrDev, corrOps) || !hasEdge(live, "RUNS_AS", corrFn, corrDev) {
		t.Errorf("the live view carries the same edges: %v", live["edges"])
	}
	code, m := call("GET", "/api/v1/correlation/graph/impact?arn="+corrURLEscape(corrAlice), tenant, "")
	if code != 503 || m["error"].(map[string]any)["code"] != "graph_building" {
		t.Errorf("impact before a graph exists: %d %v", code, m)
	}
	waitFor("the missing graph to be queued for a build", 5*time.Second, func() bool {
		return len(builds("pending")) > 0
	})
	if b := builds("pending")[0]; b["reason"] != "missing" {
		t.Errorf("the build is queued because the graph is missing: %v", b)
	}
	if code, _ := call("GET", "/api/v1/correlation/graph/expand?arn="+corrURLEscape(corrDev), other, ""); code != 404 {
		t.Errorf("another tenant has no such identity: %d", code)
	}

	// 2. The poller builds it.
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	go poller.Run(ctx)
	waitFor("the first build to complete", 30*time.Second, func() bool { return len(builds("completed")) > 0 })
	first := builds("completed")[0]
	if n, _ := first["node_count"].(float64); n < 5 {
		t.Errorf("a real graph was written: %v", first)
	}

	// 3. Now it is answered from the graph.
	g := expand(tenant, corrDev)
	asOf, _ := g["as_of"].(map[string]any)
	if g["source"] != "graph" || asOf["build_id"] != first["id"] {
		t.Fatalf("expand from the graph: source=%v as_of=%v", g["source"], g["as_of"])
	}
	if !hasEdge(g, "CAN_ASSUME", corrAlice, corrDev) || !hasEdge(g, "CAN_ASSUME", corrDev, corrOps) || !hasEdge(g, "RUNS_AS", corrFn, corrDev) {
		t.Errorf("DevRole's links: %v", g["edges"])
	}
	// A resource opens too (it is not an identity): who can reach it.
	bucket := expand(tenant, corrBkt)
	in := list(bucket["inbound_access"])
	if len(in) != 1 || in[0]["source"] != corrAlice {
		t.Errorf("only alice can read the bucket: %v", bucket["inbound_access"])
	}
	// One service of alice's reach, paged.
	_, pm := call("GET", "/api/v1/correlation/graph/expand?service=s3&limit=10&arn="+corrURLEscape(corrAlice), tenant, "")
	if items := list(data(pm)["access_items"]); len(items) != 1 || items[0]["target"] != corrBkt {
		t.Errorf("alice's S3 resources: %v", pm)
	}

	code, m = call("GET", "/api/v1/correlation/graph/impact?depth=4&arn="+corrURLEscape(corrAlice), tenant, "")
	if code != 200 {
		t.Fatalf("impact: %d %v", code, m)
	}
	imp := data(m)
	hops := map[string]float64{}
	for _, id := range list(imp["identities"]) {
		hops[id["arn"].(string)], _ = id["hops"].(float64)
	}
	if hops[corrDev] != 1 || hops[corrOps] != 2 || hops[corrAdmin] != 3 {
		t.Errorf("the chain alice > DevRole > OpsRole > AdminRole: %v", hops)
	}
	if tot, _ := imp["totals"].(map[string]any); tot["wildcards"] == float64(0) || tot["worst"] != "high" {
		t.Errorf("AdminRole's wildcard shows in the totals: %v", imp["totals"])
	}

	// 4. A manual refresh builds a new version, labelled with the scan.
	code, m = call("POST", "/api/v1/correlation/refresh", tenant, `{"scan_id":"zz-manual-1"}`)
	if code != 202 {
		t.Fatalf("refresh: %d %v", code, m)
	}
	waitFor("the refresh build", 30*time.Second, func() bool {
		a, _ := expand(tenant, corrDev)["as_of"].(map[string]any)
		return a["scan_id"] == "zz-manual-1"
	})

	// 5. Nothing rebuilds the graph by itself: a scan that finished after the graph
	// was built does not start a build. Only the frontend's refresh call does.
	cypher(`MATCH (v:NhiGraphVersion {tenant: $t}) SET v.built_at = '2026-01-01T00:00:00Z'`, map[string]any{"t": tenant})
	if _, err := db.Exec(`INSERT INTO "` + tenant + `".nhi_scans_aws (scan_id, status, scan_end) VALUES
		('zz-scan-7', 'COMPLETED', now() - interval '5 minutes')`); err != nil {
		t.Fatal(err)
	}
	before := len(builds("completed"))
	time.Sleep(1500 * time.Millisecond)
	if len(builds("pending"))+len(builds("running")) > 0 || len(builds("completed")) != before {
		t.Fatalf("a finished scan must not start a build by itself (completed %d, was %d)", len(builds("completed")), before)
	}
}
