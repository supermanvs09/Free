package engine

import (
	"context"
	"errors"
	"fmt"
	"log"
	"sort"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"github.com/neo4j/neo4j-go-driver/v5/neo4j"

	"nhi-backend-api/internal/platform/neo4jdb"
)

// FactGraph is the tenant access graph in Neo4j (see factgraph_types.go).
type FactGraph struct {
	client  *neo4jdb.Client
	enabled bool
	// schemaReady is set once the constraints exist; until then every build tries
	// again, so a Neo4j that was down at the first build is not left without them.
	schemaMu    sync.Mutex
	schemaReady bool
	// downUntil (unix nanoseconds) is when reads may try Neo4j again after it
	// could not be reached: a circuit breaker so an outage costs one slow request,
	// not one per click.
	downUntil atomic.Int64
}

// graphDownFor is how long reads skip Neo4j after it could not be reached.
const graphDownFor = 30 * time.Second

func (f *FactGraph) isDown() bool { return time.Now().UnixNano() < f.downUntil.Load() }

// noteErr trips the breaker on a connection failure (or a read that ran out of
// time) and reports it as ErrGraphDown; other errors pass through.
func (f *FactGraph) noteErr(err error) error {
	if err == nil || errors.Is(err, ErrGraphDown) {
		return err
	}
	// A read that cannot connect is reported by the driver as a connectivity error,
	// or, once its (capped) retry window is spent, as a "transaction execution limit"
	// that wraps one; either means Neo4j is not answering.
	if neo4j.IsConnectivityError(err) || neo4j.IsTransactionExecutionLimit(err) ||
		errors.Is(err, context.DeadlineExceeded) || strings.Contains(err.Error(), "ConnectivityError") {
		f.downUntil.Store(time.Now().Add(graphDownFor).UnixNano())
		return fmt.Errorf("%w: %v", ErrGraphDown, err)
	}
	return err
}

// NewFactGraph wraps a Neo4j client. With a nil client the graph is disabled and
// every caller falls back to the live PostgreSQL view.
func NewFactGraph(client *neo4jdb.Client) *FactGraph {
	if client == nil {
		return &FactGraph{}
	}
	return &FactGraph{client: client, enabled: true}
}

// Enabled reports whether the graph store is configured.
func (f *FactGraph) Enabled() bool { return f != nil && f.enabled }

func (f *FactGraph) session(ctx context.Context, mode neo4j.AccessMode) neo4j.SessionWithContext {
	return f.client.Session(ctx, mode)
}

// ensureSchema creates the uniqueness constraints the writer relies on: without
// them two writers could create the same node twice. Their indexes also serve
// the queries.
func (f *FactGraph) ensureSchema(ctx context.Context) error {
	f.schemaMu.Lock()
	defer f.schemaMu.Unlock()
	if f.schemaReady {
		return nil
	}
	s := f.session(ctx, neo4j.AccessModeWrite)
	defer s.Close(ctx)
	for _, q := range []string{
		`CREATE CONSTRAINT nhi_node_key IF NOT EXISTS FOR (n:NhiNode) REQUIRE (n.tenant, n.arn) IS UNIQUE`,
		`CREATE CONSTRAINT nhi_version_key IF NOT EXISTS FOR (v:NhiGraphVersion) REQUIRE v.tenant IS UNIQUE`,
	} {
		res, err := s.Run(ctx, q, nil)
		if err == nil {
			_, err = res.Consume(ctx)
		}
		if err != nil {
			return fmt.Errorf("neo4j schema: %w", err)
		}
	}
	f.schemaReady = true
	return nil
}

// Version returns the tenant's current graph version, or nil when none is built.
func (f *FactGraph) Version(ctx context.Context, tenant string) (*GraphAsOf, error) {
	if !f.Enabled() {
		return nil, ErrGraphOff
	}
	if f.isDown() {
		return nil, ErrGraphDown
	}
	s := f.session(ctx, neo4j.AccessModeRead)
	defer s.Close(ctx)
	out, err := s.ExecuteRead(ctx, func(tx neo4j.ManagedTransaction) (interface{}, error) {
		return readVersion(ctx, tx, tenant)
	})
	if err != nil {
		return nil, f.noteErr(err)
	}
	v, _ := out.(*GraphAsOf)
	return v, nil
}

func readVersion(ctx context.Context, tx neo4j.ManagedTransaction, tenant string) (*GraphAsOf, error) {
	res, err := tx.Run(ctx, `MATCH (v:NhiGraphVersion {tenant: $tenant})
		RETURN v.current AS cur, v.scan AS scan, v.built_at AS built_at, v.nodes AS nodes, v.edges AS edges`,
		map[string]interface{}{"tenant": tenant})
	if err != nil {
		return nil, err
	}
	if !res.Next(ctx) {
		return nil, res.Err()
	}
	rec := res.Record()
	return &GraphAsOf{BuildID: getStr(rec, "cur"), DiscoveryScanID: getStr(rec, "scan"), BuiltAt: getStr(rec, "built_at"),
		Nodes: getInt64(rec, "nodes"), Edges: getInt64(rec, "edges")}, res.Err()
}

// ── Writer ───────────────────────────────────────────────────────────────────

const (
	nodeChunk      = 2000
	edgeChunk      = 3000
	flushNodeLimit = 4000
	flushEdgeLimit = 9000
)

type fgNode struct {
	ARN, Label, Name, Kind, Account, Service, Type string
	Priv                                           int // -1 = unknown
	Rank                                           int // 0 named by an edge only, 1 known workload, 2 an inventory identity
}

type fgEdge struct {
	From, To, Rel, Src            string // Src: identity | resource_policy | trust | binding | link | policy
	Evidence, Basis, Significance string
	EvidenceRank                  int
	Flags, Conditions, Actions    []string
	Policies                      []string
	ActionCount                   int
	Wildcard                      bool
	ObservedCount                 int64
	LastObservedAt                string
}

// fgWriter batches nodes and edges into Neo4j for one build.
type fgWriter struct {
	f   *FactGraph
	ctx context.Context
	// exec runs one write statement; it is Neo4j in production and a recorder in tests.
	exec    func(q string, params map[string]interface{}) error
	tenant  string
	build   string
	now     string
	pending map[string]fgNode
	written map[string]int // arn -> rank already written
	edges   map[string][]map[string]interface{}
	nEdges  int

	nodeCount, edgeCount int
}

func newFGWriter(ctx context.Context, f *FactGraph, tenant, build string) *fgWriter {
	w := &fgWriter{f: f, ctx: ctx, tenant: tenant, build: build, now: time.Now().UTC().Format(time.RFC3339),
		pending: map[string]fgNode{}, written: map[string]int{}, edges: map[string][]map[string]interface{}{}}
	w.exec = w.neo4jWrite
	return w
}

// node queues a node. A node named by an edge only (rank 0) never replaces a richer one.
func (w *fgWriter) node(n fgNode) {
	if n.ARN == "" {
		return
	}
	if r, ok := w.written[n.ARN]; ok && n.Rank <= r {
		return
	}
	if p, ok := w.pending[n.ARN]; ok && n.Rank <= p.Rank {
		return
	}
	if n.Label == "" {
		n.Label = factLabel(n.ARN)
	}
	if n.Name == "" {
		n.Name = factName(n.ARN)
	}
	if n.Kind == "" {
		n.Kind = factKind(n.ARN, n.Label)
	}
	if n.Account == "" {
		n.Account = arnAccount(n.ARN)
	}
	if n.Service == "" && n.Label != fgLabelPrincipal {
		n.Service = serviceOfTarget(n.ARN)
		if n.Service == "" {
			// "Every resource" (`*`) belongs to no one service; the live view calls it
			// "all-services". Anything else without a service is "other". An empty
			// service would group as a nameless "Other".
			if n.ARN == AllResourcesARN {
				n.Service = "all-services"
			} else {
				n.Service = "other"
			}
		}
	}
	w.pending[n.ARN] = n
}

// touch makes sure an edge endpoint exists.
func (w *fgWriter) touch(arn string) { w.node(fgNode{ARN: arn, Priv: -1}) }

func (w *fgWriter) edge(e fgEdge) error {
	if e.From == "" || e.To == "" || e.From == e.To {
		return nil
	}
	w.touch(e.From)
	w.touch(e.To)
	if w.edgeCount+w.nEdges >= maxFactEdges {
		return fmt.Errorf("the access graph is too large (more than %d edges)", maxFactEdges)
	}
	row := map[string]interface{}{
		"from": e.From, "to": e.To, "src": e.Src,
		"evidence": e.Evidence, "basis": e.Basis, "rank": int64(e.EvidenceRank),
		"sig": e.Significance, "sig_rank": int64(sigRank(e.Significance)),
		"flags": strs(e.Flags), "conditions": strs(e.Conditions), "actions": strs(e.Actions),
		"policies": strs(e.Policies), "action_count": int64(e.ActionCount), "wildcard": e.Wildcard,
		"observed_count": e.ObservedCount, "last_observed_at": e.LastObservedAt,
	}
	w.edges[e.Rel] = append(w.edges[e.Rel], row)
	w.nEdges++
	if w.nEdges >= flushEdgeLimit || len(w.pending) >= flushNodeLimit {
		return w.flush()
	}
	return nil
}

// anys converts a string list for a Neo4j parameter.
func anys(in []string) []interface{} { return strs(in) }

func strs(in []string) []interface{} {
	out := make([]interface{}, len(in))
	for i, s := range in {
		out[i] = s
	}
	return out
}

func (w *fgWriter) write(q string, params map[string]interface{}) error { return w.exec(q, params) }

func (w *fgWriter) neo4jWrite(q string, params map[string]interface{}) error {
	s := w.f.session(w.ctx, neo4j.AccessModeWrite)
	defer s.Close(w.ctx)
	_, err := s.ExecuteWrite(w.ctx, func(tx neo4j.ManagedTransaction) (interface{}, error) {
		res, err := tx.Run(w.ctx, q, params)
		if err != nil {
			return nil, err
		}
		_, err = res.Consume(w.ctx)
		return nil, err
	})
	return err
}

// flush writes the pending nodes, then the pending edges (edges match their
// nodes, so the nodes go first).
func (w *fgWriter) flush() error {
	if len(w.pending) > 0 {
		rows := make([]map[string]interface{}, 0, len(w.pending))
		for _, n := range w.pending {
			priv := interface{}(nil)
			if n.Priv >= 0 {
				priv = int64(n.Priv)
			}
			rows = append(rows, map[string]interface{}{
				"arn": n.ARN, "name": n.Name, "label": n.Label, "kind": n.Kind, "account": n.Account,
				"region": NodeRegion(n.ARN), "service": n.Service, "type": n.Type, "priv": priv, "rank": int64(n.Rank),
			})
			w.written[n.ARN] = n.Rank
		}
		w.nodeCount = len(w.written)
		w.pending = map[string]fgNode{}
		for lo := 0; lo < len(rows); lo += nodeChunk {
			hi := lo + nodeChunk
			if hi > len(rows) {
				hi = len(rows)
			}
			// Within one build a node named by an edge only (rank 0) never overwrites
			// what an inventory identity (rank 2) already wrote; a node left over from
			// an earlier build is always overwritten, so nothing stale survives.
			if err := w.write(`UNWIND $rows AS n
				MERGE (x:NhiNode {tenant: $tenant, arn: n.arn})
				WITH n, x, CASE WHEN x.scan_id = $build THEN coalesce(x.rank, -1) ELSE -1 END AS cur
				WHERE n.rank >= cur
				SET x.label = n.label, x.kind = n.kind, x.account_id = n.account, x.region = n.region, x.service = n.service,
				    x.name = n.name, x.type = n.type, x.priv = n.priv, x.rank = n.rank,
				    x.scan_id = $build, x.computed_at = $now`,
				map[string]interface{}{"rows": rows[lo:hi], "tenant": w.tenant, "build": w.build, "now": w.now}); err != nil {
				return fmt.Errorf("neo4j write nodes: %w", err)
			}
		}
	}
	for rel, rows := range w.edges {
		for lo := 0; lo < len(rows); lo += edgeChunk {
			hi := lo + edgeChunk
			if hi > len(rows) {
				hi = len(rows)
			}
			q := fmt.Sprintf(`UNWIND $rows AS e
				MATCH (a:NhiNode {tenant: $tenant, arn: e.from})
				MATCH (b:NhiNode {tenant: $tenant, arn: e.to})
				MERGE (a)-[r:%s {scan_id: $build, src: e.src}]->(b)
				SET r.evidence = e.evidence, r.evidence_rank = e.rank, r.basis = e.basis,
				    r.significance = e.sig, r.sig_rank = e.sig_rank, r.flags = e.flags,
				    r.conditions = e.conditions, r.actions = e.actions, r.action_count = e.action_count,
				    r.policies = e.policies, r.wildcard = e.wildcard,
				    r.observed_count = e.observed_count, r.last_observed_at = e.last_observed_at`, rel)
			if err := w.write(q, map[string]interface{}{"rows": rows[lo:hi], "tenant": w.tenant, "build": w.build}); err != nil {
				return fmt.Errorf("neo4j write %s edges: %w", rel, err)
			}
		}
		w.edgeCount += len(rows)
	}
	w.edges = map[string][]map[string]interface{}{}
	w.nEdges = 0
	return nil
}

// publish switches the tenant to the new version in one statement, then removes
// the older versions. Readers filter on the current version, so they see either
// the old graph or the new one, never a half-built one.
func (w *fgWriter) publish(discoveryScan string) error {
	if err := w.flush(); err != nil {
		return err
	}
	if err := w.write(`MERGE (v:NhiGraphVersion {tenant: $tenant})
		SET v.current = $build, v.scan = $scan, v.built_at = $now, v.nodes = $nodes, v.edges = $edges`,
		map[string]interface{}{"tenant": w.tenant, "build": w.build, "scan": discoveryScan, "now": w.now,
			"nodes": int64(w.nodeCount), "edges": int64(w.edgeCount)}); err != nil {
		return fmt.Errorf("neo4j publish version: %w", err)
	}
	return nil
}

// cleanup deletes every edge and node that does not belong to the current
// version, in small batches. A failure only leaves garbage that the next build
// removes; it never affects what readers see.
func (w *fgWriter) cleanup() {
	for i := 0; i < 10000; i++ {
		n, err := w.deleteBatch(`MATCH (a:NhiNode {tenant: $tenant})-[r]->(:NhiNode)
			WHERE r.scan_id <> $build
			WITH r LIMIT 5000 DELETE r RETURN count(*) AS deleted`)
		if err != nil {
			log.Printf("WARNING: neo4j cleanup edges of %s: %v", w.tenant, err)
			return
		}
		if n == 0 {
			break
		}
	}
	for i := 0; i < 10000; i++ {
		n, err := w.deleteBatch(`MATCH (n:NhiNode {tenant: $tenant})
			WHERE n.scan_id <> $build
			WITH n LIMIT 5000 DETACH DELETE n RETURN count(*) AS deleted`)
		if err != nil {
			log.Printf("WARNING: neo4j cleanup nodes of %s: %v", w.tenant, err)
			return
		}
		if n == 0 {
			break
		}
	}
}

func (w *fgWriter) deleteBatch(q string) (int64, error) {
	s := w.f.session(w.ctx, neo4j.AccessModeWrite)
	defer s.Close(w.ctx)
	out, err := s.ExecuteWrite(w.ctx, func(tx neo4j.ManagedTransaction) (interface{}, error) {
		res, err := tx.Run(w.ctx, q, map[string]interface{}{"tenant": w.tenant, "build": w.build})
		if err != nil {
			return int64(0), err
		}
		if res.Next(w.ctx) {
			return getInt64(res.Record(), "deleted"), res.Err()
		}
		return int64(0), res.Err()
	})
	n, _ := out.(int64)
	return n, err
}

// ── Reader: expand one node ──────────────────────────────────────────────────

const nodeReturn = `%[1]s.arn AS %[2]sarn, %[1]s.name AS %[2]sname, %[1]s.label AS %[2]slabel, %[1]s.kind AS %[2]skind,
	%[1]s.account_id AS %[2]saccount, %[1]s.service AS %[2]sservice, %[1]s.type AS %[2]stype, %[1]s.priv AS %[2]spriv`

const edgeProps = `type(r) AS rel, startNode(r).arn AS from_arn, endNode(r).arn AS to_arn, r.evidence AS evidence,
	r.evidence_rank AS evidence_rank, r.basis AS basis, r.significance AS significance, r.flags AS flags,
	r.conditions AS conditions, r.actions AS actions, r.action_count AS action_count, r.policies AS policies,
	r.wildcard AS wildcard, r.observed_count AS observed_count, r.last_observed_at AS last_observed_at`

func nodeFrom(rec *neo4j.Record, prefix string) FGNode {
	n := FGNode{
		ARN: getStr(rec, prefix+"arn"), Name: getStr(rec, prefix+"name"), Label: getStr(rec, prefix+"label"),
		Kind: getStr(rec, prefix+"kind"), Account: getStr(rec, prefix+"account"),
		Service: getStr(rec, prefix+"service"), Type: getStr(rec, prefix+"type"),
	}
	if v, ok := rec.Get(prefix + "priv"); ok && v != nil {
		p := int(getInt64(rec, prefix+"priv"))
		n.PrivilegeLevel = &p
	}
	return n
}

func edgeFrom(rec *neo4j.Record) FGEdge {
	return FGEdge{
		Type: getStr(rec, "rel"), Source: getStr(rec, "from_arn"), Target: getStr(rec, "to_arn"),
		Evidence: getStr(rec, "evidence"), EvidenceRank: int(getInt64(rec, "evidence_rank")),
		Basis: getStr(rec, "basis"), Significance: getStr(rec, "significance"),
		Flags: getStrs(rec, "flags"), Conditions: getStrs(rec, "conditions"), Actions: getStrs(rec, "actions"),
		ActionCount: int(getInt64(rec, "action_count")), Policies: getStrs(rec, "policies"),
		Wildcard: getBool(rec, "wildcard"), ObservedCount: getInt64(rec, "observed_count"),
		LastObservedAt: getStr(rec, "last_observed_at"),
	}
}

// Expand returns one step around a node of the tenant's graph, in both
// directions: its assume / runs-as / policy / escalation / key / trigger links in
// full, what it can access grouped by service (a page of one service's resources
// with Service set), and who can access it. ErrNoGraph when no graph is built.
//
// view limits the answer to the user's accounts and regions (nil: no limit). A
// node outside it is "not in the graph" (Found false), and its neighbours,
// groups, pages and totals count only nodes inside it.
func (f *FactGraph) Expand(ctx context.Context, tenant, arn string, opts ExpandOptions, view *View) (*ExpandResult, error) {
	if !f.Enabled() {
		return nil, ErrGraphOff
	}
	if f.isDown() {
		return nil, ErrGraphDown
	}
	if opts.Limit <= 0 || opts.Limit > 200 {
		opts.Limit = 50
	}
	if opts.Offset < 0 {
		opts.Offset = 0
	}
	if opts.Direction == "" {
		opts.Direction = "both"
	}
	res := &ExpandResult{Nodes: []FGNode{}, Edges: []FGEdge{}, Groups: []AccessGroup{}, Source: "graph"}
	s := f.session(ctx, neo4j.AccessModeRead)
	defer s.Close(ctx)

	_, err := s.ExecuteRead(ctx, func(tx neo4j.ManagedTransaction) (interface{}, error) {
		ver, err := readVersion(ctx, tx, tenant)
		if err != nil {
			return nil, err
		}
		if ver == nil {
			return nil, ErrNoGraph
		}
		res.AsOf = ver
		p := map[string]interface{}{"tenant": tenant, "arn": arn, "cur": ver.BuildID, "lim": int64(opts.Limit),
			"off": int64(opts.Offset), "links": anys(linkRels), "acc": anys(accessRels), "svc": opts.Service}
		view.cypherParams(p)

		self, err := tx.Run(ctx, fmt.Sprintf(`MATCH (n:NhiNode {tenant: $tenant, arn: $arn}) WHERE `+cypherVisible("n")+` RETURN `+nodeReturn, "n", ""), p)
		if err != nil {
			return nil, err
		}
		if !self.Next(ctx) {
			return nil, self.Err() // not in the graph
		}
		node := nodeFrom(self.Record(), "")
		res.Node, res.Found = &node, true

		seen := map[string]bool{arn: true}
		addNode := func(n FGNode) {
			if !seen[n.ARN] {
				seen[n.ARN] = true
				res.Nodes = append(res.Nodes, n)
			}
		}
		collect := func(rows neo4j.ResultWithContext, into *[]FGEdge, trunc *bool, max int) error {
			dedup := map[string]int{}
			for rows.Next(ctx) {
				rec := rows.Record()
				e := edgeFrom(rec)
				k := e.Type + "|" + e.Source + "|" + e.Target
				if i, dup := dedup[k]; dup { // parallel edges (identity + resource policy): keep the stronger
					if sigRank(e.Significance) > sigRank((*into)[i].Significance) || e.EvidenceRank > (*into)[i].EvidenceRank {
						(*into)[i] = e
					}
					continue
				}
				if len(*into) >= max {
					*trunc = true
					continue
				}
				dedup[k] = len(*into)
				*into = append(*into, e)
				addNode(nodeFrom(rec, "m_"))
			}
			return rows.Err()
		}

		// 1. Links: both directions, in full (capped).
		linkCypher := map[string]string{
			"out":  `(n)-[r]->(m:NhiNode)`,
			"in":   `(n)<-[r]-(m:NhiNode)`,
			"both": `(n)-[r]-(m:NhiNode)`,
		}[opts.Direction]
		if linkCypher == "" {
			linkCypher = `(n)-[r]-(m:NhiNode)`
		}
		rows, err := tx.Run(ctx, `MATCH (n:NhiNode {tenant: $tenant, arn: $arn}) MATCH `+linkCypher+`
			WHERE m.tenant = $tenant AND r.scan_id = $cur AND type(r) IN $links AND `+cypherVisible("m")+`
			RETURN `+edgeProps+`, `+fmt.Sprintf(nodeReturn, "m", "m_")+`
			ORDER BY coalesce(r.evidence_rank, 0) DESC, m.arn LIMIT 400`, p)
		if err != nil {
			return nil, err
		}
		if err := collect(rows, &res.Edges, &res.Truncated, 200); err != nil {
			return nil, err
		}

		// 2. What it can access: groups by service, or one service's resources.
		if opts.Direction != "in" {
			if opts.Service == "" {
				gr, err := tx.Run(ctx, `MATCH (n:NhiNode {tenant: $tenant, arn: $arn})-[r]->(m:NhiNode {tenant: $tenant})
					WHERE r.scan_id = $cur AND type(r) IN $acc AND `+cypherVisible("m")+`
					WITH coalesce(m.service, 'other') AS svc, r, m
					RETURN svc, count(DISTINCT m) AS resources, max(r.sig_rank) AS sig,
					       max(CASE WHEN r.wildcard THEN 1 ELSE 0 END) AS wild,
					       collect(DISTINCT head(r.actions))[0..5] AS sample`, p)
				if err != nil {
					return nil, err
				}
				for gr.Next(ctx) {
					rec := gr.Record()
					res.Groups = append(res.Groups, AccessGroup{Service: getStr(rec, "svc"), Resources: int(getInt64(rec, "resources")),
						Wildcard: getInt64(rec, "wild") > 0, Significance: sigName(getInt64(rec, "sig")), Actions: getStrs(rec, "sample")})
				}
				if err := gr.Err(); err != nil {
					return nil, err
				}
				sort.SliceStable(res.Groups, func(i, j int) bool {
					a, b := res.Groups[i], res.Groups[j]
					if sigRank(a.Significance) != sigRank(b.Significance) {
						return sigRank(a.Significance) > sigRank(b.Significance)
					}
					return a.Service < b.Service
				})
			} else {
				items, err := tx.Run(ctx, `MATCH (n:NhiNode {tenant: $tenant, arn: $arn})-[r]->(m:NhiNode {tenant: $tenant})
					WHERE r.scan_id = $cur AND type(r) IN $acc AND coalesce(m.service, 'other') = $svc AND `+cypherVisible("m")+`
					RETURN `+edgeProps+`, `+fmt.Sprintf(nodeReturn, "m", "m_")+`
					ORDER BY r.sig_rank DESC, m.arn SKIP $off LIMIT $lim`, p)
				if err != nil {
					return nil, err
				}
				var trunc bool
				if err := collect(items, &res.Items, &trunc, opts.Limit); err != nil {
					return nil, err
				}
				cnt, err := tx.Run(ctx, `MATCH (n:NhiNode {tenant: $tenant, arn: $arn})-[r]->(m:NhiNode {tenant: $tenant})
					WHERE r.scan_id = $cur AND type(r) IN $acc AND coalesce(m.service, 'other') = $svc AND `+cypherVisible("m")+`
					RETURN count(DISTINCT m) AS total`, p)
				if err != nil {
					return nil, err
				}
				if cnt.Next(ctx) {
					res.ItemsTotal = int(getInt64(cnt.Record(), "total"))
				}
			}
		}

		// 3. Who can access it (for a resource, secret, key or policy).
		if opts.Direction != "out" {
			in, err := tx.Run(ctx, `MATCH (n:NhiNode {tenant: $tenant, arn: $arn})<-[r]-(m:NhiNode {tenant: $tenant})
				WHERE r.scan_id = $cur AND type(r) IN $acc AND `+cypherVisible("m")+`
				RETURN `+edgeProps+`, `+fmt.Sprintf(nodeReturn, "m", "m_")+`
				ORDER BY r.sig_rank DESC, m.arn SKIP $off LIMIT $lim`, p)
			if err != nil {
				return nil, err
			}
			var trunc bool
			if err := collect(in, &res.Inbound, &trunc, opts.Limit); err != nil {
				return nil, err
			}
			cnt, err := tx.Run(ctx, `MATCH (n:NhiNode {tenant: $tenant, arn: $arn})<-[r]-(m:NhiNode {tenant: $tenant})
				WHERE r.scan_id = $cur AND type(r) IN $acc AND `+cypherVisible("m")+` RETURN count(DISTINCT m) AS total`, p)
			if err != nil {
				return nil, err
			}
			if cnt.Next(ctx) {
				res.InboundTotal = int(getInt64(cnt.Record(), "total"))
			}
		}
		return nil, nil
	})
	if err != nil {
		return nil, f.noteErr(err)
	}
	return res, nil
}

// ── Reader: impact of a compromise ───────────────────────────────────────────

// Impact answers "if this node is compromised, what is affected": it follows the
// assume / runs-as chain outward (breadth first, depth levels, at most maxNodes
// identities), then totals what those identities can access. One query per level
// plus two aggregate queries, whatever the size of the graph.
//
// view limits the answer to the user's accounts and regions (nil: no limit): a
// root outside it is "not in the graph" (nil result), and the chain stops at the
// first identity outside it.
func (f *FactGraph) Impact(ctx context.Context, tenant, arn string, depth, maxNodes int, view *View) (*ImpactResult, error) {
	if !f.Enabled() {
		return nil, ErrGraphOff
	}
	if f.isDown() {
		return nil, ErrGraphDown
	}
	if depth < 1 || depth > 5 {
		depth = 3
	}
	if maxNodes < 1 || maxNodes > 1000 {
		maxNodes = 300
	}
	s := f.session(ctx, neo4j.AccessModeRead)
	defer s.Close(ctx)

	out := &ImpactResult{Identities: []ImpactIdentity{}, Edges: []FGEdge{}}
	_, err := s.ExecuteRead(ctx, func(tx neo4j.ManagedTransaction) (interface{}, error) {
		ver, err := readVersion(ctx, tx, tenant)
		if err != nil {
			return nil, err
		}
		if ver == nil {
			return nil, ErrNoGraph
		}
		out.AsOf = ver
		p := map[string]interface{}{"tenant": tenant, "cur": ver.BuildID}
		view.cypherParams(p)

		rootParams := map[string]interface{}{"tenant": tenant, "arn": arn}
		view.cypherParams(rootParams)
		root, err := tx.Run(ctx, fmt.Sprintf(`MATCH (n:NhiNode {tenant: $tenant, arn: $arn}) WHERE `+cypherVisible("n")+` RETURN `+nodeReturn, "n", ""),
			rootParams)
		if err != nil {
			return nil, err
		}
		if !root.Next(ctx) {
			return nil, root.Err()
		}
		out.Root = nodeFrom(root.Record(), "")
		out.Identities = append(out.Identities, ImpactIdentity{FGNode: out.Root, Hops: 0})
		visited := map[string]int{arn: 0}
		ids := []string{arn}
		frontier := []string{arn}

		for hop := 1; hop <= depth && len(frontier) > 0; hop++ {
			p["frontier"] = anys(frontier)
			rows, err := tx.Run(ctx, `UNWIND $frontier AS a
				MATCH (n:NhiNode {tenant: $tenant, arn: a})-[r]->(m:NhiNode {tenant: $tenant})
				WHERE r.scan_id = $cur AND type(r) IN ['CAN_ASSUME', 'RUNS_AS'] AND `+cypherVisible("m")+`
				RETURN `+edgeProps+`, `+fmt.Sprintf(nodeReturn, "m", "m_")+`
				ORDER BY m.arn`, p)
			if err != nil {
				return nil, err
			}
			var next []string
			seenEdge := map[string]bool{}
			for rows.Next(ctx) {
				rec := rows.Record()
				e := edgeFrom(rec)
				k := e.Type + "|" + e.Source + "|" + e.Target
				if seenEdge[k] {
					continue
				}
				seenEdge[k] = true
				m := nodeFrom(rec, "m_")
				if _, ok := visited[m.ARN]; !ok {
					if len(visited) >= maxNodes {
						out.Truncated = true
						continue
					}
					visited[m.ARN] = hop
					next = append(next, m.ARN)
					ids = append(ids, m.ARN)
					out.Identities = append(out.Identities, ImpactIdentity{FGNode: m, Hops: hop})
					out.Totals.MaxHops = hop
				}
				out.Edges = append(out.Edges, e)
			}
			if err := rows.Err(); err != nil {
				return nil, err
			}
			frontier = next
		}
		out.Totals.Identities = len(ids) - 1

		// What each reached identity can access, by service.
		p["ids"] = anys(ids)
		gr, err := tx.Run(ctx, `UNWIND $ids AS a
			MATCH (n:NhiNode {tenant: $tenant, arn: a})-[r]->(m:NhiNode {tenant: $tenant})
			WHERE r.scan_id = $cur AND type(r) = 'CAN_ACCESS' AND `+cypherVisible("m")+`
			WITH n.arn AS who, coalesce(m.service, 'other') AS svc, r, m
			RETURN who, svc, count(DISTINCT m) AS resources, max(r.sig_rank) AS sig,
			       max(CASE WHEN r.wildcard THEN 1 ELSE 0 END) AS wild`, p)
		if err != nil {
			return nil, err
		}
		byWho := map[string][]AccessGroup{}
		for gr.Next(ctx) {
			rec := gr.Record()
			who := getStr(rec, "who")
			byWho[who] = append(byWho[who], AccessGroup{Service: getStr(rec, "svc"), Resources: int(getInt64(rec, "resources")),
				Wildcard: getInt64(rec, "wild") > 0, Significance: sigName(getInt64(rec, "sig"))})
		}
		if err := gr.Err(); err != nil {
			return nil, err
		}
		for i := range out.Identities {
			groups := byWho[out.Identities[i].ARN]
			sort.SliceStable(groups, func(a, b int) bool {
				if sigRank(groups[a].Significance) != sigRank(groups[b].Significance) {
					return sigRank(groups[a].Significance) > sigRank(groups[b].Significance)
				}
				return groups[a].Service < groups[b].Service
			})
			if groups == nil {
				groups = []AccessGroup{}
			}
			out.Identities[i].Groups = groups
		}

		// Totals over everything reached.
		tot, err := tx.Run(ctx, `UNWIND $ids AS a
			MATCH (n:NhiNode {tenant: $tenant, arn: a})-[r]->(m:NhiNode {tenant: $tenant})
			WHERE r.scan_id = $cur AND type(r) = 'CAN_ACCESS' AND `+cypherVisible("m")+`
			RETURN count(DISTINCT m) AS resources,
			       count(DISTINCT CASE WHEN m.label = 'Secret' THEN m.arn END) AS secrets,
			       count(DISTINCT CASE WHEN m.label = 'Key' THEN m.arn END) AS keys,
			       count(DISTINCT CASE WHEN r.wildcard THEN m.arn END) AS wildcards,
			       max(r.sig_rank) AS sig`, p)
		if err != nil {
			return nil, err
		}
		if tot.Next(ctx) {
			rec := tot.Record()
			out.Totals.Resources = int(getInt64(rec, "resources"))
			out.Totals.Secrets = int(getInt64(rec, "secrets"))
			out.Totals.Keys = int(getInt64(rec, "keys"))
			out.Totals.Wildcards = int(getInt64(rec, "wildcards"))
			out.Totals.Worst = sigName(getInt64(rec, "sig"))
		}
		esc, err := tx.Run(ctx, `UNWIND $ids AS a
			MATCH (n:NhiNode {tenant: $tenant, arn: a})-[r:ESCALATES_TO]->(t:NhiNode)
			WHERE r.scan_id = $cur AND `+cypherVisible("t")+` RETURN count(DISTINCT n) AS n`, p)
		if err != nil {
			return nil, err
		}
		if esc.Next(ctx) {
			out.Totals.Escalations = int(getInt64(esc.Record(), "n"))
		}
		return nil, nil
	})
	if err != nil {
		return nil, f.noteErr(err)
	}
	if out.Root.ARN == "" {
		return nil, nil // the node is not in the graph
	}
	sort.SliceStable(out.Identities, func(i, j int) bool {
		if out.Identities[i].Hops != out.Identities[j].Hops {
			return out.Identities[i].Hops < out.Identities[j].Hops
		}
		return strings.Compare(out.Identities[i].ARN, out.Identities[j].ARN) < 0
	})
	return out, nil
}
