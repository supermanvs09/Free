-- Test fixture: the awsca_* tables as FRONTEND_DB_AND_API_GUIDE describes
-- them, with row security, in two company schemas, plus the tenant registry.
-- awsca_reader is an ordinary login (no BYPASSRLS), like the API's.
DROP SCHEMA IF EXISTS tenant_a CASCADE;
DROP SCHEMA IF EXISTS tenant_b CASCADE;
DROP SCHEMA IF EXISTS tenant_c CASCADE;
CREATE SCHEMA IF NOT EXISTS nhi_global;
DROP TABLE IF EXISTS nhi_global.tenants;
CREATE TABLE nhi_global.tenants (tenant_id UUID PRIMARY KEY, db_name TEXT, aws_compromise BOOLEAN);
INSERT INTO nhi_global.tenants VALUES
  ('aaaaaaaa-0000-0000-0000-000000000001', 'tenant_a', true),
  ('bbbbbbbb-0000-0000-0000-000000000002', 'tenant_b', true),
  ('cccccccc-0000-0000-0000-000000000003', 'tenant_c', false);

DO $$
DECLARE s TEXT;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'awsca_reader') THEN
    CREATE ROLE awsca_reader LOGIN PASSWORD 'awsca_reader' NOBYPASSRLS;
  END IF;
  GRANT USAGE ON SCHEMA nhi_global TO awsca_reader;
  GRANT SELECT ON nhi_global.tenants TO awsca_reader;
  FOREACH s IN ARRAY ARRAY['tenant_a', 'tenant_b', 'tenant_c'] LOOP
    EXECUTE format('CREATE SCHEMA %I', s);
    EXECUTE format($q$
      CREATE TABLE %1$I.awsca_cases (case_id TEXT PRIMARY KEY, tenant_id UUID, name TEXT, created TEXT, settings JSONB DEFAULT '{}');
      CREATE TABLE %1$I.awsca_events (
        case_id TEXT, event_id TEXT, rowid BIGINT, event_time TEXT, event_source TEXT, event_name TEXT, aws_region TEXT,
        source_ip TEXT, user_agent TEXT, error_code TEXT, error_message TEXT, read_only BIGINT, event_type TEXT,
        event_category TEXT, management_event BIGINT, recipient_account TEXT, request_id TEXT, shared_event_id TEXT,
        vpc_endpoint_id TEXT, ui_type TEXT, ui_arn TEXT, ui_principal_id TEXT, ui_account TEXT, access_key_id TEXT,
        ui_user_name TEXT, issuer_arn TEXT, issuer_type TEXT, issuer_name TEXT, session_name TEXT, mfa BIGINT,
        session_created TEXT, source_identity TEXT, ec2_role_delivery TEXT, invoked_by TEXT, console_session BIGINT,
        tls_version TEXT, actor TEXT, partial BIGINT, sources BIGINT, file_id BIGINT, raw BYTEA,
        PRIMARY KEY (case_id, event_id), UNIQUE (case_id, rowid));
      CREATE INDEX ON %1$I.awsca_events (case_id, event_time, event_id, actor);
      CREATE INDEX ON %1$I.awsca_events (case_id, actor, event_time);
      CREATE TABLE %1$I.awsca_files (case_id TEXT, id BIGSERIAL PRIMARY KEY, parent_id BIGINT, rel_path TEXT, size BIGINT,
        sha256 TEXT, content_sha256 TEXT, kind TEXT, status TEXT, note TEXT, records BIGINT, new_events BIGINT, rejected BIGINT,
        account TEXT, region TEXT, oldest TEXT, newest TEXT, evidence_path TEXT, uploaded_at TEXT);
      CREATE TABLE %1$I.awsca_digests (case_id TEXT, file_id BIGINT, account TEXT, region TEXT, digest_start TEXT, digest_end TEXT,
        s3_bucket TEXT, s3_object TEXT, prev_s3_object TEXT, prev_hash TEXT, prev_signature TEXT, key_fingerprint TEXT,
        content_sha256 TEXT, log_files TEXT);
      CREATE TABLE %1$I.awsca_findings (case_id TEXT, id BIGINT, rule_id TEXT, title TEXT, severity TEXT, sev BIGINT, tactic TEXT,
        technique TEXT, actor TEXT, grp TEXT, first TEXT, last TEXT, count BIGINT, confidence TEXT, attempted BIGINT, summary TEXT,
        description TEXT, remediation TEXT, source TEXT, evidence TEXT, ips TEXT, keys TEXT, sessions TEXT, details TEXT,
        origin TEXT, story_id BIGINT, PRIMARY KEY (case_id, id));
      CREATE TABLE %1$I.awsca_stories (case_id TEXT, id BIGINT, title TEXT, severity TEXT, label TEXT, tactics TEXT, origins TEXT,
        actors TEXT, ips TEXT, first TEXT, last TEXT, steps TEXT, PRIMARY KEY (case_id, id));
      CREATE TABLE %1$I.awsca_identities (case_id TEXT, actor TEXT, kind TEXT, nature TEXT, ui_type TEXT, first TEXT, last TEXT,
        events BIGINT, errors BIGINT, ips BIGINT, keys BIGINT, sessions BIGINT, services BIGINT, top_ua TEXT, findings BIGINT,
        max_severity TEXT, origin TEXT, PRIMARY KEY (case_id, actor));
      CREATE TABLE %1$I.awsca_review (case_id TEXT, fkey TEXT, status TEXT, note TEXT, updated TEXT, PRIMARY KEY (case_id, fkey));
      CREATE TABLE %1$I.awsca_allowlist (case_id TEXT, id BIGSERIAL PRIMARY KEY, rule_id TEXT, actor TEXT, ip TEXT, note TEXT, created TEXT);
    $q$, s);
    EXECUTE format('GRANT USAGE ON SCHEMA %I TO awsca_reader', s);
    EXECUTE format('GRANT SELECT ON ALL TABLES IN SCHEMA %I TO awsca_reader', s);
    -- Row security as the guide states it: one case per transaction; '*' lists cases only.
    EXECUTE format($q$ALTER TABLE %1$I.awsca_cases ENABLE ROW LEVEL SECURITY;
      CREATE POLICY one_case ON %1$I.awsca_cases USING (case_id = current_setting('awsca.case_id', true) OR current_setting('awsca.case_id', true) = '*')$q$, s);
    EXECUTE format($q$
      DO $d$ DECLARE t TEXT; BEGIN
        FOREACH t IN ARRAY ARRAY['awsca_events','awsca_files','awsca_digests','awsca_findings','awsca_stories','awsca_identities','awsca_review','awsca_allowlist'] LOOP
          EXECUTE format('ALTER TABLE %%I.%%I ENABLE ROW LEVEL SECURITY', %1$L, t);
          EXECUTE format('CREATE POLICY one_case ON %%I.%%I USING (case_id = current_setting(''awsca.case_id'', true))', %1$L, t);
        END LOOP;
      END $d$;$q$, s);
  END LOOP;
END $$;
