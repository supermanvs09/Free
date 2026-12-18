package alerts

import (
	"context"
	"errors"
	"nhi-backend-api/internal/modules/genome/anomalylist"
	"sync"
	"sync/atomic"
	"testing"
	"time"
)

func TestInboxCacheSharesAndKeeps(t *testing.T) {
	var c inboxCache
	var calls atomic.Int32
	release := make(chan struct{})
	compute := func(context.Context) (*Inbox, error) {
		calls.Add(1)
		<-release
		return &Inbox{}, nil
	}
	var wg sync.WaitGroup
	for i := 0; i < 5; i++ { // the list and the badge asking at once
		wg.Add(1)
		go func() {
			defer wg.Done()
			if _, err := c.get(context.Background(), "k", compute); err != nil {
				t.Error(err)
			}
		}()
	}
	time.Sleep(50 * time.Millisecond)
	close(release)
	wg.Wait()
	if _, err := c.get(context.Background(), "k", compute); err != nil {
		t.Fatal(err)
	}
	if n := calls.Load(); n != 1 {
		t.Fatalf("computed %d times, want 1", n)
	}
	if _, _ = c.get(context.Background(), "other", compute); calls.Load() != 2 {
		t.Fatal("another key must compute on its own")
	}
}

func TestInboxCacheDropsFailures(t *testing.T) {
	var c inboxCache
	n := 0
	fail := func(context.Context) (*Inbox, error) { n++; return nil, errors.New("down") }
	_, _ = c.get(context.Background(), "k", fail)
	_, _ = c.get(context.Background(), "k", fail)
	if n != 2 {
		t.Fatalf("a failure was cached: %d computations", n)
	}
}

func TestInboxCacheServesStaleWhileRefreshing(t *testing.T) {
	var c inboxCache
	first := &Inbox{Summary: InboxSummary{Total: 1}}
	if got, _ := c.get(context.Background(), "k", func(context.Context) (*Inbox, error) { return first, nil }); got != first {
		t.Fatal("first compute")
	}
	c.mu.Lock()
	c.entries["k"].at = time.Now().Add(-inboxTTL) // expire it
	c.mu.Unlock()
	release := make(chan struct{})
	second := &Inbox{Summary: InboxSummary{Total: 2}}
	slow := func(context.Context) (*Inbox, error) { <-release; return second, nil }
	if got, err := c.get(context.Background(), "k", slow); err != nil || got != first {
		t.Fatalf("an expired inbox must answer at once while it refreshes: %v %v", got, err)
	}
	if got, _ := c.get(context.Background(), "k", slow); got != first { // refresh still running: no second compute waits
		t.Fatal("stale while in flight")
	}
	close(release)
	deadline := time.Now().Add(time.Second)
	for {
		got, _ := c.get(context.Background(), "k", slow)
		if got == second {
			break
		}
		if time.Now().After(deadline) {
			t.Fatal("the refresh never replaced the stale inbox")
		}
		time.Sleep(5 * time.Millisecond)
	}
}

type pagedGenome struct{ pages []int }

func (p *pagedGenome) List(_ context.Context, _, _, _ string, q anomalylist.Params) (*anomalylist.Response, *string, error) {
	p.pages = append(p.pages, q.Page)
	n := 100
	if q.Page == 3 {
		n = 7
	}
	return &anomalylist.Response{Items: make([]anomalylist.IdentityItem, n), PageCount: 3}, nil, nil
}

func TestGenomeOpenReadsEveryPage(t *testing.T) {
	g := &pagedGenome{}
	res, err := genomeOpen(context.Background(), g, "u", "t", "d")
	if err != nil || len(res.Items) != 207 || len(g.pages) != 3 {
		t.Fatalf("items=%d pages=%v err=%v", len(res.Items), g.pages, err)
	}
}
