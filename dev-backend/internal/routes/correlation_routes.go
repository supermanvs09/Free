package routes

import (
	"net/http"

	"github.com/gorilla/mux"

	"nhi-backend-api/internal/modules/correlation"
)

// CorrelationBasePath is where the correlation API is mounted, below /api/v1
// (and /api). Change this one constant to move every endpoint.
const CorrelationBasePath = "/correlation"

// registerCorrelation mounts the endpoints of the correlation engine: catalog,
// blast-radius, graph (live), graph/expand, graph/impact and graph/policy (the access graph),
// paths, runs and builds (POST queues, GET reads), and refresh (queues a build).
func registerCorrelation(router *mux.Router, h *correlation.Handler) {
	if h == nil {
		return
	}
	r := router.PathPrefix(CorrelationBasePath).Subrouter()
	r.HandleFunc("/catalog", h.Catalog).Methods(http.MethodGet)
	r.HandleFunc("/blast-radius", h.BlastRadius).Methods(http.MethodGet)
	r.HandleFunc("/graph", h.Graph).Methods(http.MethodGet)
	r.HandleFunc("/graph/expand", h.Expand).Methods(http.MethodGet)
	r.HandleFunc("/graph/impact", h.Impact).Methods(http.MethodGet)
	r.HandleFunc("/graph/policy", h.Policy).Methods(http.MethodGet)
	r.HandleFunc("/refresh", h.Refresh).Methods(http.MethodPost)
	r.HandleFunc("/builds", h.Builds).Methods(http.MethodGet)
	r.HandleFunc("/paths", h.Paths).Methods(http.MethodGet)
	r.HandleFunc("/runs", h.CreateRun).Methods(http.MethodPost)
	r.HandleFunc("/runs", h.Runs).Methods(http.MethodGet)
}
