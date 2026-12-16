package routes

import (
	"net/http"

	"github.com/gorilla/mux"

	"nhi-backend-api/internal/modules/humanidentitygraph"
)

// HumanIdentityGraphBasePath is where the human-identity correlation graph
// API is mounted, below /api/v1 (and /api), isolated from /correlation/*.
const HumanIdentityGraphBasePath = "/human-identity-graph"

// registerHumanIdentityGraph mounts the three endpoints of the human-identity
// graph engine: the human list, the graph around one human, and the sync
// trigger that re-runs the rule registry.
func registerHumanIdentityGraph(router *mux.Router, h *humanidentitygraph.Handler) {
	if h == nil {
		return
	}
	r := router.PathPrefix(HumanIdentityGraphBasePath).Subrouter()
	r.HandleFunc("/humans", h.Humans).Methods(http.MethodGet)
	r.HandleFunc("/graph", h.Subgraph).Methods(http.MethodGet)
	r.HandleFunc("/sync", h.TriggerSync).Methods(http.MethodPost)
}
