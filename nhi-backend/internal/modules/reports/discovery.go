package reports

import (
	"context"
	"fmt"
	"sort"
	"strings"

	"github.com/lib/pq"

	"nhi-backend-api/internal/modules/posture/common"
	"nhi-backend-api/internal/platform/scope"
)

// discoRow is what discovery knows of one resource: its lifecycle state and
// the IAM roles bound to it.
type discoRow struct {
	id, arn string
	deleted bool
	status  string
	roles   []string
}

// loadDiscovery fills each identity's resource state (running, stopped,
// terminated, ...) and the IAM roles it holds from the discovery tables.
// Posture rows join to discovery by ARN, as elsewhere, or by id. Workloads
// are in identities; IAM users and roles are in credentials, which gives
// their state only. Missing discovery tables leave the columns blank.
func loadDiscovery(ctx context.Context, s *scope.DataScope, rep *PostureReport) error {
	var ids, arns []string
	for _, list := range [][]ReportIdentity{rep.Identities, rep.Population} {
		for _, id := range list {
			ids = append(ids, id.ID)
			if id.ARN != "" {
				arns = append(arns, id.ARN)
			}
		}
	}
	if len(ids) == 0 {
		return nil
	}
	// Live rows sort last so they win over deleted ones; then the newest.
	work := `SELECT i.id::text, COALESCE(i.arn, ''), i.deleted_at IS NOT NULL, lower(btrim(COALESCE(i.status, ''))),
			ARRAY(SELECT DISTINCT COALESCE(NULLIF(c.name, ''), regexp_replace(COALESCE(NULLIF(ic.credential_arn, ''), c.arn, ''), '^.*/', ''))
					|| CASE WHEN COALESCE(ic.binding_type, '') <> '' THEN ' (' || ic.binding_type || ')' ELSE '' END
				FROM ` + s.Table("identity_credentials") + ` ic
				LEFT JOIN ` + s.Table("credentials") + ` c ON c.id::text = ic.credential_id::text
				WHERE ic.identity_id::text = i.id::text AND c.deleted_at IS NULL
				  AND (lower(COALESCE(c.credential_type, '')) = 'iam_role'
				    OR COALESCE(NULLIF(ic.credential_arn, ''), c.arn, '') LIKE 'arn:aws:iam::%:role/%'))
		FROM ` + s.Table("identities") + ` i
		WHERE i.id::text = ANY($1) OR i.arn = ANY($2)
		ORDER BY i.deleted_at IS NULL, i.updated_at NULLS FIRST`
	creds := `SELECT c.id::text, COALESCE(c.arn, ''), c.deleted_at IS NOT NULL, lower(btrim(COALESCE(c.status, ''))), '{}'::text[]
		FROM ` + s.Table("credentials") + ` c
		WHERE c.id::text = ANY($1) OR c.arn = ANY($2)
		ORDER BY c.deleted_at IS NULL, c.updated_at NULLS FIRST`
	read := func(q string, args ...interface{}) (map[string]discoRow, map[string]discoRow, error) {
		byID, byARN := map[string]discoRow{}, map[string]discoRow{}
		rows, err := s.DB.QueryContext(ctx, q, args...)
		if common.IsUndefinedTable(err) || common.IsUndefinedColumn(err) {
			return byID, byARN, nil
		}
		if err != nil {
			return nil, nil, fmt.Errorf("posture report discovery: %w", err)
		}
		defer rows.Close()
		for rows.Next() {
			var r discoRow
			if err := rows.Scan(&r.id, &r.arn, &r.deleted, &r.status, pq.Array(&r.roles)); err != nil {
				return nil, nil, err
			}
			byID[r.id] = r // the order puts the row to keep last
			if r.arn != "" {
				byARN[r.arn] = r
			}
		}
		return byID, byARN, rows.Err()
	}
	byID, byARN, err := read(work, pq.Array(ids), pq.Array(arns))
	if err != nil {
		return err
	}
	credID, credARN, err := read(creds, pq.Array(ids), pq.Array(arns))
	if err != nil {
		return err
	}
	for k, r := range credID {
		if _, ok := byID[k]; !ok {
			byID[k] = r
		}
	}
	for k, r := range credARN {
		if _, ok := byARN[k]; !ok {
			byARN[k] = r
		}
	}
	applyDiscovery(rep.Identities, byID, byARN)
	applyDiscovery(rep.Population, byID, byARN)
	return nil
}

// applyDiscovery sets State and Roles from the matching discovery row: the
// ARN first, as the posture engine keys on it, else the id.
func applyDiscovery(list []ReportIdentity, byID, byARN map[string]discoRow) {
	for i := range list {
		r, ok := byARN[list[i].ARN]
		if !ok || list[i].ARN == "" {
			if r, ok = byID[list[i].ID]; !ok {
				continue
			}
		}
		list[i].State = resourceState(r.deleted, r.status)
		list[i].Roles = append([]string(nil), r.roles...)
		sort.Strings(list[i].Roles)
	}
}

// resourceState is the lifecycle label: AWS's own status (Running, Stopped,
// Terminated, Active, ...), or Deleted when discovery no longer finds it.
func resourceState(deleted bool, status string) string {
	if deleted && status != "terminated" && status != "deleted" {
		return "Deleted"
	}
	return common.TitleCase(strings.ReplaceAll(status, "_", " "))
}
