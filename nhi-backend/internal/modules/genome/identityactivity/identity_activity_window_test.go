package identityactivity

import (
	"encoding/base64"
	"encoding/json"
	"nhi-backend-api/internal/modules/genome/summarycommon"
	"testing"
	"time"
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

func TestVolumeSelectionDailyAndMaximum30Days(t *testing.T) {
	end := time.Date(2026, 11, 26, 12, 0, 0, 0, time.UTC)
	win := summarycommon.TimeWindow{From: end.Add(-30 * 24 * time.Hour), To: end}
	if err := validateActivitySelection(win, "day"); err != nil {
		t.Fatal(err)
	}
	if err := validateActivitySelection(win, ""); err != nil {
		t.Fatal(err)
	}
	if err := validateActivitySelection(win, "hour"); err == nil {
		t.Fatal("hour bucket accepted")
	}
	win.From = win.From.Add(-time.Millisecond)
	if err := validateActivitySelection(win, "day"); err == nil {
		t.Fatal("31+ days accepted")
	}
}
