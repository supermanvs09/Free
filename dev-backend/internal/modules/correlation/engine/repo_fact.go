package engine

import (
	"context"
	"errors"
	"fmt"
)

// FactSource is what the access-graph build reads in bulk from PostgreSQL. PGRepo
// implements it; Engine.BuildFactGraph asserts for it, the same way the engine
// already treats the derived access-edge table.
type FactSource interface {
	// StreamCredentials calls fn for every live IAM role, user and access key with
	// its stored effective-permissions JSON (nil when it has none), one row at a
	// time, so a large tenant is never held in memory.
	StreamCredentials(ctx context.Context, scope *Scope, fn func(c Credential, storedPermissions []byte) error) error
	// LoadBindings returns every workload-to-role binding.
	LoadBindings(ctx context.Context, scope *Scope) ([]FactBinding, error)
	// LoadAssumeTrustEdges returns every active identity-to-role edge of trust_edges.
	LoadAssumeTrustEdges(ctx context.Context, scope *Scope) ([]TrustEdge, error)
}

// FactBinding is one workload (Lambda function, EC2 instance, ECS task ...) and
// the role it runs as.
type FactBinding struct {
	WorkloadARN, WorkloadName, WorkloadType, WorkloadAccount string
	RoleARN, BindingType                                     string
	IsPrimary                                                bool
}

var _ FactSource = (*PGRepo)(nil)

func (r *PGRepo) StreamCredentials(ctx context.Context, ds *Scope, fn func(Credential, []byte) error) error {
	if ds == nil || ds.DB == nil {
		return errors.New("nil scope")
	}
	query := fmt.Sprintf(`
		SELECT c.id::text, c.arn, COALESCE(c.name, ''), COALESCE(c.credential_type, ''), COALESCE(c.account_id, ''),
		       c.trust_policy, c.attached_policies, c.inline_policies, c.permission_boundary_arn, c.privilege_level,
		       ep.permissions
		FROM %s c
		LEFT JOIN %s ep ON ep.credential_id = c.id
		WHERE c.deleted_at IS NULL
		  AND c.credential_type IN ('iam_role', 'iam_user', 'access_key')`,
		ds.Table("credentials"), ds.Table("effective_permissions"))

	rows, err := ds.DB.QueryContext(ctx, query)
	if err != nil {
		if isMissingTable(err) {
			return nil
		}
		return fmt.Errorf("stream credentials: %w", err)
	}
	defer rows.Close()

	for rows.Next() {
		var c Credential
		var stored []byte
		var boundary *string
		var priv *int
		if err := rows.Scan(&c.ID, &c.ARN, &c.Name, &c.CredentialType, &c.AccountID,
			&c.TrustPolicy, &c.AttachedPolicies, &c.InlinePolicies, &boundary, &priv, &stored); err != nil {
			return fmt.Errorf("scan credential: %w", err)
		}
		c.PermissionBoundary, c.PrivilegeLevel = boundary, priv
		if err := fn(c, stored); err != nil {
			return err
		}
	}
	return rows.Err()
}

func (r *PGRepo) LoadBindings(ctx context.Context, ds *Scope) ([]FactBinding, error) {
	if ds == nil || ds.DB == nil {
		return nil, errors.New("nil scope")
	}
	query := fmt.Sprintf(`
		SELECT ic.identity_arn, COALESCE(i.name, ''), COALESCE(i.identity_type, ''), COALESCE(i.account_id, ''),
		       ic.credential_arn, COALESCE(ic.binding_type, ''), COALESCE(ic.is_primary, false)
		FROM %s ic
		LEFT JOIN %s i ON i.arn = ic.identity_arn AND i.deleted_at IS NULL
		WHERE ic.identity_arn <> '' AND ic.credential_arn <> ''`,
		ds.Table("identity_credentials"), ds.Table("identities"))
	rows, err := ds.DB.QueryContext(ctx, query)
	if err != nil {
		if isMissingTable(err) {
			return nil, nil
		}
		return nil, fmt.Errorf("load bindings: %w", err)
	}
	defer rows.Close()
	var out []FactBinding
	for rows.Next() {
		var b FactBinding
		if err := rows.Scan(&b.WorkloadARN, &b.WorkloadName, &b.WorkloadType, &b.WorkloadAccount,
			&b.RoleARN, &b.BindingType, &b.IsPrimary); err != nil {
			return nil, fmt.Errorf("scan binding: %w", err)
		}
		out = append(out, b)
	}
	return out, rows.Err()
}

func (r *PGRepo) LoadAssumeTrustEdges(ctx context.Context, ds *Scope) ([]TrustEdge, error) {
	if ds == nil || ds.DB == nil {
		return nil, errors.New("nil scope")
	}
	query := fmt.Sprintf(`
		SELECT source_arn, target_arn, COALESCE(edge_type, ''), conditions
		FROM %s
		WHERE is_active = true AND COALESCE(edge_type, '') IN ('', 'assume_role', 'cross_account')`,
		ds.Table("trust_edges"))
	rows, err := ds.DB.QueryContext(ctx, query)
	if err != nil {
		if isMissingTable(err) {
			return nil, nil
		}
		return nil, fmt.Errorf("load trust edges: %w", err)
	}
	defer rows.Close()
	var out []TrustEdge
	for rows.Next() {
		var e TrustEdge
		if err := rows.Scan(&e.SourceARN, &e.TargetARN, &e.EdgeType, &e.Conditions); err != nil {
			return nil, fmt.Errorf("scan trust edge: %w", err)
		}
		out = append(out, e)
	}
	return out, rows.Err()
}
