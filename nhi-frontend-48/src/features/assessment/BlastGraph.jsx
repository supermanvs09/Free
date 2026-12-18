import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Background, BackgroundVariant, Controls, Handle, Position, ReactFlow, ReactFlowProvider, useReactFlow } from '@xyflow/react';
import '@xyflow/react/dist/base.css';
import { ChevronDown, Globe, Tag, UserCircle } from 'lucide-react';
import { fetchEventValues } from '../../lib/api/assessment';
import { useQuery } from '../../lib/hooks';
import { cn } from '../../ui/cn';
import { n, short, ts, useCaseNav } from './caseKit';

/*
 * Blast radius as a graph, drawn the way the Access graph draws (same React
 * Flow canvas, node cards and colours). Three columns, and every line is one
 * fact from one table:
 *
 *   source IP → identity   the identity made calls from that IP (events table)
 *   identity → resource    a critical or high finding names both (findings table)
 *
 * Two lines that meet at an identity are two separate facts: they do not show
 * that the calls from that IP are the ones that reached that resource.
 */
const ROW = 76;
const COL = 400;
const RANK = { critical: 4, high: 3, medium: 2, low: 1, info: 0 };
/* Rows shown per column at first; each click on a column's "+N more" card shows PAGE more. */
const CAP = { ip: 12, id: 10, res: 12 };
const PAGE = 10;
const ICON = { ip: Globe, identity: UserCircle, resource: Tag };

const BlastNode = memo(function BlastNode({ data }) {
  const Icon = ICON[data.kind];
  return (
    <div className={cn('access-node relative flex h-[56px] w-[244px] items-center gap-2.5 rounded-[10px] border px-2.5 text-left', data.hot ? 'access-node-critical' : 'access-node-neutral')} role="button" tabIndex={-1} aria-label={`${data.label}: ${data.name}. ${data.sub}`}>
      <Handle type="target" position={Position.Left} className="access-handle" isConnectable={false} />
      <span className={cn('access-node-icon', data.hot && 'access-node-icon-critical')}>
        <Icon aria-hidden="true" className="size-3.5" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate font-mono text-[12px] leading-[1.25] font-semibold text-ink">{data.name}</span>
        <span className="mt-0.5 block truncate text-[10px] leading-none text-ink-3">{data.sub}</span>
      </span>
      <Handle type="source" position={Position.Right} className="access-handle" isConnectable={false} />
    </div>
  );
});

const MoreNode = memo(function MoreNode({ data }) {
  return (
    <div className="access-more flex h-[32px] w-[244px] items-center gap-2 rounded-full border px-2.5" role="button" tabIndex={-1} aria-label={data.name}>
      <Handle type="target" position={Position.Left} className="access-handle" isConnectable={false} />
      <span className="access-more-badge" data-numeric="">
        +{n(data.count)}
      </span>
      <span className="min-w-0 flex-1 truncate text-[10.5px] text-ink-2">{data.name}</span>
      <ChevronDown aria-hidden="true" className="size-3 shrink-0 text-ink-3" />
      <Handle type="source" position={Position.Right} className="access-handle" isConnectable={false} />
    </div>
  );
});

const nodeTypes = { blast: BlastNode, more: MoreNode };

/* Columns, the lines between them, and a "+N more" card where a column is capped. */
function build({ flagged, ipsBy, storyNet, targets, cap }) {
  const ids = flagged.slice(0, cap.id);
  const idIndex = new Map(ids.map((x, i) => [x.actor, i]));
  const ipMap = new Map();
  const edges = [];
  for (const id of ids) {
    /* Attack story IPs, then the two busiest others: the rest of a busy identity's IPs are normal traffic. */
    const list = [...(ipsBy?.[id.actor] ?? [])].sort((p, q) => storyNet.has(q.value) - storyNet.has(p.value) || q.count - p.count);
    const keep = list.filter((v) => storyNet.has(v.value)).concat(list.filter((v) => !storyNet.has(v.value)).slice(0, 2));
    for (const v of keep) {
      const ip = ipMap.get(v.value) ?? { key: `ip:${v.value}`, name: v.value, hot: storyNet.has(v.value), net: storyNet.get(v.value), events: 0, rows: [], by: [] };
      ip.by.push([id.actor, v.count]);
      ip.events += v.count;
      ip.rows.push(idIndex.get(id.actor));
      ipMap.set(v.value, ip);
      edges.push({ a: ip.key, b: `id:${id.actor}`, hot: ip.hot });
    }
  }
  const resMap = new Map();
  for (const t of targets) {
    const rows = [...t.actors].filter((a) => idIndex.has(a)).map((a) => idIndex.get(a));
    if (!rows.length) continue;
    resMap.set(t.target, { key: `res:${t.target}`, name: t.target, hot: RANK[t.severity] >= 3, sev: t.severity, fs: t.fs, rows });
    for (const a of t.actors)
      if (idIndex.has(a)) {
        edges.push({ a: `id:${a}`, b: `res:${t.target}`, hot: RANK[t.severity] >= 3 });
      }
  }
  /* Rows: each IP and resource sits at the mean row of the identities it touches, which keeps lines short and mostly uncrossed. */
  const mean = (r) => r.reduce((s, v) => s + v, 0) / r.length;
  const order = (list) => list.sort((p, q) => mean(p.rows) - mean(q.rows) || q.hot - p.hot);
  const ips = order([...ipMap.values()].sort((p, q) => q.hot - p.hot || q.events - p.events).slice(0, cap.ip));
  const res = order([...resMap.values()].sort((p, q) => (RANK[q.sev] ?? 0) - (RANK[p.sev] ?? 0)).slice(0, cap.res));
  const shown = new Set([...ips.map((x) => x.key), ...res.map((x) => x.key)]);
  /* Hover details: only fields the rows carry (identities, findings, events). */
  const fsOf = (actor) => [...new Map(targets.flatMap((t) => t.fs).filter((f) => f.actor === actor).map((f) => [f.id, f])).values()].sort((p, q) => (RANK[q.severity] ?? 0) - (RANK[p.severity] ?? 0));
  const day = (v) => (v ? `${ts(v)} UTC` : '-');
  const ipDetail = (x) => ({
    rows: [
      ['Listed by an incident', x.hot ? 'Yes' : 'No'],
      ...(x.net?.kind || x.net?.country ? [['Network', [x.net.kind, x.net.country].filter(Boolean).join(', ')]] : []),
      ['Events (these identities)', n(x.events)],
    ],
    lists: [['Identities calling from it', x.by.sort((p, q) => q[1] - p[1]).map(([a, c]) => `${short(a)} · ${n(c)} events`)]],
  });
  const idDetail = (x) => {
    const fs = fsOf(x.actor);
    return {
      rows: [
        ['Type', [x.ui_type ?? x.kind, x.nature].filter(Boolean).join(' · ') || '-'],
        ['Worst finding', x.max_severity],
        ['Findings', n(x.findings)],
        ['Events · failed', `${n(x.events)} · ${n(x.errors)}`],
        ['IPs · keys · sessions', `${n(x.ips)} · ${n(x.keys)} · ${n(x.sessions)}`],
        ['First · last seen', `${x.first ? ts(x.first) : '-'} → ${x.last ? ts(x.last) : '-'}`],
      ],
      lists: [
        ['Called from', [...(ipsBy?.[x.actor] ?? [])].sort((p, q) => storyNet.has(q.value) - storyNet.has(p.value) || q.count - p.count).map((v) => `${v.value} · ${n(v.count)} events${storyNet.has(v.value) ? ' · incident IP' : ''}`)],
        ['Critical and high findings', fs.map((f) => `${f.severity === 'critical' ? 'Critical' : 'High'} · ${f.title}`)],
      ],
    };
  };
  const resDetail = (x) => ({
    rows: [
      ['Worst severity', x.sev],
      ['Findings about it', n(x.fs.length)],
      ['First', day(x.fs.map((f) => f.first).filter(Boolean).sort()[0])],
    ],
    lists: [['Findings', x.fs.map((f) => `${short(f.actor ?? '')} · ${f.title}`)]],
  });
  const cols = [
    ips.map((x) => ({ id: x.key, type: 'blast', on: ['events', { ip: x.name }], data: { kind: 'ip', label: 'Source IP', name: x.name, hot: x.hot, detail: ipDetail(x), sub: [x.hot ? 'Incident IP' : 'Also used', [x.net?.kind, x.net?.country].filter(Boolean).join(', '), `${n(x.events)} events`].filter(Boolean).join(' · ') } })),
    ids.map((x) => ({ id: `id:${x.actor}`, type: 'blast', on: ['events', { actor: x.actor }], data: { kind: 'identity', label: 'Identity', name: short(x.actor), full: x.actor, hot: true, detail: idDetail(x), sub: `${x.max_severity === 'critical' ? 'Critical' : 'High'} · ${n(x.findings)} findings · ${n(x.events)} events` } })),
    res.map((x) => ({ id: x.key, type: 'blast', on: ['findings', { q: x.name }], data: { kind: 'resource', label: 'Named in a finding', name: x.name, hot: x.hot, detail: resDetail(x), sub: `${x.sev === 'critical' ? 'Critical' : x.sev === 'high' ? 'High' : x.sev} · ${x.fs.length} finding${x.fs.length === 1 ? '' : 's'}` } })),
  ];
  const more = [ipMap.size - ips.length, flagged.length - ids.length, resMap.size - res.length];
  const what = ['source IPs', 'identities', 'named in findings'];
  const col = ['ip', 'id', 'res'];
  cols.forEach((c, i) => more[i] > 0 && c.push({ id: `more:${i}`, type: 'more', col: col[i], data: { name: `${what[i]} · show ${Math.min(PAGE, more[i])}`, count: more[i] } }));
  const tall = Math.max(...cols.map((c) => c.length));
  const nodes = cols.flatMap((c, ci) => c.map((m, ri) => ({ ...m, position: { x: ci * COL, y: (tall - c.length) * (ROW / 2) + ri * ROW }, draggable: false, className: 'nopan' })));
  const live = new Set(nodes.map((m) => m.id));
  return { nodes, edges: edges.filter((e) => live.has(e.a) && live.has(e.b) && (shown.has(e.a) || e.a.startsWith('id:'))), tall };
}

export function BlastGraph(props) {
  return (
    <ReactFlowProvider>
      <Inner {...props} />
    </ReactFlowProvider>
  );
}

function Inner({ flagged, ipsBy, storyNet, targets, loading }) {
  const { caseId, rev, go } = useCaseNav();
  const { fitView } = useReactFlow();
  const fit = useRef(fitView);
  useEffect(() => {
    fit.current = fitView;
  });
  const [hover, setHover] = useState('');
  const [pop, setPop] = useState(null);
  const [cap, setCap] = useState(CAP);
  /* Impact fetches source IPs for the first 10 identities; fetch them here for any shown past that. */
  const extra = flagged.slice(0, cap.id).map((x) => x.actor).filter((a) => !ipsBy?.[a]);
  const more = useQuery(
    async (signal) => Object.fromEntries(await Promise.all(extra.map(async (actor) => [actor, (await fetchEventValues(caseId, 'ip', { actor }, signal))?.values ?? []]))),
    [caseId, extra.join('|'), rev],
    { enabled: extra.length > 0 },
  );
  const allIps = useMemo(() => ({ ...ipsBy, ...more.data }), [ipsBy, more.data]);
  const g = useMemo(() => build({ flagged, ipsBy: allIps, storyNet, targets, cap }), [flagged, allIps, storyNet, targets, cap]);
  /* A fixed popover would drift from its box when the page scrolls, so scrolling closes it. */
  useEffect(() => {
    if (!pop) return;
    const close = () => setPop(null);
    addEventListener('scroll', close, { capture: true, once: true });
    return () => removeEventListener('scroll', close, { capture: true });
  }, [pop]);
  const grown = cap.ip > CAP.ip || cap.id > CAP.id || cap.res > CAP.res;
  /* Re-fit only when a column grows or shrinks (fitView is not a stable reference, so it stays out of the deps). */
  const count = g.nodes.length;
  useEffect(() => {
    const t = setTimeout(() => fit.current({ padding: 0.12, minZoom: 0.3, maxZoom: 1, duration: 200 }), 60);
    return () => clearTimeout(t);
  }, [count]);
  const near = useMemo(() => {
    if (!hover) return null;
    const s = new Set([hover]);
    for (const e of g.edges) if (e.a === hover || e.b === hover) s.add(e.a).add(e.b);
    return s;
  }, [hover, g.edges]);
  const nodes = g.nodes.map((m) => ({
    ...m,
    style: near && !near.has(m.id) ? { opacity: 0.25 } : undefined,
  }));
  const edges = g.edges.map((e, i) => {
    const on = near && (e.a === hover || e.b === hover);
    const stroke = e.hot ? 'var(--t-graph-risk)' : 'var(--t-ink-3)';
    return {
      id: `e${i}`,
      source: e.a,
      target: e.b,
      type: 'default',
      markerEnd: { type: 'arrowclosed', width: 14, height: 14, color: stroke },
      /* The canvas CSS (index.css, .access-canvas) draws every line as a dash
         flowing from source to target, as the Access graph does; reduced
         motion stops it there. */
      className: on ? 'access-edge-active' : undefined,
      style: { stroke, strokeWidth: e.hot ? 2 : 1.4, opacity: near && !on ? 0.14 : 1 },
    };
  });
  if (loading) return <div className="m-4 h-[420px] animate-pulse rounded-[10px] bg-surface-2" aria-busy="true" />;
  return (
    <div className="flex flex-col overflow-hidden border-t border-line bg-inset">
      <div className="flex items-center gap-4 overflow-x-auto border-b border-line bg-surface-2 px-3 py-1.5 text-[10.5px] font-semibold tracking-[0.06em] whitespace-nowrap text-ink-3 uppercase">
        <span>Source IP</span>
        <span>→ Identity with a critical or high finding</span>
        <span>→ What its findings name</span>
        {grown && (
          <button type="button" className="ml-auto rounded-[6px] px-1.5 py-0.5 tracking-normal normal-case text-accent hover:bg-surface" onClick={() => setCap(CAP)}>
            Show fewer
          </button>
        )}
      </div>
      <div className="access-canvas" style={{ height: Math.min(1100, Math.max(380, g.tall * ROW * 0.85 + 120)) }}>
        <ReactFlow
          nodes={nodes}
          edges={edges}
          nodeTypes={nodeTypes}
          onNodeClick={(_e, m) => {
            if (!m.col) return go(...m.on);
            setHover(''); // the card goes away, so no mouseleave will clear it
            setPop(null);
            setCap((c) => ({ ...c, [m.col]: c[m.col] + PAGE }));
          }}
          onNodeMouseEnter={(e, m) => {
            /* The card is a page popover under (or over) the box, so the canvas edge never cuts it. */
            const box = e.target.closest('.react-flow__node')?.getBoundingClientRect();
            /* The app sets CSS zoom on <html>: rects come back zoomed, fixed offsets are applied unzoomed. */
            const z = parseFloat(getComputedStyle(document.documentElement).zoom) || 1;
            const x = Math.min(Math.max(box?.left + box?.width / 2, 160), innerWidth - 160) / z;
            setPop(box && m.data.detail ? { d: m.data, x, ...(innerHeight - box.bottom >= box.top ? { top: (box.bottom + 8) / z } : { bottom: (innerHeight - box.top + 8) / z }) } : null);
            setHover(m.id);
          }}
          onNodeMouseLeave={() => {
            setHover('');
            setPop(null);
          }}
          nodesDraggable={false}
          autoPanOnNodeFocus={false}
          nodesConnectable={false}
          edgesFocusable={false}
          fitView
          fitViewOptions={{ padding: 0.12, minZoom: 0.3, maxZoom: 1 }}
          minZoom={0.2}
          maxZoom={1.6}
          zoomOnScroll={false}
          zoomActivationKeyCode={['Control', 'Meta']}
          preventScrolling={false}
          nodeOrigin={[0, 0.5]}
        >
          <Background variant={BackgroundVariant.Dots} gap={22} size={1} />
          <Controls showInteractive={false} position="bottom-left" />
          {pop &&
            createPortal(
              <div className="pointer-events-none fixed z-50 -translate-x-1/2" style={{ left: pop.x, top: pop.top, bottom: pop.bottom }}>
                <Details d={pop.d} />
              </div>,
              document.body,
            )}
        </ReactFlow>
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-line bg-surface-2 px-3 py-1.5 text-[10.5px] text-ink-3">
        <Key stroke="var(--t-graph-risk)" w={2} label="Incident IP, or a critical or high finding" />
        <Key stroke="var(--t-ink-3)" w={1.4} label="Another IP the identity used" />
        <span>Each line is one fact: calls from that IP (events), or a finding naming both. Lines are not a proven path from IP to resource. Hover a box for its details; click to open it.</span>
      </div>
    </div>
  );
}

/* The hover card: what the box is, in the rows' own fields. */
function Details({ d }) {
  const { rows, lists } = d.detail;
  const shown = lists.length > 1 ? 3 : 4;
  return (
    <div className="w-[300px] rounded-[10px] border border-line bg-surface p-3 text-[12px] shadow-[var(--t-shadow-md)]">
      <p className="text-[10.5px] font-semibold tracking-[0.06em] text-ink-3 uppercase">{d.label}</p>
      <p className="mt-0.5 font-mono text-[12.5px] font-semibold break-all text-ink">{d.full ?? d.name}</p>
      <dl className="mt-2 grid grid-cols-[max-content_minmax(0,1fr)] gap-x-3 gap-y-1">
        {rows.map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="text-ink-3">{k}</dt>
            <dd className={cn('min-w-0 break-words text-ink', (v === 'critical' || v === 'high' || v === 'Yes') && 'font-semibold text-sev-critical-ink')}>{v === 'critical' ? 'Critical' : v === 'high' ? 'High' : v}</dd>
          </div>
        ))}
      </dl>
      {lists.map(
        ([head, list]) =>
          list.length > 0 && (
            <div key={head}>
              <p className="mt-2.5 border-t border-line pt-2 text-[11px] font-semibold text-ink-2">
                {head} <span className="font-normal text-ink-3">{list.length}</span>
              </p>
              <ul className="mt-1 flex flex-col gap-0.5 text-ink-2">
                {list.slice(0, shown).map((t) => (
                  <li key={t} className="truncate">
                    {t}
                  </li>
                ))}
                {list.length > shown && <li className="text-ink-3">+{list.length - shown} more</li>}
              </ul>
            </div>
          ),
      )}
      <p className="mt-2 text-[10.5px] text-ink-3">Click the box to open it.</p>
    </div>
  );
}

function Key({ stroke, w, label }) {
  return (
    <span className="flex shrink-0 items-center gap-1.5">
      <svg aria-hidden="true" width="20" height="6" viewBox="0 0 20 6">
        <line x1="0" y1="3" x2="20" y2="3" stroke={stroke} strokeWidth={w} strokeDasharray="8 6" strokeLinecap="round" />
      </svg>
      {label}
    </span>
  );
}
