package anomalylist

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"sync"
	"time"
)

// groupTTL is how long one grouped read is served fresh; groupStaleTTL is how
// long a completed read can be served immediately while a background refresh
// updates the entry (Stale-While-Revalidate), eliminating 60s cliff stalls.
const (
	groupTTL        = 60 * time.Second
	groupStaleTTL   = 10 * time.Minute
	groupBudget     = 10 * time.Minute
	groupMaxEntries = 128
)

type groupEntry struct {
	done       chan struct{}
	groups     map[groupedKey]*aggregate // read-only once done
	err        error
	at         time.Time
	refreshing bool
}

type groupCache struct {
	mu sync.Mutex
	m  map[string]*groupEntry
}

var sharedGroupCache groupCache

// groupCacheKey is everything readGroups depends on; page, limit and
// severity only shape the response. Live rolling windows (where To is within
// 2 minutes of now) bucket From/To to 30 seconds so concurrent dashboard and
// tab-switch requests coalesce onto one shared read.
func groupCacheKey(userID, tenantID, dbName string, p Params) string {
	liveRolling := false
	if p.To != nil {
		diff := time.Since(p.To.UTC())
		if diff < 0 {
			diff = -diff
		}
		liveRolling = diff < 2*time.Minute
	}
	h := sha256.New()
	fmt.Fprintf(h, "%q|%q|%q|%v|%v|%q|%q|%q|%q|%q|%q|%q|%q", userID, tenantID, dbName, p.ScopedKeys, p.IdentityKeys,
		p.Dimension, p.State, p.SourceType, p.IdentityName, p.EventID, p.Search, p.AccountID, p.Region)
	for _, t := range []*time.Time{p.From, p.To} {
		if t != nil {
			stamp := t.UTC().UnixNano()
			if liveRolling {
				stamp = t.UTC().Truncate(30 * time.Second).UnixNano()
			}
			fmt.Fprintf(h, "|%d", stamp)
		} else {
			fmt.Fprint(h, "|-")
		}
	}
	return hex.EncodeToString(h.Sum(nil))
}

func (c *groupCache) get(ctx context.Context, key string, read func(context.Context) (map[groupedKey]*aggregate, error)) (map[groupedKey]*aggregate, error) {
	now := time.Now()
	c.mu.Lock()
	if c.m == nil {
		c.m = map[string]*groupEntry{}
	}
	e := c.m[key]
	if e != nil {
		select {
		case <-e.done:
			age := now.Sub(e.at)
			switch {
			case e.err != nil:
				e = nil
			case age < groupTTL:
				groups := e.groups
				c.mu.Unlock()
				return groups, nil
			case age < groupStaleTTL:
				groups := e.groups
				if !e.refreshing {
					e.refreshing = true
					go c.refreshInBackground(key, e, read)
				}
				c.mu.Unlock()
				return groups, nil
			default:
				e = nil
			}
		default: // in flight: share it
		}
	}
	if e == nil {
		c.pruneLocked(now)
		e = &groupEntry{done: make(chan struct{})}
		c.m[key] = e
		go func() {
			rctx, cancel := context.WithTimeout(context.WithoutCancel(ctx), groupBudget)
			defer cancel()
			groups, err := read(rctx)
			c.mu.Lock()
			e.groups, e.err, e.at = groups, err, time.Now()
			if err != nil && c.m[key] == e {
				delete(c.m, key) // never keep a failure
			}
			c.mu.Unlock()
			close(e.done)
		}()
	}
	c.mu.Unlock()
	select {
	case <-e.done:
		return e.groups, e.err
	case <-ctx.Done():
		return nil, ctx.Err()
	}
}

func (c *groupCache) refreshInBackground(
	key string,
	prev *groupEntry,
	read func(context.Context) (map[groupedKey]*aggregate, error),
) {
	rctx, cancel := context.WithTimeout(context.Background(), groupBudget)
	defer cancel()
	groups, err := read(rctx)

	c.mu.Lock()
	defer c.mu.Unlock()
	if err == nil {
		fresh := &groupEntry{
			done:   make(chan struct{}),
			groups: groups,
			at:     time.Now(),
		}
		close(fresh.done)
		c.m[key] = fresh
		return
	}
	prev.refreshing = false
}

func (c *groupCache) pruneLocked(now time.Time) {
	for k, old := range c.m {
		select {
		case <-old.done:
			if old.err != nil || now.Sub(old.at) >= groupStaleTTL {
				delete(c.m, k)
			}
		default:
		}
	}
	if len(c.m) >= groupMaxEntries {
		var oldestKey string
		var oldestAt time.Time
		for k, old := range c.m {
			select {
			case <-old.done:
				if oldestKey == "" || old.at.Before(oldestAt) {
					oldestKey = k
					oldestAt = old.at
				}
			default:
			}
		}
		if oldestKey != "" {
			delete(c.m, oldestKey)
		}
	}
}
