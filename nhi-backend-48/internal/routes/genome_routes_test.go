package routes

import (
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/gorilla/mux"

	"nhi-backend-api/internal/modules/genome/anomalydetail"
	"nhi-backend-api/internal/modules/genome/anomalyevidence"
	"nhi-backend-api/internal/modules/genome/anomalyfeedback"
	"nhi-backend-api/internal/modules/genome/anomalylist"
	"nhi-backend-api/internal/modules/genome/dashboardactivity"
	"nhi-backend-api/internal/modules/genome/dashboardsummary"
	"nhi-backend-api/internal/modules/genome/identityactivity"
	"nhi-backend-api/internal/modules/genome/identitybaseline"
	"nhi-backend-api/internal/modules/genome/identitygenome"
	"nhi-backend-api/internal/modules/genome/identitylist"
	"nhi-backend-api/internal/modules/genome/identitysummary"
	"nhi-backend-api/internal/modules/genome/identitytimeline"
)

func TestGenomeRoutesMatchSubResourcesFirst(t *testing.T) {
	r := mux.NewRouter()
	registerGenome(r, &GenomeHandlers{
		DashboardSummary: &dashboardsummary.DashboardSummaryHandler{},
		IdentityActivity: &identityactivity.IdentityActivityHandler{},
		IdentityGenome:   &identitygenome.IdentityGenomeHandler{},
		IdentityTimeline: &identitytimeline.IdentityTimelineHandler{},
		IdentitySummary:  &identitysummary.IdentitySummaryHandler{},
		Full: &GenomeFull{
			dashboardActivity: &dashboardactivity.Handler{},
			identityList:      &identitylist.Handler{},
			identityBaseline:  &identitybaseline.Handler{},
			anomalyList:       &anomalylist.Handler{},
			anomalyDetail:     &anomalydetail.Handler{},
			anomalyEvidence:   &anomalyevidence.Handler{},
			anomalyFeedback:   &anomalyfeedback.Handler{},
		},
	})

	arn := "ecs:ap-south-2:cluster:service:family:task"
	for path, want := range map[string]string{
		"/genome/dashboard/summary":                    "/genome/dashboard/summary",
		"/genome/dashboard/activity":                   "/genome/dashboard/activity",
		"/genome/identities":                           "/genome/identities",
		"/genome/identities/ECS/" + arn + "/baseline":  "/genome/identities/{source_type}/{identity_name:.+}/baseline",
		"/genome/identities/ECS/" + arn + "/activity":  "/genome/identities/{source_type}/{identity_name:.+}/activity",
		"/genome/identities/ECS/" + arn + "/genome":    "/genome/identities/{source_type}/{identity_name:.+}/genome",
		"/genome/identities/ECS/" + arn + "/timeline":  "/genome/identities/{source_type}/{identity_name:.+}/timeline",
		"/genome/identities/ECS/" + arn:                "/genome/identities/{source_type}/{identity_name:.+}",
		"/genome/anomalies":                            "/genome/anomalies",
		"/genome/anomalies/42":                         "/genome/anomalies/{alert_id}",
		"/genome/anomalies/42/evidence":                "/genome/anomalies/{alert_id}/evidence",
	} {
		var m mux.RouteMatch
		if !r.Match(httptest.NewRequest(http.MethodGet, path, nil), &m) {
			t.Errorf("GET %s: no route", path)
			continue
		}
		if got, _ := m.Route.GetPathTemplate(); got != want {
			t.Errorf("GET %s matched %s, want %s", path, got, want)
		}
	}

	var postMatch mux.RouteMatch
	if !r.Match(httptest.NewRequest(http.MethodPost, "/genome/anomalies/42/feedback", nil), &postMatch) {
		t.Fatalf("POST /genome/anomalies/42/feedback: no route")
	}

	// Verify removed routes are not mounted (or do not have dedicated sub-routes).
	for _, removed := range []struct {
		method string
		path   string
	}{
		{http.MethodGet, "/genome/dashboard/drift"},
		{http.MethodGet, "/genome/containment"},
		{http.MethodPost, "/genome/identities/ECS/" + arn + "/containment/freeze"},
		{http.MethodPost, "/genome/anomalies/42/disposition"},
	} {
		var m mux.RouteMatch
		if r.Match(httptest.NewRequest(removed.method, removed.path, nil), &m) {
			t.Errorf("%s %s unexpectedly matched a route", removed.method, removed.path)
		}
	}
}
