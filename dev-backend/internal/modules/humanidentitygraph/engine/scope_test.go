package engine

import (
	"context"
	"os"
	"reflect"
	"testing"
	"time"
)

func TestAccountOfKey(t *testing.T) {
	people := map[string]string{"h1": "111111111111", "h2": ""}
	for key, want := range map[string]string{
		"human:h1":               "111111111111",
		"human:h2":               "", // a person with no account
		"human:unknown":          "",
		"account:222222222222":   "222222222222",
		"account:not-an-account": "",
		"role:arn:aws:iam::333333333333:role/Dev":                   "333333333333",
		"identity:arn:aws:iam::333333333333:user/jane":              "333333333333",
		"principal:arn:aws:iam::444444444444:root":                  "444444444444",
		"policy:arn:aws:iam::555555555555:policy/Custom":            "555555555555",
		"policy:arn:aws:iam::aws:policy/ReadOnlyAccess":             "", // AWS-managed
		"inline-policy:arn:aws:iam::666666666666:role/Dev:p":        "666666666666",
		"resource:arn:aws:s3:::bucket":                              "", // S3 has no account in its ARN
		"resource:arn:aws:lambda:us-east-1:777777777777:function:f": "777777777777",
		"credential:AKIAEXAMPLE":                                    "",
		"group:okta:g1":                                             "",
		"service:s3.amazonaws.com":                                  "",
		"finding:abc":                                               "",
		"nocolon":                                                   "",
	} {
		if got := accountOfKey(key, people); got != want {
			t.Errorf("accountOfKey(%q) = %q, want %q", key, got, want)
		}
	}
}

func TestEdgeAccountPrefersSource(t *testing.T) {
	people := map[string]string{"h1": "111111111111"}
	cross := Edge{SourceKey: "human:h1", TargetKey: "role:arn:aws:iam::222222222222:role/R"}
	if got := edgeAccount(cross, people); got != "111111111111" {
		t.Errorf("a person's edge belongs to the person's account, got %q", got)
	}
	targetOnly := Edge{SourceKey: "group:g", TargetKey: "human:h1"}
	if got := edgeAccount(targetOnly, people); got != "111111111111" {
		t.Errorf("no source account falls back to the target's, got %q", got)
	}
	if got := edgeAccount(Edge{SourceKey: "service:x", TargetKey: "finding:y"}, people); got != "" {
		t.Errorf("no account at all, got %q", got)
	}
}

func TestScopeEdges(t *testing.T) {
	const a, b = "111111111111", "222222222222"
	e := func(src, tgt, account string) Edge { return Edge{SourceKey: src, TargetKey: tgt, AccountID: account} }
	edges := []Edge{
		e("human:a1", "policy:managed", a),     // 0 account A
		e("policy:managed", "action:read", ""), // 1 account-less, reachable from A
		e("action:read", "resource:r", ""),     // 2 account-less, reachable through 1
		e("human:b1", "policy:managed", b),     // 3 account B
		e("policy:other", "action:other", ""),  // 4 account-less, reachable only from nothing
		e("human:b1", "group:g", b),            // 5 account B
		e("group:g", "human:a1", ""),           // 6 account-less, source reached only through B
	}

	if got := scopeEdges(edges, nil); len(got) != len(edges) {
		t.Fatalf("no accounts keeps everything, got %d of %d", len(got), len(edges))
	}

	got := scopeEdges(edges, []string{a})
	want := []Edge{edges[0], edges[1], edges[2]}
	if !reflect.DeepEqual(got, want) {
		t.Errorf("account A: got %v, want %v", got, want)
	}

	got = scopeEdges(edges, []string{b})
	// B's edges, and the account-less edges reachable from them: managed policy
	// actions (1, 2) and the group's link (6).
	want = []Edge{edges[1], edges[2], edges[3], edges[5], edges[6]}
	if !reflect.DeepEqual(got, want) {
		t.Errorf("account B: got %v, want %v", got, want)
	}

	if got := scopeEdges(edges, []string{"333333333333"}); len(got) != 0 {
		t.Errorf("an account with no edges keeps nothing, got %v", got)
	}
}

func TestNewRunMeta(t *testing.T) {
	synced := []Edge{
		{AccountID: "222222222222"}, {AccountID: "111111111111"}, {AccountID: "222222222222"}, {},
	}
	m := newRunMeta(synced, []string{"222222222222", "111111111111"})
	if !reflect.DeepEqual(m.AccountIDs, []string{"222222222222", "111111111111"}) {
		t.Errorf("account_ids = %v", m.AccountIDs)
	}
	if !reflect.DeepEqual(m.Accounts, []string{"111111111111", "222222222222"}) {
		t.Errorf("accounts = %v", m.Accounts)
	}
	if want := map[string]int{"111111111111": 1, "222222222222": 2, UnassignedAccount: 1}; !reflect.DeepEqual(m.EdgesByAccount, want) {
		t.Errorf("edges_by_account = %v, want %v", m.EdgesByAccount, want)
	}
	if empty := newRunMeta(nil, nil); empty.Accounts == nil || empty.EdgesByAccount == nil {
		t.Errorf("an empty sync reports [] and {}, not null: %+v", empty)
	}
}

// A scoped sync removes only its own accounts' stale edges. Writes to and
// deletes every HiEntity in the Neo4j it is pointed at: throwaway only (see
// TestWriteNeo4j for the variables).
func TestWriteScopedNeo4j(t *testing.T) {
	uri := os.Getenv("NHI_HIGRAPH_TEST_NEO4J_URI")
	if uri == "" {
		t.Skip("NHI_HIGRAPH_TEST_NEO4J_URI not set")
	}
	ctx := context.Background()
	c := testClient(t, uri)
	count := func(cypher string) int64 {
		t.Helper()
		records, err := testQuery(ctx, c, cypher)
		if err != nil || len(records) != 1 {
			t.Fatalf("%v (%d rows)", err, len(records))
		}
		n, _ := records[0].Values[0].(int64)
		return n
	}
	if _, err := testQuery(ctx, c, `MATCH (n:HiEntity) DETACH DELETE n`); err != nil {
		t.Fatal(err)
	}

	at := time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC)
	edge := func(src, tgt, account, run string) Edge {
		return Edge{RuleID: 1, Relationship: "R", SourceType: "Human", SourceKey: src, TargetType: "T", TargetKey: tgt,
			SourceRecordID: tgt, RunID: run, FirstSeen: at, LastSeen: at, Tenant: "t1", AccountID: account}
	}
	const a, b = "111111111111", "222222222222"
	// A full sync writes both accounts.
	if err := c.Write(ctx, "t1", "one", []Edge{edge("human:a", "x:1", a, "one"), edge("human:a", "x:2", a, "one"), edge("human:b", "x:3", b, "one")}, nil); err != nil {
		t.Fatal(err)
	}
	// A scoped sync of A no longer finds x:2: only that edge goes; B's edge stays.
	if err := c.WriteScoped(ctx, "t1", "two", []Edge{edge("human:a", "x:1", a, "two")}, nil, []string{a}); err != nil {
		t.Fatal(err)
	}
	if n := count(`MATCH ()-[r:HI_RELATED {accountId:'` + a + `'}]->() RETURN count(r)`); n != 1 {
		t.Errorf("account A edges = %d, want 1", n)
	}
	if n := count(`MATCH ()-[r:HI_RELATED {accountId:'` + b + `'}]->() RETURN count(r)`); n != 1 {
		t.Errorf("account B edges = %d, want 1 (a scoped sync of A must not touch B)", n)
	}
}
