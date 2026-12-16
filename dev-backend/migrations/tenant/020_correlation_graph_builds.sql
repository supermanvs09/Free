BEGIN;

-- ===========================================================================
-- Queue of access-graph builds, consumed by the correlation poller.
--
-- One build writes the tenant's whole fact graph into Neo4j (see
-- engine/factgraph*.go). It is queued after a scan (POST /correlation/refresh),
-- by the safety-net worker when the graph is missing or too old, and on demand.
-- ===========================================================================

CREATE TABLE IF NOT EXISTS :"schema".correlation_graph_builds (
    id            UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    status        TEXT        NOT NULL DEFAULT 'pending'
                  CHECK (status IN ('pending', 'running', 'completed', 'failed')),
    reason        TEXT        NOT NULL DEFAULT '',      -- scan | manual | stale | missing
    scan_id       TEXT        NOT NULL DEFAULT '',      -- the discovery scan that triggered it
    requested_by  TEXT        NOT NULL DEFAULT '',
    error         TEXT,
    node_count    INTEGER,
    edge_count    INTEGER,
    requested_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    started_at    TIMESTAMPTZ,
    finished_at   TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_correlation_graph_builds_status
    ON :"schema".correlation_graph_builds (status, requested_at);

COMMIT;
