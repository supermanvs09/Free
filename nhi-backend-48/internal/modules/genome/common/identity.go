package common

import (
	"context"
	"database/sql"
	"encoding/json"
	"fmt"
	"net/url"
	"strings"
	"time"

	"github.com/lib/pq"

	"nhi-backend-api/internal/modules/genome/workloadtypes"
	chclient "nhi-backend-api/internal/platform/clickhouse"
	"nhi-backend-api/internal/platform/scope"
)

// ---------------------------------------------------------------------------
// Discovery row → monitoring identity
// ---------------------------------------------------------------------------

func SupportedSourceTypes() []string {
	list, _ := workloadtypes.Enabled()
	return list
}

func resolveMonitoringType(identityType string) (subtype, family string, ok bool) {
	return workloadtypes.Resolve(identityType)
}

// DashboardIdentityRef is the small identity block embedded in list rows.
type DashboardIdentityRef struct {
	ID           string `json:"id"`
	SourceType   string `json:"source_type"`
	IdentityName string `json:"identity_name"`
	DisplayName  string `json:"display_name"`
}

// MonitoredIdentity is the normalized shape of one discovery row.
type MonitoredIdentity struct {
	Key            MonitoringKey
	Subtype        string
	DisplayName    string
	Status         string
	AccountID      string
	Region         string
	ServiceName    string
	ClusterName    string
	RoleARN        string
	RoleName       string
	RoleType       string
	TaskDefinition string
	InstanceID     string
	WorkloadKey    string

	DiscoveryIdentityID string
	ResourceARN         string

	ClusterARN string
	TaskGroup  string

	PrincipalARN     string
	RoleKind         string
	TaskRoleARN      string
	ExecutionRoleARN string
	ExtraKeys        []MonitoringKey
}

// Ref renders the identity as its dashboard reference.
func (i MonitoredIdentity) Ref() DashboardIdentityRef {
	return DashboardIdentityRef{
		ID:           i.Key.SourceType + ":" + i.Key.IdentityName,
		SourceType:   i.Key.SourceType,
		IdentityName: i.Key.IdentityName,
		DisplayName:  i.DisplayName,
	}
}

// EventKey returns the key log_events uses for this identity.
func (i MonitoredIdentity) EventKey() MonitoringKey {
	if i.Key.SourceType == "ECS" && i.RoleARN != "" {
		return MonitoringKey{
			SourceType:   i.Key.SourceType,
			IdentityName: i.RoleARN,
		}
	}
	return i.Key
}

// PeerKey returns the identity's peer grouping key.
func (i MonitoredIdentity) PeerKey() string {
	return strings.Join([]string{
		i.Key.SourceType,
		i.AccountID,
		i.Region,
		i.ServiceName,
		i.ClusterName,
		i.RoleType,
	}, "|")
}

// WorkloadMonitoringKey returns the shared workload key when available.
func (i MonitoredIdentity) WorkloadMonitoringKey() (MonitoringKey, bool) {
	if i.WorkloadKey == "" || i.WorkloadKey == i.Key.IdentityName {
		return MonitoringKey{}, false
	}

	return MonitoringKey{
		SourceType:   i.Key.SourceType,
		IdentityName: i.WorkloadKey,
	}, true
}

// AllKeys returns the identity key followed by its workload key and any
// observed alert/event alias keys, deduplicated.
func (i MonitoredIdentity) AllKeys() []MonitoringKey {
	seen := make(map[MonitoringKey]struct{}, 2+len(i.ExtraKeys))
	keys := make([]MonitoringKey, 0, 2+len(i.ExtraKeys))
	add := func(k MonitoringKey) {
		if k.SourceType == "" || k.IdentityName == "" {
			return
		}
		if _, dup := seen[k]; dup {
			return
		}
		seen[k] = struct{}{}
		keys = append(keys, k)
	}
	add(i.Key)
	if wk, ok := i.WorkloadMonitoringKey(); ok {
		add(wk)
	}
	for _, ek := range i.ExtraKeys {
		add(ek)
	}
	return keys
}

// NormalizeDiscoveryRow converts a discovery row; ok is false when the row
// is not a monitoring identity.
func NormalizeDiscoveryRow(row DiscoveryIdentityRow) (MonitoredIdentity, bool) {
	sub, fam, ok := resolveMonitoringType(row.IdentityType)
	if !ok {
		return MonitoredIdentity{}, false
	}
	attrs := map[string]any{}
	if len(row.TypeAttributes) > 0 {
		_ = json.Unmarshal(row.TypeAttributes, &attrs)
	}
	canonical := canonicalMonitoringARN(sub, row.ARN)
	resource := arnResourceName(canonical)

	id := MonitoredIdentity{
		Key: MonitoringKey{
			SourceType: fam,
		},
		Subtype:             sub,
		Status:              strings.TrimSpace(row.Status),
		AccountID:           strings.TrimSpace(row.AccountID),
		Region:              strings.TrimSpace(row.Region),
		DiscoveryIdentityID: strings.TrimSpace(row.ID),
		ResourceARN:         strings.TrimSpace(row.ARN),
	}
	if id.AccountID == "" {
		id.AccountID = arnField(canonical, 4)
	}
	if id.Region == "" {
		id.Region = arnField(canonical, 3)
	}
	// Runtime metadata from type_attributes (key names vary by scanner version).
	id.ClusterName = lastPathSegment(attrString(
		attrs,
		"cluster_name",
		"clusterName",
		"cluster",
		"cluster_arn",
		"clusterArn",
	))

	id.ClusterARN = attrString(
		attrs,
		"cluster_arn",
		"clusterArn",
	)

	id.TaskGroup = attrString(
		attrs,
		"group",
		"task_group",
	)

	id.ServiceName = attrString(
		attrs,
		"service_name",
		"serviceName",
		"service",
	)

	if sub == "ecs_task" {
		id.ClusterARN = strings.TrimSpace(
			attrString(
				attrs,
				"cluster_arn",
				"clusterArn",
				"cluster",
			),
		)

		id.TaskGroup = strings.TrimSpace(
			attrString(
				attrs,
				"group",
				"task_group",
				"taskGroup",
			),
		)

		id.TaskDefinition = strings.TrimSpace(
			FirstNonEmpty(
				attrString(
					attrs,
					"task_definition_arn",
					"taskDefinitionArn",
					"task_definition",
					"taskDefinition",
				),
				id.TaskDefinition,
			),
		)

		// ServiceName must contain only a real ECS service name. A
		// task-definition family must not be copied into this field.
		id.ServiceName = ""

		if strings.HasPrefix(
			id.TaskGroup,
			"service:",
		) {
			id.ServiceName = strings.TrimSpace(
				strings.TrimPrefix(
					id.TaskGroup,
					"service:",
				),
			)
		} else {
			id.ServiceName = strings.TrimSpace(
				attrString(
					attrs,
					"service_name",
					"serviceName",
					"ecs_service_name",
					"ecsServiceName",
				),
			)
		}
	}

	if roleARN := attrString(
		attrs,
		"bound_role_arn",
		"role_arn",
		"roleArn",
		"task_role_arn",
		"taskRoleArn",
		"execution_role_arn",
		"executionRoleArn",
		"iam_role_arn",
		"service_role_arn",
		"serviceRoleArn",
		"service_role",
		"execution_role",
		"role",
		"instance_profile_role_arn",
		"job_role_arn",
	); roleARN != "" {
		id.RoleARN = strings.TrimSpace(roleARN)
		id.RoleName = arnResourceName(
			id.RoleARN,
		)
	}

	if sub == "ec2_instance" {
		id.RoleType = "EC2_INSTANCE_PROFILE"

		if id.InstanceID == "" {
			id.InstanceID = resource
		}
	} else {
		id.RoleType = attrString(
			attrs,
			"role_type",
			"roleType",
		)
	}

	// Generic service-name fallback is not valid for ECS. ECS service
	// membership comes only from group=service:* or an explicit service field.
	if sub != "ecs_task" &&
		id.ServiceName == "" {
		id.ServiceName = serverlessName(
			sub,
			attrs,
			resource,
		)
	}

	if canonical != "" {
		id.Key.IdentityName = canonical
	} else {
		id.Key.IdentityName = strings.Join(
			[]string{
				strings.ToLower(fam),
				id.AccountID,
				id.Region,
				sub,
				dashed(
					FirstNonEmpty(
						row.Name,
						id.ServiceName,
					),
				),
			},
			":",
		)
	}

	id.DisplayName = FirstNonEmpty(
		row.Name,
		resource,
		id.Key.IdentityName,
	)

	id.WorkloadKey = workloadKeyFor(
		id,
		sub,
		resource,
	)

	return id, true
}

func canonicalMonitoringARN(sub, arn string) string {
	arn = strings.TrimSpace(arn)
	parts := arnParts(arn)
	if parts == nil {
		return arn
	}

	prefix := strings.Join(parts[:5], ":")
	resource := parts[5]
	segments := strings.Split(resource, ":")

	switch sub {
	case "lambda_function":
		if len(segments) >= 2 && segments[0] == "function" {
			return prefix + ":function:" + segments[1]
		}
	case "step_function":
		if len(segments) >= 2 &&
			(segments[0] == "execution" ||
				segments[0] == "express" ||
				segments[0] == "stateMachine") {
			return prefix + ":stateMachine:" + segments[1]
		}
	}

	return arn
}

func serverlessName(sub string, attrs map[string]any, resource string) string {
	switch sub {
	case "lambda_function":
		return FirstNonEmpty(attrString(attrs, "function_name", "functionName"), resource)
	case "step_function":
		return FirstNonEmpty(attrString(attrs, "state_machine_name", "stateMachineName"), resource)
	case "glue_job", "glue_crawler":
		return FirstNonEmpty(attrString(attrs, "job_name", "jobName", "crawler_name", "crawlerName"), resource)
	case "ecs_task":
		return FirstNonEmpty(attrString(attrs, "group", "task_group"), lastPathSegment(attrString(attrs, "task_definition_family")))
	}
	return FirstNonEmpty(attrString(attrs, "name", "resource_name"), resource)
}

func normalizeECSGroup(
	value string,
) (
	mode string,
	name string,
) {
	value = strings.TrimSpace(value)

	switch {
	case strings.HasPrefix(value, "service:"):
		return "service",
			strings.TrimSpace(
				strings.TrimPrefix(
					value,
					"service:",
				),
			)

	case strings.HasPrefix(value, "family:"):
		return "standalone",
			strings.TrimSpace(
				strings.TrimPrefix(
					value,
					"family:",
				),
			)

	default:
		return "standalone", value
	}
}

// workloadKeyFor derives the shared workload key. The identity key is
// always tried first, so a mismatch only disables the shared-profile
// fallback.
func workloadKeyFor(
	id MonitoredIdentity,
	subtype string,
	resource string,
) string {
	accountID := id.AccountID
	region := id.Region

	name := dashed(
		FirstNonEmpty(
			id.ServiceName,
			resource,
			id.DisplayName,
		),
	)

	switch subtype {
	case "ecs_task":
		family := lastPathSegment(
			id.TaskDefinition,
		)

		if revisionIndex := strings.LastIndexByte(
			family,
			':',
		); revisionIndex > 0 {
			family = family[:revisionIndex]
		}

		_, groupName := normalizeECSGroup(
			FirstNonEmpty(
				id.TaskGroup,
				id.ServiceName,
			),
		)

		return strings.Join(
			[]string{
				"ecs",
				accountID,
				region,
				dashed(id.ClusterName),
				dashed(
					FirstNonEmpty(
						groupName,
						id.ServiceName,
						family,
					),
				),
				dashed(family),
			},
			":",
		)

	case "lambda_function":
		return strings.Join(
			[]string{
				"lambda",
				accountID,
				region,
				name,
			},
			":",
		)

	case "step_function":
		return strings.Join(
			[]string{
				"step_functions",
				accountID,
				region,
				name,
			},
			":",
		)

	case "ec2_instance":
		roleName := dashed(
			FirstNonEmpty(
				id.RoleName,
				id.InstanceID,
				resource,
			),
		)

		return strings.Join(
			[]string{
				"ec2",
				accountID,
				region,
				roleName,
				roleName,
			},
			":",
		)

	case "glue_job", "glue_crawler":
		return strings.Join(
			[]string{
				"glue",
				accountID,
				region,
				name,
			},
			":",
		)

	case "eventbridge_rule",
		"eventbridge_target",
		"eventbridge_pipe",
		"eventbridge_scheduler":
		return strings.Join(
			[]string{
				"eventbridge",
				accountID,
				region,
				"eventbridge_scheduler",
				name,
			},
			":",
		)

	case "ssm_managed_node", "ssm_automation":
		ssmName := dashed(
			FirstNonEmpty(
				id.ServiceName,
				id.InstanceID,
				resource,
			),
		)

		return strings.Join(
			[]string{
				"ssm",
				accountID,
				region,
				ssmName,
			},
			":",
		)

	case "codebuild_project":
		return strings.Join(
			[]string{
				"codebuild",
				accountID,
				region,
				"codebuild_project",
				name,
			},
			":",
		)

	case "codedeploy_application",
		"codedeploy_deployment_group",
		"codedeploy_service_role":
		return strings.Join(
			[]string{
				"codedeploy",
				accountID,
				region,
				name,
			},
			":",
		)

	case "codepipeline":
		return strings.Join(
			[]string{
				"codepipeline",
				accountID,
				region,
				"codepipeline",
				name,
			},
			":",
		)

	case "cloudformation_stack",
		"cloudformation_stack_role",
		"cloudformation_stackset":
		return strings.Join(
			[]string{
				"cloudformation",
				accountID,
				region,
				name,
			},
			":",
		)

	case "batch_job",
		"batch_job_definition",
		"batch_job_queue",
		"batch_compute_environment":
		return strings.Join(
			[]string{
				"batch",
				accountID,
				region,
				name,
			},
			":",
		)

	case "amplify_app",
		"amplify_branch",
		"amplify_backend_environment":
		return strings.Join(
			[]string{
				"amplify",
				accountID,
				region,
				name,
			},
			":",
		)

	case "iam_role",
		"iam_user",
		"iam_user_service_account",
		"iam_access_key",
		"iam_roles_anywhere_session",
		"saas_vendor_role":
		principalName := dashed(
			FirstNonEmpty(
				id.RoleName,
				id.ServiceName,
				resource,
			),
		)

		return strings.Join(
			[]string{
				"iam",
				accountID,
				"global",
				subtype,
				principalName,
			},
			":",
		)
	}

	return strings.Join(
		[]string{
			strings.ToLower(
				id.Key.SourceType,
			),
			accountID,
			region,
			subtype,
			name,
		},
		":",
	)
}

// ---- small helpers ----------------------------------------------------------

func attrString(attrs map[string]any, keys ...string) string {
	for _, k := range keys {
		switch v := attrs[k].(type) {
		case string:
			if s := strings.TrimSpace(v); s != "" {
				return s
			}
		case float64, bool:
			b, _ := json.Marshal(v)
			return string(b)
		}
	}
	return ""
}

func arnParts(arn string) []string {
	if !strings.HasPrefix(arn, "arn:") {
		return nil
	}
	p := strings.SplitN(arn, ":", 6)
	if len(p) < 6 {
		return nil
	}
	return p
}

func arnField(arn string, i int) string {
	if p := arnParts(arn); p != nil {
		return p[i]
	}
	return ""
}

// arnResourceName returns the meaningful last part of an ARN:
// "function:name" → name, "task/cluster/id" → id, "role/path/name" → name.
func arnResourceName(arn string) string {
	p := arnParts(arn)
	if p == nil {
		return ""
	}
	res := p[5]
	if i := strings.LastIndexByte(res, ':'); i >= 0 && isAllDigits(res[i+1:]) {
		res = res[:i] // drop a trailing numeric revision such as ":42"
	}
	if i := strings.LastIndexByte(res, '/'); i >= 0 {
		return res[i+1:]
	}
	if i := strings.LastIndexByte(res, ':'); i >= 0 {
		return res[i+1:]
	}
	return res
}

func isAllDigits(s string) bool {
	if s == "" {
		return false
	}
	for _, r := range s {
		if r < '0' || r > '9' {
			return false
		}
	}
	return true
}

func lastPathSegment(s string) string {
	s = strings.TrimSpace(s)
	if i := strings.LastIndexByte(s, '/'); i >= 0 {
		return s[i+1:]
	}
	return s
}

func dashed(s string) string {
	if s = strings.TrimSpace(s); s == "" {
		return "-"
	}
	return s
}

// FirstNonEmpty returns the first non-blank value.
func FirstNonEmpty(values ...string) string {
	for _, v := range values {
		if s := strings.TrimSpace(v); s != "" {
			return s
		}
	}
	return ""
}

func IntPtr(v int) *int           { return &v }
func FloatPtr(v float64) *float64 { return &v }
func Round1(v float64) float64    { return float64(int(v*10+0.5)) / 10 }

// OptionalString returns nil for "" so optional attributes serialize as null.
func OptionalString(s string) *string {
	if strings.TrimSpace(s) == "" {
		return nil
	}
	return &s
}

// ---------------------------------------------------------------------------
// Discovery read (PostgreSQL identities table)
// ---------------------------------------------------------------------------

// DiscoveryIdentityRow is one latest discovery snapshot (raw, not normalized).
type DiscoveryIdentityRow struct {
	ID             string
	ARN            string
	Name           string
	IdentityType   string
	AccountID      string
	Region         string
	Status         string
	TypeAttributes []byte
	LastSeenAt     *time.Time
}

// LatestIdentities returns the latest non-deleted discovery snapshot per
// (identity_type, arn, account_id) inside the scope's accounts/regions.
// Unlike the inventory endpoints it is not pinned to one scan_id: the
// monitoring pipeline keys its tables by stable resource, not by scan.
func LatestIdentities(ctx context.Context, resolved *scope.DataScope) ([]DiscoveryIdentityRow, error) {
	q := `WITH ranked AS (
	SELECT id::text AS id, arn, name, identity_type, account_id, COALESCE(region, '') AS region, status, type_attributes, last_seen_at,
	       ROW_NUMBER() OVER (PARTITION BY identity_type, arn, account_id
	                          ORDER BY last_seen_at DESC NULLS LAST, updated_at DESC NULLS LAST, created_at DESC NULLS LAST, id DESC) AS row_rank
	FROM ` + resolved.Table("identities") + `
	WHERE deleted_at IS NULL
	  AND account_id = ANY($1::text[])
	  AND COALESCE(region, '') = ANY($2::text[])
)
SELECT id, arn, name, identity_type, account_id, region, status, type_attributes, last_seen_at
FROM ranked WHERE row_rank = 1`
	rows, err := resolved.DB.QueryContext(ctx, q, pq.Array(resolved.AccountIDs), pq.Array(resolved.Regions))
	if err != nil {
		return nil, WrapMonitoringErr(ctx, "latest identities", err)
	}
	defer rows.Close()
	var out []DiscoveryIdentityRow
	for rows.Next() {
		var row DiscoveryIdentityRow
		var arn, name, typ, account, status sql.NullString
		var attrs []byte
		var lastSeen sql.NullTime
		if err := rows.Scan(&row.ID, &arn, &name, &typ, &account, &row.Region, &status, &attrs, &lastSeen); err != nil {
			return nil, WrapMonitoringErr(ctx, "latest identities", err)
		}
		row.ARN, row.Name, row.IdentityType, row.AccountID, row.Status = arn.String, name.String, typ.String, account.String, status.String
		row.TypeAttributes = attrs
		if lastSeen.Valid {
			t := lastSeen.Time.UTC()
			row.LastSeenAt = &t
		}
		out = append(out, row)
	}
	return out, WrapMonitoringErr(ctx, "latest identities", rows.Err())
}

// ---------------------------------------------------------------------------
// Identity lookup: {source_type}/{identity_name} → one monitored identity
// ---------------------------------------------------------------------------

// ErrIdentityNotFound reports an unknown (source_type, identity_name) inside
// the caller's scope; handlers answer 404 IDENTITY_NOT_FOUND.
var ErrIdentityNotFound = fmt.Errorf("identity not found")

// ErrNotImplemented is returned for actions the current pipeline cannot
// perform (e.g. containment freeze); the handler maps it to 501 NOT_IMPLEMENTED.
var ErrNotImplemented = fmt.Errorf("containment actions are not available: the current pipeline has no containment audit log or worker")

// ResolvedIdentity is the lookup result: the tenant scope the identity was
// found in and its normalized form.
type ResolvedIdentity struct {
	Scope    *scope.DataScope
	Identity MonitoredIdentity
}

// MonitoredIdentityLookup resolves Genome identities inside the caller's
// tenant scope via the cached 3-step pipeline (baselines -> ClickHouse
// GenomeWorkloadFacts -> batched ecs_task_registry / identities).
type MonitoredIdentityLookup struct {
	resolver ScopeResolver
	events   *MonitoringEvents
}

// NewMonitoredIdentityLookup wires the lookup (pass the shared scope.Resolver).
func NewMonitoredIdentityLookup(resolver ScopeResolver) *MonitoredIdentityLookup {
	return &MonitoredIdentityLookup{resolver: resolver}
}

// NewMonitoredIdentityLookupWithEvents wires the lookup with an explicit
// ClickHouse MonitoringEvents handle.
func NewMonitoredIdentityLookupWithEvents(resolver ScopeResolver, events *MonitoringEvents) *MonitoredIdentityLookup {
	return &MonitoredIdentityLookup{resolver: resolver, events: events}
}

// Scope resolves only the caller's tenant DataScope without reading identities
// or baselines (used by endpoints that look up an alert by primary key).
func (l *MonitoredIdentityLookup) Scope(
	ctx context.Context,
	userID string,
	tenantID string,
	dbName string,
) (*scope.DataScope, error) {
	sc, err := l.resolver.Resolve(ctx, userID, tenantID, dbName)
	if err != nil {
		return nil, &StoreUnavailableError{Op: "resolve tenant scope", Err: err}
	}
	return sc, nil
}

// MappedFleet returns the caller's tenant scope and the cached 3-step mapped
// baseline identities.
func (l *MonitoredIdentityLookup) MappedFleet(
	ctx context.Context,
	userID string,
	tenantID string,
	dbName string,
) (*scope.DataScope, []MappedBaselineIdentity, error) {
	sc, err := l.Scope(ctx, userID, tenantID, dbName)
	if err != nil {
		return nil, nil, err
	}
	ev := l.events
	if ev == nil {
		ev = DefaultMonitoringEvents()
	}
	mapped, err := MappedBaselines(ctx, sc, ev)
	if err != nil {
		return nil, nil, &StoreUnavailableError{Op: "read mapped baselines", Err: err}
	}
	return sc, mapped, nil
}

// ResolveMapped resolves one {source_type}/{identity_name} path against the
// cached 3-step mapped baseline identities.
func (l *MonitoredIdentityLookup) ResolveMapped(
	ctx context.Context,
	userID string,
	tenantID string,
	dbName string,
	sourceType string,
	identityName string,
) (*scope.DataScope, MappedBaselineIdentity, error) {
	sc, mapped, err := l.MappedFleet(ctx, userID, tenantID, dbName)
	if err != nil {
		return nil, MappedBaselineIdentity{}, err
	}
	item, ok := ResolveMappedIdentity(mapped, sourceType, identityName)
	if !ok {
		return nil, MappedBaselineIdentity{}, ErrIdentityNotFound
	}
	return sc, item, nil
}

// Resolve finds the identity via the 3-step mapped baseline pipeline.
func (l *MonitoredIdentityLookup) Resolve(
	ctx context.Context,
	userID string,
	tenantID string,
	dbName string,
	sourceType string,
	identityName string,
) (ResolvedIdentity, error) {
	sc, item, err := l.ResolveMapped(ctx, userID, tenantID, dbName, sourceType, identityName)
	if err != nil {
		return ResolvedIdentity{}, err
	}
	return ResolvedIdentity{
		Scope:    sc,
		Identity: item.ToMonitoredIdentity(),
	}, nil
}

func ecsCredentialRoleKind(
	bindingType string,
) (string, bool) {
	switch strings.ToLower(
		strings.TrimSpace(bindingType),
	) {
	case "task_role":
		return "task", true

	case "execution_role":
		return "execution", true

	default:
		return "", false
	}
}

// normalizeECSGroup separates the ECS workload mode from its stable name.
//
// Examples:
//
//	service:nhi-opentelemetry-service
//		-> service, nhi-opentelemetry-service
//
//	family:nhi-opentelemetry-task
//		-> standalone, nhi-opentelemetry-task

// ecsRoleWorkloadKey creates the exact normalized monitoring key used by
// baselines, baseline_versions, daily_stats, alerts, and risk-score tables.
//
// Service-based format:
//
//	ecs:<account>:<region>:<cluster-arn>:<service-name>:
//	<role-arn>:<task|execution>
//
// Standalone-task format:
//
//	ecs:<account>:<region>:<cluster-arn>:standalone:<family>:
//	<role-arn>:<task|execution>
func ecsRoleWorkloadKey(
	identity MonitoredIdentity,
	roleARN string,
	roleKind string,
) string {
	accountID := strings.TrimSpace(
		identity.AccountID,
	)

	region := strings.TrimSpace(
		identity.Region,
	)

	clusterARN := strings.TrimSpace(
		identity.ClusterARN,
	)

	roleARN = strings.TrimSpace(roleARN)

	roleKind = strings.ToLower(
		strings.TrimSpace(roleKind),
	)

	if accountID == "" ||
		region == "" ||
		clusterARN == "" ||
		roleARN == "" {
		return ""
	}

	if roleKind != "task" &&
		roleKind != "execution" {
		return ""
	}

	taskGroup := strings.TrimSpace(
		identity.TaskGroup,
	)

	serviceName := strings.TrimSpace(
		identity.ServiceName,
	)

	mode := "standalone"
	workloadName := ""

	switch {
	case strings.HasPrefix(
		taskGroup,
		"service:",
	):
		mode = "service"

		workloadName = strings.TrimSpace(
			strings.TrimPrefix(
				taskGroup,
				"service:",
			),
		)

	case serviceName != "":
		mode = "service"
		workloadName = serviceName

	case strings.HasPrefix(
		taskGroup,
		"family:",
	):
		workloadName = strings.TrimSpace(
			strings.TrimPrefix(
				taskGroup,
				"family:",
			),
		)

	default:
		workloadName = taskGroup
	}

	family := lastPathSegment(
		identity.TaskDefinition,
	)

	if revisionIndex := strings.LastIndexByte(
		family,
		':',
	); revisionIndex > 0 {
		family = family[:revisionIndex]
	}

	parts := []string{
		"ecs",
		accountID,
		region,
		clusterARN,
	}

	if mode == "service" {
		name := strings.TrimSpace(
			FirstNonEmpty(
				workloadName,
				serviceName,
			),
		)

		if name == "" {
			return ""
		}

		parts = append(
			parts,
			dashed(name),
		)
	} else {
		name := strings.TrimSpace(
			FirstNonEmpty(
				workloadName,
				family,
				identity.DisplayName,
			),
		)

		if name == "" {
			return ""
		}

		parts = append(
			parts,
			"standalone",
			dashed(name),
		)
	}

	parts = append(
		parts,
		roleARN,
		roleKind,
	)

	return strings.Join(parts, ":")
}

// ExpandCredentialIdentities converts one normalized discovery identity into
// the monitored principals represented by identity_credentials.
//
// An ECS task can produce two independently monitored principals:
//
//   - ECS task role
//   - ECS execution role
//
// Both principals retain the same DiscoveryIdentityID and ResourceARN, so the
// frontend can open either role's parent ECS resource in inventory.
func ExpandCredentialIdentities(
	base MonitoredIdentity,
	credentials []IdentityCredentialRow,
) []MonitoredIdentity {
	if base.Subtype != "ecs_task" {
		return []MonitoredIdentity{
			base,
		}
	}

	identities := make(
		[]MonitoredIdentity,
		0,
		2,
	)

	seen := make(
		map[MonitoringKey]struct{},
		2,
	)

	for _, credential := range credentials {
		roleKind, supported :=
			ecsCredentialRoleKind(
				credential.BindingType,
			)
		if !supported {
			continue
		}

		credentialARN := strings.TrimSpace(
			credential.CredentialARN,
		)

		if !strings.HasPrefix(
			credentialARN,
			"arn:aws:iam::",
		) {
			continue
		}

		workloadKey := ecsRoleWorkloadKey(
			base,
			credentialARN,
			roleKind,
		)
		if workloadKey == "" {
			continue
		}

		// Copying the base preserves the parent inventory information:
		//
		// base.DiscoveryIdentityID -> identities.id
		// base.ResourceARN         -> identities.arn
		identity := base

		identity.Key = MonitoringKey{
			SourceType:   "ECS",
			IdentityName: credentialARN,
		}

		identity.PrincipalARN = credentialARN
		identity.RoleARN = credentialARN
		identity.RoleName = arnResourceName(
			credentialARN,
		)
		identity.RoleKind = roleKind
		identity.WorkloadKey = workloadKey

		switch roleKind {
		case "task":
			identity.TaskRoleARN =
				credentialARN

			identity.ExecutionRoleARN = ""

			identity.RoleType =
				"ECS_TASK_ROLE"

			identity.DisplayName =
				strings.TrimSpace(
					FirstNonEmpty(
						base.ServiceName,
						base.DisplayName,
					) + " task role",
				)

		case "execution":
			identity.ExecutionRoleARN =
				credentialARN

			identity.TaskRoleARN = ""

			identity.RoleType =
				"ECS_EXECUTION_ROLE"

			identity.DisplayName =
				strings.TrimSpace(
					FirstNonEmpty(
						base.ServiceName,
						base.DisplayName,
					) + " execution role",
				)
		}

		key := normalizeMonitoringKey(
			identity.Key,
		)

		if key.SourceType == "" ||
			key.IdentityName == "" {
			continue
		}

		identity.Key = key

		if _, duplicate := seen[key]; duplicate {
			continue
		}

		seen[key] = struct{}{}

		identities = append(
			identities,
			identity,
		)
	}

	// Preserve the discovery identity when credentials have not yet been
	// populated. This keeps the workload visible as still learning instead of
	// removing it from the fleet.
	if len(identities) == 0 {
		return []MonitoredIdentity{
			base,
		}
	}

	return identities
}

// Fleet returns the caller's tenant scope and every mapped baseline identity
// in it via the cached 3-step pipeline (baselines -> ClickHouse -> identities).
func (l *MonitoredIdentityLookup) Fleet(
	ctx context.Context,
	userID string,
	tenantID string,
	dbName string,
) (
	*scope.DataScope,
	[]MonitoredIdentity,
	error,
) {
	sc, mapped, err := l.MappedFleet(ctx, userID, tenantID, dbName)
	if err != nil {
		return nil, nil, err
	}
	fleet := make([]MonitoredIdentity, 0, len(mapped))
	for _, m := range mapped {
		fleet = append(fleet, m.ToMonitoredIdentity())
	}
	return sc, fleet, nil
}

// FleetWithDiscovery is Fleet that also returns the raw discovery rows the
// fleet was built from, for callers that need their attributes without
// reading the identities table a second time.
func (l *MonitoredIdentityLookup) FleetWithDiscovery(
	ctx context.Context,
	userID string,
	tenantID string,
	dbName string,
) (
	*scope.DataScope,
	[]MonitoredIdentity,
	[]DiscoveryIdentityRow,
	error,
) {
	resolvedScope, err := l.resolver.Resolve(
		ctx,
		userID,
		tenantID,
		dbName,
	)
	if err != nil {
		return nil, nil, nil, &StoreUnavailableError{
			Op:  "resolve tenant scope",
			Err: err,
		}
	}

	rows, err := LatestIdentities(
		ctx,
		resolvedScope,
	)
	if err != nil {
		return nil, nil, nil, &StoreUnavailableError{
			Op:  "read discovery identities",
			Err: err,
		}
	}

	identityIDs := uniqueDiscoveryIdentityIDs(
		rows,
	)

	credentialsByIdentity, err := IdentityCredentials(
		ctx,
		resolvedScope,
		identityIDs,
	)
	if err != nil {
		return nil, nil, nil, &StoreUnavailableError{
			Op:  "read identity credentials",
			Err: err,
		}
	}

	fleet := make(
		[]MonitoredIdentity,
		0,
		len(rows),
	)

	index := make(
		map[MonitoringKey]int,
		len(rows),
	)

	seen := make(
		map[MonitoringKey]*DiscoveryIdentityRow,
		len(rows),
	)

	for rowIndex := range rows {
		row := rows[rowIndex]

		baseIdentity, ok := NormalizeDiscoveryRow(
			row,
		)
		if !ok {
			continue
		}

		identityID := strings.TrimSpace(
			row.ID,
		)

		credentials :=
			credentialsByIdentity[identityID]

		identities := ExpandCredentialIdentities(
			baseIdentity,
			credentials,
		)

		for _, identity := range identities {
			key := normalizeMonitoringKey(
				identity.Key,
			)

			if key.SourceType == "" ||
				key.IdentityName == "" {
				continue
			}

			identity.Key = key

			existingIndex, duplicate :=
				index[key]

			if duplicate {
				if newerSnapshot(
					row,
					seen[key],
				) {
					fleet[existingIndex] =
						identity

					seen[key] =
						&rows[rowIndex]
				}

				continue
			}

			index[key] = len(fleet)
			seen[key] = &rows[rowIndex]

			fleet = append(
				fleet,
				identity,
			)
		}
	}

	return resolvedScope, fleet, rows, nil
}
func uniqueDiscoveryIdentityIDs(
	rows []DiscoveryIdentityRow,
) []string {
	identityIDs := make(
		[]string,
		0,
		len(rows),
	)

	seen := make(
		map[string]struct{},
		len(rows),
	)

	for _, row := range rows {
		identityID := strings.TrimSpace(
			row.ID,
		)

		if identityID == "" {
			continue
		}

		if _, duplicate :=
			seen[identityID]; duplicate {
			continue
		}

		seen[identityID] = struct{}{}

		identityIDs = append(
			identityIDs,
			identityID,
		)
	}

	return identityIDs
}

func normalizeMonitoringKey(
	key MonitoringKey,
) MonitoringKey {
	return MonitoringKey{
		SourceType: strings.ToUpper(
			strings.TrimSpace(
				key.SourceType,
			),
		),
		IdentityName: strings.TrimSpace(
			key.IdentityName,
		),
	}
}

// newerSnapshot reports whether candidate was seen more recently than current.
func newerSnapshot(candidate DiscoveryIdentityRow, current *DiscoveryIdentityRow) bool {
	if current == nil || current.LastSeenAt == nil {
		return candidate.LastSeenAt != nil
	}
	return candidate.LastSeenAt != nil && candidate.LastSeenAt.After(*current.LastSeenAt)
}

// IdentityLinks are the relative paths of the identity's sub-resources.
type IdentityLinks struct {
	Activity string `json:"activity"`
	Genome   string `json:"genome"`
	Baseline string `json:"baseline"`
	Timeline string `json:"timeline"`
}

// IdentityLinksFor builds the links for one identity (identity_name is
// path-escaped, since it may be an ARN).
func IdentityLinksFor(sourceType, identityName string) IdentityLinks {
	base := "/api/v1/genome/identities/" + url.PathEscape(sourceType) + "/" + url.PathEscape(identityName)
	return IdentityLinks{Activity: base + "/activity", Genome: base + "/genome", Baseline: base + "/baseline", Timeline: base + "/timeline"}
}

// ---------------------------------------------------------------------------
// Identity index: lookups by identity key with workload-key fallback
// ---------------------------------------------------------------------------

// IdentityIndex indexes a fleet of monitored identities by their identity
// key and (as a fallback) their shared workload key.
type IdentityIndex struct {
	IDs          []MonitoredIdentity
	byAccountKey map[ScopedMonitoringKey]int
	byKey        map[MonitoringKey]int
	byWorkload   map[MonitoringKey]int // first identity sharing the workload key
}

// NewIdentityIndex builds the index over ids, indexing every identity's
// canonical key, workload key, and observed alert/event alias keys.
func NewIdentityIndex(ids []MonitoredIdentity) *IdentityIndex {
	set := &IdentityIndex{
		IDs:          ids,
		byAccountKey: map[ScopedMonitoringKey]int{},
		byKey:        map[MonitoringKey]int{},
		byWorkload:   map[MonitoringKey]int{},
	}
	for i, id := range ids {
		if _, dup := set.byKey[id.Key]; !dup {
			set.byKey[id.Key] = i
		}
		if id.AccountID != "" {
			sk := ScopedMonitoringKey{AccountID: id.AccountID, SourceType: id.Key.SourceType, IdentityName: id.Key.IdentityName}
			if _, dup := set.byAccountKey[sk]; !dup {
				set.byAccountKey[sk] = i
			}
		}
		for _, k := range id.AllKeys() {
			if id.AccountID != "" {
				sk := ScopedMonitoringKey{AccountID: id.AccountID, SourceType: k.SourceType, IdentityName: k.IdentityName}
				if _, dup := set.byAccountKey[sk]; !dup {
					set.byAccountKey[sk] = i
				}
			}
			if k == id.Key {
				continue
			}
			if _, dup := set.byWorkload[k]; !dup {
				set.byWorkload[k] = i
			}
		}
	}
	return set
}

// IndexOfAccount resolves an account-scoped monitoring key first. When
// accountID is non-empty, an account-agnostic fallback only matches synthetic
// entries whose own AccountID is empty (preventing cross-account matches).
func (s *IdentityIndex) IndexOfAccount(accountID string, k MonitoringKey) (int, bool) {
	if s == nil {
		return 0, false
	}
	acct := strings.TrimSpace(accountID)
	if acct != "" {
		sk := ScopedMonitoringKey{AccountID: acct, SourceType: k.SourceType, IdentityName: k.IdentityName}
		if i, ok := s.byAccountKey[sk]; ok {
			return i, true
		}
		if i, ok := s.IndexOf(k); ok && strings.TrimSpace(s.IDs[i].AccountID) == "" {
			return i, true
		}
		return 0, false
	}
	return s.IndexOf(k)
}

// LookupKeys returns every key worth querying: identity keys plus workload
// keys (the pipeline may store a shared profile under the workload key).
func (s *IdentityIndex) LookupKeys() []MonitoringKey {
	out := make([]MonitoringKey, 0, len(s.byKey)+len(s.byWorkload))
	seen := map[MonitoringKey]struct{}{}
	for _, id := range s.IDs {
		for _, k := range id.AllKeys() {
			if _, ok := seen[k]; !ok {
				seen[k] = struct{}{}
				out = append(out, k)
			}
		}
	}
	return out
}

// IndexOf resolves a monitoring key (identity key first, then workload key).
func (s *IdentityIndex) IndexOf(k MonitoringKey) (int, bool) {
	if i, ok := s.byKey[k]; ok {
		return i, true
	}
	if i, ok := s.byWorkload[k]; ok {
		return i, true
	}
	return 0, false
}

// CompareDesc orders two optional values descending with nulls last; cmp
// compares the two present values ascending.
func CompareDesc(aPresent, bPresent bool, cmp func() int) int {
	switch {
	case aPresent && bPresent:
		return -cmp()
	case aPresent:
		return -1
	case bPresent:
		return 1
	}
	return 0
}

// ---------------------------------------------------------------------------
// Event formatting shared by the identity activity/genome and anomaly
// endpoints
// ---------------------------------------------------------------------------

// APIOperation is the formula event_source + ':' + event_name, with the
// CloudTrail ".amazonaws.com" host suffix of event_source removed
// ("dynamodb:Query").
func APIOperation(eventSource, eventName string) string {
	return strings.TrimSuffix(strings.TrimSpace(eventSource), ".amazonaws.com") + ":" + strings.TrimSpace(eventName)
}

// SplitResourceARNs splits the comma-joined log_events.resource_arns,
// dropping blanks.
func SplitResourceARNs(joined string) []string {
	var out []string
	for _, part := range strings.Split(joined, ",") {
		if p := strings.TrimSpace(part); p != "" {
			out = append(out, p)
		}
	}
	return out
}

// FirstResourceARN is the first ARN the event touched ("" when the event has
// none).
func FirstResourceARN(joined string) string {
	if arns := SplitResourceARNs(joined); len(arns) > 0 {
		return arns[0]
	}
	return ""
}

// FingerprintDimensions are the dimensions_json keys the API may parse for
// the behavioural fingerprint, including the ECS- and Step
// Functions-specific ones; keys absent from an identity's events simply
// yield no points.
var FingerprintDimensions = []string{
	"api_operation", "api_service", "region", "read_write", "result", "resource_type", "resource_pattern",
	"source_network_class", "user_agent_family", "hour_of_week_utc", "timing",
	"cluster_name", "launch_type", "task_definition_family", // ECS
	"state_machine_name", "execution_status", // Step Functions
}

// ---------------------------------------------------------------------------
// Baselines: the identities NHI Genome watches
// ---------------------------------------------------------------------------

// BaselineRow is one row of the pipeline's baselines table: one identity NHI
// Genome watches. Key.IdentityName is the baseline key, which is the
// workload_key of the identity's log_events rows (chclient.IdentityEquals).
type BaselineRow struct {
	AccountID     string
	Key           MonitoringKey // (source_type, identity_name) as the pipeline stores it
	Status        string
	BuiltDays     int
	RequiredDays  int
	DaysRemaining int
	FirstSeenDate *time.Time // DATE column
	ActiveSince   *time.Time
	UpdatedAt     *time.Time
}

// Baselines returns every baselines row of the caller's accounts, restricted
// to families when it is non-nil. Rows without an account (legacy rows the
// pipeline could not attribute) are never returned.
func Baselines(ctx context.Context, resolved *scope.DataScope, families []string) ([]BaselineRow, error) {
	out := []BaselineRow{}
	if len(resolved.AccountIDs) == 0 {
		return out, nil
	}
	q := `SELECT b.account_id, b.source_type, b.identity_name, b.status, b.built_days, b.required_days,
	             b.days_remaining, b.first_seen_date, b.active_since, b.updated_at
	      FROM ` + resolved.Table("baselines") + ` AS b
	      WHERE b.account_id = ANY($1::text[])`
	args := []any{pq.Array(resolved.AccountIDs)}
	if families != nil {
		q += ` AND b.source_type = ANY($2::text[])`
		args = append(args, pq.Array(families))
	}
	rows, err := resolved.DB.QueryContext(ctx, q, args...)
	if err != nil {
		return nil, WrapMonitoringErr(ctx, "baselines", err)
	}
	defer rows.Close()
	for rows.Next() {
		var (
			row                        BaselineRow
			firstSeen, active, updated sql.NullTime
		)
		if err := rows.Scan(&row.AccountID, &row.Key.SourceType, &row.Key.IdentityName, &row.Status,
			&row.BuiltDays, &row.RequiredDays, &row.DaysRemaining, &firstSeen, &active, &updated); err != nil {
			return nil, WrapMonitoringErr(ctx, "baselines", err)
		}
		row.FirstSeenDate, row.ActiveSince, row.UpdatedAt = utcNullTime(firstSeen), utcNullTime(active), utcNullTime(updated)
		out = append(out, row)
	}
	return out, WrapMonitoringErr(ctx, "baselines", rows.Err())
}

func utcNullTime(v sql.NullTime) *time.Time {
	if !v.Valid {
		return nil
	}
	t := v.Time.UTC()
	return &t
}

// BaselineEventKeys are the names a baseline's log_events rows can carry
// (as workload_key or identity_name), the baseline key first: the key
// itself, the resource ARN a serverless key names (workloadtypes.ServerlessARN,
// in partition) and extra names (the ARNs of the identity's discovery
// resources), unique.
func BaselineEventKeys(key MonitoringKey, partition string, extra ...string) []MonitoringKey {
	out := []MonitoringKey{key}
	seen := map[MonitoringKey]struct{}{key: {}}
	add := func(name string) {
		k := MonitoringKey{SourceType: key.SourceType, IdentityName: name}
		if _, dup := seen[k]; dup || name == "" {
			return
		}
		seen[k] = struct{}{}
		out = append(out, k)
	}
	if arn, ok := workloadtypes.ServerlessARN(key.SourceType, key.IdentityName, partition); ok {
		add(arn)
	}
	for _, name := range extra {
		add(name)
	}
	return out
}

// MergedFacts combines the log_events facts of a baseline's event keys
// (BaselineEventKeys): the labels of the first key that has events, the
// latest last_seen and every event identity name. ok is false when no key
// has events.
func MergedFacts(eventKeys []MonitoringKey, facts map[MonitoringKey]chclient.WorkloadFacts) (chclient.WorkloadFacts, bool) {
	var (
		out   chclient.WorkloadFacts
		found bool
	)
	seen := map[string]struct{}{}
	for _, k := range eventKeys {
		f, ok := facts[k]
		if !ok {
			continue
		}
		if !found {
			out = f
			out.IdentityNames = nil
			found = true
		} else if f.LastSeen != nil && (out.LastSeen == nil || f.LastSeen.After(*out.LastSeen)) {
			out.LastSeen = f.LastSeen
		}
		for _, name := range f.IdentityNames {
			if _, dup := seen[name]; !dup {
				seen[name] = struct{}{}
				out.IdentityNames = append(out.IdentityNames, name)
			}
		}
	}
	return out, found
}

// BaselineAlertKeys are the keys the alerts and identity_risk_scores rows of
// a baseline are stored under: its event keys (BaselineEventKeys, baseline
// key first), the event identity names log_events recorded under them
// (facts, when it could be read) and, for ECS, the event name derived from
// the baseline key (the fallback while log_events cannot be read).
func BaselineAlertKeys(eventKeys []MonitoringKey, facts map[MonitoringKey]chclient.WorkloadFacts) []MonitoringKey {
	if len(eventKeys) == 0 {
		return nil
	}
	sourceType := eventKeys[0].SourceType
	out := make([]MonitoringKey, 0, len(eventKeys))
	seen := map[MonitoringKey]struct{}{}
	add := func(name string) {
		k := MonitoringKey{SourceType: sourceType, IdentityName: name}
		if _, dup := seen[k]; dup || name == "" {
			return
		}
		seen[k] = struct{}{}
		out = append(out, k)
	}
	for _, k := range eventKeys {
		add(k.IdentityName)
	}
	if merged, ok := MergedFacts(eventKeys, facts); ok {
		for _, name := range merged.IdentityNames {
			add(name)
		}
	}
	if sourceType == "ECS" {
		if name, ok := workloadtypes.ECSAlertName(eventKeys[0].IdentityName); ok {
			add(name)
		}
	}
	return out
}
