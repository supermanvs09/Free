package identitychecks

import (
	"net/http"
	"strings"

	"github.com/gorilla/mux"

	"nhi-backend-api/internal/modules/posture/common"
)

type IdentityChecksHandler struct {
	service *IdentityChecksService
}

func NewIdentityChecksHandler(service *IdentityChecksService) *IdentityChecksHandler {
	return &IdentityChecksHandler{service: service}
}

// Get handles GET /identities/{id}/checks?status=failed|passed|all&pillar= —
// the Checks tab.
func (h *IdentityChecksHandler) Get(w http.ResponseWriter, r *http.Request) {
	c, ok := common.Begin(w, r)
	if !ok {
		return
	}
	id, ok := common.IdentityIDOK(w, mux.Vars(r)["id"])
	if !ok {
		return
	}
	q := r.URL.Query()
	if !common.StrictQuery(w, q, common.Allow("status", "pillar", "page", "page_size")) {
		return
	}
	page, size, ok := common.ParseNumberedPage(w, q)
	if !ok {
		return
	}
	f := IdentityChecksFilter{Status: ChecksAll}
	if raw := strings.ToLower(strings.TrimSpace(q.Get("status"))); raw != "" {
		switch raw {
		case ChecksFailed, ChecksPassed, ChecksCovered, ChecksAll:
			f.Status = raw
		default:
			common.Invalid(w, "status", "status must be failed, passed, covered or all")
			return
		}
	}
	if raw := normPillar(q.Get("pillar")); raw != "" {
		if !common.TokenRegex.MatchString(raw) {
			common.Invalid(w, "pillar", "pillar is not valid")
			return
		}
		f.Pillar = raw
	}
	if common.NotModified(w, r, c, h.service.ScanMeta) {
		return
	}
	env, err := h.service.Get(r.Context(), c, id, f)
	if err != nil {
		common.Fail(w, r, "load identity checks", err)
		return
	}
	items, _ := env.Data.([]IdentityCheck)
	total := len(items)
	start := (page - 1) * size
	if start > total {
		start = total
	}
	end := start + size
	if end > total {
		end = total
	}
	env.Data = items[start:end]
	pages := (total + size - 1) / size
	env.Page = &common.Page{Limit: size, Number: page, Total: total, TotalPages: pages}
	common.Respond(w, env, true)
}
