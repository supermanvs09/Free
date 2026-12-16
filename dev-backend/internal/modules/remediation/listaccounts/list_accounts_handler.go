package listaccounts

import (
	"net/http"

	"nhi-backend-api/internal/modules/remediation/common"
	"nhi-backend-api/internal/remediation/domain"
)

type accountsPage struct {
	Items      []domain.Account      `json:"items"`
	Pagination common.ListPagination `json:"pagination"`
}

type ListAccountsHandler struct {
	service *ListAccountsService
}

func NewListAccountsHandler(service *ListAccountsService) *ListAccountsHandler {
	return &ListAccountsHandler{service: service}
}

// List handles GET /accounts.
func (h *ListAccountsHandler) List(w http.ResponseWriter, r *http.Request) {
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
		common.Fail(w, r, "list remediation accounts", err)
		return
	}
	items, meta := common.Paginate(list, page, size)
	common.Respond(w, http.StatusOK, accountsPage{Items: items, Pagination: meta})
}
