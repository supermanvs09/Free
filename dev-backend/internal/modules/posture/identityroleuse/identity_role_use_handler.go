package identityroleuse

import (
	"net/http"

	"github.com/gorilla/mux"

	"nhi-backend-api/internal/modules/posture/common"
)

type IdentityRoleUseHandler struct {
	service *IdentityRoleUseService
}

func NewIdentityRoleUseHandler(service *IdentityRoleUseService) *IdentityRoleUseHandler {
	return &IdentityRoleUseHandler{service: service}
}

// Get handles GET /identities/{id}/role-use — the Role use tab. There is no
// window yet: it needs a daily rollup that arrives with the CloudTrail data.
func (h *IdentityRoleUseHandler) Get(w http.ResponseWriter, r *http.Request) {
	c, ok := common.Begin(w, r)
	if !ok {
		return
	}
	id, ok := common.IdentityIDOK(w, mux.Vars(r)["id"])
	if !ok {
		return
	}
	q := r.URL.Query()
	if !common.StrictQuery(w, q, common.Allow("page", "page_size")) {
		return
	}
	page, size, ok := common.ParseNumberedPage(w, q)
	if !ok {
		return
	}
	if common.NotModified(w, r, c, h.service.ScanMeta) {
		return
	}
	env, err := h.service.Get(r.Context(), c, id)
	if err != nil {
		common.Fail(w, r, "load identity role use", err)
		return
	}
	if data, ok := env.Data.(*IdentityRoleUse); ok {
		data.AssumedBy, data.AssumedByPagination = pageRoleUse(data.AssumedBy, page, size)
		data.Assumes, data.AssumesPagination = pageRoleUse(data.Assumes, page, size)
	}
	common.Respond(w, env, true)
}

func pageRoleUse(items []RoleUseItem, page, size int) ([]RoleUseItem, RoleUsePagination) {
	total := len(items)
	start := (page - 1) * size
	if start > total {
		start = total
	}
	end := start + size
	if end > total {
		end = total
	}
	pages := (total + size - 1) / size
	return items[start:end], RoleUsePagination{Page: page, PageSize: size, Total: total, TotalPages: pages}
}
