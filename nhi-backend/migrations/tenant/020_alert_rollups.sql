-- Apply once per tenant schema. Safe to run again:
--   psql "$DSN" -v schema=bimasugam -f migrations/tenant/020_alert_rollups.sql
--
-- The anomaly pages grouped every alert of the window on each request: 6 crore
-- alerts is ~1.5 crore rows per 30-day page. This keeps the same groups per
-- UTC hour (alert_hourly_groups), so a page reads full hours from the rollup
-- and only the partial first/last hour from alerts. Nothing in alerts changes;
-- the rollup can always be rebuilt from it.
--
-- * Triggers on alerts keep the rollup current. A failure inside them never
--   fails the alert insert: it marks the rollup dirty and the backend reads
--   raw alerts until it has rebuilt the rollup itself.
-- * The backend builds the rollup after this migration (in the background,
--   in chunks, while the pipeline keeps inserting) and fills alert_hourly_severity
--   from ClickHouse. Until state.ready, pages read raw alerts as before.
--   To build it by hand instead (psql keeps the session; resumable):
--     CALL bimasugam.alert_rollup_rebuild('bimasugam');
-- * Account removal (removed__* archive) skips these tables; deleting or
--   restoring the alerts updates the rollup through the triggers.
--
-- Rollback: DROP TRIGGER alerts_rollup_ins, alerts_rollup_del, alerts_rollup_upd,
-- alerts_rollup_trunc ON alerts; DROP TABLE alert_hourly_groups, alert_hourly_severity,
-- alert_hourly_state; DROP FUNCTION alert_rollup_trigger(), alert_rollup_upsert_sql(text),
-- alert_group_hash(text, jsonb); DROP PROCEDURE alert_rollup_rebuild(text, bigint).
\set ON_ERROR_STOP on
SELECT to_regclass(format('%I.alerts', :'schema')) IS NOT NULL AS has_alerts \gset
\if :has_alerts
BEGIN;
SET LOCAL search_path = :"schema";

-- One-row state. rebuild_to: alerts with id <= it existed when the running
-- (or last) rebuild started; rebuilt_to: those up to it are counted.
-- severity_to: every alert with id <= it has an alert_hourly_severity row.
CREATE TABLE IF NOT EXISTS alert_hourly_state (
    id boolean PRIMARY KEY DEFAULT true CHECK (id),
    ready boolean NOT NULL DEFAULT false,
    dirty boolean NOT NULL DEFAULT false,
    rebuild_to bigint NOT NULL DEFAULT 0,
    rebuilt_to bigint NOT NULL DEFAULT 0,
    severity_to bigint NOT NULL DEFAULT 0,
    updated_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO alert_hourly_state (id) VALUES (true) ON CONFLICT DO NOTHING;

DO $$ BEGIN
    IF (SELECT seqcache FROM pg_sequence WHERE seqrelid = pg_get_serial_sequence('alerts', 'id')::regclass) > 1 THEN
        RAISE EXCEPTION 'the alerts id sequence is cached (CACHE > 1): ids handed out after a rebuild fence could be below it. ALTER SEQUENCE ... CACHE 1 first';
    END IF;
END $$;

-- ClickHouse event_risk_severity of each alert's event, as a rank:
-- 0 not found, 1 unknown, 2 pending, 3 low, 4 medium, 5 high, 6 critical.
-- recheck_at: when to ask ClickHouse again (not found / unknown / pending
-- alerts of the last 24 h); NULL when settled.
CREATE TABLE IF NOT EXISTS alert_hourly_severity (
    alert_id bigint PRIMARY KEY,
    rank smallint NOT NULL,
    recheck_at timestamptz
);
CREATE INDEX IF NOT EXISTS alert_hourly_severity_recheck_idx ON alert_hourly_severity (recheck_at) WHERE recheck_at IS NOT NULL;

-- The anomaly group of an alert: same account, source, identity, dimension,
-- state and observed value. Frequency alerts carry a running count
-- ({"count_this_period": N}), so they are one group per identity.
CREATE OR REPLACE FUNCTION alert_group_hash(dimension text, observed jsonb) RETURNS uuid
LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $f$
    SELECT CASE WHEN dimension = 'frequency' THEN '00000000-0000-0000-0000-000000000000'::uuid
                ELSE md5(COALESCE(observed, 'null'::jsonb)::text)::uuid END
$f$;

CREATE TABLE IF NOT EXISTS alert_hourly_groups (
    account_id varchar(12) NOT NULL,
    source_type varchar(16) NOT NULL,
    identity_name varchar(512) NOT NULL,
    hour timestamptz NOT NULL, -- created_at truncated to the UTC hour
    dimension varchar(255) NOT NULL,
    status varchar(32) NOT NULL,
    value_hash uuid NOT NULL,
    alerts bigint NOT NULL,
    first_at timestamptz NOT NULL,
    last_at timestamptz NOT NULL,
    last_id bigint NOT NULL, -- newest alert by (created_at, id)
    observed_value jsonb NOT NULL, -- of the newest alert
    display_name text, -- identity_metadata->>'display_name' of the newest alert
    max_rank smallint NOT NULL DEFAULT 0,
    PRIMARY KEY (account_id, source_type, identity_name, hour, dimension, status, value_hash)
);
CREATE INDEX IF NOT EXISTS alert_hourly_groups_hour_idx ON alert_hourly_groups (hour);

-- The upsert that adds the alerts of src (a relation of alerts rows) to the
-- rollup. Text, so each caller EXECUTEs it where src is visible (a trigger's
-- transition table is visible only inside the trigger function).
CREATE OR REPLACE FUNCTION alert_rollup_upsert_sql(src text) RETURNS text
LANGUAGE sql IMMUTABLE AS $f$
SELECT format($q$
INSERT INTO alert_hourly_groups AS g (account_id, source_type, identity_name, hour, dimension, status, value_hash,
    alerts, first_at, last_at, last_id, observed_value, display_name, max_rank)
SELECT a.account_id, a.source_type, a.identity_name, date_trunc('hour', a.created_at, 'UTC'), a.dimension, a.status,
       alert_group_hash(a.dimension, a.observed_value),
       count(*), min(a.created_at), max(a.created_at),
       (array_agg(a.id ORDER BY a.created_at DESC, a.id DESC))[1],
       (array_agg(COALESCE(a.observed_value, 'null'::jsonb) ORDER BY a.created_at DESC, a.id DESC))[1],
       (array_agg(a.identity_metadata->>'display_name' ORDER BY a.created_at DESC, a.id DESC))[1],
       COALESCE(max(s.rank), 0)
FROM %s a LEFT JOIN alert_hourly_severity s ON s.alert_id = a.id
GROUP BY 1, 2, 3, 4, 5, 6, 7
ORDER BY 1, 2, 3, 4, 5, 6, 7
ON CONFLICT (account_id, source_type, identity_name, hour, dimension, status, value_hash) DO UPDATE SET
    alerts = g.alerts + EXCLUDED.alerts,
    first_at = least(g.first_at, EXCLUDED.first_at),
    last_at = greatest(g.last_at, EXCLUDED.last_at),
    last_id = CASE WHEN (EXCLUDED.last_at, EXCLUDED.last_id) > (g.last_at, g.last_id) THEN EXCLUDED.last_id ELSE g.last_id END,
    observed_value = CASE WHEN (EXCLUDED.last_at, EXCLUDED.last_id) > (g.last_at, g.last_id) THEN EXCLUDED.observed_value ELSE g.observed_value END,
    display_name = CASE WHEN (EXCLUDED.last_at, EXCLUDED.last_id) > (g.last_at, g.last_id) THEN EXCLUDED.display_name ELSE g.display_name END,
    max_rank = greatest(g.max_rank, EXCLUDED.max_rank)
$q$, src)
$f$;

-- INSERT adds; DELETE/UPDATE recount each (identity, hour) they touched.
-- While a rebuild runs (not ready) the rebuild cannot tell which old alerts it
-- already counted, so a delete, an update or an insert of an old id (account
-- restore) marks the rollup dirty and the backend rebuilds it again.
-- ponytail: a recount racing a pipeline insert of a NEW group in the same
-- identity-hour can count that one alert twice (the window is between the
-- recount's two statements); per-identity-hour advisory locks if it matters.
CREATE OR REPLACE FUNCTION alert_rollup_trigger() RETURNS trigger
LANGUAGE plpgsql SET search_path FROM CURRENT AS $f$
DECLARE
    st alert_hourly_state;
    touched constant text := $k$(SELECT DISTINCT account_id, source_type, identity_name, date_trunc('hour', created_at, 'UTC') AS hour FROM %s x)$k$;
BEGIN
    BEGIN
        IF TG_OP = 'TRUNCATE' THEN
            TRUNCATE alert_hourly_groups, alert_hourly_severity;
            UPDATE alert_hourly_state SET ready = true, dirty = false, rebuild_to = 0, rebuilt_to = 0, severity_to = 0, updated_at = now();
            RETURN NULL;
        END IF;
        SELECT * INTO st FROM alert_hourly_state;
        IF TG_OP = 'INSERT' THEN
            IF NOT st.ready AND EXISTS (SELECT 1 FROM new_rows WHERE id <= st.rebuild_to) THEN
                UPDATE alert_hourly_state SET dirty = true, updated_at = now() WHERE NOT dirty;
            END IF;
            EXECUTE alert_rollup_upsert_sql('new_rows');
            RETURN NULL;
        END IF;
        IF NOT st.ready THEN
            UPDATE alert_hourly_state SET dirty = true, updated_at = now() WHERE NOT dirty;
            RETURN NULL;
        END IF;
        IF TG_OP = 'DELETE' THEN
            EXECUTE format('DELETE FROM alert_hourly_groups g USING %s k WHERE (g.account_id, g.source_type, g.identity_name, g.hour) = (k.account_id, k.source_type, k.identity_name, k.hour)', format(touched, 'old_rows'));
            EXECUTE alert_rollup_upsert_sql(format('(SELECT a.* FROM alerts a JOIN %s k ON (a.account_id, a.source_type, a.identity_name) = (k.account_id, k.source_type, k.identity_name) AND a.created_at >= k.hour AND a.created_at < k.hour + interval ''1 hour'')', format(touched, 'old_rows')));
        ELSE
            EXECUTE format('DELETE FROM alert_hourly_groups g USING %s k WHERE (g.account_id, g.source_type, g.identity_name, g.hour) = (k.account_id, k.source_type, k.identity_name, k.hour)', format(touched, '(SELECT * FROM old_rows UNION ALL SELECT * FROM new_rows)'));
            EXECUTE alert_rollup_upsert_sql(format('(SELECT a.* FROM alerts a JOIN %s k ON (a.account_id, a.source_type, a.identity_name) = (k.account_id, k.source_type, k.identity_name) AND a.created_at >= k.hour AND a.created_at < k.hour + interval ''1 hour'')', format(touched, '(SELECT * FROM old_rows UNION ALL SELECT * FROM new_rows)')));
        END IF;
    EXCEPTION WHEN OTHERS THEN
        RAISE WARNING 'alert rollup % failed, marked dirty (pages read raw alerts until the backend rebuilds it): % (%)', TG_OP, SQLERRM, SQLSTATE;
        BEGIN
            UPDATE alert_hourly_state SET dirty = true, updated_at = now() WHERE NOT dirty;
        EXCEPTION WHEN OTHERS THEN
            RAISE WARNING 'alert rollup: could not mark dirty: %', SQLERRM;
        END;
    END;
    RETURN NULL;
END
$f$;

DROP TRIGGER IF EXISTS alerts_rollup_ins ON alerts;
DROP TRIGGER IF EXISTS alerts_rollup_del ON alerts;
DROP TRIGGER IF EXISTS alerts_rollup_upd ON alerts;
DROP TRIGGER IF EXISTS alerts_rollup_trunc ON alerts;
CREATE TRIGGER alerts_rollup_ins AFTER INSERT ON alerts REFERENCING NEW TABLE AS new_rows
    FOR EACH STATEMENT EXECUTE FUNCTION alert_rollup_trigger();
CREATE TRIGGER alerts_rollup_del AFTER DELETE ON alerts REFERENCING OLD TABLE AS old_rows
    FOR EACH STATEMENT EXECUTE FUNCTION alert_rollup_trigger();
CREATE TRIGGER alerts_rollup_upd AFTER UPDATE ON alerts REFERENCING OLD TABLE AS old_rows NEW TABLE AS new_rows
    FOR EACH STATEMENT EXECUTE FUNCTION alert_rollup_trigger();
CREATE TRIGGER alerts_rollup_trunc AFTER TRUNCATE ON alerts
    FOR EACH STATEMENT EXECUTE FUNCTION alert_rollup_trigger();

-- Builds the rollup from alerts while the pipeline keeps inserting: a short
-- SHARE lock fences the alerts present now (rebuild_to), the triggers count
-- every later one, and the rest is added in id chunks, one commit each.
-- A rebuild that stopped half way (not ready, not dirty) resumes.
-- Needs the alerts id sequence uncached (CACHE 1, the default), so ids
-- handed out after the fence are above rebuild_to.
CREATE OR REPLACE PROCEDURE alert_rollup_rebuild(tenant_schema text, chunk bigint DEFAULT 200000)
LANGUAGE plpgsql AS $p$
DECLARE
    st record;
    lo bigint;
    hi bigint;
BEGIN
    -- One rebuild per tenant (the backend takes the same lock first; the
    -- lock is per session, so its own CALL re-enters it).
    IF NOT pg_try_advisory_lock(hashtext('alert_rollup'), hashtext(tenant_schema)) THEN
        RAISE NOTICE 'alert rollup of % is being built by another session', tenant_schema;
        RETURN;
    END IF;
    PERFORM set_config('search_path', quote_ident(tenant_schema), true);
    SELECT * INTO st FROM alert_hourly_state;
    IF st.ready OR st.dirty OR st.rebuild_to = 0 THEN
        LOCK TABLE alerts IN SHARE MODE; -- before the state row: triggers update it while holding alerts
        TRUNCATE alert_hourly_groups;
        UPDATE alert_hourly_state SET ready = false, dirty = false,
            rebuild_to = (SELECT COALESCE(max(id), 0) FROM alerts), rebuilt_to = 0, updated_at = now()
            RETURNING * INTO st;
        COMMIT;
    END IF;
    lo := st.rebuilt_to;
    WHILE lo < st.rebuild_to LOOP
        PERFORM set_config('search_path', quote_ident(tenant_schema), true);
        hi := least(lo + chunk, st.rebuild_to);
        EXECUTE alert_rollup_upsert_sql(format('(SELECT * FROM alerts WHERE id > %s AND id <= %s)', lo, hi));
        UPDATE alert_hourly_state SET rebuilt_to = hi, updated_at = now();
        COMMIT;
        lo := hi;
    END LOOP;
    PERFORM set_config('search_path', quote_ident(tenant_schema), true);
    UPDATE alert_hourly_state SET ready = true, updated_at = now();
    COMMIT;
    PERFORM pg_advisory_unlock(hashtext('alert_rollup'), hashtext(tenant_schema));
END
$p$;
COMMIT;
\endif
