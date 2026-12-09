package anomalylist

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"sync"
	"time"
)

// groupTTL is how long one grouped read answers the same question. The
// pipeline alone writes alerts (this API never changes their status), so a
// short cache hides nothing the user did.
// groupBudget bounds a shared read, which runs detached from the request that
// started it: a closed tab does not fail the others waiting, and a read that
// outlasts its requester still answers the retry.
// ponytail: per-process cache; each API replica reads once per TTL.
const (
	groupTTL    = 60 * time.Second
	groupBudget = 90 * time.Second
)

type groupEntry struct {
	done   chan struct{}
	groups map[groupedKey]*aggregate // read-only once done
	err    error
	at     time.Time
}

type groupCache struct {
	mu sync.Mutex
	m  map[string]*groupEntry
}

// groupCacheKey is everything readGroups depends on; page, limit and
// severity only shape the response.
func groupCacheKey(userID, tenantID, dbName string, p Params) string {
	h := sha256.New()
	fmt.Fprintf(h, "%q|%q|%q|%v|%v|%q|%q|%q|%q|%q|%q|%q|%q", userID, tenantID, dbName, p.ScopedKeys, p.IdentityKeys,
		p.Dimension, p.State, p.SourceType, p.IdentityName, p.EventID, p.Search, p.AccountID, p.Region)
	for _, t := range []*time.Time{p.From, p.To} {
		if t != nil {
			fmt.Fprintf(h, "|%d", t.UnixNano())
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
			if e.err != nil || now.Sub(e.at) >= groupTTL {
				e = nil
			}
		default: // in flight: share it
		}
	}
	if e == nil {
		for k, old := range c.m {
			select {
			case <-old.done:
				if now.Sub(old.at) >= groupTTL {
					delete(c.m, k)
				}
			default:
			}
		}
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
