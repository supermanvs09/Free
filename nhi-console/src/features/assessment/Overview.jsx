import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, ArrowUpRight, ChevronDown, ChevronRight, CircleAlert, CircleCheck, Clock3, Info, RefreshCw, ShieldCheck, Users } from 'lucide-react';
import { cn } from '../../ui/cn';
import { IpChip, Pill, SEV, SEV_ORDER, VERDICT, ago, n, short, ts, useCaseNav } from './caseKit';
import { Badge, Btn, Card, CardContent, CardFooter, CardHeader, Collapsible, CollapsibleContent, CollapsibleTrigger, Menu, MenuContent, MenuItem, MenuTrigger, Progress, SevIcon, ToggleGroup, Tip } from './kit';

/*
 * Overview: the verdict and why, the numbers that frame it, the attack
 * stories, and how far the logs can be trusted. Every number is counted
 * from the case's events, so it matches the other tabs; every number opens
 * the rows behind it.
 */
export function Overview({ a, s, job, onRerun }) {
  const banner = a.stale ? 'New logs were added after this analysis.' : a.outdated ? 'Detection rules were updated after this analysis.' : null;
  return (
    <div className="flex flex-col gap-5">
      {banner && job?.state !== 'running' && (
        <div role="status" className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-line bg-surface px-4 py-3 shadow-xs">
          <Info aria-hidden="true" className="size-4 shrink-0 text-sev-medium-ink" />
          <div className="min-w-0 flex-1">
            <p className="text-[12.5px] font-medium text-ink">Results are out of date</p>
            <p className="text-[12px] text-ink-3">{banner} Re-run to include it.</p>
          </div>
          <Btn variant="default" size="sm" icon={RefreshCw} onClick={onRerun}>
            Re-run now
          </Btn>
        </div>
      )}
      {job?.state === 'running' && <Job job={job} />}
      <Verdict a={a} />
      <Numbers s={s} a={a} />
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_400px]">
        <Stories a={a} />
        <div className="flex min-w-0 flex-col gap-5">
          <Coverage c={a.coverage} s={s} />
          <TopActivity s={s} />
        </div>
      </div>
      <Daily s={s} />
    </div>
  );
}

/* ── Verdict ───────────────────────────────────────────────────────────── */
function Verdict({ a }) {
  const { go, openFinding } = useCaseNav();
  const v = VERDICT[a.verdict];
  const Icon = v.icon;
  const total = SEV_ORDER.reduce((x, k) => x + a.counts[k], 0);
  return (
    <Card>
      <div className="grid lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0 px-5 py-5">
          <p className={cn('flex items-center gap-1.5 text-[12px] font-medium', v.tone)}>
            <Icon aria-hidden="true" className="size-3.5" /> Verdict
          </p>
          <h2 className="mt-1 text-[24px] leading-tight font-semibold tracking-[-0.025em] text-ink">{a.verdict}</h2>
          <p className="mt-1.5 max-w-[68ch] text-[13px] leading-relaxed text-ink-2">{v.note}</p>
          {a.reasons.length > 0 && (
            <ol className="mt-4 divide-y divide-line border-y border-line">
              {a.reasons.map((r, i) => {
                const ref = a.reason_refs?.[i];
                const body = (
                  <>
                    <span className="grid size-5 shrink-0 place-items-center rounded-full border border-line text-[10.5px] font-medium text-ink-3 tabular-nums">{i + 1}</span>
                    <span className="min-w-0 flex-1">{r}</span>
                    {ref?.finding && <ArrowUpRight aria-hidden="true" className="size-3.5 shrink-0 text-ink-3 opacity-0 transition-opacity group-hover:opacity-100" />}
                  </>
                );
                return (
                  <li key={r}>
                    {ref?.finding ? (
                      <button type="button" onClick={() => openFinding(ref.finding)} title="Open the finding behind this" className="group flex w-full items-center gap-3 px-1 py-2 text-left text-[12.5px] text-ink hover:bg-surface-2/60">
                        {body}
                      </button>
                    ) : (
                      <span className="flex items-center gap-3 px-1 py-2 text-[12.5px] text-ink">{body}</span>
                    )}
                  </li>
                );
              })}
            </ol>
          )}
          {a.more_reasons > 0 && (
            <button type="button" onClick={() => go('findings')} className="mt-2 text-[12px] font-medium text-ink-2 underline-offset-4 hover:text-ink hover:underline">
              and {a.more_reasons} more in Findings
            </button>
          )}
        </div>
        <div className="flex flex-col border-t border-line px-5 py-5 lg:border-t-0 lg:border-l">
          <p className="text-[12px] font-medium text-ink-3">Open findings</p>
          <button type="button" onClick={() => go('findings')} className="mt-1 self-start text-[30px] leading-none font-semibold tracking-[-0.03em] text-ink tabular-nums hover:underline hover:underline-offset-4">
            {total}
          </button>
          <div className="mt-4 flex h-2 w-full gap-0.5 overflow-hidden rounded-full bg-surface-3" role="img" aria-label={SEV_ORDER.map((k) => `${a.counts[k]} ${k}`).join(', ')}>
            {SEV_ORDER.map((k) => (a.counts[k] ? <span key={k} className={SEV[k].bar} style={{ width: `${(a.counts[k] / Math.max(1, total)) * 100}%` }} /> : null))}
          </div>
          <ul className="mt-3 flex flex-col">
            {SEV_ORDER.map((k) => (
              <li key={k}>
                <button
                  type="button"
                  onClick={() => go('findings', { sev: k })}
                  title={`Show ${SEV[k].label.toLowerCase()} findings`}
                  className="group -mx-2 flex w-[calc(100%+16px)] items-center gap-2 rounded-md px-2 py-1.5 text-left text-[12.5px] hover:bg-surface-2"
                >
                  <SevIcon value={k} />
                  <span className="flex-1 text-ink-2 group-hover:text-ink">{SEV[k].label}</span>
                  <span className={cn('font-medium tabular-nums', a.counts[k] ? 'text-ink' : 'text-ink-3')}>{a.counts[k]}</span>
                  <ChevronRight aria-hidden="true" className="size-3.5 text-ink-3" />
                </button>
              </li>
            ))}
          </ul>
          {a.cleared > 0 && (
            <button type="button" onClick={() => go('findings', { status: 'cleared' })} className="mt-auto flex items-center gap-1.5 pt-3 text-[12px] text-ink-3 hover:text-ink">
              <ShieldCheck aria-hidden="true" className="size-3.5 text-aws-success" />
              {a.cleared} reviewed and cleared
            </button>
          )}
        </div>
      </div>
      <CardFooter className="flex-wrap gap-x-2 gap-y-1">
        <Clock3 aria-hidden="true" className="size-3.5" />
        <span title={`${ts(a.ran_at, { seconds: true })} UTC`}>Analysed {ago(a.ran_at)}</span>
        <span aria-hidden="true">·</span>
        <span className="tabular-nums">{n(a.events_analyzed)} events</span>
        <span aria-hidden="true">·</span>
        <span>{a.rules} rules and behaviour checks</span>
        <span aria-hidden="true">·</span>
        <span className="tabular-nums">{a.seconds}s</span>
      </CardFooter>
    </Card>
  );
}

const STAGES = ['Loading detection rules', 'Scanning events', 'Checking identities and attack sequences', 'Verifying log integrity', 'Building attack stories', 'Saving results'];
function Job({ job }) {
  return (
    <Card className="px-5 py-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-[13px] font-semibold text-ink">Analysing the case</p>
        <p className="text-[12px] text-ink-3 tabular-nums">
          {job.done ? `${n(job.done)} of ${n(job.total)} events` : `${n(job.total)} events`} · {job.pct}%
        </p>
      </div>
      <Progress value={job.pct} className="mt-3" />
      <ol className="mt-3 grid gap-x-6 gap-y-1.5 text-[12px] sm:grid-cols-2 lg:grid-cols-3">
        {STAGES.map((label, i) => {
          const state = i + 1 < job.stage_no ? 'done' : i + 1 === job.stage_no ? 'busy' : 'wait';
          return (
            <li key={label} className={cn('flex items-center gap-2', state === 'wait' ? 'text-ink-3' : 'text-ink')}>
              {state === 'done' ? (
                <CircleCheck aria-hidden="true" className="size-3.5 text-aws-success" />
              ) : (
                <span aria-hidden="true" className={cn('mx-[3px] size-2 rounded-full', state === 'busy' ? 'animate-pulse bg-ink' : 'border border-line-strong')} />
              )}
              {label}
            </li>
          );
        })}
      </ol>
    </Card>
  );
}

/* ── The numbers that frame the verdict ────────────────────────────────── */
function Links({ items, k, go }) {
  return items.map((x, i) => (
    <span key={x.v}>
      {i > 0 && ', '}
      <button type="button" onClick={() => go('events', { [k]: x.v })} className="hover:text-ink hover:underline">
        {x.name ?? x.v}
      </button>
    </span>
  ));
}
function Numbers({ s, a }) {
  const { go } = useCaseNav();
  const cells = [
    {
      label: 'Events',
      v: n(s.events),
      open: () => go('events'),
      sub: s.errors ? (
        <button type="button" onClick={() => go('events', { errors: '1' })} className="text-aws-error hover:underline">
          {n(s.errors)} failed
        </button>
      ) : (
        'None failed'
      ),
    },
    { label: 'Time span', v: `${s.days_total} days`, sub: `${ts(s.first).slice(0, 10)} → ${ts(s.last).slice(0, 10)}` },
    {
      label: 'Days without events',
      v: s.gap_days.length,
      warn: s.gap_days.length > 0,
      sub: s.gap_days.length ? s.gap_days.map((d) => d.slice(5)).join(', ') : 'No gaps in the logs',
    },
    {
      label: 'Identities',
      v: n(s.distinct_actors),
      open: () => go('identities'),
      sub: (
        <button type="button" onClick={() => go('identities', { nature: 'non-human' })} className="hover:text-ink hover:underline">
          {n(a.identities.non_human)} non-human
        </button>
      ),
    },
    { label: 'Accounts', v: s.accounts.length, sub: <Links items={s.accounts} k="account" go={go} />, title: s.accounts.map((x) => `${x.name ?? ''} ${x.v}`.trim()).join('\n') },
    { label: 'Regions', v: s.regions.length, sub: <Links items={s.regions} k="region" go={go} />, title: s.regions.map((x) => x.v).join('\n') },
  ];
  return (
    <div className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-line bg-line shadow-xs sm:grid-cols-3 xl:grid-cols-6">
      {cells.map((c) => (
        <div key={c.label} className="min-w-0 bg-surface px-4 py-3.5">
          <p className="text-[12px] text-ink-3">{c.label}</p>
          {c.open ? (
            <button type="button" onClick={c.open} className="mt-1 block text-[22px] leading-tight font-semibold tracking-[-0.025em] text-ink tabular-nums hover:underline hover:underline-offset-4">
              {c.v}
            </button>
          ) : (
            <p className={cn('mt-1 text-[22px] leading-tight font-semibold tracking-[-0.025em] tabular-nums', c.warn ? 'text-sev-medium-ink' : 'text-ink')}>{c.v}</p>
          )}
          <p className="mt-1 truncate text-[11.5px] text-ink-3" title={c.title ?? (typeof c.sub === 'string' ? c.sub : undefined)}>
            {c.sub}
          </p>
        </div>
      ))}
    </div>
  );
}

/* ── Attack stories ────────────────────────────────────────────────────── */
function Stories({ a }) {
  if (!a.stories.length)
    return (
      <Card>
        <CardHeader title="Attack stories" description="Findings that belong to one attack, in the order they happened." />
        <CardContent className="py-10 text-center text-[12.5px] text-ink-3">No findings in this case form an attack sequence.</CardContent>
      </Card>
    );
  return (
    <Card aria-labelledby="stories-h">
      <CardHeader id="stories-h" title="Attack stories" description="Findings that belong to one attack, in the order they happened. Open one for its steps." action={<Badge variant="secondary">{a.stories.length}</Badge>} />
      <div className="mt-3 border-t border-line">
        {a.stories.map((st, i) => (
          <Story key={st.id} s={st} first={i === 0} />
        ))}
      </div>
    </Card>
  );
}

function Story({ s, first }) {
  const { go, openFinding } = useCaseNav();
  const [open, setOpen] = useState(first);
  return (
    <Collapsible open={open} onOpenChange={setOpen} className="border-b border-line last:border-b-0">
      <CollapsibleTrigger asChild>
        <button type="button" className="group flex w-full items-start gap-3 px-5 py-3 text-left hover:bg-surface-2/50">
          <ChevronDown aria-hidden="true" className={cn('mt-0.5 size-4 shrink-0 text-ink-3 transition-transform', !open && '-rotate-90')} />
          <span className="min-w-0 flex-1">
            <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span className="text-[13px] font-semibold text-ink">
                <SevIcon value={s.severity} className="mr-2 inline align-[-1px]" />
                {s.title}
              </span>
              <Pill>{s.label}</Pill>
            </span>
            <span className="mt-1 flex flex-wrap items-center gap-x-1 text-[11.5px] text-ink-3">
              {s.tactics.map((t, i) => (
                <span key={t} className="flex items-center gap-1">
                  {i > 0 && <ArrowRight aria-hidden="true" className="size-3 opacity-60" />}
                  {t}
                </span>
              ))}
            </span>
          </span>
          <span className="hidden shrink-0 text-right text-[11.5px] text-ink-3 sm:block">
            <span className="block font-mono text-[11px] text-ink-2">{ts(s.first)}</span>
            <span className="block">
              {s.steps.length} steps · {s.actors.length} {s.actors.length === 1 ? 'identity' : 'identities'}
            </span>
          </span>
        </button>
      </CollapsibleTrigger>
      <CollapsibleContent>
        <div className="px-5 pb-4 sm:pl-12">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-[12px] text-ink-3">
            <button type="button" onClick={() => go('events', { from: s.first, to: s.last })} title="Show every event in this time window" className="inline-flex items-center gap-1.5 tabular-nums hover:text-ink hover:underline">
              <Clock3 aria-hidden="true" className="size-3.5" />
              {ts(s.first)} → {ts(s.last)} UTC
            </button>
            {s.ips.map((x) => (
              <IpChip key={x.ip} ip={x.ip} net={x.net} />
            ))}
            <Tip content={s.actors.map(short).join('\n')}>
              <span tabIndex={0} className="inline-flex cursor-default items-center gap-1.5">
                <Users aria-hidden="true" className="size-3.5" />
                {s.actors.length} {s.actors.length === 1 ? 'identity' : 'identities'}
              </span>
            </Tip>
          </div>
          <ol className="relative mt-3">
            <span aria-hidden="true" className="absolute top-4 bottom-4 left-[5px] w-px bg-line" />
            {s.steps.map((st) => (
              <li key={st.finding_id} className="relative flex items-start gap-2">
                <span aria-hidden="true" className={cn('relative mt-[13px] size-[11px] shrink-0 rounded-full border-2 border-surface', SEV[st.severity].bar)} />
                <button
                  type="button"
                  onClick={() => openFinding(st.finding_id)}
                  title="Open this finding"
                  className="grid min-w-0 flex-1 grid-cols-1 gap-x-4 gap-y-0.5 rounded-md px-2 py-2 text-left hover:bg-surface-2/70 sm:grid-cols-[112px_minmax(0,1fr)]"
                >
                  <span className="font-mono text-[11px] text-ink-3 sm:pt-px">{ts(st.time)}</span>
                  <span className="min-w-0">
                    <span className="flex items-center gap-2 text-[12.5px] font-medium text-ink">
                      <SevIcon value={st.severity} />
                      {st.title}
                    </span>
                    <span className="mt-0.5 block text-[12px] leading-snug text-ink-3">{st.summary}</span>
                  </span>
                </button>
                {st.events > 0 && (
                  <button
                    type="button"
                    onClick={() => go('events', { finding: st.finding_id })}
                    title="Show the events behind this step"
                    className="mt-1.5 shrink-0 rounded-md px-1.5 py-0.5 text-[11.5px] whitespace-nowrap text-ink-3 tabular-nums hover:bg-surface-2 hover:text-ink"
                  >
                    {n(st.events)} {st.events === 1 ? 'event' : 'events'}
                  </button>
                )}
              </li>
            ))}
          </ol>
          {s.attack_id && (
            <div className="mt-3 flex justify-end">
              <Link to={`/assessment/attacks/${s.attack_id}`} className="inline-flex h-7 items-center gap-1.5 rounded-md border border-line bg-surface px-2.5 text-[12px] font-medium text-ink shadow-xs hover:bg-surface-2">
                Attack page and remediation plan <ArrowRight aria-hidden="true" className="size-3.5" />
              </Link>
            </div>
          )}
        </div>
      </CollapsibleContent>
    </Collapsible>
  );
}

/* ── Coverage and integrity ────────────────────────────────────────────── */
const LEVEL = { good: ['Good', 'success'], partial: ['Partial', 'medium'], poor: ['Poor', 'critical'] };
const WANT_DAYS = 90;
function Check({ ok, title, children }) {
  return (
    <li className="flex gap-2.5 py-2">
      {ok ? <CircleCheck aria-hidden="true" className="mt-px size-4 shrink-0 text-aws-success" /> : <CircleAlert aria-hidden="true" className="mt-px size-4 shrink-0 text-sev-medium-ink" />}
      <div className="min-w-0">
        <p className="text-[12.5px] font-medium text-ink">{title}</p>
        {children && <p className="mt-0.5 text-[12px] leading-snug text-ink-3">{children}</p>}
      </div>
    </li>
  );
}
function Coverage({ c, s }) {
  const { go } = useCaseNav();
  const [label, tone] = LEVEL[c.level];
  const integ = c.integrity;
  const days = s.days_total;
  return (
    <Card>
      <CardHeader title="Coverage and integrity" description="How much the logs can show, and whether they can be trusted." action={<Badge variant={tone}>{label}</Badge>} />
      <CardContent className="pt-3 pb-3">
        <div className="flex items-baseline justify-between text-[12px]">
          <span className="text-ink-3">Log span</span>
          <span className="text-ink tabular-nums">
            {days} of {WANT_DAYS} days
          </span>
        </div>
        <Progress value={(days / WANT_DAYS) * 100} className="mt-1.5" tone={days >= WANT_DAYS ? 'bg-aws-success' : 'bg-sev-medium'} />
        <ul className="mt-2 divide-y divide-line">
          <Check ok={Boolean(integ.digests)} title={integ.digests ? 'Integrity verified' : 'Integrity not provable'}>
            {integ.digests ? (
              <>
                <button type="button" onClick={() => go('files')} className="hover:text-ink hover:underline">
                  {n(integ.verified)} files checked against {n(integ.digests)} digests
                </button>
                {` · ${integ.modified} changed · ${integ.listed_missing} missing · signatures ${integ.signatures}`}
              </>
            ) : (
              'No digest files: the logs could have been edited before upload.'
            )}
          </Check>
          <Check ok={Boolean(c.categories.Data)} title={c.categories.Data ? 'Management and data events' : 'Management events only'}>
            {Object.entries(c.categories)
              .map(([k, v]) => `${k} ${n(v)}`)
              .join(' · ')}
          </Check>
          <Check ok={c.sources.trail > 0} title="Sources">
            Trail files {n(c.sources.trail)} · Event history {n(c.sources.event_history)} · Export {n(c.sources.export)}
          </Check>
          {c.notes.map((x) => (
            <Check key={x.text} ok={false} title={x.text} />
          ))}
        </ul>
      </CardContent>
      {c.blind_spots.length > 0 && (
        <Collapsible className="border-t border-line">
          <CollapsibleTrigger asChild>
            <button type="button" className="group flex w-full items-center justify-between rounded-b-xl px-5 py-2.5 text-left text-[12.5px] font-medium text-ink hover:bg-surface-2/50">
              What these logs cannot show
              <span className="flex items-center gap-1.5 text-ink-3">
                <Badge variant="secondary">{c.blind_spots.length}</Badge>
                <ChevronDown aria-hidden="true" className="size-3.5 transition-transform group-data-[state=open]:rotate-180" />
              </span>
            </button>
          </CollapsibleTrigger>
          <CollapsibleContent>
            <ul className="flex list-disc flex-col gap-1 px-5 pb-3.5 pl-9 text-[12px] leading-snug text-ink-2">
              {c.blind_spots.map((b) => (
                <li key={b}>{b}</li>
              ))}
            </ul>
          </CollapsibleContent>
        </Collapsible>
      )}
    </Card>
  );
}

/* ── Top activity ──────────────────────────────────────────────────────── */
function TopActivity({ s }) {
  const { go } = useCaseNav();
  const lists = useMemo(
    () => [
      ['Identities', 'actor', s.top_actors, short],
      ['Services', 'source', s.top_event_sources, (v) => v],
      ['Source IPs', 'ip', s.top_ips, (v) => v],
      ['Identity types', 'type', s.identity_types, (v) => v],
      ['Errors', 'error', s.top_errors, (v) => v],
      ['Regions', 'region', s.regions, (v) => v],
    ],
    [s],
  );
  const [pick, setPick] = useState('Identities');
  const [title, k, rows, fmt] = lists.find((x) => x[0] === pick);
  const top = rows.slice(0, 8);
  const peak = Math.max(1, ...top.map((r) => r.n));
  return (
    <Card>
      <CardHeader
        title="Top activity"
        description="By number of events. Click a row to open them."
        action={
          <Menu>
            <MenuTrigger asChild>
              <Btn size="sm" aria-label={`Showing top ${title.toLowerCase()}. Change`}>
                {title}
                <ChevronDown aria-hidden="true" />
              </Btn>
            </MenuTrigger>
            <MenuContent>
              {lists.map(([t]) => (
                <MenuItem key={t} onSelect={() => setPick(t)}>
                  {t}
                </MenuItem>
              ))}
            </MenuContent>
          </Menu>
        }
      />
      <CardContent className="pt-3">
        {top.length ? (
          <ul className="flex flex-col gap-0.5">
            {top.map((r) => (
              <li key={r.v}>
                <button
                  type="button"
                  onClick={() => go('events', { [k]: r.v })}
                  title={`${r.v}${r.net ? `\n${[r.net.kind, r.net.country].filter(Boolean).join(', ')}` : ''}`}
                  className="group relative flex h-7 w-full items-center gap-2 overflow-hidden rounded-md px-2 text-left text-[12px] hover:bg-surface-2"
                >
                  <span aria-hidden="true" className="absolute inset-y-0 left-0 rounded-md bg-aws-chart/14 group-hover:bg-aws-chart/22" style={{ width: `${Math.max(2, (r.n / peak) * 100)}%` }} />
                  <span className={cn('relative min-w-0 flex-1 truncate text-ink', (k === 'actor' || k === 'ip') && 'font-mono text-[11.5px]', r.net?.hostile && 'text-sev-critical-ink')}>{fmt(r.v)}</span>
                  {r.net && <span className="relative hidden shrink-0 truncate text-[11px] text-ink-3 sm:inline">{r.net.kind}</span>}
                  <span className="relative shrink-0 text-ink-2 tabular-nums">{n(r.n)}</span>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="py-6 text-center text-[12px] text-ink-3">None in these logs.</p>
        )}
      </CardContent>
    </Card>
  );
}

/* ── Events per day ────────────────────────────────────────────────────── */
function Daily({ s }) {
  const { go } = useCaseNav();
  const [view, setView] = useState('chart');
  const peak = Math.max(1, ...s.daily.map((d) => d.n));
  const h = (v) => (v ? Math.max(3, (Math.log10(v + 1) / Math.log10(peak + 1)) * 100) : 0);
  const step = Math.ceil(s.daily.length / 8);
  const openDay = (day) => go('events', { from: day, to: day });
  const busiest = s.daily.reduce((m, d) => (d.n > m.n ? d : m), s.daily[0] ?? { n: 0 });
  return (
    <Card>
      <CardHeader
        title="Events per day"
        description={`UTC, on a log scale so quiet days stay visible. Busiest: ${busiest?.day ?? '-'} with ${n(busiest?.n)} events.`}
        action={
          <ToggleGroup
            label="Show as"
            value={view}
            onChange={setView}
            options={[
              { value: 'chart', label: 'Chart' },
              { value: 'table', label: 'Table' },
            ]}
          />
        }
      />
      {view === 'table' ? (
        <CardContent>
          <div className="max-h-[320px] overflow-auto rounded-lg border border-line">
            <table className="w-full text-[12px]">
              <thead>
                <tr className="text-left text-[11.5px] text-ink-3">
                  <th className="sticky top-0 border-b border-line bg-surface px-3 py-2 font-medium">Day</th>
                  <th className="sticky top-0 border-b border-line bg-surface px-3 py-2 text-right font-medium">Events</th>
                </tr>
              </thead>
              <tbody>
                {s.daily.map((d) => (
                  <tr key={d.day} className="border-b border-line last:border-b-0 hover:bg-surface-2/60">
                    <td className="px-3 py-1.5">
                      <button type="button" className="font-mono text-[11.5px] hover:underline" onClick={() => openDay(d.day)}>
                        {d.day}
                      </button>
                      {!d.n && <span className="ml-2 text-sev-medium-ink">no events</span>}
                    </td>
                    <td className="px-3 py-1.5 text-right tabular-nums">{n(d.n)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      ) : (
        <CardContent className="pt-5">
          <div className="flex h-32 items-end gap-[3px]" role="img" aria-label={`Events per day over ${s.daily.length} days`}>
            {s.daily.map((d) => (
              <Tip key={d.day} content={`${d.day}\n${d.n ? `${n(d.n)} events` : 'No events: a gap in the logs'}`}>
                <button type="button" onClick={() => openDay(d.day)} aria-label={`${d.day}: ${n(d.n)} events`} className="group flex h-full min-w-0 flex-1 flex-col justify-end">
                  {d.n ? <span className="rounded-t-[3px] bg-aws-chart/80 transition-colors group-hover:bg-aws-chart" style={{ height: `${h(d.n)}%` }} /> : <span className="h-1.5 rounded-[2px] bg-sev-medium/70" />}
                </button>
              </Tip>
            ))}
          </div>
          <div className="mt-2 flex gap-[3px] border-t border-line pt-1.5 text-[10.5px] text-ink-3">
            {s.daily.map((d, i) => (
              <span key={d.day} className="min-w-0 flex-1 overflow-visible whitespace-nowrap tabular-nums">
                {i % step === 0 ? d.day.slice(5) : ''}
              </span>
            ))}
          </div>
          {s.gap_days.length > 0 && (
            <p className="mt-2 flex items-center gap-1.5 text-[11.5px] text-ink-3">
              <span aria-hidden="true" className="size-2 rounded-[2px] bg-sev-medium/70" /> No events (gap)
            </p>
          )}
        </CardContent>
      )}
    </Card>
  );
}
