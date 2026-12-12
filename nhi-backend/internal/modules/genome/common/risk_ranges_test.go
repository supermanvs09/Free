package common

import (
	"testing"
	"time"
)

func TestMergeRanges(t *testing.T) {
	t0 := time.Date(2026, 12, 1, 0, 0, 0, 0, time.UTC)
	h := func(n int) time.Time { return t0.Add(time.Duration(n) * time.Hour) }
	refs := []AlertEventRef{
		{From: h(100), To: h(101)}, // far apart
		{From: h(0), To: h(1)},
		{From: h(2), To: h(3)}, // overlaps h(0..1) once padded by 1h
		{From: h(50), To: h(50)},
	}
	got := mergeRanges(refs, time.Hour, 10)
	want := []timeRange{{h(-1), h(4)}, {h(49), h(51)}, {h(99), h(102)}}
	if len(got) != len(want) {
		t.Fatalf("got %v", got)
	}
	for i := range want {
		if !got[i].from.Equal(want[i].from) || !got[i].to.Equal(want[i].to) {
			t.Fatalf("range %d: got %v want %v", i, got[i], want[i])
		}
	}
	// Capped at 2: the closest neighbours (gap 45h vs 48h) merge.
	got = mergeRanges(refs, time.Hour, 2)
	if len(got) != 2 || !got[0].to.Equal(h(51)) || !got[1].from.Equal(h(99)) {
		t.Fatalf("capped: got %v", got)
	}
	for _, r := range refs { // every ref stays covered
		ok := false
		for _, g := range got {
			ok = ok || (!r.From.Before(g.from) && !r.To.After(g.to))
		}
		if !ok {
			t.Fatalf("ref %v not covered by %v", r, got)
		}
	}
}
