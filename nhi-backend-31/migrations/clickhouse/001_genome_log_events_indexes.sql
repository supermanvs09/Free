-- Apply once per tenant ClickHouse database (e.g. Bimasugam_clickhouse) or shared monitoring database.
-- Each statement is standalone so it can be executed directly in DBeaver (Alt+X) or clickhouse-client --multiquery.
--
-- Live schema:
--   ENGINE = ReplacingMergeTree(ingested_at)
--   PARTITION BY toYYYYMM(event_time)
--   ORDER BY (event_id)
--   TTL toDateTime(event_time) + toIntervalYear(2)
--   SETTINGS index_granularity = 8192
--
-- 1. Safe universal data-skipping indexes (instant metadata DDL; new inserts
--    are indexed automatically; compatible with ReplacingMergeTree + TTL):

ALTER TABLE log_events
    ADD INDEX IF NOT EXISTS idx_genome_account_id account_id TYPE bloom_filter(0.01) GRANULARITY 1;

ALTER TABLE log_events
    ADD INDEX IF NOT EXISTS idx_genome_event_time event_time TYPE minmax GRANULARITY 1;

ALTER TABLE log_events
    ADD INDEX IF NOT EXISTS idx_genome_source_type source_type TYPE set(32) GRANULARITY 1;

ALTER TABLE log_events
    ADD INDEX IF NOT EXISTS idx_genome_workload_key workload_key TYPE bloom_filter(0.01) GRANULARITY 1;

ALTER TABLE log_events
    ADD INDEX IF NOT EXISTS idx_genome_identity_name identity_name TYPE bloom_filter(0.01) GRANULARITY 1;

ALTER TABLE log_events
    ADD INDEX IF NOT EXISTS idx_genome_instance_arn instance_arn TYPE bloom_filter(0.01) GRANULARITY 1;

ALTER TABLE log_events
    ADD INDEX IF NOT EXISTS idx_genome_instance_profile_arn instance_profile_arn TYPE bloom_filter(0.01) GRANULARITY 1;

-- 2. One-time non-blocking background backfill for existing historical parts:

ALTER TABLE log_events MATERIALIZE INDEX idx_genome_account_id SETTINGS mutations_sync = 0;
ALTER TABLE log_events MATERIALIZE INDEX idx_genome_event_time SETTINGS mutations_sync = 0;
ALTER TABLE log_events MATERIALIZE INDEX idx_genome_source_type SETTINGS mutations_sync = 0;
ALTER TABLE log_events MATERIALIZE INDEX idx_genome_workload_key SETTINGS mutations_sync = 0;
ALTER TABLE log_events MATERIALIZE INDEX idx_genome_identity_name SETTINGS mutations_sync = 0;
ALTER TABLE log_events MATERIALIZE INDEX idx_genome_instance_arn SETTINGS mutations_sync = 0;
ALTER TABLE log_events MATERIALIZE INDEX idx_genome_instance_profile_arn SETTINGS mutations_sync = 0;
