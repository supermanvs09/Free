package assessment

import (
	"bytes"
	"context"
	"encoding/json"
	"io"
	"net/http"
	"net/url"
	"strings"
	"time"

	"github.com/gorilla/mux"

	"nhi-backend-api/internal/platform/logging"
)

// Calls to the assessment service. Every path is built here from checked
// parts; nothing from the request is forwarded as a URL.

// CreateCase starts a case for the caller's company: {"name"}.
func (h *Handler) CreateCase(w http.ResponseWriter, r *http.Request) {
	schema, ok := h.schema(w, r)
	if !ok {
		return
	}
	var in struct {
		Name string `json:"name"`
	}
	if err := json.NewDecoder(io.LimitReader(r.Body, 64<<10)).Decode(&in); err != nil {
		send(w, http.StatusBadRequest, "Send {\"name\": \"...\"}", "INVALID_BODY", nil)
		return
	}
	in.Name = strings.TrimSpace(in.Name)
	if in.Name == "" || len(in.Name) > 200 {
		send(w, http.StatusBadRequest, "Give the case a name of up to 200 characters", "INVALID_NAME", nil)
		return
	}
	// The company is ours to say, never the browser's.
	body, _ := json.Marshal(map[string]string{"name": in.Name, "client": schema})
	h.forward(w, r, http.MethodPost, "/api/cases", nil, bytes.NewReader(body), "application/json", 60*time.Second)
}

func (h *Handler) DeleteCase(w http.ResponseWriter, r *http.Request) {
	if _, cid, ok := h.caseOf(w, r); ok {
		h.summaries.Range(func(k, _ any) bool {
			if strings.HasSuffix(k.(string), "|"+cid) {
				h.summaries.Delete(k)
			}
			return true
		})
		h.forward(w, r, http.MethodDelete, "/api/cases/"+cid, nil, nil, "", 5*time.Minute)
	}
}

// Upload streams the multipart body (files, paths) to the service as it
// arrives; it answers when the service has stored the events.
func (h *Handler) Upload(w http.ResponseWriter, r *http.Request) {
	_, cid, ok := h.caseOf(w, r)
	if !ok {
		return
	}
	ct := r.Header.Get("Content-Type")
	if !strings.HasPrefix(strings.ToLower(ct), "multipart/form-data") {
		send(w, http.StatusBadRequest, "Send the files as multipart/form-data", "INVALID_BODY", nil)
		return
	}
	h.forward(w, r, http.MethodPost, "/api/cases/"+cid+"/upload", nil, r.Body, ct, 0)
}

func (h *Handler) IngestStatus(w http.ResponseWriter, r *http.Request) {
	if _, cid, ok := h.caseOf(w, r); ok {
		h.forward(w, r, http.MethodGet, "/api/cases/"+cid+"/ingest/status", nil, nil, "", 30*time.Second)
	}
}

func (h *Handler) Analyze(w http.ResponseWriter, r *http.Request) {
	if _, cid, ok := h.caseOf(w, r); ok {
		h.forward(w, r, http.MethodPost, "/api/cases/"+cid+"/analyze", nil, nil, "", 60*time.Second)
	}
}

func (h *Handler) AnalyzeStatus(w http.ResponseWriter, r *http.Request) {
	if _, cid, ok := h.caseOf(w, r); ok {
		h.forward(w, r, http.MethodGet, "/api/cases/"+cid+"/analyze/status", nil, nil, "", 30*time.Second)
	}
}

var reviewStatus = map[string]bool{"open": true, "confirmed": true, "benign": true, "false_positive": true}

// Review records the analyst's decision on a finding: {"status", "note"}.
func (h *Handler) Review(w http.ResponseWriter, r *http.Request) {
	_, cid, ok := h.caseOf(w, r)
	if !ok {
		return
	}
	var in struct {
		Status string `json:"status"`
		Note   string `json:"note"`
	}
	if err := json.NewDecoder(io.LimitReader(r.Body, 64<<10)).Decode(&in); err != nil || !reviewStatus[in.Status] {
		send(w, http.StatusBadRequest, "status must be open, confirmed, benign or false_positive", "INVALID_BODY", nil)
		return
	}
	if len(in.Note) > 4000 {
		send(w, http.StatusBadRequest, "The note is longer than 4000 characters", "INVALID_BODY", nil)
		return
	}
	body, _ := json.Marshal(in)
	h.forward(w, r, http.MethodPut, "/api/cases/"+cid+"/findings/"+mux.Vars(r)["fid"]+"/review", nil, bytes.NewReader(body), "application/json", 60*time.Second)
}

// SaveAccounts replaces the case's declared accounts: {"accounts": [{"id", "name"}]}.
func (h *Handler) SaveAccounts(w http.ResponseWriter, r *http.Request) {
	_, cid, ok := h.caseOf(w, r)
	if !ok {
		return
	}
	type account struct {
		ID   string `json:"id"`
		Name string `json:"name"`
	}
	var in struct {
		Accounts []account `json:"accounts"`
	}
	if err := json.NewDecoder(io.LimitReader(r.Body, 256<<10)).Decode(&in); err != nil || len(in.Accounts) > 1000 {
		send(w, http.StatusBadRequest, "Send {\"accounts\": [{\"id\": \"123456789012\", \"name\": \"...\"}]} (up to 1000)", "INVALID_BODY", nil)
		return
	}
	for _, a := range in.Accounts {
		if strings.TrimSpace(a.ID) == "" || len(a.ID) > 64 || len(a.Name) > 200 {
			send(w, http.StatusBadRequest, "Each account needs an id (up to 64 characters) and a name of up to 200 characters", "INVALID_BODY", nil)
			return
		}
	}
	if in.Accounts == nil {
		in.Accounts = []account{}
	}
	body, _ := json.Marshal(in)
	h.forward(w, r, http.MethodPut, "/api/cases/"+cid+"/accounts", nil, bytes.NewReader(body), "application/json", 60*time.Second)
}

// AddAllowRule adds an "ignore this" rule: {"rule_id", "actor", "ip", "note"}; an empty field matches any value.
func (h *Handler) AddAllowRule(w http.ResponseWriter, r *http.Request) {
	_, cid, ok := h.caseOf(w, r)
	if !ok {
		return
	}
	var in struct {
		RuleID string `json:"rule_id"`
		Actor  string `json:"actor"`
		IP     string `json:"ip"`
		Note   string `json:"note"`
	}
	if err := json.NewDecoder(io.LimitReader(r.Body, 64<<10)).Decode(&in); err != nil {
		send(w, http.StatusBadRequest, "Send {\"rule_id\", \"actor\", \"ip\", \"note\"}", "INVALID_BODY", nil)
		return
	}
	if len(in.RuleID) > 200 || len(in.Actor) > 2048 || len(in.IP) > 100 || len(in.Note) > 4000 {
		send(w, http.StatusBadRequest, "A field is too long", "INVALID_BODY", nil)
		return
	}
	body, _ := json.Marshal(in)
	h.forward(w, r, http.MethodPost, "/api/cases/"+cid+"/allowlist", nil, bytes.NewReader(body), "application/json", 60*time.Second)
}

func (h *Handler) RemoveAllowRule(w http.ResponseWriter, r *http.Request) {
	if _, cid, ok := h.caseOf(w, r); ok {
		h.forward(w, r, http.MethodDelete, "/api/cases/"+cid+"/allowlist/"+mux.Vars(r)["aid"], nil, nil, "", 60*time.Second)
	}
}

// Report is the HTML report (print to PDF), as a download.
func (h *Handler) Report(w http.ResponseWriter, r *http.Request) {
	if _, cid, ok := h.caseOf(w, r); ok {
		h.forward(w, r, http.MethodGet, "/api/cases/"+cid+"/report", url.Values{"download": {"1"}}, nil, "", 5*time.Minute)
	}
}

var exports = map[string]bool{"case.xlsx": true, "findings.csv": true, "findings.json": true}

func (h *Handler) Export(w http.ResponseWriter, r *http.Request) {
	name := mux.Vars(r)["name"]
	if !exports[name] {
		send(w, http.StatusNotFound, "Unknown export", "ROUTE_NOT_FOUND", nil)
		return
	}
	if _, cid, ok := h.caseOf(w, r); ok {
		h.forward(w, r, http.MethodGet, "/api/cases/"+cid+"/export/"+name, nil, nil, "", 5*time.Minute)
	}
}

// forward calls the service and relays its answer. JSON comes back in our
// envelope ({success, data}); a file (report, export) is streamed as is.
// timeout 0 = only the request's own context (uploads).
func (h *Handler) forward(w http.ResponseWriter, r *http.Request, method, path string, query url.Values, body io.Reader, contentType string, timeout time.Duration) {
	if h.service == "" {
		send(w, http.StatusServiceUnavailable, "The assessment service is not connected (NHI_ASSESSMENT_SERVICE_URL).", "ASSESSMENT_SERVICE_NOT_CONFIGURED", nil)
		return
	}
	ctx := r.Context()
	if timeout > 0 {
		var cancel context.CancelFunc
		ctx, cancel = context.WithTimeout(ctx, timeout)
		defer cancel()
	}
	u := h.service + path
	if len(query) > 0 {
		u += "?" + query.Encode()
	}
	req, err := http.NewRequestWithContext(ctx, method, u, body)
	if err != nil {
		send(w, http.StatusInternalServerError, "Could not call the assessment service", "ASSESSMENT_SERVICE_FAILED", nil)
		return
	}
	if contentType != "" {
		req.Header.Set("Content-Type", contentType)
	}
	if body == r.Body {
		req.ContentLength = r.ContentLength
	}
	req.Header.Set("Accept", "application/json, */*")
	resp, err := h.client.Do(req)
	if err != nil {
		if r.Context().Err() != nil {
			return // the browser went away
		}
		logging.FromContext(r.Context()).Error("assessment: service call", "method", method, "path", path, "err", err)
		send(w, http.StatusBadGateway, "The assessment service did not answer. Try again in a minute.", "ASSESSMENT_SERVICE_UNAVAILABLE", nil)
		return
	}
	defer resp.Body.Close()

	ct := resp.Header.Get("Content-Type")
	if strings.Contains(ct, "json") && !strings.Contains(path, "/export/") {
		var data any
		raw, _ := io.ReadAll(io.LimitReader(resp.Body, 16<<20))
		if len(bytes.TrimSpace(raw)) > 0 && json.Unmarshal(raw, &data) != nil {
			data = string(raw)
		}
		if resp.StatusCode >= 400 {
			send(w, resp.StatusCode, serviceMessage(data, resp.Status), "ASSESSMENT_SERVICE_ERROR", data)
			return
		}
		send(w, resp.StatusCode, "OK", "", data)
		return
	}
	if resp.StatusCode >= 400 {
		raw, _ := io.ReadAll(io.LimitReader(resp.Body, 4<<10))
		send(w, resp.StatusCode, serviceMessage(strings.TrimSpace(string(raw)), resp.Status), "ASSESSMENT_SERVICE_ERROR", nil)
		return
	}
	for _, k := range []string{"Content-Type", "Content-Disposition", "Content-Length"} {
		if v := resp.Header.Get(k); v != "" {
			w.Header().Set(k, v)
		}
	}
	w.WriteHeader(resp.StatusCode)
	_, _ = io.Copy(w, resp.Body)
}

// serviceMessage is the service's own reason ({"error"} or {"detail"}) when it gave one.
func serviceMessage(data any, fallback string) string {
	if m, ok := data.(map[string]any); ok {
		for _, k := range []string{"error", "detail", "message"} {
			if s, ok := m[k].(string); ok && s != "" {
				return s
			}
		}
	}
	if s, ok := data.(string); ok && s != "" && len(s) < 300 {
		return s
	}
	return "The assessment service refused: " + fallback
}
