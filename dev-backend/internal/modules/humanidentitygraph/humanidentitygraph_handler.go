package humanidentitygraph

import (
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"net/url"
	"regexp"
	"strconv"
	"strings"

	"github.com/neo4j/neo4j-go-driver/v5/neo4j"

	"nhi-backend-api/internal/platform/middleware"
)

// Handler serves the three human-identity-graph endpoints.
type Handler struct {
	svc *Service
}

func NewHandler(svc *Service) *Handler { return &Handler{svc: svc} }

var humanIDRe = regexp.MustCompile(`^[0-9a-fA-F-]{1,64}$`)

const maxGraphHops = 6
const defaultGraphHops = 4

// begin takes the tenant from the JWT. It writes the error itself and
// returns ok=false when the request must stop.
func begin(w http.ResponseWriter, r *http.Request) (caller, bool) {
	claims := middleware.GetClaims(r)
	if claims == nil || claims.DBName == "" {
		writeError(w, http.StatusUnauthorized, codeUnauthorized, "missing or invalid token", "")
		return caller{}, false
	}
	return caller{DBName: claims.DBName}, true
}

var accountIDRe = regexp.MustCompile(`^\d{12}$`)

const maxAccountIDs = 50

// parseAccountIDs reads ?account_id=<id>[,<id>...]: 12-digit AWS account IDs,
// duplicates dropped, in the order given. No parameter gives nil (all accounts).
func parseAccountIDs(q url.Values) ([]string, error) {
	vals, has := q["account_id"]
	if !has {
		return nil, nil
	}
	if len(vals) > 1 {
		return nil, errors.New("account_id may be given once, with several accounts separated by commas")
	}
	var out []string
	seen := map[string]bool{}
	for _, part := range strings.Split(vals[0], ",") {
		part = strings.TrimSpace(part)
		if !accountIDRe.MatchString(part) {
			return nil, errors.New("account_id must be one or more 12-digit AWS account IDs separated by commas")
		}
		if !seen[part] {
			seen[part] = true
			out = append(out, part)
		}
	}
	if len(out) > maxAccountIDs {
		return nil, fmt.Errorf("account_id accepts at most %d accounts", maxAccountIDs)
	}
	return out, nil
}

// Humans: GET /human-identity-graph/humans[?account_id=<id>[,<id>...]]
func (h *Handler) Humans(w http.ResponseWriter, r *http.Request) {
	c, ok := begin(w, r)
	if !ok {
		return
	}
	accountIDs, err := parseAccountIDs(r.URL.Query())
	if err != nil {
		invalid(w, "account_id", err.Error())
		return
	}
	page, size := 1, 25
	for name, target := range map[string]*int{"page": &page, "page_size": &size} {
		if raw := strings.TrimSpace(r.URL.Query().Get(name)); raw != "" {
			n, e := strconv.Atoi(raw)
			max := 100000
			if name == "page_size" {
				max = 100
			}
			if e != nil || n < 1 || n > max {
				invalid(w, name, name+" is out of range")
				return
			}
			*target = n
		}
	}
	humans, err := h.svc.Humans(r.Context(), c, accountIDs)
	if err != nil {
		fail(w, "list humans", err)
		return
	}
	total := len(humans)
	start := (page - 1) * size
	if start > total {
		start = total
	}
	end := start + size
	if end > total {
		end = total
	}
	resp := newHumansResponse(humans[start:end], accountIDs)
	resp.Meta.Total = total
	resp.Meta.Page = page
	resp.Meta.PageSize = size
	resp.Meta.TotalPages = (total + size - 1) / size
	writeJSON(w, http.StatusOK, resp)
}

// Subgraph: GET /human-identity-graph/graph?human=<id>
func (h *Handler) Subgraph(w http.ResponseWriter, r *http.Request) {
	c, ok := begin(w, r)
	if !ok {
		return
	}
	id := r.URL.Query().Get("human")
	if id == "" || !humanIDRe.MatchString(id) {
		invalid(w, "human", "human is required and must be a human identity id")
		return
	}
	graph, err := h.svc.Graph(r.Context(), c, id, defaultGraphHops)
	if err != nil {
		fail(w, "load the graph", err)
		return
	}
	respond(w, http.StatusOK, graph)
}

// TriggerSync: POST /human-identity-graph/sync[?account_id=<id>[,<id>...]]
func (h *Handler) TriggerSync(w http.ResponseWriter, r *http.Request) {
	c, ok := begin(w, r)
	if !ok {
		return
	}
	accountIDs, err := parseAccountIDs(r.URL.Query())
	if err != nil {
		invalid(w, "account_id", err.Error())
		return
	}
	result, err := h.svc.Sync(r.Context(), c, accountIDs)
	if err != nil {
		fail(w, "run the correlation sync", err)
		return
	}
	respond(w, http.StatusOK, result)
}

// ── Request and response helpers ─────────────────────────────────────────────

func respond(w http.ResponseWriter, status int, v any) {
	writeJSON(w, status, envelope{Data: v})
}

func writeJSON(w http.ResponseWriter, status int, v any) {
	body, err := json.Marshal(v)
	if err != nil {
		slog.Error("human identity graph api: encode response", "err", err)
		status, body = http.StatusInternalServerError,
			[]byte(`{"error":{"code":"internal","message":"failed to encode response"}}`)
	}
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_, _ = w.Write(body)
}

func writeError(w http.ResponseWriter, status int, code, message, field string) {
	writeJSON(w, status, errorEnvelope{Error: errorBody{Code: code, Message: message, Field: field}})
}

func invalid(w http.ResponseWriter, field, message string) {
	writeError(w, http.StatusBadRequest, codeInvalid, message, field)
}

// graphUnreachable reports that Neo4j did not answer, directly or after the
// driver's retries.
func graphUnreachable(err error) bool {
	var conn *neo4j.ConnectivityError
	var limit *neo4j.TransactionExecutionLimit
	return errors.As(err, &conn) || errors.As(err, &limit)
}

func fail(w http.ResponseWriter, what string, err error) {
	switch {
	case errors.Is(err, ErrGraphNotConfigured):
		writeError(w, http.StatusServiceUnavailable, codeInternal, err.Error(), "")
	case errors.Is(err, ErrSyncBusy):
		writeError(w, http.StatusConflict, codeConflict, err.Error(), "")
	case graphUnreachable(err):
		slog.Error("human identity graph api: neo4j unreachable", "what", what, "err", err)
		writeError(w, http.StatusServiceUnavailable, codeUnavailable, "the graph database is unavailable", "")
	default:
		slog.Error("human identity graph api failed", "what", what, "err", err)
		writeError(w, http.StatusInternalServerError, codeInternal, "failed to "+what, "")
	}
}
