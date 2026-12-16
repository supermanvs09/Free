package engine

import (
	"strings"
	"time"
)

// ExpandFromNav turns the live PostgreSQL view of a node (Navigate) into the
// answer shape of the Neo4j access graph, so a client reads one shape whichever
// store answered. It is what the UI gets while no graph is built yet, or when
// Neo4j is down: the same step around the node, minus the policy nodes.
func ExpandFromNav(v *NavView, opts ExpandOptions) *ExpandResult {
	out := &ExpandResult{Nodes: []FGNode{}, Edges: []FGEdge{}, Groups: []AccessGroup{}, Source: "live", Found: true}
	node := navToFG(v.Node)
	out.Node = &node
	seen := map[string]bool{node.ARN: true}
	add := func(n NavNode) {
		if n.ARN != "" && !seen[n.ARN] {
			seen[n.ARN] = true
			out.Nodes = append(out.Nodes, navToFG(n))
		}
	}
	edge := func(typ, from, to string, e NavEdge) FGEdge {
		fe := FGEdge{Type: typ, Source: from, Target: to, Evidence: e.Evidence, EvidenceRank: evidenceRankOf(e.Evidence),
			Basis: e.Basis, Significance: e.Significance, Flags: e.Limitations, Conditions: e.Conditions,
			Actions: e.Actions, ActionCount: e.ActionCount, ObservedCount: int64(e.ObservedCount)}
		if e.LastObservedAt != nil {
			fe.LastObservedAt = e.LastObservedAt.UTC().Format(time.RFC3339)
		}
		for _, l := range e.Limitations {
			if l == "wildcard_resource_grant" {
				fe.Wildcard = true
			}
		}
		return fe
	}

	if o := v.Outward; o != nil {
		for _, e := range o.Assumes {
			add(e.Peer)
			out.Edges = append(out.Edges, edge(relAssume, node.ARN, e.Peer.ARN, e))
		}
		for _, e := range o.RunsAs {
			add(e.Peer)
			out.Edges = append(out.Edges, edge(relRunsAs, node.ARN, e.Peer.ARN, e))
		}
		for _, e := range o.Escalation {
			add(e.Peer)
			out.Edges = append(out.Edges, edge(relEscalates, node.ARN, e.Peer.ARN, e))
		}
		for _, g := range o.Access.Groups {
			out.Groups = append(out.Groups, AccessGroup{Service: g.Service, Resources: g.Resources, Wildcard: g.Wildcard,
				Significance: g.Significance, Actions: g.Actions})
		}
		if opts.Service != "" {
			for _, e := range o.Access.Items {
				add(e.Peer)
				out.Items = append(out.Items, edge(relAccess, node.ARN, e.Peer.ARN, e))
			}
			out.ItemsTotal = o.Access.Total
		}
	}
	if in := v.Inward; in != nil {
		for _, e := range in.AssumedBy {
			add(e.Peer)
			out.Edges = append(out.Edges, edge(relAssume, e.Peer.ARN, node.ARN, e))
		}
		for _, e := range in.RunsAs {
			add(e.Peer)
			out.Edges = append(out.Edges, edge(relRunsAs, e.Peer.ARN, node.ARN, e))
		}
		// Entry points: who outside the inventory can become this role.
		for _, p := range in.TrustPrincipals {
			var arn, kind, name string
			switch p.Kind {
			case PrincipalService:
				arn, kind, name = "principal:service:"+p.Value, "service", p.Value
			case PrincipalFederated:
				arn, kind, name = "principal:federated:"+p.Value, "federated", lastSegment(p.Value)
			case PrincipalPublic:
				arn, kind, name = "principal:public", "public", "Anyone (*)"
			case PrincipalAccount:
				if p.SameAccount || len(p.Callers) > 0 || p.Account == "" {
					continue
				}
				arn, kind, name = "principal:account:"+p.Account, "account", "AWS account "+p.Account
			default:
				continue
			}
			add(NavNode{ARN: arn, Name: name, Kind: kind})
			out.Edges = append(out.Edges, FGEdge{Type: relAssume, Source: arn, Target: node.ARN, Evidence: EvidenceConfigured,
				EvidenceRank: EvidenceRankConfigured, Basis: "trust_policy_" + kind, Flags: p.Limitations, Conditions: p.Conditions,
				ObservedCount: int64(p.ObservedCount)})
		}
	}
	return out
}

func navToFG(n NavNode) FGNode {
	label := factLabel(n.ARN)
	if n.Kind == "workload" {
		label = fgLabelWorkload
	}
	kind := n.Kind
	if kind == "" || kind == "resource" {
		kind = factKind(n.ARN, label)
	}
	if kind == "service" || kind == "federated" || kind == "account" || kind == "public" {
		label = fgLabelPrincipal
	}
	fg := FGNode{ARN: n.ARN, Name: n.Name, Label: label, Kind: kind, Account: n.Account, Service: serviceOfTarget(n.ARN),
		PrivilegeLevel: n.PrivilegeLevel}
	if fg.Name == "" || isAllResourcesTarget(n.ARN) {
		fg.Name = factName(n.ARN) // "All resources", not the engine's "ALL_RESOURCES"
	}
	return fg
}

// IsPlainResource reports whether an ARN names something that is not an identity
// (a bucket, a key, a policy, "all of S3" ...): the live view has no neighbourhood
// for it, which is an empty answer, not an unknown identity.
func IsPlainResource(arn string) bool {
	l := strings.ToLower(arn)
	if strings.HasPrefix(arn, "principal:") || strings.HasPrefix(arn, "inline:") || isAllResourcesTarget(arn) {
		return true
	}
	return strings.HasPrefix(l, "arn:") && !strings.Contains(l, ":role/") && !strings.Contains(l, ":user/")
}

// NodeOf describes a node from its ARN alone, for an answer that has no neighbourhood.
func NodeOf(arn string) FGNode {
	label := factLabel(arn)
	n := FGNode{ARN: arn, Name: factName(arn), Label: label, Kind: factKind(arn, label), Account: arnAccount(arn)}
	if label != fgLabelPrincipal {
		n.Service = serviceOfTarget(arn)
		if n.Service == "" {
			n.Service = "all-services"
		}
	}
	return n
}
