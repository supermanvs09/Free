package correlation

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"log"
	"time"

	"nhi-backend-api/internal/modules/correlation/engine"
	"nhi-backend-api/internal/platform/clickhouse"
	"nhi-backend-api/internal/platform/scope"
)

// computeBudget bounds one synchronous computation. The server's WriteTimeout
// is 30 s, so the answer (or the 202 that hands the work to the run queue) is
// still written in time. A variable only so a test can shorten it.
var computeBudget = 25 * time.Second

// caller is who is asking: the tenant comes from the JWT only.
type caller struct {
	TenantID string
	DBName   string // the tenant's schema
	UserID   string // who asks: their saved accounts and regions decide what they see
}

// ScopeResolver finds a user's saved account and region selection (Settings).
// *scope.Resolver is the production one; a test passes a stub.
type ScopeResolver interface {
	Resolve(ctx context.Context, userID, tenantID, dbName string) (*scope.DataScope, error)
}

// Service composes the engine's calls into the six endpoints. It holds no
// per-tenant state: every call names the tenant schema.
type Service struct {
	db       *sql.DB
	engine   *engine.Engine
	runs     *engine.RunStore
	builds   *engine.BuildStore
	resolver ScopeResolver
}

// NewService builds the service. resolver may be nil only in tests: every
// request then sees the whole tenant.
func NewService(db *sql.DB, eng *engine.Engine, runs *engine.RunStore, builds *engine.BuildStore, resolver ScopeResolver) *Service {
	return &Service{db: db, engine: eng, runs: runs, builds: builds, resolver: resolver}
}

// scope is what this caller may see. The graph, its caches and the stored blast
// radius cover the whole tenant (so cross-account paths are complete and the
// caches are right for any user); the caller's saved accounts and regions are
// carried as a View that trims each answer. An empty selection shows nothing,
// like the other pages.
func (s *Service) scope(ctx context.Context, c caller) (*engine.Scope, *engine.View, error) {
	whole := engine.BuildScope(s.db, c.DBName, nil, nil)
	if s.resolver == nil {
		return whole, nil, nil
	}
	ds, err := s.resolver.Resolve(ctx, c.UserID, c.TenantID, c.DBName)
	if err != nil {
		return nil, nil, fmt.Errorf("resolve the account and region selection: %w", err)
	}
	view := engine.NewView(ds.AccountIDs, ds.Regions)
	return whole.WithView(view), view, nil
}

// ctx attaches the tenant so a per-tenant ClickHouse client reads its database.
func (s *Service) ctx(ctx context.Context, c caller) context.Context {
	return clickhouse.WithTenant(ctx, c.DBName)
}

// ensureProvisioned reports engine.ErrTableMissing when the tenant has no
// correlation tables yet. The engine's loaders read a missing table as "no
// rows", which would answer an empty catalog (200) or an unknown identity (404)
// for a workspace that is simply not set up; this makes every read say 503.
func (s *Service) ensureProvisioned(ctx context.Context, c caller) error {
	var ok bool
	err := s.db.QueryRowContext(ctx, `SELECT to_regclass($1) IS NOT NULL`,
		engine.QualifiedTable(c.DBName, "correlation_definitions")).Scan(&ok)
	if err != nil {
		return fmt.Errorf("check the correlation tables: %w", err)
	}
	if !ok {
		return engine.ErrTableMissing
	}
	return nil
}

// withBudget runs fn under computeBudget. When the budget (not the client going
// away) ends the call, it reports errTimeout even if fn returned something: the
// engine treats a failed source as "no evidence" and carries on, so a result
// computed under an expired context may be incomplete.
func withBudget[T any](ctx context.Context, fn func(context.Context) (T, error)) (T, error) {
	bctx, cancel := context.WithTimeout(ctx, computeBudget)
	defer cancel()
	out, err := fn(bctx)
	if bctx.Err() != nil && ctx.Err() == nil {
		var zero T
		return zero, errTimeout
	}
	return out, err
}

// ── Catalog ───────────────────────────────────────────────────────────────────

// Catalog returns the requested sections of the rule catalogue. category
// narrows the rules section only.
func (s *Service) Catalog(ctx context.Context, c caller, sections map[string]bool, category string) (map[string]any, error) {
	ctx = s.ctx(ctx, c)
	if err := s.ensureProvisioned(ctx, c); err != nil {
		return nil, err
	}
	// The catalogue is the rulebook, the same for everyone: no account data to trim.
	ds := engine.BuildScope(s.db, c.DBName, nil, nil)
	out := map[string]any{}
	if sections[sectionRules] {
		rules, err := s.engine.LoadCorrelationDefinitions(ctx, ds, category)
		if err != nil {
			return nil, fmt.Errorf("load rules: %w", err)
		}
		out[sectionRules] = nonNil(rules)
	}
	if sections[sectionComposition] {
		rules, err := s.engine.LoadCompositionRules(ctx, ds)
		if err != nil {
			return nil, fmt.Errorf("load composition rules: %w", err)
		}
		out[sectionComposition] = nonNil(rules)
	}
	if sections[sectionPathTypes] {
		types, err := s.engine.LoadPathTypes(ctx, ds)
		if err != nil {
			return nil, fmt.Errorf("load path types: %w", err)
		}
		out[sectionPathTypes] = nonNil(types)
	}
	if sections[sectionFamilies] {
		fams := s.engine.Families(ctx, ds)
		counts := map[string]int{}
		for _, f := range fams {
			counts[f.Status]++
		}
		out[sectionFamilies] = FamiliesBlock{Total: len(fams), ByStatus: counts, Items: nonNil(fams)}
	}
	return out, nil
}

// ── Blast radius ──────────────────────────────────────────────────────────────

// BlastRadius returns the identity's blast radius, from the cache or computed
// now. When the computation does not fit its budget the work is queued instead
// and the queued run is returned (the result is nil): the caller answers 202.
func (s *Service) BlastRadius(ctx context.Context, c caller, arn string, refresh, summary bool) (*engine.BlastRadiusResult, *engine.Run, error) {
	cctx := s.ctx(ctx, c)
	if err := s.ensureProvisioned(cctx, c); err != nil {
		return nil, nil, err
	}
	ds, _, err := s.scope(cctx, c)
	if err != nil {
		return nil, nil, err
	}
	res, err := withBudget(cctx, func(bctx context.Context) (*engine.BlastRadiusResult, error) {
		return s.engine.ComputeBlastRadiusOpts(bctx, ds, arn, refresh)
	})
	if errors.Is(err, errTimeout) {
		run, qerr := s.runs.Enqueue(ctx, c.DBName, arn, true)
		if qerr != nil {
			return nil, nil, fmt.Errorf("queue run after timeout: %w", qerr)
		}
		return nil, run, nil
	}
	if err != nil {
		return nil, nil, err
	}
	if summary {
		res = engine.SummarizeResult(res)
	}
	return res, nil, nil
}

// ── Graph ─────────────────────────────────────────────────────────────────────

// Graph returns one step around the identity, computed live from PostgreSQL.
// depth > 0 also answers who can assume it, following chains up to depth hops;
// it is left out for an identity that is not a role with a trust policy.
func (s *Service) Graph(ctx context.Context, c caller, arn string, opts engine.NavOptions, depth int) (*GraphResponse, error) {
	cctx := s.ctx(ctx, c)
	if err := s.ensureProvisioned(cctx, c); err != nil {
		return nil, err
	}
	ds, _, err := s.scope(cctx, c)
	if err != nil {
		return nil, err
	}
	return withBudget(cctx, func(bctx context.Context) (*GraphResponse, error) {
		view, err := s.engine.Navigate(bctx, ds, arn, opts)
		if err != nil {
			return nil, err
		}
		resp := &GraphResponse{NavView: view}
		if depth > 0 {
			if inbound, ok := s.engine.WhoCanAssume(bctx, ds, arn, depth); ok {
				resp.Inbound = inbound
			}
		}
		return resp, nil
	})
}

// ── Access graph (Neo4j) ──────────────────────────────────────────────────────

// Expand returns one step around any node of the tenant's access graph (an
// identity, role, resource, secret, key, policy ...): the click-to-expand view.
// It is answered from Neo4j in one indexed query. When the graph is not built
// yet, Neo4j is down, or the node is newer than the graph, it is answered at
// once from PostgreSQL instead (source "live"), and a build is queued when the
// graph is missing. It never waits for a build.
func (s *Service) Expand(ctx context.Context, c caller, arn string, opts engine.ExpandOptions) (*engine.ExpandResult, error) {
	cctx := s.ctx(ctx, c)
	if err := s.ensureProvisioned(cctx, c); err != nil {
		return nil, err
	}
	ds, view, err := s.scope(cctx, c)
	if err != nil {
		return nil, err
	}
	if view != nil && !view.AllowsNode(arn) {
		return nil, engine.ErrCredentialNotFound // outside the user's accounts and regions: not found
	}
	fg := s.engine.FactGraph()
	graphMissing := false
	if fg.Enabled() {
		rctx, cancel := context.WithTimeout(ctx, 8*time.Second)
		res, err := fg.Expand(rctx, c.DBName, arn, opts, view)
		cancel()
		switch {
		case err == nil && res.Found:
			res.Building = s.buildActive(ctx, c.DBName)
			return res, nil
		case err == nil:
			// the graph exists but does not know this node yet (found after the last build)
		case errors.Is(err, engine.ErrNoGraph):
			graphMissing = true
		case errors.Is(err, engine.ErrGraphDown):
			// Neo4j is unreachable: answer from PostgreSQL, quietly (the engine logs the outage once).
		default:
			log.Printf("WARNING: correlation: access graph read for %s failed, serving the live view: %v", c.DBName, err)
		}
	}
	nav, err := withBudget(cctx, func(bctx context.Context) (*engine.NavView, error) {
		return s.engine.Navigate(bctx, ds, arn, engine.NavOptions{
			Direction: opts.Direction, Service: opts.Service, Limit: opts.Limit, Offset: opts.Offset})
	})
	if errors.Is(err, engine.ErrCredentialNotFound) && engine.IsPlainResource(arn) {
		// A bucket, key, policy or "all of S3" has no live neighbourhood: say so with an
		// empty answer (the graph store, when built, knows who can reach it).
		node := engine.NodeOf(arn)
		if graphMissing {
			s.queueBuild(c.DBName, "missing", c.TenantID)
		}
		return &engine.ExpandResult{Node: &node, Nodes: []engine.FGNode{}, Edges: []engine.FGEdge{}, Groups: []engine.AccessGroup{},
			Source: "live", Found: true, Building: fg.Enabled() && s.buildActive(ctx, c.DBName)}, nil
	}
	if err != nil {
		return nil, err // an unknown identity must not queue a build for a tenant that has nothing to draw
	}
	if graphMissing {
		s.queueBuild(c.DBName, "missing", c.TenantID)
	}
	out := engine.ExpandFromNav(nav, opts)
	out.Building = fg.Enabled() && s.buildActive(ctx, c.DBName)
	return out, nil
}

// Impact answers "if this node is compromised, what is affected" from the access
// graph. It needs the graph: with none built yet it queues a build and answers
// errGraphBuilding, so the client can show "building" and ask again.
func (s *Service) Impact(ctx context.Context, c caller, arn string, depth, maxNodes int) (*engine.ImpactResult, error) {
	fg := s.engine.FactGraph()
	if !fg.Enabled() {
		return nil, errGraphStoreOff
	}
	cctx := s.ctx(ctx, c)
	if err := s.ensureProvisioned(cctx, c); err != nil {
		return nil, err
	}
	_, view, err := s.scope(cctx, c)
	if err != nil {
		return nil, err
	}
	if view != nil && !view.AllowsNode(arn) {
		return nil, engine.ErrCredentialNotFound // outside the user's accounts and regions: not found
	}
	rctx, cancel := context.WithTimeout(ctx, 15*time.Second)
	defer cancel()
	res, err := fg.Impact(rctx, c.DBName, arn, depth, maxNodes, view)
	switch {
	case errors.Is(err, engine.ErrNoGraph):
		s.queueBuild(c.DBName, "missing", c.TenantID)
		return nil, errGraphBuilding
	case errors.Is(err, engine.ErrGraphDown):
		return nil, errGraphUnavailable
	case err != nil:
		return nil, fmt.Errorf("read impact: %w", err)
	case res == nil:
		return nil, engine.ErrCredentialNotFound
	}
	return res, nil
}

// Policy returns one identity policy for a policy node of the access graph: its
// statements and the document exactly as collected. It reads PostgreSQL, not Neo4j
// (the graph keeps only a summary of a policy), so it answers whether or not the
// graph store is configured or built.
func (s *Service) Policy(ctx context.Context, c caller, node string) (*engine.PolicyView, error) {
	if err := s.ensureProvisioned(s.ctx(ctx, c), c); err != nil {
		return nil, err
	}
	ds, _, err := s.scope(ctx, c)
	if err != nil {
		return nil, err
	}
	rctx, cancel := context.WithTimeout(ctx, 10*time.Second)
	defer cancel()
	return s.engine.PolicyView(rctx, ds, node)
}

// Refresh queues one build of the tenant's access graph. It is what a finished
// scan calls. A build that is already waiting is reused.
func (s *Service) Refresh(ctx context.Context, c caller, scanID string) (*engine.Build, error) {
	if !s.engine.FactGraphEnabled() {
		return nil, errGraphStoreOff
	}
	if err := s.ensureProvisioned(s.ctx(ctx, c), c); err != nil {
		return nil, err
	}
	return s.builds.Enqueue(ctx, c.DBName, "scan", scanID, c.TenantID)
}

// waitBudget is how long POST /refresh?wait=true holds the request for the build
// to end. The server's WriteTimeout is 30 s, so it stays under computeBudget. A
// variable only so a test can shorten it.
var (
	waitBudget = computeBudget
	waitTick   = 500 * time.Millisecond
)

// WaitForBuild watches a queued build until it ends or waitBudget runs out. It
// returns the finished build (completed or failed), or nil when the build is still
// pending or running, the caller went away, or the status could not be read; the
// build itself is not affected either way.
func (s *Service) WaitForBuild(ctx context.Context, c caller, b *engine.Build) *engine.Build {
	if b == nil {
		return nil
	}
	ctx, cancel := context.WithTimeout(ctx, waitBudget)
	defer cancel()
	ticker := time.NewTicker(waitTick)
	defer ticker.Stop()
	for {
		cur, err := s.builds.Get(ctx, c.DBName, b.ID)
		if err != nil {
			return nil
		}
		if cur.Status == "completed" || cur.Status == "failed" {
			return cur
		}
		select {
		case <-ctx.Done():
			return nil
		case <-ticker.C:
		}
	}
}

func (s *Service) Build(ctx context.Context, c caller, id string) (*engine.Build, error) {
	return s.builds.Get(ctx, c.DBName, id)
}

func (s *Service) Builds(ctx context.Context, c caller, status string, limit int, offsets ...int) (*BuildsList, error) {
	if limit <= 0 {
		limit = 20
	}
	offset := 0
	if len(offsets) > 0 {
		offset = offsets[0]
	}
	list, err := s.builds.List(ctx, c.DBName, status, limit+1, offset)
	if err != nil {
		return nil, err
	}
	total, err := s.builds.Count(ctx, c.DBName, status)
	if err != nil {
		return nil, err
	}
	hasMore := len(list) > limit
	if hasMore {
		list = list[:limit]
	}
	meta := CorrelationPagination{Limit: limit, Offset: offset, Total: total, HasMore: hasMore}
	if hasMore {
		n := offset + limit
		meta.NextOffset = &n
	}
	return &BuildsList{Total: total, Builds: list, Pagination: meta}, nil
}

// buildActive reports whether a build is queued or running (best-effort).
func (s *Service) buildActive(ctx context.Context, schema string) bool {
	rctx, cancel := context.WithTimeout(ctx, 2*time.Second)
	defer cancel()
	active, err := s.builds.Active(rctx, schema)
	return err == nil && active
}

// queueBuild queues a build in the background when none is queued or running and
// the last one did not fail a moment ago. It is best-effort and never blocks or
// fails the request that noticed the graph is missing.
func (s *Service) queueBuild(schema, reason, by string) {
	go func() {
		ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		if active, err := s.builds.Active(ctx, schema); err != nil || active {
			return
		}
		if last, err := s.builds.List(ctx, schema, "failed", 1); err == nil && len(last) == 1 &&
			last[0].FinishedAt != nil && time.Since(*last[0].FinishedAt) < 30*time.Minute {
			return
		}
		if _, err := s.builds.Enqueue(ctx, schema, reason, "", by); err != nil {
			log.Printf("WARNING: correlation: queue access graph build for %s: %v", schema, err)
			return
		}
		log.Printf("correlation: access graph build queued for %s (%s)", schema, reason)
	}()
}

// ── Paths ─────────────────────────────────────────────────────────────────────

// Paths lists explained paths from one identity to a target. Without from it
// answers the reverse question: which identities can reach the target.
func (s *Service) Paths(ctx context.Context, c caller, from, to string) (*PathsResponse, error) {
	cctx := s.ctx(ctx, c)
	if err := s.ensureProvisioned(cctx, c); err != nil {
		return nil, err
	}
	ds, _, err := s.scope(cctx, c)
	if err != nil {
		return nil, err
	}
	return withBudget(cctx, func(bctx context.Context) (*PathsResponse, error) {
		resp := &PathsResponse{To: to}
		var paths []engine.BlastRadiusPath
		var err error
		if from == "" {
			resp.Mode = "reverse"
			paths, err = s.engine.ReverseAccess(bctx, ds, to)
		} else {
			resp.Mode, resp.From = "forward", from
			paths, err = s.engine.PathsBetween(bctx, ds, from, to)
		}
		if err != nil {
			return nil, err
		}
		resp.Paths = nonNil(paths)
		resp.Total = len(resp.Paths)
		return resp, nil
	})
}

// ── Runs ──────────────────────────────────────────────────────────────────────

func (s *Service) CreateRun(ctx context.Context, c caller, arn string, refresh bool) (*engine.Run, error) {
	return s.runs.Enqueue(ctx, c.DBName, arn, refresh)
}

func (s *Service) Run(ctx context.Context, c caller, id string) (*engine.Run, error) {
	return s.runs.Get(ctx, c.DBName, id)
}

func (s *Service) Runs(ctx context.Context, c caller, status string, limit int, offsets ...int) (*RunsList, error) {
	if limit <= 0 {
		limit = 50
	}
	offset := 0
	if len(offsets) > 0 {
		offset = offsets[0]
	}
	runs, err := s.runs.List(ctx, c.DBName, status, limit+1, offset)
	if err != nil {
		return nil, err
	}
	total, err := s.runs.Count(ctx, c.DBName, status)
	if err != nil {
		return nil, err
	}
	hasMore := len(runs) > limit
	if hasMore {
		runs = runs[:limit]
	}
	meta := CorrelationPagination{Limit: limit, Offset: offset, Total: total, HasMore: hasMore}
	if hasMore {
		n := offset + limit
		meta.NextOffset = &n
	}
	return &RunsList{Total: total, Runs: runs, Pagination: meta}, nil
}

// nonNil makes a nil slice an empty one, so JSON carries [] and never null.
func nonNil[T any](s []T) []T {
	if s == nil {
		return []T{}
	}
	return s
}
