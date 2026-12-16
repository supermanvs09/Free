package workloadtypes

import (
	"sort"
	"strings"
)

// families maps each monitored discovery identity_type to its compact Genome
// source_type family. NHI_GENOME_WORKLOAD_TYPES filtering is intentionally
// disabled so every monitored family present in baselines / log_events / alerts
// is always enabled.
var families = map[string]string{
	// Core compute and serverless.
	"ec2_instance":    "EC2",
	"lambda_function": "LAMBDA",
	"ecs_task":        "ECS",

	// Application platforms.
	"app_runner_service":            "APP_RUNNER",
	"elastic_beanstalk_environment": "ELASTIC_BEAN",
	"amplify_app":                   "AMPLIFY",
	"amplify_branch":                "AMPLIFY",
	"amplify_backend_environment":   "AMPLIFY",

	// Systems Manager.
	"ssm_managed_node": "SSM",
	"ssm_automation":   "SSM",

	// Data and analytics.
	"glue_job":                  "GLUE",
	"glue_crawler":              "GLUE",
	"emr_cluster":               "EMR",
	"batch_job":                 "BATCH",
	"batch_job_definition":      "BATCH",
	"batch_job_queue":           "BATCH",
	"batch_compute_environment": "BATCH",
	"dms_replication_instance":  "DMS",
	"kinesis_firehose":          "KINESIS",
	"kinesis_analytics_app":     "KINESIS",
	"datasync_task":             "DATASYNC",

	// AI and ML.
	"sagemaker_notebook":       "SAGEMAKER",
	"sagemaker_training_job":   "SAGEMAKER",
	"sagemaker_processing_job": "SAGEMAKER",
	"sagemaker_endpoint":       "SAGEMAKER",
	"bedrock_agent":            "BEDROCK",
	"bedrock_knowledge_base":   "BEDROCK",

	// CI/CD and infrastructure.
	"codebuild_project":          "CODEBUILD",
	"codepipeline":               "CODEPIPELINE",
	"codedeploy_service_role":    "CODEDEPLOY",
	"codedeploy_application":     "CODEDEPLOY",
	"codedeploy_deployment_group": "CODEDEPLOY",
	"cloudformation_stack_role":  "CLOUDFORMATION",
	"cloudformation_stack":       "CLOUDFORMATION",
	"cloudformation_stackset":    "CLOUDFORMATION",
	"mwaa_environment":           "MWAA",

	// Orchestration and event-driven workloads.
	"step_function":         "STEP_FUNCTIONS",
	"eventbridge_rule":      "EVENTBRIDGE",
	"eventbridge_target":    "EVENTBRIDGE",
	"eventbridge_pipe":      "EVENTBRIDGE",
	"eventbridge_scheduler": "EVENTBRIDGE",
	"synthetics_canary":     "SYNTHETICS",

	// IoT and transfer.
	"iot_role_alias":  "IOT",
	"transfer_server": "TRANSFER",

	// IAM and external trust.
	"iam_role":                   "IAM",
	"iam_user":                   "IAM",
	"iam_user_service_account":   "IAM",
	"iam_access_key":             "IAM",
	"iam_roles_anywhere_session": "IAM",
	"saas_vendor_role":           "IAM",
	"cognito_m2m_client":         "COGNITO",
	"aws_service_linked_role":    "AWS_SLR",
}

var aliases = map[string]string{
	"aws::ec2::instance":                 "ec2_instance",
	"ec2":                                "ec2_instance",
	"aws::lambda::function":              "lambda_function",
	"lambda":                             "lambda_function",
	"aws::ecs::task":                     "ecs_task",
	"aws::ecs::service":                  "ecs_task",
	"ecs_service":                        "ecs_task",
	"ecs":                                "ecs_task",
	"aws::stepfunctions::statemachine":   "step_function",
	"aws::states::statemachine":          "step_function",
	"step_functions":                     "step_function",
	"stepfunctions":                      "step_function",
	"stepfunction":                       "step_function",
	"aws::glue::job":                     "glue_job",
	"aws::glue::crawler":                 "glue_crawler",
	"aws::ssm::managedinstance":          "ssm_managed_node",
	"aws::ssm::managednode":              "ssm_managed_node",
	"aws::ssm::automation":               "ssm_automation",
	"aws::events::rule":                  "eventbridge_rule",
	"aws::eventbridge::rule":             "eventbridge_rule",
	"aws::pipes::pipe":                   "eventbridge_pipe",
	"aws::scheduler::schedule":           "eventbridge_scheduler",
	"eventbridge_schedule":               "eventbridge_scheduler",
	"aws::codebuild::project":            "codebuild_project",
	"aws::codepipeline::pipeline":        "codepipeline",
	"codepipeline_pipeline":              "codepipeline",
	"aws::codedeploy::application":       "codedeploy_application",
	"aws::codedeploy::deploymentgroup":   "codedeploy_deployment_group",
	"codedeploy_deploymentgroup":         "codedeploy_deployment_group",
	"aws::cloudformation::stack":         "cloudformation_stack",
	"aws::cloudformation::stackset":      "cloudformation_stackset",
	"aws::batch::job":                    "batch_job",
	"aws::batch::jobdefinition":          "batch_job_definition",
	"aws::batch::jobqueue":               "batch_job_queue",
	"aws::batch::computeenvironment":     "batch_compute_environment",
	"aws::amplify::app":                  "amplify_app",
	"aws::amplify::branch":               "amplify_branch",
	"aws::amplify::backendenvironment":   "amplify_backend_environment",
	"aws::iam::role":                     "iam_role",
	"aws::iam::user":                     "iam_user",
	"iam_roles":                          "iam_role",
	"iam_users":                          "iam_user",
	"iam_access_keys":                    "iam_access_key",
	"roles_anywhere_workload":            "iam_roles_anywhere_session",
	"aws::sagemaker::notebookinstance":   "sagemaker_notebook",
	"aws::apprunner::service":            "app_runner_service",
}

var (
	sortedFamilies []string
	familyByNorm   map[string]string
)

func init() {
	set := make(map[string]struct{}, len(families))
	for _, f := range families {
		set[f] = struct{}{}
	}
	sortedFamilies = make([]string, 0, len(set))
	for f := range set {
		sortedFamilies = append(sortedFamilies, f)
	}
	sort.Strings(sortedFamilies)
	familyByNorm = make(map[string]string, len(sortedFamilies))
	for _, f := range sortedFamilies {
		familyByNorm[norm(f)] = f
	}
}

func norm(s string) string {
	var b strings.Builder
	for _, r := range strings.ToUpper(s) {
		if (r >= 'A' && r <= 'Z') || (r >= '0' && r <= '9') {
			b.WriteRune(r)
		}
	}
	return strings.TrimSuffix(b.String(), "S")
}

// Families returns every supported Genome source_type family, sorted.
func Families() []string {
	return append([]string(nil), sortedFamilies...)
}

// Configure is retained for wire compatibility with cmd/api-server/main.go.
// NHI_GENOME_WORKLOAD_TYPES environment filtering is intentionally disabled:
// all supported workload families remain enabled regardless of env configuration.
func Configure(_ string) error {
	return nil
}

// NormalizeFamily canonicalizes a source_type spelling (e.g. STEPFUNCTION -> STEP_FUNCTIONS).
func NormalizeFamily(raw string) (string, bool) {
	trimmed := strings.ToUpper(strings.TrimSpace(raw))
	if trimmed == "" {
		return "", false
	}
	if canonical, ok := familyByNorm[norm(trimmed)]; ok {
		return canonical, true
	}
	return "", false
}

// Allows reports whether family is a recognized Genome source_type.
func Allows(family string) bool {
	_, ok := NormalizeFamily(family)
	return ok
}

// Enabled returns all supported source_type families and all=true (unfiltered).
func Enabled() (list []string, all bool) {
	return Families(), true
}

// Resolve maps a discovery identity_type to its canonical subtype and Genome
// source_type family.
func Resolve(identityType string) (subtype, family string, ok bool) {
	key := strings.NewReplacer("-", "_", " ", "_").Replace(strings.ToLower(strings.TrimSpace(identityType)))
	if alias, found := aliases[key]; found {
		key = alias
	}
	family, known := families[key]
	if !known {
		return key, "", false
	}
	return key, family, true
}

// ---------------------------------------------------------------------------
// Baseline key helpers (Prod + Dev compatible)
// ---------------------------------------------------------------------------

// ECSKey is a parsed ECS baseline key.
type ECSKey struct {
	Account, Region, Cluster, Service, RoleARN, Context string
}

// ParseECSKey splits ecs:<account>:<region>:<cluster>:<service>:<role-arn>[:<context>],
// where cluster may itself be an ARN and service may be "standalone:<family>".
func ParseECSKey(key string) (ECSKey, bool) {
	rest, ok := strings.CutPrefix(key, "ecs:")
	if !ok {
		return ECSKey{}, false
	}
	parts := strings.SplitN(rest, ":", 3)
	if len(parts) < 3 || parts[0] == "" {
		return ECSKey{}, false
	}
	out := ECSKey{Account: parts[0], Region: parts[1]}
	remainder := parts[2]
	roleAt := strings.LastIndex(remainder, ":arn:")
	if roleAt < 0 {
		return ECSKey{}, false
	}
	tail := remainder[roleAt+1:]
	out.RoleARN = tail
	if i := strings.LastIndexByte(tail, ':'); i >= 0 && strings.Contains(tail[:i], ":role/") {
		out.RoleARN, out.Context = tail[:i], tail[i+1:]
	}
	if !strings.Contains(out.RoleARN, ":role/") {
		return ECSKey{}, false
	}
	head := remainder[:roleAt]
	if strings.HasPrefix(head, "arn:") {
		segments := strings.SplitN(head, ":", 7)
		if len(segments) < 7 {
			return ECSKey{}, false
		}
		out.Cluster, out.Service = strings.Join(segments[:6], ":"), segments[6]
	} else {
		cluster, service, found := strings.Cut(head, ":")
		if !found {
			return ECSKey{}, false
		}
		out.Cluster, out.Service = cluster, service
	}
	return out, true
}

// ECSAlertName returns the fallback event identity name the pipeline stores
// alerts and risk scores under for an ECS baseline key when ClickHouse facts
// are unavailable.
func ECSAlertName(key string) (string, bool) {
	parsed, ok := ParseECSKey(key)
	if !ok || parsed.Context == "" || parsed.Service == "" {
		return "", false
	}
	role := parsed.RoleARN
	if i := strings.LastIndexByte(role, '/'); i >= 0 {
		role = role[i+1:]
	}
	return parsed.Service + "_" + role + "_" + parsed.Context, true
}

// KeyRegion extracts the AWS region from a baseline key or ARN ("" if none).
func KeyRegion(identityName string) string {
	parts := strings.SplitN(identityName, ":", 5)
	if strings.HasPrefix(identityName, "arn:") {
		if len(parts) >= 4 {
			return parts[3]
		}
		return ""
	}
	if len(parts) >= 3 {
		return parts[2]
	}
	return ""
}

// KeyDisplayName renders a readable fallback label for a baseline key or ARN.
func KeyDisplayName(identityName string) string {
	if parsed, ok := ParseECSKey(identityName); ok {
		role := parsed.RoleARN[strings.LastIndexByte(parsed.RoleARN, '/')+1:]
		service := strings.TrimPrefix(parsed.Service, "standalone:")
		name := service + " / " + role
		if parsed.Context != "" {
			name += " (" + parsed.Context + ")"
		}
		return name
	}
	name := identityName
	if i := strings.LastIndexAny(name, ":/"); i >= 0 && i < len(name)-1 {
		name = name[i+1:]
	}
	return name
}

// IsGhostECSBaseline reports an unbuilt discovery-form ECS baseline row
// (ending in ":no-role" or ":role/...") where training lands on ":task" or
// ":execution" instead.
func IsGhostECSBaseline(sourceType, identityName string, builtDays int) bool {
	if sourceType != "ECS" || builtDays > 0 || !strings.HasPrefix(identityName, "ecs:") {
		return false
	}
	last := identityName[strings.LastIndexByte(identityName, ':')+1:]
	return last == "no-role" || strings.HasPrefix(last, "role/")
}

// ServerlessARNs returns candidate resource ARNs for LAMBDA, GLUE, or
// STEP_FUNCTIONS workload-form baseline keys ("lambda:<account>:<region>:<fn>"
// -> "arn:<partition>:lambda:<region>:<account>:function:<fn>").
func ServerlessARNs(sourceType, key, partition string) []string {
	prefix := ""
	switch sourceType {
	case "LAMBDA":
		prefix = "lambda:"
	case "GLUE":
		prefix = "glue:"
	case "STEP_FUNCTIONS":
		prefix = "step_functions:"
	default:
		return nil
	}
	rest, ok := strings.CutPrefix(key, prefix)
	if !ok {
		return nil
	}
	parts := strings.SplitN(rest, ":", 3)
	if len(parts) != 3 || parts[0] == "" || parts[1] == "" || parts[2] == "" || strings.HasPrefix(parts[2], "unknown-") {
		return nil
	}
	account, region, name := parts[0], parts[1], parts[2]
	if partition == "" {
		partition = "aws"
	}
	switch sourceType {
	case "LAMBDA":
		return []string{"arn:" + partition + ":lambda:" + region + ":" + account + ":function:" + name}
	case "GLUE":
		return []string{
			"arn:" + partition + ":glue:" + region + ":" + account + ":job/" + name,
			"arn:" + partition + ":glue:" + region + ":" + account + ":crawler/" + name,
		}
	default:
		return []string{"arn:" + partition + ":states:" + region + ":" + account + ":stateMachine:" + name}
	}
}

// ServerlessARN returns the primary resource ARN for a serverless workload key.
func ServerlessARN(sourceType, key, partition string) (string, bool) {
	arns := ServerlessARNs(sourceType, key, partition)
	if len(arns) == 0 {
		return "", false
	}
	return arns[0], true
}

// ARNPartition extracts the AWS partition ("aws", "aws-cn", "aws-us-gov") from an ARN.
func ARNPartition(value string) string {
	rest, ok := strings.CutPrefix(strings.TrimSpace(value), "arn:")
	if !ok {
		return ""
	}
	partition, _, _ := strings.Cut(rest, ":")
	return partition
}
