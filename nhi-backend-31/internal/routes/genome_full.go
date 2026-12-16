package routes

import (
	"context"
	"net/http"

	"github.com/gorilla/mux"

	"nhi-backend-api/internal/modules/genome/anomalydetail"
	"nhi-backend-api/internal/modules/genome/anomalyevidence"
	"nhi-backend-api/internal/modules/genome/anomalyfeedback"
	"nhi-backend-api/internal/modules/genome/anomalylist"
	"nhi-backend-api/internal/modules/genome/common"
	"nhi-backend-api/internal/modules/genome/dashboardactivity"
	"nhi-backend-api/internal/modules/genome/identitybaseline"
	"nhi-backend-api/internal/modules/genome/identitylist"
	"nhi-backend-api/internal/platform/scope"
)

// GenomeFull wires the active NHI Genome endpoints mounted before the greedy
// identity summary route:
//   - GET  /dashboard/activity
//   - GET  /identities
//   - GET  /identities/{source_type}/{identity_name:.+}/baseline
//   - GET  /anomalies
//   - GET  /anomalies/{alert_id}
//   - GET  /anomalies/{alert_id}/evidence
//   - POST /anomalies/{alert_id}/feedback
type GenomeFull struct {
	dashboardActivity *dashboardactivity.Handler
	identityList      *identitylist.Handler
	identityBaseline  *identitybaseline.Handler
	anomalyList       *anomalylist.Handler
	anomalyDetail     *anomalydetail.Handler
	anomalyEvidence   *anomalyevidence.Handler
	anomalyFeedback   *anomalyfeedback.Handler
}

// NewGenomeFull wires the active Genome endpoint packages.
func NewGenomeFull(
	resolver *scope.Resolver,
	events *common.MonitoringEvents,
) *GenomeFull {
	lookup := common.NewMonitoredIdentityLookupWithEvents(resolver, events)

	return &GenomeFull{
		dashboardActivity: dashboardactivity.NewHandler(
			dashboardactivity.NewService(
				lookup,
				dashboardactivity.NewRepository(),
				events,
			),
		),
		identityList: identitylist.NewHandler(
			identitylist.NewService(
				lookup,
				identitylist.NewRepository(),
				events,
			),
		),
		identityBaseline: identitybaseline.NewHandler(
			identitybaseline.NewService(
				lookup,
				identitybaseline.NewRepository(),
			),
		),
		anomalyList: anomalylist.NewHandler(
			anomalylist.NewService(
				lookup,
				anomalylist.NewRepository(),
				events,
			),
		),
		anomalyDetail: anomalydetail.NewHandler(
			anomalydetail.NewService(
				lookup,
				anomalydetail.NewRepository(),
				events,
			),
		),
		anomalyEvidence: anomalyevidence.NewHandler(
			anomalyevidence.NewService(
				lookup,
				anomalyevidence.NewRepository(),
				events,
			),
		),
		anomalyFeedback: anomalyfeedback.NewHandler(
			anomalyfeedback.NewService(
				anomalyfeedback.NewRepository(),
				resolver,
			),
		),
	}
}

// ResolveAnomalyKeys lets GET /anomalies?source_type=&identity_name= take a
// genome page key and list the alerts recorded under its event names.
func (g *GenomeFull) ResolveAnomalyKeys(f func(ctx context.Context, userID, tenantID, dbName, sourceType, identityName string) ([]common.MonitoringKey, bool, error)) {
	if g == nil || g.anomalyList == nil {
		return
	}
	g.anomalyList.ResolveKeys = f
}

func (g *GenomeFull) register(r *mux.Router) {
	if g == nil {
		return
	}

	get := func(path string, handler http.HandlerFunc) {
		r.HandleFunc(path, handler).Methods(http.MethodGet)
	}
	post := func(path string, handler http.HandlerFunc) {
		r.HandleFunc(path, handler).Methods(http.MethodPost)
	}

	get("/dashboard/activity", g.dashboardActivity.Get)
	get("/identities", g.identityList.Get)
	get("/identities/{source_type}/{identity_name:.+}/baseline", g.identityBaseline.Get)
	get("/anomalies", g.anomalyList.Get)
	get("/anomalies/{alert_id}", g.anomalyDetail.Get)
	get("/anomalies/{alert_id}/evidence", g.anomalyEvidence.Get)
	post("/anomalies/{alert_id}/feedback", g.anomalyFeedback.Post)
}
