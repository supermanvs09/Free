package filters

import (
	"net/http"
	"strconv"

	"nhi-backend-api/internal/identitygraph"
	"nhi-backend-api/internal/platform/httpx"
	"nhi-backend-api/internal/platform/middleware"
)

type FilterHandler struct {
	filterService *FilterService
}

func NewFilterHandler(filterService *FilterService) *FilterHandler {
	return &FilterHandler{filterService: filterService}
}

func (h *FilterHandler) GetFilters(w http.ResponseWriter, r *http.Request) {
	claims := middleware.GetClaims(r)
	if claims == nil {
		httpx.SendJSONResponse(w, http.StatusUnauthorized, httpx.APIResponse{
			Success: false,
			Message: "Unauthorized",
			Error:   "UNAUTHORIZED",
		})
		return
	}

	if httpx.RejectUnknownQuery(w, r, map[string]struct{}{"page": {}, "page_size": {}}) {
		return
	}
	page, size := 1, 25
	for name, target := range map[string]*int{"page": &page, "page_size": &size} {
		if raw := r.URL.Query().Get(name); raw != "" {
			n, err := strconv.Atoi(raw)
			max := 100000
			if name == "page_size" {
				max = 100
			}
			if err != nil || n < 1 || n > max {
				httpx.SendJSONResponse(w, http.StatusBadRequest, httpx.APIResponse{Success: false, Message: name + " is out of range", Error: "INVALID_PAGINATION"})
				return
			}
			*target = n
		}
	}

	filters, err := h.filterService.GetFilters(r.Context(), claims.UserID, claims.TenantID, claims.DBName)
	if err != nil {
		httpx.SendServerError(w, r, err, "Failed to retrieve filter options", "FILTERS_LOAD_FAILED")
		return
	}
	filters.Pagination = map[string]identitygraph.FilterPagination{}
	filters.Accounts, filters.Pagination["accounts"] = paginateFilter(filters.Accounts, page, size)
	filters.Regions, filters.Pagination["regions"] = paginateFilter(filters.Regions, page, size)
	filters.IdentityTypes, filters.Pagination["identity_types"] = paginateFilter(filters.IdentityTypes, page, size)
	filters.FunctionalClasses, filters.Pagination["functional_classes"] = paginateFilter(filters.FunctionalClasses, page, size)
	filters.CredentialTypes, filters.Pagination["credential_types"] = paginateFilter(filters.CredentialTypes, page, size)
	filters.Environments, filters.Pagination["environments"] = paginateFilter(filters.Environments, page, size)
	filters.Statuses, filters.Pagination["statuses"] = paginateFilter(filters.Statuses, page, size)

	httpx.SendJSONResponse(w, http.StatusOK, httpx.APIResponse{
		Success: true,
		Message: "Filter options retrieved successfully",
		Data:    filters,
	})
}

func paginateFilter[T any](items []T, page, size int) ([]T, identitygraph.FilterPagination) {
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
	return items[start:end], identitygraph.FilterPagination{Page: page, PageSize: size, Total: total, TotalPages: pages}
}
