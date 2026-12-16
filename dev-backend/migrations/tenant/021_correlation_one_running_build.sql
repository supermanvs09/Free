BEGIN;

-- ===========================================================================
-- One running access-graph build per tenant.
--
-- A build ends by deleting everything that is not its own version, so two builds
-- of a tenant running at once (several backend instances) would delete each
-- other's data. The queue claim treats a violation as "nothing to claim yet".
-- ===========================================================================

-- Leftover duplicates would stop the index being created: keep the newest.
UPDATE :"schema".correlation_graph_builds
   SET status = 'failed', error = 'abandoned: superseded by a newer build', finished_at = now()
 WHERE status = 'running'
   AND id <> (SELECT id FROM :"schema".correlation_graph_builds
               WHERE status = 'running' ORDER BY started_at DESC NULLS LAST LIMIT 1);

CREATE UNIQUE INDEX IF NOT EXISTS uq_correlation_graph_builds_one_running
    ON :"schema".correlation_graph_builds ((true)) WHERE status = 'running';

COMMIT;
