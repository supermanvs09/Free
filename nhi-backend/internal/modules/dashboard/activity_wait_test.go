package dashboard

import (
	"context"
	"testing"
	"time"

	"nhi-backend-api/internal/identitygraph"
)

// slowActivity is CloudTrail under load: every last-seen read blocks until
// released, honouring only its own context.
type slowActivity struct {
	identitygraph.FakeActivity
	release chan struct{}
	done    chan struct{}
}

func (s *slowActivity) LastSeenSince(ctx context.Context, keys []string, since time.Time) map[string]time.Time {
	select {
	case <-s.release:
	case <-ctx.Done():
		return nil
	}
	defer close(s.done)
	return map[string]time.Time{}
}

func TestActivityWithinAnswersWithoutCloudTrailAndFinishesDetached(t *testing.T) {
	src := &slowActivity{FakeActivity: identitygraph.FakeActivity{IsAvailable: true}, release: make(chan struct{}), done: make(chan struct{})}
	old := identitygraph.TestNow.Add(-200 * 24 * time.Hour)
	rows := []identityActivityRow{{arn: "a", baseline: tp(old), ownerBlank: true, keys: []string{"a"}}}
	ctx, cancel := context.WithCancel(context.Background())
	started := time.Now()
	got, pending := activityWithin(ctx, 50*time.Millisecond, src, func(c context.Context, s identitygraph.ActivitySource) activityKPIs {
		var a activityKPIs
		a.staleIDs, a.shadow = classifyIdentities(c, rows, s, identitygraph.TestNow)
		return a
	})
	if !pending || time.Since(started) > time.Second {
		t.Fatalf("must stop waiting after the budget: pending=%v after %v", pending, time.Since(started))
	}
	if got.staleIDs != 1 || got.shadow != 1 { // creation date and missing owner only
		t.Fatalf("Postgres-only fallback: %+v", got)
	}
	cancel() // the request is gone; the CloudTrail read must still finish to fill the cache
	close(src.release)
	select {
	case <-src.done:
	case <-time.After(2 * time.Second):
		t.Fatal("the detached read was cancelled with the request")
	}

	fast := &identitygraph.FakeActivity{IsAvailable: true}
	if _, pending := activityWithin(context.Background(), time.Second, fast, func(c context.Context, s identitygraph.ActivitySource) activityKPIs {
		classifyIdentities(c, rows, s, identitygraph.TestNow)
		return activityKPIs{}
	}); pending {
		t.Fatal("a read inside the budget is not pending")
	}
}
