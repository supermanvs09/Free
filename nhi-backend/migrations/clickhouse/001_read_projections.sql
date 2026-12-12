-- Read projections for the pipeline's per-tenant ClickHouse tables.
--
-- log_events is ORDER BY (account_id, event_id) and cloudtrail_events is
-- ORDER BY (account_id, event_time, ...): sorted for writing, so every read
-- by identity, caller or resource scanned the account's whole history. A
-- projection is a second, differently sorted copy of the same parts that
-- ClickHouse keeps in step with every insert, merge, TTL and mutation, and
-- picks by itself when it reads fewer rows. Nothing is copied out of the
-- tables, no row can be missed, and the pipeline keeps writing as before.
--
-- Apply once per tenant database (prod: <db_name>_clickhouse), replacing
-- __DB__:
--   sed 's/__DB__/bimasugam_clickhouse/g' 001_read_projections.sql |
--     clickhouse-client --multiquery   (or POST each statement to :8123)
-- Every statement is idempotent. MATERIALIZE builds the projections for the
-- parts that already exist, as a background mutation; watch it with
--   SELECT table, command, parts_to_do, is_done, latest_fail_reason
--   FROM system.mutations WHERE database = '__DB__' AND NOT is_done;
-- Queries are correct while it runs (parts without a projection are read
-- the old way) and get fast part by part. Extra disk is about one more copy
-- of each table's compressed size; check after with
--   SELECT table, name, formatReadableSize(sum(data_compressed_bytes))
--   FROM system.projection_parts WHERE database = '__DB__' AND active
--   GROUP BY table, name;
-- Roll back with ALTER TABLE ... DROP PROJECTION <name>.
--
-- ClickHouse 24.8+ refuses projections on a ReplacingMergeTree unless merges
-- are told what to do with them; 'rebuild' rebuilds them from the merged
-- (deduplicated) rows. Older servers do not know the setting: skip those two
-- statements there (their merges keep duplicates in projections, which the
-- backend's queries deduplicate by event_id anyway).
ALTER TABLE __DB__.log_events MODIFY SETTING deduplicate_merge_projection_mode = 'rebuild';
ALTER TABLE __DB__.cloudtrail_events MODIFY SETTING deduplicate_merge_projection_mode = 'rebuild';

-- One identity's events in a time window (genome identity pages, last seen).
ALTER TABLE __DB__.log_events ADD PROJECTION IF NOT EXISTS p_identity
    (SELECT * ORDER BY (source_type, identity_name, event_time));

-- Alert severity: the risk columns of the events around an alert's window.
-- Time first, not account: one tenant's few hours are then one contiguous
-- slice per part instead of a granule per account.
ALTER TABLE __DB__.log_events ADD PROJECTION IF NOT EXISTS p_event_time
    (SELECT account_id, event_time, event_id, ingested_at, risk_status, event_risk_severity, region
     ORDER BY event_time);

-- One row per workload (genome summary, identity list, workload facts) and
-- the event identity names behind a key (ECS: behind a task role ARN).
ALTER TABLE __DB__.log_events ADD PROJECTION IF NOT EXISTS p_workload
    (SELECT account_id, source_type, instance_arn, workload_key, identity_name,
            if(source_type = 'ECS', if(JSONExtractString(toString(request_parameters), 'roleArn') != '', JSONExtractString(toString(request_parameters), 'roleArn'), if(role_arn != '', role_arn, identity_name)), '') AS ecs_role_arn,
            max(event_time),
            maxOrNullIf(event_time, is_resolved = 1),
            argMax(display_name, event_time),
            argMax(role_arn, event_time),
            argMax(role_kind, event_time),
            argMax(service_name, event_time),
            argMax(cluster_name, event_time)
     GROUP BY account_id, source_type, instance_arn, workload_key, identity_name, ecs_role_arn);

-- One principal's CloudTrail events: by caller, by role (session issuer), by
-- access key.
ALTER TABLE __DB__.cloudtrail_events ADD PROJECTION IF NOT EXISTS p_caller
    (SELECT * ORDER BY (caller_arn, event_time));
ALTER TABLE __DB__.cloudtrail_events ADD PROJECTION IF NOT EXISTS p_issuer
    (SELECT * ORDER BY (session_issuer_arn, event_time));
ALTER TABLE __DB__.cloudtrail_events ADD PROJECTION IF NOT EXISTS p_access_key
    (SELECT * ORDER BY (access_key_id, event_time));

-- Who created / last changed a resource (identity creators, change evidence).
ALTER TABLE __DB__.cloudtrail_events ADD PROJECTION IF NOT EXISTS p_resource
    (SELECT account_id, resource_arn, event_name, event_time, caller_arn, caller_type, access_key_id, source_ip, error_code
     ORDER BY (resource_arn, event_time));

ALTER TABLE __DB__.log_events MATERIALIZE PROJECTION p_identity;
ALTER TABLE __DB__.log_events MATERIALIZE PROJECTION p_event_time;
ALTER TABLE __DB__.log_events MATERIALIZE PROJECTION p_workload;
ALTER TABLE __DB__.cloudtrail_events MATERIALIZE PROJECTION p_caller;
ALTER TABLE __DB__.cloudtrail_events MATERIALIZE PROJECTION p_issuer;
ALTER TABLE __DB__.cloudtrail_events MATERIALIZE PROJECTION p_access_key;
ALTER TABLE __DB__.cloudtrail_events MATERIALIZE PROJECTION p_resource;
