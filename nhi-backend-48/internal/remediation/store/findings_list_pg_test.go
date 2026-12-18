package store

import (
	"context"
	"fmt"
	"os"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
)

// A fixed finding carries the newest plan that fixed it (or undid the fix), so
// the page can open it for before/after and the undo; an open finding none.
// REMEDIATION_TEST_DSN points at a throwaway Postgres.
func TestFixedFindingCarriesItsFixPlan(t *testing.T) {
	dsn := os.Getenv("REMEDIATION_TEST_DSN")
	if dsn == "" {
		t.Skip("REMEDIATION_TEST_DSN required")
	}
	ctx := context.Background()
	pool, err := pgxpool.New(ctx, dsn)
	if err != nil {
		t.Fatal(err)
	}
	defer pool.Close()
	schema := fmt.Sprintf("rem_test_%d", time.Now().UnixNano())
	const tenant = "11111111-1111-1111-1111-111111111111"
	exec := func(q string) {
		t.Helper()
		if _, err := pool.Exec(ctx, q); err != nil {
			t.Fatalf("%v\n%s", err, q)
		}
	}
	exec(`CREATE SCHEMA ` + schema)
	defer pool.Exec(ctx, `DROP SCHEMA `+schema+` CASCADE`)
	exec(`CREATE TABLE ` + schema + `.ispm_nhi_findings (finding_id uuid, tenant_id uuid, account_id text, rule_id text, rule_name text, severity text,
		status text, title text, identity_name text, identity_type text, identity_class text, risk_score numeric, first_seen timestamptz DEFAULT now(),
		resolved_at timestamptz, updated_at timestamptz DEFAULT now())`)
	exec(`CREATE TABLE ` + schema + `.remediation_plans (plan_id uuid, tenant_id uuid, finding_ids uuid[], status text, mode text, created_at timestamptz)`)
	exec(`INSERT INTO ` + schema + `.ispm_nhi_findings (finding_id, tenant_id, rule_id, severity, status, resolved_at) VALUES
		('f0000000-0000-0000-0000-000000000001', '` + tenant + `', 'IAM-01', 'High', 'RESOLVED', now()),
		('f0000000-0000-0000-0000-000000000002', '` + tenant + `', 'IAM-02', 'High', 'RESOLVED', now()),
		('f0000000-0000-0000-0000-000000000003', '` + tenant + `', 'IAM-03', 'High', 'OPEN', NULL)`)
	exec(`INSERT INTO ` + schema + `.remediation_plans VALUES
		('a0000000-0000-0000-0000-000000000001', '` + tenant + `', '{f0000000-0000-0000-0000-000000000001}', 'CANCELLED', 'GUIDED', now() - interval '2 day'),
		('a0000000-0000-0000-0000-000000000002', '` + tenant + `', '{f0000000-0000-0000-0000-000000000001}', 'RESOLVED', 'ONE_CLICK', now() - interval '1 day'),
		('a0000000-0000-0000-0000-000000000003', '` + tenant + `', '{f0000000-0000-0000-0000-000000000002}', 'MANUALLY_DONE', 'GUIDED', now() - interval '3 day'),
		('a0000000-0000-0000-0000-000000000004', '` + tenant + `', '{f0000000-0000-0000-0000-000000000002}', 'ROLLED_BACK', 'ONE_CLICK', now()),
		('a0000000-0000-0000-0000-000000000005', '` + tenant + `', '{f0000000-0000-0000-0000-000000000003}', 'RESOLVED', 'ONE_CLICK', now())`)
	s := &Store{pool: pool, TenantID: tenant, eng: schema, src: schema}

	fixed, total, err := s.ListFindings(ctx, FindingListFilter{Status: "RESOLVED"})
	if err != nil {
		t.Fatal(err)
	}
	got := map[string]string{}
	for _, r := range fixed {
		if r.FixPlan != nil {
			got[r.RuleID] = r.FixPlan.PlanID[len(r.FixPlan.PlanID)-1:] + " " + r.FixPlan.Status + " " + r.FixPlan.Mode
		}
	}
	if total != 2 || got["IAM-01"] != "2 RESOLVED ONE_CLICK" || got["IAM-02"] != "4 ROLLED_BACK ONE_CLICK" {
		t.Fatalf("total %d, fix plans %v", total, got)
	}
	open, _, err := s.ListFindings(ctx, FindingListFilter{Status: "OPEN"})
	if err != nil {
		t.Fatal(err)
	}
	if len(open) != 1 || open[0].FixPlan != nil {
		t.Fatalf("open finding must carry no fix plan: %+v", open)
	}
}
