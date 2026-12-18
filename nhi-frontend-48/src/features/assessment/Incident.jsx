import { useMemo, useState } from 'react';
import { ArrowRight, ChevronDown } from 'lucide-react';
import { fetchEventValues, fetchFinding } from '../../lib/api/assessment';
import { useQuery } from '../../lib/hooks';
import { Button } from '../../ui/Button';
import { CopyButton } from '../../ui/Copyable';
import { Panel, PanelHeader } from '../../ui/Panel';
import { cn } from '../../ui/cn';
import { SevTag, n, sevOf, short, ts, useCaseNav } from './caseKit';

/*
 * The incident, read in time order. Every value comes from the case's rows:
 * event counts per hour/day (events table), findings and their first/last
 * times, story steps, and the keys, sessions, IPs and remediation text the
 * findings carry. The page only counts, sorts and draws them.
 */
const RANK = { critical: 4, high: 3, medium: 2, low: 1, info: 0 };
const FILL = { critical: 'bg-sev-critical', high: 'bg-sev-high', medium: 'bg-sev-medium', low: 'bg-sev-low', info: 'bg-line-strong' };
const HOUR = 3600000;
const DAY = 24 * HOUR;
const isThreat = (f) => f.severity === 'critical' || f.severity === 'high';
const iso = (ms) => new Date(ms).toISOString().slice(0, 19) + 'Z';
const ipOf = (x) => (typeof x === 'string' ? x : x?.ip);

/* Tick step: the smallest that keeps about six labels on the axis. */
const STEPS = [HOUR, 3 * HOUR, 6 * HOUR, 12 * HOUR, DAY, 2 * DAY, 7 * DAY, 14 * DAY, 30 * DAY];
function ticks(t0, t1) {
  const step = STEPS.find((s) => (t1 - t0) / s <= 6) ?? STEPS.at(-1);
  const out = [];
  for (let t = Math.ceil(t0 / step) * step; t <= t1; t += step) out.push(t);
  return { step, out };
}
const tickLabel = (t, step) => {
  const s = iso(t);
  return step < DAY ? `${s.slice(5, 10)} ${s.slice(11, 16)}` : s.slice(5, 10);
};

/* ── Incident timeline: event volume and findings on one time axis ────── */
export function IncidentTimeline({ a, s, findings }) {
  const { caseId, go, openFinding, rev } = useCaseNav();
  const threat = useMemo(() => (findings ?? []).filter(isThreat), [findings]);
  const storyIps = useMemo(() => [...new Set(a.stories.flatMap((st) => st.ips.map(ipOf)))].slice(0, 4), [a.stories]);
  const lanes = useMemo(() => {
    const flagged = new Set(threat.map((f) => f.actor).filter(Boolean));
    const by = {};
    for (const f of findings ?? []) {
      if (!flagged.has(f.actor) || !f.first || RANK[f.severity] < 2) continue;
      const l = (by[f.actor] ??= { actor: f.actor, sev: 'info', fs: [] });
      if (RANK[f.severity] > RANK[l.sev]) l.sev = f.severity;
      l.fs.push(f);
    }
    return Object.values(by)
      .sort((x, y) => RANK[y.sev] - RANK[x.sev] || Math.min(...x.fs.map((f) => Date.parse(f.first))) - Math.min(...y.fs.map((f) => Date.parse(f.first))))
  }, [findings, threat]);
  const LANES = 6;

  const all = [Date.parse(s.first), Date.parse(s.last)];
  const attack = useMemo(() => {
    const times = [...threat.flatMap((f) => [f.first, f.last ?? f.first]), ...a.stories.flatMap((st) => [st.first, st.last])].filter(Boolean).map(Date.parse);
    if (!times.length) return null;
    const t0 = Math.min(...times);
    const t1 = Math.max(...times);
    const pad = Math.max((t1 - t0) * 0.08, 2 * HOUR);
    return [Math.max(all[0], t0 - pad), Math.min(all[1], t1 + pad)];
  }, [threat, a.stories, all[0], all[1]]); // eslint-disable-line react-hooks/exhaustive-deps
  const [mode, setMode] = useState('attack');
  const [t0, t1] = mode === 'attack' && attack ? attack : all;
  const span = Math.max(t1 - t0, HOUR);
  /* Hour buckets up to eight days (the values list stops at 200 rows); day buckets beyond. */
  const unit = span <= 8 * DAY ? HOUR : DAY;
  const field = unit === HOUR ? 'hour' : 'day';
  /* Highlight: events from attack story IPs; without a story, events of the flagged identities. */
  const hiBy = storyIps.length ? storyIps.map((ip) => ({ ip })) : lanes.slice(0, 4).map((l) => ({ actor: l.actor }));
  const hiLabel = storyIps.length ? 'from attack story IPs' : 'by the flagged identities';
  const vol = useQuery(
    async (signal) => {
      const range = { from: iso(Math.floor(t0 / unit) * unit), to: iso(t1) };
      const [total, ...his] = await Promise.all([fetchEventValues(caseId, field, range, signal), ...hiBy.map((f) => fetchEventValues(caseId, field, { ...f, ...range }, signal))]);
      const key = (v) => Date.parse(field === 'hour' ? `${v}:00:00Z` : `${v}T00:00:00Z`);
      const map = new Map();
      for (const v of total?.values ?? []) map.set(key(v.value), { t: key(v.value), n: v.count, hi: 0 });
      for (const h of his) for (const v of h?.values ?? []) { const b = map.get(key(v.value)); if (b) b.hi += v.count; }
      return [...map.values()].sort((x, y) => x.t - y.t);
    },
    [caseId, field, t0, t1, hiBy.map((f) => f.ip ?? f.actor).join('|'), rev],
  );
  const buckets = vol.data ?? [];
  const peak = Math.max(1, ...buckets.map((b) => b.n));
  const x = (t) => ((t - t0) / span) * 100;
  const w = (unit / span) * 100;
  const { step, out: tk } = ticks(t0, t1);
  const [hover, setHover] = useState(null);
  const hoverAt = (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    const t = t0 + ((e.clientX - r.left) / r.width) * span;
    const b = buckets.find((q) => t >= q.t && t < q.t + unit);
    setHover(b ? { ...b, left: x(b.t + unit / 2) } : null);
  };
  const hiTotal = buckets.reduce((sum, b) => sum + b.hi, 0);
  return (
    <Panel>
      <PanelHeader
        prominence="quiet"
        title={hiBy.length ? 'Incident timeline' : 'Events over time'}
        subtitle={
          hiBy.length
            ? `Events per ${unit === HOUR ? 'hour' : 'day'} (UTC); red is events ${hiLabel}. Below, each flagged identity's findings on the same axis. Click a bar for its events.`
            : `Events per ${unit === HOUR ? 'hour' : 'day'} (UTC). Click a bar for its events.`
        }
        actions={
          attack && (
            <div role="tablist" aria-label="Time range" className="flex rounded-[8px] border border-line bg-surface-2 p-0.5 text-[12px]">
              {[
                ['attack', 'Attack window'],
                ['all', 'All logs'],
              ].map(([k, label]) => (
                <button key={k} type="button" role="tab" aria-selected={mode === k} onClick={() => setMode(k)} className={cn('rounded-[6px] px-2.5 py-1 font-medium', mode === k ? 'bg-surface text-ink shadow-[var(--t-shadow-sm)]' : 'text-ink-3 hover:text-ink')}>
                  {label}
                </button>
              ))}
            </div>
          )
        }
      />
      <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-[11.5px] text-ink-3">
        <span className="flex items-center gap-1.5">
          <span aria-hidden="true" className="size-2 rounded-[2px] bg-aws-chart/45" /> All events
        </span>
        {hiBy.length > 0 && (
          <span className="flex items-center gap-1.5">
            <span aria-hidden="true" className="size-2 rounded-[2px] bg-sev-critical" /> Events {hiLabel}
            {hiTotal > 0 && <b className="font-semibold text-ink tabular-nums">{n(hiTotal)}</b>}
          </span>
        )}
        {lanes.length > 0 && (
          <span className="flex items-center gap-1.5">
            <span aria-hidden="true" className="size-2 rotate-45 rounded-[1px] bg-sev-high" /> Finding (click to open)
          </span>
        )}
      </div>

      <div className="mt-3 grid grid-cols-[88px_minmax(0,1fr)] gap-x-3 sm:grid-cols-[150px_minmax(0,1fr)]">
        {/* Volume */}
        <div className="flex flex-col justify-between py-0.5 text-right font-mono text-[10.5px] text-ink-3">
          <span>{n(peak)}</span>
          <span>0</span>
        </div>
        <div className="relative h-36 border-b border-line" onMouseMove={hoverAt} onMouseLeave={() => setHover(null)}>
          <div aria-hidden="true" className="absolute inset-x-0 top-0 border-t border-dashed border-line" />
          <div aria-hidden="true" className="absolute inset-x-0 top-1/2 border-t border-dashed border-line/70" />
          {vol.status === 'loading' && !vol.data && <div className="absolute inset-0 animate-pulse rounded-[6px] bg-surface-2" />}
          {buckets.map((b) => (
            <button
              key={b.t}
              type="button"
              aria-label={`${tickLabel(b.t, unit)}: ${n(b.n)} events${hiBy.length ? `, ${n(b.hi)} ${hiLabel}` : ''}`}
              onClick={() => go('events', { from: iso(b.t), to: iso(b.t + unit - 1000) })}
              className="absolute bottom-0 flex flex-col justify-end px-[0.5px]"
              style={{ left: `${x(b.t)}%`, width: `${w}%`, height: '100%' }}
            >
              <span className={cn('relative block w-full rounded-t-[2px]', hover?.t === b.t ? 'bg-aws-chart/70' : 'bg-aws-chart/40')} style={{ height: `${Math.max(1.5, (b.n / peak) * 100)}%` }}>
                {b.hi > 0 && <span className="absolute inset-x-0 bottom-0 block rounded-t-[2px] bg-sev-critical" style={{ height: `${(b.hi / b.n) * 100}%`, minHeight: 2 }} />}
              </span>
            </button>
          ))}
          {hover && (
            <div className="pointer-events-none absolute top-0 z-10 -translate-x-1/2" style={{ left: `${Math.min(88, Math.max(12, hover.left))}%` }}>
              <div className="rounded-[8px] border border-line bg-surface px-2.5 py-1.5 text-[11.5px] whitespace-nowrap shadow-lg">
                <p className="font-mono font-semibold text-ink">{tickLabel(hover.t, unit)} UTC</p>
                <p className="text-ink-2 tabular-nums">{n(hover.n)} events</p>
                {hover.hi > 0 && <p className="text-sev-critical-ink tabular-nums">{n(hover.hi)} {hiLabel}</p>}
              </div>
            </div>
          )}
        </div>

        {/* One lane per identity with a critical or high finding */}
        {lanes.slice(0, LANES).map((l) => (
          <Lane key={l.actor} l={l} x={x} t0={t0} t1={t1} openFinding={openFinding} go={go} />
        ))}
        {lanes.length > LANES && (
          <>
            <span />
            <button type="button" onClick={() => go('identities')} className="justify-self-start py-1.5 text-[11.5px] font-medium text-aws-link hover:underline">
              +{n(lanes.length - LANES)} more flagged identities in Identities
            </button>
          </>
        )}

        {/* Axis */}
        <span />
        <div className="relative mt-1 h-4 font-mono text-[10.5px] text-ink-3">
          {tk.map((t, i) => (
            <span key={t} className={cn('absolute -translate-x-1/2 whitespace-nowrap', i % 2 === 1 && 'max-sm:hidden')} style={{ left: `${x(t)}%` }}>
              {tickLabel(t, step)}
            </span>
          ))}
        </div>
      </div>
    </Panel>
  );
}

/* Points closer than this (% of the axis) share one marker. */
const NEAR = 1.6;
function Lane({ l, x, t0, t1, openFinding, go }) {
  const [open, setOpen] = useState(null);
  const marks = [];
  for (const f of [...l.fs].sort((p, q) => p.first.localeCompare(q.first))) {
    const a = Math.max(Date.parse(f.first), t0);
    const b = Math.min(Date.parse(f.last ?? f.first), t1);
    if (b < t0 || a > t1) continue;
    const left = x(a);
    const width = x(b) - left;
    const prev = marks.at(-1);
    if (width < NEAR && prev?.point && left - prev.left < NEAR) {
      prev.fs.push(f);
      if (RANK[f.severity] > RANK[prev.sev]) prev.sev = f.severity;
    } else marks.push({ key: f.id, left, width, point: width < NEAR, sev: f.severity, fs: [f] });
  }
  const label = (f) => `${sevOf(f.severity).label}: ${f.title}\n${ts(f.first)} → ${ts(f.last ?? f.first)} UTC`;
  return (
    <>
      <button type="button" onClick={() => go('events', { actor: l.actor })} title={`Open the events of ${l.actor}`} className="flex min-w-0 items-center gap-1.5 border-b border-line/60 py-2 text-left hover:text-aws-link">
        <span aria-hidden="true" className={cn('size-1.5 shrink-0 rounded-full', FILL[l.sev])} />
        <span className="truncate font-mono text-[11.5px] text-ink-2">{short(l.actor)}</span>
      </button>
      <div className="relative border-b border-line/60" onMouseLeave={() => setOpen(null)}>
        {marks.map((m) => {
          const many = m.fs.length > 1;
          const tip = m.fs.map(label).join('\n\n');
          const onClick = () => (many ? setOpen((k) => (k === m.key ? null : m.key)) : openFinding(m.fs[0].id));
          return (
            <span key={m.key}>
              {m.point ? (
                <button type="button" onClick={onClick} title={tip} aria-label={many ? `${m.fs.length} findings: ${m.fs.map((f) => f.title).join(', ')}` : label(m.fs[0])} aria-expanded={many ? open === m.key : undefined} className="absolute top-1/2 grid -translate-x-1/2 -translate-y-1/2 place-items-center" style={{ left: `${m.left}%` }}>
                  <span className={cn('size-2.5 rotate-45 rounded-[2px] ring-2 ring-surface transition-transform hover:scale-125', many && 'size-3', FILL[m.sev])} />
                  {many && <span className="absolute -top-3.5 left-2 rounded-full bg-ink px-1 text-[9.5px] leading-[13px] font-semibold text-surface tabular-nums">{m.fs.length}</span>}
                </button>
              ) : (
                <button type="button" onClick={onClick} title={tip} aria-label={label(m.fs[0])} className={cn('absolute top-1/2 h-2 -translate-y-1/2 rounded-full ring-2 ring-surface hover:h-3', FILL[m.sev])} style={{ left: `${m.left}%`, width: `${m.width}%` }} />
              )}
              {open === m.key && (
                <span role="menu" className="absolute top-full z-20 mt-1 flex w-72 -translate-x-1/2 flex-col rounded-[8px] border border-line bg-surface p-1 shadow-lg" style={{ left: `${Math.min(80, Math.max(20, m.left))}%` }}>
                  {m.fs.map((f) => (
                    <button key={f.id} type="button" role="menuitem" onClick={() => openFinding(f.id)} className="flex items-start gap-2 rounded-[6px] px-2 py-1.5 text-left hover:bg-surface-2">
                      <span className="pt-0.5 font-mono text-[11px] text-ink-3">{f.first.slice(11, 16)}</span>
                      <span className="min-w-0 flex-1 text-[12px] text-ink">{f.title}</span>
                      <SevTag value={f.severity} />
                    </button>
                  ))}
                </span>
              )}
            </span>
          );
        })}
      </div>
    </>
  );
}

/* ── What happened: story steps and critical/high findings, in time order ─ */
export function WhatHappened({ a, findings }) {
  const { go, openFinding } = useCaseNav();
  const [all, setAll] = useState(false);
  const items = useMemo(() => {
    const out = [];
    const seen = new Set();
    for (const st of a.stories)
      for (const step of st.steps ?? []) {
        seen.add(String(step.finding_id));
        out.push({ key: `s${st.id}-${step.finding_id}-${step.time}`, time: step.time, sev: step.severity ?? st.severity, title: step.title, summary: step.summary, tactic: step.tactic, story: st, fid: step.finding_id, f: (findings ?? []).find((f) => String(f.id) === String(step.finding_id)) });
      }
    for (const f of findings ?? []) if (isThreat(f) && !seen.has(String(f.id))) out.push({ key: `f${f.id}`, time: f.first, sev: f.severity, title: f.title, summary: f.summary, tactic: f.tactic, fid: f.id, f });
    return out.filter((i) => i.time).sort((x, y) => x.time.localeCompare(y.time));
  }, [a.stories, findings]);
  if (!items.length) return null;
  const shown = all ? items : items.slice(0, 8);
  return (
    <Panel flush className="flex flex-col">
      <div className="px-4 pt-4">
        <PanelHeader prominence="quiet" title="What happened" subtitle="Attack story steps and critical or high findings, oldest first. Click a step to open its finding." />
      </div>
      <ol className="mt-2 flex flex-col px-2 pb-2">
        {shown.map((i, k) => {
          const d = i.time.slice(0, 10);
          const head = k === 0 || shown[k - 1].time.slice(0, 10) !== d;
          return (
            <li key={i.key}>
              {head && <p className="px-2 pt-2 pb-1 font-mono text-[11px] font-semibold text-ink-3">{d}</p>}
              <button type="button" onClick={() => openFinding(i.fid)} className="group flex w-full gap-3 rounded-[8px] px-2 py-2 text-left hover:bg-surface-2">
                <span className="w-11 shrink-0 pt-0.5 font-mono text-[11.5px] text-ink-3">{i.time.slice(11, 16)}</span>
                <span aria-hidden="true" className="relative flex w-3 shrink-0 justify-center pt-1.5">
                  <span className={cn('size-2.5 rounded-full ring-2 ring-surface', FILL[i.sev] ?? FILL.info)} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="text-[13px] font-semibold text-ink group-hover:text-aws-link">{i.title}</span>
                    <SevTag value={i.sev} />
                    {i.tactic && <span className="text-[11px] text-ink-3">{i.tactic}</span>}
                  </span>
                  {i.summary && <span className="mt-0.5 block text-[12px] leading-snug text-ink-2">{i.summary}</span>}
                  <span className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-ink-3">
                    {i.f?.actor && <span className="font-mono">{short(i.f.actor)}</span>}
                    {i.f?.target && <span className="font-mono">→ {i.f.target}</span>}
                    {i.story && <span>Story: {i.story.title}</span>}
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ol>
      <div className="mt-auto flex items-center justify-between gap-2 border-t border-line px-4 py-2.5">
        {items.length > 8 ? (
          <Button size="sm" variant="ghost" icon={ChevronDown} onClick={() => setAll((v) => !v)}>
            {all ? 'Show fewer' : `Show all ${items.length}`}
          </Button>
        ) : (
          <span className="text-[11.5px] text-ink-3">{items.length} steps</span>
        )}
        {a.stories.length > 0 && (
          <Button size="sm" variant="ghost" icon={ArrowRight} onClick={() => go('stories')}>
            Attack stories
          </Button>
        )}
      </div>
    </Panel>
  );
}

/* ── Contain: what the critical/high findings name, and their remediation ─ */
export function Contain({ findings }) {
  const { caseId, openFinding, go, rev } = useCaseNav();
  const [allSteps, setAllSteps] = useState(false);
  const threat = useMemo(() => (findings ?? []).filter(isThreat).sort((x, y) => RANK[y.severity] - RANK[x.severity]), [findings]);
  /* ponytail: one detail call per finding, capped at 15; a batch endpoint if cases carry many more. */
  const ids = threat.slice(0, 15).map((f) => f.id);
  const q = useQuery((signal) => Promise.all(ids.map((id) => fetchFinding(caseId, id, signal))), [caseId, ids.join(','), rev], { enabled: ids.length > 0 });
  if (!threat.length) return null;
  const details = q.data ?? [];
  const steps = new Map();
  const keys = new Map();
  const sessions = new Map();
  const ips = new Map();
  const put = (m, k, f) => {
    if (!k) return;
    const e = m.get(k) ?? { k, sev: f.severity, actors: new Set(), fs: [] };
    if (RANK[f.severity] > RANK[e.sev]) e.sev = f.severity;
    if (f.actor) e.actors.add(f.actor);
    e.fs.push(f);
    m.set(k, e);
  };
  for (const f of details) {
    if (!f) continue;
    const r = (f.remediation ?? '').trim();
    if (r && !/^none\.?$/i.test(r)) put(steps, r, f);
    for (const k of f.keys ?? []) put(keys, k, f);
    for (const sx of f.sessions ?? []) put(sessions, sx, f);
    for (const ip of f.ips ?? []) put(ips, ipOf(ip), f);
  }
  const sorted = (m) => [...m.values()].sort((x, y) => RANK[y.sev] - RANK[x.sev] || y.fs.length - x.fs.length);
  return (
    <Panel flush className="flex flex-col">
      <div className="px-4 pt-4">
        <PanelHeader prominence="quiet" title="Contain" subtitle="The remediation the critical and high findings give, and the keys, sessions and IPs they name." />
      </div>
      {q.status === 'loading' && !q.data ? (
        <div className="m-4 h-48 animate-pulse rounded-[8px] bg-surface-2" aria-busy="true" />
      ) : (
        <>
          <ol className="mt-2 flex flex-col px-2">
            {sorted(steps)
              .slice(0, allSteps ? undefined : 6)
              .map((e, i) => (
              <li key={e.k}>
                <button type="button" onClick={() => openFinding(e.fs[0].id)} title={`From: ${e.fs.map((f) => f.title).join('; ')}`} className="group flex w-full gap-3 rounded-[8px] px-2 py-2 text-left hover:bg-surface-2">
                  <span className={cn('grid size-5 shrink-0 place-items-center rounded-full text-[11px] font-semibold text-white', FILL[e.sev])}>{i + 1}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[12.5px] leading-snug text-ink">{e.k}</span>
                    <span className="mt-0.5 block truncate text-[11px] text-ink-3 group-hover:text-aws-link">From: {e.fs.map((f) => f.title).join(' · ')}</span>
                  </span>
                </button>
              </li>
            ))}
            {!steps.size && <li className="px-2 py-3 text-[12px] text-ink-3">The findings give no remediation text.</li>}
          </ol>
          {steps.size > 6 && (
            <div className="px-4 pb-1">
              <Button size="sm" variant="ghost" icon={ChevronDown} onClick={() => setAllSteps((v) => !v)}>
                {allSteps ? 'Show fewer' : `Show all ${steps.size} steps`}
              </Button>
            </div>
          )}
          {threat.length > ids.length && <p className="px-4 pb-2 text-[11.5px] text-ink-3">From the {ids.length} most severe of {n(threat.length)} critical and high findings.</p>}
          <div className="mt-2 grid gap-px border-t border-line bg-line sm:grid-cols-3">
            <Named title="Access keys" items={sorted(keys)} onOpen={(k) => go('events', { key: k })} />
            <Named title="Sessions" items={sorted(sessions)} onOpen={(k) => go('events', { session: k })} />
            <Named title="Source IPs" items={sorted(ips)} onOpen={(k) => go('events', { ip: k })} />
          </div>
        </>
      )}
    </Panel>
  );
}

function Named({ title, items, onOpen }) {
  return (
    <div className="min-w-0 bg-surface px-4 py-3">
      <h3 className="mb-1.5 text-[11.5px] font-semibold text-ink-2">
        {title} <span className="font-normal text-ink-3">{items.length}</span>
      </h3>
      <ul className="flex flex-col gap-1">
        {items.slice(0, 6).map((e) => (
          <li key={e.k} className="flex min-w-0 items-center gap-1.5">
            <span aria-hidden="true" className={cn('size-1.5 shrink-0 rounded-full', FILL[e.sev])} />
            <button type="button" onClick={() => onOpen(e.k)} title={`${e.fs.length} finding${e.fs.length === 1 ? '' : 's'} · ${[...e.actors].join(', ')}`} className="min-w-0 flex-1 truncate text-left font-mono text-[12px] text-ink hover:text-aws-link">
              {e.k}
            </button>
            <CopyButton value={e.k} size="sm" label={`Copy ${e.k}`} />
          </li>
        ))}
        {!items.length && <li className="text-[12px] text-ink-3">None named.</li>}
      </ul>
      {items.length > 6 && <p className="mt-1 text-[11.5px] text-ink-3">+{n(items.length - 6)} more in the findings</p>}
    </div>
  );
}
