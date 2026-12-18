// Package assessment serves the Compromise Assessment page. A company's
// uploaded CloudTrail logs, and what the assessment service found in them, sit
// in its own schema in the awsca_* tables (FRONTEND_DB_AND_API_GUIDE).
//
//   - Reads come straight from those tables (read.go). Row security is on for
//     every awsca_* table: each transaction first sets awsca.case_id, and every
//     query also filters on case_id, so a login with BYPASSRLS is safe too.
//   - Writes and processing (create or delete a case, upload, analysis, the
//     analyst's review, reports) go to the assessment service, which owns
//     them (proxy.go). That service has no login of its own, so it is only
//     reached through here: after our login, and after checking that the case
//     belongs to the caller's company. Its server-path import is not exposed.
//
// The company's schema comes from nhi_global.tenants (db_name), for the
// caller's tenant and only when aws_compromise is true; never from the request.
//
// Settings: NHI_ASSESSMENT_SERVICE_URL is the service's base URL, e.g.
// http://10.0.0.5:8765 (empty: the page still reads existing cases, and every
// write answers 503 ASSESSMENT_SERVICE_NOT_CONFIGURED).
package assessment

import (
	"context"
	"database/sql"
	"errors"
	"net/http"
	"os"
	"regexp"
	"strings"
	"sync"
	"time"

	"github.com/gorilla/mux"

	"nhi-backend-api/internal/platform/config"
	"nhi-backend-api/internal/platform/database"
	"nhi-backend-api/internal/platform/httpx"
	"nhi-backend-api/internal/platform/logging"
	"nhi-backend-api/internal/platform/middleware"
)

type Handler struct {
	db      *sql.DB
	global  string
	service string
	client  *http.Client
	// One overview per case, replaced when the case's files change (read.go).
	summaries sync.Map
}

func NewHandler(db *database.PostgresDB) *Handler {
	h := &Handler{
		global:  "nhi_global",
		service: strings.TrimRight(strings.TrimSpace(os.Getenv("NHI_ASSESSMENT_SERVICE_URL")), "/"),
		// No overall timeout: an upload returns only when the service has
		// stored every event. Each call is bounded by its request's context.
		client: &http.Client{},
	}
	if db != nil {
		h.db = db.DB
		if g := strings.TrimSpace(db.GlobalSchema()); g != "" {
			h.global = g
		}
	}
	return h
}

// Register mounts the routes on the authenticated /api/v1 router. Writes need
// the write capability (admin, analyst) through the router's authorize step.
func (h *Handler) Register(r *mux.Router) {
	s := r.PathPrefix("/assessment").Subrouter()
	s.HandleFunc("/enabled", h.Enabled).Methods(http.MethodGet)
	s.HandleFunc("/cases", h.Cases).Methods(http.MethodGet)
	s.HandleFunc("/cases", h.CreateCase).Methods(http.MethodPost)
	s.HandleFunc("/cases/{cid}", h.DeleteCase).Methods(http.MethodDelete)
	s.HandleFunc("/cases/{cid}/summary", h.Summary).Methods(http.MethodGet)
	s.HandleFunc("/cases/{cid}/settings", h.Settings).Methods(http.MethodGet)
	s.HandleFunc("/cases/{cid}/analysis", h.Analysis).Methods(http.MethodGet)
	s.HandleFunc("/cases/{cid}/findings", h.Findings).Methods(http.MethodGet)
	s.HandleFunc("/cases/{cid}/findings/{fid:[0-9]+}", h.Finding).Methods(http.MethodGet)
	s.HandleFunc("/cases/{cid}/findings/{fid:[0-9]+}/review", h.Review).Methods(http.MethodPut)
	s.HandleFunc("/cases/{cid}/identities", h.Identities).Methods(http.MethodGet)
	s.HandleFunc("/cases/{cid}/events", h.Events).Methods(http.MethodGet)
	s.HandleFunc("/cases/{cid}/event-values", h.EventValues).Methods(http.MethodGet)
	s.HandleFunc("/cases/{cid}/events/{eid}", h.Event).Methods(http.MethodGet)
	s.HandleFunc("/cases/{cid}/files", h.Files).Methods(http.MethodGet)
	s.HandleFunc("/cases/{cid}/upload", h.Upload).Methods(http.MethodPost)
	s.HandleFunc("/cases/{cid}/ingest/status", h.IngestStatus).Methods(http.MethodGet)
	s.HandleFunc("/cases/{cid}/analyze", h.Analyze).Methods(http.MethodPost)
	s.HandleFunc("/cases/{cid}/analyze/status", h.AnalyzeStatus).Methods(http.MethodGet)
	s.HandleFunc("/cases/{cid}/accounts", h.SaveAccounts).Methods(http.MethodPut)
	s.HandleFunc("/cases/{cid}/allowlist", h.AddAllowRule).Methods(http.MethodPost)
	s.HandleFunc("/cases/{cid}/allowlist/{aid:[0-9]+}", h.RemoveAllowRule).Methods(http.MethodDelete)
	s.HandleFunc("/cases/{cid}/report", h.Report).Methods(http.MethodGet)
	s.HandleFunc("/cases/{cid}/export/{name}", h.Export).Methods(http.MethodGet)
}

// UploadPath matches the upload route. The server's 15 s read timeout is
// lifted for it (see LongUploads): logs can take minutes to send.
var UploadPath = regexp.MustCompile(`^/api/v1/assessment/cases/[A-Za-z0-9_-]{1,64}/upload$`)

// LongUploads clears the read deadline for uploads; it must be the outermost
// middleware, where w is still the server's own writer.
func LongUploads(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method == http.MethodPost && UploadPath.MatchString(r.URL.Path) {
			_ = http.NewResponseController(w).SetReadDeadline(time.Time{})
		}
		next.ServeHTTP(w, r)
	})
}

// Case ids are "c" + 10 hex characters today; anything path-safe is accepted.
var caseID = regexp.MustCompile(`^[A-Za-z0-9_-]{1,64}$`)

func send(w http.ResponseWriter, status int, msg, code string, data any) {
	httpx.SendJSONResponse(w, status, httpx.APIResponse{Success: status < 400, Message: msg, Error: code, Data: data})
}

var errNotEnabled = errors.New("compromise assessment is not enabled for this company")

// schema returns the caller's company schema, or answers the request itself.
// Enabled answers whether the caller's company has the product
// (nhi_global.tenants.aws_compromise), for the console's navigation. Its own
// call, not part of /integrations/aws: that one fails for a company without
// AWS collector settings, which a compromise-only client may not have.
func (h *Handler) Enabled(w http.ResponseWriter, r *http.Request) {
	claims := middleware.GetClaims(r)
	if claims == nil {
		send(w, http.StatusUnauthorized, "Unauthorized", "UNAUTHORIZED", nil)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	on := false
	if h.db != nil {
		_, err := h.tenantSchema(r.Context(), claims.TenantID)
		if err != nil && !errors.Is(err, errNotEnabled) {
			logging.FromContext(r.Context()).Error("assessment: tenant schema", "err", err)
		}
		on = err == nil
	}
	send(w, http.StatusOK, "Assessment", "", map[string]bool{"enabled": on})
}

func (h *Handler) schema(w http.ResponseWriter, r *http.Request) (string, bool) {
	claims := middleware.GetClaims(r)
	if claims == nil {
		send(w, http.StatusUnauthorized, "Unauthorized", "UNAUTHORIZED", nil)
		return "", false
	}
	w.Header().Set("Cache-Control", "no-store")
	if h.db == nil {
		send(w, http.StatusServiceUnavailable, "The database is not configured", "UNAVAILABLE", nil)
		return "", false
	}
	s, err := h.tenantSchema(r.Context(), claims.TenantID)
	if errors.Is(err, errNotEnabled) {
		send(w, http.StatusForbidden, "Compromise assessment is not enabled for this company.", "ASSESSMENT_NOT_ENABLED", nil)
		return "", false
	}
	if err != nil {
		logging.FromContext(r.Context()).Error("assessment: tenant schema", "err", err)
		send(w, http.StatusInternalServerError, "Could not read the company settings", "ASSESSMENT_FAILED", nil)
		return "", false
	}
	return s, true
}

func (h *Handler) tenantSchema(ctx context.Context, tenantID string) (string, error) {
	var s string
	err := h.db.QueryRowContext(ctx, `SELECT COALESCE(TRIM(db_name), '') FROM `+database.Table(h.global, "tenants")+
		` WHERE tenant_id::text = $1 AND aws_compromise IS TRUE`, strings.TrimSpace(tenantID)).Scan(&s)
	if errors.Is(err, sql.ErrNoRows) || (err == nil && s == "") {
		return "", errNotEnabled
	}
	if err != nil {
		// A registry without the column yet: nobody has the product.
		if strings.Contains(err.Error(), "aws_compromise") {
			return "", errNotEnabled
		}
		return "", err
	}
	if err := config.ValidateSchemaName(s); err != nil {
		return "", err
	}
	return s, nil
}

// caseOf checks the {cid} in the path and that the case is in the company's
// schema. It answers the request itself when not.
func (h *Handler) caseOf(w http.ResponseWriter, r *http.Request) (schema, cid string, ok bool) {
	schema, ok = h.schema(w, r)
	if !ok {
		return "", "", false
	}
	cid = mux.Vars(r)["cid"]
	if !caseID.MatchString(cid) {
		send(w, http.StatusBadRequest, "Invalid case id", "INVALID_CASE", nil)
		return "", "", false
	}
	var one int
	err := h.read(r.Context(), cid, func(tx *sql.Tx) error {
		return tx.QueryRowContext(r.Context(), `SELECT 1 FROM `+t(schema, "awsca_cases")+` WHERE case_id = $1`, cid).Scan(&one)
	})
	// No tables yet (the company has no case): no case of that id either.
	if errors.Is(err, sql.ErrNoRows) || database.IsMissingTable(err) {
		send(w, http.StatusNotFound, "Case not found", "CASE_NOT_FOUND", nil)
		return "", "", false
	}
	if err != nil {
		h.fail(w, r, err)
		return "", "", false
	}
	return schema, cid, true
}

func (h *Handler) fail(w http.ResponseWriter, r *http.Request, err error) {
	if errors.Is(err, context.Canceled) {
		return
	}
	if database.IsMissingTable(err) {
		send(w, http.StatusServiceUnavailable, "This company's assessment tables are not set up yet.", "ASSESSMENT_NOT_PROVISIONED", nil)
		return
	}
	logging.FromContext(r.Context()).Error("assessment: query", "err", err)
	send(w, http.StatusInternalServerError, "Could not read the assessment", "ASSESSMENT_FAILED", nil)
}

func t(schema, table string) string { return database.Table(schema, table) }

// read runs fn in a read-only transaction scoped to one case (or '*', which
// row security allows for awsca_cases only). set_config(..., true) lasts for
// this transaction alone, so a pooled connection never carries it on.
func (h *Handler) read(ctx context.Context, cid string, fn func(*sql.Tx) error) error {
	tx, err := h.db.BeginTx(ctx, &sql.TxOptions{ReadOnly: true})
	if err != nil {
		return err
	}
	defer tx.Rollback() //nolint:errcheck // read-only
	if err := scope(ctx, tx, cid); err != nil {
		return err
	}
	return fn(tx)
}

func scope(ctx context.Context, tx *sql.Tx, cid string) error {
	_, err := tx.ExecContext(ctx, `SELECT set_config('awsca.case_id', $1, true)`, cid)
	return err
}
