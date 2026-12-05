package identityactivity

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"strings"
	"time"

	"nhi-backend-api/internal/modules/genome/summarycommon"
)

// IdentityActivityService reads daily call volume for the requested (at most
// 30 day) window and a separately anchored, rolling 24-hour recent-calls page.
// Both paths keep the existing pre-canonical identity lookup and ClickHouse keys.
type IdentityActivityService struct {
	lookup *summarycommon.MonitoredIdentityLookup
	events *summarycommon.MonitoringEvents // nil when no monitoring ClickHouse is configured
}

// NewIdentityActivityService retains production identity resolution unchanged.
func NewIdentityActivityService(lookup *summarycommon.MonitoredIdentityLookup, events *summarycommon.MonitoringEvents) *IdentityActivityService {
	return &IdentityActivityService{lookup: lookup, events: events}
}

// Volume bucket values of the §5.3 bucket parameter.
const (
	ActivityBucketDay  = "day"
	ActivityBucketHour = "hour"
)

// IdentityActivityParams are the parsed §5.3 query parameters.
type IdentityActivityParams struct {
	Window       summarycommon.TimeWindow // selected volume range [from,to)
	Bucket       string                   // daily volume only
	RecentLimit  int                      // recent_limit (page size of recent_calls, §2: default 25, max 100)
	RecentCursor string                   // recent_cursor (opaque, from a previous meta.next_cursor); "" for the first page
	Page         int
}

// GetActivity builds the §5.3 response and the meta.next_cursor of the
// recent-calls page (nil when the page is the last one).
func (s *IdentityActivityService) GetActivity(ctx context.Context, userID, tenantID, dbName, sourceType, identityName string, p IdentityActivityParams) (*IdentityActivityResponse, *string, error) {
	if p.Page < 1 {
		p.Page = 1
	}
	if p.RecentLimit < 1 {
		p.RecentLimit = 25
	}
	if p.RecentLimit > 100 {
		p.RecentLimit = 100
	}
	before, cursorAnchor, err := decodeRecentCursor(p.RecentCursor)
	if err != nil {
		return nil, nil, err
	}
	if before != nil && p.Page != 1 {
		return nil, nil, summarycommon.ErrInvalidCursor
	}
	if uint64(p.Page-1) > ^uint64(0)/uint64(p.RecentLimit) {
		return nil, nil, summarycommon.ErrInvalidCursor
	}

	res, err := s.lookup.Resolve(ctx, userID, tenantID, dbName, sourceType, identityName)
	if err != nil {
		return nil, nil, err
	}
	key, eventName := res.Identity.Key, res.EventName(ctx, s.events)
	out := &IdentityActivityResponse{Volume: []IdentityVolumePoint{}, RecentCalls: []IdentityRecentCall{}, Page: p.Page, Limit: p.RecentLimit}

	// The volume range is separate from recent calls and always daily.
	if points, err := s.events.DailyActivityVolume(ctx, res.Accounts(), key.SourceType, eventName, p.Window.From, p.Window.To); summarycommon.EventsReadOK(ctx, "identity activity volume", err) {
		for _, pt := range points {
			out.Volume = append(out.Volume, IdentityVolumePoint{Bucket: formatVolumeBucket(pt.Bucket, summarycommon.VolumeBucketDay), Calls: pt.Calls})
		}
	}

	anchor := cursorAnchor
	if anchor == nil {
		last, err := s.events.LatestActivityTime(ctx, res.Accounts(), key.SourceType, eventName, time.Now().UTC())
		if !summarycommon.EventsReadOK(ctx, "identity latest activity", err) {
			return out, nil, nil
		}
		anchor = last
	}
	if anchor == nil {
		// Successful lookup with no matching event: the recent set is empty.
		zero := uint64(0)
		out.TotalCalls = &zero
		out.TotalCount = &zero
		out.PageCount = &zero
		return out, nil, nil
	}
	from, to := recentActivityWindow(*anchor)
	// Stable for cursor pages even if a newer call arrives in between requests.
	if before != nil && (before.EventTime.Before(from) || !before.EventTime.Before(to)) {
		return nil, nil, summarycommon.ErrInvalidCursor
	}
	if total, err := s.events.RecentCallCount(ctx, res.Accounts(), key.SourceType, eventName, from, to); summarycommon.EventsReadOK(ctx, "identity recent calls count", err) {
		out.TotalCalls = &total
		out.TotalCount = &total
		pages := total / uint64(p.RecentLimit)
		if total%uint64(p.RecentLimit) != 0 {
			pages++
		}
		out.PageCount = &pages
	}
	offset := uint64(p.Page-1) * uint64(p.RecentLimit)
	var next *string
	if rows, err := s.events.RecentCallsPage(ctx, res.Accounts(), key.SourceType, eventName, from, to, before, offset, p.RecentLimit+1); summarycommon.EventsReadOK(ctx, "identity recent calls", err) {
		if len(rows) > p.RecentLimit {
			rows = rows[:p.RecentLimit]
			last := rows[len(rows)-1]
			next = encodeRecentCursor(summarycommon.RecentCallsCursor{EventTime: last.EventTime, EventID: last.EventID}, *anchor)
		}
		for _, r := range rows {
			out.RecentCalls = append(out.RecentCalls, IdentityRecentCall{EventID: r.EventID, EventTime: r.EventTime, APICall: summarycommon.ApiOperation(r.EventSource, r.EventName), Resource: firstResourceARN(r.ResourceARNs), SourceIP: r.SourceIP, Region: r.Region, RiskStatus: r.RiskStatus, RiskScore: r.EventRiskScore})
		}
	}
	return out, next, nil
}

// log_events.event_time has millisecond precision. Translate the 24-hour
// rolling interval (latest-24h, latest] to a half-open SQL range so that the
// latest event is included and the interval is exactly 24 hours wide.
func recentActivityWindow(anchor time.Time) (time.Time, time.Time) {
	to := anchor.UTC().Truncate(time.Millisecond).Add(time.Millisecond)
	return to.Add(-24 * time.Hour), to
}

// formatVolumeBucket renders a bucket as the contract shows it: the date
// for day buckets ("2026-10-01"), the full UTC timestamp for hour buckets.
func formatVolumeBucket(t time.Time, bucket summarycommon.VolumeBucket) string {
	if bucket == summarycommon.VolumeBucketHour {
		return t.UTC().Format(time.RFC3339)
	}
	return t.UTC().Format("2006-01-02")
}

// splitResourceARNs splits the comma-joined log_events.resource_arns
// (§5.4 "split the comma-separated value"), dropping blanks.
func splitResourceARNs(joined string) []string {
	var out []string
	for _, part := range strings.Split(joined, ",") {
		if p := strings.TrimSpace(part); p != "" {
			out = append(out, p)
		}
	}
	return out
}

// firstResourceARN is the §5.3 recent_calls[].resource: the first ARN the
// event touched ("" when the event has none).
func firstResourceARN(joined string) string {
	if arns := splitResourceARNs(joined); len(arns) > 0 {
		return arns[0]
	}
	return ""
}

// A cursor carries both the last row and the window anchor so subsequent
// pages continue in the same 24-hour window. Old unanchored cursors are
// rejected; clients must restart at page 1 after upgrading.
type recentCursorPayload struct {
	Version  int    `json:"v"`
	AnchorMS int64  `json:"a"`
	EventMS  int64  `json:"t"`
	EventID  string `json:"i"`
}

func encodeRecentCursor(c summarycommon.RecentCallsCursor, anchor time.Time) *string {
	raw, err := json.Marshal(recentCursorPayload{Version: 1, AnchorMS: anchor.UTC().UnixMilli(), EventMS: c.EventTime.UTC().UnixMilli(), EventID: c.EventID})
	if err != nil {
		return nil
	}
	value := base64.RawURLEncoding.EncodeToString(raw)
	return &value
}
func decodeRecentCursor(s string) (*summarycommon.RecentCallsCursor, *time.Time, error) {
	if s == "" {
		return nil, nil, nil
	}
	if len(s) > 2048 {
		return nil, nil, summarycommon.ErrInvalidCursor
	}
	raw, err := base64.RawURLEncoding.DecodeString(s)
	if err != nil {
		return nil, nil, summarycommon.ErrInvalidCursor
	}
	var p recentCursorPayload
	if json.Unmarshal(raw, &p) != nil || p.Version != 1 || p.AnchorMS <= 0 || p.EventMS <= 0 || strings.TrimSpace(p.EventID) == "" || len(p.EventID) > 1024 {
		return nil, nil, summarycommon.ErrInvalidCursor
	}
	anchor := time.UnixMilli(p.AnchorMS).UTC()
	last := time.UnixMilli(p.EventMS).UTC()
	from, to := recentActivityWindow(anchor)
	if last.Before(from) || !last.Before(to) {
		return nil, nil, summarycommon.ErrInvalidCursor
	}
	return &summarycommon.RecentCallsCursor{EventTime: last, EventID: p.EventID}, &anchor, nil
}
