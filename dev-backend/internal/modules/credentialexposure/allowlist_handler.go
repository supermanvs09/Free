package credentialexposure

import (
	"net/http"
	"strconv"
	"strings"

	"nhi-backend-api/internal/platform/middleware"
)

var allowlistListAllowed = map[string]struct{}{"client_id": {}, "limit": {}, "offset": {}}

type AllowlistHandler struct{ service *AllowlistService }

func NewAllowlistHandler(service *AllowlistService) *AllowlistHandler {
	return &AllowlistHandler{service: service}
}

func (h *AllowlistHandler) List(w http.ResponseWriter, r *http.Request) {
	if !requireScannerAdmin(w, r) {
		return
	}
	claims := middleware.GetClaims(r)
	if rejectUnknownQuery(w, r, allowlistListAllowed) {
		return
	}
	q := r.URL.Query()
	id := strings.TrimSpace(q.Get("client_id"))
	if len(id) > 200 {
		writeAPIError(w, http.StatusBadRequest, "client_id exceeds 200 characters", "INVALID_QUERY")
		return
	}
	limit, offset := 100, 0
	if raw := q.Get("limit"); raw != "" {
		n, err := strconv.Atoi(raw)
		if err != nil || n < 1 || n > 500 {
			writeAPIError(w, http.StatusBadRequest, "limit must be between 1 and 500", "INVALID_QUERY")
			return
		}
		limit = n
	}
	if raw := q.Get("offset"); raw != "" {
		n, err := strconv.Atoi(raw)
		if err != nil || n < 0 {
			writeAPIError(w, http.StatusBadRequest, "offset must be a non-negative integer", "INVALID_QUERY")
			return
		}
		offset = n
	}
	entries, err := h.service.List(r.Context(), claims.UserID, claims.TenantID, claims.DBName, id)
	if err != nil {
		writeServerError(w, r, err, "Unable to load allowlist")
		return
	}
	total := len(entries)
	if offset > total {
		offset = total
	}
	end := offset + limit
	if end > total {
		end = total
	}
	writeJSON(w, http.StatusOK, AllowlistListResponse{Entries: entries[offset:end], Count: total, Limit: limit, Offset: offset})
}

func (h *AllowlistHandler) Create(w http.ResponseWriter, r *http.Request) {
	if !requireScannerAdmin(w, r) {
		return
	}
	claims := middleware.GetClaims(r)
	if rejectUnknownQuery(w, r, map[string]struct{}{}) {
		return
	}
	var req AllowlistRequest
	if !decodeJSONBody(w, r, &req) {
		return
	}
	req.DismissedBy = claims.UserID // the signed-in user, never the client's claim
	entry, err := h.service.Upsert(r.Context(), claims.UserID, claims.TenantID, claims.DBName, req)
	if err != nil {
		writeAllowlistError(w, r, "upsert", err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"ok": true, "entry": entry})
}

func (h *AllowlistHandler) Delete(w http.ResponseWriter, r *http.Request) {
	if !requireScannerAdmin(w, r) {
		return
	}
	claims := middleware.GetClaims(r)
	if rejectUnknownQuery(w, r, map[string]struct{}{}) {
		return
	}
	var req AllowlistRequest
	if !decodeJSONBody(w, r, &req) {
		return
	}
	ok, err := h.service.Delete(r.Context(), claims.UserID, claims.TenantID, claims.DBName, req)
	if err != nil {
		writeAllowlistError(w, r, "delete", err)
		return
	}
	writeJSON(w, http.StatusOK, OKResponse{OK: ok})
}

// writeAllowlistError returns validation errors (safe messages) as 400 and
// hides everything else (database/resolver detail) behind a generic 500.
func writeAllowlistError(w http.ResponseWriter, r *http.Request, op string, err error) {
	writeInvalidOr(w, r, err, "INVALID_ALLOWLIST_ENTRY", "Unable to update the allowlist")
}
