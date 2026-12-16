package humanidentitygraph

import (
	"database/sql"
	"errors"

	"nhi-backend-api/internal/modules/humanidentitygraph/engine"
	"nhi-backend-api/internal/platform/config"
	"nhi-backend-api/internal/platform/neo4jdb"
)

// New builds the feature: the HTTP handler for the three
// /human-identity-graph endpoints. The caller registers the handler's
// routes; nothing else in the backend needs to know the engine exists.
//
// When cfg.Enabled is false, New returns a nil handler (routes registration
// no-ops on nil, matching the correlation and remediation features). graph is
// the backend's shared Neo4j connection, needed unless cfg.DryRun. It is not
// contacted here, so a Neo4j outage never stops the backend starting.
func New(db *sql.DB, cfg config.HumanIdentityGraphConfig, graph *neo4jdb.Client) (*Handler, error) {
	if !cfg.Enabled {
		return nil, nil
	}

	repo := engine.NewRepo(db)

	var neo *engine.GraphClient
	if !cfg.DryRun {
		if neo = engine.NewGraphClient(graph); neo == nil {
			return nil, errors.New("human identity graph: Neo4j is not configured (NHI_NEO4J_URI)")
		}
	}

	eng := engine.NewEngine(repo, neo, cfg.DryRun)
	svc := NewService(eng, repo, neo)
	return NewHandler(svc), nil
}
