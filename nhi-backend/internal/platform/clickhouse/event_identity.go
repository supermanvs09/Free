package clickhouse

import (
	"context"
	"sort"
	"strings"
	"sync"
	"time"

	ch "github.com/ClickHouse/clickhouse-go/v2"
	"github.com/ClickHouse/clickhouse-go/v2/lib/driver"
)

// How log_events names the identity an event belongs to.
//
// For most workload families log_events.identity_name is the identity's own
// key. An ECS task's identity_name is the task label ("standalone:<family>_<role>_task"),
// while the identity this console tracks is the task role. For ECS the role ARN
// is therefore read from request_parameters.roleArn (the AssumeRole call), and
// from the role_arn column on events that carry no such parameter.
//
// toString() keeps the expression valid whether request_parameters is a String
// or a JSON column.

const ecsRoleArn = `if(JSONExtractString(toString(request_parameters), 'roleArn') != '',
	JSONExtractString(toString(request_parameters), 'roleArn'),
	if(role_arn != '', role_arn, identity_name))`

// EventIdentity returns the requested monitoring key under which one
// log_events row should be grouped.
//
// ECS supports role ARN matching.
// EC2 supports instance ARN matching.
// Other families use workload_key first and identity_name as fallback.
const EventIdentity = `
	if(
		source_type = 'ECS'
		AND ` + ecsRoleArn + ` IN {names:Array(String)},
		` + ecsRoleArn + `,

		if(
			source_type = 'EC2'
			AND instance_arn IN {names:Array(String)},
			instance_arn,

			if(
				workload_key IN {names:Array(String)},
				workload_key,
				identity_name
			)
		)
	)
`

// IdentityEquals is the predicate "this row belongs to the identity bound as
// {identity_name:String}" for one known source type (bound as
// {source_type:String}). namesFrom is the table again when it carries the
// read projections (ReadProjected), else "". Non-ECS keeps the plain
// column comparison; ECS matches the role ARN, or the row's own identity_name
// for a key that is not a role ARN.
//
// Every family also matches log_events.workload_key: the pipeline stores a
// baseline under the workload key of its events (baselines.identity_name =
// log_events.workload_key), so a baseline key selects all of the events that
// trained it. Workload keys never collide with event identity names or role
// ARNs ("ecs:<account>:...", "ec2:<account>:..."), so the OR does not widen a
// lookup by identity name or role ARN.
func IdentityEquals(sourceType, namesFrom string) string {
	match := identityMatch(sourceType)
	if namesFrom == "" {
		return match
	}
	// The key rewritten to the event identity names it covers, read from the
	// p_workload projection (a few thousand rows), so the p_identity
	// projection can seek to those names instead of scanning the history.
	// HAVING keeps an aggregate in the subquery: without one ClickHouse does
	// not match the ECS role expression to the projection. The full match
	// still applies to every row.
	return `(` + match + `
		AND identity_name IN (
			SELECT identity_name FROM ` + namesFrom + `
			WHERE source_type = {source_type:String} AND ` + match + `
			GROUP BY identity_name HAVING max(event_time) > 0))`
}

// ecsRoleKey is ecsRoleArn for ECS rows and empty for the others, the way
// the p_workload projection groups by it
// (migrations/clickhouse/001_read_projections.sql). The ECS match uses it, so
// that the projection can answer it: the same value wherever source_type is
// ECS, which every caller requires.
const ecsRoleKey = `if(source_type = 'ECS', ` + ecsRoleArn + `, '')`

func identityMatch(
	sourceType string,
) string {
	sourceType = strings.ToUpper(
		strings.TrimSpace(
			sourceType,
		),
	)

	switch sourceType {
	case "ECS":
		return `(
			` + ecsRoleKey + ` = {identity_name:String}
			OR identity_name = {identity_name:String}
			OR workload_key = {identity_name:String}
		)`

	case "EC2":
		return `(
			instance_arn = {identity_name:String}
			OR workload_key = {identity_name:String}
			OR identity_name = {identity_name:String}
		)`

	default:
		return `(
			workload_key = {identity_name:String}
			OR identity_name = {identity_name:String}
		)`
	}
}

// WorkloadFacts is what log_events knows about one baseline key
// (baselines.identity_name): the event identity names that were trained under
// it — the names alerts and identity_risk_scores are stored under — plus the
// last resolved event and the labels of its newest event.
type WorkloadFacts struct {
	SourceType string
	Key        string

	// Distinct ClickHouse identity_name values observed for this workload.
	IdentityNames []string

	// Latest ClickHouse identity_name. This matches alerts.identity_name.
	EventIdentityName string

	LastSeen *time.Time

	DisplayName string
	RoleARN     string
	RoleKind    string
	ServiceName string
	ClusterName string
}

// workloadFactsLimit caps IdentityNames per key; a workload with more event
// identities than this is reported with the first ones only.
const workloadFactsLimit = 256

// ReadWorkloadFacts reads WorkloadFacts for every key at once from table, in
// the given accounts. An event counts for a key when its workload_key is the
// key or, for baselines the pipeline split per identity, when its
// identity_name is (an EC2 event: when its instance_arn is). Keys without
// events are absent from the result.
//
// The pipeline's log_events is ORDER BY (account_id, event_id): nothing in it
// narrows a read by identity or time, so every read scans the accounts' whole
// history. The scan therefore does not depend on the keys: ClickHouse folds
// the events into one row per (source_type, instance_arn, workload_key,
// identity_name) — a few hundred rows — and the keys are matched here. Those
// rows serve every caller (genome summary, identity list, reloads) for
// workloadGroupsTTL: one scan per tenant instead of one per caller.
func ReadWorkloadFacts(
	ctx context.Context,
	conn driver.Conn,
	table string,
	accounts []string,
	keys []string,
) ([]WorkloadFacts, error) {
	if len(keys) == 0 || len(accounts) == 0 {
		return nil, nil
	}
	groups, err := cachedWorkloadGroups(ctx, conn, table, accounts)
	if err != nil {
		return nil, err
	}
	return factsForKeys(groups, keys), nil
}

// workloadGroup is the events of one (source_type, instance_arn,
// workload_key, identity_name), folded.
type workloadGroup struct {
	sourceType, instanceARN, workloadKey, identityName string
	newest                                             time.Time  // its newest event
	lastResolved                                       *time.Time // its newest resolved event
	displayName, roleARN, roleKind, serviceName        string     // of its newest event
	clusterName                                        string
}

// factsForKeys does what the old per-key query's GROUP BY source_type, k did,
// over the folded rows: k is the instance ARN (EC2) or workload key when that
// is a requested key, the identity name otherwise; labels come from the
// newest event, last_seen from the newest resolved one.
func factsForKeys(groups []workloadGroup, keys []string) []WorkloadFacts {
	want := make(map[string]struct{}, len(keys))
	for _, k := range keys {
		want[k] = struct{}{}
	}
	has := func(s string) bool { _, ok := want[s]; return ok }
	type acc struct {
		f          WorkloadFacts
		newest     time.Time
		nameNewest time.Time
		names      map[string]struct{}
	}
	byKey := map[[2]string]*acc{}
	var order [][2]string
	for i := range groups {
		g := &groups[i]
		ec2 := g.sourceType == "EC2"
		if !has(g.workloadKey) && !has(g.identityName) && !(ec2 && has(g.instanceARN)) {
			continue
		}
		k := g.identityName
		if ec2 && has(g.instanceARN) {
			k = g.instanceARN
		} else if has(g.workloadKey) {
			k = g.workloadKey
		}
		id := [2]string{g.sourceType, k}
		a := byKey[id]
		if a == nil {
			a = &acc{f: WorkloadFacts{SourceType: g.sourceType, Key: k}, names: map[string]struct{}{}}
			byKey[id] = a
			order = append(order, id)
		}
		if g.identityName != "" {
			if _, dup := a.names[g.identityName]; !dup && len(a.f.IdentityNames) < workloadFactsLimit {
				a.names[g.identityName] = struct{}{}
				a.f.IdentityNames = append(a.f.IdentityNames, g.identityName)
			}
			if a.f.EventIdentityName == "" || g.newest.After(a.nameNewest) {
				a.f.EventIdentityName, a.nameNewest = g.identityName, g.newest
			}
		}
		if g.lastResolved != nil && (a.f.LastSeen == nil || g.lastResolved.After(*a.f.LastSeen)) {
			t := *g.lastResolved
			a.f.LastSeen = &t
		}
		if a.newest.IsZero() || g.newest.After(a.newest) {
			a.newest = g.newest
			a.f.DisplayName, a.f.RoleARN, a.f.RoleKind = g.displayName, g.roleARN, g.roleKind
			a.f.ServiceName, a.f.ClusterName = g.serviceName, g.clusterName
		}
	}
	out := make([]WorkloadFacts, 0, len(order))
	for _, id := range order {
		f := byKey[id].f
		f.SourceType = strings.ToUpper(strings.TrimSpace(f.SourceType))
		f.Key = strings.TrimSpace(f.Key)
		f.EventIdentityName = strings.TrimSpace(f.EventIdentityName)
		f.DisplayName = strings.TrimSpace(f.DisplayName)
		f.RoleARN = strings.TrimSpace(f.RoleARN)
		f.RoleKind = strings.TrimSpace(f.RoleKind)
		f.ServiceName = strings.TrimSpace(f.ServiceName)
		f.ClusterName = strings.TrimSpace(f.ClusterName)
		out = append(out, f)
	}
	return out
}

// workloadGroupsTTL is how long one scan's folded rows serve a tenant;
// workloadGroupsStale how long they still answer while a newer scan runs;
// workloadGroupsRead bounds that scan, which runs detached from the request
// that started it so a closed tab does not cancel it for everyone waiting.
const (
	workloadGroupsTTL   = 2 * time.Minute
	workloadGroupsStale = 30 * time.Minute
	workloadGroupsRead  = 2 * time.Minute
)

type groupsEntry struct {
	done   chan struct{} // closed once groups/err/at are set
	at     time.Time
	groups []workloadGroup // read-only once done
	err    error
}

var groupsCache = struct {
	sync.Mutex
	m    map[string]*groupsEntry // the latest read per key, maybe in flight
	good map[string]*groupsEntry // the latest successful read per key
}{m: map[string]*groupsEntry{}, good: map[string]*groupsEntry{}}

// cachedWorkloadGroups returns the folded rows of (table, accounts): from a
// read made less than workloadGroupsTTL ago; else from an older successful
// read (up to workloadGroupsStale) while a new read refreshes it; else from
// the read in flight, which callers share. The table names the tenant's
// database, so tenants never share rows. Errors are not kept.
// ponytail: per-process cache, so each API replica scans once per TTL; the
// lasting fix is a pipeline-side table ordered or aggregated by identity.
func cachedWorkloadGroups(ctx context.Context, conn driver.Conn, table string, accounts []string) ([]workloadGroup, error) {
	sorted := append([]string(nil), accounts...)
	sort.Strings(sorted)
	id := table + "\x00" + strings.Join(sorted, ",")
	return sharedGroups(ctx, id, func(rctx context.Context) ([]workloadGroup, error) {
		return readWorkloadGroups(rctx, conn, table, sorted)
	})
}

func sharedGroups(ctx context.Context, id string, read func(context.Context) ([]workloadGroup, error)) ([]workloadGroup, error) {
	now := time.Now()
	groupsCache.Lock()
	good := groupsCache.good[id]
	if good != nil && now.Sub(good.at) < workloadGroupsTTL {
		groupsCache.Unlock()
		return good.groups, nil
	}
	e := groupsCache.m[id]
	inFlight := false
	if e != nil {
		select {
		case <-e.done:
		default:
			inFlight = true
		}
	}
	if !inFlight {
		for k, old := range groupsCache.good {
			if now.Sub(old.at) >= workloadGroupsStale {
				delete(groupsCache.good, k)
			}
		}
		for k, old := range groupsCache.m {
			select {
			case <-old.done:
				delete(groupsCache.m, k)
			default:
			}
		}
		e = &groupsEntry{done: make(chan struct{})}
		groupsCache.m[id] = e
		go func() {
			rctx, cancel := context.WithTimeout(context.WithoutCancel(ctx), workloadGroupsRead)
			defer cancel()
			groups, err := read(rctx)
			groupsCache.Lock()
			e.groups, e.err, e.at = groups, err, time.Now()
			if err == nil {
				groupsCache.good[id] = e
			}
			groupsCache.Unlock()
			close(e.done)
		}()
	}
	groupsCache.Unlock()
	if good != nil && now.Sub(good.at) < workloadGroupsStale {
		return good.groups, nil
	}
	select {
	case <-e.done:
		return e.groups, e.err
	case <-ctx.Done():
		return nil, ctx.Err()
	}
}

// readWorkloadGroups folds every event of the accounts into one row per
// (source_type, instance_arn, workload_key, identity_name).
func readWorkloadGroups(ctx context.Context, conn driver.Conn, table string, accounts []string) ([]workloadGroup, error) {
	q := `
		SELECT
			source_type, instance_arn, workload_key, identity_name,
			max(event_time),
			maxOrNullIf(event_time, is_resolved = 1),
			argMax(display_name, event_time),
			argMax(role_arn, event_time),
			toString(argMax(role_kind, event_time)),
			argMax(service_name, event_time),
			argMax(cluster_name, event_time)
		FROM ` + table + `
		WHERE account_id IN {accounts:Array(String)}
		GROUP BY source_type, instance_arn, workload_key, identity_name`
	rows, err := conn.Query(ctx, q, ch.Named("accounts", accounts))
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []workloadGroup
	for rows.Next() {
		var g workloadGroup
		if err := rows.Scan(&g.sourceType, &g.instanceARN, &g.workloadKey, &g.identityName,
			&g.newest, &g.lastResolved, &g.displayName, &g.roleARN, &g.roleKind, &g.serviceName, &g.clusterName); err != nil {
			return nil, err
		}
		g.newest = g.newest.UTC()
		if g.lastResolved != nil {
			t := g.lastResolved.UTC()
			g.lastResolved = &t
		}
		out = append(out, g)
	}
	return out, rows.Err()
}
