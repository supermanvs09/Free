package listactions

import (
	"net/http"

	"nhi-backend-api/internal/modules/remediation/common"
	"nhi-backend-api/internal/remediation/domain"
)

type actionsPage struct {
	Items      []domain.Action       `json:"items"`
	Pagination common.ListPagination `json:"pagination"`
}

type ListActionsHandler struct {
	service *ListActionsService
}

func NewListActionsHandler(service *ListActionsService) *ListActionsHandler {
	return &ListActionsHandler{service: service}
}

// List handles GET /actions.
func (h *ListActionsHandler) List(w http.ResponseWriter, r *http.Request) {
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
	acts, err := h.service.List(r.Context(), c)
	if err != nil {
		common.Fail(w, r, "list actions", err)
		return
	}
	items, meta := common.Paginate(acts, page, size)
	common.Respond(w, http.StatusOK, actionsPage{Items: items, Pagination: meta})
}
