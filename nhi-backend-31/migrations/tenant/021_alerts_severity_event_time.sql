-- Apply once per tenant schema, BEFORE deploying the backend that reads alerts.severity.
-- Safe to run again:
--   psql "$DSN" -v schema=bimasugam -f migrations/tenant/021_alerts_severity_event_time.sql
--
-- severity:   the event's severity, 1 Low, 2 Medium, 3 High, 4 Critical. Filled by
--             the genome worker; empty on older rows, for which the API reads it from
--             ClickHouse as before.
-- event_time: when the event happened (created_at is when it was processed).
--             Filled by the worker; the API does not read it yet.
--
-- Both may be empty, so no rows are rewritten and it is quick on a large table. It needs
-- the table for a moment: if it stops with "lock timeout", nothing changed; run it again.
-- The genome worker adds the same columns itself when it starts for a tenant; this file
-- covers tenants whose worker has not run yet.
SET lock_timeout = '5s';
SELECT to_regclass(format('%I.alerts', :'schema')) IS NOT NULL AS has_alerts \gset
\if :has_alerts
ALTER TABLE :"schema".alerts
    ADD COLUMN IF NOT EXISTS severity SMALLINT,
    ADD COLUMN IF NOT EXISTS event_time TIMESTAMPTZ;
\endif
