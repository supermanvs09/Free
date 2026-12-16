package common

import (
	"context"
	"fmt"
	"sync"
	"time"
)

type swrEntry[V any] struct {
	val        V
	freshUntil time.Time
	staleUntil time.Time
	lastAccess time.Time
	refreshing bool
}

type swrCall[V any] struct {
	done chan struct{}
	val  V
	err  error
}

// SWRCache is a bounded, concurrency-safe stale-while-revalidate cache.
//
//   - Within freshTTL: returns cached value immediately.
//   - Between freshTTL and staleTTL: returns stale value immediately and
//     triggers one detached background refresh (context.WithoutCancel).
//   - Past staleTTL or cold miss: coalesces concurrent callers onto a single
//     load; errors are never cached.
type SWRCache[V any] struct {
	mu         sync.Mutex
	maxEntries int
	freshTTL   time.Duration
	staleTTL   time.Duration
	entries    map[string]*swrEntry[V]
	inflight   map[string]*swrCall[V]
}

// NewSWRCache constructs a bounded stale-while-revalidate cache.
func NewSWRCache[V any](maxEntries int, freshTTL, staleTTL time.Duration) *SWRCache[V] {
	if maxEntries < 16 {
		maxEntries = 16
	}
	if staleTTL < freshTTL {
		staleTTL = freshTTL
	}
	return &SWRCache[V]{
		maxEntries: maxEntries,
		freshTTL:   freshTTL,
		staleTTL:   staleTTL,
		entries:    make(map[string]*swrEntry[V], maxEntries),
		inflight:   make(map[string]*swrCall[V]),
	}
}

// GetOrLoad returns a fresh or stale-while-revalidating value, or runs loader
// once across concurrent callers on a cold miss.
func (c *SWRCache[V]) GetOrLoad(ctx context.Context, key string, loader func(context.Context) (V, error)) (V, error) {
	if err := ctx.Err(); err != nil {
		var zero V
		return zero, err
	}

	now := time.Now()
	c.mu.Lock()
	if ent, ok := c.entries[key]; ok {
		if now.Before(ent.freshUntil) {
			ent.lastAccess = now
			val := ent.val
			c.mu.Unlock()
			return val, nil
		}
		if now.Before(ent.staleUntil) {
			ent.lastAccess = now
			val := ent.val
			if !ent.refreshing && c.inflight[key] == nil {
				ent.refreshing = true
				bgBase := context.WithoutCancel(ctx)
				go c.refreshInBackground(bgBase, key, loader)
			}
			c.mu.Unlock()
			return val, nil
		}
		delete(c.entries, key)
	}

	if call, ok := c.inflight[key]; ok {
		c.mu.Unlock()
		select {
		case <-call.done:
			return call.val, call.err
		case <-ctx.Done():
			var zero V
			return zero, ctx.Err()
		}
	}

	call := &swrCall[V]{done: make(chan struct{})}
	c.inflight[key] = call
	c.mu.Unlock()

	bgCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 10*time.Minute)

	go func() {
		finished := false
		var val V
		var err error
		defer func() {
			cancel()
			if r := recover(); r != nil {
				err = fmt.Errorf("swr cache loader panic: %v", r)
			} else if !finished {
				err = context.Canceled
			}
			fin := time.Now()
			c.mu.Lock()
			if finished && err == nil {
				c.storeLocked(key, val, fin)
			}
			delete(c.inflight, key)
			call.val = val
			call.err = err
			close(call.done)
			c.mu.Unlock()
		}()
		val, err = loader(bgCtx)
		finished = true
	}()

	select {
	case <-call.done:
		return call.val, call.err
	case <-ctx.Done():
		var zero V
		return zero, ctx.Err()
	}
}

func (c *SWRCache[V]) refreshInBackground(baseCtx context.Context, key string, loader func(context.Context) (V, error)) {
	bgCtx, cancel := context.WithTimeout(baseCtx, 10*time.Minute)
	finished := false
	var val V
	var err error
	defer func() {
		cancel()
		_ = recover()
		fin := time.Now()
		c.mu.Lock()
		defer c.mu.Unlock()
		if finished && err == nil {
			c.storeLocked(key, val, fin)
			return
		}
		if ent, ok := c.entries[key]; ok {
			ent.refreshing = false
		}
	}()

	val, err = loader(bgCtx)
	finished = true
}

func (c *SWRCache[V]) storeLocked(key string, val V, now time.Time) {
	if _, exists := c.entries[key]; !exists && len(c.entries) >= c.maxEntries {
		var oldestKey string
		var oldestTime time.Time
		for k, ent := range c.entries {
			if now.After(ent.staleUntil) {
				oldestKey = k
				break
			}
			if oldestKey == "" || ent.lastAccess.Before(oldestTime) {
				oldestKey = k
				oldestTime = ent.lastAccess
			}
		}
		if oldestKey != "" {
			delete(c.entries, oldestKey)
		}
	}
	c.entries[key] = &swrEntry[V]{
		val:        val,
		freshUntil: now.Add(c.freshTTL),
		staleUntil: now.Add(c.staleTTL),
		lastAccess: now,
	}
}
