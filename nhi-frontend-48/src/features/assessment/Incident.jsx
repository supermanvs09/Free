import { useEffect, useMemo, useRef, useState } from 'react';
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
 *
 * Layout follows what incident consoles converge on (Sumo Logic's signal
 * strip, Datadog's threat timeline, Defender's attack story): one activity
 * strip with the steps marked on it, and the same steps as a numbered list.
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

/* The incidents exactly as awsca_stories stores them: each story's own steps
   (its timeline, guide §6.4), one group per story, tagged A1, A2, ... Critical
   and high findings that no story holds follow in their own group, untagged:
   the analysis did not link them to an incident, so the page does not either. */
const PER_GROUP = 5;
function useSteps(a, findings) {
  return useMemo(() => {
    const byId = new Map((findings ?? []).map((f) => [String(f.id), f]));
    const groups = [];
    const seen = new Set();
    a.stories.forEach((st, si) => {
      const letter = String.fromCharCode(65 + (si % 26));
      const items = (st.steps ?? []).map((step, gi) => {
        seen.add(String(step.finding_id));
        return { key: `s${st.id}-${gi}`, time: step.time, sev: step.severity ?? st.severity, title: step.title, summary: step.summary, tactic: step.tactic, fid: step.finding_id, f: byId.get(String(step.finding_id)), tag: `${letter}${gi + 1}`, gi };
      });
      if (items.length) groups.push({ key: `s${st.id}`, letter, story: st, items });
    });
    const loose = (findings ?? [])
      .filter((f) => isThreat(f) && f.first && !seen.has(String(f.id)))
      .sort((x, y) => x.first.localeCompare(y.first))
      .map((f, gi) => ({ key: `f${f.id}`, time: f.first, sev: f.severity, title: f.title, summary: f.summary, tactic: f.tactic, fid: f.id, f, tag: null, gi }));
    if (loose.length) groups.push({ key: 'loose', letter: null, story: null, items: loose });
    let k = 0;
    for (const g of groups) for (const i of g.items) i.k = k++;
    return { groups, flat: groups.flatMap((g) => g.items) };
  }, [a.stories, findings]);
}

/* ── Attack timeline: activity strip + numbered steps ─────────────────── */
export function AttackTimeline({ a, s, findings }) {
  const { caseId, go, openFinding, rev } = useCaseNav();
  const { groups, flat: steps } = useSteps(a, findings);
  const storyIps = useMemo(() => [...new Set(a.stories.flatMap((st) => st.ips.map(ipOf)))].slice(0, 4), [a.stories]);
  const actors = useMemo(() => [...new Set((findings ?? []).filter(isThreat).map((f) => f.actor).filter(Boolean))].slice(0, 4), [findings]);

  const all = [Date.parse(s.first), Date.parse(s.last)];
  /* The attack window: the incidents' own first and last times (awsca_stories);
     without an incident, the critical and high findings' first and last. */
  const attack = useMemo(() => {
    const times = (a.stories.length ? a.stories.flatMap((st) => [st.first, st.last]) : steps.flatMap((i) => [i.f?.first, i.f?.last])).filter(Boolean).map(Date.parse);
    if (!times.length) return null;
    return [Math.min(...times), Math.max(...times)];
  }, [steps, a.stories]);
  const [mode, setMode] = useState('attack');
  const pad = attack ? Math.max((attack[1] - attack[0]) * 0.08, 2 * HOUR) : 0;
  const [t0, t1] = mode === 'attack' && attack ? [Math.max(all[0], attack[0] - pad), Math.min(all[1], attack[1] + pad)] : all;
  const span = Math.max(t1 - t0, HOUR);
  /* Hour buckets up to eight days (the values list stops at 200 rows); day buckets beyond. */
  const unit = span <= 8 * DAY ? HOUR : DAY;
  const per = unit === HOUR ? 'hour' : 'day';
  /* Highlighted: events from the IPs the incidents list (awsca_stories.ips); with no incident, events of the identities with critical or high findings. */
  const hiBy = storyIps.length ? storyIps.map((ip) => ({ ip })) : actors.map((actor) => ({ actor }));
  const hiLabel = storyIps.length ? `the ${storyIps.length === 1 ? 'IP' : `${storyIps.length} IPs`} the incidents list` : 'by the flagged identities';
  const vol = useQuery(
    async (signal) => {
      const field = unit === HOUR ? 'hour' : 'day';
      const range = { from: iso(Math.floor(t0 / unit) * unit), to: iso(t1) };
      const [total, ...his] = await Promise.all([fetchEventValues(caseId, field, range, signal), ...hiBy.map((f) => fetchEventValues(caseId, field, { ...f, ...range }, signal))]);
      const key = (v) => Date.parse(field === 'hour' ? `${v}:00:00Z` : `${v}T00:00:00Z`);
      const map = new Map();
      for (const v of total?.values ?? []) map.set(key(v.value), { t: key(v.value), n: v.count, hi: 0 });
      for (const h of his)
        for (const v of h?.values ?? []) {
          const b = map.get(key(v.value));
          if (b) b.hi += v.count;
        }
      return [...map.values()].sort((x, y) => x.t - y.t);
    },
    [caseId, unit, t0, t1, hiBy.map((f) => f.ip ?? f.actor).join('|'), rev],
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
  const strip = useRef(null);
  const [stripW, setStripW] = useState(800);
  useEffect(() => {
    const el = strip.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(() => setStripW(el.offsetWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  /* Step markers on the strip: steps closer than NEAR (% of the axis) share one marker. */
  /* Markers closer than ~40px share one, whatever the chart's width. */
  const NEAR = (40 / Math.max(stripW, 200)) * 100;
  const marks = [];
  [...steps].sort((p, q) => p.time.localeCompare(q.time)).forEach((i) => {
    const k = i.k;
    const t = Date.parse(i.time);
    if (t < t0 || t > t1) return;
    const left = x(t);
    const prev = marks.at(-1);
    if (prev && left - prev.left < NEAR) {
      prev.idx.push(k);
      if (RANK[i.sev] > RANK[prev.sev]) prev.sev = i.sev;
    } else marks.push({ left, idx: [k], sev: i.sev });
  });
  const [sel, setSel] = useState(null);
  const [allSteps, setAllSteps] = useState(false);
  const pick = (idx) => {
    setSel(idx);
    if (idx.some((k) => steps[k].gi >= PER_GROUP)) setAllSteps(true);
    requestAnimationFrame(() => document.getElementById(`step-${idx[0]}`)?.scrollIntoView({ block: 'center', behavior: 'smooth' }));
  };
  const hidden = steps.filter((i) => i.gi >= PER_GROUP).length;
  const has = steps.length > 0;

  return (
    <Panel flush className="flex flex-col">
      <div className="px-4 pt-4 sm:px-5">
        <PanelHeader
          title={has ? 'Incident timeline' : 'Events over time'}
          subtitle={has ? `Each incident's steps as the analysis recorded them, over the account's activity per ${per} (UTC).` : `Events per ${per} (UTC). Click a bar for its events.`}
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
        <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-[12px] text-ink-2">
          {hiBy.length > 0 && (
            <span className="flex items-center gap-1.5">
              <span aria-hidden="true" className="size-2.5 shrink-0 rounded-[2px] bg-sev-critical" />
              <span>
                From incident IPs <span className="text-ink-3">({hiLabel}{hiTotal > 0 ? `, ${n(hiTotal)} events` : ''})</span>
              </span>
            </span>
          )}
          <span className="flex items-center gap-1.5">
            <span aria-hidden="true" className="size-2.5 rounded-[2px] bg-aws-chart/40" /> {hiBy.length ? 'Other activity' : 'Events'}
          </span>
          {has && (
            <span className="flex items-center gap-1.5">
              <span aria-hidden="true" className="grid h-4 place-items-center rounded-full bg-sev-high px-1 text-[9px] font-bold text-white">A1</span> Incident step (A1 = incident A, step 1), as in the list below
            </span>
          )}
        </div>

        {/* Strip: y labels | bars, step markers, axis */}
        <div className="mt-3 grid grid-cols-[40px_minmax(0,1fr)] gap-x-2">
          <div className="flex h-32 flex-col justify-between text-right font-mono text-[10.5px] text-ink-3">
            <span>{n(peak)}</span>
            <span>0</span>
          </div>
          <div ref={strip} className="relative h-32 border-b border-line" onMouseMove={hoverAt} onMouseLeave={() => setHover(null)}>
            <div aria-hidden="true" className="absolute inset-x-0 top-0 border-t border-dashed border-line" />
            {mode === 'all' && attack && (
              <div aria-hidden="true" className="absolute inset-y-0 border-x border-dashed border-sev-critical/40 bg-sev-critical/5" style={{ left: `${x(attack[0])}%`, width: `${Math.max(0.4, x(attack[1]) - x(attack[0]))}%` }}>
                <span className="absolute -top-0.5 left-1 text-[10px] font-semibold whitespace-nowrap text-sev-critical-ink">Attack window</span>
              </div>
            )}
            {vol.status === 'loading' && !vol.data && <div className="absolute inset-0 animate-pulse rounded-[6px] bg-surface-2" />}
            {buckets.map((b) => (
              <button
                key={b.t}
                type="button"
                aria-label={`${tickLabel(b.t, unit)}: ${n(b.n)} events${hiBy.length ? `, ${n(b.hi)} from incident IPs` : ''}. Open these events.`}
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
              <div className="pointer-events-none absolute top-1 z-10 -translate-x-1/2" style={{ left: `${Math.min(88, Math.max(12, hover.left))}%` }}>
                <div className="rounded-[8px] border border-line bg-surface px-2.5 py-1.5 text-[11.5px] whitespace-nowrap shadow-lg">
                  <p className="font-mono font-semibold text-ink">{tickLabel(hover.t, unit)} UTC</p>
                  <p className="text-ink-2 tabular-nums">{n(hover.n)} events</p>
                  {hiBy.length > 0 && <p className="text-sev-critical-ink tabular-nums">{n(hover.hi)} from incident IPs</p>}
                  <p className="text-ink-3">Click to open them</p>
                </div>
              </div>
            )}
          </div>
          {has && (
            <>
              <span className="self-center text-right text-[10.5px] text-ink-3">Steps</span>
              <div className="relative h-8 border-b border-line/60">
                {marks.map((m) => {
                  const tags = m.idx.map((k) => steps[k].tag ?? '•');
                  const label = tags.length === 1 ? tags[0] : tags[0][0] === tags.at(-1)[0] && tags[0] !== '•' ? `${tags[0]}–${tags.at(-1).slice(1)}` : `${tags[0]} +${tags.length - 1}`;
                  const on = sel && sel[0] === m.idx[0];
                  return (
                    <button
                      key={m.idx[0]}
                      type="button"
                      onClick={() => pick(m.idx)}
                      title={m.idx.map((k) => `${steps[k].tag ?? '•'} ${steps[k].title} (${ts(steps[k].time)} UTC)`).join('\n')}
                      aria-label={`Step${m.idx.length > 1 ? 's' : ''} ${label}: ${m.idx.map((k) => steps[k].title).join(', ')}`}
                      className={cn('absolute top-1/2 h-[18px] min-w-[18px] -translate-x-1/2 -translate-y-1/2 rounded-full px-1 text-[10px] leading-[18px] font-bold text-white tabular-nums ring-2 ring-surface transition-transform hover:scale-110', FILL[m.sev] ?? FILL.info, on && 'outline-2 outline-offset-1 outline-aws-link')}
                      style={{ left: `${m.left}%` }}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            </>
          )}
          <span />
          <div className="relative mt-1 h-4 font-mono text-[10.5px] text-ink-3">
            {tk.map((t, i) => (
              <span key={t} className={cn('absolute -translate-x-1/2 whitespace-nowrap', i % 2 === 1 && 'max-sm:hidden')} style={{ left: `${x(t)}%` }}>
                {tickLabel(t, step)}
              </span>
            ))}
          </div>
        </div>
      </div>

      {has && (
        <>
          <div className="mt-3 flex flex-col border-t border-line">
            {groups.map((g) => {
              const items = allSteps ? g.items : g.items.slice(0, PER_GROUP);
              return (
                <section key={g.key} aria-label={g.story ? `Incident ${g.letter}: ${g.story.title}` : 'Findings not linked to an incident'} className="border-b border-line/70 px-2 pt-3 pb-2 last:border-b-0 sm:px-3">
                  <header className="flex flex-wrap items-center gap-x-2 gap-y-1 px-2 pb-1.5">
                    {g.story ? (
                      <>
                        <span className="grid h-5 min-w-5 place-items-center rounded-[5px] bg-ink px-1 text-[11px] font-bold text-surface">{g.letter}</span>
                        <button type="button" onClick={() => go('stories')} className="text-left text-[13px] font-semibold text-ink hover:text-aws-link hover:underline">
                          {g.story.title}
                        </button>
                        <SevTag value={g.story.severity} />
                        {g.story.label && <span className="text-[11px] text-ink-3" title="How sure the analysis is that these steps belong to one incident">{g.story.label}</span>}
                        <span className="font-mono text-[11px] text-ink-3">
                          {ts(g.story.first)} → {ts(g.story.last)} UTC
                        </span>
                      </>
                    ) : (
                      <>
                        <span className="text-[13px] font-semibold text-ink">Not linked to an incident</span>
                        <span className="text-[11.5px] text-ink-3">Critical and high findings the analysis did not join to any incident.</span>
                      </>
                    )}
                  </header>
                  <ol className="flex flex-col">
                    {items.map((i, n2) => {
                      const last = n2 === items.length - 1;
                      return (
                        <li key={i.key} id={`step-${i.k}`} className="scroll-mt-24">
                          <button type="button" onClick={() => openFinding(i.fid)} className={cn('group grid w-full grid-cols-[88px_26px_minmax(0,1fr)] gap-x-2.5 rounded-[8px] px-2 py-2 text-left hover:bg-surface-2', sel?.includes(i.k) && 'bg-aws-select')}>
                            <span className="pt-0.5 font-mono text-[11px] leading-tight text-ink-3">
                              {i.time.slice(5, 10)}
                              <br />
                              {i.time.slice(11, 16)}
                            </span>
                            <span aria-hidden="true" className={cn('relative flex justify-center', !last && 'after:absolute after:top-6 after:-bottom-4 after:w-px after:bg-line')}>
                              <span className={cn('grid h-[22px] min-w-[22px] place-items-center rounded-full px-1 text-[10px] font-bold text-white tabular-nums', FILL[i.sev] ?? FILL.info)}>{i.tag ?? '•'}</span>
                            </span>
                            <span className="min-w-0">
                              <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                                <span className="text-[13px] font-semibold text-ink group-hover:text-aws-link">{i.title}</span>
                                <SevTag value={i.sev} />
                                {i.tactic && <span className="rounded-full border border-line px-1.5 text-[10.5px] text-ink-3">{i.tactic}</span>}
                              </span>
                              {i.summary && <span className="mt-0.5 block text-[12.5px] leading-snug text-ink-2">{i.summary}</span>}
                              {(i.f?.actor || i.f?.target) && (
                                <span className="mt-1 block truncate text-[11px] text-ink-3">
                                  {i.f?.actor && (
                                    <>
                                      Identity <span className="font-mono text-ink-2">{short(i.f.actor)}</span>
                                    </>
                                  )}
                                  {i.f?.target && (
                                    <>
                                      {i.f?.actor && ' · '}About <span className="font-mono text-ink-2">{i.f.target}</span>
                                    </>
                                  )}
                                </span>
                              )}
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ol>
                  {!allSteps && g.items.length > PER_GROUP && <p className="px-2 text-[11.5px] text-ink-3">+{g.items.length - PER_GROUP} more in this {g.story ? 'incident' : 'group'}</p>}
                </section>
              );
            })}
          </div>
          <div className="mt-auto flex items-center justify-between gap-2 border-t border-line px-4 py-2.5 sm:px-5">
            {hidden > 0 || allSteps ? (
              <Button size="sm" variant="ghost" icon={ChevronDown} onClick={() => setAllSteps((v) => !v)}>
                {allSteps ? 'Show fewer' : `Show all ${steps.length} steps`}
              </Button>
            ) : (
              <span className="text-[11.5px] text-ink-3">
                {steps.length} step{steps.length === 1 ? '' : 's'}
              </span>
            )}
            {a.stories.length > 0 && (
              <Button size="sm" variant="ghost" icon={ArrowRight} onClick={() => go('stories')}>
                Incidents in detail
              </Button>
            )}
          </div>
        </>
      )}
    </Panel>
  );
}

/* ── Respond: remediation the findings give, and what to block ────────── */
export function Respond({ findings }) {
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
  const loading = q.status === 'loading' && !q.data;
  return (
    <div className="flex flex-col gap-4">
      <Panel flush className="flex flex-col">
        <div className="px-4 pt-4">
          <PanelHeader title="Respond now" subtitle="What the critical and high findings say to do, most severe first." />
        </div>
        {loading ? (
          <div className="m-4 h-40 animate-pulse rounded-[8px] bg-surface-2" aria-busy="true" />
        ) : (
          <>
            <ol className="mt-2 flex flex-col px-2 pb-2">
              {sorted(steps)
                .slice(0, allSteps ? undefined : 5)
                .map((e, i) => (
                  <li key={e.k}>
                    <button type="button" onClick={() => openFinding(e.fs[0].id)} title={`From: ${e.fs.map((f) => f.title).join('; ')}`} className="group flex w-full gap-2.5 rounded-[8px] px-2 py-2 text-left hover:bg-surface-2">
                      <span className={cn('grid size-5 shrink-0 place-items-center rounded-full text-[10.5px] font-bold text-white', FILL[e.sev])}>{i + 1}</span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-[12.5px] leading-snug text-ink">{e.k}</span>
                        <span className="mt-0.5 block truncate text-[11px] text-ink-3 group-hover:text-aws-link">Why: {e.fs[0].title}</span>
                      </span>
                    </button>
                  </li>
                ))}
              {!steps.size && <li className="px-2 py-3 text-[12px] text-ink-3">The findings give no remediation text.</li>}
            </ol>
            {(steps.size > 5 || threat.length > ids.length) && (
              <div className="flex flex-col gap-1 border-t border-line px-4 py-2">
                {steps.size > 5 && (
                  <Button size="sm" variant="ghost" icon={ChevronDown} onClick={() => setAllSteps((v) => !v)} className="self-start">
                    {allSteps ? 'Show fewer' : `Show all ${steps.size} actions`}
                  </Button>
                )}
                {threat.length > ids.length && <p className="text-[11.5px] text-ink-3">From the {ids.length} most severe of {n(threat.length)} critical and high findings.</p>}
              </div>
            )}
          </>
        )}
      </Panel>
      {!loading && (keys.size > 0 || sessions.size > 0 || ips.size > 0) && (
        <Panel flush>
          <div className="px-4 pt-4">
            <PanelHeader title="Indicators to block" subtitle="Keys, sessions and IPs the findings name. Click one for its events." />
          </div>
          <div className="mt-2 flex flex-col divide-y divide-line border-t border-line">
            <Named title="Access keys" items={sorted(keys)} onOpen={(k) => go('events', { key: k })} />
            <Named title="Sessions" items={sorted(sessions)} onOpen={(k) => go('events', { session: k })} />
            <Named title="Source IPs" items={sorted(ips)} onOpen={(k) => go('events', { ip: k })} />
          </div>
        </Panel>
      )}
    </div>
  );
}

function Named({ title, items, onOpen }) {
  if (!items.length) return null;
  return (
    <div className="min-w-0 px-4 py-3">
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <h3 className="text-[12px] font-semibold text-ink-2">
          {title} <span className="font-normal text-ink-3">{items.length}</span>
        </h3>
        <CopyButton value={items.map((e) => e.k).join('\n')} size="sm" label={`Copy all ${title.toLowerCase()}`} />
      </div>
      <ul className="flex flex-col gap-1">
        {items.slice(0, 6).map((e) => (
          <li key={e.k} className="flex min-w-0 items-center gap-1.5">
            <span aria-hidden="true" className={cn('size-1.5 shrink-0 rounded-full', sevOf(e.sev).bar)} />
            <button type="button" onClick={() => onOpen(e.k)} title={`${e.fs.length} finding${e.fs.length === 1 ? '' : 's'} · ${[...e.actors].join(', ')}`} className="min-w-0 flex-1 truncate text-left font-mono text-[12px] text-ink hover:text-aws-link">
              {e.k}
            </button>
            <CopyButton value={e.k} size="sm" label={`Copy ${e.k}`} />
          </li>
        ))}
      </ul>
      {items.length > 6 && <p className="mt-1 text-[11.5px] text-ink-3">+{n(items.length - 6)} more in the findings</p>}
    </div>
  );
}
