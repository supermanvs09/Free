package assessment

import (
	"bytes"
	"compress/zlib"
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"sort"
	"strconv"
	"strings"
	"time"

	"github.com/gorilla/mux"

	"nhi-backend-api/internal/platform/database"
)

/* ── Cases ─────────────────────────────────────────────────────────────── */

type caseItem struct {
	ID        string  `json:"id"`
	Name      string  `json:"name"`
	CreatedAt *string `json:"created_at"`
	Events    int64   `json:"events"`
	Files     int64   `json:"files"`
	Verdict   *string `json:"verdict"`
	RanAt     *string `json:"ran_at"`
}

// Cases lists the company's cases, newest first, with their verdicts.
func (h *Handler) Cases(w http.ResponseWriter, r *http.Request) {
	schema, ok := h.schema(w, r)
	if !ok {
		return
	}
	ctx := r.Context()
	cases := []caseItem{}
	err := h.read(ctx, "*", func(tx *sql.Tx) error {
		rows, err := tx.QueryContext(ctx, `SELECT case_id, COALESCE(name, ''), created, settings->>'analysis'
			FROM `+t(schema, "awsca_cases")+` ORDER BY created DESC NULLS LAST, case_id`)
		if err != nil {
			return err
		}
		defer rows.Close()
		for rows.Next() {
			var c caseItem
			var created, analysis sql.NullString
			if err := rows.Scan(&c.ID, &c.Name, &created, &analysis); err != nil {
				return err
			}
			c.CreatedAt = strPtr(created)
			var a struct {
				Verdict string `json:"verdict"`
				RanAt   string `json:"ran_at"`
			}
			if analysis.Valid && json.Unmarshal([]byte(analysis.String), &a) == nil {
				c.Verdict, c.RanAt = nonEmpty(a.Verdict), nonEmpty(a.RanAt)
			}
			cases = append(cases, c)
		}
		if err := rows.Err(); err != nil {
			return err
		}
		// Row security shows one case's files at a time.
		for i := range cases {
			if err := scope(ctx, tx, cases[i].ID); err != nil {
				return err
			}
			if err := tx.QueryRowContext(ctx, `SELECT COALESCE(sum(new_events), 0), count(*) FROM `+t(schema, "awsca_files")+`
				WHERE case_id = $1 AND kind IS DISTINCT FROM 'archive'`, cases[i].ID).Scan(&cases[i].Events, &cases[i].Files); err != nil {
				return err
			}
		}
		return nil
	})
	// A company that has the product but no case yet: the service creates its
	// tables with the first case, so until then the list is simply empty.
	if database.IsMissingTable(err) {
		cases, err = []caseItem{}, nil
	}
	if err != nil {
		h.fail(w, r, err)
		return
	}
	// client: the schema the assessment service files a new case under ({"client"} on POST /api/cases).
	send(w, http.StatusOK, "Cases", "", map[string]any{"cases": cases, "client": schema})
}

/* ── Overview numbers ──────────────────────────────────────────────────── */

type vn struct {
	V    string `json:"v"`
	N    int64  `json:"n"`
	Name string `json:"name,omitempty"`
}

type dayN struct {
	Day string `json:"day"`
	N   int64  `json:"n"`
}

// eventStats is everything worked out from awsca_events: one scan, cached.
type eventStats struct {
	Events          int64            `json:"events"`
	Errors          int64            `json:"errors"`
	First           *string          `json:"first"`
	Last            *string          `json:"last"`
	DaysTotal       int              `json:"days_total"`
	GapDays         []string         `json:"gap_days"`
	DistinctActors  int              `json:"distinct_actors"`
	IdentityTypes   []vn             `json:"identity_types"`
	Accounts        []vn             `json:"accounts"`
	Regions         []vn             `json:"regions"`
	TopActors       []vn             `json:"top_actors"`
	TopEventSources []vn             `json:"top_event_sources"`
	TopIPs          []vn             `json:"top_ips"`
	TopErrors       []vn             `json:"top_errors"`
	Daily           []dayN           `json:"daily"`
	BySource        map[string]int64 `json:"by_source"`
	Categories      map[string]int64 `json:"categories"`
}

type statusN struct {
	Status string `json:"status"`
	N      int64  `json:"n"`
}

type summaryOut struct {
	eventStats
	Files   []statusN `json:"files"`
	Digests int64     `json:"digests"`
}

type cachedStats struct {
	sig string
	val eventStats
}

// summary returns the case's overview. The event part is one GROUPING SETS
// scan of awsca_events, kept until the case's files change (a new upload, or a
// file finishing), so page views do not count millions of rows each time.
// ponytail: the first view after an upload pays for the scan; two tabs opening
// at once both run it. Add a singleflight if that shows up.
func (h *Handler) summary(ctx context.Context, schema, cid string) (*summaryOut, error) {
	out := &summaryOut{}
	err := h.read(ctx, cid, func(tx *sql.Tx) error {
		var newEvents, files, maxID, busy int64
		if err := tx.QueryRowContext(ctx, `SELECT COALESCE(sum(new_events), 0), count(*), COALESCE(max(id), 0),
				count(*) FILTER (WHERE status = 'processing')
			FROM `+t(schema, "awsca_files")+` WHERE case_id = $1`, cid).Scan(&newEvents, &files, &maxID, &busy); err != nil {
			return err
		}
		sig := fmt.Sprint(newEvents, files, maxID, busy)
		key := schema + "|" + cid
		if c, ok := h.summaries.Load(key); ok && c.(cachedStats).sig == sig {
			out.eventStats = c.(cachedStats).val
		} else {
			st, err := scanEvents(ctx, tx, schema, cid)
			if err != nil {
				return err
			}
			h.summaries.Store(key, cachedStats{sig: sig, val: st})
			out.eventStats = st
		}
		out.Files = []statusN{}
		rows, err := tx.QueryContext(ctx, `SELECT COALESCE(status, ''), count(*) FROM `+t(schema, "awsca_files")+`
			WHERE case_id = $1 AND kind IS DISTINCT FROM 'archive' GROUP BY 1 ORDER BY 2 DESC`, cid)
		if err != nil {
			return err
		}
		defer rows.Close()
		for rows.Next() {
			var s statusN
			if err := rows.Scan(&s.Status, &s.N); err != nil {
				return err
			}
			out.Files = append(out.Files, s)
		}
		if err := rows.Err(); err != nil {
			return err
		}
		return tx.QueryRowContext(ctx, `SELECT count(*) FROM `+t(schema, "awsca_digests")+` WHERE case_id = $1`, cid).Scan(&out.Digests)
	})
	if err != nil {
		return nil, err
	}
	return out, nil
}

// The grouped columns, in GROUPING() argument order.
var grouped = []string{"actor", "event_source", "source_ip", "error_code", "ui_type", "recipient_account", "aws_region", "substr(event_time, 1, 10)"}

func scanEvents(ctx context.Context, tx *sql.Tx, schema, cid string) (eventStats, error) {
	cols := strings.Join(grouped, ", ")
	sets := "()"
	for _, c := range grouped {
		sets += ", (" + c + ")"
	}
	rows, err := tx.QueryContext(ctx, `SELECT GROUPING(`+cols+`), `+cols+`,
			count(*), count(error_code), min(event_time), max(event_time),
			count(*) FILTER (WHERE sources & 1 <> 0), count(*) FILTER (WHERE sources & 2 <> 0),
			count(*) FILTER (WHERE sources & 4 <> 0), count(*) FILTER (WHERE event_category = 'Data')
		FROM `+t(schema, "awsca_events")+` WHERE case_id = $1
		GROUP BY GROUPING SETS (`+sets+`)`, cid)
	if err != nil {
		return eventStats{}, err
	}
	defer rows.Close()
	st := eventStats{BySource: map[string]int64{"trail": 0, "event_history": 0, "export": 0}, Categories: map[string]int64{}}
	lists := make([][]vn, len(grouped))
	all := 1<<len(grouped) - 1
	for rows.Next() {
		var g int
		vals := make([]sql.NullString, len(grouped))
		var n, errs, trail, history, export, data int64
		var first, last sql.NullString
		dest := []any{&g}
		for i := range vals {
			dest = append(dest, &vals[i])
		}
		dest = append(dest, &n, &errs, &first, &last, &trail, &history, &export, &data)
		if err := rows.Scan(dest...); err != nil {
			return eventStats{}, err
		}
		if g == all {
			st.Events, st.Errors, st.First, st.Last = n, errs, strPtr(first), strPtr(last)
			st.BySource = map[string]int64{"trail": trail, "event_history": history, "export": export}
			if n > 0 {
				st.Categories = map[string]int64{"Management": n - data, "Data": data}
			}
			continue
		}
		// The one column this row is grouped by has its GROUPING bit clear;
		// the leftmost argument is the highest bit.
		for i := range grouped {
			if g&(1<<(len(grouped)-1-i)) == 0 {
				if vals[i].Valid && vals[i].String != "" {
					lists[i] = append(lists[i], vn{V: vals[i].String, N: n})
				}
				break
			}
		}
	}
	if err := rows.Err(); err != nil {
		return eventStats{}, err
	}
	for i := range lists {
		sort.Slice(lists[i], func(a, b int) bool {
			if lists[i][a].N != lists[i][b].N {
				return lists[i][a].N > lists[i][b].N
			}
			return lists[i][a].V < lists[i][b].V
		})
	}
	top := func(l []vn, k int) []vn {
		if l == nil {
			return []vn{}
		}
		if len(l) > k {
			return l[:k]
		}
		return l
	}
	st.DistinctActors = len(lists[0])
	st.TopActors, st.TopEventSources, st.TopIPs, st.TopErrors = top(lists[0], 10), top(lists[1], 10), top(lists[2], 10), top(lists[3], 10)
	st.IdentityTypes, st.Accounts, st.Regions = top(lists[4], 30), top(lists[5], 100), top(lists[6], 50)
	st.Daily = []dayN{}
	for _, d := range lists[7] {
		st.Daily = append(st.Daily, dayN{Day: d.V, N: d.N})
	}
	sort.Slice(st.Daily, func(a, b int) bool { return st.Daily[a].Day < st.Daily[b].Day })
	st.GapDays = []string{}
	if len(st.Daily) > 0 {
		first, err1 := time.Parse("2006-01-02", st.Daily[0].Day)
		last, err2 := time.Parse("2006-01-02", st.Daily[len(st.Daily)-1].Day)
		if err1 == nil && err2 == nil {
			seen := map[string]bool{}
			for _, d := range st.Daily {
				seen[d.Day] = true
			}
			for d := first; !d.After(last); d = d.AddDate(0, 0, 1) {
				st.DaysTotal++
				if day := d.Format("2006-01-02"); !seen[day] {
					st.GapDays = append(st.GapDays, day)
				}
			}
		}
	}
	return st, nil
}

// Summary is the overview: volumes, time span, daily series, top lists.
func (h *Handler) Summary(w http.ResponseWriter, r *http.Request) {
	schema, cid, ok := h.caseOf(w, r)
	if !ok {
		return
	}
	s, err := h.summary(r.Context(), schema, cid)
	if err != nil {
		h.fail(w, r, err)
		return
	}
	// Account names the analyst declared; a copy, the cached lists stay as they are.
	names := h.accountNames(r.Context(), schema, cid)
	accts := make([]vn, len(s.Accounts))
	for i, a := range s.Accounts {
		a.Name = names[a.V]
		accts[i] = a
	}
	s.Accounts = accts
	send(w, http.StatusOK, "Summary", "", s)
}

func (h *Handler) accountNames(ctx context.Context, schema, cid string) map[string]string {
	names := map[string]string{}
	var raw sql.NullString
	_ = h.read(ctx, cid, func(tx *sql.Tx) error {
		return tx.QueryRowContext(ctx, `SELECT settings->>'our_accounts' FROM `+t(schema, "awsca_cases")+` WHERE case_id = $1`, cid).Scan(&raw)
	})
	var list []struct{ ID, Name string }
	if raw.Valid && json.Unmarshal([]byte(raw.String), &list) == nil {
		for _, a := range list {
			names[a.ID] = a.Name
		}
	}
	return names
}

/* ── Analysis ──────────────────────────────────────────────────────────── */

// Analysis is the latest analysis (null before the first run) with its
// incidents, whether it is out of date, and what the logs cover.
func (h *Handler) Analysis(w http.ResponseWriter, r *http.Request) {
	schema, cid, ok := h.caseOf(w, r)
	if !ok {
		return
	}
	ctx := r.Context()
	var raw, rev sql.NullString
	stories := []map[string]any{}
	err := h.read(ctx, cid, func(tx *sql.Tx) error {
		if err := tx.QueryRowContext(ctx, `SELECT settings->>'analysis', settings->>'review_rev' FROM `+t(schema, "awsca_cases")+` WHERE case_id = $1`, cid).Scan(&raw, &rev); err != nil {
			return err
		}
		rows, err := tx.QueryContext(ctx, `SELECT id, COALESCE(title, ''), COALESCE(severity, ''), COALESCE(label, ''),
				tactics, origins, actors, ips, first, last, steps
			FROM `+t(schema, "awsca_stories")+` WHERE case_id = $1 ORDER BY id`, cid)
		if err != nil {
			return err
		}
		defer rows.Close()
		for rows.Next() {
			var id int64
			var title, sev, label string
			var tactics, origins, actors, ips, first, last, steps sql.NullString
			if err := rows.Scan(&id, &title, &sev, &label, &tactics, &origins, &actors, &ips, &first, &last, &steps); err != nil {
				return err
			}
			stories = append(stories, map[string]any{
				"id": id, "attack_id": nil, "title": title, "severity": sev, "label": label,
				"tactics": jsonList(tactics), "origins": jsonList(origins), "actors": jsonList(actors),
				"ips": ipList(jsonList(ips)), "first": strPtr(first), "last": strPtr(last), "steps": jsonList(steps),
			})
		}
		return rows.Err()
	})
	if err != nil {
		h.fail(w, r, err)
		return
	}
	if !raw.Valid || strings.TrimSpace(raw.String) == "" {
		send(w, http.StatusOK, "Not analysed yet", "", nil)
		return
	}
	var a map[string]any
	if err := json.Unmarshal([]byte(raw.String), &a); err != nil {
		h.fail(w, r, fmt.Errorf("case %s: analysis is not JSON: %w", cid, err))
		return
	}
	s, err := h.summary(ctx, schema, cid)
	if err != nil {
		h.fail(w, r, err)
		return
	}
	counts := map[string]int64{}
	if c, ok := a["counts"].(map[string]any); ok {
		for _, k := range []string{"critical", "high", "medium", "low", "info"} {
			counts[k] = int64(num(c[k]))
		}
	}
	rules := a["rules"]
	if l, ok := rules.([]any); ok {
		rules = len(l)
	}
	ids := a["identities"]
	if _, ok := ids.(map[string]any); !ok {
		ids = map[string]any{"total": s.DistinctActors}
	}
	reasons, _ := a["reasons"].([]any)
	if reasons == nil {
		reasons = []any{}
	}
	send(w, http.StatusOK, "Analysis", "", map[string]any{
		"verdict":         a["verdict"],
		"reasons":         reasons,
		"reason_refs":     []any{},
		"more_reasons":    0,
		"counts":          counts,
		"cleared":         int64(num(a["set_aside"])),
		"ran_at":          a["ran_at"],
		"events_analyzed": a["events_analyzed"],
		"rules":           rules,
		"seconds":         a["seconds"],
		"detector":        a["detector"],
		"accounts":        a["accounts"],
		"identities":      ids,
		// New events since the run: the guide's own test.
		"stale":          int64(num(a["events_analyzed"])) != s.Events,
		"outdated":       false,
		"review_pending": rev.Valid && strings.TrimSpace(rev.String) != fmt.Sprint(a["review_rev"]) && fmtNum(a["review_rev"]) != strings.TrimSpace(rev.String),
		"stories":        stories,
		"coverage":       coverage(a["coverage"], s),
	})
}

// coverage is what the logs can and cannot show, from the case's own data;
// fields the analysis wrote in the same form take precedence.
func coverage(raw any, s *summaryOut) map[string]any {
	type note struct {
		Level string `json:"level"`
		Text  string `json:"text"`
	}
	notes := []note{}
	warn := func(text string) { notes = append(notes, note{"warn", text}) }
	if s.Events == 0 {
		warn("No CloudTrail events in this case yet.")
	}
	if s.Events > 0 && s.BySource["trail"] == 0 {
		warn("No trail files: Event history covers 90 days of management events only.")
	}
	if s.Digests == 0 && s.Events > 0 {
		warn("No CloudTrail digest files, so the logs cannot be proven unchanged.")
	}
	if s.Events > 0 && s.Categories["Data"] == 0 {
		warn("No data events: reads and writes of S3 objects, Lambda invokes and DynamoDB items cannot be seen.")
	}
	if n := len(s.GapDays); n > 0 {
		warn(fmt.Sprintf("%d day%s with no logs inside the time span.", n, map[bool]string{true: "", false: "s"}[n == 1]))
	}
	level := "good"
	if s.Events == 0 {
		level = "poor"
	} else if len(notes) > 0 {
		level = "partial"
	}
	c := map[string]any{
		"level":      level,
		"notes":      notes,
		"integrity":  map[string]any{"digests": s.Digests},
		"categories": s.Categories,
		"sources":    s.BySource,
		"blind_spots": []string{
			"Commands run inside EC2 instances or containers: CloudTrail records AWS API calls only.",
			"Network traffic, unless VPC Flow Logs were uploaded.",
		},
	}
	if m, ok := raw.(map[string]any); ok {
		if l, ok := m["level"].(string); ok && (l == "good" || l == "partial" || l == "poor") {
			c["level"] = l
		}
		for _, k := range []string{"notes", "blind_spots"} {
			if v, ok := m[k].([]any); ok {
				c[k] = v
			}
		}
		if v, ok := m["integrity"].(map[string]any); ok {
			c["integrity"] = v
		}
	}
	return c
}

/* ── Findings ──────────────────────────────────────────────────────────── */

var sevLevel = map[string]int{"critical": 4, "high": 3, "medium": 2, "low": 1, "info": 0}

type cleared struct {
	Note string  `json:"note"`
	By   string  `json:"by"`
	At   *string `json:"at"`
}

// The review is keyed by rule_id|actor|grp, which survives a re-analysis.
const findingCols = `f.id, COALESCE(f.rule_id, ''), COALESCE(f.title, ''), COALESCE(f.severity, ''), COALESCE(f.tactic, ''), COALESCE(f.technique, ''),
	COALESCE(f.actor, ''), COALESCE(f.grp, ''), f.first, f.last, COALESCE(f.count, 0), COALESCE(f.confidence, ''), COALESCE(f.attempted, 0),
	COALESCE(f.summary, ''), f.story_id, f.details, r.status, r.note, r.updated`

func findingFrom(schema string) string {
	return t(schema, "awsca_findings") + ` f LEFT JOIN ` + t(schema, "awsca_review") + ` r
		ON r.case_id = f.case_id AND r.fkey = COALESCE(f.rule_id, '') || '|' || COALESCE(f.actor, '') || '|' || COALESCE(f.grp, '')`
}

func scanFinding(sc interface{ Scan(...any) error }, extra ...any) (map[string]any, error) {
	var id, count, attempted int64
	var rule, title, sev, tactic, technique, actor, grp, conf, summary string
	var first, last, details, status, note, updated sql.NullString
	var story sql.NullInt64
	dest := append([]any{&id, &rule, &title, &sev, &tactic, &technique, &actor, &grp, &first, &last, &count, &conf, &attempted, &summary, &story, &details, &status, &note, &updated}, extra...)
	if err := sc.Scan(dest...); err != nil {
		return nil, err
	}
	det := jsonObject(details)
	f := map[string]any{
		"id": strconv.FormatInt(id, 10), "rule_id": rule, "title": title, "severity": sev, "tactic": tactic, "technique": nonEmpty(technique),
		"actor": actor, "target": grp, "first": strPtr(first), "last": strPtr(last), "count": count, "confidence": conf,
		"attempted": attempted == 1, "summary": summary, "attack_id": nil, "story_id": nullInt(story),
		"review": nonEmpty(status.String), "details": det, "cleared": nil,
	}
	// Set aside: the analyst's benign or false positive, or an allow-list rule.
	switch status.String {
	case "benign", "false_positive":
		f["cleared"] = cleared{Note: note.String, By: map[string]string{"benign": "Analyst (benign)", "false_positive": "Analyst (false positive)"}[status.String], At: strPtr(updated)}
	default:
		if rv, ok := det["review"].(map[string]any); ok && status.String != "open" && status.String != "confirmed" {
			n, _ := rv["note"].(string)
			f["cleared"] = cleared{Note: n, By: "Allow-list"}
		}
	}
	return f, nil
}

// Findings lists the case's findings, worst first. Query: min (lowest
// severity, default low), q (text), status open|cleared|all (default open).
func (h *Handler) Findings(w http.ResponseWriter, r *http.Request) {
	schema, cid, ok := h.caseOf(w, r)
	if !ok {
		return
	}
	ctx := r.Context()
	qv := r.URL.Query()
	min, ok := sevLevel[strings.ToLower(qv.Get("min"))]
	if !ok {
		min = 1
	}
	status := qv.Get("status")
	where := `f.case_id = $1 AND f.sev >= $2`
	args := []any{cid, min}
	if q := strings.TrimSpace(qv.Get("q")); q != "" {
		args = append(args, "%"+likeEscape(q)+"%")
		where += ` AND (f.title ILIKE $3 OR f.summary ILIKE $3 OR f.actor ILIKE $3 OR f.rule_id ILIKE $3 OR f.tactic ILIKE $3 OR f.grp ILIKE $3)`
	}
	out := []map[string]any{}
	err := h.read(ctx, cid, func(tx *sql.Tx) error {
		rows, err := tx.QueryContext(ctx, `SELECT `+findingCols+` FROM `+findingFrom(schema)+` WHERE `+where+` ORDER BY f.sev DESC, f.first, f.id`, args...)
		if err != nil {
			return err
		}
		defer rows.Close()
		for rows.Next() {
			f, err := scanFinding(rows)
			if err != nil {
				return err
			}
			isCleared := f["cleared"] != nil
			if (status == "all") || (status == "cleared" && isCleared) || (status != "cleared" && status != "all" && !isCleared) {
				delete(f, "details")
				out = append(out, f)
			}
		}
		return rows.Err()
	})
	if err != nil {
		h.fail(w, r, err)
		return
	}
	send(w, http.StatusOK, "Findings", "", map[string]any{"findings": out})
}

const evCols = `event_id, COALESCE(event_time, ''), COALESCE(actor, ''), session_name, COALESCE(event_name, ''), COALESCE(event_source, ''),
	source_ip, aws_region, error_code, recipient_account, COALESCE(read_only, 1), access_key_id`

func scanEv(sc interface{ Scan(...any) error }) (map[string]any, error) {
	var id, at, actor, name, source string
	var session, ip, region, errCode, account, key sql.NullString
	var readOnly int64
	if err := sc.Scan(&id, &at, &actor, &session, &name, &source, &ip, &region, &errCode, &account, &readOnly, &key); err != nil {
		return nil, err
	}
	return map[string]any{
		"event_id": id, "event_time": at, "actor": actor, "session_name": strPtr(session), "event_name": name, "event_source": source,
		"source_ip": strPtr(ip), "aws_region": strPtr(region), "error_code": strPtr(errCode), "account": strPtr(account),
		"write": readOnly == 0, "access_key": strPtr(key),
	}, nil
}

// Finding is one finding with what it means, what to do, and up to 200 of
// the events behind it.
func (h *Handler) Finding(w http.ResponseWriter, r *http.Request) {
	schema, cid, ok := h.caseOf(w, r)
	if !ok {
		return
	}
	ctx := r.Context()
	fid, _ := strconv.ParseInt(mux.Vars(r)["fid"], 10, 64)
	var f map[string]any
	err := h.read(ctx, cid, func(tx *sql.Tx) error {
		var desc, remed, source, origin, evidence, ips, keys, sessions sql.NullString
		row := tx.QueryRowContext(ctx, `SELECT `+findingCols+`, f.description, f.remediation, f.source, f.origin, f.evidence, f.ips, f.keys, f.sessions
			FROM `+findingFrom(schema)+` WHERE f.case_id = $1 AND f.id = $2`, cid, fid)
		var err error
		if f, err = scanFinding(row, &desc, &remed, &source, &origin, &evidence, &ips, &keys, &sessions); err != nil {
			return err
		}
		ev := stringList(jsonList(evidence))
		f["description"], f["remediation"], f["source"] = desc.String, remed.String, source.String
		f["origin"] = nonEmpty(origin.String)
		if f["origin"] == nil {
			f["origin"] = f["actor"]
		}
		f["ips"], f["keys"], f["sessions"] = ipList(jsonList(ips)), stringList(jsonList(keys)), stringList(jsonList(sessions))
		f["cli"], f["plan"], f["credential_chain"] = nil, nil, nil
		f["evidence_total"] = len(ev)
		events := []map[string]any{}
		if len(ev) > 0 {
			if len(ev) > 200 {
				ev = ev[:200]
			}
			rows, err := tx.QueryContext(ctx, `SELECT `+evCols+` FROM `+t(schema, "awsca_events")+`
				WHERE case_id = $1 AND event_id = ANY($2) ORDER BY event_time, event_id`, cid, ev)
			if err != nil {
				return err
			}
			defer rows.Close()
			for rows.Next() {
				e, err := scanEv(rows)
				if err != nil {
					return err
				}
				events = append(events, e)
			}
			if err := rows.Err(); err != nil {
				return err
			}
		}
		f["evidence_events"] = events
		return nil
	})
	if errors.Is(err, sql.ErrNoRows) {
		send(w, http.StatusNotFound, "Finding not found", "FINDING_NOT_FOUND", nil)
		return
	}
	if err != nil {
		h.fail(w, r, err)
		return
	}
	send(w, http.StatusOK, "Finding", "", f)
}

/* ── Identities ────────────────────────────────────────────────────────── */

// Identities lists every identity in the case, riskiest first.
// ponytail: capped at 5000 rows; page it if a case ever holds more.
func (h *Handler) Identities(w http.ResponseWriter, r *http.Request) {
	schema, cid, ok := h.caseOf(w, r)
	if !ok {
		return
	}
	ctx := r.Context()
	out := []map[string]any{}
	err := h.read(ctx, cid, func(tx *sql.Tx) error {
		rows, err := tx.QueryContext(ctx, `SELECT actor, COALESCE(kind, ''), COALESCE(nature, ''), ui_type, first, last,
				COALESCE(events, 0), COALESCE(errors, 0), COALESCE(ips, 0), COALESCE(keys, 0), COALESCE(sessions, 0), COALESCE(services, 0),
				top_ua, COALESCE(findings, 0), max_severity, origin
			FROM `+t(schema, "awsca_identities")+` WHERE case_id = $1
			ORDER BY CASE max_severity WHEN 'critical' THEN 4 WHEN 'high' THEN 3 WHEN 'medium' THEN 2 WHEN 'low' THEN 1 ELSE 0 END DESC,
				findings DESC NULLS LAST, events DESC NULLS LAST, actor
			LIMIT 5000`, cid)
		if err != nil {
			return err
		}
		defer rows.Close()
		for rows.Next() {
			var actor, kind, nature string
			var uiType, first, last, ua, maxSev, origin sql.NullString
			var events, errs, ips, keys, sessions, services, findings int64
			if err := rows.Scan(&actor, &kind, &nature, &uiType, &first, &last, &events, &errs, &ips, &keys, &sessions, &services, &ua, &findings, &maxSev, &origin); err != nil {
				return err
			}
			o := origin.String
			if o == "" {
				o = actor
			}
			out = append(out, map[string]any{
				"actor": actor, "kind": kind, "nature": nature, "ui_type": strPtr(uiType), "first": strPtr(first), "last": strPtr(last),
				"events": events, "errors": errs, "ips": ips, "keys": keys, "sessions": sessions, "services": services,
				"top_ua": strPtr(ua), "findings": findings, "max_severity": nonEmpty(maxSev.String), "origin": o,
			})
		}
		return rows.Err()
	})
	if err != nil {
		h.fail(w, r, err)
		return
	}
	send(w, http.StatusOK, "Identities", "", out)
}

/* ── Events ────────────────────────────────────────────────────────────── */

// Filter keys → columns. Each also works negated as not_<key>.
var evField = map[string]string{
	"actor": "actor", "ip": "source_ip", "key": "access_key_id", "source": "event_source", "region": "aws_region",
	"type": "ui_type", "error": "error_code", "account": "recipient_account", "event_name": "event_name", "session": "session_name",
	// Time buckets for the overview timeline (event_time is ISO text: YYYY-MM-DDTHH).
	"hour": "substr(event_time, 1, 13)", "day": "substr(event_time, 1, 10)",
}

var evSort = map[string]string{
	"time": "event_time", "actor": "actor", "event": "event_name", "service": "event_source",
	"region": "aws_region", "error": "error_code", "ip": "source_ip",
}

var ranges = map[string]time.Duration{"1h": time.Hour, "6h": 6 * time.Hour, "24h": 24 * time.Hour, "7d": 7 * 24 * time.Hour, "30d": 30 * 24 * time.Hour}

const isoLayout = "2006-01-02T15:04:05Z"

type badRequest string

func (b badRequest) Error() string { return string(b) }

// eventWhere turns the Events filters into SQL. skip leaves one field out
// (the field whose values are being listed).
func eventWhere(ctx context.Context, tx *sql.Tx, schema, cid string, q map[string][]string, skip string) (string, []any, error) {
	get := func(k string) string {
		if v := q[k]; len(v) > 0 {
			return strings.TrimSpace(v[0])
		}
		return ""
	}
	args := []any{cid}
	arg := func(v any) string {
		args = append(args, v)
		return "$" + strconv.Itoa(len(args))
	}
	where := []string{"case_id = $1"}
	for k, col := range evField {
		if k == skip {
			continue
		}
		if v := get(k); v != "" {
			if k == "source" { // the drawer offers "iam" for iam.amazonaws.com
				p := arg(v)
				where = append(where, "(event_source = "+p+" OR event_source = "+p+" || '.amazonaws.com')")
			} else {
				where = append(where, col+" = "+arg(v))
			}
		}
		if v := get("not_" + k); v != "" {
			if k == "source" {
				p := arg(v)
				where = append(where, "COALESCE(event_source, '') NOT IN ("+p+", "+p+" || '.amazonaws.com')")
			} else {
				where = append(where, col+" IS DISTINCT FROM "+arg(v))
			}
		}
	}
	// A preset range counts back from the last event in the logs, not from
	// now: uploaded logs can be months old.
	if rg := get("range"); rg != "" {
		d, ok := ranges[rg]
		if !ok {
			return "", nil, badRequest("range must be 1h, 6h, 24h, 7d or 30d")
		}
		var last sql.NullString
		if err := tx.QueryRowContext(ctx, `SELECT max(event_time) FROM `+t(schema, "awsca_events")+` WHERE case_id = $1`, cid).Scan(&last); err != nil {
			return "", nil, err
		}
		if lt, err := time.Parse(time.RFC3339, last.String); err == nil {
			where = append(where, "event_time >= "+arg(lt.Add(-d).UTC().Format(isoLayout)))
		}
	}
	for _, b := range []struct {
		key string
		end bool
	}{{"from", false}, {"to", true}} {
		v := get(b.key)
		if v == "" {
			continue
		}
		op, val, err := bound(v, b.end)
		if err != nil {
			return "", nil, err
		}
		where = append(where, "event_time "+op+" "+arg(val))
	}
	if get("errors") == "1" {
		where = append(where, "error_code IS NOT NULL")
	}
	if get("writes") == "1" {
		where = append(where, "read_only = 0")
	}
	if v := get("file"); v != "" {
		id, err := strconv.ParseInt(v, 10, 64)
		if err != nil {
			return "", nil, badRequest("file must be a file id")
		}
		where = append(where, "file_id = "+arg(id))
	}
	if v := get("finding"); v != "" {
		id, err := strconv.ParseInt(v, 10, 64)
		if err != nil {
			return "", nil, badRequest("finding must be a finding id")
		}
		var ev sql.NullString
		err = tx.QueryRowContext(ctx, `SELECT evidence FROM `+t(schema, "awsca_findings")+` WHERE case_id = $1 AND id = $2`, cid, id).Scan(&ev)
		if err != nil && !errors.Is(err, sql.ErrNoRows) {
			return "", nil, err
		}
		where = append(where, "event_id = ANY("+arg(stringList(jsonList(ev)))+")")
	}
	// ponytail: free text is an unindexed ILIKE over six columns; fine for
	// one case, add a trigram index if large cases make it slow.
	if v := get("q"); v != "" {
		p := arg("%" + likeEscape(v) + "%")
		where = append(where, "(event_name ILIKE "+p+" OR actor ILIKE "+p+" OR source_ip ILIKE "+p+" OR access_key_id ILIKE "+p+
			" OR user_agent ILIKE "+p+" OR session_name ILIKE "+p+" OR event_id = "+arg(v)+")")
	}
	return strings.Join(where, " AND "), args, nil
}

// bound turns a day (2026-12-01) or an exact time into a comparison on the
// ISO text times; a day as "to" includes the whole day.
func bound(v string, end bool) (op, val string, err error) {
	bad := badRequest("from and to must be a day (2026-12-01) or a time (2026-12-01T09:24:00Z)")
	if !strings.Contains(v, "T") {
		d, err := time.Parse("2006-01-02", v)
		if err != nil {
			return "", "", bad
		}
		if end {
			return "<", d.AddDate(0, 0, 1).Format("2006-01-02"), nil
		}
		return ">=", d.Format("2006-01-02"), nil
	}
	if len(v) > 10 && !strings.HasSuffix(v, "Z") && !strings.ContainsAny(v[10:], "+-") {
		v += "Z"
	}
	ts, err := time.Parse(time.RFC3339, v)
	if err != nil {
		return "", "", bad
	}
	if end {
		return "<=", ts.UTC().Format(isoLayout), nil
	}
	return ">=", ts.UTC().Format(isoLayout), nil
}

const countCap = 10000

// Events lists events, newest first, with the Events tab's filters. The
// total is exact up to 10,000 and then "capped".
func (h *Handler) Events(w http.ResponseWriter, r *http.Request) {
	schema, cid, ok := h.caseOf(w, r)
	if !ok {
		return
	}
	ctx := r.Context()
	q := r.URL.Query()
	limit, _ := strconv.Atoi(q.Get("limit"))
	if limit <= 0 {
		limit = 100
	}
	if limit > 500 {
		limit = 500
	}
	offset, _ := strconv.Atoi(q.Get("offset"))
	if offset < 0 {
		offset = 0
	}
	sortKey := q.Get("sort")
	desc := sortKey == "" || strings.HasPrefix(sortKey, "-")
	col, ok := evSort[strings.TrimPrefix(sortKey, "-")]
	if !ok {
		col, desc = "event_time", sortKey == "" || desc
	}
	dir := map[bool]string{true: " DESC NULLS LAST", false: " ASC NULLS LAST"}[desc]
	order := col + dir
	if col != "event_time" {
		order += ", event_time" + dir
	}
	order += ", event_id" + dir

	out := map[string]any{"offset": offset, "limit": limit}
	err := h.read(ctx, cid, func(tx *sql.Tx) error {
		where, args, err := eventWhere(ctx, tx, schema, cid, q, "")
		if err != nil {
			return err
		}
		var all int64
		var first, last sql.NullString
		if err := tx.QueryRowContext(ctx, `SELECT count(*), min(event_time), max(event_time) FROM (SELECT event_time FROM `+t(schema, "awsca_events")+`
				WHERE case_id = $1 LIMIT `+strconv.Itoa(countCap+1)+`) x`, cid).Scan(&all, &first, &last); err != nil {
			return err
		}
		// The case's span from the indexed (case_id, event_time) order, not the capped sample.
		if err := tx.QueryRowContext(ctx, `SELECT min(event_time), max(event_time) FROM `+t(schema, "awsca_events")+` WHERE case_id = $1`, cid).Scan(&first, &last); err != nil {
			return err
		}
		out["first"], out["last"] = strPtr(first), strPtr(last)
		if all > countCap {
			// The whole case: the files' own counts, not a scan.
			if err := tx.QueryRowContext(ctx, `SELECT COALESCE(sum(new_events), 0) FROM `+t(schema, "awsca_files")+`
				WHERE case_id = $1 AND kind IS DISTINCT FROM 'archive'`, cid).Scan(&all); err != nil {
				return err
			}
		}
		out["all"] = all
		var total int64
		if where == "case_id = $1" {
			total = all
			out["capped"] = false
		} else {
			if err := tx.QueryRowContext(ctx, `SELECT count(*) FROM (SELECT 1 FROM `+t(schema, "awsca_events")+` WHERE `+where+` LIMIT `+strconv.Itoa(countCap+1)+`) x`, args...).Scan(&total); err != nil {
				return err
			}
			out["capped"] = total > countCap
			if total > countCap {
				total = countCap
			}
		}
		out["total"] = total
		rows, err := tx.QueryContext(ctx, `SELECT `+evCols+` FROM `+t(schema, "awsca_events")+` WHERE `+where+
			` ORDER BY `+order+` LIMIT `+strconv.Itoa(limit)+` OFFSET `+strconv.Itoa(offset), args...)
		if err != nil {
			return err
		}
		defer rows.Close()
		list := []map[string]any{}
		for rows.Next() {
			e, err := scanEv(rows)
			if err != nil {
				return err
			}
			list = append(list, e)
		}
		out["rows"] = list
		return rows.Err()
	})
	var bad badRequest
	if errors.As(err, &bad) {
		send(w, http.StatusBadRequest, string(bad), "INVALID_FILTER", nil)
		return
	}
	if err != nil {
		h.fail(w, r, err)
		return
	}
	send(w, http.StatusOK, "Events", "", out)
}

// EventValues lists the values one filter field takes, most common first,
// counted within the other active filters (the filter bar's suggestions).
// ponytail: counts over at most 500,000 matching events, so a huge case
// answers in a second; the top values are right, the counts approximate.
func (h *Handler) EventValues(w http.ResponseWriter, r *http.Request) {
	schema, cid, ok := h.caseOf(w, r)
	if !ok {
		return
	}
	ctx := r.Context()
	q := r.URL.Query()
	field := q.Get("field")
	col, ok := evField[field]
	if !ok {
		send(w, http.StatusBadRequest, "Unknown field", "INVALID_FILTER", nil)
		return
	}
	values := []map[string]any{}
	err := h.read(ctx, cid, func(tx *sql.Tx) error {
		where, args, err := eventWhere(ctx, tx, schema, cid, q, field)
		if err != nil {
			return err
		}
		rows, err := tx.QueryContext(ctx, `SELECT v, count(*) FROM (SELECT `+col+` AS v FROM `+t(schema, "awsca_events")+`
				WHERE `+where+` AND `+col+` IS NOT NULL AND `+col+` <> '' LIMIT 500000) x
			GROUP BY v ORDER BY 2 DESC, v LIMIT 200`, args...)
		if err != nil {
			return err
		}
		defer rows.Close()
		for rows.Next() {
			var v string
			var n int64
			if err := rows.Scan(&v, &n); err != nil {
				return err
			}
			values = append(values, map[string]any{"value": v, "count": n})
		}
		return rows.Err()
	})
	var bad badRequest
	if errors.As(err, &bad) {
		send(w, http.StatusBadRequest, string(bad), "INVALID_FILTER", nil)
		return
	}
	if err != nil {
		h.fail(w, r, err)
		return
	}
	send(w, http.StatusOK, "Values", "", map[string]any{"field": field, "values": values})
}

// Event is one event: the original record (zlib JSON in raw), where it came
// from, and the findings it is evidence for.
func (h *Handler) Event(w http.ResponseWriter, r *http.Request) {
	schema, cid, ok := h.caseOf(w, r)
	if !ok {
		return
	}
	ctx := r.Context()
	eid := mux.Vars(r)["eid"]
	var out map[string]any
	err := h.read(ctx, cid, func(tx *sql.Tx) error {
		var raw []byte
		var actor, session, name, source, at, region, ip, ua, errCode, errMsg, account, uiType, uiArn, key, category, path sql.NullString
		var sources, partial, readOnly, fileID sql.NullInt64
		err := tx.QueryRowContext(ctx, `SELECT e.raw, e.actor, e.session_name, e.event_name, e.event_source, e.event_time, e.aws_region, e.source_ip,
				e.user_agent, e.error_code, e.error_message, e.recipient_account, e.ui_type, e.ui_arn, e.access_key_id, e.event_category,
				e.sources, e.partial, e.read_only, e.file_id, f.rel_path
			FROM `+t(schema, "awsca_events")+` e LEFT JOIN `+t(schema, "awsca_files")+` f ON f.case_id = e.case_id AND f.id = e.file_id
			WHERE e.case_id = $1 AND e.event_id = $2`, cid, eid).
			Scan(&raw, &actor, &session, &name, &source, &at, &region, &ip, &ua, &errCode, &errMsg, &account, &uiType, &uiArn, &key, &category,
				&sources, &partial, &readOnly, &fileID, &path)
		if err != nil {
			return err
		}
		var rec map[string]any
		if len(raw) > 0 {
			if zr, err := zlib.NewReader(bytes.NewReader(raw)); err == nil {
				// ponytail: one CloudTrail record is a few KB; 8 MB is a bomb guard.
				b, _ := io.ReadAll(io.LimitReader(zr, 8<<20))
				_ = json.Unmarshal(b, &rec)
			}
		}
		if rec == nil { // a partial row (Event history CSV): rebuilt from the columns
			ro := any(nil)
			if readOnly.Valid {
				ro = readOnly.Int64 == 1
			}
			rec = map[string]any{
				"eventID": eid, "eventTime": at.String, "eventName": name.String, "eventSource": source.String, "awsRegion": strPtr(region),
				"sourceIPAddress": strPtr(ip), "userAgent": strPtr(ua), "errorCode": strPtr(errCode), "errorMessage": strPtr(errMsg),
				"readOnly": ro, "eventCategory": strPtr(category), "recipientAccountId": strPtr(account),
				"userIdentity": map[string]any{"type": strPtr(uiType), "arn": strPtr(uiArn), "accessKeyId": strPtr(key)},
			}
		}
		labels := []string{}
		for _, s := range []struct {
			bit  int64
			name string
		}{{1, "Trail"}, {2, "Event history"}, {4, "Export"}} {
			if sources.Int64&s.bit != 0 {
				labels = append(labels, s.name)
			}
		}
		out = map[string]any{
			"event": rec, "actor": actor.String, "session_name": strPtr(session), "sources": strings.Join(labels, ", "),
			"partial": partial.Int64 == 1, "file": strPtr(path), "file_id": nullInt(fileID), "net": nil,
		}
		// The findings this event is evidence for: evidence is a JSON list of ids.
		idJSON, _ := json.Marshal(eid)
		rows, err := tx.QueryContext(ctx, `SELECT `+findingCols+` FROM `+findingFrom(schema)+`
			WHERE f.case_id = $1 AND f.evidence LIKE $2 ORDER BY f.sev DESC, f.id`, cid, "%"+likeEscape(string(idJSON))+"%")
		if err != nil {
			return err
		}
		defer rows.Close()
		findings := []map[string]any{}
		for rows.Next() {
			f, err := scanFinding(rows)
			if err != nil {
				return err
			}
			findings = append(findings, map[string]any{"id": f["id"], "title": f["title"], "severity": f["severity"], "cleared": f["cleared"] != nil})
		}
		out["findings"] = findings
		return rows.Err()
	})
	if errors.Is(err, sql.ErrNoRows) {
		send(w, http.StatusNotFound, "Event not found", "EVENT_NOT_FOUND", nil)
		return
	}
	if err != nil {
		h.fail(w, r, err)
		return
	}
	send(w, http.StatusOK, "Event", "", out)
}

/* ── Files ─────────────────────────────────────────────────────────────── */

// Files lists the uploaded files (not the archives they came in), with counts
// by status and kind. Query: status, limit (max 1000), offset.
func (h *Handler) Files(w http.ResponseWriter, r *http.Request) {
	schema, cid, ok := h.caseOf(w, r)
	if !ok {
		return
	}
	ctx := r.Context()
	q := r.URL.Query()
	limit, _ := strconv.Atoi(q.Get("limit"))
	if limit <= 0 {
		limit = 200
	}
	if limit > 1000 {
		limit = 1000
	}
	offset, _ := strconv.Atoi(q.Get("offset"))
	if offset < 0 {
		offset = 0
	}
	status := strings.TrimSpace(q.Get("status"))
	out := map[string]any{}
	err := h.read(ctx, cid, func(tx *sql.Tx) error {
		base := `FROM ` + t(schema, "awsca_files") + ` WHERE case_id = $1 AND kind IS DISTINCT FROM 'archive'`
		counts, kinds := map[string]int64{}, map[string]int64{}
		var records, newEvents, rejected int64
		rows, err := tx.QueryContext(ctx, `SELECT COALESCE(status, ''), COALESCE(kind, ''), count(*), COALESCE(sum(records), 0), COALESCE(sum(new_events), 0), COALESCE(sum(rejected), 0) `+base+` GROUP BY 1, 2`, cid)
		if err != nil {
			return err
		}
		for rows.Next() {
			var s, k string
			var n, rec, ne, rej int64
			if err := rows.Scan(&s, &k, &n, &rec, &ne, &rej); err != nil {
				rows.Close()
				return err
			}
			counts[s] += n
			kinds[k] += n
			records, newEvents, rejected = records+rec, newEvents+ne, rejected+rej
		}
		rows.Close()
		if err := rows.Err(); err != nil {
			return err
		}
		out["counts"], out["kinds"] = counts, kinds
		out["sums"] = map[string]int64{"records": records, "new_events": newEvents, "rejected": rejected}
		args := []any{cid}
		if status != "" {
			base += ` AND status = $2`
			args = append(args, status)
		}
		var total int64
		if err := tx.QueryRowContext(ctx, `SELECT count(*) `+base, args...).Scan(&total); err != nil {
			return err
		}
		out["total"] = total
		list := []map[string]any{}
		rows, err = tx.QueryContext(ctx, `SELECT id, parent_id, COALESCE(rel_path, ''), COALESCE(size, 0), sha256, COALESCE(kind, ''), COALESCE(status, ''),
				note, records, COALESCE(new_events, 0), COALESCE(rejected, 0), account, region, oldest, newest, uploaded_at `+base+`
			ORDER BY id LIMIT `+strconv.Itoa(limit)+` OFFSET `+strconv.Itoa(offset), args...)
		if err != nil {
			return err
		}
		defer rows.Close()
		for rows.Next() {
			var id, size, ne, rej int64
			var parent, records sql.NullInt64
			var path, kind, st string
			var sha, note, account, region, oldest, newest, uploaded sql.NullString
			if err := rows.Scan(&id, &parent, &path, &size, &sha, &kind, &st, &note, &records, &ne, &rej, &account, &region, &oldest, &newest, &uploaded); err != nil {
				return err
			}
			list = append(list, map[string]any{
				"id": id, "parent_id": nullInt(parent), "rel_path": path, "size": size, "sha256": strPtr(sha), "kind": kind, "status": st,
				"note": strPtr(note), "records": nullInt(records), "new_events": ne, "rejected": rej, "account": strPtr(account),
				"region": strPtr(region), "oldest": strPtr(oldest), "newest": strPtr(newest), "uploaded_at": strPtr(uploaded),
			})
		}
		out["rows"] = list
		return rows.Err()
	})
	if err != nil {
		h.fail(w, r, err)
		return
	}
	send(w, http.StatusOK, "Files", "", out)
}

/* ── Small helpers ─────────────────────────────────────────────────────── */

func strPtr(s sql.NullString) *string {
	if !s.Valid {
		return nil
	}
	return &s.String
}

func nonEmpty(s string) *string {
	if s == "" {
		return nil
	}
	return &s
}

func nullInt(n sql.NullInt64) any {
	if !n.Valid {
		return nil
	}
	return n.Int64
}

// jsonList parses a JSON-in-TEXT list column; anything else is an empty list.
func jsonList(s sql.NullString) []any {
	var v []any
	if s.Valid && json.Unmarshal([]byte(s.String), &v) == nil && v != nil {
		return v
	}
	return []any{}
}

func jsonObject(s sql.NullString) map[string]any {
	var v map[string]any
	if s.Valid && json.Unmarshal([]byte(s.String), &v) == nil && v != nil {
		return v
	}
	return map[string]any{}
}

func stringList(l []any) []string {
	out := []string{}
	for _, v := range l {
		if s, ok := v.(string); ok && s != "" {
			out = append(out, s)
		}
	}
	return out
}

// ipList is [{ip, net}]; net (owner, country, reputation) is not stored.
func ipList(l []any) []map[string]any {
	out := []map[string]any{}
	for _, s := range stringList(l) {
		out = append(out, map[string]any{"ip": s, "net": nil})
	}
	return out
}

func num(v any) float64 {
	switch x := v.(type) {
	case float64:
		return x
	case string:
		f, _ := strconv.ParseFloat(strings.TrimSpace(x), 64)
		return f
	}
	return 0
}

func fmtNum(v any) string {
	if f, ok := v.(float64); ok {
		return strconv.FormatFloat(f, 'f', -1, 64)
	}
	if s, ok := v.(string); ok {
		return strings.TrimSpace(s)
	}
	return ""
}

func likeEscape(s string) string {
	return strings.NewReplacer(`\`, `\\`, `%`, `\%`, `_`, `\_`).Replace(s)
}

/* ── Case settings: account names and the allow-list ──────────────────── */

// Settings lists the accounts seen in the logs plus the ones the analyst
// declared (with their names), and the allow-list ("ignore this" rules).
// Changes go to the assessment service (PUT accounts, POST/DELETE allowlist).
func (h *Handler) Settings(w http.ResponseWriter, r *http.Request) {
	schema, cid, ok := h.caseOf(w, r)
	if !ok {
		return
	}
	ctx := r.Context()
	s, err := h.summary(ctx, schema, cid)
	if err != nil {
		h.fail(w, r, err)
		return
	}
	names := h.accountNames(ctx, schema, cid)
	accounts := []map[string]any{}
	seen := map[string]bool{}
	for _, a := range s.Accounts {
		seen[a.V] = true
		accounts = append(accounts, map[string]any{"id": a.V, "name": names[a.V], "events": a.N})
	}
	declared := make([]string, 0, len(names))
	for id := range names {
		if !seen[id] {
			declared = append(declared, id)
		}
	}
	sort.Strings(declared)
	for _, id := range declared {
		accounts = append(accounts, map[string]any{"id": id, "name": names[id], "events": 0})
	}
	allow := []map[string]any{}
	err = h.read(ctx, cid, func(tx *sql.Tx) error {
		rows, err := tx.QueryContext(ctx, `SELECT id, COALESCE(rule_id, ''), COALESCE(actor, ''), COALESCE(ip, ''), COALESCE(note, ''), created
			FROM `+t(schema, "awsca_allowlist")+` WHERE case_id = $1 ORDER BY id`, cid)
		if err != nil {
			return err
		}
		defer rows.Close()
		for rows.Next() {
			var id int64
			var rule, actor, ip, note string
			var created sql.NullString
			if err := rows.Scan(&id, &rule, &actor, &ip, &note, &created); err != nil {
				return err
			}
			allow = append(allow, map[string]any{"id": strconv.FormatInt(id, 10), "rule_id": rule, "actor": actor, "ip": ip, "note": note, "created": strPtr(created)})
		}
		return rows.Err()
	})
	if err != nil {
		h.fail(w, r, err)
		return
	}
	send(w, http.StatusOK, "Settings", "", map[string]any{"accounts": accounts, "allowlist": allow})
}
