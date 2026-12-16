package identitylist

import (
	"errors"
	"fmt"
	"net/http"
	"strconv"
	"strings"
	"time"

	"nhi-backend-api/internal/modules/genome/common"
)

const ListPageMax = 2000

type Handler struct {
	service *Service
	now     func() time.Time
}

func NewHandler(service *Service) *Handler {
	return &Handler{
		service: service,
		now:     func() time.Time { return time.Now().UTC().Truncate(time.Second) },
	}
}

var allowed = map[string]struct{}{
	"source_type":     {},
	"identity_name":   {},
	"search":          {},
	"account_id":      {},
	"region":          {},
	"status":          {},
	"baseline_status": {},
	"mapping":         {},
	"sort":            {},
	"page":            {},
	"limit":           {},
	"cursor":          {},
	"from":            {},
	"to":              {},
}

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

	limit, err := common.ParseLimit(q, "limit", ListPageMax)
	if err != nil {
		common.WriteError(w, http.StatusBadRequest, common.CodeValidation, err.Error(), rid)
		return
	}

	page := 1
	if q.Has("page") {
		page, err = strconv.Atoi(strings.TrimSpace(q.Get("page")))
		if err != nil || page < 1 {
			common.WriteError(w, http.StatusBadRequest, common.CodeValidation, "page must be a positive integer", rid)
			return
		}
	}
	cursor := strings.TrimSpace(q.Get("cursor"))
	if cursor != "" && q.Has("page") {
		common.WriteError(w, http.StatusBadRequest, common.CodeValidation, "page and cursor cannot be used together", rid)
		return
	}

	rawFrom, rawTo, err := common.ParseOptionalWindow(q)
	if err != nil {
		common.WriteError(w, http.StatusBadRequest, common.CodeValidation, err.Error(), rid)
		return
	}
	var anomalyFrom, anomalyTo *time.Time
	if rawFrom != nil || rawTo != nil {
		af, at, wErr := common.NormalizeAnomalyWindow(rawFrom, rawTo, h.now())
		if wErr != nil {
			common.WriteError(w, http.StatusBadRequest, common.CodeValidation, wErr.Error(), rid)
			return
		}
		anomalyFrom, anomalyTo = &af, &at
	}

	data, next, err := h.service.List(ctx, claims.UserID, claims.TenantID, claims.DBName, Params{
		SourceType:     strings.ToUpper(strings.TrimSpace(q.Get("source_type"))),
		IdentityName:   strings.TrimSpace(q.Get("identity_name")),
		Search:         strings.TrimSpace(q.Get("search")),
		AccountID:      strings.TrimSpace(q.Get("account_id")),
		Region:         strings.TrimSpace(q.Get("region")),
		Status:         strings.TrimSpace(q.Get("status")),
		BaselineStatus: strings.ToLower(strings.TrimSpace(q.Get("baseline_status"))),
		Mapping:        mapping,
		Sort:           sortBy,
		Page:           page,
		Limit:          limit,
		Cursor:         cursor,
		AnomalyFrom:    anomalyFrom,
		AnomalyTo:      anomalyTo,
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
