package clickhouse

import (
	"context"
	"testing"
	"time"
)

func TestSharedGroupsDetachedAndStale(t *testing.T) {
	id := t.Name()
	release := make(chan struct{})
	reads := 0
	read := func(ctx context.Context) ([]workloadGroup, error) {
		reads++
		select {
		case <-release:
		case <-ctx.Done():
			return nil, ctx.Err()
		}
		return []workloadGroup{{}}, nil
	}
	// The first caller gives up; the read it started must not be cancelled.
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	if _, err := sharedGroups(ctx, id, read); err == nil {
		t.Fatal("a cancelled caller gets its own error")
	}
	close(release)
	got, err := sharedGroups(context.Background(), id, read)
	if err != nil || len(got) != 1 || reads != 1 {
		t.Fatalf("shared read: %v %v reads=%d", got, err, reads)
	}
	// Expired but within stale: answered at once from the old read.
	groupsCache.Lock()
	groupsCache.good[id].at = time.Now().Add(-workloadGroupsTTL)
	groupsCache.Unlock()
	block := make(chan struct{})
	slow := func(context.Context) ([]workloadGroup, error) { <-block; return []workloadGroup{{}, {}}, nil }
	if got, err := sharedGroups(context.Background(), id, slow); err != nil || len(got) != 1 {
		t.Fatalf("stale answer: %v %v", got, err)
	}
	close(block)
}
