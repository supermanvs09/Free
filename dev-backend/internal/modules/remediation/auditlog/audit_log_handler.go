package auditlog

import (
	"net/http"
	"strings"

	"nhi-backend-api/internal/modules/remediation/common"
)

type AuditLogHandler struct {
	service *AuditLogService
}

func NewAuditLogHandler(service *AuditLogService) *AuditLogHandler {
	return &AuditLogHandler{service: service}
}

var allowed = common.Allow("plan_id", "limit", "offset")

// List handles GET /audit.
func (h *AuditLogHandler) List(w http.ResponseWriter, r *http.Request) {
	c, ok := common.Begin(w, r)
	if !ok {
		return
	}
	q := r.URL.Query()
	if !common.StrictQuery(w, q, allowed) {
		return
	}
	limit, ok := common.QueryInt(w, q, "limit")
	if !ok {
		return
	}
	if limit == 0 {
		limit = defaultLimit
	}
	if limit > maxLimit {
		limit = maxLimit
	}
	offset, ok := common.QueryInt(w, q, "offset")
	if !ok {
		return
	}
	if offset < 0 || offset > 100000 {
		common.Invalid(w, "offset", "offset must be from 0 to 100000")
		return
	}
	evs, err := h.service.List(r.Context(), c, AuditQuery{PlanID: strings.TrimSpace(q.Get("plan_id")), Limit: limit + 1, Offset: offset})
	if err != nil {
		common.Fail(w, r, "read audit trail", err)
		return
	}
	hasMore := len(evs) > limit
	if hasMore {
		evs = evs[:limit]
	}
	var next *int
	if hasMore {
		n := offset + limit
		next = &n
	}
	common.Respond(w, http.StatusOK, map[string]any{"items": evs, "pagination": map[string]any{"limit": limit, "offset": offset, "has_more": hasMore, "next_offset": next}})
}
