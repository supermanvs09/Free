import { useMemo, useState } from 'react';
import { AlertOctagon, ArrowRight, ChevronDown, ChevronRight, Fingerprint, Globe2, KeyRound, Network, PencilLine, ShieldCheck, Table2, Timer } from 'lucide-react';
import { fetchEventValues } from '../../lib/api/assessment';
import { useQuery } from '../../lib/hooks';
import { Button } from '../../ui/Button';
import { Panel, PanelHeader } from '../../ui/Panel';
import { Tabs } from '../../ui/Tabs';
import { cn } from '../../ui/cn';
import { BlastGraph } from './BlastGraph';
import { SEV, SevTag, n, sevOf, short, ts, useCaseNav } from './caseKit';

/*
 * What the attack cost, from the case's own rows only: open findings (reviews
 * applied), attack stories, identities, and event counts from the events
 * table. Nothing here is a label the analysis did not store; the page only
 * counts, sorts and draws those rows.
 */
const RANK = { critical: 4, high: 3, medium: 2, low: 1, info: 0 };
const worse = (x, y) => ((RANK[y] ?? -1) > (RANK[x] ?? -1) ? y : x);
const isThreat = (f) => f.severity === 'critical' || f.severity === 'high';
const STROKE = { critical: 'stroke-sev-critical', high: 'stroke-sev-high', medium: 'stroke-sev-medium', low: 'stroke-sev-low', info: 'stroke-line-strong' };
const plural = (v, w) => `${n(v)} ${w}${v === 1 ? '' : 's'}`;
const FILL = { critical: 'bg-sev-critical', high: 'bg-sev-high', medium: 'bg-sev-medium', low: 'bg-sev-low', info: 'bg-line-strong' };

export function duration(ms) {
  if (!(ms > 0)) return 'Under a minute';
  const m = Math.round(ms / 60000);
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  if (h < 48) return `${h} h ${m % 60} min`;
  return `${Math.floor(h / 24)} days ${h % 24} h`;
}

/* ── The attack, counted once for the verdict and the blast radius ────── */
export function useAttack(a, findings, identities) {
  const { caseId, rev } = useCaseNav();
  const threat = useMemo(() => (findings ?? []).filter(isThreat), [findings]);
  const flagged = useMemo(
    () => (identities ?? []).filter((x) => x.max_severity === 'critical' || x.max_severity === 'high').sort((x, y) => (RANK[y.max_severity] ?? 0) - (RANK[x.max_severity] ?? 0) || y.findings - x.findings),
    [identities],
  );
  /* ponytail: source IPs fetched for the 10 most severe flagged identities; the rest show their IP count. */
  const actors = flagged.slice(0, 10).map((x) => x.actor);
  const storyNet = useMemo(() => {
    const m = new Map();
    for (const st of a.stories) for (const x of st.ips) m.set(typeof x === 'string' ? x : x.ip, typeof x === 'string' ? null : x.net);
    return m;
  }, [a.stories]);
  const storyIps = useMemo(() => [...storyNet.keys()], [storyNet]);
  /* From the events table: write calls by name (from the attack story IPs when there are any,
     else by the flagged identities), and the IPs each flagged identity called from. */
  const writeBy = storyIps.length ? storyIps.slice(0, 5).map((ip) => ({ ip })) : actors.slice(0, 5).map((actor) => ({ actor }));
  const ev = useQuery(
    async (signal) => {
      const [ws, per] = await Promise.all([
        Promise.all(writeBy.map((f) => fetchEventValues(caseId, 'event_name', { ...f, writes: '1' }, signal))),
        Promise.all(actors.map((actor) => fetchEventValues(caseId, 'ip', { actor }, signal))),
      ]);
      const sum = {};
      for (const w of ws) for (const v of w?.values ?? []) sum[v.value] = (sum[v.value] ?? 0) + v.count;
      return {
        changes: Object.entries(sum)
          .map(([value, count]) => ({ value, count }))
          .sort((x, y) => y.count - x.count),
        ips: Object.fromEntries(actors.map((actor, i) => [actor, per[i]?.values ?? []])),
      };
    },
    [caseId, actors.join('|'), writeBy.map((f) => f.ip ?? f.actor).join('|'), rev],
    { enabled: actors.length > 0 || storyIps.length > 0 },
  );
  /* The window: the incidents' own first and last times (awsca_stories); with no incident,
     the critical and high findings' first and last (awsca_findings). Only the min/max is ours. */
  const span = a.stories.length ? a.stories.flatMap((st) => [st.first, st.last ?? st.first]) : threat.flatMap((f) => [f.first, f.last ?? f.first]);
  const first = span.filter(Boolean).sort()[0];
  const last = span.filter(Boolean).sort().at(-1);
  const windowFrom = a.stories.length ? 'incidents' : 'findings';
  const targets = useMemo(
    () =>
      Object.values(
        threat.reduce((m, f) => {
          if (!f.target) return m;
          const t = (m[f.target] ??= { target: f.target, severity: f.severity, fs: [], actors: new Set() });
          t.severity = worse(t.severity, f.severity);
          t.fs.push(f);
          if (f.actor) t.actors.add(f.actor);
          return m;
        }, {}),
      ).sort((x, y) => RANK[y.severity] - RANK[x.severity] || y.fs.length - x.fs.length),
    [threat],
  );
  const changes = ev.data?.changes ?? [];
  const worst = threat.some((f) => f.severity === 'critical') || a.stories.some((st) => st.severity === 'critical') ? 'critical' : 'high';
  const writeSub = storyIps.length ? `from the ${storyIps.length === 1 ? 'attack story IP' : `${n(storyIps.length)} attack story IPs`}` : actors.length ? `by the ${actors.length === 1 ? 'flagged identity' : `${Math.min(5, actors.length)} most severe flagged identities`}` : 'no flagged identity';
  return { threat, flagged, storyIps, storyNet, ev, first, last, windowFrom, targets, changes, changeTotal: changes.reduce((s, x) => s + x.count, 0), worst, writeSub, active: threat.length > 0 || a.stories.length > 0 };
}

/* ── Verdict: the answer, its reasons and the headline numbers ────────── */
export function Verdict({ a, findings, identities, x }) {
  const { go } = useCaseNav();
  if (!findings || !identities) return <Panel className="h-40 animate-pulse" aria-busy="true" />;
  if (!x.active) return <AllClear a={a} findings={findings} />;
  const { threat, flagged, storyIps, ev, first, last, windowFrom, targets, changeTotal, worst, writeSub } = x;
  const crit = threat.filter((f) => f.severity === 'critical').length;
  return (
    <section aria-labelledby="impact-h" className={cn('overflow-hidden rounded-[10px] border bg-surface shadow-[var(--t-shadow-sm)]', worst === 'critical' ? 'border-sev-critical/50' : 'border-sev-high/50')}>
      <div className={cn('flex flex-wrap items-start gap-x-4 gap-y-2 px-5 py-4', worst === 'critical' ? 'bg-sev-critical-soft' : 'bg-sev-high-soft')}>
        <AlertOctagon aria-hidden="true" className={cn('mt-0.5 size-6 shrink-0', SEV[worst].text)} />
        <div className="min-w-0 flex-1">
          <h2 id="impact-h" className={cn('text-[19px] leading-tight font-semibold tracking-[-0.01em]', SEV[worst].text)}>
            {a.verdict || 'Attack found'}
          </h2>
          {a.reasons?.length === 1 && <p className="mt-1 text-[14px] leading-snug font-medium text-ink">{a.reasons[0]}</p>}
          {a.reasons?.length > 1 && (
            <ul className="mt-1 flex list-disc flex-col gap-0.5 pl-4 text-[13.5px] leading-snug font-medium text-ink marker:text-ink-3">
              {a.reasons.slice(0, 3).map((r) => (
                <li key={r}>{r}</li>
              ))}
            </ul>
          )}
          <p className="mt-1 text-[12.5px] text-ink-2">
            {n(crit)} critical and {n(threat.length - crit)} high open finding{threat.length - crit === 1 ? '' : 's'}
            {a.stories.length ? `, linked into ${n(a.stories.length)} attack ${a.stories.length === 1 ? 'story' : 'stories'}` : ''}.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="secondary" icon={ArrowRight} onClick={() => go('findings', { min: 'high' })}>
            Open {n(threat.length)} findings
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-px border-b border-line bg-line sm:grid-cols-3 xl:grid-cols-5">
        <Kpi icon={Timer} label="Attack window" value={first ? duration(new Date(last) - new Date(first)) : '-'} sub={first ? `${ts(first, { date: true })} → ${ts(last)} UTC` : ''} title={`First to last time of the ${windowFrom === 'incidents' ? 'incidents (awsca_stories.first / last)' : 'critical and high findings (awsca_findings.first / last)'}`} tone={worst} onClick={first ? () => go('events', { from: first, to: last }) : undefined} />
        <Kpi icon={Fingerprint} label="Identities used" value={n(flagged.length)} sub={`with critical or high findings, of ${n(identities.length)}`} tone={flagged.length ? worst : null} onClick={() => go('identities')} />
        <Kpi icon={Globe2} label="Incident IPs" value={storyIps.length ? n(storyIps.length) : '-'} sub={storyIps.length ? storyIps.slice(0, 2).join(', ') + (storyIps.length > 2 ? ', …' : '') : 'none in an incident'} title="The IPs the incidents list (awsca_stories.ips)" onClick={storyIps.length ? () => go('events', { ip: storyIps[0] }) : undefined} tone={storyIps.length ? worst : null} />
        <Kpi icon={KeyRound} label="Named in findings" value={n(targets.length)} sub="what the critical or high findings are about" title="Distinct values of awsca_findings.grp: the resource, key, bucket or other thing each finding is grouped by" tone={targets.length ? worst : null} onClick={() => go('findings', { min: 'high' })} />
        <Kpi icon={PencilLine} label="Write calls" value={ev.status === 'loading' ? '…' : n(changeTotal)} sub={writeSub} title="Count of awsca_events rows with read_only = false from these IPs or identities" tone={changeTotal ? worst : null} />
      </div>

      <Tactics findings={findings} stories={a.stories} />
    </section>
  );
}

/* ── Blast radius: involved entities as tables ────────────────────────── */
/* The pattern Amazon Detective and Defender use next to (or instead of) a
   graph: one table per entity kind. A table reads at any size; a node graph
   stops being readable past a few dozen boxes. */
const PAGE = 8;
export function BlastRadius({ x }) {
  const { go, openFinding } = useCaseNav();
  const [tab, setTab] = useState('ids');
  const [more, setMore] = useState(false);
  const { flagged, storyIps, storyNet, ev, targets, changes, threat, writeSub } = x;
  const ipsBy = ev.data?.ips;
  const loading = ev.status === 'loading' && !ev.data;
  const ipRows = useMemo(() => {
    const m = new Map();
    for (const ip of storyIps) m.set(ip, { ip, net: storyNet.get(ip), story: true, events: null, actors: new Set() });
    for (const [actor, list] of Object.entries(ipsBy ?? {}))
      for (const v of list) {
        const r = m.get(v.value) ?? { ip: v.value, net: null, story: false, events: 0, actors: new Set() };
        r.events = (r.events ?? 0) + v.count;
        r.actors.add(actor);
        m.set(v.value, r);
      }
    return [...m.values()].sort((p, q) => q.story - p.story || (q.events ?? 0) - (p.events ?? 0));
  }, [storyIps, storyNet, ipsBy]);
  const tabs = [
    { value: 'ids', label: 'Identities used', count: flagged.length },
    { value: 'ips', label: 'Source IPs', count: ipRows.length },
    { value: 'res', label: 'Named in findings', count: targets.length },
    { value: 'chg', label: 'Write calls', count: changes.length },
  ];
  const [view, setView] = useState('table');
  const cap = (rows) => (more ? rows : rows.slice(0, PAGE));
  const total = { ids: flagged.length, ips: ipRows.length, res: targets.length, chg: changes.length }[tab];
  return (
    <Panel flush>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-3 sm:px-4">
        {view === 'table' ? (
          <Tabs
            size="sm"
            tabs={tabs}
            value={tab}
            onChange={(v) => {
              setTab(v);
              setMore(false);
            }}
          />
        ) : (
          <p className="py-2.5 text-[12.5px] font-medium text-ink">Source IPs → identities → what their findings name</p>
        )}
        <div role="tablist" aria-label="View" className="my-1.5 flex rounded-[8px] border border-line bg-surface-2 p-0.5 text-[12px]">
          {[
            ['table', 'Table', Table2],
            ['graph', 'Graph', Network],
          ].map(([k, label, Icon]) => (
            <button key={k} type="button" role="tab" aria-selected={view === k} onClick={() => setView(k)} className={cn('flex items-center gap-1.5 rounded-[6px] px-2.5 py-1 font-medium', view === k ? 'bg-surface text-ink shadow-[var(--t-shadow-sm)]' : 'text-ink-3 hover:text-ink')}>
              <Icon aria-hidden="true" className="size-3.5" />
              {label}
            </button>
          ))}
        </div>
      </div>
      {view === 'graph' && <BlastGraph flagged={flagged} ipsBy={ipsBy} storyNet={storyNet} targets={targets} loading={loading} />}
      {view === 'table' && tab === 'ids' && (
        <T head={['Identity', 'Called from (IPs)', 'Named in its findings', ['Findings', 'r'], ['Events', 'r']]} empty={!flagged.length && 'No identity has a critical or high finding.'}>
          {cap(flagged).map((id) => {
            const ips = [...(ipsBy?.[id.actor] ?? [])].sort((p, q) => storyNet.has(q.value) - storyNet.has(p.value) || q.count - p.count);
            const hit = targets.filter((t) => t.actors.has(id.actor));
            return (
              <tr key={id.actor} className="align-top">
                <td className="px-3 py-2.5">
                  <button type="button" onClick={() => go('events', { actor: id.actor })} title={`Open the events of ${id.actor}`} className="block max-w-[240px] truncate text-left font-mono text-[12px] font-medium text-ink hover:text-aws-link">
                    {short(id.actor)}
                  </button>
                  <span className="mt-1 flex items-center gap-1.5">
                    <SevTag value={id.max_severity} />
                    <span className="text-[11px] text-ink-3">{id.ui_type ?? id.kind}</span>
                  </span>
                </td>
                <td className="px-3 py-2.5">
                  {ipsBy?.[id.actor] ? (
                    <Chips items={ips} max={2} render={(v) => (
                        <button key={v.value} type="button" onClick={() => go('events', { ip: v.value })} title={`${storyNet.has(v.value) ? 'Listed by an incident. ' : ''}${n(v.count)} events from ${v.value}`} className={cn('rounded-[6px] border px-1.5 py-0.5 font-mono text-[11.5px] hover:border-aws-link/60', storyNet.has(v.value) ? 'border-sev-critical/40 bg-sev-critical-soft font-medium text-sev-critical-ink' : 'border-line bg-surface text-ink-2')}>
                          {v.value}
                        </button>
                      )} />
                  ) : (
                    <span className="text-[12px] text-ink-3">{loading ? '…' : plural(id.ips, 'IP')}</span>
                  )}
                </td>
                <td className="px-3 py-2.5">
                  <Chips
                    items={hit}
                    max={3}
                    render={(t) => (
                      <button key={t.target} type="button" onClick={() => go('findings', { q: t.target })} title={t.fs.map((f) => f.title).join('\n')} className="max-w-[180px] truncate rounded-[6px] border border-line bg-surface px-1.5 py-0.5 font-mono text-[11.5px] text-ink hover:border-aws-link/60">
                        {t.target}
                      </button>
                    )}
                  />
                </td>
                <Num v={id.findings} on={() => go('findings', { q: id.actor })} />
                <Num v={id.events} on={() => go('events', { actor: id.actor })} />
              </tr>
            );
          })}
        </T>
      )}
      {view === 'table' && tab === 'ips' && (
        <T head={['Source IP', 'Network', 'Used by', ['Events', 'r']]} empty={!ipRows.length && (loading ? 'Loading…' : 'No source IPs.')}>
          {cap(ipRows).map((r) => (
            <tr key={r.ip} className="align-top">
              <td className="px-3 py-2.5">
                <button type="button" onClick={() => go('events', { ip: r.ip })} className="font-mono text-[12px] font-medium text-ink hover:text-aws-link">
                  {r.ip}
                </button>
                {r.story && <span className="ml-2 rounded-full bg-sev-critical-soft px-1.5 py-px text-[10.5px] font-semibold text-sev-critical-ink">In an incident</span>}
              </td>
              <td className={cn('px-3 py-2.5 text-[12px]', r.net?.hostile ? 'text-sev-critical-ink' : 'text-ink-2')}>{[r.net?.kind, r.net?.country].filter(Boolean).join(', ') || '-'}</td>
              <td className="px-3 py-2.5 font-mono text-[11.5px] text-ink-2">{[...r.actors].map(short).join(', ') || '-'}</td>
              <Num v={r.events} on={() => go('events', { ip: r.ip })} />
            </tr>
          ))}
        </T>
      )}
      {view === 'table' && tab === 'res' && (
        <T head={['Named in findings', 'Findings about it', 'Identity', ['Findings', 'r']]} empty={!targets.length && 'No resource is named in the critical or high findings.'}>
          {cap(targets).map((t) => (
            <tr key={t.target} className="align-top">
              <td className="px-3 py-2.5">
                <span className="block max-w-[220px] truncate font-mono text-[12px] font-medium text-ink" title={t.target}>
                  {t.target}
                </span>
                <span className="mt-1 block">
                  <SevTag value={t.severity} />
                </span>
              </td>
              <td className="px-3 py-2.5">
                <ul className="flex flex-col gap-0.5">
                  {t.fs.slice(0, 2).map((f) => (
                    <li key={f.id}>
                      <button type="button" onClick={() => openFinding(f.id)} className="text-left text-[12px] text-ink hover:text-aws-link hover:underline">
                        {f.title}
                      </button>
                    </li>
                  ))}
                  {t.fs.length > 2 && <li className="text-[11.5px] text-ink-3">+{t.fs.length - 2} more</li>}
                </ul>
              </td>
              <td className="px-3 py-2.5 font-mono text-[11.5px] text-ink-2">{[...t.actors].map(short).join(', ') || '-'}</td>
              <Num v={t.fs.length} on={() => go('findings', { q: t.target })} />
            </tr>
          ))}
        </T>
      )}
      {view === 'table' && tab === 'chg' && (
        <T head={['Action', ['Calls', 'r'], '']} empty={!changes.length && (loading ? 'Counting…' : `No write calls ${writeSub}.`)} note={changes.length > 0 && `Write calls (read_only = false, successful or not) ${writeSub}, by API action.`}>
          {cap(changes).map((c) => (
            <tr key={c.value}>
              <td className="px-3 py-2">
                <button type="button" onClick={() => go('events', { event_name: c.value, writes: '1', ...(storyIps.length === 1 ? { ip: storyIps[0] } : {}) })} className="font-mono text-[12px] text-ink hover:text-aws-link">
                  {c.value}
                </button>
              </td>
              <Num v={c.count} />
              <td className="w-[40%] px-3 py-2">
                <span aria-hidden="true" className="block h-1.5 overflow-hidden rounded-full bg-surface-3">
                  <span className={cn('block h-full rounded-full', FILL[x.worst])} style={{ width: `${(c.count / changes[0].count) * 100}%` }} />
                </span>
              </td>
            </tr>
          ))}
        </T>
      )}
      {view === 'table' && total > PAGE && (
        <div className="border-t border-line px-4 py-2">
          <Button size="sm" variant="ghost" icon={ChevronDown} onClick={() => setMore((v) => !v)}>
            {more ? 'Show fewer' : `Show all ${n(total)}`}
          </Button>
        </div>
      )}
      {tab === 'ids' && threat.length > 0 && flagged.length > 10 && more && <p className="px-4 pb-3 text-[11.5px] text-ink-3">Source IPs are listed for the 10 most severe identities; open an identity for the rest.</p>}
    </Panel>
  );
}

function T({ head, empty, note, children }) {
  if (empty) return <p className="px-4 py-6 text-[12.5px] text-ink-3">{empty}</p>;
  return (
    <div className="overflow-x-auto">
      {note && <p className="px-4 pt-3 text-[12px] text-ink-3">{note}</p>}
      <table className="w-full min-w-[560px] text-left text-[12.5px]">
        <thead>
          <tr className="border-b border-line text-[11.5px] text-ink-3">
            {head.map((h, i) => {
              const [label, align] = Array.isArray(h) ? h : [h];
              return (
                <th key={label || i} scope="col" className={cn('px-3 py-2 font-medium', align === 'r' && 'text-right')}>
                  {label}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody className="divide-y divide-line/70">{children}</tbody>
      </table>
    </div>
  );
}

function Num({ v, on }) {
  const body = v == null ? '-' : n(v);
  return (
    <td className="px-3 py-2.5 text-right text-[12.5px] text-ink tabular-nums">
      {on ? (
        <button type="button" onClick={on} className="hover:text-aws-link hover:underline">
          {body}
        </button>
      ) : (
        body
      )}
    </td>
  );
}

function Chips({ items, max, render }) {
  if (!items.length) return <span className="text-[12px] text-ink-3">-</span>;
  return (
    <span className="flex flex-wrap items-center gap-1">
      {items.slice(0, max).map(render)}
      {items.length > max && <span className="text-[11.5px] text-ink-3">+{items.length - max}</span>}
    </span>
  );
}

function Kpi({ icon: Icon, label, value, sub, tone, onClick, title }) {
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag type={onClick ? 'button' : undefined} onClick={onClick} title={title} className={cn('min-w-0 bg-surface px-4 py-3 text-left last:col-span-2 xl:last:col-span-1', onClick && 'transition-colors hover:bg-surface-2')}>
      <span className="flex items-center gap-1.5 text-[11.5px] font-medium text-ink-3">
        <Icon aria-hidden="true" className="size-3.5" />
        {label}
      </span>
      <span className={cn('mt-1 block text-[24px] leading-tight font-semibold tracking-[-0.02em] tabular-nums', tone ? SEV[tone].text : 'text-ink')}>{value}</span>
      <span className="mt-0.5 block truncate text-[11.5px] text-ink-3" title={typeof sub === 'string' ? sub : undefined}>
        {sub}
      </span>
    </Tag>
  );
}

/* Tactics as the findings and stories name them, in the order each first appears in time. */
function Tactics({ findings, stories }) {
  const { go } = useCaseNav();
  const by = {};
  const add = (name, at, sev, count) => {
    if (!name) return;
    const t = (by[name.toLowerCase()] ??= { name, at, sev: 'info', n: 0 });
    if (at && (!t.at || at < t.at)) t.at = at;
    t.sev = worse(t.sev, sev);
    t.n += count;
  };
  for (const f of findings) add(f.tactic, f.first, f.severity, 1);
  for (const st of stories) for (const t of st.tactics ?? []) add(t, st.first, st.severity, 0);
  const list = Object.values(by).sort((x, y) => (x.at ?? '~').localeCompare(y.at ?? '~'));
  if (!list.length) return null;
  return (
    <div className="border-b border-line px-5 py-3.5">
      <p className="mb-2 text-[12px] font-semibold text-ink-2">
        Tactics seen <span className="font-normal text-ink-3">· in the order they first appear</span>
      </p>
      <ol className="flex flex-wrap items-center gap-1" aria-label="Tactics seen, in time order">
        {list.map((t, i) => (
          <li key={t.name} className="flex items-center gap-1">
            {i > 0 && <ChevronRight aria-hidden="true" className="size-3 text-ink-3" />}
            <button
              type="button"
              onClick={() => (t.n ? go('findings', { q: t.name, min: 'low' }) : go('stories'))}
              title={`${t.at ? `First seen ${ts(t.at)} UTC. ` : ''}${t.n ? `${t.n} open finding${t.n === 1 ? '' : 's'}` : 'In an attack story'}`}
              className={cn('inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11.5px] font-medium hover:brightness-95', sevOf(t.sev).soft, sevOf(t.sev).border)}
            >
              {t.name}
              {t.n > 0 && <span className="tabular-nums">{t.n}</span>}
            </button>
          </li>
        ))}
      </ol>
    </div>
  );
}

function AllClear({ a, findings }) {
  const { go } = useCaseNav();
  const left = findings.length;
  return (
    <Panel className="flex flex-wrap items-center gap-4 border-low/40 bg-low-soft/30">
      <ShieldCheck aria-hidden="true" className="size-7 shrink-0 text-low" />
      <div className="min-w-0 flex-1">
        <h2 className="text-[15px] font-semibold text-ink">No sign of an attacker</h2>
        <p className="text-[12.5px] text-ink-2">
          No critical or high finding, and no attack chain, in {n(a.events_analyzed)} events. {left ? `${n(left)} weaker signal${left === 1 ? '' : 's'} to confirm with their owners.` : 'Nothing left to review.'}
        </p>
      </div>
      {left > 0 && (
        <Button size="sm" variant="secondary" icon={ArrowRight} onClick={() => go('findings')}>
          Review {n(left)}
        </Button>
      )}
    </Panel>
  );
}

/* ── Analytics: the case in four charts ───────────────────────────────── */
export function Analytics({ s, findings, identities }) {
  const { go } = useCaseNav();
  if (!findings || !identities) return null;
  const sevCount = findings.reduce((m, f) => ((m[f.severity] = (m[f.severity] ?? 0) + 1), m), {});
  const nature = identities.reduce((m, x) => ((m[x.nature || 'unknown'] = (m[x.nature || 'unknown'] ?? 0) + 1), m), {});
  const risky = identities.filter((x) => x.findings > 0).length;
  const failRate = s.events ? s.errors / s.events : 0;
  return (
    <div className="grid gap-4 md:grid-cols-3">
      <Panel>
        <PanelHeader prominence="quiet" title="Findings by severity" subtitle="Open findings; cleared ones are left out." />
        <Donut
          parts={['critical', 'high', 'medium', 'low', 'info'].filter((k) => sevCount[k]).map((k) => ({ k, v: sevCount[k], label: k === 'info' ? 'Info' : SEV[k].label, cls: STROKE[k], dot: FILL[k], on: () => go('findings', { min: k === 'info' ? 'low' : k }) }))}
          center={n(findings.length)}
          caption="findings"
        />
      </Panel>
      <Panel>
        <PanelHeader prominence="quiet" title="Who is in the logs" subtitle={`${n(risky)} of ${n(identities.length)} identities have a finding.`} />
        <Donut
          parts={Object.entries(nature).map(([k, v], i) => ({ k, v, label: k === 'non-human' || k === 'non_human' ? 'Non-human' : k === 'human' ? 'Human' : k[0].toUpperCase() + k.slice(1).replace(/[_-]/g, ' '), cls: ['stroke-aws-chart', 'stroke-sev-medium', 'stroke-line-strong', 'stroke-sev-low'][i % 4], dot: ['bg-aws-chart', 'bg-sev-medium', 'bg-line-strong', 'bg-sev-low'][i % 4], on: () => go('identities', k === 'human' || k === 'non-human' ? { nature: k } : {}) }))}
          center={n(identities.length)}
          caption="identities"
        />
      </Panel>
      <Panel>
        <PanelHeader prominence="quiet" title="Denied and failed calls" subtitle="A burst of AccessDenied often means someone was probing permissions." />
        <div className="mt-3 flex items-baseline gap-2">
          <span className={cn('text-[26px] font-semibold tracking-[-0.02em] tabular-nums', failRate > 0.1 ? 'text-sev-high-ink' : 'text-ink')}>{(failRate * 100).toFixed(1)}%</span>
          <span className="text-[12px] text-ink-3">
            {n(s.errors)} of {n(s.events)} calls
          </span>
        </div>
        <ul className="mt-2 flex flex-col gap-1">
          {s.top_errors.slice(0, 5).map((x) => (
            <li key={x.v}>
              <button type="button" onClick={() => go('events', { error: x.v })} className="flex w-full justify-between gap-2 rounded-[4px] text-left text-[12px] hover:text-aws-link">
                <span className="truncate font-mono text-ink-2">{x.v}</span>
                <span className="text-ink tabular-nums">{n(x.n)}</span>
              </button>
            </li>
          ))}
          {!s.top_errors.length && <li className="text-[12px] text-ink-3">No failed calls.</li>}
        </ul>
      </Panel>
    </div>
  );
}

function Donut({ parts, center, caption }) {
  const total = parts.reduce((s, p) => s + p.v, 0) || 1;
  const R = 36;
  const C = 2 * Math.PI * R;
  const offs = parts.map((p, i) => parts.slice(0, i).reduce((sum, q) => sum + (q.v / total) * C, 0));
  return (
    <div className="mt-3 flex items-center gap-4">
      <svg viewBox="0 0 96 96" className="size-28 shrink-0 -rotate-90" role="img" aria-label={parts.map((p) => `${p.label} ${p.v}`).join(', ')}>
        <circle cx="48" cy="48" r={R} fill="none" strokeWidth="12" className="stroke-surface-3" />
        {parts.map((p, i) => {
          const len = (p.v / total) * C;
          return <circle key={p.k} cx="48" cy="48" r={R} fill="none" strokeWidth="12" className={p.cls} strokeDasharray={`${len} ${C - len}`} strokeDashoffset={-offs[i]} />;
        })}
        <text x="48" y="48" transform="rotate(90 48 48)" textAnchor="middle" dominantBaseline="central" className="fill-ink text-[18px] font-semibold">
          {center}
        </text>
      </svg>
      <ul className="flex min-w-0 flex-col gap-1 text-[12px]">
        {parts.map((p) => (
          <li key={p.k}>
            <button type="button" onClick={p.on} className="flex items-center gap-1.5 text-left hover:text-aws-link">
              <span aria-hidden="true" className={cn('size-2 shrink-0 rounded-full', p.dot)} />
              <span className="text-ink-2">{p.label}</span>
              <span className="text-ink tabular-nums">{n(p.v)}</span>
            </button>
          </li>
        ))}
        {!parts.length && <li className="text-ink-3">No {caption}.</li>}
      </ul>
    </div>
  );
}
