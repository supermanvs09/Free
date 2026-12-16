package engine

import (
	"context"
	"os"
	"slices"
	"strings"
	"testing"
	"time"
)

func TestNormalizeKey(t *testing.T) {
	const role, user = "arn:aws:iam::111111111111:role/path/R", "arn:aws:iam::111111111111:user/u"
	for _, tc := range []struct{ key, typ, wantKey, wantType string }{
		{"principal:" + role, "Principal", "role:" + role, "IAMRole"},
		{"identity:" + role, "Identity", "role:" + role, "IAMRole"},
		{"role:" + role, "IAMRole", "role:" + role, "IAMRole"},
		{"principal:" + user, "IAMUser", "identity:" + user, "AWSIdentity"},
		{"identity:" + user, "AWSIdentity", "identity:" + user, "AWSIdentity"},
		{"principal:arn:aws:iam::111111111111:root", "AWSAccount", "principal:arn:aws:iam::111111111111:root", "AWSAccount"},
		{"principal:ec2.amazonaws.com", "AWSService", "principal:ec2.amazonaws.com", "AWSService"},
		{"resource-policy:" + role, "ResourcePolicy", "resource-policy:" + role, "ResourcePolicy"},
		{"inline-policy:" + role + ":p", "InlinePolicy", "inline-policy:" + role + ":p", "InlinePolicy"},
		{"", "", "", ""},
	} {
		if k, typ := normalizeKey(tc.key, tc.typ); k != tc.wantKey || typ != tc.wantType {
			t.Errorf("normalizeKey(%q) = %q, %q; want %q, %q", tc.key, k, typ, tc.wantKey, tc.wantType)
		}
	}
}

func TestCollapseSessionsOwnOnly(t *testing.T) {
	edge := func(src, srcType, rel, tgt, tgtType string) SubgraphEdge {
		return SubgraphEdge{SourceKey: src, SourceType: srcType, RelationshipType: rel, TargetKey: tgt, TargetType: tgtType}
	}
	sg := collapseSessions(&Subgraph{Edges: []SubgraphEdge{
		edge("human:me", "Human", "INITIATES", "session:mine", "Session"),
		edge("session:mine", "Session", "ASSUMES", "role:mine", "IAMRole"),
		edge("session:other", "Session", "ASSUMES", "role:other", "IAMRole"),
	}}, "human:me")
	if len(sg.Edges) != 1 || sg.Edges[0].TargetKey != "role:mine" || sg.Edges[0].SourceKey != "human:me" {
		t.Errorf("edges = %+v", sg.Edges)
	}
}

func TestBuildShared(t *testing.T) {
	people := []HumanSummary{{ID: "me"}, {ID: "b", UserName: "bo", AccountID: "2"}, {ID: "a", UserName: "al", AccountID: "1"}}
	used := func(at string) Connection {
		return Connection{ItemKey: "role:r", EntityType: "IAMRole", HolderKey: "human:a", How: HowUsed, Evidence: `{"started_at":"` + at + `"}`}
	}
	got := BuildShared("human:me", []Connection{
		used("2026-02-01T00:00:00+00:00"),
		used("2026-03-01T00:00:00+00:00"),
		used("2026-01-01T00:00:00+00:00"),
		{ItemKey: "policy:p", EntityType: "ManagedPolicy", HolderKey: "human:b", How: HowDirect},
		{ItemKey: "policy:p", EntityType: "ManagedPolicy", HolderKey: "human:a", How: HowDirect},
		{ItemKey: "policy:p", EntityType: "ManagedPolicy", HolderKey: "human:me", How: HowDirect},
		{ItemKey: "group:g", EntityType: "Group", HolderKey: "human:deleted-or-foreign", How: HowMember},
	}, people)

	if len(got) != 2 || got[0].Key != "policy:p" || got[1].Key != "role:r" {
		t.Fatalf("items = %+v", got)
	}
	if h := got[0].Holders; len(h) != 2 || h[0].UserName != "al" || h[1].UserName != "bo" || h[0].LastUsed != nil {
		t.Errorf("policy holders = %+v", h)
	}
	if h := got[1].Holders; len(h) != 1 || h[0].LastUsed == nil || !strings.HasPrefix(*h[0].LastUsed, "2026-03-01") {
		t.Errorf("role holders = %+v", h)
	}
	if empty := BuildShared("human:me", nil, people); empty == nil || len(empty) != 0 {
		t.Errorf("no connections must give an empty list, got %#v", empty)
	}
}

// Two tenants in one throwaway Neo4j (see TestWriteNeo4j for how to run).
func TestTenantsStaleAndSharedNeo4j(t *testing.T) {
	uri := os.Getenv("NHI_HIGRAPH_TEST_NEO4J_URI")
	if uri == "" {
		t.Skip("NHI_HIGRAPH_TEST_NEO4J_URI not set")
	}
	ctx := context.Background()
	c := testClient(t, uri)
	if _, err := testQuery(ctx, c, `MATCH (n:HiEntity) DETACH DELETE n`); err != nil {
		t.Fatal(err)
	}
	if err := c.EnsureSchema(ctx); err != nil {
		t.Fatal(err)
	}

	const policy = "policy:arn:aws:iam::aws:policy/Shared"
	edge := func(tenant, run string, rule int, rel, src, srcType, tgt, tgtType string) Edge {
		return Edge{
			Tenant: tenant, RunID: run, RuleID: rule, Relationship: rel, SourceKey: src, SourceType: srcType,
			TargetKey: tgt, TargetType: tgtType, FirstSeen: time.Now(), LastSeen: time.Now(),
		}
	}
	t1 := func(run string) []Edge {
		return []Edge{
			edge("t1", run, 3, "ATTACHED_TO", "human:me", "Human", policy, "ManagedPolicy"),
			edge("t1", run, 3, "ATTACHED_TO", "human:mate", "Human", policy, "ManagedPolicy"),
			edge("t1", run, 2, "MEMBER_OF", "human:me", "Human", "group:g", "Group"),
			edge("t1", run, 25, "CONTAINS_MEMBER", "group:g", "Group", "human:mate", "Human"),
			edge("t1", run, 2, "MEMBER_OF", "human:mate", "Human", "group:g", "Group"),
			edge("t1", run, 10, "INITIATES", "human:mate", "Human", "session:1", "Session"),
			edge("t1", run, 11, "ASSUMES", "session:1", "Session", "role:mates", "IAMRole"),
		}
	}
	write := func(tenant, run string, edges []Edge, keep []int) {
		t.Helper()
		if err := c.Write(ctx, tenant, run, edges, keep); err != nil {
			t.Fatal(err)
		}
	}
	write("t1", "1", t1("1"), nil)
	// The other tenant shares the AWS managed policy's node.
	write("t2", "1", []Edge{
		edge("t2", "1", 3, "ATTACHED_TO", "human:stranger", "Human", policy, "ManagedPolicy"),
		edge("t2", "1", 7, "ALLOWS", policy, "ManagedPolicy", "action:t2", "ActionResource"),
	}, nil)

	keys := func(tenant string) []string {
		t.Helper()
		sg, err := c.Subgraph(ctx, tenant, "human:me", 4)
		if err != nil {
			t.Fatal(err)
		}
		var out []string
		for _, n := range sg.Nodes {
			out = append(out, n.Key)
		}
		slices.Sort(out)
		return out
	}
	// Neither the teammate, the teammate's role nor the other tenant's data.
	if got, want := keys("t1"), []string{"group:g", "human:me", policy}; !slices.Equal(got, want) {
		t.Errorf("graph = %v, want %v", got, want)
	}

	holders := func() []string {
		t.Helper()
		got, err := c.Connections(ctx, "t1", "human:me")
		if err != nil {
			t.Fatal(err)
		}
		var out []string
		for _, x := range got {
			out = append(out, x.ItemKey+" "+x.HolderKey+" "+x.How)
		}
		slices.Sort(out)
		return out
	}
	if got, want := holders(), []string{"group:g human:mate member", policy + " human:mate direct"}; !slices.Equal(got, want) {
		t.Errorf("holders = %v, want %v", got, want)
	}

	// The teammate loses the policy; the group rules fail this run.
	next := []Edge{t1("2")[0], t1("2")[5], t1("2")[6]}
	write("t1", "2", next, []int{2, 25})
	if got, want := holders(), []string{"group:g human:mate member"}; !slices.Equal(got, want) {
		t.Errorf("after removal: holders = %v, want %v", got, want)
	}
	other, err := c.Counts(ctx, "t2")
	if err != nil || other["relationships"] != 2 {
		t.Errorf("other tenant counts = %v, %v", other, err)
	}

	// Nothing left in the source: every edge of the tenant goes, no other does.
	write("t1", "3", nil, nil)
	counts, err := c.Counts(ctx, "t1")
	if err != nil || counts["relationships"] != 0 || counts["nodes"] != 0 {
		t.Errorf("counts = %v, %v", counts, err)
	}
	if other, _ := c.Counts(ctx, "t2"); other["relationships"] != 2 {
		t.Errorf("other tenant counts = %v", other)
	}
}

// Role holders, both ways, through the same keys the rules produce.
func TestRoleHoldersNeo4j(t *testing.T) {
	uri := os.Getenv("NHI_HIGRAPH_TEST_NEO4J_URI")
	if uri == "" {
		t.Skip("NHI_HIGRAPH_TEST_NEO4J_URI not set")
	}
	ctx := context.Background()
	c := testClient(t, uri)
	if _, err := testQuery(ctx, c, `MATCH (n:HiEntity) DETACH DELETE n`); err != nil {
		t.Fatal(err)
	}

	const roleARN = "arn:aws:iam::111111111111:role/R"
	var edges []Edge
	add := func(rule int, rel, src, srcType, tgt, tgtType, evidence string) {
		r := normalizeRow(Row{SrcKey: src, SrcType: srcType, TgtKey: tgt, TgtType: tgtType})
		edges = append(edges, Edge{
			Tenant: "t1", RunID: "1", RuleID: rule, Relationship: rel, Evidence: evidence, SourceRecordID: evidence,
			SourceKey: r.SrcKey, SourceType: r.SrcType, TargetKey: r.TgtKey, TargetType: r.TgtType,
		})
	}
	// "me" is only trusted; "mate" used the role twice; "third" is trusted.
	for _, who := range []string{"me", "third"} {
		user := "arn:aws:iam::111111111111:user/" + who
		add(1, "HAS_IDENTITY", "human:"+who, "Human", "identity:"+user, "AWSIdentity", "")
		add(8, "CAN_ASSUME", "principal:"+user, "IAMUser", "role:"+roleARN, "IAMRole", "")
	}
	for i, at := range []string{"2026-01-01T00:00:00+00:00", "2026-05-01T00:00:00+00:00"} {
		session := []string{"session:1", "session:2"}[i]
		add(10, "INITIATES", "human:mate", "Human", session, "Session", "")
		add(11, "ASSUMES", session, "Session", "role:"+roleARN, "IAMRole", `{"started_at":"`+at+`"}`)
	}
	if err := c.Write(ctx, "t1", "1", edges, nil); err != nil {
		t.Fatal(err)
	}

	found, err := c.Connections(ctx, "t1", "human:me")
	if err != nil {
		t.Fatal(err)
	}
	items := BuildShared("human:me", found, []HumanSummary{{ID: "me"}, {ID: "mate", UserName: "mate"}, {ID: "third", UserName: "third"}})
	if len(items) != 1 || items[0].Key != "role:"+roleARN || len(items[0].Holders) != 2 {
		t.Fatalf("items = %+v", items)
	}
	mate, third := items[0].Holders[0], items[0].Holders[1]
	if mate.How != HowUsed || mate.LastUsed == nil || *mate.LastUsed != "2026-05-01T00:00:00+00:00" {
		t.Errorf("mate = %+v", mate)
	}
	if third.How != HowTrusted || third.LastUsed != nil {
		t.Errorf("third = %+v", third)
	}

	// The trusted role is in the person's graph, reached through their own user.
	sg, err := c.Subgraph(ctx, "t1", "human:me", 4)
	if err != nil {
		t.Fatal(err)
	}
	if !slices.ContainsFunc(sg.Nodes, func(n SubgraphNode) bool { return n.Key == "role:"+roleARN }) {
		t.Errorf("role missing from the graph: %+v", sg.Nodes)
	}
}
