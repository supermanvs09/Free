// Package features serves GET /remediation/features (every role): which
// remediation features this server has turned on, so the console shows only
// what works. The answer is { "data": { "one_click": bool } }.
package features

import (
	"net/http"

	"nhi-backend-api/internal/modules/remediation/common"
	"nhi-backend-api/internal/remediation/engine"
)

type Handler struct{ core *engine.Service }

func NewHandler(core *engine.Service) *Handler { return &Handler{core: core} }

type Features struct {
	OneClick bool `json:"one_click"` // REMEDIATION_ONE_CLICK_ENABLED
}

// Get handles GET /features.
func (h *Handler) Get(w http.ResponseWriter, r *http.Request) {
	if _, ok := common.Begin(w, r); !ok {
		return
	}
	common.Respond(w, http.StatusOK, Features{OneClick: h.core.OneClickEnabled()})
}
