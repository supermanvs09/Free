package identitytimeline

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"

	"nhi-backend-api/internal/modules/genome/summarycommon"
)

type IdentityTimelineService struct {
	lookup *summarycommon.MonitoredIdentityLookup
	repo   *IdentityTimelineRepository
	events *summarycommon.MonitoringEvents
}

func NewIdentityTimelineService(lookup *summarycommon.MonitoredIdentityLookup, repo *IdentityTimelineRepository, events *summarycommon.MonitoringEvents) *IdentityTimelineService {
	return &IdentityTimelineService{lookup: lookup, repo: repo, events: events}
}

type IdentityTimelineParams struct {
	Limit  int
	Cursor string
}

var timelineTitles = map[string]string{
	TimelineTypeAnomalyDimension:         "Anomalies by dimension",
	TimelineTypeBaselineVersionPublished: "Baseline version published",
	TimelineTypeLearningStarted:          "Learning started",
	TimelineTypeBaselineEstablished:      "Baseline established",
}

func (s *IdentityTimelineService) GetTimeline(ctx context.Context, userID, tenantID, dbName, sourceType, identityName string, p IdentityTimelineParams) (*IdentityTimelineResponse, *string, error) {
	after, err := decodeTimelineCursor(p.Cursor)
	if err != nil {
		return nil, nil, err
	}
	res, err := s.lookup.Resolve(ctx, userID, tenantID, dbName, sourceType, identityName)
	if err != nil {
		return nil, nil, err
	}
	sc, accounts := res.Scope, res.Accounts()
	keys := res.BaselineKeys()
	versionsKey := keys[0]
	alertKeys := res.AlertKeys(ctx, s.events)

	var (
		wg         sync.WaitGroup
		dimensions []TimelineDimensionRow
		dimsOK     bool
		versions   []PublishedVersionRow
		versOK     bool
		milestones *BaselineMilestoneRow
	)

	if res.Mapped != nil {
		var fs *time.Time
		if res.Mapped.Baseline.FirstSeenDate != nil {
			d := *res.Mapped.Baseline.FirstSeenDate
			t := time.Date(d.Year(), d.Month(), d.Day(), 0, 0, 0, 0, time.UTC)
			fs = &t
		}
		milestones = &BaselineMilestoneRow{
			Key:           versionsKey,
			FirstSeenDate: fs,
			ActiveSince:   res.Mapped.Baseline.ActiveSince,
		}
	} else {
		wg.Add(1)
		go func() {
			defer wg.Done()
			if row, mErr := s.repo.BaselineMilestones(ctx, sc, accounts, keys); summarycommon.ReadOK(ctx, "identity timeline baseline", mErr) && row != nil {
				milestones = row
			}
		}()
	}

	wg.Add(2)
	go func() {
		defer wg.Done()
		if d, dErr := s.repo.AlertDimensions(ctx, sc, accounts, alertKeys); summarycommon.ReadOK(ctx, "identity timeline alert dimensions", dErr) {
			dimensions = d
			dimsOK = true
		}
	}()
	go func() {
		defer wg.Done()
		if v, vErr := s.repo.PublishedVersions(ctx, sc, accounts, versionsKey, 250); summarycommon.ReadOK(ctx, "identity timeline versions", vErr) {
			versions = v
			versOK = true
		}
	}()
	wg.Wait()

	var entries []timelineEntry
	if dimsOK {
		entries = append(entries, anomalyDimensionEntries(dimensions)...)
	}
	if milestones != nil {
		if milestones.FirstSeenDate != nil {
			entries = append(entries, milestone(TimelineTypeLearningStarted, *milestones.FirstSeenDate))
		}
		if milestones.ActiveSince != nil {
			entries = append(entries, milestone(TimelineTypeBaselineEstablished, *milestones.ActiveSince))
		}
	}
	if versOK {
		for _, v := range versions {
			desc := "Version " + strconv.FormatInt(v.Version, 10)
			entries = append(entries, timelineEntry{
				key: timelineKey{
					At:   v.PublishedAt.UnixMilli(),
					Type: TimelineTypeBaselineVersionPublished,
					Ref:  strconv.FormatInt(v.Version, 10),
				},
				item: IdentityTimelineItem{
					Type:        TimelineTypeBaselineVersionPublished,
					Title:       timelineTitles[TimelineTypeBaselineVersionPublished],
					Description: &desc,
					OccurredAt:  v.PublishedAt,
				},
			})
		}
	}

	sort.SliceStable(entries, func(i, j int) bool { return compareTimelineKeys(entries[i].key, entries[j].key) < 0 })
	if after != nil {
		cut := sort.Search(len(entries), func(i int) bool { return compareTimelineKeys(entries[i].key, *after) > 0 })
		entries = entries[cut:]
	}
	var next *string
	if len(entries) > p.Limit {
		entries = entries[:p.Limit]
		next = encodeTimelineCursor(entries[len(entries)-1].key)
	}
	out := &IdentityTimelineResponse{Items: make([]IdentityTimelineItem, 0, len(entries))}
	for _, e := range entries {
		out.Items = append(out.Items, e.item)
	}
	return out, next, nil
}

func anomalyDimensionEntries(rows []TimelineDimensionRow) []timelineEntry {
	output := make([]timelineEntry, 0, len(rows))
	for _, row := range rows {
		dimension := strings.TrimSpace(row.Dimension)
		count := row.AlertCount
		openCount := row.OpenCount
		latestAlertID := row.LatestAlertID

		status := "closed"
		if openCount > 0 {
			status = "open"
		}
		countLabel := strconv.FormatInt(count, 10)
		if count >= 100 {
			countLabel = "99+"
		}
		title := fmt.Sprintf("%s %s %s", countLabel, dimension, plural(int(count), "anomaly", "anomalies"))
		var description *string
		if reason := strings.TrimSpace(row.LatestReason); reason != "" {
			value := "Latest reason: " + reason
			description = &value
		}
		output = append(output, timelineEntry{
			key: timelineKey{
				At:   row.LatestOccurredAt.UnixMilli(),
				Type: TimelineTypeAnomalyDimension,
				Ref:  strconv.FormatInt(latestAlertID, 10),
			},
			item: IdentityTimelineItem{
				Type:          TimelineTypeAnomalyDimension,
				Title:         title,
				Description:   description,
				OccurredAt:    row.LatestOccurredAt,
				Status:        &status,
				Dimension:     &dimension,
				Count:         &count,
				OpenCount:     &openCount,
				LatestAlertID: &latestAlertID,
			},
		})
	}
	return output
}

func anomalyTitle(n int, status string) string {
	state := "active"
	if status != "" && status != "open" {
		state = strings.ReplaceAll(status, "_", " ")
	}
	return fmt.Sprintf("%d %s %s", n, state, plural(n, "anomaly", "anomalies"))
}

func plural(n int, one, many string) string {
	if n == 1 {
		return one
	}
	return many
}

func milestone(typ string, at time.Time) timelineEntry {
	return timelineEntry{
		key:  timelineKey{At: at.UnixMilli(), Type: typ},
		item: IdentityTimelineItem{Type: typ, Title: timelineTitles[typ], OccurredAt: at},
	}
}

type timelineEntry struct {
	key  timelineKey
	item IdentityTimelineItem
}

type timelineKey struct {
	At   int64  `json:"t"`
	Type string `json:"k"`
	Ref  string `json:"r,omitempty"`
}

func compareTimelineKeys(a, b timelineKey) int {
	switch {
	case a.At != b.At:
		if a.At > b.At {
			return -1
		}
		return 1
	case a.Type != b.Type:
		return strings.Compare(a.Type, b.Type)
	}
	ra, ea := strconv.ParseInt(a.Ref, 10, 64)
	rb, eb := strconv.ParseInt(b.Ref, 10, 64)
	if ea == nil && eb == nil {
		switch {
		case ra > rb:
			return -1
		case ra < rb:
			return 1
		}
		return 0
	}
	return -strings.Compare(a.Ref, b.Ref)
}

func encodeTimelineCursor(k timelineKey) *string {
	raw, _ := json.Marshal(k)
	s := base64.RawURLEncoding.EncodeToString(raw)
	return &s
}

func decodeTimelineCursor(s string) (*timelineKey, error) {
	if s == "" {
		return nil, nil
	}
	raw, err := base64.RawURLEncoding.DecodeString(s)
	if err != nil {
		return nil, summarycommon.ErrInvalidCursor
	}
	var k timelineKey
	if err := json.Unmarshal(raw, &k); err != nil || timelineTitles[k.Type] == "" {
		return nil, summarycommon.ErrInvalidCursor
	}
	return &k, nil
}
