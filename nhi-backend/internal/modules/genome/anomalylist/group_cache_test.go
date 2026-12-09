package anomalylist

import (
	"context"
	"errors"
	"sync/atomic"
	"testing"
	"time"
)

func TestGroupCacheSharesDetachesAndDropsFailures(t *testing.T) {
	var c groupCache
	var reads atomic.Int32
	release := make(chan struct{})
	read := func(ctx context.Context) (map[groupedKey]*aggregate, error) {
		reads.Add(1)
		select {
		case <-release:
			return map[groupedKey]*aggregate{{dimension: "d"}: {}}, nil
		case <-ctx.Done():
			return nil, ctx.Err()
		}
	}
	gone, cancel := context.WithCancel(context.Background())
	cancel() // the requester left: the read must go on for the next one
	if _, err := c.get(gone, "k", read); !errors.Is(err, context.Canceled) {
		t.Fatalf("cancelled caller: %v", err)
	}
	close(release)
	got, err := c.get(context.Background(), "k", read)
	if err != nil || len(got) != 1 || reads.Load() != 1 {
		t.Fatalf("shared detached read: %v %v reads=%d", got, err, reads.Load())
	}
	fail := func(context.Context) (map[groupedKey]*aggregate, error) { reads.Add(1); return nil, errors.New("down") }
	_, _ = c.get(context.Background(), "x", fail)
	_, _ = c.get(context.Background(), "x", fail)
	if reads.Load() != 3 {
		t.Fatalf("a failure was cached: reads=%d", reads.Load())
	}
	from := time.Unix(0, 0)
	a, b := groupCacheKey("u", "t", "d", Params{State: "open", From: &from, Page: 1, Severity: "High"}), groupCacheKey("u", "t", "d", Params{State: "open", From: &from, Page: 3})
	if a != b || a == groupCacheKey("u", "t", "d", Params{State: "", From: &from}) {
		t.Fatal("key must ignore page/severity and keep the filter")
	}
}
