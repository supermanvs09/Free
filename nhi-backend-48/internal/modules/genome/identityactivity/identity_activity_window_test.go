package identityactivity

import (
	"encoding/base64"
	"encoding/json"
	"testing"
	"time"

	"nhi-backend-api/internal/modules/genome/summarycommon"
)

func TestRecentActivityWindowIncludesLatestAndHas24Hours(t *testing.T) {
	anchor := time.Date(2026, 11, 20, 15, 0, 0, 123000000, time.UTC)
	from, to := recentActivityWindow(anchor)
	if to.Sub(from) != 24*time.Hour || anchor.Before(from) || !anchor.Before(to) {
		t.Fatalf("bad rolling window: %v %v anchor %v", from, to, anchor)
	}
	if !from.Equal(anchor.Add(-24*time.Hour+time.Millisecond)) || !to.Equal(anchor.Add(time.Millisecond)) {
		t.Fatalf("incorrect endpoints: %v %v", from, to)
	}
}

func TestCursorFreezesAnchorAndValidatesWindow(t *testing.T) {
	anchor := time.Date(2026, 11, 20, 15, 0, 0, 0, time.UTC)
	c := summarycommon.RecentCallsCursor{EventTime: anchor.Add(-2 * time.Hour), EventID: "event-123"}
	encoded := encodeRecentCursor(c, anchor)
	if encoded == nil {
		t.Fatal("missing cursor")
	}
	decoded, gotAnchor, err := decodeRecentCursor(*encoded)
	if err != nil || decoded.EventID != c.EventID || !decoded.EventTime.Equal(c.EventTime) || !gotAnchor.Equal(anchor) {
		t.Fatalf("bad roundtrip: %+v %v %v", decoded, gotAnchor, err)
	}
	broken, _ := json.Marshal(recentCursorPayload{Version: 1, AnchorMS: anchor.UnixMilli(), EventMS: anchor.Add(-25 * time.Hour).UnixMilli(), EventID: "x"})
	if _, _, err = decodeRecentCursor(base64.RawURLEncoding.EncodeToString(broken)); err == nil {
		t.Fatal("out-of-window cursor accepted")
	}
	if _, _, err = decodeRecentCursor(base64.RawURLEncoding.EncodeToString([]byte("123|event"))); err == nil {
		t.Fatal("old unanchored cursor accepted")
	}
}

func TestVolumeSelectionHourlyFor24hAndDailyUpTo30Days(t *testing.T) {
	end := time.Date(2026, 11, 26, 12, 0, 0, 0, time.UTC)

	win24h := summarycommon.TimeWindow{From: end.Add(-24 * time.Hour), To: end}
	if err := validateActivitySelection(win24h, ""); err != nil {
		t.Fatalf("24h default bucket rejected: %v", err)
	}
	if err := validateActivitySelection(win24h, "hour"); err != nil {
		t.Fatalf("24h hour bucket rejected: %v", err)
	}
	if got := effectiveVolumeBucket(win24h); got != ActivityBucketHour {
		t.Fatalf("24h effective bucket = %q, want %q", got, ActivityBucketHour)
	}

	win30d := summarycommon.TimeWindow{From: end.Add(-30 * 24 * time.Hour), To: end}
	if err := validateActivitySelection(win30d, "day"); err != nil {
		t.Fatal(err)
	}
	if err := validateActivitySelection(win30d, ""); err != nil {
		t.Fatal(err)
	}
	if err := validateActivitySelection(win30d, "hour"); err == nil {
		t.Fatal("hour bucket accepted on 30-day window")
	}
	if got := effectiveVolumeBucket(win30d); got != ActivityBucketDay {
		t.Fatalf("30d effective bucket = %q, want %q", got, ActivityBucketDay)
	}

	win30d.From = win30d.From.Add(-time.Millisecond)
	if err := validateActivitySelection(win30d, "day"); err == nil {
		t.Fatal("31+ days accepted")
	}
}
