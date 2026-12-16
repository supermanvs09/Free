package engine

import (
	"regexp"
	"slices"
	"strings"
)

// Account scoping of a sync. The rules read the whole tenant; the account
// decides which edges a scoped sync writes and cleans up.

// UnassignedAccount is the key of RunMeta.EdgesByAccount that counts edges no
// AWS account could be worked out for (groups, services, AWS-managed policies).
const UnassignedAccount = "unassigned"

var awsAccountID = regexp.MustCompile(`^\d{12}$`)

// RunMeta says which accounts the edges of a sync belong to.
type RunMeta struct {
	// AccountIDs are the accounts asked for, in the order given; empty for a full sync.
	AccountIDs []string `json:"account_ids,omitempty"`
	// Accounts are the distinct accounts among the edges synced, sorted.
	Accounts []string `json:"accounts"`
	// EdgesByAccount counts the edges synced per account (UnassignedAccount for none).
	EdgesByAccount map[string]int `json:"edges_by_account"`
}

// accountOfARN returns the 12-digit account of an ARN, or "" (AWS-managed
// policies use "aws", S3 buckets have none).
func accountOfARN(arn string) string {
	if !strings.HasPrefix(arn, "arn:") {
		return ""
	}
	parts := strings.SplitN(arn, ":", 6)
	if len(parts) < 5 || !awsAccountID.MatchString(parts[4]) {
		return ""
	}
	return parts[4]
}

// accountOfKey works out the AWS account of a graph node key. humanAccounts maps
// a human's id to their account. Keys that name no account return "".
func accountOfKey(key string, humanAccounts map[string]string) string {
	prefix, rest, ok := strings.Cut(key, ":")
	if !ok {
		return ""
	}
	switch prefix {
	case "human":
		return humanAccounts[rest]
	case "account":
		if awsAccountID.MatchString(rest) {
			return rest
		}
		return ""
	case "identity", "role", "principal", "resource", "credential", "policy", "inline-policy":
		return accountOfARN(rest)
	}
	return ""
}

// edgeAccount is the account of the edge's source, or of its target when the
// source has none.
func edgeAccount(e Edge, humanAccounts map[string]string) string {
	if a := accountOfKey(e.SourceKey, humanAccounts); a != "" {
		return a
	}
	return accountOfKey(e.TargetKey, humanAccounts)
}

// scopeEdges keeps the edges of the given accounts (their AccountID must be set),
// plus the account-less edges reachable from them, so a person's managed-policy
// actions are still written. Edges of other accounts, and anything reached only
// through them, are left out. No accounts means every edge.
func scopeEdges(edges []Edge, accounts []string) []Edge {
	if len(accounts) == 0 {
		return edges
	}
	want := make(map[string]bool, len(accounts))
	for _, a := range accounts {
		want[a] = true
	}

	keep := make([]bool, len(edges))
	reached := map[string]bool{}
	var queue []string
	reach := func(key string) {
		if !reached[key] {
			reached[key] = true
			queue = append(queue, key)
		}
	}
	bySource := map[string][]int{} // account-less edges by their source node
	for i, e := range edges {
		switch {
		case want[e.AccountID]:
			keep[i] = true
			reach(e.SourceKey)
			reach(e.TargetKey)
		case e.AccountID == "":
			bySource[e.SourceKey] = append(bySource[e.SourceKey], i)
		}
	}
	for len(queue) > 0 {
		key := queue[0]
		queue = queue[1:]
		for _, i := range bySource[key] {
			if !keep[i] {
				keep[i] = true
				reach(edges[i].TargetKey)
			}
		}
	}

	out := make([]Edge, 0, len(edges))
	for i, e := range edges {
		if keep[i] {
			out = append(out, e)
		}
	}
	return out
}

// newRunMeta counts the edges synced per account.
func newRunMeta(synced []Edge, asked []string) RunMeta {
	m := RunMeta{AccountIDs: asked, Accounts: []string{}, EdgesByAccount: map[string]int{}}
	for _, e := range synced {
		if e.AccountID == "" {
			m.EdgesByAccount[UnassignedAccount]++
			continue
		}
		if m.EdgesByAccount[e.AccountID] == 0 {
			m.Accounts = append(m.Accounts, e.AccountID)
		}
		m.EdgesByAccount[e.AccountID]++
	}
	slices.Sort(m.Accounts)
	return m
}
