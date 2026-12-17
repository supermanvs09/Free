import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowRight, ChevronDown, CircleAlert, CircleCheck, Info, Pause, Play, RefreshCw, RotateCcw, SkipForward, Square } from 'lucide-react';
import { fetchFindings } from '../../lib/api/cases';
import { useQuery } from '../../lib/hooks';
import { cn } from '../../ui/cn';
import { IpChip, Pill, SEV, SEV_ORDER, VERDICT, ago, n, short, ts, useCaseNav } from './caseKit';
import { modalOpen, typing } from './CaseRail';
import { span, useIncident } from './useIncident';
import { Badge, Btn, Card, CardContent, CardHeader, Collapsible, CollapsibleContent, CollapsibleTrigger, Kbd, Menu, MenuContent, MenuItem, MenuTrigger, Progress, SevIcon, ToggleGroup, Tip } from './kit';

/*
 * Overview as a grid of panels: what the verdict is, when the attacker was
 * active, and what is still open; then the attack map, every attack on one
 * time axis with the chosen one's steps below; then why, coverage and the
 * busiest activity. Every number opens the rows behind it.
 */
export function Overview({ a, s, job, onRerun }) {
  const banner = a.stale ? 'New logs were added after this analysis.' : a.outdated ? 'Detection rules were updated after this analysis.' : null;
  const incident = a.verdict === 'Compromised';
  const inc = useIncident(incident ? a : null);
  return (
    <div className="flex flex-col gap-4">
      {banner && job?.state !== 'running' && (
        <div role="status" className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border border-sev-medium/40 bg-sev-medium-soft px-3 py-2 text-[12.5px]">
          <Info aria-hidden="true" className="size-4 shrink-0 text-sev-medium-ink" />
          <span className="min-w-0 flex-1 text-ink">
            <b className="font-semibold">Results are out of date.</b> {banner} Re-run to include it.
          </span>
          <Btn size="sm" icon={RefreshCw} onClick={onRerun}>
            Re-run now
          </Btn>
        </div>
      )}
      {job?.state === 'running' && <Job job={job} />}
      <div className="grid gap-4 lg:grid-cols-2 2xl:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)_minmax(0,1fr)]">
        <VerdictPanel a={a} />
        <WindowPanel a={a} s={s} inc={inc} />
        <div className="min-w-0 lg:col-span-2 2xl:col-span-1">{incident ? <StillOpen inc={inc} /> : a.verdict === 'No evidence of compromise' ? <Coverage c={a.coverage} s={s} /> : <ReviewNext a={a} />}</div>
      </div>
      <AttackMap a={a} s={s} />
      <div className="grid items-start gap-4 lg:grid-cols-2 2xl:grid-cols-3">
        <Why a={a} />
        {a.verdict !== 'No evidence of compromise' && <Coverage c={a.coverage} s={s} />}
        <div className="min-w-0 lg:col-span-2 2xl:col-span-1">
          <TopActivity s={s} />
        </div>
      </div>
      <Daily s={s} />
    </div>
  );
}

function Panel({ title, action, children, className, id, ...rest }) {
  return (
    <section aria-labelledby={id} className={cn('flex min-w-0 flex-col rounded-xl border border-line bg-surface shadow-xs', className)} {...rest}>
      <div className="flex min-h-11 items-center justify-between gap-3 border-b border-line px-4 py-2">
        <h2 id={id} className="text-[13px] font-semibold text-ink">
          {title}
        </h2>
        {action}
      </div>
      {children}
    </section>
  );
}
const link = 'text-aws-link underline-offset-4 hover:underline';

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

/* ── Verdict: the call, and the findings behind it by severity ─────────── */
const TOP = { critical: 'border-t-[3px] border-t-sev-critical', high: 'border-t-[3px] border-t-sev-high', medium: 'border-t-[3px] border-t-sev-medium', low: 'border-t-[3px] border-t-sev-low' };
function VerdictPanel({ a }) {
  const { go } = useCaseNav();
  const v = VERDICT[a.verdict];
  const Icon = v.icon;
  const total = SEV_ORDER.reduce((x, k) => x + a.counts[k], 0);
  return (
    <Panel
      id="verdict-h"
      title="Verdict"
      action={
        <span className="text-[11.5px] text-ink-3">
          {a.rules} checks · {n(a.events_analyzed)} events
        </span>
      }
    >
      <div className="flex flex-1 flex-col px-4 py-3.5">
        <p className={cn('flex items-center gap-2 text-[22px] leading-tight font-semibold tracking-[-0.025em]', v.tone)}>
          <Icon aria-hidden="true" className="size-5 shrink-0" />
          {a.verdict}
        </p>
        <p className="mt-1.5 text-[12.5px] leading-snug text-ink-2">{v.note}</p>
        <div className="mt-auto pt-4">
          <p className="mb-1.5 text-[11.5px] text-ink-3">
            {total} open finding{total === 1 ? '' : 's'}
            {a.cleared ? (
              <>
                {' · '}
                <button type="button" onClick={() => go('findings', { status: 'cleared' })} className="hover:text-ink hover:underline">
                  {a.cleared} cleared
                </button>
              </>
            ) : null}
          </p>
          <ul className="grid grid-cols-4 gap-1.5">
            {SEV_ORDER.map((k) => (
              <li key={k}>
                <button
                  type="button"
                  onClick={() => go('findings', { sev: k })}
                  disabled={!a.counts[k]}
                  className={cn('flex w-full flex-col items-start rounded-md border border-line px-2.5 py-1.5 text-left hover:bg-surface-2 disabled:opacity-45 disabled:hover:bg-transparent', a.counts[k] && TOP[k])}
                >
                  <span className="text-[17px] leading-tight font-semibold text-ink tabular-nums">{a.counts[k]}</span>
                  <span className="text-[11.5px] text-ink-3">{SEV[k].label}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </Panel>
  );
}

/* ── Window: when the attacker was active (or what the logs span) ──────── */
function Stat({ k, v, sub, mono }) {
  return (
    <div className="min-w-0 bg-surface px-4 py-3">
      <dt className="text-[11.5px] text-ink-3">{k}</dt>
      <dd className={cn('mt-0.5 truncate text-[15px] leading-tight font-semibold text-ink tabular-nums', mono && 'font-mono text-[13.5px]')}>{v}</dd>
      {sub && <dd className="mt-0.5 truncate text-[11.5px] text-ink-3">{sub}</dd>}
    </div>
  );
}
function WindowPanel({ a, s, inc }) {
  const { go } = useCaseNav();
  const incident = a.verdict === 'Compromised';
  const ready = incident && inc && !inc.loading;
  return (
    <Panel id="window-h" title={incident ? 'Attacker activity' : 'Log window'}>
      <dl className="grid flex-1 grid-cols-2 gap-px bg-line">
        {ready ? (
          <>
            <Stat k="Attack began" v={ts(inc.first).slice(0, 16)} sub={ago(inc.first)} mono />
            <Stat k="Last seen" v={ts(inc.last).slice(0, 16)} sub={ago(inc.last)} mono />
            <Stat k="Active for" v={span(Date.parse(inc.last) - Date.parse(inc.first))} sub="first to last malicious event" />
            <Stat k="Accounts breached" v={inc.accounts.length || 'None'} sub={inc.accounts.map((x) => x.name ?? x.id).join(', ') || 'none confirmed'} />
          </>
        ) : incident ? (
          [0, 1, 2, 3].map((i) => (
            <div key={i} className="bg-surface px-4 py-3">
              <div className="h-10 animate-pulse rounded bg-surface-2" />
            </div>
          ))
        ) : (
          <>
            <Stat k="First event" v={ts(s.first).slice(0, 16)} mono />
            <Stat k="Last event" v={ts(s.last).slice(0, 16)} mono />
            <Stat k="Span" v={`${s.days_total} days`} sub={s.gap_days.length ? `${s.gap_days.length} days without events` : 'no gaps'} />
            <Stat k="Accounts" v={s.accounts.length} sub={s.accounts.map((x) => x.name ?? x.v).join(', ')} />
          </>
        )}
      </dl>
      <p className="flex flex-wrap gap-x-3 gap-y-1 border-t border-line px-4 py-2 text-[12px] text-ink-3">
        <button type="button" onClick={() => go('events')} className="hover:text-ink hover:underline">
          <b className="font-semibold text-ink tabular-nums">{n(s.events)}</b> events
        </button>
        {s.errors > 0 && (
          <button type="button" onClick={() => go('events', { errors: '1' })} className="text-aws-error hover:underline">
            {n(s.errors)} failed
          </button>
        )}
        <button type="button" onClick={() => go('identities', { nature: 'non-human' })} className="hover:text-ink hover:underline">
          <b className="font-semibold text-ink tabular-nums">{n(a.identities.non_human)}</b> non-human identities
        </button>
        <span>
          <b className="font-semibold text-ink tabular-nums">{s.regions.length}</b> regions
        </span>
      </p>
    </Panel>
  );
}

/* ── Compromised: what still gives the attacker a way in ───────────────── */
function StillOpen({ inc }) {
  const [more, setMore] = useState(false);
  const plan = inc?.breached[0] ?? inc?.attacks[0];
  const ready = inc && !inc.loading;
  const shown = ready ? (more ? inc.open : inc.open.slice(0, 4)) : [];
  return (
    <Panel
      id="open-h"
      title={
        <>
          Still open <span className="font-normal text-ink-3">{ready ? `(${inc.open.length})` : ''}</span>
        </>
      }
      action={
        ready &&
        inc.steps > 0 && (
          <span className="text-[11.5px] text-ink-3 tabular-nums">
            {inc.done}/{inc.steps} plan steps done
          </span>
        )
      }
      className="h-full"
    >
      <div id="containment" tabIndex={-1} className="flex flex-1 flex-col px-2 py-2 outline-none focus-visible:ring-2 focus-visible:ring-sev-critical focus-visible:ring-inset">
        {!ready ? (
          [0, 1, 2].map((i) => <div key={i} className="m-2 h-8 animate-pulse rounded-md bg-surface-2" />)
        ) : inc.open.length ? (
          <ul className="flex flex-col">
            {shown.map((x) => (
              <li key={`${x.attack}-${x.step}`}>
                <Link to={`/assessment/attacks/${x.attack}#plan`} className="group flex items-start gap-2.5 rounded-md px-2 py-1.5 hover:bg-surface-2">
                  <Square aria-hidden="true" className="mt-0.5 size-3.5 shrink-0 text-sev-critical" />
                  <span className="min-w-0 flex-1">
                    <span className="block text-[12.5px] leading-snug text-ink group-hover:underline">{x.text}</span>
                    <span className="block truncate text-[11.5px] text-ink-3">
                      <span className="font-mono">{x.attack}</span> · {x.title}
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="flex items-center gap-2 px-2 py-2 text-[12.5px] text-ink-2">
            <CircleCheck aria-hidden="true" className="size-4 text-aws-success" /> Every containment step is done.
          </p>
        )}
        <div className="mt-auto flex flex-wrap items-center gap-x-4 gap-y-1 px-2 pt-1.5 pb-0.5 text-[12px]">
          {ready && inc.open.length > 4 && (
            <button type="button" aria-expanded={more} onClick={() => setMore((m) => !m)} className={link}>
              {more ? 'Show fewer' : `Show all ${inc.open.length}`}
            </button>
          )}
          {plan && (
            <Link to={`/assessment/attacks/${plan.id}#plan`} className={cn('inline-flex items-center gap-1', link)}>
              Remediation plan <ArrowRight aria-hidden="true" className="size-3.5" />
            </Link>
          )}
        </div>
      </div>
    </Panel>
  );
}

/* ── Suspicious or needs review: the next findings to confirm ──────────── */
function ReviewNext({ a }) {
  const { caseId, go, openFinding } = useCaseNav();
  const q = useQuery((signal) => fetchFindings(caseId, { status: 'open' }, signal), [caseId, a.ran_at]);
  const list = q.data?.findings?.slice(0, 4);
  const total = SEV_ORDER.reduce((x, k) => x + a.counts[k], 0);
  return (
    <Panel
      id="next-h"
      title="Review next"
      action={
        <span className="text-[11.5px] text-ink-3 tabular-nums">
          {a.cleared} of {total + a.cleared} reviewed
        </span>
      }
      className="h-full"
    >
      <div className="flex flex-1 flex-col px-2 py-2">
        {!list ? (
          [0, 1, 2].map((i) => <div key={i} className="m-2 h-8 animate-pulse rounded-md bg-surface-2" />)
        ) : (
          <ul className="flex flex-col">
            {list.map((f) => (
              <li key={f.id}>
                <button type="button" onClick={() => openFinding(f.id)} className="group flex w-full items-start gap-2.5 rounded-md px-2 py-1.5 text-left hover:bg-surface-2">
                  <SevIcon value={f.severity} className="mt-0.5" />
                  <span className="sr-only">{SEV[f.severity].label}: </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[12.5px] text-ink group-hover:underline">{f.title}</span>
                    <span className="block truncate font-mono text-[11px] text-ink-3">{short(f.actor)}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
        {total > 4 && (
          <button type="button" onClick={() => go('findings')} className={cn('mt-auto self-start px-2 pt-1.5 text-[12px]', link)}>
            All {total} open findings
          </button>
        )}
      </div>
    </Panel>
  );
}

/* ── Why this verdict ──────────────────────────────────────────────────── */
function Why({ a }) {
  const { go, openFinding } = useCaseNav();
  if (!a.reasons.length) return null;
  return (
    <Panel id="why-h" title="Why this verdict">
      <ul className="flex flex-col px-2 py-2">
        {a.reasons.map((r, i) => {
          const ref = a.reason_refs?.[i];
          const body = (
            <>
              <span aria-hidden="true" className="mt-[7px] size-1.5 shrink-0 rounded-full bg-ink-3" />
              <span className="min-w-0 flex-1">{r}</span>
            </>
          );
          return (
            <li key={r}>
              {ref?.finding ? (
                <button type="button" onClick={() => openFinding(ref.finding)} className="flex w-full items-start gap-2.5 rounded-md px-2 py-1.5 text-left text-[12.5px] leading-snug text-ink hover:bg-surface-2 hover:underline">
                  {body}
                </button>
              ) : (
                <span className="flex items-start gap-2.5 px-2 py-1.5 text-[12.5px] leading-snug text-ink">{body}</span>
              )}
            </li>
          );
        })}
      </ul>
      {a.more_reasons > 0 && (
        <button type="button" onClick={() => go('findings')} className={cn('mx-4 mb-3 self-start text-[12px]', link)}>
          and {a.more_reasons} more in Findings
        </button>
      )}
    </Panel>
  );
}

/* ── Attack map: every attack on one time axis ─────────────────────────── */
const day = (iso) => new Date(iso).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', timeZone: 'UTC' });
const hm = (iso) => ts(iso).slice(11, 16);
function duration(st) {
  const m = Math.round((Date.parse(st.last) - Date.parse(st.first)) / 60000);
  return m < 90 ? `${m} min` : m < 2880 ? `${Math.round(m / 60)} h` : `${Math.round(m / 1440)} days`;
}
const PLAY_MS = 1800;
const DAY = 864e5;

function AttackMap({ a, s }) {
  const { go, openFinding } = useCaseNav();
  const [params] = useSearchParams();
  const stories = useMemo(() => [...a.stories].sort((x, y) => Date.parse(x.first) - Date.parse(y.first)), [a.stories]);
  const steps = useMemo(() => stories.flatMap((st) => st.steps.map((x) => ({ ...x, story: st.id }))), [stories]);
  const wanted = params.get('attack');
  const [sel, setSel] = useState(() => (stories.some((x) => x.id === wanted) ? wanted : (a.stories[0]?.id ?? null)));
  const [at, setAt] = useState(-1);
  const [playing, setPlaying] = useState(false);
  const heads = useRef({});
  const rows = useRef({});
  const box = useRef(null);
  /* Arriving with ?attack= (from "Search this case") selects that attack. */
  const [seen, setSeen] = useState(wanted);
  if (wanted !== seen) {
    setSeen(wanted);
    if (stories.some((x) => x.id === wanted)) setSel(wanted);
  }
  useEffect(() => {
    if (wanted && stories.some((x) => x.id === wanted)) {
      box.current?.scrollIntoView({ block: 'start' });
      heads.current[wanted]?.focus({ preventScroll: true });
    }
  }, [wanted, stories]);

  const step = useCallback(
    (i) => {
      setAt(i);
      setSel(steps[i].story);
      requestAnimationFrame(() => rows.current[steps[i].finding_id]?.scrollIntoView({ block: 'nearest', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }));
    },
    [steps],
  );
  useEffect(() => {
    if (!playing) return;
    const t = setTimeout(() => {
      if (at + 1 >= steps.length) setPlaying(false);
      else step(at + 1);
    }, PLAY_MS);
    return () => clearTimeout(t);
  }, [playing, at, steps.length, step]);
  const toggle = () => {
    if (playing) return setPlaying(false);
    step(at + 1 >= steps.length || at < 0 ? 0 : at);
    setPlaying(true);
  };
  useEffect(() => {
    const on = (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey || typing() || modalOpen() || !/^[jk]$/i.test(e.key)) return;
      e.preventDefault();
      const i = stories.findIndex((x) => x.id === sel);
      const next = stories[Math.min(stories.length - 1, Math.max(0, i + (e.key.toLowerCase() === 'j' ? 1 : -1)))];
      if (!next) return;
      setSel(next.id);
      heads.current[next.id]?.focus();
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, [stories, sel]);

  /* The axis covers the whole case, whole days. */
  const t0 = Math.floor(Date.parse(s.first) / DAY) * DAY;
  const t1 = Math.ceil((Date.parse(s.last) + 1) / DAY) * DAY;
  const pos = (iso) => `${((Date.parse(iso) - t0) / (t1 - t0)) * 100}%`;
  const width = (story) => `${((Date.parse(story.last) - Date.parse(story.first)) / (t1 - t0)) * 100}%`;
  const days = Math.round((t1 - t0) / DAY);
  const every = days > 45 ? 14 : days > 14 ? 7 : days > 6 ? 2 : 1;
  const ticks = Array.from({ length: Math.floor(days / every) + 1 }, (_, i) => t0 + i * every * DAY).filter((t) => t < t1);
  const cur = at >= 0 ? steps[at] : null;
  const st = stories.find((x) => x.id === sel);

  return (
    <section ref={box} aria-labelledby="map-h" className="scroll-mt-24 rounded-xl border border-line bg-surface shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-line px-4 py-2.5">
        <div className="min-w-0">
          <h2 id="map-h" className="text-[13px] font-semibold text-ink">
            Attack map
          </h2>
          <p className="text-[12px] text-ink-3">
            {stories.length ? `${stories.length} attack${stories.length === 1 ? '' : 's'} over ${days} days. Each dot is a step; choose an attack to read it.` : 'No findings in this case form an attack sequence.'}
            {stories.length > 1 && (
              <span className="hidden sm:inline">
                {' '}
                <Kbd>J</Kbd> <Kbd>K</Kbd> move between attacks.
              </span>
            )}
          </p>
        </div>
        {steps.length > 1 && (
          <div className="flex items-center gap-1.5">
            {cur && (
              <span className="text-[12px] text-ink-3 tabular-nums">
                Step {at + 1}/{steps.length}
              </span>
            )}
            <div role="group" aria-label="Play the attacks" className="inline-flex h-7 divide-x divide-line overflow-hidden rounded-md border border-line text-[12px] font-medium text-ink">
              <button type="button" onClick={toggle} aria-pressed={playing} className="inline-flex items-center gap-1.5 px-2.5 hover:bg-surface-2">
                {playing ? <Pause aria-hidden="true" className="size-3.5" /> : <Play aria-hidden="true" className="size-3.5" />}
                {playing ? 'Pause' : at >= 0 && at < steps.length - 1 ? 'Resume' : 'Play'}
              </button>
              <button type="button" aria-label="Next step" disabled={at + 1 >= steps.length} onClick={() => step(at + 1)} className="grid w-7 place-items-center hover:bg-surface-2 disabled:opacity-40">
                <SkipForward aria-hidden="true" className="size-3.5" />
              </button>
              <button type="button" aria-label="Back to the start" disabled={at < 0 || playing} onClick={() => setAt(-1)} className="grid w-7 place-items-center hover:bg-surface-2 disabled:opacity-40">
                <RotateCcw aria-hidden="true" className="size-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>
      <p aria-live="polite" className="sr-only">
        {cur ? `Step ${at + 1} of ${steps.length}, ${ts(cur.time)} UTC: ${cur.title}. ${cur.summary}` : ''}
      </p>
      {stories.length > 0 && (
        <>
          <div className="px-2 pt-2 pb-1 sm:px-3">
            {/* axis */}
            <div aria-hidden="true" className="grid grid-cols-[minmax(0,1fr)] md:grid-cols-[260px_minmax(0,1fr)]">
              <span className="hidden md:block" />
              <div className="relative mx-2 h-5 text-[10.5px] text-ink-3 tabular-nums">
                {ticks.map((t) => (
                  <span key={t} className="absolute top-0 -translate-x-1/2 whitespace-nowrap first:translate-x-0" style={{ left: `${((t - t0) / (t1 - t0)) * 100}%` }}>
                    {day(new Date(t).toISOString())}
                  </span>
                ))}
              </div>
            </div>
            <ul className="flex flex-col gap-0.5">
              {stories.map((x) => {
                const on = sel === x.id;
                const possible = x.label === 'Possible';
                return (
                  <li key={x.id}>
                    <button
                      ref={(el) => (heads.current[x.id] = el)}
                      type="button"
                      aria-expanded={on}
                      aria-controls="attack-detail"
                      onClick={() => setSel(x.id)}
                      className={cn('grid w-full grid-cols-[minmax(0,1fr)] items-center gap-x-2 rounded-lg py-1.5 text-left md:grid-cols-[260px_minmax(0,1fr)]', on ? 'bg-surface-2 ring-1 ring-line-strong' : 'hover:bg-surface-2/60')}
                    >
                      <span className="flex min-w-0 items-center gap-2 px-2">
                        <SevIcon value={x.severity} />
                        <span className="min-w-0 flex-1">
                          <span className={cn('block truncate text-[12.5px] text-ink', on && 'font-semibold')}>{x.title}</span>
                          <span className="block truncate text-[11px] text-ink-3">
                            {day(x.first)} {hm(x.first)} · {x.steps.length} steps in {duration(x)} · {x.label}
                          </span>
                        </span>
                        <span className="sr-only">, {SEV[x.severity].label} severity</span>
                      </span>
                      <span aria-hidden="true" className="relative mx-2 mt-1 h-6 md:mt-0">
                        <span className="absolute inset-x-0 top-1/2 h-px bg-line" />
                        {ticks.map((t) => (
                          <span key={t} className="absolute top-1 bottom-1 w-px bg-line/70" style={{ left: `${((t - t0) / (t1 - t0)) * 100}%` }} />
                        ))}
                        <span className={cn('absolute top-1/2 h-2.5 min-w-2.5 -translate-y-1/2 rounded-full opacity-25', SEV[x.severity].bar)} style={{ left: `calc(${pos(x.first)} - 5px)`, width: `calc(${width(x)} + 10px)` }} />
                        {x.steps.map((p) => (
                          <span
                            key={p.finding_id}
                            className={cn(
                              'absolute top-1/2 size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-surface',
                              possible ? `bg-surface ${SEV[p.severity].border} border-2` : SEV[p.severity].bar,
                              cur?.finding_id === p.finding_id && 'z-10 size-3.5 ring-aws-link',
                            )}
                            style={{ left: pos(p.time) }}
                          />
                        ))}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
          {st && <Detail st={st} cur={cur} rows={rows} go={go} openFinding={openFinding} />}
        </>
      )}
    </section>
  );
}

function Detail({ st, cur, rows, go, openFinding }) {
  return (
    <div id="attack-detail" className="border-t border-line">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 px-4 pt-3">
        <div className="min-w-0">
          <p className="flex flex-wrap items-center gap-2 text-[14px] font-semibold text-ink">
            {st.title} <Pill>{st.label}</Pill>
          </p>
          <ol aria-label="Tactics" className="mt-1.5 flex flex-wrap items-center gap-1 text-[11.5px] text-ink-2">
            {st.tactics.map((t, i) => (
              <li key={t} className="flex items-center gap-1">
                {i > 0 && <ArrowRight aria-hidden="true" className="size-3 text-ink-3" />}
                <span className="rounded border border-line bg-surface-2/60 px-1.5 py-px">{t}</span>
              </li>
            ))}
          </ol>
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[12px] text-ink-3">
          {st.ips.map((x) => (
            <IpChip key={x.ip} ip={x.ip} net={x.net} />
          ))}
          <Tip content={st.actors.map(short).join('\n')}>
            <span tabIndex={0} className="cursor-default underline decoration-line-strong decoration-dotted underline-offset-4">
              {st.actors.length} {st.actors.length === 1 ? 'identity' : 'identities'}
            </span>
          </Tip>
        </div>
      </div>
      <ol className="mt-2 grid gap-x-6 px-2 pb-2 sm:px-3 xl:grid-cols-2">
        {st.steps.map((x, i) => {
          const live = cur?.finding_id === x.finding_id;
          return (
            <li
              key={x.finding_id}
              ref={(el) => (rows.current[x.finding_id] = el)}
              aria-current={live ? 'step' : undefined}
              className={cn('flex flex-wrap items-start gap-1 rounded-lg border-l-2 sm:flex-nowrap', live ? 'border-aws-link bg-aws-select' : 'border-transparent')}
            >
              <button type="button" onClick={() => openFinding(x.finding_id)} className="grid min-w-0 flex-1 basis-full grid-cols-[28px_minmax(0,1fr)] gap-x-2 rounded-md px-2 py-2 text-left hover:bg-surface-2/70 sm:basis-auto">
                <span className="grid size-6 place-items-center rounded-full border border-line bg-surface text-[11px] font-medium text-ink-2 tabular-nums">{i + 1}</span>
                <span className="min-w-0">
                  <span className="flex items-start gap-2 text-[12.5px] leading-snug font-medium text-ink">
                    <SevIcon value={x.severity} className="mt-0.5" />
                    <span className="sr-only">{SEV[x.severity].label}: </span>
                    {x.title}
                  </span>
                  <span className="block font-mono text-[11px] text-ink-3">
                    {day(x.time)} {hm(x.time)} UTC
                  </span>
                  <span className="mt-0.5 block text-[12px] leading-snug text-ink-3">{x.summary}</span>
                </span>
              </button>
              {x.events > 0 && (
                <button
                  type="button"
                  onClick={() => go('events', { finding: x.finding_id })}
                  className="mb-1 ml-10 shrink-0 rounded-md px-1.5 py-0.5 text-[11.5px] whitespace-nowrap text-ink-3 tabular-nums hover:bg-surface-2 hover:text-ink sm:mt-2 sm:mb-0 sm:ml-0"
                >
                  {n(x.events)} {x.events === 1 ? 'event' : 'events'}
                </button>
              )}
            </li>
          );
        })}
      </ol>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-line px-4 py-2.5 text-[12px]">
        <button type="button" onClick={() => go('events', { from: st.first, to: st.last })} className={link}>
          All events {hm(st.first)}–{hm(st.last)} {day(st.last)}
        </button>
        {st.attack_id && (
          <Link to={`/assessment/attacks/${st.attack_id}`} className={cn('inline-flex items-center gap-1', link)}>
            Attack page and plan <ArrowRight aria-hidden="true" className="size-3.5" />
          </Link>
        )}
      </div>
    </div>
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
