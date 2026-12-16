package engine

import (
	"context"
	"database/sql"
	"fmt"
	"regexp"
	"strings"
)

// Row is one normalized row a rule's SQL returns:
// src_type, src_key, tgt_type, tgt_key, source_record_id, evidence_json.
type Row struct{ SrcType, SrcKey, TgtType, TgtKey, SourceRecordID, EvidenceJSON string }

var validSchema = regexp.MustCompile(`^[a-zA-Z_][a-zA-Z0-9_]*$`)

// ValidateSchema reports whether schema is a safe SQL identifier.
func ValidateSchema(schema string) error {
	if !validSchema.MatchString(schema) {
		return fmt.Errorf("invalid schema identifier")
	}
	return nil
}

// Repo runs rule SQL and a few supporting queries against the backend's
// shared Postgres pool, scoped to one tenant schema per call (the schema is
// already substituted into the rule SQL by Registry(schema)).
type Repo struct{ db *sql.DB }

func NewRepo(db *sql.DB) *Repo { return &Repo{db: db} }

// LockSync takes the lock that allows one graph sync at a time across every
// tenant and backend instance: a sync ends by deleting orphan nodes of all
// tenants. ok is false when another sync holds it. The lock lives as long as the
// transaction, so release (or a dropped connection) always frees it.
func (r *Repo) LockSync(ctx context.Context) (release func(), ok bool, err error) {
	tx, err := r.db.BeginTx(ctx, nil)
	if err != nil {
		return nil, false, err
	}
	err = tx.QueryRowContext(ctx, `SELECT pg_try_advisory_xact_lock(hashtext('nhi:human-identity-graph:sync'))`).Scan(&ok)
	if err != nil || !ok {
		_ = tx.Rollback()
		return nil, false, err
	}
	return func() { _ = tx.Rollback() }, true, nil
}

// Query runs one rule's SQL and scans its six normalized columns.
func (r *Repo) Query(ctx context.Context, sqlText string) ([]Row, error) {
	rows, err := r.db.QueryContext(ctx, sqlText)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := []Row{}
	for rows.Next() {
		var row Row
		if err := rows.Scan(&row.SrcType, &row.SrcKey, &row.TgtType, &row.TgtKey, &row.SourceRecordID, &row.EvidenceJSON); err != nil {
			return nil, err
		}
		out = append(out, row)
	}
	return out, rows.Err()
}

// HumanSummary is one row of human_identities, for GET /human-identity-graph/humans.
type HumanSummary struct {
	ID        string `json:"id"`
	ARN       string `json:"arn"`
	UserName  string `json:"user_name"`
	Email     string `json:"email"`
	AccountID string `json:"account_id"`
}

// ListHumans returns the human_identities rows of the tenant schema that are
// not deleted. With accountIDs, only the humans of those AWS accounts; the IDs
// reach SQL as one bound parameter, never as part of the statement.
func (r *Repo) ListHumans(ctx context.Context, schema string, accountIDs []string) ([]HumanSummary, error) {
	if err := ValidateSchema(schema); err != nil {
		return nil, err
	}
	query := fmt.Sprintf(`
		SELECT id::text, coalesce(arn, ''), coalesce(user_name, ''), coalesce(email, ''), coalesce(account_id, '')
		FROM %s.human_identities
		WHERE deleted_at IS NULL`, schema)
	var args []any
	if len(accountIDs) > 0 {
		query += `
		  AND account_id = ANY(string_to_array($1, ','))`
		args = append(args, strings.Join(accountIDs, ","))
	}
	query += `
		ORDER BY account_id, user_name`
	rows, err := r.db.QueryContext(ctx, query, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := []HumanSummary{}
	for rows.Next() {
		var h HumanSummary
		if err := rows.Scan(&h.ID, &h.ARN, &h.UserName, &h.Email, &h.AccountID); err != nil {
			return nil, err
		}
		out = append(out, h)
	}
	return out, rows.Err()
}
