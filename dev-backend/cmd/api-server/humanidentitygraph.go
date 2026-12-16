package main

import (
	"nhi-backend-api/internal/modules/humanidentitygraph"
	"nhi-backend-api/internal/platform/config"
	"nhi-backend-api/internal/platform/database"
	"nhi-backend-api/internal/platform/neo4jdb"
)

// newHumanIdentityGraph builds the human-identity correlation graph feature
// on the backend's own pool of nhi_db. It returns a nil handler when the
// feature is disabled (NHI_HIGRAPH_ENABLED=false, the default), which routes
// registration already treats as "mount nothing".
func newHumanIdentityGraph(db *database.PostgresDB, cfg config.HumanIdentityGraphConfig, graph *neo4jdb.Client) (*humanidentitygraph.Handler, error) {
	return humanidentitygraph.New(db.DB, cfg, graph)
}
