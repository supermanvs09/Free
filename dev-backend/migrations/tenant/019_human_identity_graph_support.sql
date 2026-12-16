-- Apply once per tenant schema. Safe to run again:
--   psql "$DSN" -v schema=<tenant_schema> -f migrations/tenant/019_human_identity_graph_support.sql
--
-- Adds the two tables the human-identity correlation graph engine's rule
-- registry needs that this backend does not already have (every other table
-- the registry reads — human_identities, human_identity_groups,
-- human_identity_access, human_identity_credentials, credentials,
-- trust_edges, correlation_access_edges, ispm_nhi_findings, nhi_resources,
-- nhi_resource_policies, nhi_service_last_accessed — already exists). Ported
-- from the standalone project's migrations/001_graph_correlation_support.sql,
-- adapted to this backend's :"schema" psql-variable convention. Does not
-- touch any existing table.
BEGIN;

CREATE TABLE IF NOT EXISTS :"schema".human_identity_sessions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID,
    account_id TEXT NOT NULL,
    session_id TEXT NOT NULL,
    session_arn TEXT,
    human_id UUID,
    identity_arn TEXT,
    assumed_role_arn TEXT,
    credential_arn TEXT,
    source_identity TEXT,
    session_start TIMESTAMPTZ,
    session_end TIMESTAMPTZ,
    first_seen_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    last_seen_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    scan_id TEXT,
    evidence JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (account_id, session_id)
);
CREATE INDEX IF NOT EXISTS idx_human_identity_sessions_human ON :"schema".human_identity_sessions(human_id);
CREATE INDEX IF NOT EXISTS idx_human_identity_sessions_role ON :"schema".human_identity_sessions(assumed_role_arn);
CREATE INDEX IF NOT EXISTS idx_human_identity_sessions_credential ON :"schema".human_identity_sessions(credential_arn);
CREATE INDEX IF NOT EXISTS idx_human_identity_sessions_account ON :"schema".human_identity_sessions(account_id);

CREATE TABLE IF NOT EXISTS :"schema".aws_org_hierarchy (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id TEXT NOT NULL,
    node_id TEXT NOT NULL,
    node_type TEXT NOT NULL CHECK (node_type IN ('ORGANIZATION','ROOT','OU','ACCOUNT')),
    name TEXT,
    account_id TEXT,
    parent_node_id TEXT,
    arn TEXT,
    status TEXT,
    scan_id TEXT,
    evidence JSONB NOT NULL DEFAULT '{}'::jsonb,
    first_seen_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    last_seen_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (organization_id, node_id)
);
CREATE INDEX IF NOT EXISTS idx_aws_org_hierarchy_parent ON :"schema".aws_org_hierarchy(organization_id, parent_node_id);
CREATE INDEX IF NOT EXISTS idx_aws_org_hierarchy_account ON :"schema".aws_org_hierarchy(account_id);
CREATE INDEX IF NOT EXISTS idx_aws_org_hierarchy_type ON :"schema".aws_org_hierarchy(node_type);

COMMIT;
