package identitycredentials

import (
	"net/http"

	"github.com/gorilla/mux"

	"nhi-backend-api/internal/modules/posture/common"
)

type IdentityCredentialsHandler struct {
	service *IdentityCredentialsService
}

func NewIdentityCredentialsHandler(service *IdentityCredentialsService) *IdentityCredentialsHandler {
	return &IdentityCredentialsHandler{service: service}
}

// Get handles GET /identities/{id}/credentials — the Credentials tab.
func (h *IdentityCredentialsHandler) Get(w http.ResponseWriter, r *http.Request) {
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
		common.Fail(w, r, "load identity credentials", err)
		return
	}
	items, _ := env.Data.([]IdentityCredential)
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
