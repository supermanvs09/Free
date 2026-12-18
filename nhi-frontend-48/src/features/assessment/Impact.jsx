import { useMemo } from 'react';
import { AlertOctagon, ArrowRight, ChevronRight, Fingerprint, Globe2, KeyRound, PencilLine, ShieldCheck, Timer } from 'lucide-react';
import { fetchEventValues } from '../../lib/api/assessment';
import { useQuery } from '../../lib/hooks';
import { Button } from '../../ui/Button';
import { Panel, PanelHeader } from '../../ui/Panel';
import { cn } from '../../ui/cn';
import { SEV, SevTag, n, sevOf, short, ts, useCaseNav } from './caseKit';
import { Contain, WhatHappened } from './Incident';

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

/* ── Impact ────────────────────────────────────────────────────────────── */
export function Impact({ a, findings, identities, timeline }) {
  const { caseId, go, rev } = useCaseNav();
  const threat = useMemo(() => (findings ?? []).filter(isThreat), [findings]);
  const flagged = useMemo(
    () => (identities ?? []).filter((x) => x.max_severity === 'critical' || x.max_severity === 'high').sort((x, y) => (RANK[y.max_severity] ?? 0) - (RANK[x.max_severity] ?? 0) || y.findings - x.findings),
    [identities],
  );
  const actors = flagged.slice(0, 5).map((x) => x.actor);
  const storyIps = useMemo(() => [...new Set(a.stories.flatMap((st) => st.ips.map((x) => (typeof x === 'string' ? x : x.ip))))], [a.stories]);
  /* From the events table: write calls by name (from the attack story IPs when there are any,
     else by the flagged identities), and the IPs each flagged identity called from. */
  const writeBy = storyIps.length ? storyIps.slice(0, 5).map((ip) => ({ ip })) : actors.map((actor) => ({ actor }));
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
  if (!findings || !identities) return <Panel className="h-40 animate-pulse" aria-busy="true" />;
  if (!threat.length && !a.stories.length)
    return (
      <>
        <AllClear a={a} findings={findings} />
        {timeline}
      </>
    );

  /* The window spans open threat findings and attack stories (a story can hold reviewed findings). */
  const first = [...threat.map((f) => f.first), ...a.stories.map((st) => st.first)].filter(Boolean).sort()[0];
  const last = [...threat.map((f) => f.last ?? f.first), ...a.stories.map((st) => st.last ?? st.first)].filter(Boolean).sort().at(-1);
  const targets = Object.values(
    threat.reduce((m, f) => {
      if (!f.target) return m;
      const t = (m[f.target] ??= { target: f.target, severity: f.severity, findings: 0, titles: new Set() });
      t.severity = worse(t.severity, f.severity);
      t.findings += 1;
      t.titles.add(f.title);
      return m;
    }, {}),
  ).sort((x, y) => RANK[y.severity] - RANK[x.severity] || y.findings - x.findings);
  const changes = ev.data?.changes ?? [];
  const changeTotal = changes.reduce((s, x) => s + x.count, 0);
  const worst = threat.some((f) => f.severity === 'critical') || a.stories.some((st) => st.severity === 'critical') ? 'critical' : 'high';
  const crit = threat.filter((f) => f.severity === 'critical').length;
  const writeSub = storyIps.length ? `from the ${storyIps.length === 1 ? 'attack story IP' : `${n(storyIps.length)} attack story IPs`}` : actors.length ? `by the ${actors.length === 1 ? 'flagged identity' : `${actors.length} flagged identities`}` : 'no flagged identity';
  return (
    <>
      <section aria-labelledby="impact-h" className={cn('overflow-hidden rounded-[10px] border bg-surface shadow-[var(--t-shadow-sm)]', worst === 'critical' ? 'border-sev-critical/50' : 'border-sev-high/50')}>
        <div className={cn('flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3.5', worst === 'critical' ? 'bg-sev-critical-soft' : 'bg-sev-high-soft')}>
          <AlertOctagon aria-hidden="true" className={cn('size-5 shrink-0', SEV[worst].text)} />
          <div className="min-w-0 flex-1">
            <h2 id="impact-h" className={cn('text-[15px] font-semibold', SEV[worst].text)}>
              {a.verdict || 'Attack impact'}
            </h2>
            {a.reasons?.length === 1 && <p className="mt-0.5 text-[14px] leading-snug font-medium text-ink">{a.reasons[0]}</p>}
            {a.reasons?.length > 1 && (
              <ul className="mt-1 flex list-disc flex-col gap-0.5 pl-4 text-[13.5px] leading-snug font-medium text-ink marker:text-ink-3">
                {a.reasons.slice(0, 3).map((r) => (
                  <li key={r}>{r}</li>
                ))}
              </ul>
            )}
            <p className="mt-0.5 text-[12.5px] text-ink-2">
              {n(crit)} critical and {n(threat.length - crit)} high open finding{threat.length - crit === 1 ? '' : 's'}
              {a.stories.length ? `, linked into ${n(a.stories.length)} attack ${a.stories.length === 1 ? 'story' : 'stories'}` : ''}
              {first ? `, ${ts(first)} → ${ts(last)} UTC.` : '.'}
            </p>
          </div>
          {a.stories.length > 0 && (
            <Button size="sm" variant="secondary" icon={ArrowRight} onClick={() => go('stories')}>
              {a.stories.length} attack {a.stories.length === 1 ? 'story' : 'stories'}
            </Button>
          )}
        </div>

        <div className="grid grid-cols-2 gap-px border-b border-line bg-line sm:grid-cols-3 xl:grid-cols-5">
          <Kpi icon={Fingerprint} label="Flagged identities" value={n(flagged.length)} sub={`critical or high findings · of ${n(identities.length)}`} tone={flagged.length ? worst : null} onClick={() => go('identities')} />
          <Kpi icon={KeyRound} label="Resources named" value={n(targets.length)} sub="targets of critical or high findings" tone={targets.length ? worst : null} onClick={() => go('findings', { min: 'high' })} />
          <Kpi icon={Globe2} label="Attack story IPs" value={storyIps.length ? n(storyIps.length) : '-'} sub={storyIps.length ? storyIps.slice(0, 2).join(', ') + (storyIps.length > 2 ? ', …' : '') : 'none in an attack story'} onClick={storyIps.length ? () => go('events', { ip: storyIps[0] }) : undefined} tone={storyIps.length ? worst : null} />
          <Kpi icon={Timer} label="Attack window" value={first ? duration(new Date(last) - new Date(first)) : '-'} sub={first ? `${ts(first, { date: true })} → ${ts(last)} UTC` : ''} tone={worst} onClick={first ? () => go('events', { from: first, to: last }) : undefined} />
          <Kpi icon={PencilLine} label="Write calls" value={ev.status === 'loading' ? '…' : n(changeTotal)} sub={writeSub} tone={changeTotal ? worst : null} />
        </div>

        <Tactics findings={findings} stories={a.stories} />
      </section>

      {timeline}

      <div className="grid items-start gap-4 xl:grid-cols-2">
        <WhatHappened a={a} findings={findings} />
        <Contain findings={findings} />
      </div>

      <section aria-labelledby="blast-h" className="flex flex-col gap-3">
        <h2 id="blast-h" className="text-[11px] font-semibold tracking-[0.07em] text-ink-3 uppercase">
          Blast radius
        </h2>
        <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
        <AttackFlow flagged={flagged.slice(0, 5)} moreIds={flagged.length - 5} ipsBy={ev.data?.ips} loading={ev.status === 'loading'} threat={threat} storyIps={storyIps} />
        <div className="grid gap-px overflow-hidden rounded-[10px] border border-line bg-line shadow-[var(--t-shadow-sm)] max-xl:lg:grid-cols-3">
          <Block title="Flagged identities" count={flagged.length} empty="No identity has a critical or high finding." more={flagged.length > 5 ? { label: `All ${n(flagged.length)} in Identities`, on: () => go('identities') } : null}>
            {flagged.slice(0, 5).map((x) => (
              <Row key={x.actor} onClick={() => go('events', { actor: x.actor })} title={`Open the events of ${x.actor}`}>
                <SevTag value={x.max_severity} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-mono text-[12px] text-ink" title={x.actor}>
                    {short(x.actor)}
                  </span>
                  <span className="block truncate text-[11px] text-ink-3 tabular-nums">
                    {plural(x.events, 'event')} · {n(x.errors)} failed · {plural(x.ips, 'IP')} · {plural(x.keys, 'key')}
                  </span>
                </span>
                <span className="shrink-0 text-[11.5px] text-ink-3 tabular-nums">
                  {n(x.findings)} finding{x.findings === 1 ? '' : 's'}
                </span>
              </Row>
            ))}
          </Block>
          <Block title="Write calls by name" count={changes.length} empty={ev.status === 'loading' ? 'Counting…' : `No write calls ${writeSub}.`} more={changes.length > 6 ? { label: 'Open all write calls', on: () => go('events', { writes: '1', ...(storyIps.length === 1 ? { ip: storyIps[0] } : actors.length === 1 && !storyIps.length ? { actor: actors[0] } : {}) }) } : null}>
            {changes.slice(0, 6).map((x) => (
              <Row key={x.value} onClick={() => go('events', { event_name: x.value, writes: '1', ...(storyIps.length === 1 ? { ip: storyIps[0] } : {}) })} title={`Open the ${x.value} events`}>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-mono text-[12px] text-ink">{x.value}</span>
                  <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-surface-3">
                    <span className={cn('block h-full rounded-full', FILL[worst])} style={{ width: `${(x.count / changes[0].count) * 100}%` }} />
                  </span>
                </span>
                <span className="shrink-0 text-[12px] font-semibold text-ink tabular-nums">{n(x.count)}</span>
              </Row>
            ))}
          </Block>
          <Block title="Resources named" count={targets.length} empty="No resource is named in the critical or high findings." more={targets.length > 6 ? { label: `All ${n(targets.length)} in Findings`, on: () => go('findings', { min: 'high' }) } : null}>
            {targets.slice(0, 6).map((x) => (
              <Row key={x.target} onClick={() => go('findings', { q: x.target })} title={[...x.titles].join('\n')}>
                <SevTag value={x.severity} />
                <span className="min-w-0 flex-1 truncate font-mono text-[12px] text-ink">{x.target}</span>
                <span className="shrink-0 text-[11.5px] text-ink-3">
                  {x.findings} finding{x.findings === 1 ? '' : 's'}
                </span>
              </Row>
            ))}
          </Block>
        </div>
        </div>
      </section>
    </>
  );
}

function Kpi({ icon: Icon, label, value, sub, tone, onClick }) {
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag type={onClick ? 'button' : undefined} onClick={onClick} className={cn('min-w-0 bg-surface px-4 py-3 text-left last:col-span-2 xl:last:col-span-1', onClick && 'transition-colors hover:bg-surface-2')}>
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

function Block({ title, count, empty, more, children }) {
  const has = Array.isArray(children) ? children.length > 0 : Boolean(children);
  return (
    <div className="flex min-w-0 flex-col bg-surface px-4 py-3">
      <h3 className="mb-1.5 text-[12px] font-semibold text-ink-2">
        {title} {count != null && <span className="font-normal text-ink-3 tabular-nums">{n(count)}</span>}
      </h3>
      {has ? <ul className="flex flex-col">{children}</ul> : <p className="py-3 text-[12px] text-ink-3">{empty}</p>}
      {more && (
        <button type="button" onClick={more.on} className="mt-auto flex items-center gap-1 self-start rounded-[4px] px-1.5 pt-2 text-[12px] font-medium text-aws-link hover:underline">
          {more.label} <ArrowRight aria-hidden="true" className="size-3.5" />
        </button>
      )}
    </div>
  );
}

function Row({ onClick, title, children }) {
  return (
    <li>
      <button type="button" onClick={onClick} title={title} className="flex w-full items-center gap-2.5 rounded-[6px] px-1.5 py-1.5 text-left hover:bg-surface-2">
        {children}
      </button>
    </li>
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

/* ── Attack flow: source IP → identity → resource ─────────────────────── */
/* Links are rows, not guesses: IP → identity is the event count for that pair
   (events table); identity → resource is the events the findings matched. */
const VAR = { critical: 'var(--color-sev-critical)', high: 'var(--color-sev-high)', medium: 'var(--color-sev-medium)', low: 'var(--color-sev-low)' };
/* Caps keep the graph readable on big cases: 5 identities, 2-3 IPs each
   (attack story IPs first), 3 resources each, 8 boxes a column; the rest
   become one "+N more" box that opens the full list. */
const COL_MAX = 8;
function buildFlow(flagged, ipsBy, threat, storyIps, moreIds) {
  const cols = [[], [], []];
  let links = [];
  const node = (c, key, label, sev, on, sub, rank = 0) => {
    let x = cols[c].find((m) => m.key === key);
    if (!x) cols[c].push((x = { key, col: c, label, sev, on, sub, rank: 0 }));
    x.sev = worse(x.sev, sev);
    x.rank += rank;
    return x;
  };
  const perId = flagged.length > 3 ? 2 : 3;
  for (const id of flagged) {
    const mid = node(1, id.actor, short(id.actor), id.max_severity, ['events', { actor: id.actor }], plural(id.events, 'event'));
    const ips = [...(ipsBy?.[id.actor] ?? [])].sort((p, q) => storyIps.includes(q.value) - storyIps.includes(p.value) || q.count - p.count);
    for (const ip of ips.slice(0, perId)) {
      const hot = storyIps.includes(ip.value);
      const src = node(0, ip.value, ip.value, hot ? id.max_severity : 'info', ['events', { ip: ip.value }], hot ? 'in an attack story' : '', ip.count + (hot ? 1e12 : 0));
      links.push({ a: src, b: mid, v: ip.count, sev: hot ? id.max_severity : 'info', tip: `${ip.value} → ${id.actor}: ${n(ip.count)} events` });
    }
    const hits = {};
    for (const f of threat) if (f.actor === id.actor && f.target) (hits[f.target] ??= []).push(f);
    const byTarget = Object.entries(hits)
      .map(([target, fs]) => ({ target, fs, sev: fs.reduce((x, f) => worse(x, f.severity), 'info'), v: fs.reduce((x, f) => x + (f.count || 1), 0) }))
      .sort((p, q) => RANK[q.sev] - RANK[p.sev] || q.v - p.v);
    for (const t of byTarget.slice(0, 3)) {
      const dst = node(2, t.target, t.target, t.sev, ['findings', { q: t.target }], `${t.fs.length} finding${t.fs.length === 1 ? '' : 's'}`, RANK[t.sev] * 1e9 + t.v);
      links.push({ a: mid, b: dst, v: t.v, sev: t.sev, tip: `${id.actor} → ${t.target}: ${t.fs.map((f) => f.title).join(', ')}` });
    }
  }
  const allTargets = new Set(threat.map((f) => f.target).filter(Boolean)).size;
  const overflow = [
    [0, 'IPs', ['events', {}]],
    [2, 'resources', ['findings', { min: 'high' }]],
  ];
  for (const [c, what, on] of overflow) {
    const total = c === 2 ? allTargets : cols[c].length;
    if (cols[c].length > COL_MAX) {
      cols[c].sort((p, q) => q.rank - p.rank);
      const drop = new Set(cols[c].splice(COL_MAX - 1));
      links = links.filter((l) => !drop.has(l.a) && !drop.has(l.b));
    }
    const hidden = total - cols[c].length;
    if (hidden > 0) cols[c].push({ key: `+${c}`, col: c, label: `+${n(hidden)} more ${what}`, sev: 'more', on, sub: '' });
  }
  if (moreIds > 0) cols[1].push({ key: '+1', col: 1, label: `+${n(moreIds)} more identities`, sev: 'more', on: ['identities', {}], sub: '' });
  return { cols, links };
}

function AttackFlow({ flagged, moreIds = 0, ipsBy, loading, threat, storyIps }) {
  const { go } = useCaseNav();
  const { cols, links } = useMemo(() => buildFlow(flagged, ipsBy, threat, storyIps, moreIds), [flagged, ipsBy, threat, storyIps, moreIds]);
  if (!flagged.length) return null;
  const ROW = 50;
  const H = Math.max(...cols.map((c) => c.length), 1) * ROW + 8;
  const W = 600;
  const NW = 172;
  const X = [0, (W - NW) / 2, W - NW];
  const placed = cols.flatMap((c, ci) => c.map((m, i) => ({ ...m, x: X[ci], y: (H - c.length * ROW) / 2 + i * ROW + 4 })));
  const at = (m) => placed.find((p) => p === m || (p.key === m.key && p.col === m.col));
  const max = Math.max(...links.map((l) => l.v), 1);
  const width = (v) => 1.5 + 8 * (Math.log1p(v) / Math.log1p(max));
  return (
    <Panel>
      <PanelHeader prominence="quiet" title="Attack flow" subtitle="Source IP → flagged identity → resource named in its findings. Line width: events. Red IPs are in an attack story." />
      {loading && !ipsBy ? (
        <div className="mt-3 h-40 animate-pulse rounded-[8px] bg-surface-2" aria-busy="true" />
      ) : (
        <div className="mt-3 overflow-x-auto">
          <svg viewBox={`0 0 ${W} ${H}`} className="mx-auto block w-full max-w-[720px] min-w-[560px]" role="img" aria-label="Attack flow from source IPs to identities to resources">
            {links.map((l, i) => {
              const A = at(l.a);
              const B = at(l.b);
              const x1 = A.x + NW;
              const y1 = A.y + 20;
              const x2 = B.x;
              const y2 = B.y + 20;
              const mx = (x1 + x2) / 2;
              return (
                <path key={i} d={`M${x1},${y1} C${mx},${y1} ${mx},${y2} ${x2},${y2}`} fill="none" stroke={VAR[l.sev] ?? 'var(--color-line-strong)'} strokeOpacity={l.sev === 'info' ? 0.6 : 0.45} strokeWidth={width(l.v)}>
                  <title>{l.tip}</title>
                </path>
              );
            })}
            {placed.map((m) => (
              <g key={`${m.x}-${m.key}`} role="button" tabIndex={0} onClick={() => go(...m.on)} onKeyDown={(e) => e.key === 'Enter' && go(...m.on)} className="cursor-pointer outline-none [&:focus-visible>rect]:stroke-aws-link [&:hover>rect]:fill-surface-3">
                <title>{m.sev === 'more' ? `${m.label}: open the full list` : m.key}</title>
                {m.sev === 'more' ? (
                  <rect x={m.x} y={m.y} width={NW} height={40} rx={8} className="fill-surface" stroke="var(--color-line-strong)" strokeDasharray="4 3" />
                ) : (
                  <>
                    <rect x={m.x} y={m.y} width={NW} height={40} rx={8} className="fill-surface-2" stroke={VAR[m.sev] ?? 'var(--color-line-strong)'} strokeWidth={m.sev === 'info' ? 1 : 1.5} />
                    <rect x={m.x} y={m.y + 8} width={3} height={24} rx={1.5} fill={VAR[m.sev] ?? 'var(--color-line-strong)'} />
                  </>
                )}
                <text x={m.x + 11} y={m.y + (m.sub ? 17 : 24)} className={m.sev === 'more' ? 'fill-ink-2 text-[12px]' : 'fill-ink font-mono text-[12px]'}>
                  {m.label.length > 21 ? m.label.slice(0, 20) + '…' : m.label}
                </text>
                {m.sub && (
                  <text x={m.x + 11} y={m.y + 32} className="fill-ink-3 text-[10.5px]">
                    {m.sub}
                  </text>
                )}
              </g>
            ))}
          </svg>
        </div>
      )}
    </Panel>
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
