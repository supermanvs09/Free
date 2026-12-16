// Package humanidentitygraph serves the human-identity correlation graph
// API: a fixed 36-rule registry (ported from the standalone
// aws-human-identity-correlation-engine-full project) that derives
// human-identity-to-AWS-access relationships from this tenant's own data and
// writes them into Neo4j, plus two read endpoints over the resulting graph.
//
// Three endpoints, all tenant-wide (the tenant comes from the JWT):
//
//	GET  /human-identity-graph/humans  every human identity, for picking one to query
//	                                   (?account_id=<id>[,<id>...] limits it to those AWS accounts)
//	GET  /human-identity-graph/graph   the graph around one human (?human=<id>)
//	POST /human-identity-graph/sync    re-run the rule registry and refresh the graph
//	                                   (?account_id=<id>[,<id>...] writes only those accounts' edges)
package humanidentitygraph

import (
	"slices"

	"nhi-backend-api/internal/modules/humanidentitygraph/engine"
)

const (
	codeInvalid      = "invalid_parameter"
	codeUnauthorized = "unauthorized"
	codeInternal     = "internal"
	codeConflict     = "conflict"
	codeUnavailable  = "unavailable"
)

type envelope struct {
	Data any `json:"data"`
}

type errorEnvelope struct {
	Error errorBody `json:"error"`
}

type errorBody struct {
	Code    string `json:"code"`
	Message string `json:"message"`
	Field   string `json:"field,omitempty"`
}

// HumansResponse is the GET /humans response. Meta comes last: it says which
// accounts the data belongs to.
type HumansResponse struct {
	Data []engine.HumanSummary `json:"data"`
	Meta HumansMeta            `json:"meta"`
}

// HumansMeta describes the accounts behind HumansResponse.Data.
type HumansMeta struct {
	// AccountIDs are the accounts asked for with ?account_id=, in the order given;
	// left out when the request had no filter.
	AccountIDs []string `json:"account_ids,omitempty"`
	// Accounts are the distinct accounts present in Data, sorted.
	Accounts   []string `json:"accounts"`
	Total      int      `json:"total"`
	Page       int      `json:"page"`
	PageSize   int      `json:"page_size"`
	TotalPages int      `json:"total_pages"`
}

// newHumansResponse builds the response for the humans found and the accounts asked for.
func newHumansResponse(humans []engine.HumanSummary, asked []string) HumansResponse {
	seen := map[string]bool{}
	accounts := []string{}
	for _, h := range humans {
		if h.AccountID != "" && !seen[h.AccountID] {
			seen[h.AccountID] = true
			accounts = append(accounts, h.AccountID)
		}
	}
	slices.Sort(accounts)
	if humans == nil {
		humans = []engine.HumanSummary{}
	}
	return HumansResponse{Data: humans, Meta: HumansMeta{AccountIDs: asked, Accounts: accounts, Total: len(humans)}}
}

// GraphResponse is the GET /graph response.
type GraphResponse struct {
	*engine.Subgraph
	// Shared lists who else holds the person's policies, groups and roles.
	Shared []engine.SharedItem `json:"shared"`
}
