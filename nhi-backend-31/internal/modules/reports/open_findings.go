package reports

import (
	"context"
	"database/sql"
	"fmt"
	"sort"
	"strings"

	"github.com/lib/pq"

	"nhi-backend-api/internal/modules/posture/common"
	"nhi-backend-api/internal/platform/scope"
)

// loadOpenFindings adds the open findings no reported check stands for: the
// rules the engine raises as findings only (a role trusting an outside
// account, IAM-17, ...), which the Remediation page lists but the posture
// checks never carry. A finding on a scored identity joins that identity;
// one on anything else (most are IAM roles) becomes an unscored identity.
// With it, the report's finding count is the Remediation page's open count.
func loadOpenFindings(ctx context.Context, s *scope.DataScope, rep *PostureReport, sev []string, guideJoin, guideCol string) error {
	o := rep.Options
	findingClass := "'NHI'"
	var has bool
	if err := s.DB.QueryRowContext(ctx, `SELECT EXISTS (SELECT 1 FROM pg_attribute
		WHERE attrelid = to_regclass($1) AND attname = 'identity_class' AND NOT attisdropped)`, s.Table(common.TFindings)).Scan(&has); err != nil {
		return fmt.Errorf("posture report findings columns: %w", err)
	}
	if has {
		findingClass = "f.identity_class"
	}
	class := common.ClassExpr("COALESCE(p.identity_class, " + findingClass + ")")
	where := ""
	switch o.Class {
	case ClassHuman:
		where += " AND " + class + " = 'HI'"
	case ClassNHI:
		where += " AND " + class + " = 'NHI'"
	}
	if len(o.Accounts) > 0 {
		where += strings.Replace(accountWhere(o.Accounts), "p.account_id", "COALESCE(p.account_id, f.account_id)", 1)
	}
	// Two anti-joins, not one with OR: each is a hash anti join.
	q := fmt.Sprintf(`SELECT COALESCE(p.identity_id::text, NULLIF(f.identity_id, ''), COALESCE(f.account_id, '') || '/' || COALESCE(f.identity_name, '')),
			COALESCE(NULLIF(p.identity_name, ''), f.identity_name, ''),
			COALESCE(NULLIF(p.identity_arn, ''), CASE WHEN f.identity_id LIKE 'arn:%%' THEN f.identity_id END, f.credential_arn, ''),
			COALESCE(NULLIF(p.identity_type, ''), f.identity_type, ''),
			%[5]s = 'HI', COALESCE(NULLIF(p.account_id, ''), f.account_id, ''), COALESCE(p.account_name, ''), p.score, COALESCE(p.band, ''),
			f.rule_id, lower(f.severity), COALESCE(NULLIF(w.category_code, ''), f.rule_category, ''), COALESCE(f.title, ''), f.first_seen,
			COALESCE(NULLIF(f.title, ''), NULLIF(w.rule_name, ''), NULLIF(w.check_title, ''), f.rule_id),
			COALESCE(NULLIF(w.rule_name, ''), NULLIF(w.check_title, ''), NULLIF(f.rule_name, ''), f.rule_id),
			COALESCE(NULLIF(w.description, ''), NULLIF(f.description, ''), ''),
			COALESCE(NULLIF(f.remediation, ''), %[6]s, NULLIF(w.fix_label, ''), ''),
			COALESCE(%[6]s, NULLIF(w.fix_label, ''), ''),
			COALESCE(f.risk_explanation, ''), COALESCE(f.compliance_tags, '{}'::text[]), COALESCE(f.assigned_to, ''), COALESCE(f.description, '')
		FROM %[1]s f
		LEFT JOIN %[2]s p ON p.tenant_id = f.tenant_id AND p.identity_id = f.identity_id
		LEFT JOIN %[4]s w ON w.rule_id = f.rule_id`+strings.Replace(guideJoin, "c.rule_id", "f.rule_id", 1)+`
		WHERE f.tenant_id = $1 AND upper(f.status) = 'OPEN' AND lower(f.severity) = ANY($2::text[])
		  AND NOT EXISTS (SELECT 1 FROM %[3]s c JOIN %[2]s cp ON cp.tenant_id = c.tenant_id AND cp.identity_id = c.identity_id
			WHERE c.tenant_id = f.tenant_id AND upper(c.status) IN ('FAIL', 'FAILED') AND c.finding_id = f.finding_id)
		  AND NOT EXISTS (SELECT 1 FROM %[3]s c JOIN %[2]s cp ON cp.tenant_id = c.tenant_id AND cp.identity_id = c.identity_id
			WHERE c.tenant_id = f.tenant_id AND upper(c.status) IN ('FAIL', 'FAILED') AND c.identity_id = f.identity_id AND c.rule_id = f.rule_id)`+where+`
		ORDER BY p.score ASC NULLS LAST, 2, 1, f.rule_id`,
		s.Table(common.TFindings), s.Table(common.TIdentityPosture), s.Table(common.TIdentityChecks), s.Table(common.TRuleWeights),
		class, guideCol)
	rows, err := s.DB.QueryContext(ctx, q, s.TenantID, pq.Array(sev))
	if err != nil {
		if common.IsUndefinedTable(err) {
			return nil
		}
		return fmt.Errorf("posture report open findings: %w", err)
	}
	defer rows.Close()

	at := make(map[string]int, len(rep.Identities))
	for i, id := range rep.Identities {
		at[id.ID] = i
	}
	grown := map[int]bool{} // identities that had checks before and gained findings
	for rows.Next() {
		var ri ReportIdentity
		var ck ReportCheck
		var score sql.NullFloat64
		var since sql.NullTime
		var controls pq.StringArray
		if err := rows.Scan(&ri.ID, &ri.Name, &ri.ARN, &ri.Type, &ri.Human, &ri.AccountID, &ri.Account, &score, &ri.Band,
			&ck.RuleID, &ck.Severity, &ck.Area, &ck.Found, &since, &ck.Title, &ck.Check, &ck.About, &ck.Fix, &ck.RuleFix,
			&ck.Risk, &controls, &ck.Owner, &ck.Wrong); err != nil {
			return fmt.Errorf("scan posture report finding: %w", err)
		}
		ck.Controls = []string(controls)
		if since.Valid {
			t := since.Time
			ck.FailingSince = &t
		}
		i, ok := at[ri.ID]
		if !ok {
			ri.Band = strings.ToLower(ri.Band)
			if score.Valid {
				v := score.Float64
				ri.Score = &v
			}
			rep.Identities = append(rep.Identities, ri)
			i = len(rep.Identities) - 1
			at[ri.ID] = i
		} else if len(rep.Identities[i].Checks) > 0 {
			grown[i] = true
		}
		rep.Identities[i].Checks = append(rep.Identities[i].Checks, ck)
		rep.CheckCount++
		rep.BySeverity[ck.Severity]++
	}
	if err := rows.Err(); err != nil {
		return err
	}
	for i := range grown {
		c := rep.Identities[i].Checks
		sort.SliceStable(c, func(a, b int) bool {
			if ra, rb := sevRank(c[a].Severity), sevRank(c[b].Severity); ra != rb {
				return ra < rb
			}
			if c[a].Points != c[b].Points {
				return c[a].Points > c[b].Points
			}
			return c[a].RuleID < c[b].RuleID
		})
	}
	return nil
}

// plusUnscored is ", +12 unscored" after an "of N scored" figure, "" when none.
func plusUnscored(rep *PostureReport) string {
	if rep.Unscored == 0 {
		return ""
	}
	return ", +" + num(rep.Unscored) + " unscored"
}

// unscoredLine says how many resources with open findings carry no posture
// score, "" when none.
func unscoredLine(rep *PostureReport) string {
	if rep.Unscored == 0 {
		return ""
	}
	return fmt.Sprintf("%s with no posture score (mostly IAM roles) also %s open findings.",
		count(rep.Unscored, "resource", "resources"), map[bool]string{true: "has", false: "have"}[rep.Unscored == 1])
}
