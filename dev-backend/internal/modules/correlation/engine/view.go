package engine

import "strings"

// View is what one user may see of the tenant's graph: the accounts and regions
// of their saved selection (Settings). The graph itself, its caches and the
// stored blast radius cover the whole tenant and are shared by every user; the
// View only trims what a request returns, so one user's selection can never
// leak into another's answer.
//
// A nil *View allows everything (no user scope, as in the build and the tests).
// A View with no accounts or no regions allows nothing, like the lists that read
// account_id = ANY('{}').
type View struct {
	accounts map[string]bool
	regions  map[string]bool
}

// globalRegion is the region the inventory records IAM and STS identities under.
const globalRegion = "global"

// NewView builds a View from the resolved selection.
func NewView(accounts, regions []string) *View {
	v := &View{accounts: map[string]bool{}, regions: map[string]bool{}}
	for _, a := range accounts {
		if a = strings.TrimSpace(a); a != "" {
			v.accounts[a] = true
		}
	}
	for _, r := range regions {
		if r = strings.TrimSpace(r); r != "" {
			v.regions[r] = true
		}
	}
	return v
}

// Empty reports that nothing is selected, so nothing may be shown.
func (v *View) Empty() bool {
	return v != nil && (len(v.accounts) == 0 || len(v.regions) == 0)
}

// Accounts and Regions list the selection (for the Neo4j queries).
func (v *View) Accounts() []string { return keys(v.accounts) }
func (v *View) Regions() []string  { return keys(v.regions) }

func keys(m map[string]bool) []string {
	out := make([]string, 0, len(m))
	for k := range m {
		out = append(out, k)
	}
	return out
}

// AllowsAccount reports whether an account id is selected. An empty id and the
// AWS-managed pseudo account "aws" belong to no customer account: they are
// allowed, because they are only ever reached through an in-scope node.
func (v *View) AllowsAccount(account string) bool {
	if v == nil {
		return true
	}
	if v.Empty() {
		return false
	}
	if account == "" || account == "aws" {
		return true
	}
	return v.accounts[account]
}

// AllowsNode reports whether a node of the graph is inside the selection:
//   - "*" and "*:svc" stand for "every resource" of an in-scope grant: allowed;
//   - a service principal (lambda.amazonaws.com) is a leaf: allowed;
//   - an ARN is allowed when its account is selected and, when it carries one,
//     its region is selected (IAM and STS ARNs follow the "global" region);
//   - an account-less ARN (an S3 bucket, an AWS managed policy) is allowed;
//   - anything else cannot be placed in an account, so it is refused.
func (v *View) AllowsNode(arn string) bool {
	if v == nil {
		return true
	}
	if v.Empty() {
		return false
	}
	arn = strings.TrimSpace(arn)
	switch {
	case arn == "":
		return false
	case isAllResourcesTarget(arn):
		return true
	case isServicePrincipalName(arn):
		return true
	case !strings.HasPrefix(arn, "arn:"):
		return false
	}
	parts := strings.SplitN(arn, ":", 6)
	if len(parts) < 6 {
		return false
	}
	account, region, service := parts[4], parts[3], parts[2]
	if !v.AllowsAccount(account) {
		return false
	}
	if region == "" && (service == "iam" || service == "sts") && account != "aws" && account != "" {
		region = globalRegion
	}
	if region != "" && !v.regions[region] {
		return false
	}
	return true
}

func isServicePrincipalName(s string) bool {
	if s == "" || strings.HasPrefix(s, "arn:") {
		return false
	}
	return strings.HasSuffix(s, ".amazonaws.com") || strings.HasSuffix(s, ".amazonaws.com.cn")
}

// NodeRegion is the region stored on a graph node: the ARN's region, "global" for
// IAM and STS, and "" for a resource that carries none (an S3 bucket). The
// access graph build writes it on every node so the reads can filter on it.
func NodeRegion(arn string) string {
	if !strings.HasPrefix(arn, "arn:") {
		return ""
	}
	parts := strings.SplitN(arn, ":", 6)
	if len(parts) < 6 {
		return ""
	}
	if parts[3] != "" {
		return parts[3]
	}
	if (parts[2] == "iam" || parts[2] == "sts") && parts[4] != "" && parts[4] != "aws" {
		return globalRegion
	}
	return ""
}

// ── Neo4j ────────────────────────────────────────────────────────────────────

// cypherVisible is the condition that keeps a node (the Cypher variable alias)
// inside the selection. It needs the parameters from cypherParams. A node with
// no account (an S3 bucket, "every resource") or no region is kept, as in
// AllowsNode; a graph built before nodes carried a region has none, so it is
// then filtered by account only until the next build.
func cypherVisible(alias string) string {
	return `($scoped = false OR ((` + alias + `.account_id IS NULL OR ` + alias + `.account_id = '' OR ` + alias + `.account_id = 'aws' OR ` + alias + `.account_id IN $vacc)` +
		` AND (` + alias + `.region IS NULL OR ` + alias + `.region = '' OR ` + alias + `.region IN $vreg)))`
}

// cypherParams adds the parameters cypherVisible reads. A nil View turns the
// condition off.
func (v *View) cypherParams(p map[string]interface{}) {
	p["scoped"] = v != nil
	if v == nil {
		p["vacc"], p["vreg"] = anys(nil), anys(nil)
		return
	}
	p["vacc"], p["vreg"] = anys(v.Accounts()), anys(v.Regions())
}

// ── Filters applied to results ───────────────────────────────────────────────

// pathInView reports whether every node of a path is inside the selection. A
// path that leaves the selection is dropped whole: it is cut at the boundary.
func (v *View) pathInView(p BlastRadiusPath) bool {
	if !v.AllowsNode(p.SourceARN) {
		return false
	}
	if p.TargetARN != "" && !v.AllowsNode(p.TargetARN) {
		return false
	}
	for _, h := range p.Hops {
		if !v.AllowsNode(h.FromARN) || !v.AllowsNode(h.ToARN) {
			return false
		}
	}
	return true
}

// FilterPaths keeps the paths that stay inside the selection.
func (v *View) FilterPaths(paths []BlastRadiusPath) []BlastRadiusPath {
	if v == nil {
		return paths
	}
	out := make([]BlastRadiusPath, 0, len(paths))
	for _, p := range paths {
		if v.pathInView(p) {
			out = append(out, p)
		}
	}
	return out
}

// scopeBlastRadius returns a copy of a (whole-tenant) result limited to the
// selection, with its summary derived again from the paths that remain. The
// stored or cached original is never changed. A source outside the selection is
// reported as not found.
func (e *Engine) scopeBlastRadius(rb *RuleBook, v *View, res *BlastRadiusResult) (*BlastRadiusResult, error) {
	if v == nil || res == nil {
		return res, nil
	}
	if !v.AllowsNode(res.SourceARN) {
		return nil, ErrCredentialNotFound
	}
	levels := make(map[string]int, len(res.ReachableIdentities))
	for _, id := range res.ReachableIdentities {
		levels[id.ARN] = id.PrivilegeLevel
	}
	cp := *res
	cp.Paths = v.FilterPaths(res.Paths)
	DeriveSummary(&cp, rb.MultiPathEnabled())
	for i := range cp.ReachableIdentities {
		cp.ReachableIdentities[i].PrivilegeLevel = levels[cp.ReachableIdentities[i].ARN]
	}
	return &cp, nil
}

// scopeInbound limits a "who can assume" answer to the selection: principals of
// an account outside it and callers whose chain leaves it are dropped.
func (v *View) scopeInbound(in *InboundResult) (*InboundResult, bool) {
	if v == nil || in == nil {
		return in, in != nil
	}
	if !v.AllowsNode(in.RoleARN) {
		return nil, false
	}
	cp := *in
	cp.Principals = make([]InboundPrincipal, 0, len(in.Principals))
	for _, p := range in.Principals {
		if p.Account != "" && !v.AllowsAccount(p.Account) {
			continue
		}
		if strings.HasPrefix(p.Value, "arn:") && !v.AllowsNode(p.Value) {
			continue
		}
		cp.Principals = append(cp.Principals, p)
	}
	cp.Callers = make([]InboundCaller, 0, len(in.Callers))
	for _, c := range in.Callers {
		ok := v.AllowsNode(c.ARN)
		for _, hop := range c.Path {
			ok = ok && v.AllowsNode(hop)
		}
		if ok {
			cp.Callers = append(cp.Callers, c)
		}
	}
	return &cp, true
}
