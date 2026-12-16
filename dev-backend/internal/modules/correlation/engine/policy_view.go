package engine

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
)

// Reading one identity policy for display.
//
// The access graph keeps only a summary of a policy (its name and what it grants,
// with a few example actions). A person who opens a policy node wants the real
// thing: every statement and the raw document. That text is not copied into Neo4j.
// It is read from PostgreSQL, where the collector keeps it inside each identity's
// own row (credentials.attached_policies and credentials.inline_policies), so the
// answer is always the document that was collected, whatever the graph holds.
//
// A policy node is named by its ARN (managed policies) or, for an inline policy,
// "inline:<owner identity ARN>#<policy name>" (see storedPolicyDoc.nodeARN).

// ErrPolicyNotFound: no identity in the tenant has this policy.
var ErrPolicyNotFound = errors.New("policy not found")

const (
	policyTypeAWSManaged      = "aws_managed"
	policyTypeCustomerManaged = "customer_managed"
	policyTypeInline          = "inline"

	// maxAttachedListed bounds how many attached identities are named in an answer.
	maxAttachedListed = 25
)

// IsPolicyNode reports whether a node id can name an identity policy.
func IsPolicyNode(id string) bool {
	return strings.HasPrefix(id, "inline:") || strings.HasPrefix(strings.ToLower(id), "arn:")
}

// PolicySource is what reading one policy needs from PostgreSQL. PGRepo implements
// it; Engine.PolicyView asserts for it, as BuildFactGraph does for FactSource.
type PolicySource interface {
	// LoadPolicy finds one policy by its node id. It returns ErrPolicyNotFound when no
	// identity in the tenant has it.
	LoadPolicy(ctx context.Context, scope *Scope, node string) (*StoredPolicy, error)
}

// StoredPolicy is one policy as the collector stored it, plus who has it.
type StoredPolicy struct {
	Name, ARN, Type string
	Doc             json.RawMessage // as stored: an object, or a JSON string holding one; nil when not collected
	Account         string          // owner's account (inline) or the policy's own
	Attached        []PolicyAttachment
	AttachedTotal   int
}

// PolicyAttachment is an identity that has the policy.
type PolicyAttachment struct {
	ARN  string `json:"arn"`
	Name string `json:"name"`
}

// PolicyCondition is one Condition entry: operator, key and the values it compares.
type PolicyCondition struct {
	Operator string   `json:"operator"`
	Key      string   `json:"key"`
	Values   []string `json:"values"`
}

// PolicyStatementView is one statement of a policy, with the effect and every list
// spelled out. Lists are never null.
type PolicyStatementView struct {
	Sid          string            `json:"sid,omitempty"`
	Effect       string            `json:"effect"`
	Actions      []string          `json:"actions"`
	NotActions   []string          `json:"not_actions"`
	Resources    []string          `json:"resources"`
	NotResources []string          `json:"not_resources"`
	Conditions   []PolicyCondition `json:"conditions"`
}

// PolicySummary is what a reader wants to know before reading the statements.
type PolicySummary struct {
	Statements       int  `json:"statements"`
	Allow            int  `json:"allow"`
	Deny             int  `json:"deny"`
	Actions          int  `json:"actions"` // distinct actions named in Allow statements
	WildcardAction   bool `json:"wildcard_action"`
	WildcardResource bool `json:"wildcard_resource"`
	HasConditions    bool `json:"has_conditions"`
}

// PolicyAttachments says who has the policy: the total and the first few.
type PolicyAttachments struct {
	Total int                `json:"total"`
	Items []PolicyAttachment `json:"items"`
}

// PolicyView is the answer of GET /correlation/graph/policy.
type PolicyView struct {
	ARN     string `json:"arn"` // the node id that was asked for
	Name    string `json:"name"`
	Type    string `json:"type"` // aws_managed, customer_managed or inline
	Account string `json:"account_id,omitempty"`
	// Document is the policy exactly as collected (an object). Null when it was not
	// collected or could not be read; DocumentError then says why.
	Document      json.RawMessage       `json:"document"`
	DocumentError string                `json:"document_error,omitempty"`
	Statements    []PolicyStatementView `json:"statements"`
	Summary       PolicySummary         `json:"summary"`
	AttachedTo    PolicyAttachments     `json:"attached_to"`
}

// PolicyView reads the policy that a policy node stands for.
func (e *Engine) PolicyView(ctx context.Context, ds *Scope, node string) (*PolicyView, error) {
	src, ok := e.repo.(PolicySource)
	if !ok {
		return nil, errors.New("this data source cannot read policy documents")
	}
	sp, err := src.LoadPolicy(ctx, ds, node)
	if err != nil {
		return nil, err
	}
	if v := ds.View; v != nil {
		// A policy owned by an account outside the selection is not found; of the
		// identities that have it, only those inside the selection are listed.
		if v.Empty() || !v.AllowsAccount(sp.Account) || (strings.HasPrefix(node, "arn:") && !v.AllowsNode(node)) {
			return nil, ErrCredentialNotFound
		}
		kept := make([]PolicyAttachment, 0, len(sp.Attached))
		for _, a := range sp.Attached {
			if v.AllowsNode(a.ARN) {
				kept = append(kept, a)
			}
		}
		cp := *sp
		if len(kept) != len(sp.Attached) {
			cp.AttachedTotal = len(kept)
		}
		cp.Attached = kept
		sp = &cp
	}
	return buildPolicyView(node, sp), nil
}

// buildPolicyView shapes a stored policy for the API. It never fails on a bad
// document: the person still gets the identity of the policy and who has it.
func buildPolicyView(node string, sp *StoredPolicy) *PolicyView {
	v := &PolicyView{ARN: node, Name: sp.Name, Account: sp.Account, Statements: []PolicyStatementView{},
		AttachedTo: PolicyAttachments{Total: sp.AttachedTotal, Items: sp.Attached}}
	if v.AttachedTo.Items == nil {
		v.AttachedTo.Items = []PolicyAttachment{}
	}
	switch {
	case strings.EqualFold(sp.Type, "inline") || strings.HasPrefix(node, "inline:"):
		v.Type = policyTypeInline
	case strings.HasPrefix(sp.ARN, "arn:aws:iam::aws:policy/") || strings.HasPrefix(node, "arn:aws:iam::aws:policy/"):
		v.Type = policyTypeAWSManaged
	default:
		v.Type = policyTypeCustomerManaged
	}
	if v.Name == "" {
		v.Name = nameFromARN(node)
	}

	doc := unwrapDocument(sp.Doc)
	if len(doc) == 0 {
		v.Document = json.RawMessage("null")
		v.DocumentError = "The collector did not store the document of this policy."
		return v
	}
	if !json.Valid(doc) {
		v.Document = json.RawMessage("null")
		v.DocumentError = "The stored document is not valid JSON."
		return v
	}
	v.Document = json.RawMessage(doc)
	stmts, err := ParsePolicyDocument(doc)
	if err != nil {
		v.DocumentError = "The document could not be read as a policy: " + err.Error()
		return v
	}
	v.Statements, v.Summary = viewStatements(stmts)
	return v
}

// unwrapDocument returns the document as JSON text. The collector may store it as
// an object or as a JSON string that holds the object; empty means not collected.
func unwrapDocument(raw json.RawMessage) []byte {
	b := []byte(strings.TrimSpace(string(raw)))
	if len(b) == 0 || string(b) == "null" {
		return nil
	}
	var asString string
	if json.Unmarshal(b, &asString) == nil {
		asString = strings.TrimSpace(asString)
		if asString == "" {
			return nil
		}
		return []byte(asString)
	}
	return b
}

func viewStatements(in []PolicyStatement) ([]PolicyStatementView, PolicySummary) {
	out := make([]PolicyStatementView, 0, len(in))
	var sum PolicySummary
	actions := map[string]bool{}
	nz := func(s []string) []string {
		if s == nil {
			return []string{}
		}
		return s
	}
	for _, s := range in {
		effect := "Allow"
		if strings.EqualFold(s.Effect, "Deny") {
			effect = "Deny"
			sum.Deny++
		} else {
			sum.Allow++
			for _, a := range s.Actions {
				actions[strings.ToLower(a)] = true
				if a == "*" || strings.HasSuffix(a, ":*") {
					sum.WildcardAction = true
				}
			}
			for _, r := range s.Resources {
				if r == "*" {
					sum.WildcardResource = true
				}
			}
		}
		conds := make([]PolicyCondition, 0, len(s.Conditions))
		for _, c := range s.Conditions {
			conds = append(conds, PolicyCondition{Operator: c.Operator, Key: c.Key, Values: nz(c.Values)})
		}
		if len(conds) > 0 {
			sum.HasConditions = true
		}
		out = append(out, PolicyStatementView{Sid: s.Sid, Effect: effect, Actions: nz(s.Actions), NotActions: nz(s.NotActions),
			Resources: nz(s.Resources), NotResources: nz(s.NotResources), Conditions: conds})
	}
	sum.Statements, sum.Actions = len(out), len(actions)
	return out, sum
}

// ── PostgreSQL ──────────────────────────────────────────────────────────────

var _ PolicySource = (*PGRepo)(nil)

// LoadPolicy finds a policy by node id.
//
//   - "inline:<owner>#<name>": the owner's inline_policies entry with that name.
//   - an ARN: any identity whose attached_policies has an entry with that ARN. The
//     document is the same on every identity, so the first one that kept it is used.
//     The ARN lookup uses jsonb containment, which the collector's GIN index on
//     attached_policies serves.
func (r *PGRepo) LoadPolicy(ctx context.Context, ds *Scope, node string) (*StoredPolicy, error) {
	if ds == nil || ds.DB == nil {
		return nil, errors.New("nil scope")
	}
	node = strings.TrimSpace(node)
	if strings.HasPrefix(node, "inline:") {
		return r.loadInlinePolicy(ctx, ds, node)
	}
	if !IsPolicyNode(node) {
		return nil, ErrPolicyNotFound
	}
	query := fmt.Sprintf(`
		SELECT c.arn, COALESCE(c.name, ''), c.attached_policies, count(*) OVER () AS total
		FROM %s c
		WHERE c.deleted_at IS NULL
		  AND c.attached_policies @> jsonb_build_array(jsonb_build_object('arn', $1::text))
		ORDER BY c.arn
		LIMIT %d`, ds.Table("credentials"), maxAttachedListed)
	rows, err := ds.DB.QueryContext(ctx, query, node)
	if err != nil {
		return nil, fmt.Errorf("load policy: %w", err)
	}
	defer rows.Close()

	var out *StoredPolicy
	for rows.Next() {
		var arn, name string
		var attached []byte
		var total int
		if err := rows.Scan(&arn, &name, &attached, &total); err != nil {
			return nil, fmt.Errorf("scan policy: %w", err)
		}
		if out == nil {
			out = &StoredPolicy{ARN: node, AttachedTotal: total}
		}
		out.Attached = append(out.Attached, PolicyAttachment{ARN: arn, Name: firstNonEmpty(name, nameFromARN(arn))})
		for _, p := range policyDocs(attached, nil) {
			if p.ARN != node {
				continue
			}
			if out.Name == "" {
				out.Name, out.Type = p.Name, p.Type
			}
			if len(out.Doc) == 0 && len(unwrapDocument(p.Doc)) > 0 {
				out.Doc = p.Doc
			}
		}
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("load policy: %w", err)
	}
	if out == nil {
		return nil, ErrPolicyNotFound
	}
	out.Account = arnAccount(node) // empty for an AWS managed policy
	return out, nil
}

func (r *PGRepo) loadInlinePolicy(ctx context.Context, ds *Scope, node string) (*StoredPolicy, error) {
	body := strings.TrimPrefix(node, "inline:")
	i := strings.LastIndex(body, "#")
	if i <= 0 || i == len(body)-1 {
		return nil, ErrPolicyNotFound
	}
	owner := body[:i]
	var name, account string
	var inline []byte
	err := ds.DB.QueryRowContext(ctx, fmt.Sprintf(`
		SELECT COALESCE(c.name, ''), COALESCE(c.account_id, ''), c.inline_policies
		FROM %s c
		WHERE c.arn = $1 AND c.deleted_at IS NULL
		LIMIT 1`, ds.Table("credentials")), owner).Scan(&name, &account, &inline)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, ErrPolicyNotFound
		}
		return nil, fmt.Errorf("load policy: %w", err)
	}
	for _, p := range policyDocs(nil, inline) {
		if p.nodeARN(owner) != node {
			continue
		}
		return &StoredPolicy{Name: p.Name, ARN: node, Type: policyTypeInline, Doc: p.Doc, Account: account,
			Attached: []PolicyAttachment{{ARN: owner, Name: firstNonEmpty(name, nameFromARN(owner))}}, AttachedTotal: 1}, nil
	}
	return nil, ErrPolicyNotFound
}
