package humanidentitygraph

import (
	"context"
	"errors"
	"fmt"
	"slices"

	"nhi-backend-api/internal/modules/humanidentitygraph/engine"
	"nhi-backend-api/internal/platform/database"
)

// caller is who is asking: the tenant comes from the JWT only.
type caller struct {
	DBName string // the tenant's schema
}

// ErrGraphNotConfigured is returned by Graph when Neo4j is not connected
// (NHI_HIGRAPH_DRY_RUN=true, or NHI_HIGRAPH_ENABLED=false). The rule
// registry can still run (POST /sync) and report its findings without
// Neo4j; only reading the stored graph needs a live connection.
var ErrGraphNotConfigured = errors.New("the human identity graph is not connected to Neo4j (NHI_HIGRAPH_DRY_RUN=true)")

// ErrSyncBusy is returned by Sync while another sync is running.
var ErrSyncBusy = errors.New("another human identity graph sync is running; try again when it has finished")

// Service composes the engine's calls into the three endpoints. neo may be
// nil (dry-run mode): Humans and Sync still work; Graph reports
// ErrGraphNotConfigured.
type Service struct {
	eng *engine.Engine
	rp  *engine.Repo
	neo *engine.GraphClient
}

func NewService(eng *engine.Engine, rp *engine.Repo, neo *engine.GraphClient) *Service {
	return &Service{eng: eng, rp: rp, neo: neo}
}

// Humans lists the tenant's human identities, only those of accountIDs when given.
func (s *Service) Humans(ctx context.Context, c caller, accountIDs []string) ([]engine.HumanSummary, error) {
	humans, err := s.rp.ListHumans(ctx, c.DBName, accountIDs)
	if err != nil {
		return nil, fmt.Errorf("list humans: %w", err)
	}
	return humans, nil
}

// Graph returns one person's graph and the other people connected to their
// policies, groups and roles. A person who is not one of the caller's tenant's
// current people gets an empty graph.
func (s *Service) Graph(ctx context.Context, c caller, humanID string, maxHops int) (*GraphResponse, error) {
	if s.neo == nil {
		return nil, ErrGraphNotConfigured
	}
	people, err := s.rp.ListHumans(ctx, c.DBName, nil) // every person: holders of shared items can be in any account
	// A tenant with no people table has no people: same empty graph.
	if err != nil && !database.IsMissingTable(err) {
		return nil, fmt.Errorf("list humans: %w", err)
	}
	if !slices.ContainsFunc(people, func(p engine.HumanSummary) bool { return p.ID == humanID }) {
		return &GraphResponse{
			Subgraph: &engine.Subgraph{Nodes: []engine.SubgraphNode{}, Edges: []engine.SubgraphEdge{}},
			Shared:   []engine.SharedItem{},
		}, nil
	}

	root := "human:" + humanID
	sg, err := s.neo.Subgraph(ctx, c.DBName, root, maxHops)
	if err != nil {
		return nil, err
	}
	connections, err := s.neo.Connections(ctx, c.DBName, root)
	if err != nil {
		return nil, err
	}
	return &GraphResponse{Subgraph: sg, Shared: engine.BuildShared(root, connections, people)}, nil
}

// Sync re-runs the rule registry for the tenant and, unless dry-run, writes
// the resulting edges into Neo4j. With accountIDs, only those accounts' edges
// are written and cleaned up.
func (s *Service) Sync(ctx context.Context, c caller, accountIDs []string) (*engine.RunResult, error) {
	if s.neo != nil { // a dry run writes nothing, so it needs no lock
		release, ok, err := s.rp.LockSync(ctx)
		if err != nil {
			return nil, fmt.Errorf("lock the sync: %w", err)
		}
		if !ok {
			return nil, ErrSyncBusy
		}
		defer release()
	}
	return s.eng.Run(ctx, c.DBName, accountIDs)
}
