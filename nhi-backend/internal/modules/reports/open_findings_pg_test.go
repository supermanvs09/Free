package reports

import (
	"bytes"
	"context"
	"database/sql"
	"fmt"
	"os"
	"testing"
	"time"

	_ "github.com/jackc/pgx/v5/stdlib"

	"nhi-backend-api/internal/platform/scope"
)

// Open findings no posture check carries (role findings, IAM-17) reach the
// report: on their scored identity when there is one, else as an unscored
// identity. REPORTS_TEST_DSN points at a throwaway Postgres.
func TestOpenFindingsJoinTheReport(t *testing.T) {
	dsn := os.Getenv("REPORTS_TEST_DSN")
	if dsn == "" {
		t.Skip("REPORTS_TEST_DSN required")
	}
	db, err := sql.Open("pgx", dsn)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	schema := fmt.Sprintf("reports_test_%d", time.Now().UnixNano())
	const tenant = "11111111-1111-1111-1111-111111111111"
	exec := func(q string) {
		t.Helper()
		if _, err := db.Exec(q); err != nil {
			t.Fatalf("%v\n%s", err, q)
		}
	}
	exec(`CREATE SCHEMA ` + schema)
	defer db.Exec(`DROP SCHEMA ` + schema + ` CASCADE`)
	exec(`CREATE TABLE ` + schema + `.ispm_identity_posture (tenant_id uuid, identity_id text, identity_arn text, identity_name text, identity_type text,
		identity_class text, account_id text, account_name text, score smallint, band text, score_change_30d smallint)`)
	exec(`CREATE TABLE ` + schema + `.ispm_identity_checks (tenant_id uuid, identity_id text, rule_id text, account_id text, status text, severity text,
		pillar_code text, points_lost int, finding_id uuid, detail text, failing_since timestamptz)`)
	// the engine's dashboard cache, as in tenant-onboarding/sql/tenant_schema.sql
	exec(`CREATE TABLE ` + schema + `.ispm_nhi_dashboard_cache (tenant_id uuid NOT NULL, computed_at timestamp with time zone DEFAULT now() NOT NULL, total_identities integer DEFAULT 0 NOT NULL, total_findings integer DEFAULT 0 NOT NULL, critical_count integer DEFAULT 0 NOT NULL, high_count integer DEFAULT 0 NOT NULL, medium_count integer DEFAULT 0 NOT NULL, low_count integer DEFAULT 0 NOT NULL, resolved_last_7d integer DEFAULT 0 NOT NULL, new_last_7d integer DEFAULT 0 NOT NULL, by_category jsonb DEFAULT '{}'::jsonb NOT NULL, by_account jsonb DEFAULT '{}'::jsonb NOT NULL, by_identity_type jsonb DEFAULT '{}'::jsonb NOT NULL, severity_trend jsonb DEFAULT '[]'::jsonb NOT NULL, top_risky_identities jsonb DEFAULT '[]'::jsonb NOT NULL, top_failing_rules jsonb DEFAULT '[]'::jsonb NOT NULL, compliance_scores jsonb DEFAULT '{}'::jsonb NOT NULL, posture_score numeric(5,1) DEFAULT 0 NOT NULL, snapshot_date date DEFAULT CURRENT_DATE NOT NULL, last_scan_id uuid, posture_attack_path numeric(5,1), posture_excessive_permissions numeric(5,1), posture_trust_assume numeric(5,1), posture_credential_hygiene numeric(5,1), posture_data_exposure numeric(5,1), posture_behavioral_anomaly numeric(5,1), posture_cross_account numeric(5,1), posture_workload_misconfig numeric(5,1), posture_lifecycle numeric(5,1), posture_governance numeric(5,1), posture_by_category jsonb DEFAULT '{}'::jsonb NOT NULL, posture_cicd_pipeline numeric(5,1), fleet_score numeric(5,1), fleet_grade character(1), fleet_band character varying(10), identities_scored integer, band_healthy integer, band_fair integer, band_poor integer, band_critical integer, identities_with jsonb DEFAULT '{}'::jsonb NOT NULL, pillar_summary jsonb DEFAULT '{}'::jsonb NOT NULL, quick_wins jsonb DEFAULT '[]'::jsonb NOT NULL, weakest_identities jsonb DEFAULT '[]'::jsonb NOT NULL, by_functional_class jsonb DEFAULT '{}'::jsonb NOT NULL, by_account_mean jsonb DEFAULT '{}'::jsonb NOT NULL, posture_encryption_keys numeric(5,1), posture_multi_region numeric(5,1), posture_third_party numeric(5,1), posture_service_misconfig numeric(5,1), posture_logging_detection numeric(5,1), posture_session_controls numeric(5,1), posture_federation_trust numeric(5,1), posture_dependency_chain numeric(5,1), identity_class text)`)
	exec(`CREATE TABLE ` + schema + `.ispm_rule_weights (rule_id text, rule_name text, category_code text, description text, fix_label text, check_title text)`)
	// as in tenant-onboarding/sql/tenant_schema.sql, plus identity_class (added since)
	exec(`CREATE TABLE ` + schema + `.ispm_nhi_findings (finding_id uuid NOT NULL, tenant_id uuid NOT NULL, account_id character varying(32), rule_id character varying(32) NOT NULL, rule_name character varying(255), rule_category character varying(64), severity character varying(10) NOT NULL, identity_id text, identity_name character varying(512), identity_type character varying(64), credential_arn text, title text, description text, evidence jsonb DEFAULT '{}'::jsonb NOT NULL, risk_explanation text, remediation text, status character varying(16) DEFAULT 'OPEN'::character varying NOT NULL, first_seen timestamp with time zone DEFAULT now() NOT NULL, last_seen timestamp with time zone DEFAULT now() NOT NULL, resolved_at timestamp with time zone, scan_count integer DEFAULT 1 NOT NULL, last_scan_id uuid, assigned_to character varying(255), notes text, accepted_reason text, suppressed_until timestamp with time zone, finding_key character varying(64), related_findings uuid[] DEFAULT '{}'::uuid[] NOT NULL, compliance_tags text[] DEFAULT '{}'::text[] NOT NULL, created_at timestamp with time zone DEFAULT now() NOT NULL, updated_at timestamp with time zone DEFAULT now() NOT NULL, risk_score numeric(5,1) DEFAULT 0 NOT NULL, identity_class text)`)
	exec(`INSERT INTO ` + schema + `.ispm_identity_posture VALUES
		('` + tenant + `', 'id-1', 'arn:aws:iam::111111111111:user/web-1', 'web-1', 'iam_user', 'NHI', '111111111111', 'prod', 45, 'POOR', 0),
		('` + tenant + `', 'id-2', 'arn:aws:iam::111111111111:user/alice', 'alice', 'iam_user', 'HUMAN', '111111111111', 'prod', 90, 'HEALTHY', 0),
		('` + tenant + `', 'id-3', 'arn:aws:iam::111111111111:role/scored-role', 'scored-role', 'iam_role', 'NHI', '111111111111', 'prod', 70, 'FAIR', 0)`)
	exec(`INSERT INTO ` + schema + `.ispm_identity_checks VALUES
		('` + tenant + `', 'id-1', 'IAM-01', '111111111111', 'FAIL', 'High', 'access', 10, 'f0000000-0000-0000-0000-000000000001', 'old key', now()),
		('` + tenant + `', 'id-1', 'IAM-02', '111111111111', 'FAIL', 'Low', 'access', 2, NULL, 'no tags', now()),
		('` + tenant + `', 'id-2', 'IAM-03', '111111111111', 'PASS', 'Low', 'access', 0, NULL, '', now())`)
	exec(`INSERT INTO ` + schema + `.ispm_rule_weights VALUES ('IAM-17', 'Trust external/untrusted account', 'trust', 'Roles trusting outside accounts', 'Remove the outside principal', '')`)
	f := func(id, rule, sev, identityID, name, typ, status string) string {
		return fmt.Sprintf(`('f0000000-0000-0000-0000-00000000000%s', '%s', '111111111111', '%s', '', 'iam', '%s', '%s', '%s', '%s', 'NHI', NULL,
			'%s on %s', 'desc', 'risk', 'fix it', '%s')`, id, tenant, rule, sev, identityID, name, typ, rule, name, status)
	}
	role := "arn:aws:iam::111111111111:role/CentralizedInfraBackupRole"
	exec(`INSERT INTO ` + schema + `.ispm_nhi_findings (finding_id, tenant_id, account_id, rule_id, rule_name, rule_category, severity, identity_id,
		identity_name, identity_type, identity_class, credential_arn, title, description, risk_explanation, remediation, status) VALUES ` +
		f("1", "IAM-01", "High", "id-1", "web-1", "iam_user", "OPEN") + "," + // the check's own finding
		f("2", "IAM-02", "Low", "id-1", "web-1", "iam_user", "OPEN") + "," + // same identity and rule as a check
		f("3", "IAM-17", "Medium", "id-1", "web-1", "iam_user", "OPEN") + "," + // joins web-1
		f("4", "IAM-17", "High", role, "CentralizedInfraBackupRole", "iam_role", "OPEN") + "," +
		f("5", "IAM-18", "Critical", role, "CentralizedInfraBackupRole", "iam_role", "OPEN") + "," +
		f("6", "IAM-17", "Medium", "id-3", "scored-role", "iam_role", "OPEN") + "," + // scored, no failing check
		f("7", "IAM-17", "High", role, "CentralizedInfraBackupRole", "iam_role", "RESOLVED") + "," +
		f("8", "IAM-17", "High", role, "CentralizedInfraBackupRole", "iam_role", "ACCEPTED"))

	s := &scope.DataScope{DB: db, TenantID: tenant, Schema: schema}
	rep, err := LoadPosture(context.Background(), s, PostureOptions{})
	if err != nil {
		t.Fatal(err)
	}
	if rep.CheckCount != 6 || rep.FailingCount != 2 || rep.Unscored != 1 {
		t.Fatalf("checks/failing/unscored = %d/%d/%d, want 6/2/1", rep.CheckCount, rep.FailingCount, rep.Unscored)
	}
	if rep.BySeverity["critical"] != 1 || rep.BySeverity["high"] != 2 || rep.BySeverity["medium"] != 2 || rep.BySeverity["low"] != 1 {
		t.Fatalf("by severity = %v", rep.BySeverity)
	}
	byName := map[string]ReportIdentity{}
	for _, id := range rep.Identities {
		byName[id.Name] = id
	}
	rules := func(id ReportIdentity) (out []string) {
		for _, c := range id.Checks {
			out = append(out, c.RuleID)
		}
		return out
	}
	if got := fmt.Sprint(rules(byName["web-1"])); got != "[IAM-01 IAM-17 IAM-02]" {
		t.Errorf("web-1 checks = %s, want severity order with IAM-17 joined", got)
	}
	r := byName["CentralizedInfraBackupRole"]
	if r.Score != nil || r.ARN != role || r.Human || fmt.Sprint(rules(r)) != "[IAM-18 IAM-17]" {
		t.Errorf("role = score %v arn %q human %v checks %v", r.Score, r.ARN, r.Human, rules(r))
	}
	if c := r.Checks[1]; c.Check != "Trust external/untrusted account" || c.About != "Roles trusting outside accounts" || c.Fix != "fix it" || c.Found != "IAM-17 on CentralizedInfraBackupRole" {
		t.Errorf("role finding text = %+v", c)
	}
	if sr := byName["scored-role"]; sr.Score == nil || *sr.Score != 70 || sr.Band != "fair" {
		t.Errorf("scored role = %+v", sr)
	}
	for name, write := range map[string]func(*bytes.Buffer) error{
		"csv":       func(b *bytes.Buffer) error { return WritePostureCSV(b, rep) },
		"xlsx":      func(b *bytes.Buffer) error { return WritePostureXLSX(b, rep) },
		"exec xlsx": func(b *bytes.Buffer) error { return WriteExecutiveXLSX(b, rep) },
		"analyst":   func(b *bytes.Buffer) error { return WriteAnalystXLSX(b, rep) },
		"pdf":       func(b *bytes.Buffer) error { return WritePosturePDF(b, rep) },
		"brief":     func(b *bytes.Buffer) error { return WriteBriefPDF(b, rep) },
		"plan":      func(b *bytes.Buffer) error { return WritePlanPDF(b, rep) },
	} {
		var b bytes.Buffer
		if err := write(&b); err != nil || b.Len() == 0 {
			t.Errorf("%s: %v (%d bytes)", name, err, b.Len())
		}
	}

	// Filters apply to findings as to checks.
	rep, err = LoadPosture(context.Background(), s, PostureOptions{Accounts: []string{"222222222222"}})
	if err != nil || rep.CheckCount != 0 {
		t.Fatalf("other account: %v, %d checks", err, rep.CheckCount)
	}
	rep, err = LoadPosture(context.Background(), s, PostureOptions{Class: ClassHuman})
	if err != nil || rep.CheckCount != 0 {
		t.Fatalf("humans: %v, %d checks", err, rep.CheckCount)
	}
	rep, err = LoadPosture(context.Background(), s, PostureOptions{Severities: []string{"critical"}})
	if err != nil || rep.CheckCount != 1 || rep.Unscored != 1 {
		t.Fatalf("critical only: %v, %d checks, %d unscored", err, rep.CheckCount, rep.Unscored)
	}
}
