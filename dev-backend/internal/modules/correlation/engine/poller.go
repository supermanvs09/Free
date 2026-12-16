package engine

import (
	"context"
	"database/sql"
	"fmt"
	"log"
	"time"
)

// TenantLister returns the schema names of the tenants to serve. Every name it
// returns must already be validated as a safe SQL identifier.
type TenantLister func(ctx context.Context) ([]string, error)

// Poller drains the correlation_engine_runs queue of every tenant, computing one
// blast radius per run.
type Poller struct {
	db       *sql.DB
	store    *RunStore
	engine   *Engine
	tenants  TenantLister
	interval time.Duration
	timeout  time.Duration

	// withTenant puts the tenant on the context so a per-tenant ClickHouse
	// client reads that tenant's database. Optional.
	withTenant func(ctx context.Context, schema string) context.Context

	// purge removes expired cache rows of a tenant; it runs about once an hour.
	purge     func(ctx context.Context, schema string) (int64, error)
	lastPurge time.Time

	// builds is the queue of access-graph builds; a build is drained before the
	// single-identity runs of its tenant. Optional.
	builds *BuildStore
}

const (
	purgeEvery = time.Hour
	// maxRunsPerTick bounds how many single-identity runs one tenant gets in one
	// pass, so a large backlog in one tenant never starves the others.
	maxRunsPerTick = 10
	// buildTimeout bounds one access-graph build.
	buildTimeout = 20 * time.Minute
)

// WithBuilds enables the access-graph build queue.
func (p *Poller) WithBuilds(b *BuildStore) *Poller {
	p.builds = b
	return p
}

func NewPoller(db *sql.DB, store *RunStore, engine *Engine, tenants TenantLister, interval time.Duration) *Poller {
	if interval <= 0 {
		interval = 5 * time.Second
	}
	return &Poller{db: db, store: store, engine: engine, tenants: tenants, interval: interval, timeout: 2 * time.Minute}
}

// WithTenantContext sets how a tenant is attached to the context of its runs.
func (p *Poller) WithTenantContext(fn func(ctx context.Context, schema string) context.Context) *Poller {
	p.withTenant = fn
	return p
}

// WithCachePurge enables the hourly purge of expired cache rows.
func (p *Poller) WithCachePurge(fn func(ctx context.Context, schema string) (int64, error)) *Poller {
	p.purge = fn
	return p
}

// Run polls until ctx is cancelled. Safe to run in several instances.
func (p *Poller) Run(ctx context.Context) {
	p.failStaleRuns(ctx)
	ticker := time.NewTicker(p.interval)
	defer ticker.Stop()
	for {
		p.tick(ctx)
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
		}
	}
}

// tick drains every tenant's queue once, then purges the cache if it is due.
func (p *Poller) tick(ctx context.Context) {
	schemas, err := p.tenants(ctx)
	if err != nil {
		log.Printf("WARNING: correlation poller: list tenants: %v", err)
		return
	}
	for _, schema := range schemas {
		// A graph build first (it is what the UI waits for), then a bounded batch
		// of single-identity runs, so one busy tenant cannot hold up the others.
		for p.processBuild(ctx, schema) {
		}
		for i := 0; i < maxRunsPerTick && p.processOne(ctx, schema); i++ {
		}
	}
	if p.purge != nil && time.Since(p.lastPurge) >= purgeEvery {
		p.lastPurge = time.Now()
		for _, schema := range schemas {
			n, err := p.purge(ctx, schema)
			switch {
			case err != nil && !isMissingTable(err):
				log.Printf("WARNING: correlation: purge cache of %s: %v", schema, err)
			case err == nil && n > 0:
				log.Printf("correlation: purged %d expired blast radius entries of %s", n, schema)
			}
		}
	}
}

func (p *Poller) failStaleRuns(ctx context.Context) {
	schemas, err := p.tenants(ctx)
	if err != nil {
		log.Printf("WARNING: correlation poller: list tenants: %v", err)
		return
	}
	for _, schema := range schemas {
		p.store.failStale(ctx, schema, 2*p.timeout)
		if p.builds != nil {
			p.builds.failStale(ctx, schema, 2*buildTimeout)
		}
	}
}

// processBuild claims and runs one pending access-graph build of a tenant; it
// reports whether it ran one. A tenant without the table (not migrated yet) is skipped.
func (p *Poller) processBuild(ctx context.Context, schema string) bool {
	if p.builds == nil || ctx.Err() != nil || !p.engine.FactGraphEnabled() {
		return false
	}
	b, err := p.builds.claim(ctx, schema)
	if err != nil {
		if !isMissingTable(err) {
			log.Printf("WARNING: correlation poller: claim build in %s: %v", schema, err)
		}
		return false
	}
	if b == nil {
		return false
	}
	bctx, cancel := context.WithTimeout(ctx, buildTimeout)
	defer cancel()
	if p.withTenant != nil {
		bctx = p.withTenant(bctx, schema)
	}
	started := time.Now()
	nodes, edges, berr := p.engine.BuildFactGraph(bctx, BuildScope(p.db, schema, nil, nil), b.ID, b.ScanID)
	fctx, fcancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer fcancel()
	if err := p.builds.finish(fctx, schema, b.ID, nodes, edges, berr); err != nil {
		log.Printf("WARNING: correlation poller: finish build %s in %s: %v", b.ID, schema, err)
	}
	if berr != nil {
		log.Printf("correlation: access graph build %s (%s) failed after %s: %v", b.ID, schema, time.Since(started).Round(time.Second), berr)
	} else {
		log.Printf("correlation: access graph build %s (%s) completed in %s: %d nodes, %d edges",
			b.ID, schema, time.Since(started).Round(time.Second), nodes, edges)
	}
	return true
}

// processOne claims and runs one pending run of a tenant; it reports whether it
// ran one. A tenant without the correlation tables (not migrated yet) is skipped.
func (p *Poller) processOne(ctx context.Context, schema string) bool {
	if ctx.Err() != nil {
		return false
	}
	run, err := p.store.claim(ctx, schema)
	if err != nil {
		if !isMissingTable(err) {
			log.Printf("WARNING: correlation poller: claim in %s: %v", schema, err)
		}
		return false
	}
	if run == nil {
		return false
	}

	rctx, cancel := context.WithTimeout(ctx, p.timeout)
	defer cancel()
	if p.withTenant != nil {
		rctx = p.withTenant(rctx, schema)
	}

	var total int
	scope := BuildScope(p.db, schema, nil, nil)
	res, runErr := p.engine.ComputeBlastRadiusOpts(rctx, scope, run.SourceARN, run.Refresh)
	if runErr == nil && res != nil {
		total = res.TotalPaths
	} else if runErr == nil {
		runErr = fmt.Errorf("no result")
	}
	// Finish with a fresh context so a cancelled run is still recorded.
	fctx, fcancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer fcancel()
	if err := p.store.finish(fctx, schema, run.ID, total, runErr); err != nil {
		log.Printf("WARNING: correlation poller: finish %s in %s: %v", run.ID, schema, err)
	}
	if runErr != nil {
		log.Printf("correlation run %s (%s, %s) failed: %v", run.ID, schema, run.SourceARN, runErr)
	} else {
		log.Printf("correlation run %s (%s, %s) completed: %d paths", run.ID, schema, run.SourceARN, total)
	}
	return true
}
