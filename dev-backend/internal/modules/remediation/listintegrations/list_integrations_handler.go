package listintegrations

import (
	"net/http"

	"nhi-backend-api/internal/modules/remediation/common"
	"nhi-backend-api/internal/remediation/domain"
)

type integrationsPage struct {
	Items      []domain.Integration  `json:"items"`
	Pagination common.ListPagination `json:"pagination"`
}

type ListIntegrationsHandler struct {
	service *ListIntegrationsService
}

func NewListIntegrationsHandler(service *ListIntegrationsService) *ListIntegrationsHandler {
	return &ListIntegrationsHandler{service: service}
}

// List handles GET /integrations.
func (h *ListIntegrationsHandler) List(w http.ResponseWriter, r *http.Request) {
	c, ok := common.Begin(w, r)
	if !ok {
		return
	}
	q := r.URL.Query()
	if !common.StrictQuery(w, q, common.Allow("page", "page_size")) {
		return
	}
	page, size, ok := common.ParsePage(w, q)
	if !ok {
		return
	}
	list, err := h.service.List(r.Context(), c)
	if err != nil {
		common.Fail(w, r, "list integrations", err)
		return
	}
	items, meta := common.Paginate(list, page, size)
	common.Respond(w, http.StatusOK, integrationsPage{Items: items, Pagination: meta})
}
