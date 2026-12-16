package engine

import (
	"errors"
	"strings"
	"time"
)

// The tenant access graph ("fact graph").
//
// After a scan, one build writes every identity, what it can assume, what it can
// access, the policies behind that access and the entry points into it, once per
// tenant, into Neo4j. A click then reads one node's neighbours with one indexed
// query, and "impact" walks the assume chain outward. Nothing is stored per
// identity, so nothing is duplicated and nothing goes stale one identity at a time:
// a build writes a new version, then switches to it in one statement.
//
// Every node carries `tenant` (the schema name) and every query filters on it, so
// tenants never see each other's graph even when an ARN is the same.

// Errors of the access graph.
var (
	// ErrGraphOff: Neo4j is not configured.
	ErrGraphOff = errors.New("access graph store is not configured")
	// ErrNoGraph: the tenant has no built graph yet.
	ErrNoGraph = errors.New("access graph is not built yet")
	// ErrGraphDown: Neo4j could not be reached. Reads fail at once for a few
	// seconds after the first failure, so the live view answers without waiting.
	ErrGraphDown = errors.New("access graph store is unreachable")
)

// Node labels (the `label` property of a node).
const (
	fgLabelIdentity  = "Identity"
	fgLabelWorkload  = "Workload"
	fgLabelResource  = "Resource"
	fgLabelSecret    = "Secret"
	fgLabelKey       = "Key"
	fgLabelPolicy    = "Policy"
	fgLabelPrincipal = "Principal"
)

// Relationship types. Cypher cannot parameterise them, so they are only ever
// interpolated from this set.
const (
	relAssume    = "CAN_ASSUME"
	relAccess    = "CAN_ACCESS"
	relPolicy    = "HAS_POLICY"
	relGrants    = "GRANTS"
	relRunsAs    = "RUNS_AS"
	relEscalates = "ESCALATES_TO"
	relEncrypted = "ENCRYPTED_BY"
	relTriggers  = "TRIGGERS"
)

var fgRels = []string{relAssume, relAccess, relPolicy, relGrants, relRunsAs, relEscalates, relEncrypted, relTriggers}

// linkRels are the relationships returned in full when a node is expanded (they are
// few per node); access relationships fan out, so they are grouped and paged.
var linkRels = []string{relAssume, relRunsAs, relPolicy, relEscalates, relEncrypted, relTriggers}

// accessRels are the fan-out relationships: a role can reach thousands of resources.
var accessRels = []string{relAccess, relGrants}

// maxFactEdges stops a build that would write an unreasonable graph.
const maxFactEdges = 5_000_000

// GraphAsOf says which build a graph answer comes from, so the UI can show how
// fresh it is.
type GraphAsOf struct {
	BuildID         string `json:"build_id"`
	DiscoveryScanID string `json:"scan_id,omitempty"`
	BuiltAt         string `json:"built_at"`
	Nodes           int64  `json:"nodes"`
	Edges           int64  `json:"edges"`
}

// BuiltTime parses BuiltAt (zero when it cannot).
func (a *GraphAsOf) BuiltTime() time.Time {
	if a == nil {
		return time.Time{}
	}
	t, _ := time.Parse(time.RFC3339, a.BuiltAt)
	return t
}

// FGNode is one node of an access-graph answer.
type FGNode struct {
	ARN            string `json:"arn"`
	Name           string `json:"name"`
	Label          string `json:"label,omitempty"` // Identity, Workload, Resource, Secret, Key, Policy, Principal
	Kind           string `json:"kind"`            // role, user, access-key, workload, resource, secret, key, policy, service, federated, account, public, service-group, all-resources
	Account        string `json:"account_id,omitempty"`
	Service        string `json:"service,omitempty"`
	Type           string `json:"type,omitempty"`
	PrivilegeLevel *int   `json:"privilege_level,omitempty"`
}

// FGEdge is one edge of an access-graph answer.
type FGEdge struct {
	Type           string   `json:"type"` // CAN_ASSUME, CAN_ACCESS, HAS_POLICY, GRANTS, RUNS_AS, ESCALATES_TO, ENCRYPTED_BY, TRIGGERS
	Source         string   `json:"source"`
	Target         string   `json:"target"`
	Evidence       string   `json:"evidence,omitempty"`
	EvidenceRank   int      `json:"evidence_rank,omitempty"`
	Basis          string   `json:"basis,omitempty"`
	Significance   string   `json:"significance,omitempty"`
	Flags          []string `json:"limitations,omitempty"`
	Conditions     []string `json:"conditions,omitempty"`
	Actions        []string `json:"actions,omitempty"`
	ActionCount    int      `json:"action_count,omitempty"`
	Policies       []string `json:"policies,omitempty"`
	Wildcard       bool     `json:"wildcard,omitempty"`
	ObservedCount  int64    `json:"observed_count,omitempty"`
	LastObservedAt string   `json:"last_observed_at,omitempty"`
}

// AccessGroup summarises what a node can access inside one AWS service.
type AccessGroup struct {
	Service      string   `json:"service"`
	Resources    int      `json:"resources"`
	Wildcard     bool     `json:"wildcard"`
	Significance string   `json:"significance"`
	Actions      []string `json:"actions_sample,omitempty"`
}

// ExpandOptions controls one expand.
type ExpandOptions struct {
	Direction string // out, in or both (default)
	Service   string // list this service's resources instead of the groups
	Limit     int    // 1-200 (default 50)
	Offset    int
}

// ExpandResult is one step around a node.
type ExpandResult struct {
	Node  *FGNode  `json:"node"`
	Nodes []FGNode `json:"nodes"` // every other node the edges name
	Edges []FGEdge `json:"edges"` // assume / runs-as / policy / escalation / key / trigger edges, both directions
	// Groups is what the node can access, by AWS service. Items lists one service's
	// resources (when ?service= is given), a page at a time.
	Groups     []AccessGroup `json:"access_groups"`
	Items      []FGEdge      `json:"access_items,omitempty"`
	ItemsTotal int           `json:"access_items_total,omitempty"`
	// Inbound lists who can access this node (for a resource, secret, key or policy).
	Inbound      []FGEdge `json:"inbound_access,omitempty"`
	InboundTotal int      `json:"inbound_access_total,omitempty"`
	Truncated    bool     `json:"truncated,omitempty"`

	AsOf     *GraphAsOf `json:"as_of,omitempty"`
	Source   string     `json:"source"` // graph (Neo4j) or live (PostgreSQL)
	Building bool       `json:"building"`
	Found    bool       `json:"-"`
}

// ImpactIdentity is one identity reached while following the assume chain.
type ImpactIdentity struct {
	FGNode
	Hops   int           `json:"hops"`
	Groups []AccessGroup `json:"access_groups"`
}

// ImpactTotals summarises everything reachable if the root is compromised.
type ImpactTotals struct {
	Identities  int    `json:"identities"`  // identities reached, root excluded
	Resources   int    `json:"resources"`   // distinct resources they can access
	Secrets     int    `json:"secrets"`     // of which secrets
	Keys        int    `json:"keys"`        // of which KMS keys
	Wildcards   int    `json:"wildcards"`   // wildcard grants ("all S3", "everything")
	Escalations int    `json:"escalations"` // identities holding a privilege-escalation permission
	Worst       string `json:"worst"`       // the highest significance among them
	MaxHops     int    `json:"max_hops"`
}

// ImpactResult answers "if this node is compromised, what is affected".
type ImpactResult struct {
	Root       FGNode           `json:"root"`
	Identities []ImpactIdentity `json:"identities"` // the root first, then by hops
	Edges      []FGEdge         `json:"edges"`      // the assume / runs-as chain between them
	Totals     ImpactTotals     `json:"totals"`
	Truncated  bool             `json:"truncated,omitempty"`
	AsOf       *GraphAsOf       `json:"as_of,omitempty"`
}

// ── Small helpers shared by the writer and the reader ────────────────────────

func sigRank(s string) int { return significanceRank(s) }

func sigName(rank int64) string {
	switch rank {
	case 3:
		return "high"
	case 2:
		return "medium"
	case 1:
		return "conditional"
	}
	return "low"
}

// factLabel picks the node label from the ARN alone, so an ARN always gets the
// same label whatever relationship named it.
func factLabel(arn string) string {
	l := strings.ToLower(arn)
	switch {
	case strings.HasPrefix(arn, "principal:"):
		return fgLabelPrincipal
	case strings.Contains(l, ":secretsmanager:"):
		return fgLabelSecret
	case strings.Contains(l, ":kms:"):
		return fgLabelKey
	case strings.Contains(l, ":iam:") && (strings.Contains(l, ":role/") || strings.Contains(l, ":user/")):
		return fgLabelIdentity
	case strings.Contains(l, ":iam:") && strings.Contains(l, ":policy/"):
		return fgLabelPolicy
	}
	return fgLabelResource
}

// factKind is the finer kind the UI draws by.
func factKind(arn, label string) string {
	switch label {
	case fgLabelSecret:
		return "secret"
	case fgLabelKey:
		return "key"
	case fgLabelPolicy:
		return "policy"
	case fgLabelPrincipal:
		parts := strings.SplitN(arn, ":", 3)
		if len(parts) >= 2 {
			return parts[1] // principal:service:x -> service
		}
		return "service"
	case fgLabelWorkload:
		return "workload"
	}
	return navKind(arn)
}

// factName is the display name of a node.
func factName(arn string) string {
	switch {
	case arn == AllResourcesARN:
		return "All resources"
	case strings.HasPrefix(arn, "*:"):
		return "All " + strings.TrimPrefix(arn, "*:") + " resources"
	}
	return nameFromARN(arn)
}
