package identitygraph

import (
	"context"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"nhi-backend-api/internal/identitygraph/eventstore"
	"nhi-backend-api/internal/platform/logging"
	"nhi-backend-api/internal/platform/scope"
)

const (
	activityCacheTTL  = 5 * time.Minute
	activityCacheSize = 100000
)

// ttlCache is a small mutex-guarded cache. When it grows past max it is
// emptied rather than evicted entry by entry: the data is cheap to refetch.
type ttlCache[V any] struct {
	mu  sync.Mutex
	ttl time.Duration
	max int
	now func() time.Time
	m   map[string]ttlEntry[V]
}

type ttlEntry[V any] struct {
	v       V
	expires time.Time
}

func newTTLCache[V any](ttl time.Duration, max int, now func() time.Time) *ttlCache[V] {
	return &ttlCache[V]{ttl: ttl, max: max, now: now, m: map[string]ttlEntry[V]{}}
}

func (c *ttlCache[V]) get(k string) (V, bool) {
	c.mu.Lock()
	defer c.mu.Unlock()
	e, ok := c.m[k]
	if !ok || !c.now().Before(e.expires) {
		delete(c.m, k)
		var zero V
		return zero, false
	}
	return e.v, true
}

func (c *ttlCache[V]) set(k string, v V) {
	c.mu.Lock()
	defer c.mu.Unlock()
	if len(c.m) >= c.max {
		c.m = map[string]ttlEntry[V]{}
	}
	c.m[k] = ttlEntry[V]{v: v, expires: c.now().Add(c.ttl)}
}

// seenEntry caches "last event for this key", including the negative answer.
type seenEntry struct {
	t     time.Time
	found bool
	from  time.Time // when !found: no events from here on (zero: none ever)
}

// ActivityService hands out per-request ActivitySources backed by ClickHouse.
// Last-seen times, creators and tenant account lists are cached for a few
// minutes because they change slowly and are requested on every list page.
type ActivityService struct {
	Ch       *eventstore.Repository
	lookup   *IdentityLookupRepository
	seen     *ttlCache[seenEntry]
	creators *ttlCache[string]
	used     *ttlCache[[]eventstore.UsedAction] // per key and hour-truncated window start
	accounts *ttlCache[[]string]
	// scans holds one slot per tenant: one request at a time scans for
	// missing last-seen times, so a concurrent request with the same keys
	// (dashboard overview and identities list load together) reads them from
	// the cache instead of scanning the events table a second time.
	scans sync.Map // tenantID -> chan struct{}
	// monitored, when set, answers the Activity tabs of monitored workload
	// identities from the NHI Genome event store (see monitored_activity.go).
	monitored MonitoredActivity
}

// NewActivityService wraps the ClickHouse repository. ch may be nil (or a
// nil *Repository from chrepo.New), which yields sources that report
// "unavailable".
func NewActivityService(ch *eventstore.Repository, lookup *IdentityLookupRepository) *ActivityService {
	now := time.Now
	return &ActivityService{
		Ch:       ch,
		lookup:   lookup,
		seen:     newTTLCache[seenEntry](activityCacheTTL, activityCacheSize, now),
		creators: newTTLCache[string](activityCacheTTL, activityCacheSize, now),
		used:     newTTLCache[[]eventstore.UsedAction](activityCacheTTL, activityCacheSize, now),
		accounts: newTTLCache[[]string](activityCacheTTL, 1000, now),
	}
}

// ForRequest returns the ActivitySource for one request. It is never nil.
func (a *ActivityService) ForRequest(ctx context.Context, resolved *scope.DataScope) *RequestActivity {
	r := &RequestActivity{svc: a, resolved: resolved, ctx: ctx}
	if resolved != nil {
		r.tenantID = resolved.TenantID
	}
	return r
}

// RequestActivity implements repov1.ActivitySource for one request.
type RequestActivity struct {
	svc      *ActivityService
	resolved *scope.DataScope
	tenantID string
	degraded atomic.Bool
	ctx      context.Context // the request, so log lines carry its id
}

var _ ActivitySource = (*RequestActivity)(nil)

func (r *RequestActivity) Available() bool {
	return r != nil && r.svc != nil && r.svc.Ch.Enabled() && r.resolved != nil && r.resolved.DB != nil
}

func (r *RequestActivity) Degraded() bool { return r != nil && r.degraded.Load() }

func (r *RequestActivity) reqCtx() context.Context {
	if r.ctx == nil {
		return context.Background()
	}
	return r.ctx
}

func (r *RequestActivity) fail(what string, err error) {
	msg := err.Error()
	if len(msg) > 300 { // ClickHouse errors echo the whole query
		msg = msg[:300] + "..."
	}
	logging.FromContext(r.reqCtx()).Warn("clickhouse query failed, serving Postgres data only", "what", what, "err", msg, "degraded", true)
	r.degraded.Store(true)
}

// tenantAccounts returns every account of the tenant, the isolation boundary
// for ClickHouse queries.
func (r *RequestActivity) TenantAccounts(ctx context.Context) []string {
	if !r.Available() {
		return nil
	}
	if v, ok := r.svc.accounts.get(r.tenantID); ok {
		return v
	}
	accounts, err := r.svc.lookup.TenantAccountIDs(ctx, r.resolved.DB, r.resolved.QSchema(), r.tenantID)
	if err != nil {
		r.fail("tenant accounts", err)
		return nil
	}
	r.svc.accounts.set(r.tenantID, accounts)
	return accounts
}

func (r *RequestActivity) scopeFor(ctx context.Context) (eventstore.Scope, bool) {
	accounts := r.TenantAccounts(ctx)
	return eventstore.Scope{Accounts: accounts}, len(accounts) > 0
}

func (r *RequestActivity) LastSeen(ctx context.Context, keys []string) map[string]time.Time {
	return r.LastSeenSince(ctx, keys, time.Time{})
}

// LastSeenSince is LastSeen limited to events at or after since (zero: all
// history); a key absent from the result had no events in that window. The
// cache is shared across windows: a found time is the key's newest event, so
// it answers any window, and "nothing since X" answers any window starting at
// or after X. A full-history read after a windowed one (identities list after
// the dashboard) therefore only scans the part before the window.
func (r *RequestActivity) LastSeenSince(ctx context.Context, keys []string, since time.Time) map[string]time.Time {
	out := map[string]time.Time{}
	keys = dedupeKeys(keys)
	if len(keys) == 0 || !r.Available() {
		return out
	}
	since = since.Truncate(time.Hour) // a stable window, so the next request hits the cache
	cached := func() ([]string, time.Time) {
		return fromSeenCache(func(k string) (seenEntry, bool) { return r.svc.seen.get(r.tenantID + "|" + k) }, keys, since, out)
	}
	if miss, _ := cached(); len(miss) == 0 {
		return out
	}
	// ponytail: one scan per tenant at a time; scans are CPU-bound on the same
	// table, so running them side by side only splits the CPU between them.
	slot, _ := r.svc.scans.LoadOrStore(r.tenantID, make(chan struct{}, 1))
	select {
	case slot.(chan struct{}) <- struct{}{}:
		defer func() { <-slot.(chan struct{}) }()
	case <-ctx.Done():
		r.fail("last seen", ctx.Err())
		return out
	}
	miss, searched := cached() // the request we waited for may have filled them
	if len(miss) == 0 {
		return out
	}
	sc, ok := r.scopeFor(ctx)
	if !ok {
		return out
	}
	sc.Start, sc.End = since, searched
	found, err := r.svc.Ch.LastSeenByKeys(ctx, miss, sc)
	if err != nil {
		r.fail("last seen", err)
		return out
	}
	for _, k := range miss {
		t, ok := found[k]
		r.svc.seen.set(r.tenantID+"|"+k, seenEntry{t: t, found: ok, from: since})
		if ok {
			out[k] = t
		}
	}
	return out
}

// fromSeenCache fills out with the cached answers for the window starting at
// since and returns the keys it cannot answer, plus how far back all of those
// were already searched (zero: at least one never was).
func fromSeenCache(get func(string) (seenEntry, bool), keys []string, since time.Time, out map[string]time.Time) (miss []string, searched time.Time) {
	allSearched := true
	for _, k := range keys {
		e, ok := get(k)
		if ok && e.found {
			if !e.t.Before(since) {
				out[k] = e.t
			}
			continue
		}
		if ok && !e.from.After(since) {
			continue // already known: nothing since e.from
		}
		miss = append(miss, k)
		if !ok {
			allSearched = false
		} else if e.from.After(searched) {
			searched = e.from
		}
	}
	if !allSearched {
		searched = time.Time{}
	}
	return miss, searched
}

func (r *RequestActivity) Creators(ctx context.Context, arns []string) map[string]string {
	out := map[string]string{}
	arns = dedupeKeys(arns)
	if len(arns) == 0 || !r.Available() {
		return out
	}
	var miss []string
	for _, a := range arns {
		if v, ok := r.svc.creators.get(r.tenantID + "|" + a); ok {
			if v != "" {
				out[a] = v
			}
			continue
		}
		miss = append(miss, a)
	}
	if len(miss) == 0 {
		return out
	}
	accounts := r.TenantAccounts(ctx)
	if len(accounts) == 0 {
		return out
	}
	found, err := r.svc.Ch.CreatorsByARNs(ctx, miss, accounts)
	if err != nil {
		r.fail("creators", err)
		return out
	}
	for _, a := range miss {
		r.svc.creators.set(r.tenantID+"|"+a, found[a])
		if v := found[a]; v != "" {
			out[a] = v
		}
	}
	return out
}

// UsedActionSets is cached per key like last-seen, and scans in the tenant's
// scan slot: the dashboard, identities list and detail pages all ask for it,
// and each read is a scan of the usage window.
func (r *RequestActivity) UsedActionSets(ctx context.Context, keys []string, since time.Time) map[string][]eventstore.UsedAction {
	keys = dedupeKeys(keys)
	if len(keys) == 0 || !r.Available() {
		return nil
	}
	since = since.Truncate(time.Hour) // a stable window, so the next request hits the cache
	out := map[string][]eventstore.UsedAction{}
	cacheKey := func(k string) string { return r.tenantID + "|" + since.Format(time.RFC3339) + "|" + k }
	cached := func() (miss []string) {
		for _, k := range keys {
			if v, ok := r.svc.used.get(cacheKey(k)); ok {
				if len(v) > 0 {
					out[k] = v
				}
				continue
			}
			miss = append(miss, k)
		}
		return miss
	}
	if len(cached()) == 0 {
		return out
	}
	slot, _ := r.svc.scans.LoadOrStore(r.tenantID, make(chan struct{}, 1))
	select {
	case slot.(chan struct{}) <- struct{}{}:
		defer func() { <-slot.(chan struct{}) }()
	case <-ctx.Done():
		r.fail("used actions", ctx.Err())
		return nil
	}
	miss := cached() // the request we waited for may have filled them
	if len(miss) == 0 {
		return out
	}
	accounts := r.TenantAccounts(ctx)
	if len(accounts) == 0 {
		return nil
	}
	found, err := r.svc.Ch.UsedActionsByKeys(ctx, miss, accounts, since)
	if err != nil {
		r.fail("used actions", err)
		return nil
	}
	for _, k := range miss {
		r.svc.used.set(cacheKey(k), found[k])
		if len(found[k]) > 0 {
			out[k] = found[k]
		}
	}
	return out
}

func (r *RequestActivity) UsedPermissions(ctx context.Context, keys []string, since time.Time) []eventstore.UsedPermission {
	keys = dedupeKeys(keys)
	if len(keys) == 0 || !r.Available() {
		return nil
	}
	sc, ok := r.scopeFor(ctx)
	if !ok {
		return nil
	}
	sc.Start = since
	out, err := r.svc.Ch.UsedPermissions(ctx, eventstore.NewSubject(keys...), sc)
	if err != nil {
		r.fail("used permissions", err)
		return nil
	}
	return out
}

func (r *RequestActivity) AccessEdges(ctx context.Context, keys []string, since, until time.Time) []eventstore.AccessEdge {
	keys = dedupeKeys(keys)
	if len(keys) == 0 || !r.Available() {
		return nil
	}
	sc, ok := r.scopeFor(ctx)
	if !ok {
		return nil
	}
	sc.Start = since
	if !until.IsZero() {
		sc.End = until
	}
	out, err := r.svc.Ch.AccessEdges(ctx, eventstore.NewSubject(keys...), sc)
	if err != nil {
		r.fail("access edges", err)
		return nil
	}
	return out
}

func (r *RequestActivity) AccountVolume(ctx context.Context, accounts []string, since time.Time) ([]eventstore.VolumePoint, bool) {
	if !r.Available() {
		return nil, false
	}
	// Only the tenant's own accounts, whatever the caller passed.
	tenant := map[string]bool{}
	for _, a := range r.TenantAccounts(ctx) {
		tenant[a] = true
	}
	var mine []string
	for _, a := range accounts {
		if tenant[a] {
			mine = append(mine, a)
		}
	}
	if len(mine) == 0 {
		return nil, false
	}
	out, err := r.svc.Ch.AccountVolume(ctx, eventstore.Scope{Accounts: mine, Start: since})
	if err != nil {
		r.fail("account volume", err)
		return nil, false
	}
	return out, true
}

func dedupeKeys(keys []string) []string {
	seen := make(map[string]struct{}, len(keys))
	out := make([]string, 0, len(keys))
	for _, k := range keys {
		k = strings.TrimSpace(k)
		if k == "" {
			continue
		}
		if _, dup := seen[k]; dup {
			continue
		}
		seen[k] = struct{}{}
		out = append(out, k)
	}
	return out
}

// evidenceWindow is how far before a scan a creating or deleting call is
// looked for (scans normally run far more often than this).
const evidenceWindow = 30 * 24 * time.Hour

// changeEvidenceBudget is the most time evidence lookups may add to a request.
const changeEvidenceBudget = 3 * time.Second

// AttachChangeEvidence sets cloudtrail_evidence on CREATED and DELETED
// identity and credential changes whose call CloudTrail recorded in the 30
// days up to the scan. Best effort: without ClickHouse nothing is attached.
func (r *RequestActivity) AttachChangeEvidence(ctx context.Context, changes []ScanChange) {
	if len(changes) == 0 || !r.Available() {
		return
	}
	// Evidence is a nicety: a slow ClickHouse must not hold up the changes.
	ctx, cancel := context.WithTimeout(ctx, changeEvidenceBudget)
	defer cancel()
	sc, ok := r.scopeFor(ctx)
	if !ok {
		return
	}
	type want struct {
		arns     []string
		from, to time.Time
	}
	var created, deleted want
	add := func(w *want, ch ScanChange) {
		at := ch.DetectedAt
		if ch.ScanAt != nil {
			at = *ch.ScanAt
		}
		from, to := at.Add(-evidenceWindow), at.Add(5*time.Minute)
		if w.from.IsZero() || from.Before(w.from) {
			w.from = from
		}
		if to.After(w.to) {
			w.to = to
		}
		w.arns = append(w.arns, ch.EntityARN)
	}
	for _, ch := range changes {
		if ch.EntityType != EntityIdentity && ch.EntityType != EntityCredential {
			continue
		}
		switch ch.ChangeType {
		case ChangeCreated:
			add(&created, ch)
		case ChangeDeleted:
			add(&deleted, ch)
		}
	}
	lookup := func(w want, events []string) map[string]eventstore.ChangeEvidence {
		if len(w.arns) == 0 {
			return nil
		}
		found, err := r.svc.Ch.ChangeEvidenceByARNs(ctx, w.arns, events, sc.Accounts, w.from, w.to)
		if err != nil {
			r.fail("change evidence", err)
			return nil
		}
		return found
	}
	byCreated := lookup(created, eventstore.CredentialCreationEvents)
	byDeleted := lookup(deleted, eventstore.DeletionEvents)
	for i := range changes {
		ch := &changes[i]
		var found map[string]eventstore.ChangeEvidence
		switch {
		case ch.EntityType != EntityIdentity && ch.EntityType != EntityCredential:
			continue
		case ch.ChangeType == ChangeCreated:
			found = byCreated
		case ch.ChangeType == ChangeDeleted:
			found = byDeleted
		default:
			continue
		}
		ev, ok := found[ch.EntityARN]
		if !ok {
			continue
		}
		at := ch.DetectedAt
		if ch.ScanAt != nil {
			at = *ch.ScanAt
		}
		if ev.EventTime.Before(at.Add(-evidenceWindow)) || ev.EventTime.After(at.Add(5*time.Minute)) {
			continue
		}
		ch.CloudTrailEvidence = &CloudTrailEvidence{CallerARN: ev.CallerARN, EventName: ev.EventName, SourceIP: ev.SourceIP, EventTime: ev.EventTime}
	}
}
