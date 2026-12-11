import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Activity, ArrowRight, ChevronRight, Clock3, Globe2, Info, RefreshCw, ShieldCheck, TriangleAlert, Users } from 'lucide-react';
import { fetchAttacks } from '../../lib/api/assessment';
import { useQuery } from '../../lib/hooks';
import { Button } from '../../ui/Button';
import { Panel, PanelHeader } from '../../ui/Panel';
import { cn } from '../../ui/cn';
import { DepthMatrix } from './Depth';
import { RAIL } from './parts';
import { IpChip, Pill, SEV, SEV_ORDER, SevTag, VERDICT, ago, n, short, ts, useCaseNav } from './caseKit';

/*
 * Overview: the verdict and why, the attack stories, and how complete the
 * logs are. Every number here is counted from the case's events, so it
 * matches the Findings, Identities, Events and Files tabs.
 */
export function Overview({ a, s, job, onRerun }) {
  const showDepth = a.stories.some((x) => x.attack_id);
  return (
    <div className="flex flex-col gap-4">
      <Verdict a={a} job={job} onRerun={onRerun} />
      {job?.state === 'running' && <Job job={job} />}
      <Stories a={a} />
      {showDepth && <Depth />}
      <LogData s={s} a={a} />
      <Daily s={s} />
      <div className="grid gap-4 xl:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <CoverageCard c={a.coverage} />
        <TopActivity s={s} />
      </div>
    </div>
  );
}

/* ── Verdict ───────────────────────────────────────────────────────────── */
function Verdict({ a, job, onRerun }) {
  const { go } = useCaseNav();
  const v = VERDICT[a.verdict];
  const Icon = v.icon;
  const banner = a.stale ? 'New logs were added after this analysis.' : a.outdated ? 'Detection rules were updated after this analysis.' : null;
  return (
    <Panel flush className={cn('relative overflow-hidden before:absolute before:inset-y-0 before:left-0 before:w-[3px]', v.rail)}>
      <div className="grid gap-4 p-4 sm:p-5 lg:grid-cols-[minmax(0,1fr)_auto]">
        <div className="flex min-w-0 gap-3.5">
          <span className="hidden size-10 shrink-0 place-items-center rounded-[10px] bg-surface-2 sm:grid">
            <Icon aria-hidden="true" className={cn('size-5', v.tone)} />
          </span>
          <div className="min-w-0">
            <p className="text-[10.5px] font-semibold tracking-[0.08em] text-ink-3 uppercase">Verdict</p>
            <h2 className="mt-0.5 text-[19px] leading-tight font-semibold tracking-[-0.01em] text-ink">{a.verdict}</h2>
            <p className="mt-1.5 max-w-3xl text-[12.5px] leading-relaxed text-ink-2">{v.note}</p>
            {a.reasons.length > 0 && (
              <ul className="mt-2 flex flex-col gap-1 text-[12.5px] text-ink">
                {a.reasons.map((r) => (
                  <li key={r} className="flex gap-2">
                    <span aria-hidden="true" className="mt-[7px] size-1 shrink-0 rounded-full bg-ink-3" />
                    <span>{r}</span>
                  </li>
                ))}
                {a.more_reasons > 0 && (
                  <li>
                    <button type="button" onClick={() => go('findings')} className="pl-3 text-[12px] font-medium text-brand hover:underline">
                      and {a.more_reasons} more in Findings
                    </button>
                  </li>
                )}
              </ul>
            )}
            <p className="mt-2.5 flex flex-wrap items-center gap-x-1.5 text-[11.5px] text-ink-3">
              <Clock3 aria-hidden="true" className="size-3.5" />
              <span title={`${ts(a.ran_at, { seconds: true })} UTC`}>Analysed {ago(a.ran_at)}</span>· {n(a.events_analyzed)} events · {a.rules} rules + behaviour checks · {a.seconds}s
              {a.cleared > 0 && (
                <>
                  ·{' '}
                  <button type="button" onClick={() => go('findings', { status: 'cleared' })} className="hover:text-brand hover:underline">
                    {a.cleared} reviewed and cleared
                  </button>
                </>
              )}
            </p>
            {banner && job?.state !== 'running' && (
              <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-[8px] border border-medium/30 bg-medium-soft/50 px-3 py-2 text-[12.5px] text-ink">
                <Info aria-hidden="true" className="size-4 shrink-0 text-medium" />
                <span className="flex-1">{banner}</span>
                <Button size="sm" variant="primary" icon={RefreshCw} onClick={onRerun}>
                  Re-run now
                </Button>
              </div>
            )}
          </div>
        </div>
        <div className="grid grid-cols-4 content-start gap-2 lg:w-[248px] lg:grid-cols-2">
          {SEV_ORDER.map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => go('findings', { min: k })}
              title={`Show ${SEV[k].label.toLowerCase()} findings`}
              className={cn('rounded-[8px] border border-line border-l-[3px] bg-surface px-2.5 py-2 text-left hover:bg-surface-2', SEV[k].lborder)}
            >
              <span className={cn('block text-[18px] leading-tight font-semibold', a.counts[k] ? 'text-ink' : 'text-ink-3')} data-numeric="">
                {a.counts[k]}
              </span>
              <span className="text-[11.5px] text-ink-3">{SEV[k].label}</span>
            </button>
          ))}
        </div>
      </div>
    </Panel>
  );
}

const STAGES = ['Loading detection rules', 'Scanning events', 'Checking identities and attack sequences', 'Verifying log integrity', 'Building attack stories', 'Saving results'];
function Job({ job }) {
  const R = 22;
  const C = 2 * Math.PI * R;
  return (
    <Panel className="flex flex-wrap items-center gap-5">
      <svg viewBox="0 0 56 56" className="size-14 shrink-0 -rotate-90" role="img" aria-label={`${job.pct}% done`}>
        <circle cx="28" cy="28" r={R} fill="none" strokeWidth="5" className="stroke-surface-3" />
        <circle cx="28" cy="28" r={R} fill="none" strokeWidth="5" strokeLinecap="round" className="stroke-brand transition-[stroke-dashoffset] duration-300" strokeDasharray={C} strokeDashoffset={C * (1 - job.pct / 100)} />
      </svg>
      <div className="min-w-0 flex-1">
        <p className="text-[13px] font-semibold text-ink">
          Analysing… {job.pct}% <span className="font-normal text-ink-3">· {job.done ? `${n(job.done)} of ${n(job.total)} events` : `${n(job.total)} events`}</span>
        </p>
        <ol className="mt-2 grid gap-x-5 gap-y-1 text-[12px] sm:grid-cols-2 lg:grid-cols-3">
          {STAGES.map((label, i) => {
            const state = i + 1 < job.stage_no ? 'done' : i + 1 === job.stage_no ? 'busy' : 'wait';
            return (
              <li key={label} className={cn('flex items-center gap-2', state === 'wait' ? 'text-ink-3' : 'text-ink')}>
                <span aria-hidden="true" className={cn('size-1.5 rounded-full', state === 'done' ? 'bg-low' : state === 'busy' ? 'animate-pulse bg-brand' : 'bg-line-strong')} />
                {label}
              </li>
            );
          })}
        </ol>
      </div>
    </Panel>
  );
}

/* ── Attack stories ────────────────────────────────────────────────────── */
function Stories({ a }) {
  if (!a.stories.length) return null;
  return (
    <section aria-labelledby="stories-h">
      <h2 id="stories-h" className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold tracking-[0.07em] text-ink-3 uppercase">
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
  const { openFinding } = useCaseNav();
  const [all, setAll] = useState(false);
  const steps = all ? s.steps : s.steps.slice(0, 5);
  return (
    <Panel flush className={cn('relative overflow-hidden before:absolute before:inset-y-0 before:left-0 before:w-[3px]', RAIL[s.severity])}>
      <div className="p-4">
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
          <SevTag value={s.severity} />
          <h3 className="text-[14px] font-semibold text-ink">{s.title}</h3>
          <Pill title="How sure the analysis is that these steps belong to one attack">{s.label}</Pill>
          {s.attack_id && (
            <Link to={`/assessment/attacks/${s.attack_id}`} className="ml-auto inline-flex items-center gap-1 text-[12px] font-medium text-brand hover:underline">
              Attack page and remediation plan <ArrowRight aria-hidden="true" className="size-3.5" />
            </Link>
          )}
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[12px] text-ink-3">
          <span className="flex items-center gap-1.5" data-numeric="">
            <Clock3 aria-hidden="true" className="size-3.5" /> {ts(s.first)} → {ts(s.last)} UTC
          </span>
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
            <li key={st.finding_id} className="relative">
              <span aria-hidden="true" className={cn('absolute top-[11px] -left-[5px] size-[9px] rounded-full border-2 bg-surface', SEV[st.severity].border)} />
              <button type="button" onClick={() => openFinding(st.finding_id)} className="grid w-full grid-cols-1 gap-x-3 gap-y-0.5 rounded-[6px] py-1.5 pr-2 pl-4 text-left hover:bg-surface-2/70 sm:grid-cols-[128px_76px_minmax(0,1fr)]">
                <span className="font-mono text-[11.5px] text-ink-3">{ts(st.time)}</span>
                <span>
                  <SevTag value={st.severity} />
                </span>
                <span className="min-w-0">
                  <span className="block text-[12.5px] font-medium text-ink">{st.title}</span>
                  <span className="block truncate text-[12px] text-ink-3">{st.summary}</span>
                </span>
              </button>
            </li>
          ))}
        </ol>
        {s.steps.length > 5 && (
          <button type="button" onClick={() => setAll((x) => !x)} className="mt-1 ml-4 text-[12px] font-medium text-brand hover:underline">
            {all ? 'Show fewer steps' : `Show all ${s.steps.length} steps`}
          </button>
        )}
      </div>
    </Panel>
  );
}

/* How far they got: only for cases whose stories are full attacks. */
function Depth() {
  const q = useQuery((signal) => fetchAttacks(signal), []);
  if (!q.data) return null;
  return (
    <Panel>
      <DepthMatrix o={q.data} />
    </Panel>
  );
}

/* ── Log data ──────────────────────────────────────────────────────────── */
function LogData({ s, a }) {
  const src = s.by_source;
  const tiles = [
    ['Events', n(s.events), `${n(s.errors)} with errors`],
    ['Time span', `${s.days_total} days`, `${ts(s.first).slice(0, 10)} → ${ts(s.last).slice(0, 10)}`],
    ['Days without events', s.gap_days.length, s.gap_days.length ? s.gap_days.map((d) => d.slice(5)).join(', ') : 'None', s.gap_days.length > 0],
    ['Identities', n(s.distinct_actors), `${a.identities.total} shown in Identities`],
    ['Accounts', s.accounts.length, s.accounts.map((x) => x.name ?? x.v).join(', ')],
    ['Regions', s.regions.length, s.regions.map((x) => x.v).join(', ')],
    ['From trail files', n(src.trail), `Event history ${n(src.event_history)} · export ${n(src.export)}`],
    ['Digest files', n(s.digests), s.digests ? 'Integrity can be proven' : 'Integrity cannot be proven', !s.digests],
  ];
  return (
    <section aria-label="Log data">
      <h2 className="mb-2 text-[11px] font-semibold tracking-[0.07em] text-ink-3 uppercase">Log data</h2>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 2xl:grid-cols-8">
        {tiles.map(([label, v, sub, warn]) => (
          <div key={label} className="min-w-0 rounded-[10px] border border-line bg-surface px-3 py-2.5">
            <p className="text-[11px] text-ink-3">{label}</p>
            <p className={cn('mt-0.5 text-[16px] leading-tight font-semibold', warn ? 'text-medium' : 'text-ink')} data-numeric="">
              {v}
            </p>
            <p className="mt-0.5 truncate text-[11px] text-ink-3" title={sub}>
              {sub}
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
                <th className="sticky top-0 bg-surface-2 px-3 py-1.5 text-right font-medium">In medium+ findings</th>
              </tr>
            </thead>
            <tbody>
              {s.daily.map((d) => (
                <tr key={d.day} className="border-t border-line/70 hover:bg-surface-2/60">
                  <td className="px-3 py-1">
                    <button type="button" className="font-mono hover:text-brand hover:underline" onClick={() => openDay(d.day)}>
                      {d.day}
                    </button>
                    {!d.n && <span className="ml-2 text-medium">no events</span>}
                  </td>
                  <td className="px-3 py-1 text-right" data-numeric="">
                    {n(d.n)}
                  </td>
                  <td className={cn('px-3 py-1 text-right', d.flagged ? 'text-critical' : 'text-ink-3')} data-numeric="">
                    {n(d.flagged)}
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
              <button
                key={d.day}
                type="button"
                onClick={() => openDay(d.day)}
                title={`${d.day}: ${n(d.n)} events${d.flagged ? `, ${n(d.flagged)} in medium+ findings` : ''}${d.n ? '' : ' (no events: a gap in the logs)'}`}
                className="group flex h-full min-w-0 flex-1 flex-col justify-end"
              >
                {d.n ? (
                  <span className="flex flex-col overflow-hidden rounded-t-[2px] bg-brand/55 group-hover:bg-brand/80" style={{ height: `${h(d.n)}%` }}>
                    {d.flagged > 0 && <span className="mt-auto bg-critical" style={{ height: `${Math.max(8, (d.flagged / d.n) * 100)}%` }} />}
                  </span>
                ) : (
                  <span className="h-2 rounded-t-[1px] bg-medium/70" />
                )}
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
              <span aria-hidden="true" className="size-2 rounded-[2px] bg-brand/55" /> Events
            </span>
            <span className="flex items-center gap-1.5">
              <span aria-hidden="true" className="size-2 rounded-[2px] bg-critical" /> Share in medium+ findings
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
const LEVEL = { good: ['Good', 'text-low', 'bg-low-soft/80'], partial: ['Partial', 'text-medium', 'bg-medium-soft/80'], poor: ['Poor', 'text-critical', 'bg-critical-soft/80'] };
function CoverageCard({ c }) {
  const [label, tone, bg] = LEVEL[c.level];
  const integ = c.integrity;
  return (
    <Panel>
      <PanelHeader
        prominence="quiet"
        title="Coverage and integrity"
        actions={<span className={cn('rounded-full px-2 py-0.5 text-[11.5px] font-semibold', tone, bg)}>{label}</span>}
      />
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
              <ShieldCheck aria-hidden="true" className="size-3.5 text-low" /> {n(integ.verified)} files verified against {n(integ.digests)} digests · {integ.modified} changed · {integ.listed_missing} missing · signatures {integ.signatures}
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
              <button type="button" onClick={() => go('events', { [k]: r.v })} className="group relative flex w-full items-center gap-2 overflow-hidden rounded-[4px] px-1.5 py-[3px] text-left text-[12px] hover:bg-surface-2" title={`${r.v}${r.net ? `\n${[r.net.kind, r.net.country].filter(Boolean).join(', ')}` : ''}`}>
                <span aria-hidden="true" className="absolute inset-y-0.5 left-0 rounded-[3px] bg-brand/10" style={{ width: `${Math.max(2, (r.n / total) * 100)}%` }} />
                <span className={cn('relative min-w-0 flex-1 truncate', k === 'actor' || k === 'ip' ? 'font-mono text-[11.5px]' : '', r.net?.hostile && 'text-critical')}>{fmt(r.v)}</span>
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
