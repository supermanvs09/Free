package common

import (
	"context"
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"errors"
	"strings"
	"sync"
	"time"

	"github.com/lib/pq"

	"nhi-backend-api/internal/modules/genome/workloadtypes"
	"nhi-backend-api/internal/platform/scope"
)

// BaselineSummaryRow holds the scalar baseline state read from PostgreSQL
// baselines (never reading profile_json).
type BaselineSummaryRow struct {
	AccountID     string
	Key           MonitoringKey // (canonical SourceType, baselines.identity_name)
	Status        string
	RequiredDays  int
	BuiltDays     int
	DaysRemaining int
	FirstSeenDate *time.Time
	ActiveSince   *time.Time
	UpdatedAt     time.Time
}

// MappedInventoryRow holds the lightweight PostgreSQL identities columns
// needed by Genome (never reading type_attributes JSONB or identity_credentials).
type MappedInventoryRow struct {
	ID           string
	ARN          string
	Name         string
	IdentityType string
	Subtype      string
	AccountID    string
	Region       string
	Status       string
	LastSeenAt   *time.Time
}

// MappedBaselineIdentity is one validated Genome identity produced by the
// 3-step pipeline: PostgreSQL baselines -> ClickHouse log_events -> PostgreSQL
// ecs_task_registry / identities.
type MappedBaselineIdentity struct {
	ID                string // "{account_id}:{source_type}:{baselines.identity_name}"
	Baseline          BaselineSummaryRow
	Inventory         MappedInventoryRow
	HasFacts          bool
	EventIdentityName string
	ClickHouseName    string
	DisplayName       string
	ServiceName       string
	ClusterName       string
	TaskID            string
	TaskDefinition    string
	RoleARN           string
	RoleKind          string
	RoleType          string
	AccountID         string
	Region            string
	LastSeen          *time.Time
	EventNames        []string
}

// AlertKeys returns every MonitoringKey under which alerts or
// identity_risk_scores may be stored for this baseline identity.
func (m MappedBaselineIdentity) AlertKeys() []MonitoringKey {
	src := m.Baseline.Key.SourceType
	seen := make(map[MonitoringKey]struct{}, 4+len(m.EventNames))
	out := make([]MonitoringKey, 0, 4+len(m.EventNames))
	add := func(name string) {
		name = strings.TrimSpace(name)
		if src == "" || name == "" {
			return
		}
		k := MonitoringKey{SourceType: src, IdentityName: name}
		if _, dup := seen[k]; dup {
			return
		}
		seen[k] = struct{}{}
		out = append(out, k)
	}

	add(m.Baseline.Key.IdentityName)
	add(m.EventIdentityName)
	for _, n := range m.EventNames {
		add(n)
	}
	if src == "ECS" {
		if !m.HasFacts {
			if fallback, ok := workloadtypes.ECSAlertName(m.Baseline.Key.IdentityName); ok {
				add(fallback)
			}
		}
	} else {
		add(m.Inventory.ARN)
		for _, arn := range workloadtypes.ServerlessARNs(src, m.Baseline.Key.IdentityName, "aws") {
			add(arn)
		}
	}
	return out
}

// ToMonitoredIdentity converts a MappedBaselineIdentity to MonitoredIdentity
// for compatibility with existing Genome callers.
func (m MappedBaselineIdentity) ToMonitoredIdentity() MonitoredIdentity {
	return MonitoredIdentity{
		Key:                 m.Baseline.Key,
		Subtype:             m.Inventory.Subtype,
		DisplayName:         m.DisplayName,
		Status:              m.Inventory.Status,
		AccountID:           m.AccountID,
		Region:              m.Region,
		ServiceName:         m.ServiceName,
		ClusterName:         m.ClusterName,
		RoleARN:             m.RoleARN,
		RoleName:            arnResourceName(m.RoleARN),
		RoleType:            m.RoleType,
		TaskDefinition:      m.TaskDefinition,
		WorkloadKey:         m.ClickHouseName,
		DiscoveryIdentityID: m.Inventory.ID,
		ResourceARN:         m.Inventory.ARN,
		RoleKind:            m.RoleKind,
		ExtraKeys:           m.AlertKeys(),
	}
}

var (
	sharedMappedBaselinesCache = NewSWRCache[[]MappedBaselineIdentity](
		128,
		30*time.Second,
		5*time.Minute,
	)
	errWorkloadFactsDegraded = errors.New("genome workload facts degraded")
)

// MappedBaselines executes (or serves from the 30s/5m SWR cache) the shared
// 3-step Genome identity pipeline:
//  1. PostgreSQL baselines (account-scoped, scalar columns only)
//  2. ClickHouse GenomeWorkloadFacts (MV or split progressive scan, 2m/30m SWR cached)
//  3. Batched PostgreSQL ecs_task_registry + identities lookup (4-category rule)
//
// If ClickHouse workload facts transiently fail, SWRCache serves the last known
// good slice (preserving LastSeen and ECS/EC2 mappings) rather than poisoning
// the 5-minute cache with LastSeen=nil; on a cold cache miss it returns the
// uncached degraded slice without caching it so the next request self-heals.
func MappedBaselines(
	ctx context.Context,
	resolved *scope.DataScope,
	events *MonitoringEvents,
) ([]MappedBaselineIdentity, error) {
	if resolved == nil || resolved.DB == nil || len(resolved.AccountIDs) == 0 {
		return []MappedBaselineIdentity{}, nil
	}
	if events == nil {
		events = DefaultMonitoringEvents()
	}

	cacheKey := buildMappedBaselinesCacheKey(resolved, events)
	cached, err := sharedMappedBaselinesCache.GetOrLoad(ctx, cacheKey, func(loadCtx context.Context) ([]MappedBaselineIdentity, error) {
		return loadMappedBaselinesInternal(loadCtx, resolved, events, false)
	})
	if errors.Is(err, errWorkloadFactsDegraded) {
		return loadMappedBaselinesInternal(ctx, resolved, events, true)
	}
	if err != nil {
		return nil, err
	}
	out := make([]MappedBaselineIdentity, len(cached))
	copy(out, cached)
	return out, nil
}

// stickyMappedStore remembers every successfully mapped identity per scope.
// It is in-memory only (no new tables or columns): a transient ClickHouse
// degradation — a progressive-pass timeout or a partial facts load — used to
// drop mapped identities from the identities list between refreshes
// (50 -> 10 -> 50). With the union, previously mapped identities stay while
// their baseline still exists, and reloads only ever ADD newly mapped
// identities. Entries are pruned when the baseline disappears from
// `baselines`; the store resets on process rebuilds and self-heals as
// ClickHouse recovers.
var (
	stickyMappedMu sync.Mutex
	stickyMapped   = map[string]map[string]MappedBaselineIdentity{}
)

// mergeStickyMapped unions the fresh mapping with the sticky store: fresh
// entries win, sticky entries missing from this load are re-appended, and
// entries whose baseline no longer exists are pruned.
func mergeStickyMapped(cacheKey string, baselines []BaselineSummaryRow, fresh []MappedBaselineIdentity) []MappedBaselineIdentity {
	current := make(map[string]struct{}, len(baselines))
	for _, b := range baselines {
		current[b.AccountID+":"+b.Key.SourceType+":"+b.Key.IdentityName] = struct{}{}
	}
	stickyMappedMu.Lock()
	defer stickyMappedMu.Unlock()
	st, ok := stickyMapped[cacheKey]
	if !ok {
		st = make(map[string]MappedBaselineIdentity, len(fresh))
		stickyMapped[cacheKey] = st
	}
	for id := range st {
		if _, alive := current[id]; !alive {
			delete(st, id)
		}
	}
	freshIDs := make(map[string]struct{}, len(fresh))
	for _, m := range fresh {
		freshIDs[m.ID] = struct{}{}
		st[m.ID] = m
	}
	if len(st) == len(freshIDs) {
		return fresh
	}
	out := make([]MappedBaselineIdentity, 0, len(st))
	out = append(out, fresh...)
	for id, m := range st {
		if _, inFresh := freshIDs[id]; !inFresh {
			out = append(out, m)
		}
	}
	return out
}

// ResolveMappedIdentity finds one identity in a MappedBaselines slice by
// baseline key, event identity name, or (for non-ECS) resource ARN.
func ResolveMappedIdentity(
	items []MappedBaselineIdentity,
	sourceType string,
	identityName string,
) (MappedBaselineIdentity, bool) {
	canonicalSrc, ok := workloadtypes.NormalizeFamily(sourceType)
	if !ok {
		return MappedBaselineIdentity{}, false
	}
	target := strings.TrimSpace(identityName)
	if target == "" {
		return MappedBaselineIdentity{}, false
	}

	// 1. Exact baseline key match.
	for _, it := range items {
		if it.Baseline.Key.SourceType == canonicalSrc && it.Baseline.Key.IdentityName == target {
			return it, true
		}
	}
	// 2. Case-insensitive baseline key match.
	for _, it := range items {
		if it.Baseline.Key.SourceType == canonicalSrc && strings.EqualFold(it.Baseline.Key.IdentityName, target) {
			return it, true
		}
	}
	// 3. Match on observed ClickHouse event identity name (e.g. links from anomalies).
	for _, it := range items {
		if it.Baseline.Key.SourceType != canonicalSrc {
			continue
		}
		if it.EventIdentityName == target {
			return it, true
		}
		for _, n := range it.EventNames {
			if n == target {
				return it, true
			}
		}
	}
	// 4. Non-ECS resource ARN / canonical ARN match.
	if canonicalSrc != "ECS" {
		canonTarget := canonicalMonitoringARNForFamily(canonicalSrc, target)
		for _, it := range items {
			if it.Baseline.Key.SourceType != canonicalSrc {
				continue
			}
			if it.Inventory.ARN == target || (canonTarget != "" && it.Inventory.ARN == canonTarget) {
				return it, true
			}
		}
	}
	return MappedBaselineIdentity{}, false
}

func loadMappedBaselinesUncached(
	ctx context.Context,
	resolved *scope.DataScope,
	events *MonitoringEvents,
) ([]MappedBaselineIdentity, error) {
	return loadMappedBaselinesInternal(ctx, resolved, events, true)
}

func loadMappedBaselinesInternal(
	ctx context.Context,
	resolved *scope.DataScope,
	events *MonitoringEvents,
	allowDegraded bool,
) ([]MappedBaselineIdentity, error) {
	// Step 1: Read scalar baselines rows from PostgreSQL first.
	baselines, err := readAccountBaselines(ctx, resolved)
	if errors.Is(err, ErrMonitoringTableMissing) {
		return []MappedBaselineIdentity{}, nil
	}
	if err != nil {
		return nil, err
	}
	if len(baselines) == 0 {
		return []MappedBaselineIdentity{}, nil
	}

	// Step 2: Batch-fetch ClickHouse GenomeWorkloadFacts for all baseline keys.
	factKeys := make([]MonitoringKey, 0, len(baselines))
	for _, b := range baselines {
		factKeys = append(factKeys, b.Key)
	}
	var facts map[MonitoringKey]GenomeWorkloadFact
	factsHealthy := true
	if events != nil && events.Enabled() {
		f, fErr := events.GenomeWorkloadFacts(ctx, resolved.AccountIDs, factKeys)
		if EventsReadOK("mapped baselines workload facts", fErr) {
			facts = f
		} else {
			factsHealthy = false
			if !allowDegraded {
				return nil, errWorkloadFactsDegraded
			}
		}
	}

	// Step 3A: Collect batched ECS task lookups and Non-ECS candidate ARNs.
	type ecsLookup struct {
		accountID string
		region    string
		taskID    string
	}
	ecsLookupSet := make(map[string]ecsLookup)
	nonECSARNs := make(map[string]struct{}, len(baselines)*2)

	for _, b := range baselines {
		fact, hasFact := facts[b.Key]
		if b.Key.SourceType == "ECS" {
			if !hasFact || strings.TrimSpace(fact.TaskID) == "" {
				continue
			}
			reg := FirstNonEmpty(fact.Region, workloadtypes.KeyRegion(b.Key.IdentityName))
			lk := ecsTaskKey(b.AccountID, reg, fact.TaskID)
			ecsLookupSet[lk] = ecsLookup{
				accountID: b.AccountID,
				region:    reg,
				taskID:    strings.TrimSpace(fact.TaskID),
			}
			continue
		}
		if b.Key.SourceType == "EC2" {
			// Strict EC2 rule: match ClickHouse instance_arn with PostgreSQL identities.arn ONLY.
			if !hasFact || strings.TrimSpace(fact.InstanceARN) == "" {
				continue
			}
		} else if b.Key.SourceType != "IAM" {
			// Strict rule for all other workload families (LAMBDA, GLUE, STEP_FUNCTIONS, etc.):
			// match ClickHouse identity_name with PostgreSQL identities.arn ONLY.
			if !hasFact {
				continue
			}
		}

		for _, arn := range candidateARNsForNonECS(b, fact, hasFact) {
			nonECSARNs[arn] = struct{}{}
		}
	}

	// Step 3B: Execute at most 1 batched ECS query and 1 batched Non-ECS query.
	ecsResolved := make(map[string]MappedInventoryRow)
	if len(ecsLookupSet) > 0 {
		accts := make([]string, 0, len(ecsLookupSet))
		regs := make([]string, 0, len(ecsLookupSet))
		tids := make([]string, 0, len(ecsLookupSet))
		for _, lk := range ecsLookupSet {
			accts = append(accts, lk.accountID)
			regs = append(regs, lk.region)
			tids = append(tids, lk.taskID)
		}
		m, ecsErr := queryECSInventoryBatch(ctx, resolved, accts, regs, tids)
		if errors.Is(ecsErr, ErrMonitoringTableMissing) {
			ecsResolved = nil
		} else if ecsErr != nil {
			return nil, ecsErr
		} else {
			ecsResolved = m
		}
	}

	arnResolved := make(map[string]MappedInventoryRow)
	if len(nonECSARNs) > 0 {
		arnList := make([]string, 0, len(nonECSARNs))
		for arn := range nonECSARNs {
			arnList = append(arnList, arn)
		}
		m, arnErr := queryIdentitiesByARNBatch(ctx, resolved, arnList)
		if arnErr != nil {
			return nil, arnErr
		}
		arnResolved = m
	}

	regionAllowed := make(map[string]bool, len(resolved.Regions))
	for _, r := range resolved.Regions {
		regionAllowed[r] = true
	}
	checkRegion := len(regionAllowed) > 0

	// Step 4: Assemble mapped identities following the 4-category mapping and
	// display_name / service_name contract rules.
	out := make([]MappedBaselineIdentity, 0, len(baselines))
	for _, b := range baselines {
		fact, hasFact := facts[b.Key]

		if b.Key.SourceType == "ECS" {
			// ECS fail-closed rule: ch.task_id -> ecs_task_registry.task_arn = identities.arn
			if !hasFact || strings.TrimSpace(fact.TaskID) == "" {
				continue
			}
			reg := FirstNonEmpty(fact.Region, workloadtypes.KeyRegion(b.Key.IdentityName))
			inv, ok := ecsResolved[ecsTaskKey(b.AccountID, reg, fact.TaskID)]
			if !ok || inv.ID == "" || inv.ARN == "" {
				continue
			}
			if checkRegion && !regionAllowed[inv.Region] {
				continue
			}

			parsedECS, hasParsedECS := workloadtypes.ParseECSKey(b.Key.IdentityName)
			roleARN := FirstNonEmpty(fact.RoleARN, parsedECS.RoleARN)
			roleKind := FirstNonEmpty(
				normalizeECSRoleKind(fact.RoleType),
				normalizeECSRoleKind(fact.RoleKind),
				normalizeECSRoleKind(parsedECS.Context),
			)
			roleType := FirstNonEmpty(fact.RoleType, roleKind)
			_ = hasParsedECS

			eventName := FirstNonEmpty(fact.EventIdentityName, b.Key.IdentityName)
			// User contract rule for ECS: BOTH display_name and service_name = ch.display_name ONLY.
			ecsDisplay := strings.TrimSpace(fact.DisplayName)

			out = append(out, MappedBaselineIdentity{
				ID:                b.AccountID + ":" + b.Key.SourceType + ":" + b.Key.IdentityName,
				Baseline:          b,
				Inventory:         inv,
				HasFacts:          true,
				EventIdentityName: eventName,
				ClickHouseName:    b.Key.IdentityName,
				DisplayName:       ecsDisplay,
				ServiceName:       ecsDisplay,
				ClusterName:       fact.ClusterName,
				TaskID:            fact.TaskID,
				TaskDefinition:    fact.TaskDefinition,
				RoleARN:           roleARN,
				RoleKind:          roleKind,
				RoleType:          roleType,
				AccountID:         b.AccountID,
				Region:            FirstNonEmpty(inv.Region, reg),
				LastSeen:          fact.LastSeen,
				EventNames:        append([]string(nil), fact.IdentityNames...),
			})
			continue
		}

		if b.Key.SourceType == "EC2" {
			// Strict EC2 fail-closed rule: match ClickHouse instance_arn with PostgreSQL identities.arn ONLY.
			if !hasFact || strings.TrimSpace(fact.InstanceARN) == "" {
				continue
			}
		} else if b.Key.SourceType != "IAM" {
			// Strict fail-closed rule for all other workload families (LAMBDA, GLUE, STEP_FUNCTIONS, etc.):
			// match ClickHouse identity_name with PostgreSQL identities.arn ONLY.
			if !hasFact {
				continue
			}
		}

		// Non-ECS categories (IAM, EC2, and all other workload families).
		var matchedInv MappedInventoryRow
		var foundInv bool
		for _, arn := range candidateARNsForNonECS(b, fact, hasFact) {
			cand, ok := arnResolved[accountARNKey(b.AccountID, arn)]
			if !ok {
				continue
			}
			_, candFam, famOK := workloadtypes.Resolve(cand.IdentityType)
			if !famOK || candFam != b.Key.SourceType {
				continue
			}
			if checkRegion && !regionAllowed[cand.Region] {
				continue
			}
			matchedInv = cand
			foundInv = true
			break
		}
		if !foundInv {
			continue
		}

		roleType := fact.RoleType
		if roleType == "" && b.Key.SourceType == "EC2" {
			roleType = "EC2_INSTANCE_PROFILE"
		}
		roleKind := FirstNonEmpty(fact.RoleKind, normalizeECSRoleKind(fact.RoleType))
		eventName := FirstNonEmpty(fact.EventIdentityName, matchedInv.ARN, b.Key.IdentityName)
		chName := FirstNonEmpty(fact.EventIdentityName, matchedInv.ARN, b.Key.IdentityName)
		eventNames := append([]string(nil), fact.IdentityNames...)
		if b.Key.SourceType == "EC2" {
			// Ensure EC2 ClickHouse queries match instance_arn (= identities.arn) directly.
			chName = FirstNonEmpty(fact.InstanceARN, matchedInv.ARN)
			eventName = FirstNonEmpty(fact.EventIdentityName, fact.InstanceARN, matchedInv.ARN)
			if fact.InstanceARN != "" {
				eventNames = appendUniqueNonEmpty(eventNames, fact.InstanceARN)
			}
		} else if b.Key.SourceType != "IAM" {
			// For all other families (LAMBDA, GLUE, STEP_FUNCTIONS, etc.), matchedInv.ARN
			// equals ClickHouse identity_name directly.
			chName = matchedInv.ARN
			eventName = matchedInv.ARN
			eventNames = appendUniqueNonEmpty(eventNames, matchedInv.ARN)
		}

		// User contract rule for Non-ECS: BOTH display_name and service_name = PostgreSQL identities.name.
		nonECSDisplay := strings.TrimSpace(matchedInv.Name)
		if nonECSDisplay == "" {
			nonECSDisplay = arnResourceName(matchedInv.ARN)
		}

		out = append(out, MappedBaselineIdentity{
			ID:                b.AccountID + ":" + b.Key.SourceType + ":" + b.Key.IdentityName,
			Baseline:          b,
			Inventory:         matchedInv,
			HasFacts:          hasFact,
			EventIdentityName: eventName,
			ClickHouseName:    chName,
			DisplayName:       nonECSDisplay,
			ServiceName:       nonECSDisplay,
			ClusterName:       fact.ClusterName,
			RoleARN:           fact.RoleARN,
			RoleKind:          roleKind,
			RoleType:          roleType,
			AccountID:         b.AccountID,
			Region:            FirstNonEmpty(matchedInv.Region, fact.Region, workloadtypes.KeyRegion(b.Key.IdentityName)),
			LastSeen:          fact.LastSeen,
			EventNames:        eventNames,
		})
	}

	// Sticky union: never drop an identity whose baseline still exists just
	// because this load could not map it (ClickHouse timeout / partial
	// progressive pass) — reloads only add newly mapped identities.
	out = mergeStickyMapped(buildMappedBaselinesCacheKey(resolved, events), baselines, out)

	// Step 4B: If any non-ECS/non-EC2 identity mapped via inventory ARN/Name
	// had LastSeen=nil because ClickHouse events use matchedInv.ARN or matchedInv.Name
	// rather than baselines.identity_name, backfill LastSeen in 1 batched call so
	// /genome/identities last_seen always agrees with the Activity tab.
	if events != nil && events.Enabled() && factsHealthy {
		backfillMappedInventoryLastSeen(ctx, resolved.AccountIDs, events, out)
	}

	return out, nil
}

func appendUniqueNonEmpty(list []string, val string) []string {
	val = strings.TrimSpace(val)
	if val == "" {
		return list
	}
	for _, existing := range list {
		if existing == val {
			return list
		}
	}
	return append(list, val)
}

func backfillMappedInventoryLastSeen(
	ctx context.Context,
	accounts []string,
	events *MonitoringEvents,
	items []MappedBaselineIdentity,
) {
	type idxAlias struct {
		idx int
		key MonitoringKey
	}
	var pending []idxAlias
	var queryKeys []MonitoringKey
	seenKeys := make(map[MonitoringKey]struct{})

	for i := range items {
		it := &items[i]
		if it.LastSeen != nil || it.Baseline.Key.SourceType == "ECS" || it.Baseline.Key.SourceType == "EC2" {
			continue
		}
		for _, cand := range []string{it.Inventory.ARN, it.Inventory.Name} {
			cand = strings.TrimSpace(cand)
			if cand == "" || cand == it.Baseline.Key.IdentityName {
				continue
			}
			mk := MonitoringKey{SourceType: it.Baseline.Key.SourceType, IdentityName: cand}
			pending = append(pending, idxAlias{idx: i, key: mk})
			if _, dup := seenKeys[mk]; !dup {
				seenKeys[mk] = struct{}{}
				queryKeys = append(queryKeys, mk)
			}
		}
	}
	if len(queryKeys) == 0 {
		return
	}
	extraFacts, err := events.GenomeWorkloadFacts(ctx, accounts, queryKeys)
	if err != nil || len(extraFacts) == 0 {
		return
	}
	for _, p := range pending {
		ef, ok := extraFacts[p.key]
		if !ok || ef.LastSeen == nil {
			continue
		}
		it := &items[p.idx]
		if it.LastSeen == nil || ef.LastSeen.After(*it.LastSeen) {
			t := ef.LastSeen.UTC()
			it.LastSeen = &t
			it.HasFacts = true
			if ef.EventIdentityName != "" {
				it.EventIdentityName = ef.EventIdentityName
				it.ClickHouseName = ef.EventIdentityName
			}
			for _, n := range ef.IdentityNames {
				it.EventNames = appendUniqueNonEmpty(it.EventNames, n)
			}
		}
	}
}

// candidateARNsForNonECS implements the 4-category mapping rules for Non-ECS
// families:
//   - IAM:    ch.instance_profile_arn -> ch.instance_arn -> ch.identity_name -> ch.role_arn -> baseline key
//   - EC2:    ch.instance_arn ONLY (strictly matched against identities.arn)
//   - Others: ch.identity_name ONLY (strictly matched against identities.arn)
func candidateARNsForNonECS(b BaselineSummaryRow, fact GenomeWorkloadFact, hasFact bool) []string {
	out := make([]string, 0, 6)
	seen := make(map[string]struct{}, 6)
	addExact := func(raw string) {
		v := strings.TrimSpace(raw)
		if !strings.HasPrefix(v, "arn:") {
			return
		}
		if _, dup := seen[v]; !dup {
			seen[v] = struct{}{}
			out = append(out, v)
		}
	}

	switch b.Key.SourceType {
	case "IAM":
		// Production contract: the matched row's instance_profile_arn maps
		// to identities.arn; the baseline's own ARN-shaped identity_name is
		// kept as a static fallback (never a ClickHouse "latest" name).
		if hasFact {
			addExact(fact.InstanceProfileARN)
		}
		addExact(b.Key.IdentityName)
	case "EC2":
		// Production contract: the matched row's instance_arn maps to
		// identities.arn.
		if hasFact {
			addExact(fact.InstanceARN)
		}
	default:
		// Production contract: every other family maps from the matched
		// row's identity_name column (the ARN) only.
		if hasFact {
			addExact(fact.EventIdentityName)
		}
	}
	return out
}

func canonicalMonitoringARNForFamily(family, arn string) string {
	switch family {
	case "LAMBDA":
		return canonicalMonitoringARN("lambda_function", arn)
	case "STEP_FUNCTIONS":
		return canonicalMonitoringARN("step_function", arn)
	default:
		return strings.TrimSpace(arn)
	}
}

func normalizeECSRoleKind(raw string) string {
	switch strings.ToLower(strings.TrimSpace(raw)) {
	case "task", "task_role", "taskrole":
		return "task_role"
	case "execution", "execution_role", "executionrole":
		return "execution_role"
	default:
		return ""
	}
}

func ecsTaskKey(accountID, region, taskID string) string {
	return strings.TrimSpace(accountID) + "|" + strings.ToLower(strings.TrimSpace(region)) + "|" + strings.TrimSpace(taskID)
}

func accountARNKey(accountID, arn string) string {
	return strings.TrimSpace(accountID) + "\x00" + strings.TrimSpace(arn)
}

func readAccountBaselines(ctx context.Context, resolved *scope.DataScope) ([]BaselineSummaryRow, error) {
	q := `
		SELECT
			b.account_id,
			b.source_type,
			b.identity_name,
			COALESCE(b.status, ''),
			COALESCE(b.required_days, 0),
			COALESCE(b.built_days, 0),
			COALESCE(b.days_remaining, GREATEST(COALESCE(b.required_days, 0) - COALESCE(b.built_days, 0), 0)),
			b.first_seen_date,
			b.active_since,
			b.updated_at
		FROM ` + resolved.Table("baselines") + ` b
		WHERE b.account_id = ANY($1::text[])
		ORDER BY b.source_type ASC, b.identity_name ASC, b.account_id ASC
	`
	rows, err := resolved.DB.QueryContext(ctx, q, pq.Array(resolved.AccountIDs))
	if err != nil {
		return nil, WrapMonitoringErr(ctx, "read baselines", err)
	}
	defer rows.Close()

	out := make([]BaselineSummaryRow, 0, 64)
	for rows.Next() {
		var r BaselineSummaryRow
		var rawSource string
		var firstSeen, activeSince sql.NullTime
		if err := rows.Scan(
			&r.AccountID,
			&rawSource,
			&r.Key.IdentityName,
			&r.Status,
			&r.RequiredDays,
			&r.BuiltDays,
			&r.DaysRemaining,
			&firstSeen,
			&activeSince,
			&r.UpdatedAt,
		); err != nil {
			return nil, WrapMonitoringErr(ctx, "read baselines", err)
		}
		canonicalSrc, ok := workloadtypes.NormalizeFamily(rawSource)
		if !ok {
			continue
		}
		r.AccountID = strings.TrimSpace(r.AccountID)
		r.Key.SourceType = canonicalSrc
		r.Key.IdentityName = strings.TrimSpace(r.Key.IdentityName)
		if r.AccountID == "" || r.Key.IdentityName == "" {
			continue
		}
		if workloadtypes.IsGhostECSBaseline(r.Key.SourceType, r.Key.IdentityName, r.BuiltDays) {
			continue
		}
		if firstSeen.Valid {
			t := firstSeen.Time.UTC()
			r.FirstSeenDate = &t
		}
		if activeSince.Valid {
			t := activeSince.Time.UTC()
			r.ActiveSince = &t
		}
		r.UpdatedAt = r.UpdatedAt.UTC()
		out = append(out, r)
	}
	if err := rows.Err(); err != nil {
		return nil, WrapMonitoringErr(ctx, "read baselines", err)
	}
	return out, nil
}

func queryECSInventoryBatch(
	ctx context.Context,
	resolved *scope.DataScope,
	accounts []string,
	regions []string,
	taskIDs []string,
) (map[string]MappedInventoryRow, error) {
	q := `
		WITH lookups AS (
			SELECT DISTINCT u.account_id, u.region, u.task_id
			FROM unnest($1::text[], $2::text[], $3::text[]) AS u(account_id, region, task_id)
		),
		reg AS (
			SELECT DISTINCT
				l.account_id AS lookup_account,
				l.region     AS lookup_region,
				l.task_id    AS lookup_task_id,
				r.account_id AS account_id,
				r.task_arn   AS task_arn
			FROM lookups l
			JOIN ` + resolved.Table("ecs_task_registry") + ` r
			  ON r.account_id = l.account_id
			 AND r.task_id = l.task_id
			 AND (l.region = '' OR r.region = l.region)
			WHERE NULLIF(BTRIM(r.task_arn), '') IS NOT NULL
		),
		latest_id AS (
			SELECT DISTINCT ON (reg.lookup_account, reg.lookup_region, reg.lookup_task_id, i.arn)
				reg.lookup_account,
				reg.lookup_region,
				reg.lookup_task_id,
				i.id::text AS id,
				i.arn AS arn,
				COALESCE(i.name, '') AS name,
				COALESCE(i.identity_type, '') AS identity_type,
				i.account_id AS account_id,
				COALESCE(i.region, '') AS region,
				COALESCE(i.status, '') AS status,
				i.last_seen_at AS last_seen_at
			FROM reg
			JOIN ` + resolved.Table("identities") + ` i
			  ON i.account_id = reg.account_id
			 AND i.arn = reg.task_arn
			 AND i.deleted_at IS NULL
			ORDER BY reg.lookup_account, reg.lookup_region, reg.lookup_task_id, i.arn,
			         i.last_seen_at DESC NULLS LAST, i.updated_at DESC NULLS LAST, i.created_at DESC NULLS LAST, i.id DESC
		),
		counted AS (
			SELECT *, COUNT(*) OVER (PARTITION BY lookup_account, lookup_region, lookup_task_id) AS arn_count
			FROM latest_id
		)
		SELECT lookup_account, lookup_region, lookup_task_id,
		       id, arn, name, identity_type, account_id, region, status, last_seen_at
		FROM counted
		WHERE arn_count = 1
	`
	rows, err := resolved.DB.QueryContext(ctx, q, pq.Array(accounts), pq.Array(regions), pq.Array(taskIDs))
	if err != nil {
		return nil, WrapMonitoringErr(ctx, "resolve ECS task registry batch", err)
	}
	defer rows.Close()

	out := make(map[string]MappedInventoryRow, len(taskIDs))
	for rows.Next() {
		var lkAcct, lkReg, lkTask string
		var inv MappedInventoryRow
		var lastSeen sql.NullTime
		if err := rows.Scan(
			&lkAcct, &lkReg, &lkTask,
			&inv.ID, &inv.ARN, &inv.Name, &inv.IdentityType,
			&inv.AccountID, &inv.Region, &inv.Status, &lastSeen,
		); err != nil {
			return nil, WrapMonitoringErr(ctx, "resolve ECS task registry batch", err)
		}
		inv.Subtype, _, _ = workloadtypes.Resolve(inv.IdentityType)
		if inv.Subtype == "" {
			inv.Subtype = "ecs_task"
		}
		if lastSeen.Valid {
			t := lastSeen.Time.UTC()
			inv.LastSeenAt = &t
		}
		out[ecsTaskKey(lkAcct, lkReg, lkTask)] = inv
	}
	if err := rows.Err(); err != nil {
		return nil, WrapMonitoringErr(ctx, "resolve ECS task registry batch", err)
	}
	return out, nil
}

func queryIdentitiesByARNBatch(
	ctx context.Context,
	resolved *scope.DataScope,
	arns []string,
) (map[string]MappedInventoryRow, error) {
	if len(arns) == 0 {
		return map[string]MappedInventoryRow{}, nil
	}
	q := `
		SELECT DISTINCT ON (i.account_id, i.arn)
			i.id::text AS id,
			i.arn AS arn,
			COALESCE(i.name, '') AS name,
			COALESCE(i.identity_type, '') AS identity_type,
			i.account_id AS account_id,
			COALESCE(i.region, '') AS region,
			COALESCE(i.status, '') AS status,
			i.last_seen_at AS last_seen_at
		FROM ` + resolved.Table("identities") + ` i
		WHERE i.deleted_at IS NULL
		  AND i.account_id = ANY($1::text[])
		  AND i.arn = ANY($2::text[])
		ORDER BY i.account_id, i.arn,
		         i.last_seen_at DESC NULLS LAST,
		         i.updated_at DESC NULLS LAST,
		         i.created_at DESC NULLS LAST,
		         i.id DESC
	`
	rows, err := resolved.DB.QueryContext(ctx, q, pq.Array(resolved.AccountIDs), pq.Array(arns))
	if err != nil {
		return nil, WrapMonitoringErr(ctx, "resolve identities by ARN batch", err)
	}
	defer rows.Close()

	out := make(map[string]MappedInventoryRow, len(arns))
	for rows.Next() {
		var inv MappedInventoryRow
		var lastSeen sql.NullTime
		if err := rows.Scan(
			&inv.ID, &inv.ARN, &inv.Name, &inv.IdentityType,
			&inv.AccountID, &inv.Region, &inv.Status, &lastSeen,
		); err != nil {
			return nil, WrapMonitoringErr(ctx, "resolve identities by ARN batch", err)
		}
		inv.Subtype, _, _ = workloadtypes.Resolve(inv.IdentityType)
		if lastSeen.Valid {
			t := lastSeen.Time.UTC()
			inv.LastSeenAt = &t
		}
		out[accountARNKey(inv.AccountID, inv.ARN)] = inv
	}
	if err := rows.Err(); err != nil {
		return nil, WrapMonitoringErr(ctx, "resolve identities by ARN batch", err)
	}
	return out, nil
}

func buildMappedBaselinesCacheKey(resolved *scope.DataScope, events *MonitoringEvents) string {
	h := sha256.New()
	h.Write([]byte(resolved.Table("baselines")))
	h.Write([]byte{0})
	for _, a := range cleanSortedStrings(resolved.AccountIDs) {
		h.Write([]byte(a))
		h.Write([]byte{1})
	}
	h.Write([]byte{0})
	for _, r := range cleanSortedStrings(resolved.Regions) {
		h.Write([]byte(r))
		h.Write([]byte{1})
	}
	h.Write([]byte{0})
	if events != nil && events.Enabled() {
		h.Write([]byte(events.Table()))
	}
	return hex.EncodeToString(h.Sum(nil))
}
