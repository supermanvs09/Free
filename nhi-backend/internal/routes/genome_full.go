// package routes

// import (
// 	"net/http"

// 	"github.com/gorilla/mux"

// 	"nhi-backend-api/internal/modules/genome/anomalydetail"
// 	"nhi-backend-api/internal/modules/genome/anomalydisposition"
// 	"nhi-backend-api/internal/modules/genome/anomalyevidence"
// 	"nhi-backend-api/internal/modules/genome/anomalyfeedback"
// 	"nhi-backend-api/internal/modules/genome/anomalylist"
// 	"nhi-backend-api/internal/modules/genome/common"
// 	"nhi-backend-api/internal/modules/genome/containmentfreeze"
// 	"nhi-backend-api/internal/modules/genome/containmentlist"
// 	"nhi-backend-api/internal/modules/genome/dashboardactivity"
// 	"nhi-backend-api/internal/modules/genome/dashboarddrift"
// 	"nhi-backend-api/internal/modules/genome/identitybaseline"
// 	"nhi-backend-api/internal/modules/genome/identitycontainment"
// 	"nhi-backend-api/internal/modules/genome/identitydrift"
// 	"nhi-backend-api/internal/modules/genome/identitylist"
// 	"nhi-backend-api/internal/modules/genome/identitypeers"
// 	"nhi-backend-api/internal/platform/scope"
// )

// // GenomeFull is the rest of the NHI Genome contract (backend_api_contract.md):
// // fleet list, call-volume and drift dashboards, baseline, peers, drift,
// // anomalies (list, detail, evidence, feedback, disposition) and containment.
// // Containment and disposition answer 501 until their back ends exist, as the
// // contract says. Each package answers in the contract's own envelope
// // ({data, meta} / {error}) and honours NHI_GENOME_WORKLOAD_TYPES.
// type GenomeFull struct {
// 	dashboardActivity   *dashboardactivity.Handler
// 	dashboardDrift      *dashboarddrift.Handler
// 	identityList        *identitylist.Handler
// 	identityBaseline    *identitybaseline.Handler
// 	identityPeers       *identitypeers.Handler
// 	identityDrift       *identitydrift.Handler
// 	identityContainment *identitycontainment.Handler
// 	containmentFreeze   *containmentfreeze.Handler
// 	containmentList     *containmentlist.Handler
// 	anomalyList         *anomalylist.Handler
// 	anomalyDetail       *anomalydetail.Handler
// 	anomalyEvidence     *anomalyevidence.Handler
// 	anomalyFeedback     *anomalyfeedback.Handler
// 	anomalyDisposition  *anomalydisposition.Handler
// }

// // NewGenomeFull wires the packages. events may be nil (no monitoring
// // ClickHouse): event-backed fields are then null instead of failing.
// func NewGenomeFull(resolver *scope.Resolver, events *common.MonitoringEvents) *GenomeFull {
// 	lookup := common.NewMonitoredIdentityLookup(resolver)
// 	driftRepo := identitydrift.NewRepository()
// 	return &GenomeFull{
// 		dashboardActivity:   dashboardactivity.NewHandler(dashboardactivity.NewService(lookup, dashboardactivity.NewRepository(), events)),
// 		dashboardDrift:      dashboarddrift.NewHandler(dashboarddrift.NewService(dashboarddrift.NewRepository(), resolver)),
// 		identityList:        identitylist.NewHandler(identitylist.NewService(lookup, identitylist.NewRepository(), events)),
// 		identityBaseline:    identitybaseline.NewHandler(identitybaseline.NewService(lookup, identitybaseline.NewRepository(), driftRepo)),
// 		identityPeers:       identitypeers.NewHandler(identitypeers.NewService(lookup, identitypeers.NewRepository(), events)),
// 		identityDrift:       identitydrift.NewHandler(identitydrift.NewService(lookup, driftRepo)),
// 		identityContainment: identitycontainment.NewHandler(identitycontainment.NewService(lookup,identitycontainment.NewRepository())),
// 		containmentFreeze:   containmentfreeze.NewHandler(containmentfreeze.NewService(lookup)),
// 		containmentList:     containmentlist.NewHandler(containmentlist.NewService()),
// 		anomalyList:         anomalylist.NewHandler(anomalylist.NewService(lookup, anomalylist.NewRepository(), events)),
// 		anomalyDetail:       anomalydetail.NewHandler(anomalydetail.NewService(lookup, anomalydetail.NewRepository(), events)),
// 		anomalyEvidence:     anomalyevidence.NewHandler(anomalyevidence.NewService(lookup, anomalyevidence.NewRepository(), events)),
// 		anomalyFeedback:     anomalyfeedback.NewHandler(anomalyfeedback.NewService(anomalyfeedback.NewRepository(), resolver)),
// 		anomalyDisposition:  anomalydisposition.NewHandler(anomalydisposition.NewService()),
// 	}
// }

// // register mounts the routes on the /genome subrouter. The identity
// // sub-resources go first: identity_name is greedy ({identity_name:.+}), so the
// // plain identity route must be last.
// func (g *GenomeFull) register(r *mux.Router) {
// 	if g == nil {
// 		return
// 	}
// 	get := func(path string, h http.HandlerFunc) { r.HandleFunc(path, h).Methods(http.MethodGet) }
// 	post := func(path string, h http.HandlerFunc) { r.HandleFunc(path, h).Methods(http.MethodPost) }

// 	get("/dashboard/activity", g.dashboardActivity.Get)
// 	get("/dashboard/drift", g.dashboardDrift.Get)
// 	get("/identities", g.identityList.Get)
// 	get("/identities/{source_type}/{identity_name:.+}/baseline", g.identityBaseline.Get)
// 	get("/identities/{source_type}/{identity_name:.+}/peers", g.identityPeers.Get)
// 	get("/identities/{source_type}/{identity_name:.+}/drift", g.identityDrift.Get)
// 	get("/identities/{source_type}/{identity_name:.+}/containment", g.identityContainment.Get)
// 	post("/identities/{source_type}/{identity_name:.+}/containment/freeze", g.containmentFreeze.Post)
// 	get("/anomalies", g.anomalyList.Get)
// 	get("/anomalies/{alert_id}", g.anomalyDetail.Get)
// 	get("/anomalies/{alert_id}/evidence", g.anomalyEvidence.Get)
// 	post("/anomalies/{alert_id}/feedback", g.anomalyFeedback.Post)
// 	post("/anomalies/{alert_id}/disposition", g.anomalyDisposition.Post)
// 	get("/containment", g.containmentList.Get)
// }

package routes

import (
	"context"
	"net/http"

	"github.com/gorilla/mux"

	"nhi-backend-api/internal/modules/genome/anomalydetail"
	"nhi-backend-api/internal/modules/genome/anomalydisposition"
	"nhi-backend-api/internal/modules/genome/anomalyevidence"
	"nhi-backend-api/internal/modules/genome/anomalyfeedback"
	"nhi-backend-api/internal/modules/genome/anomalylist"
	"nhi-backend-api/internal/modules/genome/common"
	"nhi-backend-api/internal/modules/genome/containmentfreeze"
	"nhi-backend-api/internal/modules/genome/containmentlist"
	"nhi-backend-api/internal/modules/genome/dashboardactivity"
	"nhi-backend-api/internal/modules/genome/dashboarddrift"
	"nhi-backend-api/internal/modules/genome/identitybaseline"
	"nhi-backend-api/internal/modules/genome/identitycontainment"
	"nhi-backend-api/internal/modules/genome/identitydrift"
	"nhi-backend-api/internal/modules/genome/identitylist"
	"nhi-backend-api/internal/modules/genome/identitypeers"
	"nhi-backend-api/internal/platform/scope"
)

// GenomeFull is the rest of the NHI Genome contract:
//
//   - fleet identity list
//   - activity and drift dashboards
//   - identity baseline
//   - peers
//   - drift
//   - containment
//   - anomalies
type GenomeFull struct {
	dashboardActivity   *dashboardactivity.Handler
	dashboardDrift      *dashboarddrift.Handler
	identityList        *identitylist.Handler
	identityBaseline    *identitybaseline.Handler
	identityPeers       *identitypeers.Handler
	identityDrift       *identitydrift.Handler
	identityContainment *identitycontainment.Handler
	containmentFreeze   *containmentfreeze.Handler
	containmentList     *containmentlist.Handler
	anomalyList         *anomalylist.Handler
	anomalyDetail       *anomalydetail.Handler
	anomalyEvidence     *anomalyevidence.Handler
	anomalyFeedback     *anomalyfeedback.Handler
	anomalyDisposition  *anomalydisposition.Handler
}

// NewGenomeFull wires the Genome endpoint packages.
//
// events may be nil when monitoring ClickHouse is not configured.
// Event-backed fields then degrade to null or empty values according
// to the individual endpoint's behavior.
func NewGenomeFull(
	resolver *scope.Resolver,
	events *common.MonitoringEvents,
) *GenomeFull {
	lookup := common.NewMonitoredIdentityLookup(resolver)

	driftRepo := identitydrift.NewRepository()

	return &GenomeFull{
		dashboardActivity: dashboardactivity.NewHandler(
			dashboardactivity.NewService(
				lookup,
				dashboardactivity.NewRepository(),
				events,
			),
		),

		dashboardDrift: dashboarddrift.NewHandler(
			dashboarddrift.NewService(
				dashboarddrift.NewRepository(),
				resolver,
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
				driftRepo,
			),
		),

		identityPeers: identitypeers.NewHandler(
			identitypeers.NewService(
				lookup,
				identitypeers.NewRepository(),
				events,
			),
		),

		identityDrift: identitydrift.NewHandler(
			identitydrift.NewService(
				lookup,
				driftRepo,
			),
		),

	identityContainment: identitycontainment.NewHandler(
	identitycontainment.NewService(
		lookup,
		identitycontainment.NewRepository(),
		events,
	),
),

		containmentFreeze: containmentfreeze.NewHandler(
			containmentfreeze.NewService(
				lookup,
			),
		),

		containmentList: containmentlist.NewHandler(
			containmentlist.NewService(),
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

		anomalyDisposition: anomalydisposition.NewHandler(
			anomalydisposition.NewService(),
		),
	}
}

// register mounts the routes on the /genome subrouter.
//
// Identity sub-resource routes are registered before the plain identity route
// because identity_name uses a greedy route matcher.
// ResolveAnomalyKeys lets GET /anomalies?source_type=&identity_name= take a
// genome page key and list the alerts recorded under its event names.
func (g *GenomeFull) ResolveAnomalyKeys(f func(ctx context.Context, userID, tenantID, dbName, sourceType, identityName string) ([]common.MonitoringKey, bool, error)) {
	g.anomalyList.ResolveKeys = f
}

func (g *GenomeFull) register(r *mux.Router) {
	if g == nil {
		return
	}

	get := func(
		path string,
		handler http.HandlerFunc,
	) {
		r.HandleFunc(
			path,
			handler,
		).Methods(http.MethodGet)
	}

	post := func(
		path string,
		handler http.HandlerFunc,
	) {
		r.HandleFunc(
			path,
			handler,
		).Methods(http.MethodPost)
	}

	get(
		"/dashboard/activity",
		g.dashboardActivity.Get,
	)

	get(
		"/dashboard/drift",
		g.dashboardDrift.Get,
	)

	get(
		"/identities",
		g.identityList.Get,
	)

	get(
		"/identities/{source_type}/{identity_name:.+}/baseline",
		g.identityBaseline.Get,
	)

	get(
		"/identities/{source_type}/{identity_name:.+}/peers",
		g.identityPeers.Get,
	)

	get(
		"/identities/{source_type}/{identity_name:.+}/drift",
		g.identityDrift.Get,
	)

	get(
		"/identities/{source_type}/{identity_name:.+}/containment",
		g.identityContainment.Get,
	)

	post(
		"/identities/{source_type}/{identity_name:.+}/containment/freeze",
		g.containmentFreeze.Post,
	)

	get(
		"/anomalies",
		g.anomalyList.Get,
	)

	get(
		"/anomalies/{alert_id}",
		g.anomalyDetail.Get,
	)

	get(
		"/anomalies/{alert_id}/evidence",
		g.anomalyEvidence.Get,
	)

	post(
		"/anomalies/{alert_id}/feedback",
		g.anomalyFeedback.Post,
	)

	post(
		"/anomalies/{alert_id}/disposition",
		g.anomalyDisposition.Post,
	)

	get(
		"/containment",
		g.containmentList.Get,
	)
}
