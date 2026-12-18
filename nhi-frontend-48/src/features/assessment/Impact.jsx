import { useMemo } from 'react';
import { AlertOctagon, ArrowRight, ChevronRight, Fingerprint, Globe2, KeyRound, PencilLine, ShieldCheck, Timer } from 'lucide-react';
import { fetchEventValues } from '../../lib/api/assessment';
import { useQuery } from '../../lib/hooks';
import { Button } from '../../ui/Button';
import { Panel, PanelHeader } from '../../ui/Panel';
import { cn } from '../../ui/cn';
import { SEV, SevTag, n, sevOf, short, ts, useCaseNav } from './caseKit';

/*
 * What the attack cost, from the case's own rows: the findings (open ones,
 * reviews applied), the identities, and the write actions of the identities
 * the attack used. Shown when there is a critical or high finding or an
 * attack story; otherwise a short "no sign of an attacker".
 */
export const STAGE = ['Initial access', 'Execution', 'Persistence', 'Privilege escalation', 'Defense evasion', 'Credential access', 'Discovery', 'Lateral movement', 'Collection', 'Command and control', 'Exfiltration', 'Impact'];
export const stageOf = (t) => STAGE.findIndex((x) => x.toLowerCase() === String(t ?? '').toLowerCase());
const RANK = { critical: 4, high: 3, medium: 2, low: 1, info: 0 };
const worse = (x, y) => ((RANK[y] ?? -1) > (RANK[x] ?? -1) ? y : x);
const isThreat = (f) => f.severity === 'critical' || f.severity === 'high';
const STROKE = { critical: 'stroke-sev-critical', high: 'stroke-sev-high', medium: 'stroke-sev-medium', low: 'stroke-sev-low', info: 'stroke-line-strong' };
const FILL = { critical: 'bg-sev-critical', high: 'bg-sev-high', medium: 'bg-sev-medium', low: 'bg-sev-low', info: 'bg-line-strong' };

export function duration(ms) {
  if (!(ms > 0)) return 'Under a minute';
  const m = Math.round(ms / 60000);
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  if (h < 48) return `${h} h ${m % 60} min`;
  return `${Math.floor(h / 24)} days ${h % 24} h`;
}

/* Days (YYYY-MM-DD) each critical/high finding was active on, with the worst severity that day. */
export function threatDays(findings, stories) {
  const out = {};
  /* Story steps keep reviewed findings too, so a day stays marked after its finding is cleared. */
  for (const st of stories ?? [])
    for (const step of st.steps ?? []) {
      if (!step.time || !isThreat({ severity: step.severity ?? st.severity })) continue;
      const k = step.time.slice(0, 10);
      out[k] = worse(out[k], step.severity ?? st.severity);
    }
  for (const f of findings ?? []) {
    if (!isThreat(f) || !f.first) continue;
    const start = new Date(f.first.slice(0, 10) + 'T00:00:00Z');
    const end = new Date((f.last ?? f.first).slice(0, 10) + 'T00:00:00Z');
    for (let d = start, i = 0; d <= end && i < 400; d = new Date(d.getTime() + 86400000), i++) {
      const k = d.toISOString().slice(0, 10);
      out[k] = worse(out[k], f.severity);
    }
  }
  return out;
}

/* ── Impact ────────────────────────────────────────────────────────────── */
export function Impact({ a, findings, identities }) {
  const { caseId, go, rev } = useCaseNav();
  const threat = useMemo(() => (findings ?? []).filter(isThreat), [findings]);
  const taken = useMemo(
    () => (identities ?? []).filter((x) => x.max_severity === 'critical' || x.max_severity === 'high').sort((x, y) => (RANK[y.max_severity] ?? 0) - (RANK[x.max_severity] ?? 0) || y.findings - x.findings),
    [identities],
  );
  const actors = taken.slice(0, 5).map((x) => x.actor);
  /* What those identities changed: their write actions, by name. */
  const writes = useQuery(
    async (signal) => {
      const lists = await Promise.all(actors.map((actor) => fetchEventValues(caseId, 'event_name', { actor, writes: '1' }, signal)));
      const sum = {};
      for (const l of lists) for (const v of l?.values ?? []) sum[v.value] = (sum[v.value] ?? 0) + v.count;
      return Object.entries(sum)
        .map(([value, count]) => ({ value, count }))
        .sort((x, y) => y.count - x.count);
    },
    [caseId, actors.join('|'), rev],
    { enabled: actors.length > 0 },
  );
  if (!findings || !identities) return <Panel className="h-40 animate-pulse" aria-busy="true" />;
  if (!threat.length && !a.stories.length) return <AllClear a={a} findings={findings} />;

  /* Dwell spans both open threat findings and attack stories (a story can hold reviewed findings). */
  const first = [...threat.map((f) => f.first), ...a.stories.map((st) => st.first)].filter(Boolean).sort()[0];
  const last = [...threat.map((f) => f.last ?? f.first), ...a.stories.map((st) => st.last ?? st.first)].filter(Boolean).sort().at(-1);
  const ips = [...new Set(a.stories.flatMap((st) => st.ips.map((x) => x.ip)))];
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
  const changes = writes.data ?? [];
  const changeTotal = changes.reduce((s, x) => s + x.count, 0);
  const worst = threat.some((f) => f.severity === 'critical') ? 'critical' : 'high';
  return (
    <section aria-labelledby="impact-h" className={cn('overflow-hidden rounded-[10px] border bg-surface shadow-[var(--t-shadow-sm)]', worst === 'critical' ? 'border-sev-critical/50' : 'border-sev-high/50')}>
      <div className={cn('flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3.5', worst === 'critical' ? 'bg-sev-critical-soft' : 'bg-sev-high-soft')}>
        <AlertOctagon aria-hidden="true" className={cn('size-5 shrink-0', SEV[worst].text)} />
        <div className="min-w-0 flex-1">
          <h2 id="impact-h" className={cn('text-[15px] font-semibold', SEV[worst].text)}>
            Attack impact
          </h2>
          <p className="text-[12.5px] text-ink-2">
            {a.verdict === 'Compromised' ? 'An attacker reached their goal in this account. Here is what they had, how long, and what they changed.' : 'High-severity activity in these logs. If it was not your team, this is what an attacker had and changed.'}
          </p>
        </div>
        {a.stories.length > 0 && (
          <Button size="sm" variant="secondary" icon={ArrowRight} onClick={() => go('stories')}>
            {a.stories.length} attack {a.stories.length === 1 ? 'story' : 'stories'}
          </Button>
        )}
      </div>

      <div className="grid grid-cols-2 gap-px border-b border-line bg-line sm:grid-cols-3 xl:grid-cols-5">
        <Kpi icon={Fingerprint} label="Identities taken over" value={n(taken.length)} sub={`of ${n(identities.length)} in the logs`} tone={worst} onClick={() => go('identities')} />
        <Kpi icon={KeyRound} label="Resources hit" value={n(targets.length)} sub="named in high-severity findings" tone={worst} onClick={() => go('findings', { min: 'high' })} />
        <Kpi icon={Globe2} label="Attacker IPs" value={ips.length ? n(ips.length) : '-'} sub={ips.length ? ips.slice(0, 2).join(', ') + (ips.length > 2 ? ', …' : '') : 'none tied to an attack story'} tone={ips.length ? worst : null} />
        <Kpi icon={Timer} label="Attacker active for" value={first ? duration(new Date(last) - new Date(first)) : '-'} sub={first ? `${ts(first, { date: true })} → ${ts(last)} UTC` : ''} tone={worst} onClick={first ? () => go('events', { from: first, to: last }) : undefined} />
        <Kpi icon={PencilLine} label="Changes they made" value={writes.status === 'loading' ? '…' : n(changeTotal)} sub={actors.length ? `write actions by ${actors.length === 1 ? 'that identity' : `those ${actors.length} identities`}` : 'no identity taken over'} tone={changeTotal ? worst : null} />
      </div>

      <KillChain findings={findings} stories={a.stories} />

      <div className="grid gap-px bg-line lg:grid-cols-3">
        <Block title="Identities taken over" empty="No identity has a critical or high finding.">
          {taken.slice(0, 6).map((x) => (
            <Row key={x.actor} onClick={() => go('events', { actor: x.actor })} title={`Open the events of ${x.actor}`}>
              <SevTag value={x.max_severity} />
              <span className="min-w-0 flex-1 truncate font-mono text-[12px] text-ink" title={x.actor}>
                {short(x.actor)}
              </span>
              <span className="shrink-0 text-[11.5px] text-ink-3 tabular-nums">
                {n(x.findings)} findings · {n(x.events)} events
              </span>
            </Row>
          ))}
        </Block>
        <Block title="What they changed" empty={writes.status === 'loading' ? 'Counting…' : 'No write actions by those identities.'}>
          {changes.slice(0, 7).map((x) => (
            <Row key={x.value} onClick={() => go('events', { event_name: x.value, writes: '1' })} title={`Open the ${x.value} events`}>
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
        <Block title="What was hit" empty="No resource is named in the high-severity findings.">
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
    </section>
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

function Block({ title, empty, children }) {
  const has = Array.isArray(children) ? children.length > 0 : Boolean(children);
  return (
    <div className="min-w-0 bg-surface px-4 py-3">
      <h3 className="mb-1.5 text-[12px] font-semibold text-ink-2">{title}</h3>
      {has ? <ul className="flex flex-col">{children}</ul> : <p className="py-3 text-[12px] text-ink-3">{empty}</p>}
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

/* The twelve MITRE ATT&CK stages; the ones these findings reached are lit. */
function KillChain({ findings, stories }) {
  const { go } = useCaseNav();
  const by = {};
  for (const f of findings) {
    const i = stageOf(f.tactic);
    if (i < 0) continue;
    by[i] ??= { n: 0, sev: 'info' };
    by[i].n += 1;
    by[i].sev = worse(by[i].sev, f.severity);
  }
  for (const st of stories)
    for (const t of st.tactics ?? []) {
      const i = stageOf(t);
      if (i < 0) continue;
      by[i] ??= { n: 0, sev: 'info' };
      by[i].sev = worse(by[i].sev, st.severity);
    }
  const far = Math.max(-1, ...Object.keys(by).map(Number).filter((i) => RANK[by[i].sev] >= 3));
  return (
    <div className="border-b border-line px-5 py-3.5">
      <p className="mb-2 text-[12px] font-semibold text-ink-2">
        How far they got{far >= 0 ? <span className="font-normal text-ink-3"> · as far as {STAGE[far]}</span> : null}
      </p>
      <ol className="flex flex-wrap items-center gap-1" aria-label="Attack stages reached">
        {STAGE.map((name, i) => {
          const hit = by[i];
          return (
            <li key={name} className="flex items-center gap-1">
              {i > 0 && <ChevronRight aria-hidden="true" className={cn('size-3', hit ? 'text-ink-2' : 'text-line-strong')} />}
              <button
                type="button"
                disabled={!hit}
                onClick={() => (hit.n ? go('findings', { q: name, min: 'low' }) : go('stories'))}
                title={!hit ? `Nothing seen in ${name}` : hit.n ? `${hit.n} open finding${hit.n === 1 ? '' : 's'} in ${name}` : `${name} is part of an attack story`}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11.5px] font-medium',
                  hit ? cn(sevOf(hit.sev).soft, sevOf(hit.sev).border, 'hover:brightness-95') : 'border-dashed border-line text-ink-3',
                )}
              >
                {name}
                {hit?.n > 0 && <span className="tabular-nums">{hit.n}</span>}
              </button>
            </li>
          );
        })}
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
  const tactics = Object.values(
    findings.reduce((m, f) => {
      const k = f.tactic || 'Other';
      const t = (m[k] ??= { k, n: 0, sev: 'info' });
      t.n += 1;
      t.sev = worse(t.sev, f.severity);
      return m;
    }, {}),
  ).sort((x, y) => y.n - x.n);
  const nature = identities.reduce((m, x) => ((m[x.nature || 'unknown'] = (m[x.nature || 'unknown'] ?? 0) + 1), m), {});
  const risky = identities.filter((x) => x.findings > 0).length;
  const failRate = s.events ? s.errors / s.events : 0;
  return (
    <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
      <Panel>
        <PanelHeader prominence="quiet" title="Findings by severity" subtitle="Open findings; cleared ones are left out." />
        <Donut
          parts={['critical', 'high', 'medium', 'low', 'info'].filter((k) => sevCount[k]).map((k) => ({ k, v: sevCount[k], label: k === 'info' ? 'Info' : SEV[k].label, cls: STROKE[k], dot: FILL[k], on: () => go('findings', { min: k === 'info' ? 'low' : k }) }))}
          center={n(findings.length)}
          caption="findings"
        />
      </Panel>
      <Panel>
        <PanelHeader prominence="quiet" title="Findings by attack stage" subtitle="Colour: the worst finding in that stage." />
        <ul className="mt-3 flex flex-col gap-1.5">
          {tactics.slice(0, 7).map((t) => (
            <li key={t.k}>
              <button type="button" onClick={() => go('findings', { q: t.k, min: 'low' })} className="group w-full text-left">
                <span className="flex justify-between gap-2 text-[12px]">
                  <span className="truncate text-ink-2 group-hover:text-aws-link">{t.k}</span>
                  <span className="text-ink tabular-nums">{t.n}</span>
                </span>
                <span className="mt-0.5 block h-1.5 overflow-hidden rounded-full bg-surface-3">
                  <span className={cn('block h-full rounded-full', FILL[t.sev])} style={{ width: `${(t.n / tactics[0].n) * 100}%` }} />
                </span>
              </button>
            </li>
          ))}
          {!tactics.length && <li className="py-6 text-center text-[12px] text-ink-3">No findings.</li>}
        </ul>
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
