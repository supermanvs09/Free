package identityactivity

import (
	"errors"
	"fmt"
	"net/http"
	"strconv"
	"strings"
	"time"

	"nhi-backend-api/internal/modules/genome/common"
	"nhi-backend-api/internal/modules/genome/summarycommon"
	"nhi-backend-api/internal/platform/middleware"
)

type IdentityActivityHandler struct {
	service *IdentityActivityService
	now     func() time.Time
}

func NewIdentityActivityHandler(service *IdentityActivityService) *IdentityActivityHandler {
	return &IdentityActivityHandler{
		service: service,
		now:     func() time.Time { return time.Now().UTC().Truncate(time.Second) },
	}
}

var identityActivityAllowed = map[string]struct{}{
	"from":          {},
	"to":            {},
	"bucket":        {},
	"page":          {},
	"limit":         {},
	"recent_limit":  {},
	"recent_cursor": {},
}

func (h *IdentityActivityHandler) Get(w http.ResponseWriter, r *http.Request) {
	rid := summarycommon.SummaryRequestID(r)
	w.Header().Set("X-Request-ID", rid)

	claims := middleware.GetClaims(r)
	if claims == nil {
		summarycommon.WriteSummaryError(w, http.StatusUnauthorized, summarycommon.MonitoringCodeUnauthorized, "authentication required", rid)
		return
	}
	sourceType, identityName, err := summarycommon.IdentityPath(r)
	if err != nil {
		summarycommon.WriteSummaryError(w, http.StatusBadRequest, summarycommon.MonitoringCodeValidation, err.Error(), rid)
		return
	}
	q := r.URL.Query()
	if unknown, bad := summarycommon.CheckUnknown(q, identityActivityAllowed); bad {
		summarycommon.WriteSummaryError(w, http.StatusBadRequest, summarycommon.MonitoringCodeValidation,
			fmt.Sprintf("unknown query parameter %q; allowed: %s", unknown, summarycommon.AllowedList(identityActivityAllowed)), rid)
		return
	}
	window, err := summarycommon.ParseIdentityWindow(q, h.now())
	if err != nil {
		summarycommon.WriteSummaryError(w, http.StatusBadRequest, summarycommon.MonitoringCodeValidation, err.Error(), rid)
		return
	}
	bucket := strings.ToLower(strings.TrimSpace(q.Get("bucket")))
	if err := validateActivitySelection(window, bucket); err != nil {
		summarycommon.WriteSummaryError(w, http.StatusBadRequest, summarycommon.MonitoringCodeValidation, err.Error(), rid)
		return
	}
	bucket = effectiveVolumeBucket(window)

	if q.Has("limit") && q.Has("recent_limit") {
		summarycommon.WriteSummaryError(w, http.StatusBadRequest, summarycommon.MonitoringCodeValidation, "use limit or recent_limit, not both", rid)
		return
	}
	limitParam := "recent_limit"
	if q.Has("limit") {
		limitParam = "limit"
	}
	limit, err := summarycommon.ParseIdentityLimit(q, limitParam)
	if err != nil {
		summarycommon.WriteSummaryError(w, http.StatusBadRequest, summarycommon.MonitoringCodeValidation, err.Error(), rid)
		return
	}

	page := 1
	if q.Has("page") {
		page, err = strconv.Atoi(strings.TrimSpace(q.Get("page")))
		if err != nil || page < 1 {
			summarycommon.WriteSummaryError(w, http.StatusBadRequest, summarycommon.MonitoringCodeValidation, "page must be a positive integer", rid)
			return
		}
	}

	cursor := strings.TrimSpace(q.Get("recent_cursor"))
	if cursor != "" && q.Has("page") {
		summarycommon.WriteSummaryError(w, http.StatusBadRequest, summarycommon.MonitoringCodeValidation, "page and recent_cursor cannot be used together", rid)
		return
	}

	ctx, cancel := common.RequestContext(r)
	defer cancel()
	data, next, err := h.service.GetActivity(
		ctx,
		claims.UserID,
		claims.TenantID,
		claims.DBName,
		sourceType,
		identityName,
		IdentityActivityParams{
			Window:       window,
			Bucket:       bucket,
			RecentLimit:  limit,
			RecentCursor: cursor,
			Page:         page,
			Now:          h.now(),
		},
	)
	if errors.Is(err, summarycommon.ErrInvalidCursor) {
		summarycommon.WriteSummaryError(w, http.StatusBadRequest, summarycommon.MonitoringCodeValidation, "recent_cursor is invalid", rid)
		return
	}
	if err != nil {
		summarycommon.WriteIdentityServiceError(r.Context(), w, "identity activity", rid, err)
		return
	}
	summarycommon.WriteSummaryJSON(w, http.StatusOK, summarycommon.MonitoringEnvelope{
		Data: data,
		Meta: summarycommon.MonitoringMeta{RequestID: rid, GeneratedAt: h.now(), NextCursor: next},
	})
}

func effectiveVolumeBucket(window summarycommon.TimeWindow) string {
	if window.To.Sub(window.From) <= 24*time.Hour {
		return ActivityBucketHour
	}
	return ActivityBucketDay
}

func validateActivitySelection(window summarycommon.TimeWindow, bucket string) error {
	if !window.From.Before(window.To) {
		return fmt.Errorf("from must be before to")
	}
	span := window.To.Sub(window.From)
	if span > 30*24*time.Hour {
		return fmt.Errorf("activity volume window must not exceed 30 days")
	}
	if bucket == "" || bucket == ActivityBucketDay {
		return nil
	}
	if bucket == ActivityBucketHour && span <= 24*time.Hour {
		return nil
	}
	return fmt.Errorf("bucket must be day (or hour for windows up to 24h)")
}
