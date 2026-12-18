import { useMemo, useState } from 'react';
import { ArrowRight, ChevronRight, Clock3, Globe2, Info, RefreshCw, ShieldCheck, TriangleAlert, Users } from 'lucide-react';
import { fetchEventValues, fetchFindings, fetchIdentities } from '../../lib/api/assessment';
import { useQuery } from '../../lib/hooks';
import { Button } from '../../ui/Button';
import { Panel, PanelHeader } from '../../ui/Panel';
import { Tabs } from '../../ui/Tabs';
import { cn } from '../../ui/cn';
import { Analytics, BlastRadius, Verdict, useAttack } from './Impact';
import { AttackTimeline, Respond } from './Incident';
import { IpChip, Pill, SEV_ORDER, SevTag, ago, n, sevOf, short, ts, useCaseNav } from './caseKit';

/* A story's left edge, in its severity's colour. */
const RAIL = { critical: 'before:bg-sev-critical', high: 'before:bg-sev-high', medium: 'before:bg-sev-medium', low: 'before:bg-sev-low' };

/*
 * Overview, in the order incident consoles use (Defender, Datadog, Expel's
 * findings report): the verdict; what happened and what to do; the blast
 * radius; then what the logs cover. Every number is counted from the case's
 * rows, so it matches the tabs.
 */
export function Overview({ a, s, job, onRerun }) {
  const { caseId, rev } = useCaseNav();
  const fq = useQuery((signal) => fetchFindings(caseId, { status: 'open', min: 'low' }, signal), [caseId, rev]);
  const iq = useQuery((signal) => fetchIdentities(caseId, signal), [caseId, rev]);
  const findings = fq.data?.findings;
  const identities = iq.data?.identities;
  const x = useAttack(a, findings, identities);
  const ready = findings && identities;
  return (
    <div className="flex flex-col gap-4">
      <StatusStrip a={a} job={job} onRerun={onRerun} />
      {job?.state === 'running' && <Job job={job} />}
      <Verdict a={a} findings={findings} identities={identities} x={x} />
      {ready && x.active && (
        <Section id="what-h" title="Activity and response" desc="When the incidents happened against all account activity, and what the findings say to do.">
          <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_380px]">
            <AttackTimeline a={a} s={s} findings={findings} />
            <Respond findings={findings} />
          </div>
        </Section>
      )}
      {ready && x.active && (
        <Section id="blast-h" title="Blast radius" desc="Identities with critical or high findings, the IPs they called from, what their findings name, and their write calls. Click any value for its events.">
          <BlastRadius x={x} />
        </Section>
      )}
      <Section id="logs-h" title="About these logs" desc="What the case covers, who is busiest in it, and what it can prove.">
        {ready && !x.active && <AttackTimeline a={a} s={s} findings={findings} />}
        <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
          <LogsCard s={s} a={a} />
          <TopActivity s={s} a={a} identities={identities} />
        </div>
        <Analytics s={s} findings={findings} identities={identities} />
      </Section>
    </div>
  );
}

/* A page section: its heading outranks the panel titles inside it. */
function Section({ id, title, desc, children }) {
  return (
    <section aria-labelledby={id} className="mt-4 flex flex-col gap-3">
      <header className="border-b border-line pb-2">
        <h2 id={id} className="text-[17px] font-semibold tracking-[-0.01em] text-ink">
          {title}
        </h2>
        {desc && <p className="mt-0.5 text-[12.5px] text-ink-3">{desc}</p>}
      </header>
      {children}
    </section>
  );
}

/* ── Status: when the analysis ran, and whether it is out of date ─────── */
function StatusStrip({ a, job, onRerun }) {
  const { go } = useCaseNav();
  const banner = a.stale
    ? 'New logs were added after this analysis.'
    : a.review_pending
      ? 'Reviews changed after this analysis: the verdict does not count them yet.'
      : a.outdated
        ? 'Detection rules were updated after this analysis.'
        : null;
  return (
    <div className="flex flex-wrap items-center gap-x-1.5 gap-y-2 rounded-[10px] border border-line bg-surface-2/60 px-4 py-2 text-[11.5px] text-ink-3">
      <Clock3 aria-hidden="true" className="size-3.5" />
      <span title={`${ts(a.ran_at, { seconds: true })} UTC`}>Analysed {ago(a.ran_at)}</span>· {n(a.events_analyzed)} events · {a.rules} rules + behaviour checks · {a.seconds}s
      {a.cleared > 0 && (
        <>
          ·{' '}
          <button type="button" onClick={() => go('findings', { status: 'cleared' })} className="hover:text-aws-link hover:underline">
            {a.cleared} reviewed and cleared
          </button>
        </>
      )}
      {banner && job?.state !== 'running' && (
        <span className="ml-auto flex items-center gap-2 text-ink">
          <Info aria-hidden="true" className="size-3.5 text-medium" />
          {banner}
          <Button size="sm" variant="secondary" icon={RefreshCw} onClick={onRerun}>
            Re-run now
          </Button>
        </span>
      )}
    </div>
  );
}

/* The service reports its stage by name and number; the list shows those
   it names, or just the current one. */
function Job({ job }) {
  const R = 22;
  const C = 2 * Math.PI * R;
  const pct = Math.max(0, Math.min(100, Math.round(Number(job.pct) || 0)));
  const names = Array.isArray(job.stages) ? job.stages : null;
  const total = names ? names.length : Number(job.stages) || null;
  return (
    <Panel className="flex flex-wrap items-center gap-5">
      <svg viewBox="0 0 56 56" className="size-14 shrink-0 -rotate-90" role="img" aria-label={`${pct}% done`}>
        <circle cx="28" cy="28" r={R} fill="none" strokeWidth="5" className="stroke-surface-3" />
        <circle cx="28" cy="28" r={R} fill="none" strokeWidth="5" strokeLinecap="round" className="stroke-brand transition-[stroke-dashoffset] duration-300" strokeDasharray={C} strokeDashoffset={C * (1 - pct / 100)} />
      </svg>
      <div className="min-w-0 flex-1">
        <p className="text-[13px] font-semibold text-ink">
          Analysing… {pct}%{' '}
          <span className="font-normal text-ink-3">
            {job.stage ? `· ${job.stage}` : ''}
            {total && job.stage_no ? ` (step ${job.stage_no} of ${total})` : ''}
            {job.elapsed != null ? ` · ${Math.round(job.elapsed)} s` : ''}
          </span>
        </p>
        {names && (
          <ol className="mt-2 grid gap-x-5 gap-y-1 text-[12px] sm:grid-cols-2 lg:grid-cols-3">
            {names.map((label, i) => {
              const state = i + 1 < job.stage_no ? 'done' : i + 1 === job.stage_no ? 'busy' : 'wait';
              return (
                <li key={label} className={cn('flex items-center gap-2', state === 'wait' ? 'text-ink-3' : 'text-ink')}>
                  <span aria-hidden="true" className={cn('size-1.5 rounded-full', state === 'done' ? 'bg-low' : state === 'busy' ? 'animate-pulse bg-brand' : 'bg-line-strong')} />
                  {label}
                </li>
              );
            })}
          </ol>
        )}
      </div>
    </Panel>
  );
}

/* ── Attack stories: their own tab ─────────────────────────────────────── */
export function StoriesTab({ a }) {
  const { go } = useCaseNav();
  const stories = [...a.stories].sort((x, y) => SEV_ORDER.indexOf(x.severity) - SEV_ORDER.indexOf(y.severity) || String(x.first).localeCompare(String(y.first)));
  if (!stories.length) {
    return (
      <Panel className="flex flex-col items-center gap-2 py-12 text-center">
        <ShieldCheck aria-hidden="true" className="size-7 text-low" />
        <h2 className="text-[15px] font-semibold text-ink">No attack stories</h2>
        <p className="max-w-[460px] text-[12.5px] text-ink-3">No findings link up into an attack sequence. Single findings are still listed under Findings.</p>
        <Button size="sm" variant="secondary" onClick={() => go('findings')}>
          Open findings
        </Button>
      </Panel>
    );
  }
  const confirmed = stories.filter((st) => st.label === 'Confirmed').length;
  const first = stories.map((st) => st.first).filter(Boolean).sort()[0];
  const last = stories.map((st) => st.last ?? st.first).filter(Boolean).sort().at(-1);
  const ips = new Set(stories.flatMap((st) => st.ips.map((x) => x.ip))).size;
  const actors = new Set(stories.flatMap((st) => st.actors ?? [])).size;
  return (
    <div className="flex flex-col gap-3">
      <Panel flush className="grid grid-cols-2 gap-px overflow-hidden bg-line sm:grid-cols-4">
        {[
          ['Attack stories', n(stories.length), `${n(confirmed)} confirmed`],
          ['Time span', first ? ts(first, { date: true }).slice(0, 10) : '-', last ? `to ${ts(last)} UTC` : ''],
          ['Source IPs', n(ips), 'across the stories'],
          ['Identities', n(actors), 'across the stories'],
        ].map(([k, v, sub]) => (
          <div key={k} className="bg-surface px-4 py-3">
            <p className="text-[11.5px] font-medium text-ink-3">{k}</p>
            <p className="mt-0.5 text-[20px] leading-tight font-semibold tracking-[-0.02em] text-ink tabular-nums">{v}</p>
            <p className="truncate text-[11.5px] text-ink-3">{sub}</p>
          </div>
        ))}
      </Panel>
      {stories.map((st) => (
        <Story key={st.id} s={st} />
      ))}
    </div>
  );
}

function Story({ s }) {
  const { go, openFinding } = useCaseNav();
  const [all, setAll] = useState(false);
  const steps = all ? s.steps : s.steps.slice(0, 3);
  return (
    <Panel id={`story-${s.id}`} flush className={cn('relative scroll-mt-24 overflow-hidden before:absolute before:inset-y-0 before:left-0 before:w-[3px]', RAIL[s.severity] ?? 'before:bg-line-strong')}>
      <div className="p-4">
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
          <SevTag value={s.severity} />
          <h3 className="text-[14px] font-semibold text-ink">{s.title}</h3>
          {s.label && <Pill title="How sure the analysis is that these steps belong to one attack">{s.label}</Pill>}
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[12px] text-ink-3">
          <button type="button" onClick={() => go('events', { from: s.first, to: s.last })} title="Show every event in this time window" className="flex items-center gap-1.5 hover:text-aws-link hover:underline" data-numeric="">
            <Clock3 aria-hidden="true" className="size-3.5" /> {ts(s.first)} → {ts(s.last)} UTC
          </button>
          {s.ips.length > 0 && (
            <span className="flex flex-wrap items-center gap-1.5">
              <Globe2 aria-hidden="true" className="size-3.5" />
              {s.ips.map((x) => (
                <IpChip key={x.ip} ip={x.ip} net={x.net} />
              ))}
            </span>
          )}
          <span className="flex items-center gap-1.5" title={s.actors.map(short).join('\n')}>
            <Users aria-hidden="true" className="size-3.5" /> {s.actors.length} {s.actors.length === 1 ? 'identity' : 'identities'}
          </span>
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-1">
          {s.tactics.map((t, i) => (
            <span key={t} className="flex items-center gap-1">
              {i > 0 && <ChevronRight aria-hidden="true" className="size-3 text-ink-3" />}
              <span className="rounded-full border border-line px-2 py-px text-[11px] text-ink-2">{t}</span>
            </span>
          ))}
        </div>
        <ol className="relative mt-3 ml-[5px] border-l border-line">
          {steps.map((st) => (
            <li key={`${st.finding_id}-${st.time}`} className="group relative flex items-start rounded-[6px] hover:bg-surface-2/70">
              <span aria-hidden="true" className={cn('absolute top-[11px] -left-[5px] size-[9px] rounded-full border-2 bg-surface', sevOf(st.severity).border)} />
              <button type="button" onClick={() => st.finding_id != null && openFinding(String(st.finding_id))} title="Open this finding" className="grid min-w-0 flex-1 grid-cols-1 gap-x-3 gap-y-0.5 py-1.5 pr-2 pl-4 text-left sm:grid-cols-[128px_76px_minmax(0,1fr)]">
                <span className="font-mono text-[11.5px] text-ink-3">{ts(st.time)}</span>
                <span>
                  <SevTag value={st.severity} />
                </span>
                <span className="min-w-0">
                  <span className="block text-[12.5px] font-medium text-ink">{st.title}</span>
                  <span className="block truncate text-[12px] text-ink-3">{st.summary}</span>
                </span>
              </button>
              {st.events > 0 && (
                <button
                  type="button"
                  onClick={() => go('events', { finding: String(st.finding_id) })}
                  title="Show the events behind this step"
                  className="mt-1 mr-1.5 shrink-0 rounded-[5px] px-1.5 py-0.5 text-[11.5px] whitespace-nowrap text-ink-3 hover:bg-aws-select hover:text-aws-link"
                  data-numeric=""
                >
                  {n(st.events)} {st.events === 1 ? 'event' : 'events'} →
                </button>
              )}
            </li>
          ))}
        </ol>
        {s.steps.length > 3 && (
          <button type="button" onClick={() => setAll((x) => !x)} className="mt-1 ml-4 text-[12px] font-medium text-aws-link hover:underline">
            {all ? 'Show fewer steps' : `Show all ${s.steps.length} steps`}
          </button>
        )}
      </div>
    </Panel>
  );
}

/* A link inside a tile's small line. */
function L({ onClick, children, title }) {
  return (
    <button type="button" onClick={onClick} title={title} className="rounded-[3px] text-ink-3 hover:text-aws-link hover:underline">
      {children}
    </button>
  );
}

/* ── The logs: what they hold, how complete, how trustworthy ──────────── */
const LEVEL = {
  good: ['Good', 'text-low', 'bg-low-soft/80'],
  partial: ['Partial', 'text-medium', 'bg-medium-soft/80'],
  poor: ['Poor', 'text-critical', 'bg-critical-soft/80'],
};
function LogsCard({ s, a }) {
  const { go } = useCaseNav();
  const c = a.coverage;
  const [label, tone, bg] = LEVEL[c.level] ?? LEVEL.partial;
  const integ = c.integrity;
  const list = (items, key) =>
    items.map((x, i) => (
      <span key={x.v}>
        {i > 0 && ', '}
        <L onClick={() => go('events', { [key]: x.v })} title={`Show events in ${x.name ?? x.v}`}>
          {x.name ?? x.v}
        </L>
      </span>
    ));
  const tiles = [
    ['Events', n(s.events), s.errors ? <L key="e" onClick={() => go('events', { errors: '1' })}>{n(s.errors)} failed</L> : 'none failed', () => go('events')],
    ['Time span', `${s.days_total} days`, `${ts(s.first).slice(5, 10)} → ${ts(s.last).slice(5, 10)}`],
    ['Identities', n(s.distinct_actors), <L key="i" onClick={() => go('identities')}>open list</L>, () => go('identities')],
    ['Days with no events', n(s.gap_days.length), s.gap_days.length ? s.gap_days.map((d) => d.slice(5)).join(', ') : 'no gaps', null, s.gap_days.length > 0],
  ];
  return (
    <Panel id="coverage" className="scroll-mt-24">
      <PanelHeader title="Coverage and integrity" subtitle="How much these logs hold, and whether they can be trusted." actions={<span className={cn('rounded-full px-2 py-0.5 text-[11.5px] font-semibold', tone, bg)}>{label}</span>} />
      <div className="mt-3 grid grid-cols-2 gap-px overflow-hidden rounded-[8px] border border-line bg-line sm:grid-cols-4">
        {tiles.map(([k, v, sub, on, warn]) => (
          <div key={k} className="min-w-0 bg-surface px-3 py-2">
            <p className="text-[11px] text-ink-3">{k}</p>
            {on ? (
              <button type="button" onClick={on} className="block text-[16px] leading-tight font-semibold text-ink hover:text-aws-link tabular-nums">
                {v}
              </button>
            ) : (
              <p className={cn('text-[16px] leading-tight font-semibold tabular-nums', warn ? 'text-sev-medium-ink' : 'text-ink')}>{v}</p>
            )}
            <p className="truncate text-[11px] text-ink-3">{sub}</p>
          </div>
        ))}
      </div>
      {c.notes.length > 0 && (
        <ul className="mt-3 flex flex-col gap-1.5 text-[12.5px] text-ink-2">
          {c.notes.map((x) => (
            <li key={x.text} className="flex gap-2">
              <TriangleAlert aria-hidden="true" className="mt-0.5 size-3.5 shrink-0 text-medium" />
              <span>{x.text}</span>
            </li>
          ))}
        </ul>
      )}
      <dl className="mt-3 grid grid-cols-[max-content_minmax(0,1fr)] gap-x-4 gap-y-1.5 border-t border-line pt-3 text-[12.5px]">
        <dt className="text-ink-3">Accounts</dt>
        <dd className="text-ink">{list(s.accounts, 'account')}</dd>
        <dt className="text-ink-3">Regions</dt>
        <dd className="text-ink">{list(s.regions, 'region')}</dd>
        <dt className="text-ink-3">Integrity</dt>
        <dd className={integ.digests ? 'text-ink' : 'text-medium'}>
          {integ.digests ? (
            <span className="flex items-center gap-1.5">
              <ShieldCheck aria-hidden="true" className="size-3.5 text-low" />
              {integ.verified != null
                ? `${n(integ.verified)} files verified against ${n(integ.digests)} digests · ${n(integ.modified)} changed · ${n(integ.listed_missing)} missing · signatures ${integ.signatures ?? '-'}`
                : `${n(integ.digests)} digest file${integ.digests === 1 ? '' : 's'}; the integrity result is listed with the findings.`}
            </span>
          ) : (
            'Not provable: no digest files. The logs could have been edited before upload.'
          )}
        </dd>
        <dt className="text-ink-3">Event types</dt>
        <dd className="text-ink">
          {Object.entries(c.categories)
            .map(([k, v]) => `${k} ${n(v)}`)
            .join(' · ')}
          {!c.categories.Data && <span className="text-ink-3"> · no data events</span>}
        </dd>
        <dt className="text-ink-3">Sources</dt>
        <dd className="text-ink">
          <L onClick={() => go('files')}>
            Trail {n(c.sources.trail)} · Event history {n(c.sources.event_history)} · Export {n(c.sources.export)}
          </L>
        </dd>
      </dl>
      {c.blind_spots.length > 0 && (
        <details className="mt-3 border-t border-line pt-2.5 text-[12.5px]">
          <summary className="cursor-pointer font-medium text-ink">What these logs cannot show ({c.blind_spots.length})</summary>
          <ul className="mt-1.5 flex list-disc flex-col gap-1 pl-5 text-ink-2">
            {c.blind_spots.map((b) => (
              <li key={b}>{b}</li>
            ))}
          </ul>
        </details>
      )}
    </Panel>
  );
}

/* ── Busiest in the logs ──────────────────────────────────────────────── */
/* A ranked table, one kind at a time. Normal traffic usually tops it, so the
   attacker's rows are labelled, and those below the top 8 are added under
   their own heading instead of being cut. */
const TOP_TABS = [
  ['actor', 'Identities', 'top_actors', 'Identity'],
  ['ip', 'Source IPs', 'top_ips', 'Source IP'],
  ['source', 'AWS services', 'top_event_sources', 'Service'],
  ['region', 'Regions', 'regions', 'Region'],
];
const pct = (v, of) => (of && v != null ? `${((v / of) * 100).toFixed(v / of < 0.01 ? 2 : 1)}%` : '');
function TopActivity({ s, a, identities }) {
  const { caseId, go, rev } = useCaseNav();
  const [tab, setTab] = useState('actor');
  const storyIps = useMemo(() => new Set(a.stories.flatMap((st) => st.ips.map((x) => (typeof x === 'string' ? x : x.ip)))), [a.stories]);
  const sevBy = useMemo(() => Object.fromEntries((identities ?? []).filter((x) => x.max_severity).map((x) => [x.actor, x.max_severity])), [identities]);
  const [k, , field, noun] = TOP_TABS.find((t) => t[0] === tab);
  const rows = (s[field] ?? []).slice(0, 8);
  const inTop = new Set(rows.map((r) => r.v));
  const ipCounts = useQuery((signal) => fetchEventValues(caseId, 'ip', {}, signal), [caseId, rev], { enabled: tab === 'ip' && storyIps.size > 0 });
  const ipN = (ip) => ipCounts.data?.values?.find((x) => x.value === ip)?.count;
  const flagged = (identities ?? []).filter((x) => x.max_severity === 'critical' || x.max_severity === 'high');
  const extra =
    k === 'actor'
      ? flagged.filter((x) => !inTop.has(x.actor)).map((x) => ({ v: x.actor, n: x.events }))
      : k === 'ip'
        ? [...storyIps].filter((ip) => !inTop.has(ip)).map((ip) => ({ v: ip, n: ipN(ip) }))
        : [];
  extra.sort((p, q) => (q.n ?? 0) - (p.n ?? 0));
  const max = Math.max(1, ...rows.map((r) => r.n), ...extra.map((r) => r.n ?? 0));
  /* One sentence that says what the table means for the case. */
  const flaggedEvents = flagged.reduce((sum, x) => sum + (x.events ?? 0), 0);
  const storyEvents = [...storyIps].reduce((sum, ip) => sum + (ipN(ip) ?? 0), 0);
  const insight =
    k === 'actor'
      ? flagged.length
        ? `The ${flagged.length === 1 ? 'flagged identity' : `${n(flagged.length)} flagged identities`} made ${n(flaggedEvents)} of ${n(s.events)} events (${pct(flaggedEvents, s.events)}).`
        : 'No identity here has a critical or high finding.'
      : k === 'ip'
        ? storyIps.size
          ? ipCounts.data
            ? `The ${storyIps.size === 1 ? 'IP' : `${n(storyIps.size)} IPs`} the incidents list made ${n(storyEvents)} of ${n(s.events)} events (${pct(storyEvents, s.events)}).`
            : 'Counting the incident IPs…'
          : 'No IP here is listed by an incident.'
        : `Ranked by events, out of ${n(s.events)}.`;
  const row = (r) => {
    const sev = k === 'actor' ? sevBy[r.v] : null;
    const attack = k === 'ip' && storyIps.has(r.v);
    const hot = attack || r.net?.hostile || sev === 'critical' || sev === 'high';
    const name = k === 'actor' ? short(r.v) : (r.name ?? r.v);
    return (
      <tr key={r.v} className="hover:bg-surface-2">
        <td className="max-w-0 px-3 py-2">
          <button type="button" onClick={() => go('events', { [k]: r.v })} title={`Open the events of ${r.v}`} className={cn('block max-w-full truncate text-left hover:text-aws-link', (k === 'actor' || k === 'ip') && 'font-mono text-[12px]', hot ? 'font-medium text-ink' : 'text-ink-2')}>
            {name}
          </button>
        </td>
        <td className="px-3 py-2">
          <span className="flex flex-wrap items-center gap-1.5">
            {sev && <SevTag value={sev} />}
            {attack && <span className="rounded-full bg-sev-critical-soft px-1.5 py-px text-[10.5px] font-semibold text-sev-critical-ink">In an incident</span>}
            {r.net && <span className={cn('text-[11.5px]', r.net.hostile ? 'text-sev-critical-ink' : 'text-ink-3')}>{[r.net.kind, r.net.country].filter(Boolean).join(', ')}</span>}
          </span>
        </td>
        <td className="px-3 py-2 text-right text-[12.5px] text-ink tabular-nums">{r.n == null ? '…' : n(r.n)}</td>
        <td className="w-[120px] px-3 py-2">
          <span className="flex items-center gap-2">
            <span aria-hidden="true" className="block h-1.5 flex-1 overflow-hidden rounded-full bg-surface-3">
              <span className={cn('block h-full rounded-full', hot ? 'bg-sev-critical' : 'bg-aws-chart/70')} style={{ width: `${Math.max(2, ((r.n ?? 0) / max) * 100)}%` }} />
            </span>
            <span className="w-11 text-right text-[11.5px] text-ink-3 tabular-nums">{pct(r.n, s.events)}</span>
          </span>
        </td>
      </tr>
    );
  };
  return (
    <Panel flush>
      <div className="px-4 pt-4">
        <PanelHeader title="Busiest in these logs" subtitle={`Who and what made the most calls.${flagged.length || storyIps.size ? ' Red rows have a critical or high finding or are listed by an incident;' : ''} Click a name for its events.`} />
      </div>
      <div className="mt-2 border-b border-line px-2">
        <Tabs size="sm" tabs={TOP_TABS.map(([value, label]) => ({ value, label }))} value={tab} onChange={setTab} />
      </div>
      <p className="px-4 pt-3 text-[12.5px] text-ink-2">{insight}</p>
      <div className="overflow-x-auto px-1 pb-2">
        <table className="mt-1 w-full min-w-[460px] table-fixed text-left text-[12.5px]">
          <thead>
            <tr className="border-b border-line text-[11.5px] text-ink-3">
              <th scope="col" className="px-3 py-2 font-medium">{noun}</th>
              <th scope="col" className="w-[30%] px-3 py-2 font-medium">{k === 'ip' ? 'Network' : k === 'actor' ? 'Worst finding' : ''}</th>
              <th scope="col" className="w-[76px] px-3 py-2 text-right font-medium">Events</th>
              <th scope="col" className="w-[120px] px-3 py-2 font-medium">Share</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line/70">
            {rows.map(row)}
            {extra.length > 0 && (
              <tr>
                <td colSpan={4} className="bg-sev-critical-soft/40 px-3 py-1.5 text-[11.5px] font-semibold text-sev-critical-ink">
                  Also in the attack, below the top {rows.length}
                </td>
              </tr>
            )}
            {extra.slice(0, 6).map(row)}
            {!rows.length && (
              <tr>
                <td colSpan={4} className="px-3 py-3 text-[12px] text-ink-3">
                  None
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {k === 'actor' && (
        <div className="border-t border-line px-4 py-2">
          <Button size="sm" variant="ghost" icon={ArrowRight} onClick={() => go('identities')}>
            All {n(s.distinct_actors)} identities
          </Button>
        </div>
      )}
    </Panel>
  );
}
