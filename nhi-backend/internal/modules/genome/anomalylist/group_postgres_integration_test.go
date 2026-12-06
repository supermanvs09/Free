package anomalylist

import (
	"context"
	"database/sql"
	"fmt"
	_ "github.com/lib/pq"
	"nhi-backend-api/internal/modules/genome/common"
	"nhi-backend-api/internal/platform/scope"
	"os"
	"testing"
	"time"
)

// Synthetic PostgreSQL integration test, using the scratch harness scope stub.
func TestSyntheticPostgresGroupParity(t *testing.T) {
	dsn := os.Getenv("GENOME_SYNTHETIC_TEST_DSN")
	if dsn == "" {
		t.Skip("GENOME_SYNTHETIC_TEST_DSN required")
	}
	db, err := sql.Open("postgres", dsn)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	schema := fmt.Sprintf("genome_test_%d", time.Now().UnixNano())
	_, err = db.Exec(`CREATE SCHEMA ` + schema)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Exec(`DROP SCHEMA ` + schema + ` CASCADE`)
	_, err = db.Exec(`CREATE TABLE ` + schema + `.alerts (id bigint PRIMARY KEY, account_id text NOT NULL, source_type text NOT NULL, identity_name text NOT NULL, event_id text NOT NULL,request_id text, dimension text NOT NULL,score float8 NOT NULL,reason text NOT NULL,baseline_value jsonb,observed_value jsonb,identity_metadata jsonb,window_start timestamptz NOT NULL,window_end timestamptz NOT NULL,status text NOT NULL,created_at timestamptz NOT NULL)`)
	if err != nil {
		t.Fatal(err)
	}
	from := time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC)
	to := from.Add(48 * time.Hour)
	type row struct {
		account, dimension, status string
		value                      any
		timestamp                  time.Time
	}
	rows := []row{
		{"a", "frequency", "open", `{"a":1,"b":2}`, from}, {"a", "frequency", "open", `{"b":2.0,"a":1.0}`, from.Add(25 * time.Hour)},
		{"a", "resource", "open", `{"a":1,"b":2}`, from.Add(time.Hour)}, {"a", "frequency", "closed", `{"a":1,"b":2}`, from.Add(time.Hour)},
		{"a", "frequency", "open", `"1"`, from.Add(time.Hour)}, {"a", "frequency", "open", `1`, from.Add(time.Hour)},
		{"a", "frequency", "open", nil, from.Add(time.Hour)}, {"a", "frequency", "open", `null`, from.Add(time.Hour)},
		{"b", "frequency", "open", `1`, from.Add(time.Hour)}, {"c", "frequency", "open", `1`, from.Add(time.Hour)},
		{"a", "frequency", "open", `999`, to}, {"a", "frequency", "open", `999`, from.Add(-time.Second)},
	}
	for i, r := range rows {
		_, err = db.Exec(`INSERT INTO `+schema+`.alerts VALUES ($1,$2,'EC2','same','',NULL,$3,0,'',NULL,$4,NULL,$5,$5,$6,$5)`, i+1, r.account, r.dimension, r.value, r.timestamp, r.status)
		if err != nil {
			t.Fatal(err)
		}
	}
	sc := &scope.DataScope{DB: db, Schema: schema, AccountIDs: []string{"a", "b"}}
	keys := []common.ScopedMonitoringKey{{AccountID: "a", SourceType: "EC2", IdentityName: "same"}, {AccountID: "b", SourceType: "EC2", IdentityName: "same"}, {AccountID: "c", SourceType: "EC2", IdentityName: "same"}}
	stats, err := common.GroupedAnomalyStats(context.Background(), sc, keys, from, to)
	if err != nil {
		t.Fatal(err)
	}
	counts := map[string]int{}
	for _, v := range stats {
		counts[v.Key.AccountID+"/"+v.Dimension+"/"+v.State] += v.Count
	}
	expected := map[string]int{"a/frequency/open": 4, "a/resource/open": 1, "a/frequency/closed": 1, "b/frequency/open": 1}
	for k, n := range expected {
		if counts[k] != n {
			t.Fatalf("%s: %d want %d (all %v)", k, counts[k], n, counts)
		}
	}
	if len(counts) != len(expected) {
		t.Fatalf("unexpected groups %v", counts)
	}
	refs := map[identityKey]common.AnomalyIdentityRef{{"a", "EC2", "same"}: {SourceType: "EC2", IdentityName: "same"}, {"b", "EC2", "same"}: {SourceType: "EC2", IdentityName: "same"}}
	filter := Filter{Accounts: sc.AccountIDs, From: &from, To: &to}
	groups := map[groupedKey]*aggregate{}
	staging := map[groupedKey]int64{}
	var after *common.AlertCursor
	for {
		batch, err := NewRepository().Batch(context.Background(), sc, filter, after, 2)
		if err != nil {
			t.Fatal(err)
		}
		if len(batch) == 0 {
			break
		}
		staged, _, err := stageBatch(batch, refs, staging, "")
		if err != nil {
			t.Fatal(err)
		}
		for _, v := range staged {
			addGroupedAlert(groups, v.alert, v.ref, v.valueKey, v.raw, nil)
		}
		last := batch[len(batch)-1].Row
		after = &common.AlertCursor{CreatedAt: last.CreatedAt, ID: last.ID}
	}
	got := map[string]int{}
	for k := range groups {
		got[k.identity.account+"/"+k.dimension+"/"+k.state]++
	}
	for k, n := range counts {
		if got[k] != n {
			t.Fatalf("PG/Go mismatch %s PG=%d Go=%d", k, n, got[k])
		}
	}
	if len(got) != len(counts) {
		t.Fatalf("unexpected Go groups: %v", got)
	}
	onlyB := filter
	onlyB.ScopedKeys = []common.ScopedMonitoringKey{{AccountID: "b", SourceType: "EC2", IdentityName: "same"}}
	batch, err := NewRepository().Batch(context.Background(), sc, onlyB, nil, 100)
	if err != nil {
		t.Fatal(err)
	}
	if len(batch) != 1 || batch[0].AccountID != "b" {
		t.Fatalf("scoped batch leaked: %+v", batch)
	}
	empty := filter
	empty.ScopedKeys = []common.ScopedMonitoringKey{}
	batch, err = NewRepository().Batch(context.Background(), sc, empty, nil, 100)
	if err != nil {
		t.Fatal(err)
	}
	if len(batch) != 0 {
		t.Fatalf("empty scope leaked: %+v", batch)
	}
	response := nestedResponse(groups, "", 1, 1)
	if response.TotalCount != 7 || response.TotalIdentities != 2 || response.PageCount != 2 {
		t.Fatalf("pagination metadata: %+v", response)
	}
}
