package dashboard

import (
	"context"
	"database/sql"
	"fmt"
	"runtime/debug"
	"sync"
	"time"

	"nhi-backend-api/internal/identitygraph"
	"nhi-backend-api/internal/platform/logging"
	"nhi-backend-api/internal/platform/scope"
)

// DashboardOverviewRepository implements "ENDPOINT 3: Dashboard Overview"
// (GET /api/v1/dashboard/overview).
//
// The KPIs, the identity / credential type breakdowns, identities by account
// and region, stale vs active and the CloudTrail event volume come from
// nhi_dashboard_facts, which the collector computes after each scan (see
// dashboard_facts.go). The remaining charts are cheap scoped Postgres reads:
// identities by environment and status, top owners, credentials expiring
// soon, credential utilisation, growth and trust edges. Nothing here queries
// ClickHouse.
//
// identity_growth / credential_growth: cumulative count by month of
// first_seen_at, among rows that currently exist (a "when did today's
// inventory first appear" curve rather than an immutable event log).
type DashboardOverviewRepository struct{}

func NewDashboardOverviewRepository() *DashboardOverviewRepository {
	return &DashboardOverviewRepository{}
}

const expiringSoonDays = 30
const topOwnersLimit = 10
const expiringSoonLimit = 10

// eventVolumeDays is the window of charts.event_volume.
const eventVolumeDays = 30

func (r *DashboardOverviewRepository) GetOverview(ctx context.Context, resolved *scope.DataScope) (*DashboardOverviewResponse, error) {
	resp := &DashboardOverviewResponse{
		Charts: DashboardCharts{
			IdentitiesByType:            []identitygraph.TypeCountFilter{},
			IdentitiesByFunctionalClass: []identitygraph.ClassCountFilter{},
			IdentitiesByAccount:         []AccountCountItem{},
			IdentitiesByRegion:          []identitygraph.RegionFilter{},
			IdentitiesByEnvironment:     []identitygraph.EnvironmentCountFilter{},
			IdentitiesByStatus:          []identitygraph.StatusCountFilter{},
			IdentityGrowth:              []GrowthPoint{},
			CredentialGrowth:            []GrowthPoint{},
			CredentialTypes:             []identitygraph.TypeCountFilter{},
			TopOwners:                   []OwnerCountItem{},
			CredentialsExpiringSoon:     []ExpiringCredentialItem{},
			TrustEdgesByType:            []EdgeTypeCount{},
			EventVolume:                 []GrowthPoint{},
			CredentialUtilization:       []BucketCount{},
		},
	}
	if resolved == nil || resolved.DB == nil {
		return nil, identitygraph.ErrScopeRequired
	}
	// The loaders touch disjoint fields of resp and issue independent queries,
	// so they run concurrently. On the first error the shared context is
	// cancelled, which aborts the queries still in flight instead of leaving
	// them to run to completion on a request that has already failed. The
	// facts rows are applied after all loaders finish (applyFacts writes KPI
	// fields next to the trust-edge ones).
	var facts []factRow
	{
		runCtx, cancel := context.WithCancel(ctx)
		defer cancel()
		if err := runAll(runCtx, cancel,
			func() (err error) { facts, err = r.loadFacts(runCtx, resolved); return err },
			func() error { return r.loadIdentityCharts(runCtx, resolved, resp) },
			func() error { return r.loadCredentialCharts(runCtx, resolved, resp) },
			func() error { return r.loadCredentialUtilization(runCtx, resolved, resp) },
			func() error { return r.loadGrowthCharts(runCtx, resolved, resp) },
			func() error { return r.loadTrustEdges(runCtx, resolved, resp) },
		); err != nil {
			return nil, err
		}
	}
	applyFacts(resp, facts, time.Now())
	return resp, nil
}

// runAll runs independent loaders concurrently and returns the first error,
// cancelling the context so the remaining queries are abandoned rather than
// left to finish for a request that has already failed.
func runAll(ctx context.Context, cancel context.CancelFunc, fns ...func() error) error {
	var (
		wg       sync.WaitGroup
		once     sync.Once
		firstErr error
	)
	for _, fn := range fns {
		wg.Add(1)
		go func(fn func() error) {
			defer wg.Done()
			// A panic in a loader goroutine is not covered by net/http's
			// per-request recovery and would crash the whole process.
			defer func() {
				if rec := recover(); rec != nil {
					logging.FromContext(ctx).Error("dashboard loader panic", "panic", rec, "stack", string(debug.Stack()))
					once.Do(func() { firstErr = fmt.Errorf("dashboard loader panic: %v", rec); cancel() })
				}
			}()
			if err := fn(); err != nil {
				once.Do(func() { firstErr = err; cancel() })
			}
		}(fn)
	}
	wg.Wait()
	return firstErr
}

// utilizationBuckets is the fixed order of charts.credential_utilization.
var utilizationBuckets = []string{"used_7d", "used_30d", "used_90d", "idle_90d", "never_used"}

// loadCredentialUtilization fills charts.credential_utilization: credentials
// by AWS's own last-used date (credentials.last_used_at), in the fixed bucket
// order. nhi_dashboard_facts only holds the used / unused-in-90-days totals, so
// the five buckets are counted here in one scoped query. CloudTrail is not
// consulted, so used_7d + used_30d + used_90d can differ from
// kpis.active_credentials (which the collector computes with CloudTrail).
func (r *DashboardOverviewRepository) loadCredentialUtilization(ctx context.Context, resolved *scope.DataScope, resp *DashboardOverviewResponse) error {
	q := fmt.Sprintf(`
		SELECT
			COUNT(*) FILTER (WHERE c.last_used_at > NOW() - INTERVAL '7 days')::int,
			COUNT(*) FILTER (WHERE c.last_used_at <= NOW() - INTERVAL '7 days' AND c.last_used_at > NOW() - INTERVAL '30 days')::int,
			COUNT(*) FILTER (WHERE c.last_used_at <= NOW() - INTERVAL '30 days' AND c.last_used_at > NOW() - INTERVAL '90 days')::int,
			COUNT(*) FILTER (WHERE c.last_used_at <= NOW() - INTERVAL '90 days')::int,
			COUNT(*) FILTER (WHERE c.last_used_at IS NULL)::int
		FROM %s.credentials c
		WHERE c.account_id = ANY($1::text[]) AND c.region = ANY($2::text[])
		  AND c.deleted_at IS NULL`, resolved.QSchema())
	counts := make([]int, len(utilizationBuckets))
	if err := resolved.DB.QueryRowContext(ctx, q, resolved.QueryArgs()...).Scan(&counts[0], &counts[1], &counts[2], &counts[3], &counts[4]); err != nil {
		return fmt.Errorf("query credential_utilization: %w", err)
	}
	for i, b := range utilizationBuckets {
		resp.Charts.CredentialUtilization = append(resp.Charts.CredentialUtilization, BucketCount{Bucket: b, Count: counts[i]})
	}
	return nil
}

// loadTrustEdges counts the active trust edges in the selected accounts, in
// total and per edge type. A schema without trust_edges reports none.
func (r *DashboardOverviewRepository) loadTrustEdges(ctx context.Context, resolved *scope.DataScope, resp *DashboardOverviewResponse) error {
	q := fmt.Sprintf(`SELECT LOWER(COALESCE(NULLIF(edge_type, ''), 'unknown')), COUNT(*)::int
		FROM %s.trust_edges
		WHERE account_id = ANY($1::text[]) AND COALESCE(is_active, true)
		GROUP BY 1 ORDER BY 2 DESC, 1`, resolved.QSchema())
	rows, err := resolved.DB.QueryContext(ctx, q, resolved.QueryArgs()[0])
	if err != nil {
		if identitygraph.IsMissingRelation(err) {
			return nil
		}
		return fmt.Errorf("query trust edges: %w", err)
	}
	defer rows.Close()
	for rows.Next() {
		var item EdgeTypeCount
		if err := rows.Scan(&item.EdgeType, &item.Count); err != nil {
			return fmt.Errorf("scan trust edge count: %w", err)
		}
		resp.Charts.TrustEdgesByType = append(resp.Charts.TrustEdgesByType, item)
		resp.KPIs.TrustEdges += item.Count
		if item.EdgeType == "cross_account" {
			resp.KPIs.CrossAccountTrustEdges += item.Count
		}
	}
	return rows.Err()
}

// loadIdentityCharts fills the identity charts nhi_dashboard_facts does not
// carry: by environment, by status and the top owners.
func (r *DashboardOverviewRepository) loadIdentityCharts(ctx context.Context, resolved *scope.DataScope, resp *DashboardOverviewResponse) error {
	tenantDB := resolved.DB
	// The queries below are independent and each fills its own field of
	// resp.Charts, so they run at the same time. runAll waits for all of them.
	runCtx, cancel := context.WithCancel(ctx)
	defer cancel()
	return runAll(runCtx, cancel,
		// identities_by_environment
		func() error {
			return r.groupCount(runCtx, resolved, "identities", "environment", func(rows *sql.Rows) error {
				var item identitygraph.EnvironmentCountFilter
				if err := rows.Scan(&item.Environment, &item.Count); err != nil {
					return err
				}
				resp.Charts.IdentitiesByEnvironment = append(resp.Charts.IdentitiesByEnvironment, item)
				return nil
			})
		},
		// identities_by_status
		func() error {
			return r.groupCount(runCtx, resolved, "identities", "status", func(rows *sql.Rows) error {
				var item identitygraph.StatusCountFilter
				if err := rows.Scan(&item.Status, &item.Count); err != nil {
					return err
				}
				resp.Charts.IdentitiesByStatus = append(resp.Charts.IdentitiesByStatus, item)
				return nil
			})
		},
		// top_owners
		func() error {
			ownerQuery := fmt.Sprintf(`
			SELECT owner, COUNT(*)::int
			FROM %s.identities i
			WHERE i.account_id = ANY($1::text[]) AND i.region = ANY($2::text[])
			  AND i.deleted_at IS NULL AND i.owner IS NOT NULL AND BTRIM(i.owner) != ''
			GROUP BY i.owner
			ORDER BY COUNT(*) DESC
			LIMIT %d`, resolved.QSchema(), topOwnersLimit)
			rows, err := tenantDB.QueryContext(runCtx, ownerQuery, resolved.QueryArgs()...)
			if err != nil {
				return fmt.Errorf("query top_owners: %w", err)
			}
			defer rows.Close()
			for rows.Next() {
				var item OwnerCountItem
				if err := rows.Scan(&item.Owner, &item.Count); err != nil {
					return fmt.Errorf("scan top_owners row: %w", err)
				}
				resp.Charts.TopOwners = append(resp.Charts.TopOwners, item)
			}
			return rows.Err()
		},
	)
}

// groupCount returns an aggregate constrained to the current
// account and region scope and hands each row to scanFn.
func (r *DashboardOverviewRepository) groupCount(ctx context.Context, resolved *scope.DataScope, table, column string, scanFn func(rows *sql.Rows) error) error {
	query := fmt.Sprintf(`
		SELECT x.%[2]s, COUNT(*)::int
		FROM %[3]s.%[1]s x
		WHERE x.account_id = ANY($1::text[]) AND x.region = ANY($2::text[])
		  AND x.deleted_at IS NULL AND x.%[2]s IS NOT NULL AND x.%[2]s != ''
		GROUP BY x.%[2]s ORDER BY COUNT(*) DESC`, table, column, resolved.QSchema())
	rows, err := resolved.DB.QueryContext(ctx, query, resolved.QueryArgs()...)
	if err != nil {
		return fmt.Errorf("query %s grouped by %s: %w", table, column, err)
	}
	defer rows.Close()
	for rows.Next() {
		if err := scanFn(rows); err != nil {
			return fmt.Errorf("scan %s grouped by %s: %w", table, column, err)
		}
	}
	return rows.Err()
}

// loadCredentialCharts fills credentials_expiring_soon (credential_types comes
// from nhi_dashboard_facts).
func (r *DashboardOverviewRepository) loadCredentialCharts(ctx context.Context, resolved *scope.DataScope, resp *DashboardOverviewResponse) error {
	expQuery := fmt.Sprintf(`
		SELECT id::text, COALESCE(name, arn, id::text), expires_at,
		       GREATEST(CEIL(EXTRACT(EPOCH FROM (expires_at - NOW())) / 86400), 0)::int
		FROM %s.credentials c
		WHERE c.account_id = ANY($1::text[]) AND c.region = ANY($2::text[])
		  AND c.deleted_at IS NULL AND c.expires_at IS NOT NULL
		  AND c.expires_at BETWEEN NOW() AND NOW() + INTERVAL '%d days'
		ORDER BY c.expires_at ASC
		LIMIT %d`, resolved.QSchema(), expiringSoonDays, expiringSoonLimit)
	expRows, err := resolved.DB.QueryContext(ctx, expQuery, resolved.QueryArgs()...)
	if err != nil {
		return fmt.Errorf("query credentials_expiring_soon: %w", err)
	}
	defer expRows.Close()
	for expRows.Next() {
		var item ExpiringCredentialItem
		if err := expRows.Scan(&item.CredentialID, &item.CredentialName, &item.ExpiresAt, &item.DaysRemaining); err != nil {
			return fmt.Errorf("scan credentials_expiring_soon row: %w", err)
		}
		resp.Charts.CredentialsExpiringSoon = append(resp.Charts.CredentialsExpiringSoon, item)
	}
	return expRows.Err()
}

// loadGrowthCharts builds a cumulative "growth" curve bucketed by month,
// using first_seen_at among rows that currently exist. This reflects "when
// did today's inventory first appear" rather than a true historical event log.
func (r *DashboardOverviewRepository) loadGrowthCharts(ctx context.Context, resolved *scope.DataScope, resp *DashboardOverviewResponse) error {
	idGrowth, err := r.monthlyCumulativeGrowth(ctx, resolved, "identities")
	if err != nil {
		return err
	}
	resp.Charts.IdentityGrowth = idGrowth

	credGrowth, err := r.monthlyCumulativeGrowth(ctx, resolved, "credentials")
	if err != nil {
		return err
	}
	resp.Charts.CredentialGrowth = credGrowth

	return nil
}

func (r *DashboardOverviewRepository) monthlyCumulativeGrowth(ctx context.Context, resolved *scope.DataScope, table string) ([]GrowthPoint, error) {
	query := fmt.Sprintf(`
		SELECT DATE_TRUNC('month', first_seen_at) AS month, COUNT(*)::int
		FROM %s.%s x
		WHERE x.account_id = ANY($1::text[]) AND x.region = ANY($2::text[])
		  AND x.deleted_at IS NULL AND x.first_seen_at IS NOT NULL
		GROUP BY month ORDER BY month`, resolved.QSchema(), table)

	rows, err := resolved.DB.QueryContext(ctx, query, resolved.QueryArgs()...)
	if err != nil {
		return nil, fmt.Errorf("query %s growth: %w", table, err)
	}
	defer rows.Close()

	points := make([]GrowthPoint, 0)
	running := 0
	for rows.Next() {
		var month time.Time
		var cnt int
		if err := rows.Scan(&month, &cnt); err != nil {
			return nil, fmt.Errorf("scan %s growth row: %w", table, err)
		}
		running += cnt
		points = append(points, GrowthPoint{Date: month.Format("2006-01-02"), Count: running})
	}
	return points, rows.Err()
}
