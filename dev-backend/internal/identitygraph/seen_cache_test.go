package identitygraph

import (
	"testing"
	"time"
)

func TestFromSeenCacheAnswersAcrossWindows(t *testing.T) {
	now := time.Date(2026, 12, 9, 12, 0, 0, 0, time.UTC)
	cut := now.AddDate(0, 0, -90)
	cache := map[string]seenEntry{
		"recent":  {t: now.AddDate(0, 0, -3), found: true},   // newest event, any window
		"old":     {t: now.AddDate(0, 0, -120), found: true}, // found by a full read
		"quiet90": {from: cut},                               // nothing in the last 90 days
		"never":   {},                                        // nothing ever (full read)
	}
	get := func(k string) (seenEntry, bool) { e, ok := cache[k]; return e, ok }

	// The 90-day window: "old" is outside it, so absent but answered.
	out := map[string]time.Time{}
	miss, _ := fromSeenCache(get, []string{"recent", "old", "quiet90", "never"}, cut, out)
	if len(miss) != 0 || len(out) != 1 || !out["recent"].Equal(cache["recent"].t) {
		t.Fatalf("90d: miss %v out %v", miss, out)
	}

	// Full history after the windowed read: only "quiet90" is unknown, and
	// only before the window, so the read is bounded at the cutoff.
	out = map[string]time.Time{}
	miss, searched := fromSeenCache(get, []string{"recent", "old", "quiet90", "never"}, time.Time{}, out)
	if len(miss) != 1 || miss[0] != "quiet90" || !searched.Equal(cut) || len(out) != 2 {
		t.Fatalf("full: miss %v searched %v out %v", miss, searched, out)
	}

	// An uncached key means nothing was searched for it: no upper bound.
	if _, searched := fromSeenCache(get, []string{"quiet90", "new"}, time.Time{}, map[string]time.Time{}); !searched.IsZero() {
		t.Fatalf("searched %v, want zero", searched)
	}
}
