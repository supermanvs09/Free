import { useMemo, useState } from 'react';
import { Activity, ChevronRight, Clock3, Globe2, Info, RefreshCw, ShieldCheck, TriangleAlert, Users } from 'lucide-react';
import { Button } from '../../ui/Button';
import { Panel, PanelHeader } from '../../ui/Panel';
import { cn } from '../../ui/cn';
import { SectionCards } from './Sections';
import { IpChip, Pill, SEV, SEV_ORDER, SevTag, VERDICT, ago, n, sevOf, short, ts, useCaseNav } from './caseKit';

/* A story's left edge, in its severity's colour. */
const RAIL = { critical: 'before:bg-sev-critical', high: 'before:bg-sev-high', medium: 'before:bg-sev-medium', low: 'before:bg-sev-low' };

/*
 * Overview: the verdict and why, the attack stories, and how complete the
 * logs are. Every number here is counted from the case's events, so it
 * matches the Findings, Identities, Events and Files tabs.
 */
export function Overview({ a, s, job, onRerun }) {
  return (
    <div className="flex flex-col gap-4">
      <Verdict a={a} s={s} job={job} onRerun={onRerun} />
      {job?.state === 'running' && <Job job={job} />}
      <SectionCards a={a} s={s} />
      <Stories a={a} />
      <LogData s={s} a={a} />
      <Daily s={s} />
      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <CoverageCard c={a.coverage} />
        <TopActivity s={s} />
      </div>
    </div>
  );
}

/* ── Verdict: the page asks three questions, this answers them ─────────── */
const ANSWER = {
  Compromised: ['Yes', 'An attack reached its goal. Treat the account as breached until the plan is done.'],
  Suspicious: ['Probably', 'High-severity activity, with no confirmed impact yet.'],
  'Needs review': ['Not proven', 'Only weaker signals. Confirm them with their owners.'],
  'No evidence of compromise': ['No sign of it', 'Nothing in these logs points to an attacker.'],
};
const STAGE = ['Initial access', 'Execution', 'Persistence', 'Privilege escalation', 'Defense evasion', 'Credential access', 'Discovery', 'Lateral movement', 'Collection', 'Command and control', 'Exfiltration', 'Impact'];
/* How far along the kill chain a story got (MITRE names, any letter case). */
const depth = (st) => Math.max(-1, ...st.tactics.map((t) => STAGE.findIndex((x) => x.toLowerCase() === String(t).toLowerCase())));
const COVER = { good: ['Good', 'text-low'], partial: ['Partly', 'text-medium'], poor: ['Poorly', 'text-critical'] };

function Verdict({ a, s, job, onRerun }) {
  const { go } = useCaseNav();
  const v = VERDICT[a.verdict] ?? VERDICT['Needs review'];
  const [yes, why] = ANSWER[a.verdict] ?? [a.verdict ?? 'Unknown', 'See the findings below.'];
  const banner = a.stale
    ? 'New logs were added after this analysis.'
    : a.review_pending
      ? 'Reviews changed after this analysis: the verdict does not count them yet.'
      : a.outdated
        ? 'Detection rules were updated after this analysis.'
        : null;
  const stories = [...a.stories].sort((x, y) => depth(y) - depth(x));
  const far = stories.length ? STAGE[depth(stories[0])] : null;
  const reached = far ? stories.filter((st) => STAGE[depth(st)] === far).length : 0;
  const [cover, coverTone] = COVER[a.coverage.level] ?? COVER.partial;
  const integ = a.coverage.integrity;
  const jump = (id) => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  return (
    <section aria-label="Verdict" className="overflow-hidden rounded-[10px] border border-line bg-surface shadow-[var(--t-shadow-sm)]">
      <div className="grid divide-y divide-line lg:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)_minmax(0,1fr)] lg:divide-x lg:divide-y-0">
        <Answer q="Did an attacker get in?" a={yes} tone={v.tone}>
          <p>{why}</p>
          <p className="mt-3 flex flex-wrap gap-x-3 gap-y-1">
            {SEV_ORDER.map((k) => (
              <button key={k} type="button" onClick={() => go('findings', { min: k })} className="inline-flex items-center gap-1.5 rounded-sm hover:text-aws-link hover:underline" title={`Show ${SEV[k].label.toLowerCase()} findings and worse`}>
                <span aria-hidden="true" className={cn('size-2 rounded-full', SEV[k].bar)} />
                <span className="font-semibold text-ink tabular-nums">{a.counts[k]}</span> {SEV[k].label.toLowerCase()}
              </button>
            ))}
          </p>
        </Answer>
        <Answer q="How far did they get?" a={far ? `As far as ${far}` : 'No attack chain'} tone={far ? 'text-ink' : 'text-ink-3'}>
          {far ? (
            <>
              <p>
                {reached} of {stories.length} attack{stories.length === 1 ? '' : 's'} got this far.
                {!stories.some((st) => st.label === 'Confirmed') && ` ${stories.length === 1 ? 'It is not' : 'None is'} confirmed: ${stories.length === 1 ? 'it' : 'they'} may be benign.`}
              </p>
              <ul className="mt-2.5 flex flex-col">
                {stories.slice(0, 3).map((st) => (
                  <li key={st.id} className="border-t border-line/70 first:border-t-0">
                    <button type="button" onClick={() => jump(`story-${st.id}`)} className="group flex w-full items-center gap-2 py-1.5 text-left text-ink">
                      <span aria-hidden="true" className={cn('size-2 shrink-0 rounded-full', sevOf(st.severity).bar)} />
                      <span className="min-w-0 flex-1 truncate group-hover:text-aws-link group-hover:underline">{st.title}</span>
                      <span className="shrink-0 text-[11.5px] text-ink-3">{STAGE[depth(st)]}</span>
                    </button>
                  </li>
                ))}
              </ul>
              {stories.length > 3 && (
                <button type="button" onClick={() => jump('stories-h')} className="mt-1 text-[12px] font-medium text-aws-link hover:underline">
                  All {stories.length} attacks below
                </button>
              )}
            </>
          ) : (
            <p>No findings link up into an attack sequence.</p>
          )}
        </Answer>
        <Answer q="How complete are the logs?" a={cover} tone={coverTone}>
          <p>
            {s.days_total} days of logs{s.days_total < 85 ? ', about 90 are needed for a full review' : ''}.{' '}
            {!integ.digests ? 'No digest files, so integrity cannot be proven.' : integ.verified != null ? `${n(integ.verified)} files verified against ${n(integ.digests)} digests.` : `${n(integ.digests)} digest file${integ.digests === 1 ? '' : 's'}: the integrity check is among the findings.`}
          </p>
          {a.coverage.notes.length > 0 && (
            <button type="button" onClick={() => jump('coverage')} className="mt-3 text-[12px] font-medium text-aws-link hover:underline">
              {a.coverage.notes.length} gap{a.coverage.notes.length === 1 ? '' : 's'} to know about
            </button>
          )}
        </Answer>
      </div>
      <div className="flex flex-wrap items-center gap-x-1.5 gap-y-2 border-t border-line bg-surface-2/60 px-5 py-2 text-[11.5px] text-ink-3">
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
    </section>
  );
}

function Answer({ q, a, tone, children }) {
  return (
    <div className="min-w-0 px-5 py-4">
      <h2 className="text-[12px] font-medium text-ink-3">{q}</h2>
      <p className={cn('mt-1 text-[22px] leading-tight font-semibold tracking-[-0.02em]', tone)}>{a}</p>
      <div className="mt-2 text-[12.5px] leading-relaxed text-ink-2">{children}</div>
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

/* ── Attack stories ────────────────────────────────────────────────────── */
function Stories({ a }) {
  if (!a.stories.length) return null;
  return (
    <section aria-labelledby="stories-h">
      <h2 id="stories-h" className="scroll-mt-24 mb-2 flex items-center gap-1.5 text-[11px] font-semibold tracking-[0.07em] text-ink-3 uppercase">
        <Activity aria-hidden="true" className="size-3.5" /> Attack stories ({a.stories.length})
      </h2>
      <div className="flex flex-col gap-3">
        {a.stories.map((s) => (
          <Story key={s.id} s={s} />
        ))}
      </div>
    </section>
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

/* ── Log data ──────────────────────────────────────────────────────────── */
function LogData({ s, a }) {
  const { go } = useCaseNav();
  const src = s.by_source;
  /* Each tile's small line holds the links: a click opens those events. */
  const list = (items, key, label) =>
    items.map((x, i) => (
      <span key={x.v}>
        {i > 0 && ', '}
        <L onClick={() => go('events', { [key]: x.v })} title={`Show events in ${label} ${x.name ?? x.v}`}>
          {x.name ?? x.v}
        </L>
      </span>
    ));
  const tiles = [
    {
      label: 'Events',
      v: n(s.events),
      sub: s.errors ? (
        <L onClick={() => go('events', { errors: '1' })} title="Show events that failed">
          {n(s.errors)} with errors
        </L>
      ) : (
        'No errors'
      ),
      go: () => go('events'),
    },
    {
      label: 'Time span',
      v: `${s.days_total} days`,
      sub: `${ts(s.first).slice(0, 10)} → ${ts(s.last).slice(0, 10)}`,
    },
    {
      label: 'Days without events',
      v: s.gap_days.length,
      sub: s.gap_days.length ? s.gap_days.map((d) => d.slice(5)).join(', ') : 'None',
      warn: s.gap_days.length > 0,
    },
    {
      label: 'Identities',
      v: n(s.distinct_actors),
      sub: <L onClick={() => go('identities')}>{a.identities.total} shown in Identities</L>,
      go: () => go('identities'),
    },
    {
      label: 'Accounts',
      v: s.accounts.length,
      sub: list(s.accounts, 'account', 'account'),
      title: s.accounts.map((x) => x.name ?? x.v).join(', '),
    },
    {
      label: 'Regions',
      v: s.regions.length,
      sub: list(s.regions, 'region', 'region'),
      title: s.regions.map((x) => x.v).join(', '),
    },
    {
      label: 'From trail files',
      v: n(src.trail),
      sub: (
        <L onClick={() => go('files')}>
          Event history {n(src.event_history)} · export {n(src.export)}
        </L>
      ),
      go: () => go('files'),
    },
    {
      label: 'Digest files',
      v: n(s.digests),
      sub: s.digests ? 'Integrity can be proven' : 'Integrity cannot be proven',
      warn: !s.digests,
      go: () => go('files'),
    },
  ];
  return (
    <section aria-label="Log data">
      <h2 className="mb-2 text-[11px] font-semibold tracking-[0.07em] text-ink-3 uppercase">Log data</h2>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 2xl:grid-cols-8">
        {tiles.map((t) => (
          <div key={t.label} className="min-w-0 rounded-[10px] border border-line bg-surface px-3 py-2.5">
            <p className="text-[11px] text-ink-3">{t.label}</p>
            {t.go ? (
              <button type="button" onClick={t.go} className={cn('mt-0.5 block text-[16px] leading-tight font-semibold hover:text-aws-link', t.warn ? 'text-sev-medium-ink' : 'text-ink')} data-numeric="">
                {t.v}
              </button>
            ) : (
              <p className={cn('mt-0.5 text-[16px] leading-tight font-semibold', t.warn ? 'text-sev-medium-ink' : 'text-ink')} data-numeric="">
                {t.v}
              </p>
            )}
            <p className="mt-0.5 truncate text-[11px] text-ink-3" title={t.title ?? (typeof t.sub === 'string' ? t.sub : undefined)}>
              {t.sub}
            </p>
          </div>
        ))}
      </div>
    </section>
  );
}

/* ── Events per day ────────────────────────────────────────────────────── */
function Daily({ s }) {
  const { go } = useCaseNav();
  const [table, setTable] = useState(false);
  const peak = Math.max(1, ...s.daily.map((d) => d.n));
  const h = (v) => (v ? Math.max(3, (Math.log10(v + 1) / Math.log10(peak + 1)) * 100) : 0);
  const step = Math.ceil(s.daily.length / 8);
  const openDay = (day) => go('events', { from: day, to: day });
  return (
    <Panel>
      <PanelHeader
        prominence="quiet"
        title="Events per day (UTC)"
        subtitle="Bar height on a log scale, so quiet days stay visible next to bursts. Click a day to open its events."
        actions={
          <Button size="sm" variant="ghost" onClick={() => setTable((x) => !x)}>
            {table ? 'Show as chart' : 'Show as table'}
          </Button>
        }
      />
      {table ? (
        <div className="mt-3 max-h-[320px] overflow-auto rounded-[8px] border border-line">
          <table className="w-full text-[12px]">
            <thead>
              <tr className="text-left text-[11px] text-ink-3">
                <th className="sticky top-0 bg-surface-2 px-3 py-1.5 font-medium">Day</th>
                <th className="sticky top-0 bg-surface-2 px-3 py-1.5 text-right font-medium">Events</th>
              </tr>
            </thead>
            <tbody>
              {s.daily.map((d) => (
                <tr key={d.day} className="border-t border-line/70 hover:bg-surface-2/60">
                  <td className="px-3 py-1">
                    <button type="button" className="font-mono hover:text-aws-link hover:underline" onClick={() => openDay(d.day)}>
                      {d.day}
                    </button>
                    {!d.n && <span className="ml-2 text-medium">no events</span>}
                  </td>
                  <td className="px-3 py-1 text-right" data-numeric="">
                    {n(d.n)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="mt-4">
          <div className="flex h-28 items-end gap-[2px] border-b border-line" role="img" aria-label={`Events per day over ${s.daily.length} days`}>
            {s.daily.map((d) => (
              <button key={d.day} type="button" onClick={() => openDay(d.day)} title={`${d.day}: ${n(d.n)} events${d.n ? '' : ' (no events: a gap in the logs)'}`} className="group flex h-full min-w-0 flex-1 flex-col justify-end">
                {d.n ? <span className="rounded-t-[2px] bg-aws-chart/75 group-hover:bg-aws-chart" style={{ height: `${h(d.n)}%` }} /> : <span className="h-2 rounded-t-[1px] bg-medium/70" />}
              </button>
            ))}
          </div>
          <div className="mt-1 flex gap-[2px] text-[10.5px] text-ink-3">
            {s.daily.map((d, i) => (
              <span key={d.day} className="min-w-0 flex-1 overflow-visible whitespace-nowrap">
                {i % step === 0 ? d.day.slice(5) : ''}
              </span>
            ))}
          </div>
          <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11.5px] text-ink-3">
            <span className="flex items-center gap-1.5">
              <span aria-hidden="true" className="size-2 rounded-[2px] bg-aws-chart/75" /> Events
            </span>
            <span className="flex items-center gap-1.5">
              <span aria-hidden="true" className="size-2 rounded-[2px] bg-medium/70" /> No events (gap)
            </span>
          </p>
        </div>
      )}
    </Panel>
  );
}

/* ── Coverage and integrity ────────────────────────────────────────────── */
const LEVEL = {
  good: ['Good', 'text-low', 'bg-low-soft/80'],
  partial: ['Partial', 'text-medium', 'bg-medium-soft/80'],
  poor: ['Poor', 'text-critical', 'bg-critical-soft/80'],
};
function CoverageCard({ c }) {
  const [label, tone, bg] = LEVEL[c.level] ?? LEVEL.partial;
  const integ = c.integrity;
  return (
    <Panel id="coverage" className="scroll-mt-24">
      <PanelHeader prominence="quiet" title="Coverage and integrity" actions={<span className={cn('rounded-full px-2 py-0.5 text-[11.5px] font-semibold', tone, bg)}>{label}</span>} />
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
          Trail {n(c.sources.trail)} · Event history {n(c.sources.event_history)} · Export {n(c.sources.export)}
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

/* ── Top activity ──────────────────────────────────────────────────────── */
function TopActivity({ s }) {
  const lists = useMemo(
    () => [
      ['Identity types', 'type', s.identity_types, (v) => v],
      ['Top identities', 'actor', s.top_actors, short],
      ['Top services', 'source', s.top_event_sources, (v) => v],
      ['Top source IPs', 'ip', s.top_ips, (v) => v],
      ['Top errors', 'error', s.top_errors, (v) => v],
      ['Regions', 'region', s.regions, (v) => v],
    ],
    [s],
  );
  return (
    <Panel>
      <PanelHeader prominence="quiet" title="Top activity" subtitle="Click a row to open those events." />
      <div className="mt-3 grid gap-x-6 gap-y-4 sm:grid-cols-2 2xl:grid-cols-3">
        {lists.map(([title, k, rows, fmt]) => (
          <TopList key={title} title={title} k={k} rows={rows.slice(0, 6)} fmt={fmt} total={s.events} />
        ))}
      </div>
    </Panel>
  );
}
function TopList({ title, k, rows, fmt, total }) {
  const { go } = useCaseNav();
  return (
    <div className="min-w-0">
      <h3 className="text-[11.5px] font-semibold text-ink-2">{title}</h3>
      {rows.length ? (
        <ul className="mt-1">
          {rows.map((r) => (
            <li key={r.v}>
              <button
                type="button"
                onClick={() => go('events', { [k]: r.v })}
                className="group relative flex w-full items-center gap-2 overflow-hidden rounded-[4px] px-1.5 py-[3px] text-left text-[12px] hover:bg-surface-2"
                title={`${r.v}${r.net ? `\n${[r.net.kind, r.net.country].filter(Boolean).join(', ')}` : ''}`}
              >
                <span aria-hidden="true" className="absolute inset-y-0.5 left-0 rounded-[3px] bg-aws-chart/15" style={{ width: `${Math.max(2, (r.n / total) * 100)}%` }} />
                <span className={cn('relative min-w-0 flex-1 truncate', k === 'actor' || k === 'ip' ? 'font-mono text-[11.5px]' : '', r.net?.hostile && 'text-sev-critical-ink')}>{fmt(r.v)}</span>
                {r.net && <span className="relative hidden shrink-0 truncate text-[11px] text-ink-3 sm:inline">{r.net.kind}</span>}
                <span className="relative shrink-0 text-ink-3" data-numeric="">
                  {n(r.n)}
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-1 px-1.5 text-[12px] text-ink-3">None</p>
      )}
    </div>
  );
}
