BEGIN;

-- ===========================================================================
-- Correlation engine — performance indexes on the collector tables.
-- ===========================================================================
-- The correlation engine reads large collector tables on every blast-radius
-- run and graph build: credentials, effective_permissions (the biggest, one row
-- per identity with a JSONB permissions blob), trust_edges and
-- identity_credentials. Without indexes on the columns the engine filters and
-- joins on, each run did full sequential scans and the poller's timeout was hit.
--
-- The tenant schema reaches the DO block through a setting, the same way 004
-- does it: psql does not substitute :"schema" inside a $$ ... $$ body, and an
-- index's name is scoped to the table's schema, so IF NOT EXISTS is enough to
-- make this safe to run repeatedly for every tenant. Tables that do not exist
-- yet (an un-scanned tenant) are skipped.
-- ===========================================================================

SELECT set_config('nhi.migrate_schema', :'schema', false);

DO $$
DECLARE
    s text := current_setting('nhi.migrate_schema');
BEGIN
    -- credentials: by ARN (LoadCredentialByARN, the effective_permissions join) and
    -- LoadRoleTrust (credential_type = 'iam_role' AND deleted_at IS NULL).
    IF to_regclass(format('%I.credentials', s)) IS NOT NULL THEN
        EXECUTE format('CREATE INDEX IF NOT EXISTS idx_correlation_credentials_arn ON %I.credentials (arn)', s);
        EXECUTE format('CREATE INDEX IF NOT EXISTS idx_correlation_credentials_type_deleted ON %I.credentials (credential_type, deleted_at)', s);
    END IF;

    -- effective_permissions: the join key to credentials.
    IF to_regclass(format('%I.effective_permissions', s)) IS NOT NULL THEN
        EXECUTE format('CREATE INDEX IF NOT EXISTS idx_correlation_effective_permissions_credential ON %I.effective_permissions (credential_id)', s);
    END IF;

    -- trust_edges: LoadTrustEdges filters source_arn = $1 AND is_active = true.
    IF to_regclass(format('%I.trust_edges', s)) IS NOT NULL THEN
        EXECUTE format('CREATE INDEX IF NOT EXISTS idx_correlation_trust_edges_source ON %I.trust_edges (source_arn, is_active)', s);
    END IF;

    -- identity_credentials: LoadBoundRoles / LoadIdentityCredentials.
    IF to_regclass(format('%I.identity_credentials', s)) IS NOT NULL THEN
        EXECUTE format('CREATE INDEX IF NOT EXISTS idx_correlation_identity_credentials_cred ON %I.identity_credentials (credential_arn)', s);
        EXECUTE format('CREATE INDEX IF NOT EXISTS idx_correlation_identity_credentials_identity ON %I.identity_credentials (identity_arn)', s);
    END IF;

    -- correlation_access_edges: the source lookup used in Phase 1.
    IF to_regclass(format('%I.correlation_access_edges', s)) IS NOT NULL THEN
        EXECUTE format('CREATE INDEX IF NOT EXISTS idx_correlation_access_edges_source ON %I.correlation_access_edges (source_arn)', s);
    END IF;
END $$;

COMMIT;
