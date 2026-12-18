package clickhouse

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/ClickHouse/clickhouse-go/v2/lib/driver"
)

// groupsConn answers the fold query with fixed rows and counts the queries.
type groupsConn struct {
	driver.Conn
	queries int
	fail    bool
}

func (c *groupsConn) Query(context.Context, string, ...any) (driver.Rows, error) {
	c.queries++
	if c.fail {
		return nil, errors.New("boom")
	}
	return &groupRows{}, nil
}

var (
	older  = time.Date(2026, 11, 1, 0, 0, 0, 0, time.UTC)
	newer  = time.Date(2026, 12, 1, 0, 0, 0, 0, time.UTC)
	folded = []workloadGroup{
		// One Lambda workload seen under two event identity names.
		{sourceType: "lambda", workloadKey: "wk-1", identityName: "fn-old", newest: older, lastResolved: &older, displayName: "old label"},
		{sourceType: "lambda", workloadKey: "wk-1", identityName: "fn-new", newest: newer, displayName: "new label"},
		// An EC2 instance: its instance ARN wins over its workload key.
		{sourceType: "EC2", instanceARN: "arn:i-1", workloadKey: "wk-1", identityName: "role-a", newest: older, lastResolved: &older},
		// Not requested by anyone.
		{sourceType: "lambda", workloadKey: "other", identityName: "other", newest: newer},
	}
)

type groupRows struct {
	driver.Rows
	i int
}

func (r *groupRows) Next() bool   { r.i++; return r.i <= len(folded) }
func (r *groupRows) Err() error   { return nil }
func (r *groupRows) Close() error { return nil }
func (r *groupRows) Scan(dest ...any) error {
	g := folded[r.i-1]
	*dest[0].(*string), *dest[1].(*string), *dest[2].(*string), *dest[3].(*string) = g.sourceType, g.instanceARN, g.workloadKey, g.identityName
	*dest[4].(*time.Time) = g.newest
	*dest[5].(**time.Time) = g.lastResolved
	*dest[6].(*string) = g.displayName
	return nil
}

func TestReadWorkloadFactsFoldsOnceAndMatchesKeys(t *testing.T) {
	conn := &groupsConn{}
	ctx := context.Background()
	facts, err := ReadWorkloadFacts(ctx, conn, "db.facts_test", []string{"a2", "a1"}, []string{"wk-1", "arn:i-1"})
	if err != nil {
		t.Fatal(err)
	}
	got := map[string]WorkloadFacts{}
	for _, f := range facts {
		got[f.SourceType+"|"+f.Key] = f
	}
	if len(got) != 2 {
		t.Fatalf("want lambda|wk-1 and EC2|arn:i-1, got %v", got)
	}
	l := got["LAMBDA|wk-1"]
	if l.DisplayName != "new label" || l.EventIdentityName != "fn-new" || len(l.IdentityNames) != 2 ||
		l.LastSeen == nil || !l.LastSeen.Equal(older) {
		t.Fatalf("lambda facts: labels and name from the newest event, last seen from the resolved one: %+v", l)
	}
	if _, ok := got["EC2|arn:i-1"]; !ok {
		t.Fatalf("EC2 rows go under their requested instance ARN: %v", got)
	}

	// Another caller of the same tenant, other keys: no second scan.
	byName, _ := ReadWorkloadFacts(ctx, conn, "db.facts_test", []string{"a1", "a2"}, []string{"fn-old"})
	if conn.queries != 1 {
		t.Fatalf("same table and accounts scanned %d times, want 1", conn.queries)
	}
	if len(byName) != 1 || byName[0].Key != "fn-old" || byName[0].DisplayName != "old label" {
		t.Fatalf("requested by identity name alone: %+v", byName)
	}

	bad := &groupsConn{fail: true}
	for i := 0; i < 2; i++ {
		if _, err := ReadWorkloadFacts(ctx, bad, "db.facts_test_fail", []string{"a1"}, []string{"k1"}); err == nil {
			t.Fatal("want the read error")
		}
	}
	if bad.queries != 2 {
		t.Fatalf("a failed read must not be kept: queries=%d, want 2", bad.queries)
	}
}
