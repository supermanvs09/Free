package anomalylist

import (
	"context"
	"errors"
	"net/http"
	"strconv"
	"strings"
	"time"

	"nhi-backend-api/internal/modules/genome/common"
)

const (
	defaultAnomalyIdentityLimit = 10
	defaultAnomalyGroupLimit    = 10
	maxAnomalyGroupLimit        = 100
)

type Handler struct {
	service *Service
	now     func() time.Time
	// ResolveKeys maps a genome page key (source_type + identity_name) to the
	// keys its alerts are recorded under, the same way its summary and
	// timeline resolve it; found is false when the pair is not a genome
	// identity, and the filter then matches the pair literally. Nil: literal.
	ResolveKeys func(ctx context.Context, userID, tenantID, dbName, sourceType, identityName string) (keys []common.MonitoringKey, found bool, err error)
}

func NewHandler(service *Service) *Handler {
	return &Handler{
		service: service,
		now: func() time.Time {
			return time.Now().UTC().Truncate(time.Second)
		},
	}
}

var allowed = map[string]struct{}{
	"severity":      {},
	"dimension":     {},
	"state":         {},
	"source_type":   {},
	"identity_name": {},
	"account_id":    {},
	"search":        {},
	"from":          {},
	"to":            {},
	"page":          {},
	"limit":         {},
	"group_page":    {},
	"group_limit":   {},
	"event_id":      {},
	"cursor":        {}, // retained for backward compatibility
}

var severities = map[string]string{
	"critical": "Critical",
	"high":     HighSeverityLabel,
	"medium":   "Medium",
	"low":      "Low",
}

const HighSeverityLabel = "High"

func (h *Handler) Get(w http.ResponseWriter, r *http.Request) {
	rid := common.RequestID(r)
	w.Header().Set("X-Request-ID", rid)
	defer common.Recover(w, r, "anomaly list", rid)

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

	params := Params{
		Dimension:    strings.TrimSpace(q.Get("dimension")),
		AccountID:    strings.TrimSpace(q.Get("account_id")),
		State:        strings.TrimSpace(q.Get("state")),
		SourceType:   strings.ToUpper(strings.TrimSpace(q.Get("source_type"))),
		IdentityName: strings.TrimSpace(q.Get("identity_name")),
		Search:       strings.TrimSpace(q.Get("search")),
		Cursor:       strings.TrimSpace(q.Get("cursor")),
		Page:         1,
		Limit:        defaultAnomalyIdentityLimit,
		GroupPage:    1,
		GroupLimit:   defaultAnomalyGroupLimit,
		EventID:      strings.TrimSpace(q.Get("event_id")),
	}

	if value := strings.TrimSpace(q.Get("severity")); value != "" {
		canonical, found := severities[strings.ToLower(value)]
		if !found {
			common.WriteError(w, http.StatusBadRequest, common.CodeValidation, "severity must be one of Critical, High, Medium, Low", rid)
			return
		}
		params.Severity = canonical
	}

	if value := strings.TrimSpace(q.Get("page")); value != "" {
		page, parseErr := strconv.Atoi(value)
		if parseErr != nil || page < 1 {
			common.WriteError(w, http.StatusBadRequest, common.CodeValidation, "page must be a positive integer", rid)
			return
		}
		params.Page = page
	}
	if value := strings.TrimSpace(q.Get("group_page")); value != "" {
		gPage, parseErr := strconv.Atoi(value)
		if parseErr != nil || gPage < 1 {
			common.WriteError(w, http.StatusBadRequest, common.CodeValidation, "group_page must be a positive integer", rid)
			return
		}
		params.GroupPage = gPage
	}
	if params.Cursor != "" {
		common.WriteError(w, http.StatusBadRequest, common.CodeValidation, "cursor is not supported for grouped anomalies; use page", rid)
		return
	}

	var err error
	params.From, params.To, err = common.ParseOptionalWindow(q)
	if err != nil {
		common.WriteError(w, http.StatusBadRequest, common.CodeValidation, err.Error(), rid)
		return
	}
	params.From, params.To, err = boundedWindow(params.From, params.To, h.now())
	if err != nil {
		common.WriteError(w, http.StatusBadRequest, common.CodeValidation, err.Error(), rid)
		return
	}
	if strings.TrimSpace(q.Get("limit")) != "" {
		params.Limit, err = common.ParseIdentityLimit(q, "limit")
		if err != nil {
			common.WriteError(w, http.StatusBadRequest, common.CodeValidation, err.Error(), rid)
			return
		}
	}
	if strings.TrimSpace(q.Get("group_limit")) != "" {
		params.GroupLimit, err = common.ParseLimit(q, "group_limit", maxAnomalyGroupLimit)
		if err != nil {
			common.WriteError(w, http.StatusBadRequest, common.CodeValidation, err.Error(), rid)
			return
		}
	}

	if h.ResolveKeys != nil && params.SourceType != "" && params.IdentityName != "" {
		keys, found, err := h.ResolveKeys(ctx, claims.UserID, claims.TenantID, claims.DBName, params.SourceType, params.IdentityName)
		if err != nil {
			common.WriteServiceError(w, r, "anomaly list", rid, err)
			return
		}
		if found {
			// The asked pair stays a match too: a caller may pass an alert's own key.
			params.IdentityKeys = append(keys, common.MonitoringKey{SourceType: params.SourceType, IdentityName: params.IdentityName})
			params.SourceType, params.IdentityName = "", ""
		}
	}

	data, next, err := h.service.List(ctx, claims.UserID, claims.TenantID, claims.DBName, params)
	if errors.Is(err, common.ErrInvalidCursor) {
		common.WriteError(w, http.StatusBadRequest, common.CodeValidation, "cursor is invalid", rid)
		return
	}
	if err != nil {
		common.WriteServiceError(w, r, "anomaly list", rid, err)
		return
	}

	common.WriteJSON(w, http.StatusOK, common.Envelope{
		Data: data,
		Meta: common.Meta{
			RequestID:   rid,
			GeneratedAt: h.now(),
			NextCursor:  next,
		},
	})
}
