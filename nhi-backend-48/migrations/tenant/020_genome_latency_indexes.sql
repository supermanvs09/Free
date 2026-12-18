-- Apply once per tenant schema. Safe to run again:
--   psql "$DSN" -v schema=bimasugam -f migrations/tenant/020_genome_latency_indexes.sql
--
-- Adds the minimal high-impact composite B-tree indexes missing from the
-- scanner/pipeline base schema for NHI Genome read paths (2 on alerts, 1 on
-- identity_risk_scores, and 1 on ecs_task_registry). Redundant prefix indexes
-- on alerts and tables that already carry matching PK/unique indexes
-- (baselines, baseline_versions, daily_stats, identities, identity_credentials)
-- are intentionally omitted to avoid multi-GB index bloat on 60M+ row tables.
-- Every CREATE INDEX uses CONCURRENTLY so pipeline workers keep writing
-- without table locks.

SET maintenance_work_mem = '1GB';

SELECT to_regclass(format('%I.alerts', :'schema')) IS NOT NULL AS has_alerts \gset
\if :has_alerts
CREATE INDEX CONCURRENTLY IF NOT EXISTS alerts_account_created_id_idx
    ON :"schema".alerts USING btree (account_id, created_at DESC, id DESC);
CREATE INDEX CONCURRENTLY IF NOT EXISTS alerts_account_identity_dim_created_id_idx
    ON :"schema".alerts USING btree (account_id, source_type, identity_name, dimension, status, created_at DESC, id DESC);
\endif

SELECT to_regclass(format('%I.identity_risk_scores', :'schema')) IS NOT NULL AS has_identity_risk_scores \gset
\if :has_identity_risk_scores
CREATE INDEX CONCURRENTLY IF NOT EXISTS identity_risk_scores_account_key_window_idx
    ON :"schema".identity_risk_scores USING btree (account_id, source_type, identity_name, window_end DESC, computed_at DESC);
\endif

SELECT to_regclass(format('%I.ecs_task_registry', :'schema')) IS NOT NULL AS has_ecs_task_registry \gset
\if :has_ecs_task_registry
CREATE INDEX CONCURRENTLY IF NOT EXISTS ecs_task_registry_account_task_idx
    ON :"schema".ecs_task_registry USING btree (account_id, task_id) INCLUDE (task_arn, region);
\endif
