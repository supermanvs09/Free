package main

import (
	"context"
	"log/slog"

	"nhi-backend-api/internal/modules/correlation"
	"nhi-backend-api/internal/modules/correlation/engine"
	"nhi-backend-api/internal/platform/clickhouse"
	"nhi-backend-api/internal/platform/config"
	"nhi-backend-api/internal/platform/database"
	"nhi-backend-api/internal/platform/neo4jdb"
	"nhi-backend-api/internal/platform/scope"
)

// correlationApp is the correlation engine's API handler and the poller that
// drains every tenant's run and build queues. Its methods are safe on a nil
// receiver, so a disabled feature needs no checks at the call sites.
type correlationApp struct {
	handler *correlation.Handler
	poller  *engine.Poller
}

// newCorrelation builds the correlation feature on the backend's own pool of
// nhi_db. ch may be nil (ClickHouse not configured). resolver gives each user
// only their saved accounts and regions.
func newCorrelation(db *database.PostgresDB, ch *clickhouse.Client, cc config.CorrelationConfig, graph *neo4jdb.Client, resolver *scope.Resolver) *correlationApp {
	handler, poller := correlation.New(db.DB, db.GlobalSchema(), ch, cc, graph, resolver)
	return &correlationApp{handler: handler, poller: poller}
}

func (a *correlationApp) handlers() *correlation.Handler {
	if a == nil {
		return nil
	}
	return a.handler
}

// start runs the poller until ctx is cancelled.
func (a *correlationApp) start(ctx context.Context) {
	if a == nil || a.poller == nil {
		return
	}
	go a.poller.Run(ctx)
	slog.Info("correlation run queue poller started")
}
