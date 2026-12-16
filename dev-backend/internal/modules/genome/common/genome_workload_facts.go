package common

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"

	ch "github.com/ClickHouse/clickhouse-go/v2"
	"github.com/ClickHouse/clickhouse-go/v2/lib/driver"

	"nhi-backend-api/internal/modules/genome/workloadtypes"
)

// GenomeEventIdentityExpr is the ClickHouse identity expression for Genome
// fleet/window aggregations: ECS rows group under workload_key (never parsing
// request_parameters), and all other families group under identity_name.
const GenomeEventIdentityExpr = `if(source_type = 'ECS', workload_key, identity_name)`

// GenomeIdentityEquals returns the ClickHouse WHERE/PREWHERE predicate for one
// resolved identity bound as {identity_name:String}.
//
//   - Genome ECS workloads always start with "ecs:" and match workload_key
//     directly (activating idx_genome_workload_key without reading request_parameters).
//   - InventoryActivity passes ECS ARNs ("arn:aws:ecs:..."), which match
//     against scalar columns without touching request_parameters.
//   - Genome EC2 workloads match instance_arn (identities.arn), workload_key,
//     or identity_name so Activity/Genome/LastSeen always resolve EC2 events.
//   - Non-ECS ARNs match identity_name directly; non-ECS workload-form keys
//     ("lambda:...", etc.) match identity_name OR workload_key.
func GenomeIdentityEquals(sourceType, identityName string) string {
	st := strings.ToUpper(strings.TrimSpace(sourceType))
	name := strings.TrimSpace(identityName)
	if st == "ECS" {
		if strings.HasPrefix(name, "arn:") {
			return `(workload_key = {identity_name:String} OR role_arn = {identity_name:String} OR task_definition = {identity_name:String} OR identity_name = {identity_name:String})`
		}
		return `workload_key = {identity_name:String}`
	}
	if st == "EC2" {
		return `(instance_arn = {identity_name:String} OR workload_key = {identity_name:String} OR identity_name = {identity_name:String})`
	}
	if strings.HasPrefix(name, "arn:") || !strings.Contains(name, ":") {
		return `identity_name = {identity_name:String}`
	}
	return `(identity_name = {identity_name:String} OR workload_key = {identity_name:String})`
}

// GenomeWorkloadFact holds the latest ClickHouse log_events metadata and
// observed identity names for one baseline key.
type GenomeWorkloadFact struct {
	SourceType         string
	Key                string
	WorkloadKey        string
	EventIdentityName  string
	IdentityNames      []string
	LastSeen           *time.Time
	DisplayName        string
	ServiceName        string
	ClusterName        string
	TaskID             string
	TaskDefinition     string
	RoleARN            string
	RoleType           string
	RoleKind           string
	InstanceProfileARN string
	InstanceARN        string
	AccountID          string
	Region             string
}

const (
	genomeWorkloadFactsLimit       = 256
	genomeServerlessNamesLimit     = 64
	workloadFactsHotLookback       = 48 * time.Hour
	workloadFactsWarmLookback      = 35 * 24 * time.Hour
	workloadFactsFutureSkew        = 2 * time.Hour
	workloadFactsHotSubTimeout     = 4 * time.Second
	workloadFactsWarmSubTimeout    = 4 * time.Second
	workloadFactsArchiveSubTimeout = 2 * time.Second
)

var sharedWorkloadFactsCache = NewSWRCache[map[MonitoringKey]GenomeWorkloadFact](
	256,
	2*time.Minute,
	30*time.Minute,
)

// ReadGenomeWorkloadFactsCached reads ClickHouse workload facts for keys in
// accounts, backed by a 2m fresh / 30m stale-while-revalidate cache.
func ReadGenomeWorkloadFactsCached(
	ctx context.Context,
	conn driver.Conn,
	table string,
	timeout time.Duration,
	accounts []string,
	keys []MonitoringKey,
) (map[MonitoringKey]GenomeWorkloadFact, error) {
	if conn == nil || strings.TrimSpace(table) == "" {
		return nil, ErrMonitoringEventsNotConfigured
	}
	cleanAccounts := cleanSortedStrings(accounts)
	if len(cleanAccounts) == 0 || len(keys) == 0 {
		return map[MonitoringKey]GenomeWorkloadFact{}, nil
	}

	normKeys := normalizeMonitoringKeys(keys)
	if len(normKeys) == 0 {
		return map[MonitoringKey]GenomeWorkloadFact{}, nil
	}

	cacheKey := buildWorkloadFactsCacheKey(table, cleanAccounts, normKeys)
	res, err := sharedWorkloadFactsCache.GetOrLoad(ctx, cacheKey, func(loadCtx context.Context) (map[MonitoringKey]GenomeWorkloadFact, error) {
		return queryGenomeWorkloadFacts(loadCtx, conn, table, timeout, cleanAccounts, normKeys)
	})
	if err != nil {
		return nil, err
	}
	out := make(map[MonitoringKey]GenomeWorkloadFact, len(res))
	for k, v := range res {
		out[k] = v
	}
	return out, nil
}

// queryGenomeWorkloadFacts resolves baseline workload facts via progressive
// bounded time-window passes over log_events split between rich metadata
// workloads (ECS/EC2/IAM, ~4% of rows via idx_genome_source_type) and
// lightweight serverless workloads (5 columns, no wide tuple argMax).
func queryGenomeWorkloadFacts(
	ctx context.Context,
	conn driver.Conn,
	table string,
	timeout time.Duration,
	accounts []string,
	requested []MonitoringKey,
) (map[MonitoringKey]GenomeWorkloadFact, error) {
	if len(requested) == 0 || len(accounts) == 0 {
		return map[MonitoringKey]GenomeWorkloadFact{}, nil
	}

	totalCtx := ctx
	var cancelTotal context.CancelFunc
	if timeout > 0 {
		totalCtx, cancelTotal = context.WithTimeout(ctx, timeout)
		defer cancelTotal()
	}

	now := time.Now().UTC()
	hotFrom := now.Add(-workloadFactsHotLookback)
	hotTo := now.Add(workloadFactsFutureSkew)
	warmFrom := now.Add(-workloadFactsWarmLookback)

	collected := make(map[MonitoringKey]GenomeWorkloadFact, len(requested))

	// Pass 1: Hot 48h window under bounded sub-timeout.
	hotCtx, cancelHot := context.WithTimeout(totalCtx, workloadFactsHotSubTimeout)
	pass1, err := queryGenomeWorkloadFactsWindow(hotCtx, conn, table, accounts, requested, &hotFrom, &hotTo)
	cancelHot()
	if err != nil {
		if ctx.Err() != nil {
			return nil, wrapEventsErr(ctx, "Genome ClickHouse workload facts", ctx.Err())
		}
		return nil, err
	}
	for k, f := range pass1 {
		collected[k] = f
	}

	remaining := incompleteFactKeys(requested, collected)
	if len(remaining) == 0 {
		return collected, nil
	}

	// Pass 2: Warm 35d window for quiet baselines only under bounded sub-timeout.
	warmCtx, cancelWarm := context.WithTimeout(totalCtx, workloadFactsWarmSubTimeout)
	pass2, err2 := queryGenomeWorkloadFactsWindow(warmCtx, conn, table, accounts, remaining, &warmFrom, &hotFrom)
	cancelWarm()
	if err2 != nil {
		if len(collected) > 0 {
			return collected, nil
		}
		return nil, err2
	}
	for k, f := range pass2 {
		if newer, exists := collected[k]; exists {
			collected[k] = mergeGenomeWorkloadFact(newer, f)
		} else {
			collected[k] = f
		}
	}

	remaining = incompleteFactKeys(remaining, collected)
	if len(remaining) == 0 {
		return collected, nil
	}

	// Pass 3: Archive fallback (< now-35d) for ultra-idle baselines only.
	archCtx, cancelArch := context.WithTimeout(totalCtx, workloadFactsArchiveSubTimeout)
	pass3, err3 := queryGenomeWorkloadFactsWindow(archCtx, conn, table, accounts, remaining, nil, &warmFrom)
	cancelArch()
	if err3 != nil {
		if len(collected) > 0 {
			return collected, nil
		}
		return nil, err3
	}
	for k, f := range pass3 {
		if newer, exists := collected[k]; exists {
			collected[k] = mergeGenomeWorkloadFact(newer, f)
		} else {
			collected[k] = f
		}
	}
	return collected, nil
}

func incompleteFactKeys(candidates []MonitoringKey, have map[MonitoringKey]GenomeWorkloadFact) []MonitoringKey {
	out := make([]MonitoringKey, 0, len(candidates))
	for _, k := range candidates {
		f, ok := have[k]
		if !ok || !factIsComplete(k, f) {
			out = append(out, k)
		}
	}
	return out
}

func factIsComplete(orig MonitoringKey, f GenomeWorkloadFact) bool {
	if f.LastSeen == nil {
		return false
	}
	switch orig.SourceType {
	case "ECS":
		return f.TaskID != "" && f.EventIdentityName != ""
	case "IAM":
		return f.InstanceProfileARN != "" || f.InstanceARN != "" || f.EventIdentityName != ""
	case "EC2":
		// Strict EC2 contract: EC2 matches ClickHouse instance_arn -> identities.arn ONLY.
		return f.InstanceARN != ""
	default:
		// Strict Others contract: matches ClickHouse identity_name -> identities.arn ONLY.
		if strings.HasPrefix(strings.TrimSpace(f.EventIdentityName), "arn:") {
			return true
		}
		for _, n := range f.IdentityNames {
			if strings.HasPrefix(strings.TrimSpace(n), "arn:") {
				return true
			}
		}
		return false
	}
}

func preferARNIdentityName(newer, older string) string {
	n := strings.TrimSpace(newer)
	o := strings.TrimSpace(older)
	if strings.HasPrefix(n, "arn:") {
		return n
	}
	if strings.HasPrefix(o, "arn:") {
		return o
	}
	return FirstNonEmpty(n, o)
}

func isRichFactSourceType(st string) bool {
	switch st {
	case "ECS", "EC2", "IAM":
		return true
	default:
		return false
	}
}

// mergeGenomeWorkloadFact combines a newer-window fact with an older-window
// fact for the same MonitoringKey, keeping newer non-empty scalar metadata,
// filling missing scalars/LastSeen from older, and unioning IdentityNames.
func mergeGenomeWorkloadFact(newer, older GenomeWorkloadFact) GenomeWorkloadFact {
	out := newer
	if out.SourceType == "" {
		out.SourceType = older.SourceType
	}
	if out.Key == "" {
		out.Key = older.Key
	}
	out.WorkloadKey = FirstNonEmpty(newer.WorkloadKey, older.WorkloadKey)
	out.EventIdentityName = preferARNIdentityName(newer.EventIdentityName, older.EventIdentityName)
	out.DisplayName = FirstNonEmpty(newer.DisplayName, older.DisplayName)
	out.ServiceName = FirstNonEmpty(newer.ServiceName, older.ServiceName)
	out.ClusterName = FirstNonEmpty(newer.ClusterName, older.ClusterName)
	out.TaskID = FirstNonEmpty(newer.TaskID, older.TaskID)
	out.TaskDefinition = FirstNonEmpty(newer.TaskDefinition, older.TaskDefinition)
	out.RoleARN = FirstNonEmpty(newer.RoleARN, older.RoleARN)
	out.RoleType = FirstNonEmpty(newer.RoleType, older.RoleType)
	out.RoleKind = FirstNonEmpty(newer.RoleKind, older.RoleKind)
	out.InstanceProfileARN = FirstNonEmpty(newer.InstanceProfileARN, older.InstanceProfileARN)
	out.InstanceARN = FirstNonEmpty(newer.InstanceARN, older.InstanceARN)
	out.AccountID = FirstNonEmpty(newer.AccountID, older.AccountID)
	out.Region = FirstNonEmpty(newer.Region, older.Region)

	if out.LastSeen == nil || (older.LastSeen != nil && older.LastSeen.After(*out.LastSeen)) {
		if older.LastSeen != nil {
			t := older.LastSeen.UTC()
			out.LastSeen = &t
		}
	}

	seen := make(map[string]struct{}, len(newer.IdentityNames)+len(older.IdentityNames))
	names := make([]string, 0, len(newer.IdentityNames)+len(older.IdentityNames))
	for _, list := range [][]string{newer.IdentityNames, older.IdentityNames} {
		for _, n := range list {
			n = strings.TrimSpace(n)
			if n == "" {
				continue
			}
			if _, dup := seen[n]; dup {
				continue
			}
			seen[n] = struct{}{}
			names = append(names, n)
			if len(names) >= genomeWorkloadFactsLimit {
				break
			}
		}
		if len(names) >= genomeWorkloadFactsLimit {
			break
		}
	}
	out.IdentityNames = names
	return out
}

func reverseServerlessAliases(sourceType, name string) []string {
	name = strings.TrimSpace(name)
	if name == "" {
		return nil
	}
	var out []string
	// Handle workload-form "lambda:123456789012:ap-south-1:fn-name" -> bare "fn-name".
	if !strings.HasPrefix(name, "arn:") && strings.Count(name, ":") >= 3 {
		parts := strings.SplitN(name, ":", 4)
		if len(parts) == 4 && strings.TrimSpace(parts[3]) != "" {
			out = append(out, strings.TrimSpace(parts[3]))
		}
		return out
	}
	// Handle ARN-form "arn:aws:lambda:ap-south-1:123456789012:function:fn-name" ->
	// workload-key "lambda:123456789012:ap-south-1:fn-name" + bare "fn-name".
	if strings.HasPrefix(name, "arn:") {
		parts := strings.SplitN(name, ":", 7)
		if len(parts) >= 6 {
			service := strings.ToLower(strings.TrimSpace(parts[2]))
			region := strings.TrimSpace(parts[3])
			acct := strings.TrimSpace(parts[4])
			res := strings.TrimSpace(parts[5])
			if len(parts) == 7 && strings.TrimSpace(parts[6]) != "" {
				bare := strings.TrimSpace(parts[6])
				// Strip optional ":version" / "$LATEST" qualifier if present.
				if idx := strings.IndexByte(bare, ':'); idx > 0 {
					bare = bare[:idx]
				}
				out = append(out, bare)
				if acct != "" && region != "" && service != "" {
					out = append(out, service+":"+acct+":"+region+":"+bare)
				}
			} else if idx := strings.LastIndexByte(res, '/'); idx >= 0 && idx+1 < len(res) {
				bare := strings.TrimSpace(res[idx+1:])
				if bare != "" {
					out = append(out, bare)
					if acct != "" && region != "" && service != "" {
						out = append(out, service+":"+acct+":"+region+":"+bare)
					}
				}
			}
		}
	}
	_ = sourceType
	return out
}

func buildWorkloadFactAliases(requested []MonitoringKey) (
	aliasToRequested map[MonitoringKey][]MonitoringKey,
	ecsKeys []string,
	nonECSTypes []string,
	nonECSKeys []string,
) {
	aliasToRequested = make(map[MonitoringKey][]MonitoringKey, len(requested)*3)
	ecsKeySet := make(map[string]struct{}, len(requested))
	nonECSTypeSet := make(map[string]struct{}, 8)
	nonECSKeySet := make(map[string]struct{}, len(requested)*3)

	addAlias := func(alias MonitoringKey, orig MonitoringKey) {
		if alias.SourceType == "" || alias.IdentityName == "" {
			return
		}
		if alias.SourceType == "ECS" {
			ecsKeySet[alias.IdentityName] = struct{}{}
		} else {
			nonECSTypeSet[alias.SourceType] = struct{}{}
			nonECSKeySet[alias.IdentityName] = struct{}{}
		}
		existing := aliasToRequested[alias]
		for _, k := range existing {
			if k == orig {
				return
			}
		}
		aliasToRequested[alias] = append(existing, orig)
	}

	for _, orig := range requested {
		addAlias(orig, orig)
		if orig.SourceType != "ECS" && orig.SourceType != "EC2" {
			for _, arn := range workloadtypes.ServerlessARNs(orig.SourceType, orig.IdentityName, "aws") {
				addAlias(MonitoringKey{SourceType: orig.SourceType, IdentityName: arn}, orig)
			}
			for _, rev := range reverseServerlessAliases(orig.SourceType, orig.IdentityName) {
				addAlias(MonitoringKey{SourceType: orig.SourceType, IdentityName: rev}, orig)
			}
		}
	}

	ecsKeys = make([]string, 0, len(ecsKeySet))
	for k := range ecsKeySet {
		ecsKeys = append(ecsKeys, k)
	}
	sort.Strings(ecsKeys)

	nonECSTypes = make([]string, 0, len(nonECSTypeSet))
	for t := range nonECSTypeSet {
		nonECSTypes = append(nonECSTypes, t)
	}
	sort.Strings(nonECSTypes)

	nonECSKeys = make([]string, 0, len(nonECSKeySet))
	for k := range nonECSKeySet {
		nonECSKeys = append(nonECSKeys, k)
	}
	sort.Strings(nonECSKeys)
	return aliasToRequested, ecsKeys, nonECSTypes, nonECSKeys
}

func buildWorkloadFactKeyExpr(
	whereParts *[]string,
	args *[]any,
	ecsKeys, nonECSTypes, nonECSKeys []string,
) string {
	switch {
	case len(ecsKeys) > 0 && len(nonECSKeys) == 0:
		*whereParts = append(*whereParts, `source_type = 'ECS'`, `workload_key IN {ecs_keys:Array(String)}`)
		*args = append(*args, ch.Named("ecs_keys", ecsKeys))
		return `workload_key`
	case len(ecsKeys) == 0 && len(nonECSKeys) > 0:
		// Production mapping contract: a non-ECS baseline matches
		// baselines.identity_name against ch.identity_name OR ch.workload_key
		// ONLY. The matched row's family ARN column (instance_arn /
		// instance_profile_arn / identity_name) is read FROM that row — rows
		// are never matched BY those ARN columns.
		*whereParts = append(*whereParts,
			`source_type IN {non_ecs_types:Array(String)}`,
			`(identity_name IN {non_ecs_keys:Array(String)} OR workload_key IN {non_ecs_keys:Array(String)})`,
		)
		*args = append(*args,
			ch.Named("non_ecs_types", nonECSTypes),
			ch.Named("non_ecs_keys", nonECSKeys),
		)
		return `multiIf(
			workload_key IN {non_ecs_keys:Array(String)}, workload_key,
			identity_name
		)`
	default:
		// ECS: baselines.identity_name = ch.workload_key exactly.
		// Non-ECS: baselines.identity_name = ch.identity_name OR
		// ch.workload_key only (ARN columns are read from the matched row,
		// never used as match keys).
		*whereParts = append(*whereParts,
			`((source_type = 'ECS' AND workload_key IN {ecs_keys:Array(String)}) OR (source_type IN {non_ecs_types:Array(String)} AND (identity_name IN {non_ecs_keys:Array(String)} OR workload_key IN {non_ecs_keys:Array(String)})))`,
		)
		*args = append(*args,
			ch.Named("ecs_keys", ecsKeys),
			ch.Named("non_ecs_types", nonECSTypes),
			ch.Named("non_ecs_keys", nonECSKeys),
		)
		return `if(
			source_type = 'ECS',
			workload_key,
			multiIf(
				workload_key IN {non_ecs_keys:Array(String)}, workload_key,
				identity_name
			)
		)`
	}
}

func queryGenomeWorkloadFactsWindow(
	ctx context.Context,
	conn driver.Conn,
	table string,
	accounts []string,
	requested []MonitoringKey,
	from *time.Time,
	to *time.Time,
) (map[MonitoringKey]GenomeWorkloadFact, error) {
	richKeys := make([]MonitoringKey, 0, len(requested))
	lightKeys := make([]MonitoringKey, 0, len(requested))
	for _, k := range requested {
		if isRichFactSourceType(k.SourceType) {
			richKeys = append(richKeys, k)
		} else {
			lightKeys = append(lightKeys, k)
		}
	}

	if len(richKeys) > 0 && len(lightKeys) > 0 {
		var (
			richFacts, lightFacts map[MonitoringKey]GenomeWorkloadFact
			richErr, lightErr     error
			wg                    sync.WaitGroup
		)
		wg.Add(2)
		go func() {
			defer wg.Done()
			richFacts, richErr = queryRichWorkloadFactsWindow(ctx, conn, table, accounts, richKeys, from, to)
		}()
		go func() {
			defer wg.Done()
			lightFacts, lightErr = queryLightWorkloadFactsWindow(ctx, conn, table, accounts, lightKeys, from, to)
		}()
		wg.Wait()
		if richErr != nil && lightErr != nil {
			return nil, richErr
		}
		merged := make(map[MonitoringKey]GenomeWorkloadFact, len(richFacts)+len(lightFacts))
		for k, v := range richFacts {
			merged[k] = v
		}
		for k, v := range lightFacts {
			merged[k] = v
		}
		return merged, nil
	}
	if len(richKeys) > 0 {
		return queryRichWorkloadFactsWindow(ctx, conn, table, accounts, richKeys, from, to)
	}
	if len(lightKeys) > 0 {
		return queryLightWorkloadFactsWindow(ctx, conn, table, accounts, lightKeys, from, to)
	}
	return map[MonitoringKey]GenomeWorkloadFact{}, nil
}

// queryLightWorkloadFactsWindow scans ONLY 6 narrow columns for serverless
// families (LAMBDA, GLUE, STEP_FUNCTIONS, etc.) without 14-column tuple argMax
// over tens of millions of noisy Lambda rows.
func queryLightWorkloadFactsWindow(
	ctx context.Context,
	conn driver.Conn,
	table string,
	accounts []string,
	requested []MonitoringKey,
	from *time.Time,
	to *time.Time,
) (map[MonitoringKey]GenomeWorkloadFact, error) {
	aliasToRequested, _, nonECSTypes, nonECSKeys := buildWorkloadFactAliases(requested)
	if len(nonECSKeys) == 0 {
		return map[MonitoringKey]GenomeWorkloadFact{}, nil
	}

	args := []any{
		ch.Named("accounts", accounts),
		ch.Named("non_ecs_types", nonECSTypes),
		ch.Named("non_ecs_keys", nonECSKeys),
	}
	whereParts := []string{
		`account_id IN {accounts:Array(String)}`,
		`source_type IN {non_ecs_types:Array(String)}`,
		`(identity_name IN {non_ecs_keys:Array(String)} OR workload_key IN {non_ecs_keys:Array(String)})`,
	}
	if from != nil {
		whereParts = append(whereParts, `event_time >= {from_time:DateTime64(3)}`)
		args = append(args, ch.DateNamed("from_time", from.UTC(), ch.MilliSeconds))
	}
	if to != nil {
		whereParts = append(whereParts, `event_time < {to_time:DateTime64(3)}`)
		args = append(args, ch.DateNamed("to_time", to.UTC(), ch.MilliSeconds))
	}

	q := `
		SELECT
			src,
			k,
			groupUniqArrayIf(` + strconv.Itoa(genomeServerlessNamesLimit) + `)(
				identity_name,
				identity_name != ''
			) AS names,
			maxOrNull(event_time) AS last_seen_at,
			if(
				countIf(startsWith(identity_name, 'arn:')) > 0,
				argMaxIf(identity_name, event_time, startsWith(identity_name, 'arn:')),
				argMaxIf(identity_name, event_time, identity_name != '')
			) AS latest_identity_name,
			argMaxIf(workload_key, event_time, workload_key != '')   AS latest_workload_key,
			anyLast(account_id)                                      AS latest_account_id,
			argMaxIf(reg, event_time, reg != '')                     AS latest_region
		FROM (
			SELECT
				toString(source_type) AS src,
				if(workload_key IN {non_ecs_keys:Array(String)}, workload_key, identity_name) AS k,
				identity_name,
				workload_key,
				account_id,
				toString(region) AS reg,
				event_time
			FROM ` + table + `
			WHERE ` + strings.Join(whereParts, "\n\t\t\t  AND ") + `
		)
		GROUP BY src, k
	`

	rows, err := conn.Query(ctx, q, args...)
	if err != nil {
		return nil, wrapEventsErr(ctx, "Genome ClickHouse workload facts", err)
	}
	defer rows.Close()

	out := make(map[MonitoringKey]GenomeWorkloadFact, len(requested))
	for rows.Next() {
		var f GenomeWorkloadFact
		var rawSource string
		if err := rows.Scan(
			&rawSource,
			&f.Key,
			&f.IdentityNames,
			&f.LastSeen,
			&f.EventIdentityName,
			&f.WorkloadKey,
			&f.AccountID,
			&f.Region,
		); err != nil {
			return nil, wrapEventsErr(ctx, "Genome ClickHouse workload facts", err)
		}
		applyScannedWorkloadFact(&out, aliasToRequested, rawSource, f)
	}
	if err := rows.Err(); err != nil {
		return nil, wrapEventsErr(ctx, "Genome ClickHouse workload facts", err)
	}
	return out, nil
}

// queryRichWorkloadFactsWindow runs ONLY against ECS/EC2/IAM (~4% of fleet rows;
// idx_genome_source_type skips all Lambda granules) to extract task_id,
// instance_arn, instance_profile_arn, cluster_name, role_arn, etc.
func queryRichWorkloadFactsWindow(
	ctx context.Context,
	conn driver.Conn,
	table string,
	accounts []string,
	requested []MonitoringKey,
	from *time.Time,
	to *time.Time,
) (map[MonitoringKey]GenomeWorkloadFact, error) {
	aliasToRequested, ecsKeys, nonECSTypes, nonECSKeys := buildWorkloadFactAliases(requested)
	if len(ecsKeys) == 0 && len(nonECSKeys) == 0 {
		return map[MonitoringKey]GenomeWorkloadFact{}, nil
	}

	args := []any{ch.Named("accounts", accounts)}
	whereParts := []string{`account_id IN {accounts:Array(String)}`}
	if from != nil {
		whereParts = append(whereParts, `event_time >= {from_time:DateTime64(3)}`)
		args = append(args, ch.DateNamed("from_time", from.UTC(), ch.MilliSeconds))
	}
	if to != nil {
		whereParts = append(whereParts, `event_time < {to_time:DateTime64(3)}`)
		args = append(args, ch.DateNamed("to_time", to.UTC(), ch.MilliSeconds))
	}
	keyExpr := buildWorkloadFactKeyExpr(&whereParts, &args, ecsKeys, nonECSTypes, nonECSKeys)

	q := `
		SELECT
			src,
			k,
			groupUniqArrayIf(` + strconv.Itoa(genomeWorkloadFactsLimit) + `)(
				identity_name,
				identity_name != ''
			) AS names,
			maxOrNull(event_time) AS last_seen_at,
			argMaxIf(identity_name, tuple(event_time, ingested_at), identity_name != '')               AS latest_identity_name,
			argMaxIf(workload_key, tuple(event_time, ingested_at), workload_key != '')                 AS latest_workload_key,
			argMaxIf(display_name, tuple(event_time, ingested_at), display_name != '')                 AS latest_display_name,
			argMaxIf(task_id, tuple(event_time, ingested_at), task_id != '')                           AS latest_task_id,
			argMaxIf(task_definition, tuple(event_time, ingested_at), task_definition != '')           AS latest_task_definition,
			argMaxIf(c_name, tuple(event_time, ingested_at), c_name != '')                             AS latest_cluster_name,
			argMaxIf(service_name, tuple(event_time, ingested_at), service_name != '')                 AS latest_service_name,
			argMaxIf(role_arn, tuple(event_time, ingested_at), role_arn != '')                         AS latest_role_arn,
			argMaxIf(r_type, tuple(event_time, ingested_at), r_type != '')                             AS latest_role_type,
			argMaxIf(r_kind, tuple(event_time, ingested_at), r_kind != '')                             AS latest_role_kind,
			argMaxIf(instance_profile_arn, tuple(event_time, ingested_at), instance_profile_arn != '') AS latest_instance_profile_arn,
			argMaxIf(instance_arn, tuple(event_time, ingested_at), instance_arn != '')                 AS latest_instance_arn,
			argMax(account_id, tuple(event_time, ingested_at))                                         AS latest_account_id,
			argMaxIf(reg, tuple(event_time, ingested_at), reg != '')                                   AS latest_region
		FROM (
			SELECT
				toString(source_type) AS src,
				` + keyExpr + ` AS k,
				identity_name,
				workload_key,
				display_name,
				task_id,
				task_definition,
				toString(cluster_name) AS c_name,
				service_name,
				role_arn,
				toString(role_type) AS r_type,
				toString(role_kind) AS r_kind,
				instance_profile_arn,
				instance_arn,
				account_id,
				toString(region) AS reg,
				event_time,
				ingested_at
			FROM ` + table + `
			WHERE ` + strings.Join(whereParts, "\n\t\t\t  AND ") + `
		)
		GROUP BY src, k
	`

	rows, err := conn.Query(ctx, q, args...)
	if err != nil {
		return nil, wrapEventsErr(ctx, "Genome ClickHouse workload facts", err)
	}
	defer rows.Close()

	return scanGenomeWorkloadFactRows(ctx, rows, len(requested), aliasToRequested)
}

func scanGenomeWorkloadFactRows(
	ctx context.Context,
	rows driver.Rows,
	expectedCap int,
	aliasToRequested map[MonitoringKey][]MonitoringKey,
) (map[MonitoringKey]GenomeWorkloadFact, error) {
	out := make(map[MonitoringKey]GenomeWorkloadFact, expectedCap)
	for rows.Next() {
		var f GenomeWorkloadFact
		var rawSource string
		if err := rows.Scan(
			&rawSource,
			&f.Key,
			&f.IdentityNames,
			&f.LastSeen,
			&f.EventIdentityName,
			&f.WorkloadKey,
			&f.DisplayName,
			&f.TaskID,
			&f.TaskDefinition,
			&f.ClusterName,
			&f.ServiceName,
			&f.RoleARN,
			&f.RoleType,
			&f.RoleKind,
			&f.InstanceProfileARN,
			&f.InstanceARN,
			&f.AccountID,
			&f.Region,
		); err != nil {
			return nil, wrapEventsErr(ctx, "Genome ClickHouse workload facts", err)
		}
		applyScannedWorkloadFact(&out, aliasToRequested, rawSource, f)
	}
	if err := rows.Err(); err != nil {
		return nil, wrapEventsErr(ctx, "Genome ClickHouse workload facts", err)
	}
	return out, nil
}

func applyScannedWorkloadFact(
	out *map[MonitoringKey]GenomeWorkloadFact,
	aliasToRequested map[MonitoringKey][]MonitoringKey,
	rawSource string,
	f GenomeWorkloadFact,
) {
	canonicalSrc, ok := workloadtypes.NormalizeFamily(rawSource)
	if !ok {
		canonicalSrc = strings.ToUpper(strings.TrimSpace(rawSource))
	}
	f.SourceType = canonicalSrc
	f.Key = strings.TrimSpace(f.Key)
	f.WorkloadKey = strings.TrimSpace(f.WorkloadKey)
	f.EventIdentityName = strings.TrimSpace(f.EventIdentityName)
	f.DisplayName = strings.TrimSpace(f.DisplayName)
	f.TaskID = strings.TrimSpace(f.TaskID)
	f.TaskDefinition = strings.TrimSpace(f.TaskDefinition)
	f.ClusterName = strings.TrimSpace(f.ClusterName)
	f.ServiceName = strings.TrimSpace(f.ServiceName)
	f.RoleARN = strings.TrimSpace(f.RoleARN)
	f.RoleType = strings.TrimSpace(f.RoleType)
	f.RoleKind = strings.TrimSpace(f.RoleKind)
	f.InstanceProfileARN = strings.TrimSpace(f.InstanceProfileARN)
	f.InstanceARN = strings.TrimSpace(f.InstanceARN)
	f.AccountID = strings.TrimSpace(f.AccountID)
	f.Region = strings.TrimSpace(f.Region)
	if f.LastSeen != nil && !f.LastSeen.IsZero() && f.LastSeen.Year() > 1970 {
		t := f.LastSeen.UTC()
		f.LastSeen = &t
	} else {
		f.LastSeen = nil
	}

	targets := aliasToRequested[MonitoringKey{SourceType: f.SourceType, IdentityName: f.Key}]
	for _, orig := range targets {
		prev, exists := (*out)[orig]
		if !exists {
			(*out)[orig] = f
		} else if factNewer(f, prev) {
			(*out)[orig] = mergeGenomeWorkloadFact(f, prev)
		} else {
			(*out)[orig] = mergeGenomeWorkloadFact(prev, f)
		}
	}
}

func factNewer(candidate, existing GenomeWorkloadFact) bool {
	if existing.LastSeen == nil {
		return candidate.LastSeen != nil
	}
	if candidate.LastSeen == nil {
		return false
	}
	return candidate.LastSeen.After(*existing.LastSeen)
}

func cleanSortedStrings(in []string) []string {
	set := make(map[string]struct{}, len(in))
	for _, s := range in {
		if v := strings.TrimSpace(s); v != "" {
			set[v] = struct{}{}
		}
	}
	out := make([]string, 0, len(set))
	for v := range set {
		out = append(out, v)
	}
	sort.Strings(out)
	return out
}

func normalizeMonitoringKeys(in []MonitoringKey) []MonitoringKey {
	seen := make(map[MonitoringKey]struct{}, len(in))
	out := make([]MonitoringKey, 0, len(in))
	for _, k := range in {
		st, ok := workloadtypes.NormalizeFamily(k.SourceType)
		if !ok {
			st = strings.ToUpper(strings.TrimSpace(k.SourceType))
		}
		name := strings.TrimSpace(k.IdentityName)
		if st == "" || name == "" {
			continue
		}
		nk := MonitoringKey{SourceType: st, IdentityName: name}
		if _, dup := seen[nk]; dup {
			continue
		}
		seen[nk] = struct{}{}
		out = append(out, nk)
	}
	sort.Slice(out, func(i, j int) bool {
		if out[i].SourceType != out[j].SourceType {
			return out[i].SourceType < out[j].SourceType
		}
		return out[i].IdentityName < out[j].IdentityName
	})
	return out
}

func buildWorkloadFactsCacheKey(table string, accounts []string, keys []MonitoringKey) string {
	h := sha256.New()
	h.Write([]byte(table))
	h.Write([]byte{0})
	for _, a := range accounts {
		h.Write([]byte(a))
		h.Write([]byte{1})
	}
	h.Write([]byte{0})
	for _, k := range keys {
		h.Write([]byte(k.SourceType))
		h.Write([]byte{2})
		h.Write([]byte(k.IdentityName))
		h.Write([]byte{1})
	}
	return hex.EncodeToString(h.Sum(nil))
}
