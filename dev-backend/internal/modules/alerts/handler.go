package alerts

import (
	"errors"
	"net/http"
	"regexp"
	"strconv"
	"strings"
	"time"

	"github.com/gorilla/mux"

	"nhi-backend-api/internal/modules/credentialexposure"
	"nhi-backend-api/internal/platform/authz"
	"nhi-backend-api/internal/platform/httpx"
	"nhi-backend-api/internal/platform/middleware"
	"nhi-backend-api/internal/platform/scope"
)

// Handler serves /api/v1/alerts. Tenant, schema and accounts come from the
// signed-in user only.
type Handler struct {
	repo     Repo
	exposure *credentialexposure.FindingsRepository
	genome   GenomeLister
	resolver *scope.Resolver
	cache    inboxCache
}

func NewHandler(resolver *scope.Resolver, exposure *credentialexposure.FindingsRepository, genome GenomeLister) *Handler {
	return &Handler{resolver: resolver, exposure: exposure, genome: genome}
}

// Register mounts the endpoints on the authenticated /api/v1 router.
func (h *Handler) Register(r *mux.Router) {
	r.HandleFunc("/alerts", h.List).Methods(http.MethodGet)
	r.HandleFunc("/alerts/summary", h.Summary).Methods(http.MethodGet)
	r.HandleFunc("/alerts/identities/{id:.+}", h.Identity).Methods(http.MethodGet)
}

const exposureLimit = 200

// genomeLimit caps the open anomalies the inbox reads (it used to be ten
// pages of 100).
const genomeLimit = 1000

var identityIDRe = regexp.MustCompile(`^[A-Za-z0-9:/_.@+=,-]{1,512}$`)

func fail(w http.ResponseWriter, status int, msg, code string) {
	httpx.SendJSONResponse(w, status, httpx.APIResponse{Success: false, Message: msg, Error: code})
}

func (h *Handler) scope(w http.ResponseWriter, r *http.Request) *scope.DataScope {
	claims := middleware.GetClaims(r)
	if claims == nil {
		fail(w, http.StatusUnauthorized, "Unauthorized", "UNAUTHORIZED")
		return nil
	}
	ds, err := h.resolver.Resolve(r.Context(), claims.UserID, claims.TenantID, claims.DBName)
	if err != nil {
		httpx.SendServerError(w, r, err, "Could not load your workspace", "SCOPE_UNAVAILABLE")
		return nil
	}
	return ds
}

func parseTime(s string) (time.Time, bool) {
	for _, layout := range []string{time.RFC3339Nano, time.RFC3339, "2006-01-02 15:04:05.999999-07", "2006-01-02 15:04:05", "2006-01-02T15:04:05"} {
		if t, err := time.Parse(layout, s); err == nil {
			return t, true
		}
	}
	return time.Time{}, false
}

// List: GET /alerts - the unified inbox.
func (h *Handler) List(w http.ResponseWriter, r *http.Request) {
	ds := h.scope(w, r)
	if ds == nil {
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
				fail(w, http.StatusBadRequest, name+" is out of range", "INVALID_PAGINATION")
				return
			}
			*target = n
		}
	}
	c := middleware.GetClaims(r)
	out, err := h.cachedInbox(r.Context(), ds, c.UserID, c.TenantID, c.DBName, authz.Can(authz.NormalizeRole(c.Role), authz.CapExposure))
	if err != nil {
		httpx.SendServerError(w, r, err, "Alerts could not be loaded", "ALERTS_FAILED")
		return
	}
	total := len(out.Alerts)
	start := (page - 1) * size
	if start > total {
		start = total
	}
	end := start + size
	if end > total {
		end = total
	}
	out.Alerts = out.Alerts[start:end]
	out.Pagination = AlertPagination{Page: page, PageSize: size, Total: total, TotalPages: (total + size - 1) / size}
	httpx.SendJSONResponse(w, http.StatusOK, httpx.APIResponse{Success: true, Message: "ok", Data: out})
}

// Summary: GET /alerts/summary - the counts behind the navigation badge.
func (h *Handler) Summary(w http.ResponseWriter, r *http.Request) {
	ds := h.scope(w, r)
	if ds == nil {
		return
	}
	c := middleware.GetClaims(r)
	page, size := 1, 25
	for name, target := range map[string]*int{"page": &page, "page_size": &size} {
		if raw := strings.TrimSpace(r.URL.Query().Get(name)); raw != "" {
			n, e := strconv.Atoi(raw)
			max := 100000
			if name == "page_size" {
				max = 100
			}
			if e != nil || n < 1 || n > max {
				fail(w, http.StatusBadRequest, name+" is out of range", "INVALID_PAGINATION")
				return
			}
			*target = n
		}
	}
	out, err := h.cachedInbox(r.Context(), ds, c.UserID, c.TenantID, c.DBName, authz.Can(authz.NormalizeRole(c.Role), authz.CapExposure))
	if err != nil {
		httpx.SendServerError(w, r, err, "Alerts could not be loaded", "ALERTS_FAILED")
		return
	}
	// Each alert's key and time too, so the console can tell read from unread
	// without fetching the whole inbox (read state lives in the browser).
	items := make([]summaryItem, 0, len(out.Alerts))
	for _, a := range out.Alerts {
		items = append(items, summaryItem{Key: a.Key, Source: a.Source, DetectedAt: a.DetectedAt, Acked: a.Facts["ack_at"] != ""})
	}
	total := len(items)
	start := (page - 1) * size
	if start > total {
		start = total
	}
	end := start + size
	if end > total {
		end = total
	}
	items = items[start:end]
	httpx.SendJSONResponse(w, http.StatusOK, httpx.APIResponse{Success: true, Message: "ok", Data: struct {
		InboxSummary
		Items      []summaryItem   `json:"items"`
		Pagination AlertPagination `json:"pagination"`
	}{out.Summary, items, AlertPagination{Page: page, PageSize: size, Total: total, TotalPages: (total + size - 1) / size}}})
}

type summaryItem struct {
	Key        string    `json:"key"`
	Source     string    `json:"source"`
	DetectedAt time.Time `json:"detected_at"`
	// Acked: the posture service records the alert as acknowledged.
	Acked bool `json:"acked,omitempty"`
}

// Identity: GET /alerts/identities/{id} - why one identity's score dropped.
func (h *Handler) Identity(w http.ResponseWriter, r *http.Request) {
	id := mux.Vars(r)["id"]
	if !identityIDRe.MatchString(id) {
		fail(w, http.StatusBadRequest, "Invalid identity ID", "INVALID_REQUEST")
		return
	}
	ds := h.scope(w, r)
	if ds == nil {
		return
	}
	out, err := h.repo.Identity(r.Context(), ds, id)
	if errors.Is(err, errNotFound) {
		fail(w, http.StatusNotFound, "This identity has no posture score in the accounts you are viewing", "NOT_FOUND")
		return
	}
	if err != nil {
		httpx.SendServerError(w, r, err, "The alert could not be loaded", "ALERT_FAILED")
		return
	}
	httpx.SendJSONResponse(w, http.StatusOK, httpx.APIResponse{Success: true, Message: "ok", Data: out})
}
