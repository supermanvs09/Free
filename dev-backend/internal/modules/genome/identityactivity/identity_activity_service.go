package identityactivity

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"strings"
	"sync"
	"time"

	"nhi-backend-api/internal/modules/genome/summarycommon"
)

type IdentityActivityService struct {
	lookup *summarycommon.MonitoredIdentityLookup
	events *summarycommon.MonitoringEvents
}

func NewIdentityActivityService(lookup *summarycommon.MonitoredIdentityLookup, events *summarycommon.MonitoringEvents) *IdentityActivityService {
	return &IdentityActivityService{lookup: lookup, events: events}
}

const (
	ActivityBucketDay  = "day"
	ActivityBucketHour = "hour"
)

type IdentityActivityParams struct {
	Window       summarycommon.TimeWindow
	Bucket       string
	RecentLimit  int
	RecentCursor string
	Page         int
	Now          time.Time
}

// GetActivity builds the identity activity response:
//   - volume: hourly buckets (toStartOfHour) when window <= 24h, daily buckets
//     (toStartOfDay) when window > 24h.
//   - recent_calls: strictly the previous 24 hours ending at now (frozen across
//     cursor pages), without historical LatestActivityTime FINAL scans.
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
	key := res.Identity.Key
	eventName := res.EventName(ctx, s.events)
	accounts := res.Accounts()

	out := &IdentityActivityResponse{
		Volume:      []IdentityVolumePoint{},
		RecentCalls: []IdentityRecentCall{},
		Page:        p.Page,
		Limit:       p.RecentLimit,
	}

	if s.events == nil || !s.events.Enabled() {
		return out, nil, nil
	}

	// Select hourly volume when window <= 24h, daily volume otherwise.
	volBucket := summarycommon.VolumeBucketDay
	if p.Window.To.Sub(p.Window.From) <= 24*time.Hour || p.Bucket == ActivityBucketHour {
		volBucket = summarycommon.VolumeBucketHour
	}

	// recent_calls is strictly anchored to the previous 24 hours from now (or
	// the cursor's frozen anchor when paging).
	anchorTime := p.Now
	if anchorTime.IsZero() {
		anchorTime = time.Now().UTC()
	}
	if cursorAnchor != nil {
		anchorTime = *cursorAnchor
	}
	recentFrom, recentTo := recentActivityWindow(anchorTime)
	if before != nil && (before.EventTime.Before(recentFrom) || !before.EventTime.Before(recentTo)) {
		return nil, nil, summarycommon.ErrInvalidCursor
	}

	offset := uint64(p.Page-1) * uint64(p.RecentLimit)

	var (
		wg          sync.WaitGroup
		volPoints   []summarycommon.IdentityVolumePoint
		volOK       bool
		recentTotal uint64
		countOK     bool
		recentRows  []summarycommon.IdentityRecentCall
		rowsOK      bool
	)

	wg.Add(3)
	go func() {
		defer wg.Done()
		pts, vErr := s.events.Volume(ctx, accounts, key.SourceType, eventName, p.Window.From, p.Window.To, volBucket)
		if summarycommon.EventsReadOK(ctx, "identity activity volume", vErr) {
			volPoints = pts
			volOK = true
		}
	}()
	go func() {
		defer wg.Done()
		tot, cErr := s.events.RecentCallCount(ctx, accounts, key.SourceType, eventName, recentFrom, recentTo)
		if summarycommon.EventsReadOK(ctx, "identity recent calls count", cErr) {
			recentTotal = tot
			countOK = true
		}
	}()
	go func() {
		defer wg.Done()
		rws, rErr := s.events.RecentCallsPage(ctx, accounts, key.SourceType, eventName, recentFrom, recentTo, before, offset, p.RecentLimit+1)
		if summarycommon.EventsReadOK(ctx, "identity recent calls", rErr) {
			recentRows = rws
			rowsOK = true
		}
	}()
	wg.Wait()

	if volOK {
		for _, pt := range volPoints {
			out.Volume = append(out.Volume, IdentityVolumePoint{
				Bucket: formatVolumeBucket(pt.Bucket, volBucket),
				Calls:  pt.Calls,
			})
		}
	}

	if countOK {
		out.TotalCalls = &recentTotal
		out.TotalCount = &recentTotal
		pages := recentTotal / uint64(p.RecentLimit)
		if recentTotal%uint64(p.RecentLimit) != 0 {
			pages++
		}
		out.PageCount = &pages
	}

	var next *string
	if rowsOK {
		if len(recentRows) > p.RecentLimit {
			recentRows = recentRows[:p.RecentLimit]
			last := recentRows[len(recentRows)-1]
			next = encodeRecentCursor(summarycommon.RecentCallsCursor{EventTime: last.EventTime, EventID: last.EventID}, anchorTime)
		}
		for _, r := range recentRows {
			out.RecentCalls = append(out.RecentCalls, IdentityRecentCall{
				EventID:    r.EventID,
				EventTime:  r.EventTime,
				APICall:    summarycommon.ApiOperation(r.EventSource, r.EventName),
				Resource:   firstResourceARN(r.ResourceARNs),
				SourceIP:   r.SourceIP,
				Region:     r.Region,
				RiskStatus: r.RiskStatus,
				RiskScore:  r.EventRiskScore,
			})
		}
	}

	return out, next, nil
}

func recentActivityWindow(anchor time.Time) (time.Time, time.Time) {
	to := anchor.UTC().Truncate(time.Millisecond).Add(time.Millisecond)
	return to.Add(-24 * time.Hour), to
}

func formatVolumeBucket(t time.Time, bucket summarycommon.VolumeBucket) string {
	if bucket == summarycommon.VolumeBucketHour {
		return t.UTC().Format(time.RFC3339)
	}
	return t.UTC().Format("2006-01-02")
}

func splitResourceARNs(joined string) []string {
	var out []string
	for _, part := range strings.Split(joined, ",") {
		if p := strings.TrimSpace(part); p != "" {
			out = append(out, p)
		}
	}
	return out
}

func firstResourceARN(joined string) string {
	if arns := splitResourceARNs(joined); len(arns) > 0 {
		return arns[0]
	}
	return ""
}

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
