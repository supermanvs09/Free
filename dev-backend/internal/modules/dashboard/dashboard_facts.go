package dashboard

import (
	"context"
	"encoding/json"
	"fmt"
	"sort"
	"time"

	"nhi-backend-api/internal/identitygraph"
	"nhi-backend-api/internal/platform/logging"
	"nhi-backend-api/internal/platform/scope"
)

// The dashboard KPIs and most charts are read from <schema>.nhi_dashboard_facts,
// which the collector fills after each scan: one row per (account_id, region)
// with the figures already computed (stale / unused counts, permission usage,
// per-type breakdowns, CloudTrail event volume). Computing them here on every
// request meant reading every identity and credential, their permissions JSON
// and several CloudTrail scans in ClickHouse, which made the dashboard slow.
//
// Besides the real regions, the collector writes an account-wide rollup row
// with region "all". Summing it with the region rows would count everything
// twice, so the KPIs and charts use only the region rows (which also keeps the
// region filter working), and the "all" row supplies only the account-wide
// CloudTrail event volume, to which regions do not apply.
const factsAllRegion = "all"

// factRow is the latest nhi_dashboard_facts row of one (account_id, region).
type factRow struct {
	AccountID           string
	Region              string
	ComputedAt          time.Time
	CloudTrailAvailable bool

	TotalIdentities        int
	IdentitiesWithoutOwner int
	IdentitiesReachable    int
	IdentitiesUnused90d    int

	TotalCredentials             int
	CredentialsUsed90d           int
	CredentialsUnused90d         int
	CredentialsNotUsedByIdentity int

	PermissionsUsed    int64
	PermissionsGranted int64

	// Name -> count maps (jsonb objects such as {"iam_role": 42}).
	IdentitiesByPurpose map[string]int64
	IdentitiesByType    map[string]int64
	CredentialsByType   map[string]int64
	// Events30d is UTC day ("2006-01-02") -> CloudTrail events; nil when the
	// column is NULL (no CloudTrail data for the row).
	Events30d map[string]int64
}

// loadFacts reads the latest facts row of every selected (account, region),
// plus each selected account's "all" rollup row. A schema without the table
// (collector not upgraded yet) yields no rows: the dashboard then shows zeros
// rather than failing.
func (r *DashboardOverviewRepository) loadFacts(ctx context.Context, resolved *scope.DataScope) ([]factRow, error) {
	// DISTINCT ON keeps the newest row per (account, region), whether the
	// collector upserts one row or appends one per scan.
	q := fmt.Sprintf(`
		SELECT DISTINCT ON (f.account_id, f.region)
		       f.account_id, f.region, f.computed_at, f.cloudtrail_available,
		       f.total_identities, f.identities_without_owner, f.identities_reachable, f.identities_unused_90d,
		       f.total_credentials, f.credentials_used_90d, f.credentials_unused_90d, f.credentials_not_used_by_identity,
		       f.permissions_used, f.permissions_granted,
		       f.identities_by_purpose, f.identities_by_type, f.credentials_by_type, f.cloudtrail_events_30d
		FROM %s f
		WHERE f.account_id = ANY($1::text[])
		  AND (f.region = ANY($2::text[]) OR f.region = '%s')
		ORDER BY f.account_id, f.region, f.computed_at DESC, f.id DESC`, resolved.Table("nhi_dashboard_facts"), factsAllRegion)
	rows, err := resolved.DB.QueryContext(ctx, q, resolved.QueryArgs()...)
	if err != nil {
		if identitygraph.IsMissingRelation(err) {
			logging.FromContext(ctx).Warn("nhi_dashboard_facts is missing, serving the dashboard without facts", "schema", resolved.Schema)
			return nil, nil
		}
		return nil, fmt.Errorf("query dashboard facts: %w", err)
	}
	defer rows.Close()

	var out []factRow
	for rows.Next() {
		var f factRow
		var byPurpose, byType, credByType, events []byte
		if err := rows.Scan(&f.AccountID, &f.Region, &f.ComputedAt, &f.CloudTrailAvailable,
			&f.TotalIdentities, &f.IdentitiesWithoutOwner, &f.IdentitiesReachable, &f.IdentitiesUnused90d,
			&f.TotalCredentials, &f.CredentialsUsed90d, &f.CredentialsUnused90d, &f.CredentialsNotUsedByIdentity,
			&f.PermissionsUsed, &f.PermissionsGranted,
			&byPurpose, &byType, &credByType, &events); err != nil {
			return nil, fmt.Errorf("scan dashboard facts: %w", err)
		}
		// A malformed column loses only that column of that row; the rest of
		// the dashboard still loads.
		decode := func(column string, raw []byte) map[string]int64 {
			m, err := decodeCountMap(raw)
			if err != nil {
				logging.FromContext(ctx).Warn("dashboard facts: unreadable jsonb column, skipped",
					"column", column, "account_id", f.AccountID, "region", f.Region, "err", err)
			}
			return m
		}
		f.IdentitiesByPurpose = decode("identities_by_purpose", byPurpose)
		f.IdentitiesByType = decode("identities_by_type", byType)
		f.CredentialsByType = decode("credentials_by_type", credByType)
		f.Events30d = decode("cloudtrail_events_30d", events)
		out = append(out, f)
	}
	return out, rows.Err()
}

// decodeCountMap reads a jsonb object of name -> count. NULL gives nil.
func decodeCountMap(raw []byte) (map[string]int64, error) {
	if len(raw) == 0 {
		return nil, nil
	}
	var m map[string]int64
	if err := json.Unmarshal(raw, &m); err != nil {
		return nil, err
	}
	return m, nil
}

// applyFacts fills the KPIs and charts that come from nhi_dashboard_facts.
// It does no I/O and only writes the fields it owns, so it runs after the
// concurrent loaders have finished. now fixes the event-volume window.
func applyFacts(resp *DashboardOverviewResponse, rows []factRow, now time.Time) {
	var (
		k                            = &resp.KPIs
		permsUsed, permsGranted      int64
		byType, byPurpose, credTypes = map[string]int64{}, map[string]int64{}, map[string]int64{}
		byAccount, byRegion          = map[string]int64{}, map[string]int64{}
		accounts                     = map[string]struct{}{}
		regionRows                   int
		allCloudTrail                = true
		oldest                       *time.Time
		events                       []map[string]int64
	)
	for i := range rows {
		f := &rows[i]
		if oldest == nil || f.ComputedAt.Before(*oldest) {
			t := f.ComputedAt
			oldest = &t
		}
		if f.Region == factsAllRegion {
			// Account-wide rollup: only its CloudTrail event volume is used.
			if f.Events30d != nil {
				events = append(events, f.Events30d)
			}
			continue
		}
		regionRows++
		accounts[f.AccountID] = struct{}{}
		allCloudTrail = allCloudTrail && f.CloudTrailAvailable

		k.TotalIdentities += f.TotalIdentities
		k.ShadowIdentities += f.IdentitiesWithoutOwner
		k.PubliclyAccessible += f.IdentitiesReachable
		k.StaleIdentities += f.IdentitiesUnused90d
		k.TotalCredentials += f.TotalCredentials
		k.ActiveCredentials += f.CredentialsUsed90d
		k.StaleCredentials += f.CredentialsUnused90d
		k.OrphanedCredentials += f.CredentialsNotUsedByIdentity
		permsUsed += f.PermissionsUsed
		permsGranted += f.PermissionsGranted

		addCounts(byType, f.IdentitiesByType)
		addCounts(byPurpose, f.IdentitiesByPurpose)
		addCounts(credTypes, f.CredentialsByType)
		byAccount[f.AccountID] += int64(f.TotalIdentities)
		byRegion[f.Region] += int64(f.TotalIdentities)
	}

	k.AccountsScanned = len(accounts)
	if permsGranted > 0 {
		k.PermissionUtilizationPct = identitygraph.Round1(float64(permsUsed) / float64(permsGranted) * 100)
	}
	resp.Charts.StaleVsActive = StaleVsActive{Active: k.TotalIdentities - k.StaleIdentities, Stale: k.StaleIdentities}

	for _, c := range sortedCounts(byType) {
		resp.Charts.IdentitiesByType = append(resp.Charts.IdentitiesByType, identitygraph.TypeCountFilter{Type: c.key, Count: c.n})
	}
	for _, c := range sortedCounts(byPurpose) {
		resp.Charts.IdentitiesByFunctionalClass = append(resp.Charts.IdentitiesByFunctionalClass, identitygraph.ClassCountFilter{Class: c.key, Count: c.n})
	}
	for _, c := range sortedCounts(credTypes) {
		resp.Charts.CredentialTypes = append(resp.Charts.CredentialTypes, identitygraph.TypeCountFilter{Type: c.key, Count: c.n})
	}
	for _, c := range sortedCounts(byAccount) {
		resp.Charts.IdentitiesByAccount = append(resp.Charts.IdentitiesByAccount, AccountCountItem{AccountID: c.key, Count: c.n})
	}
	for _, c := range sortedCounts(byRegion) {
		resp.Charts.IdentitiesByRegion = append(resp.Charts.IdentitiesByRegion, identitygraph.RegionFilter{Region: c.key, Count: c.n})
	}

	// event_volume: one zero-filled point per UTC day of the window, summed
	// over the accounts' rollup rows; empty when no account has CloudTrail data.
	if len(events) > 0 {
		today := now.UTC().Truncate(24 * time.Hour)
		start := today.AddDate(0, 0, -(eventVolumeDays - 1))
		for d := start; !d.After(today); d = d.AddDate(0, 0, 1) {
			day := d.Format("2006-01-02")
			var n int64
			for _, m := range events {
				n += m[day]
			}
			resp.Charts.EventVolume = append(resp.Charts.EventVolume, GrowthPoint{Date: day, Count: int(n)})
		}
	}

	resp.ActivityDataAvailable = regionRows > 0 && allCloudTrail
	resp.FactsComputedAt = oldest
}

// addCounts adds src into dst, ignoring blank names (the live queries this
// replaces left out NULL and empty values too).
func addCounts(dst, src map[string]int64) {
	for key, n := range src {
		if key != "" {
			dst[key] += n
		}
	}
}

type keyCount struct {
	key string
	n   int
}

// sortedCounts lists the non-zero entries, largest first, then by name so the
// order is stable.
func sortedCounts(m map[string]int64) []keyCount {
	out := make([]keyCount, 0, len(m))
	for key, n := range m {
		if n != 0 {
			out = append(out, keyCount{key: key, n: int(n)})
		}
	}
	sort.Slice(out, func(i, j int) bool {
		if out[i].n != out[j].n {
			return out[i].n > out[j].n
		}
		return out[i].key < out[j].key
	})
	return out
}
