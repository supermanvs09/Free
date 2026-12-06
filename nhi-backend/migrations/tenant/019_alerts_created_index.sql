-- Apply once per tenant schema. Safe to run again:
--   psql "$DSN" -v schema=bimasugam -f migrations/tenant/019_alerts_created_index.sql
--
-- GET /genome/anomalies groups every alert in the window, read newest first
-- with keyset batches (ORDER BY created_at DESC, id DESC). Without this index
-- each batch is a full table scan: 578k alerts over 30 days took 47 s, 4.9 s
-- with it. The genome worker creates `alerts`; a schema without it is skipped.
--
-- CONCURRENTLY: the worker keeps inserting while the index builds, so this
-- runs outside a transaction. If a build is interrupted, drop the INVALID
-- index (\d alerts) and run this again; IF NOT EXISTS would skip it.
SELECT to_regclass(format('%I.alerts', :'schema')) IS NOT NULL AS has_alerts \gset
\if :has_alerts
CREATE INDEX CONCURRENTLY IF NOT EXISTS alerts_created_id_idx ON :"schema".alerts USING btree (created_at DESC, id DESC);
\endif
