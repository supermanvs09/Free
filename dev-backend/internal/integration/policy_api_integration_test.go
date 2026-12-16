package integration

import (
	"context"
	"database/sql"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/gorilla/mux"
	_ "github.com/jackc/pgx/v5/stdlib"

	"nhi-backend-api/internal/modules/correlation"
	"nhi-backend-api/internal/platform/config"
	"nhi-backend-api/internal/platform/jwt"
	"nhi-backend-api/internal/platform/middleware"
)

// TestPolicyAPI drives GET /correlation/graph/policy over real HTTP handlers and a
// real PostgreSQL: the statements and raw document of a policy node, read from the
// collector's own columns, and the tenant wall around them. It needs no Neo4j.
//
// It WRITES (two credentials): use a throwaway database only. Same variables as
// TestCorrelationAPI (NHI_TEST_DSN, NHI_TEST_CORRELATION_TENANT and _OTHER); both
// schemas need the collector tables and migrations 012-020.
func TestPolicyAPI(t *testing.T) {
	dsn, tenant, other := os.Getenv("NHI_TEST_DSN"), os.Getenv("NHI_TEST_CORRELATION_TENANT"), os.Getenv("NHI_TEST_CORRELATION_OTHER")
	if dsn == "" || tenant == "" || other == "" {
		t.Skip("NHI_TEST_DSN, NHI_TEST_CORRELATION_TENANT and NHI_TEST_CORRELATION_OTHER are not all set")
	}
	db, err := sql.Open("pgx", dsn)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = db.Close() })
	if err := db.Ping(); err != nil {
		t.Fatalf("ping: %v", err)
	}

	const role = "arn:aws:iam::111111111111:role/zz-pol-dev"
	const managed = "arn:aws:iam::aws:policy/ReadOnlyAccess"
	inlineNode := "inline:" + role + "#s3-inline"
	cleanup := func() {
		if _, err := db.Exec(`DELETE FROM "` + tenant + `".credentials WHERE arn = '` + role + `'`); err != nil {
			t.Fatalf("cleanup: %v", err)
		}
	}
	cleanup()
	t.Cleanup(cleanup)
	if _, err := db.Exec(`INSERT INTO "`+tenant+`".credentials (account_id, region, arn, name, credential_type, status, attached_policies, inline_policies)
		VALUES ('111111111111', 'global', $1, 'zz-pol-dev', 'iam_role', 'active',
		  '[{"name":"ReadOnlyAccess","arn":"`+managed+`","type":"managed","document":{"Version":"2012-10-17","Statement":[{"Effect":"Allow","Action":["s3:Get*","s3:List*"],"Resource":"*"}]}}]'::jsonb,
		  '[{"name":"s3-inline","type":"inline","document":"{\"Statement\":{\"Sid\":\"Del\",\"Effect\":\"Deny\",\"Action\":\"s3:DeleteObject\",\"Resource\":\"arn:aws:s3:::keep/*\",\"Condition\":{\"Bool\":{\"aws:SecureTransport\":\"false\"}}}}"}]'::jsonb)`, role); err != nil {
		t.Fatal(err)
	}

	handler, _ := correlation.New(db, "nhi_global", nil, config.CorrelationConfig{Enabled: true, PollInterval: time.Second}, nil, nil)
	router := mux.NewRouter()
	router.PathPrefix("/api/v1/correlation").Subrouter().HandleFunc("/graph/policy", handler.Policy).Methods(http.MethodGet)

	call := func(target, who string) (int, map[string]any) {
		t.Helper()
		r := httptest.NewRequest(http.MethodGet, target, nil)
		if who != "" {
			r = r.WithContext(context.WithValue(r.Context(), middleware.UserClaimsKey, &jwt.CustomClaims{TenantID: "id-" + who, DBName: who}))
		}
		w := httptest.NewRecorder()
		router.ServeHTTP(w, r)
		var out map[string]any
		if err := json.Unmarshal(w.Body.Bytes(), &out); err != nil {
			t.Fatalf("GET %s: not JSON (%d): %s", target, w.Code, w.Body.String())
		}
		return w.Code, out
	}
	path := func(arn string) string { return "/api/v1/correlation/graph/policy?arn=" + url.QueryEscape(arn) }
	errCode := func(m map[string]any) string {
		e, _ := m["error"].(map[string]any)
		s, _ := e["code"].(string)
		return s
	}

	// a managed policy: found through the role that attaches it
	code, out := call(path(managed), tenant)
	if code != http.StatusOK {
		t.Fatalf("managed: %d %v", code, out)
	}
	d := out["data"].(map[string]any)
	if d["type"] != "aws_managed" || d["name"] != "ReadOnlyAccess" || d["arn"] != managed {
		t.Errorf("managed identity wrong: %v", d)
	}
	if _, isObject := d["document"].(map[string]any); !isObject {
		t.Errorf("the raw document must be an object, got %T", d["document"])
	}
	stmts := d["statements"].([]any)
	if len(stmts) != 1 || len(stmts[0].(map[string]any)["actions"].([]any)) != 2 {
		t.Errorf("statements wrong: %v", stmts)
	}
	if sum := d["summary"].(map[string]any); sum["wildcard_resource"] != true || sum["allow"].(float64) != 1 {
		t.Errorf("summary wrong: %v", sum)
	}
	if at := d["attached_to"].(map[string]any); at["total"].(float64) != 1 || len(at["items"].([]any)) != 1 {
		t.Errorf("attached_to wrong: %v", at)
	}

	// an inline policy: the document is stored as a string and comes back as an object, with its condition
	code, out = call(path(inlineNode), tenant)
	if code != http.StatusOK {
		t.Fatalf("inline: %d %v", code, out)
	}
	d = out["data"].(map[string]any)
	st := d["statements"].([]any)[0].(map[string]any)
	if d["type"] != "inline" || st["effect"] != "Deny" || st["sid"] != "Del" || len(st["conditions"].([]any)) != 1 {
		t.Errorf("inline wrong: %v", d)
	}
	if _, isObject := d["document"].(map[string]any); !isObject {
		t.Errorf("a document stored as a string must come back as an object, got %T", d["document"])
	}

	// the tenant wall: the other tenant has no such policy
	if code, out = call(path(managed), other); code != http.StatusNotFound || errCode(out) != "not_found" {
		t.Errorf("other tenant: %d %v, want 404 not_found", code, out)
	}
	// not found, wrong id, bad request, no claims
	if code, out = call(path("arn:aws:iam::aws:policy/DoesNotExist"), tenant); code != http.StatusNotFound {
		t.Errorf("unknown policy: %d %v", code, out)
	}
	if code, out = call(path(role), tenant); code != http.StatusNotFound { // a role ARN is not a policy of anyone
		t.Errorf("a role ARN: %d %v, want 404", code, out)
	}
	if code, out = call(path("principal:public"), tenant); code != http.StatusBadRequest || errCode(out) != "invalid_parameter" {
		t.Errorf("not a policy id: %d %v", code, out)
	}
	if code, _ = call(path(managed)+"&depth=2", tenant); code != http.StatusBadRequest {
		t.Errorf("unknown parameter: %d", code)
	}
	if code, _ = call(path(managed), ""); code != http.StatusUnauthorized {
		t.Errorf("no claims: %d, want 401", code)
	}
	if !strings.Contains(inlineNode, "#") {
		t.Fatal("test setup")
	}
}
