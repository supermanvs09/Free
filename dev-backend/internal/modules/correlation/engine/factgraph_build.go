package engine

import (
	"context"
	"encoding/json"
	"errors"
	"sort"
	"strings"
	"time"
)

// SetFactGraph wires the Neo4j access graph into the engine. Without it (Neo4j
// not configured) every graph answer comes from PostgreSQL.
func (e *Engine) SetFactGraph(f *FactGraph) { e.fg = f }

// FactGraph returns the access graph store, or nil when it is not configured.
func (e *Engine) FactGraph() *FactGraph { return e.fg }

// FactGraphEnabled reports whether the access graph can be built and read.
func (e *Engine) FactGraphEnabled() bool { return e.fg.Enabled() }

// BuildFactGraph writes the tenant's whole access graph into Neo4j and switches
// to it. One pass over the tenant's identities, trust and resource data, whatever
// the number of identities: nothing is computed per identity chain. buildID names
// the version (readers switch to it atomically at the end); discoveryScan is the
// scan that triggered the build, shown as "as of".
func (e *Engine) BuildFactGraph(ctx context.Context, ds *Scope, buildID, discoveryScan string) (nodes, edges int, err error) {
	if !e.FactGraphEnabled() {
		return 0, 0, ErrGraphOff
	}
	src, ok := e.repo.(FactSource)
	if !ok {
		return 0, 0, errors.New("this data source cannot build the access graph")
	}
	if err := e.fg.ensureSchema(ctx); err != nil {
		return 0, 0, err
	}

	w := newFGWriter(ctx, e.fg, ds.Schema, buildID)
	if err := e.buildFacts(ctx, ds, src, w); err != nil {
		return 0, 0, err
	}
	if err := w.publish(discoveryScan); err != nil {
		return 0, 0, err
	}
	w.cleanup()
	return w.nodeCount, w.edgeCount, nil
}

// buildFacts collects every node and edge of the tenant's access graph into the
// writer (which batches them out to Neo4j). It does not publish: the caller
// switches readers to the new version once everything is written.
func (e *Engine) buildFacts(ctx context.Context, ds *Scope, src FactSource, w *fgWriter) error {
	rb := e.ruleBook(ctx, ds)
	gd := e.graphData(ctx, ds, true)
	graph := e.assumeGraph(ctx, ds, true)                   // refreshed: a build must see the latest scan
	t := &traversal{e: e, ctx: ctx, ds: ds, rb: rb, gd: gd} // for checkGrant: needs no credential

	// Workloads and the roles they run as.
	binds, err := src.LoadBindings(ctx, ds)
	if err != nil {
		return err
	}
	for _, b := range binds {
		w.node(fgNode{ARN: b.WorkloadARN, Label: fgLabelWorkload, Name: b.WorkloadName, Kind: "workload",
			Account: b.WorkloadAccount, Type: b.WorkloadType, Priv: -1, Rank: 1})
		flags := []string{"does_not_prove_workload_used_this_role"}
		if !b.IsPrimary {
			flags = append(flags, "non_primary_binding")
		}
		if err := w.edge(fgEdge{From: b.WorkloadARN, To: b.RoleARN, Rel: relRunsAs, Src: "binding",
			Evidence: EvidenceConfigured, EvidenceRank: EvidenceRankConfigured, Basis: "binding:" + b.BindingType, Flags: flags}); err != nil {
			return err
		}
	}

	// Identities: what each can access, and the policies behind it.
	accounts := map[string]bool{}
	policySeen := map[string]bool{}
	err = src.StreamCredentials(ctx, ds, func(c Credential, stored []byte) error {
		if err := ctx.Err(); err != nil {
			return err
		}
		accounts[c.AccountID] = true
		grants := GroupByResource(ApplyDenies(ResolvePermissions(stored, c.AttachedPolicies, c.InlinePolicies)))
		w.node(fgNode{ARN: c.ARN, Label: fgLabelIdentity, Name: firstNonEmpty(c.Name, nameFromARN(c.ARN)),
			Kind: credentialKind(c), Account: c.AccountID, Type: c.CredentialType, Priv: PrivilegeLevel(grants), Rank: 2})
		boundary := c.PermissionBoundary != nil && *c.PermissionBoundary != ""

		for _, g := range grants {
			check := t.checkGrant(c.ARN, g)
			if check.drop {
				continue // an unconditional Deny in a resource policy or SCP wins
			}
			sig := g.Significance()
			if check.downgrade {
				sig = downgradeSignificance(sig)
			}
			wild := isAllResourcesTarget(g.ResourceARN)
			flags := append(append([]string{}, g.Flags...), check.flags...)
			if wild {
				flags = append(flags, "wildcard_resource_grant")
			}
			if boundary {
				flags = append(flags, "permission_boundary_not_evaluated")
			}
			if err := w.edge(fgEdge{From: c.ARN, To: g.ResourceARN, Rel: relAccess, Src: "identity",
				Evidence: EvidenceEffective, EvidenceRank: EvidenceRankEffective, Significance: sig,
				Flags: uniqueSorted(flags), Actions: sample(g.Actions, 5), ActionCount: len(g.Actions),
				Policies: policyNames(g.Policies), Wildcard: wild}); err != nil {
				return err
			}
			if esc := g.EscalationActions(); len(esc) > 0 {
				if err := w.edge(fgEdge{From: c.ARN, To: g.ResourceARN, Rel: relEscalates, Src: "identity",
					Evidence: EvidenceEffective, EvidenceRank: EvidenceRankEffective, Significance: "high",
					Flags: uniqueSorted(flags), Actions: sample(esc, 5), ActionCount: len(esc), Wildcard: wild}); err != nil {
					return err
				}
			}
		}

		for _, pd := range policyDocs(c.AttachedPolicies, c.InlinePolicies) {
			pARN := pd.nodeARN(c.ARN)
			w.node(fgNode{ARN: pARN, Label: fgLabelPolicy, Name: pd.Name, Kind: "policy", Account: policyAccount(pd, c.AccountID),
				Type: pd.Type, Priv: -1, Rank: 1})
			if err := w.edge(fgEdge{From: c.ARN, To: pARN, Rel: relPolicy, Src: "policy",
				Evidence: EvidenceConfigured, EvidenceRank: EvidenceRankConfigured, Basis: pd.Type}); err != nil {
				return err
			}
			if policySeen[pARN] {
				continue
			}
			policySeen[pARN] = true
			for _, g := range GroupByResource(ApplyDenies(ElementsFromStatements(policyStatements(pd.Doc), pd.Name, pd.Type))) {
				wild := isAllResourcesTarget(g.ResourceARN)
				flags := append([]string{}, g.Flags...)
				if wild {
					flags = append(flags, "wildcard_resource_grant")
				}
				if err := w.edge(fgEdge{From: pARN, To: g.ResourceARN, Rel: relGrants, Src: "policy",
					Evidence: EvidenceConfigured, EvidenceRank: EvidenceRankConfigured, Significance: g.Significance(),
					Flags: uniqueSorted(flags), Actions: sample(g.Actions, 5), ActionCount: len(g.Actions), Wildcard: wild}); err != nil {
					return err
				}
			}
		}
		return nil
	})
	if err != nil {
		return err
	}

	// Who can become what: role to role (trust policy and identity permission,
	// upgraded by CloudTrail), plus the rows of trust_edges the policies do not explain.
	assumed := map[string]bool{}
	for _, list := range graph.From {
		for _, ed := range list {
			evidence, observed, last := ed.Evidence, ed.ObservedCount, ed.LastObservedAt
			conds, flags := ed.Conditions, ed.Flags
			if !rb.FamilyEnabled("FAM-13") {
				if ed.PolicyEvidence == "" {
					continue
				}
				evidence, observed, last = ed.PolicyEvidence, 0, nil
			}
			if !rb.FamilyEnabled("FAM-12") {
				conds, flags = nil, nil
			}
			if fa, ta := arnAccount(ed.From), arnAccount(ed.To); fa != "" && ta != "" && fa != ta {
				flags = append(append([]string{}, flags...), "crosses_account_boundary")
			}
			assumed[ed.From+"|"+ed.To] = true
			if err := w.edge(fgEdge{From: ed.From, To: ed.To, Rel: relAssume, Src: "trust", Evidence: evidence,
				EvidenceRank: evidenceRankOf(evidence), Basis: ed.Basis, Flags: flags, Conditions: conds,
				ObservedCount: int64(observed), LastObservedAt: timeString(last)}); err != nil {
				return err
			}
		}
	}
	trustRows, err := src.LoadAssumeTrustEdges(ctx, ds)
	if err != nil {
		return err
	}
	for _, te := range trustRows {
		if te.TargetARN == "" || strings.ContainsAny(te.TargetARN, "*?") || assumed[te.SourceARN+"|"+te.TargetARN] {
			continue
		}
		var flags, conds []string
		if raw := string(te.Conditions); hasConditions(raw) {
			conds, flags = []string{raw}, []string{"trust_conditions_not_evaluated"}
		}
		assumed[te.SourceARN+"|"+te.TargetARN] = true
		if err := w.edge(fgEdge{From: te.SourceARN, To: te.TargetARN, Rel: relAssume, Src: "trust_edges",
			Evidence: EvidenceConfigured, EvidenceRank: EvidenceRankConfigured, Basis: BasisTrustEdgesTable,
			Flags: flags, Conditions: conds}); err != nil {
			return err
		}
	}

	// Entry points: who outside the inventory can become a role (an AWS service, a
	// company sign-in, another account, everyone).
	if err := entryPoints(w, graph, accounts, rb.FamilyEnabled("FAM-12")); err != nil {
		return err
	}

	// Resource policies and KMS grants: access a resource gives to a principal.
	if rb.FamilyEnabled("FAM-14") && gd.Available {
		if err := resourcePolicyEdges(w, t, gd); err != nil {
			return err
		}
	}

	// Resource links: encryption keys, what starts a function, the role it runs as.
	for _, links := range gd.LinksFrom {
		for _, l := range links {
			var rel string
			switch {
			case l.Type == "encrypted_by":
				rel = relEncrypted
			case triggerLinks[l.Type]:
				rel = relTriggers
			case l.Type == "executes_as":
				rel = relRunsAs
				w.node(fgNode{ARN: l.From, Label: fgLabelWorkload, Kind: "workload", Priv: -1, Rank: 1})
			default:
				continue
			}
			if err := w.edge(fgEdge{From: l.From, To: l.To, Rel: rel, Src: "link", Evidence: EvidenceConfigured,
				EvidenceRank: EvidenceRankConfigured, Basis: l.Type}); err != nil {
				return err
			}
		}
	}

	return nil
}

// entryPoints adds the principals a role's trust policy names that are not roles
// of the inventory: they are how an attacker gets in.
func entryPoints(w *fgWriter, graph *AssumeGraph, accounts map[string]bool, withConditions bool) error {
	arns := make([]string, 0, len(graph.Roles))
	for arn := range graph.Roles {
		arns = append(arns, arn)
	}
	sort.Strings(arns)
	for _, arn := range arns {
		role := graph.Roles[arn]
		for _, s := range role.Trust {
			if !s.AssumeCapable || s.NotPrincipal || !strings.EqualFold(s.Effect, "Allow") {
				continue
			}
			var conds, flags []string
			if withConditions {
				conds, flags = ConditionSummaries(s.Conditions), ConditionTokens(s.Conditions)
			}
			for _, p := range s.Principals {
				var pARN, name, kind string
				switch p.Kind {
				case PrincipalService:
					pARN, name, kind = "principal:service:"+p.Value, p.Value, "service"
				case PrincipalFederated:
					pARN, name, kind = "principal:federated:"+p.Value, lastSegment(p.Value), "federated"
				case PrincipalPublic:
					pARN, name, kind = "principal:public", "Anyone (*)", "public"
				case PrincipalAccount:
					if p.Account == "" || accounts[p.Account] {
						continue // an account of the tenant: its roles are already edges
					}
					pARN, name, kind = "principal:account:"+p.Account, "AWS account "+p.Account, "account"
				default:
					continue
				}
				w.node(fgNode{ARN: pARN, Label: fgLabelPrincipal, Name: name, Kind: kind, Priv: -1, Rank: 1})
				if err := w.edge(fgEdge{From: pARN, To: role.ARN, Rel: relAssume, Src: "trust", Evidence: EvidenceConfigured,
					EvidenceRank: EvidenceRankConfigured, Basis: "trust_policy_" + kind, Flags: flags, Conditions: conds}); err != nil {
					return err
				}
			}
		}
	}
	return nil
}

// resourcePolicyEdges adds what resource policies and KMS grants give to a
// principal: named principals, and "everyone" as one public principal.
func resourcePolicyEdges(w *fgWriter, t *traversal, gd *GraphData) error {
	holders := make([]string, 0, len(gd.byPrincipal))
	for h := range gd.byPrincipal {
		holders = append(holders, h)
	}
	sort.Strings(holders)
	for _, holder := range holders {
		for _, g := range gd.resourcePolicyGrants(holder) {
			check := t.checkGrant(holder, g)
			if check.drop {
				continue
			}
			sig := g.Significance()
			if check.downgrade {
				sig = downgradeSignificance(sig)
			}
			flags := append(append([]string{}, g.Flags...), check.flags...)
			if err := w.edge(fgEdge{From: holder, To: g.ResourceARN, Rel: relAccess, Src: "resource_policy",
				Evidence: EvidenceConfigured, EvidenceRank: EvidenceRankConfigured, Significance: sig,
				Flags: uniqueSorted(flags), Actions: sample(g.Actions, 5), ActionCount: len(g.Actions),
				Wildcard: isAllResourcesTarget(g.ResourceARN)}); err != nil {
				return err
			}
		}
	}
	for _, ref := range gd.public {
		s := ref.policy.Statements[ref.stmt]
		res := ref.policy.ResourceARN
		if !strings.EqualFold(s.Effect, "Allow") || gd.awsManagedKey(res) || !openToEveryone(s) {
			continue
		}
		actions := s.Actions
		if len(s.NotActions) > 0 {
			actions = []string{"*"}
		}
		flags := []string{"public_resource_policy"}
		if len(s.Conditions) > 0 {
			flags = append(flags, "grant_has_conditions")
		}
		w.node(fgNode{ARN: "principal:public", Label: fgLabelPrincipal, Name: "Anyone (*)", Kind: "public", Priv: -1, Rank: 1})
		if err := w.edge(fgEdge{From: "principal:public", To: res, Rel: relAccess, Src: "resource_policy",
			Evidence: EvidenceConfigured, EvidenceRank: EvidenceRankConfigured,
			Significance: grantSignificance(actions, res), Flags: flags,
			Actions: sample(actions, 5), ActionCount: len(actions)}); err != nil {
			return err
		}
	}
	keys := make([]string, 0, len(gd.KMSGrants))
	for k := range gd.KMSGrants {
		keys = append(keys, k)
	}
	sort.Strings(keys)
	for _, key := range keys {
		for _, g := range gd.KMSGrants[key] {
			ops := make([]string, 0, len(g.Operations))
			for _, op := range g.Operations {
				ops = append(ops, "kms:"+op)
			}
			if err := w.edge(fgEdge{From: g.Grantee, To: key, Rel: relAccess, Src: "resource_policy",
				Evidence: EvidenceConfigured, EvidenceRank: EvidenceRankConfigured,
				Significance: grantSignificance(ops, key), Flags: []string{"granted_by_kms_grant"},
				Actions: sample(ops, 5), ActionCount: len(ops)}); err != nil {
				return err
			}
		}
	}
	return nil
}

// â”€â”€ Policy documents â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

type storedPolicyDoc struct {
	Name, ARN, Type string
	Doc             json.RawMessage
}

// nodeARN is the policy's node id: its ARN, or, for an inline policy (which has
// none and belongs to one identity), a name scoped to the identity.
func (p storedPolicyDoc) nodeARN(owner string) string {
	if p.ARN != "" && !strings.EqualFold(p.Type, "inline") {
		return p.ARN
	}
	return "inline:" + owner + "#" + p.Name
}

func policyAccount(p storedPolicyDoc, ownerAccount string) string {
	if a := arnAccount(p.ARN); a != "" && !strings.EqualFold(p.Type, "inline") {
		return a
	}
	if strings.HasPrefix(p.ARN, "arn:aws:iam::aws:") {
		return ""
	}
	return ownerAccount
}

// policyDocs lists an identity's attached and inline policies as the collector stored them.
func policyDocs(attached, inline []byte) []storedPolicyDoc {
	var out []storedPolicyDoc
	for i, raw := range [][]byte{attached, inline} {
		if len(raw) == 0 || string(raw) == "null" {
			continue
		}
		var list []storedPolicy
		if json.Unmarshal(raw, &list) != nil {
			continue
		}
		kind := "managed"
		if i == 1 {
			kind = "inline"
		}
		for _, p := range list {
			name := firstNonEmpty(p.Name, nameFromARN(p.ARN))
			if name == "" {
				continue
			}
			if p.Type == "" {
				p.Type = kind
			}
			out = append(out, storedPolicyDoc{Name: name, ARN: p.ARN, Type: p.Type, Doc: p.Document})
		}
	}
	return out
}

// policyStatements parses one stored policy document (it may be a JSON string).
func policyStatements(doc json.RawMessage) []PolicyStatement {
	if len(doc) == 0 || string(doc) == "null" {
		return nil
	}
	b := []byte(doc)
	var asString string
	if json.Unmarshal(b, &asString) == nil {
		b = []byte(asString)
	}
	stmts, err := ParsePolicyDocument(b)
	if err != nil {
		return nil
	}
	return stmts
}

// â”€â”€ Small helpers â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

func credentialKind(c Credential) string {
	switch {
	case strings.EqualFold(c.CredentialType, "access_key"):
		return "access-key"
	case strings.EqualFold(c.CredentialType, "iam_user"):
		return "user"
	}
	return "role"
}

func firstNonEmpty(vals ...string) string {
	for _, v := range vals {
		if v != "" {
			return v
		}
	}
	return ""
}

func lastSegment(s string) string {
	if i := strings.LastIndex(s, "/"); i >= 0 && i < len(s)-1 {
		return s[i+1:]
	}
	return s
}

func sample(in []string, n int) []string {
	if len(in) <= n {
		return append([]string{}, in...)
	}
	return append([]string{}, in[:n]...)
}

func uniqueSorted(in []string) []string {
	seen := map[string]bool{}
	var out []string
	for _, s := range in {
		if s != "" && !seen[s] {
			seen[s] = true
			out = append(out, s)
		}
	}
	sort.Strings(out)
	return out
}

func policyNames(refs []PolicyRef) []string {
	out := make([]string, 0, len(refs))
	for _, r := range refs {
		out = append(out, r.Name)
	}
	return out
}

func timeString(t *time.Time) string {
	if t == nil {
		return ""
	}
	return t.UTC().Format(time.RFC3339)
}
