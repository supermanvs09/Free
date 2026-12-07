package identitylist

import (
	"errors"
	"fmt"
	"net/http"
	"strings"
	"time"

	"nhi-backend-api/internal/modules/genome/common"
)

// Handler serves GET /api/v1/genome/identities: the baselined identities
// (one item per pipeline baselines row) mapped to their discovery identities. It only reads the JWT claims, validates the request and shapes
// the response; the data work is in Service.
type Handler struct {
	service *Service
	now     func() time.Time
}

// NewHandler creates the handler.
// ListPageMax is the identity list's page-size cap.
const ListPageMax = 2000

func NewHandler(service *Service) *Handler {
	return &Handler{service: service, now: func() time.Time { return time.Now().UTC().Truncate(time.Second) }}
}

// Query parameters.
var allowed = map[string]struct{}{
	"source_type": {}, "search": {}, "account_id": {}, "region": {}, "status": {},
	"baseline_status": {}, "mapping": {}, "sort": {}, "limit": {}, "cursor": {}, "from": {}, "to": {},
}

// Get handles GET /api/v1/genome/identities.
func (h *Handler) Get(w http.ResponseWriter, r *http.Request) {
	rid := common.RequestID(r)
	w.Header().Set("X-Request-ID", rid)
	defer common.Recover(w, r, "identity list", rid)
	ctx, cancel := common.RequestContext(r)
	defer cancel()

	claims, ok := common.RequireClaims(w, r, rid)
	if !ok {
		return
	}
	q := r.URL.Query()
	if unknown, bad := common.CheckUnknown(q, allowed); bad {
		common.WriteError(w, http.StatusBadRequest, common.CodeValidation, common.UnknownParamMessage(q, unknown, allowed), rid)
		return
	}
	if err := common.CheckParamLimits(q); err != nil {
		common.WriteError(w, http.StatusBadRequest, common.CodeValidation, err.Error(), rid)
		return
	}
	sortBy := strings.ToLower(strings.TrimSpace(q.Get("sort")))
	switch sortBy {
	case "":
		sortBy = SortRiskDesc
	case SortRiskDesc, SortLastSeenDesc, SortNameAsc:
	default:
		common.WriteError(w, http.StatusBadRequest, common.CodeValidation,
			fmt.Sprintf("sort must be one of %s, %s, %s", SortRiskDesc, SortLastSeenDesc, SortNameAsc), rid)
		return
	}
	mapping := strings.ToLower(strings.TrimSpace(q.Get("mapping")))
	if mapping != "" && mapping != MappingMapped && mapping != MappingUnmapped {
		common.WriteError(w, http.StatusBadRequest, common.CodeValidation,
			fmt.Sprintf("mapping must be one of %s, %s", MappingMapped, MappingUnmapped), rid)
		return
	}
	// The console reads the whole fleet in one call: every page recomputes the
	// whole list (log_events facts, sort) before cutting it, so paging it in
	// 100s repeated that work once per page, one page after another.
	// ponytail: one call for up to 2000 baselines; past that the console pages.
	limit, err := common.ParseLimit(q, "limit", ListPageMax)
	if err != nil {
		common.WriteError(w, http.StatusBadRequest, common.CodeValidation, err.Error(), rid)
		return
	}

	rawFrom, rawTo, err := common.ParseOptionalWindow(q)
	if err != nil {
		common.WriteError(w, http.StatusBadRequest, common.CodeValidation, err.Error(), rid)
		return
	}
	anomalyFrom, anomalyTo, err := common.NormalizeAnomalyWindow(rawFrom, rawTo, h.now())
	if err != nil {
		common.WriteError(w, http.StatusBadRequest, common.CodeValidation, err.Error(), rid)
		return
	}

	data, next, err := h.service.List(ctx, claims.UserID, claims.TenantID, claims.DBName, Params{
		SourceType:     strings.ToUpper(strings.TrimSpace(q.Get("source_type"))),
		Search:         strings.TrimSpace(q.Get("search")),
		AccountID:      strings.TrimSpace(q.Get("account_id")),
		Region:         strings.TrimSpace(q.Get("region")),
		Status:         strings.TrimSpace(q.Get("status")),
		BaselineStatus: strings.ToLower(strings.TrimSpace(q.Get("baseline_status"))),
		Mapping:        mapping,
		Sort:           sortBy,
		Limit:          limit,
		Cursor:         strings.TrimSpace(q.Get("cursor")),
		AnomalyFrom:    anomalyFrom, AnomalyTo: anomalyTo,
	})
	if errors.Is(err, common.ErrInvalidCursor) {
		common.WriteError(w, http.StatusBadRequest, common.CodeValidation, "cursor is invalid", rid)
		return
	}
	if err != nil {
		common.WriteServiceError(w, r, "identity list", rid, err)
		return
	}
	common.WriteJSON(w, http.StatusOK, common.Envelope{
		Data: data,
		Meta: common.Meta{RequestID: rid, GeneratedAt: h.now(), NextCursor: next},
	})
}
