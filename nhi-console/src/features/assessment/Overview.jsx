import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, ChevronDown, CircleAlert, CircleCheck, Info, Pause, Play, RefreshCw, Square, SkipForward } from 'lucide-react';
import { fetchFindings } from '../../lib/api/cases';
import { useQuery } from '../../lib/hooks';
import { cn } from '../../ui/cn';
import { IpChip, Pill, SEV, SEV_ORDER, VERDICT, ago, n, short, ts, useCaseNav } from './caseKit';
import { modalOpen, typing } from './CaseTabs';
import { span, useIncident } from './useIncident';
import { Badge, Btn, Card, CardContent, CardHeader, Collapsible, CollapsibleContent, CollapsibleTrigger, Kbd, Menu, MenuContent, MenuItem, MenuTrigger, Progress, SevIcon, ToggleGroup, Tip } from './kit';

/*
 * Overview, laid out as a case file: the attack timeline on the left, read
 * oldest first and playable step by step, and the case details down the
 * right. Every number is counted from the case's events and opens the rows
 * behind it.
 */
export function Overview({ a, s, job, onRerun }) {
  const banner = a.stale ? 'New logs were added after this analysis.' : a.outdated ? 'Detection rules were updated after this analysis.' : null;
  return (
    <div className="flex flex-col gap-4">
      {banner && job?.state !== 'running' && (
        <div role="status" className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-md border border-sev-medium/40 bg-sev-medium-soft px-3 py-2 text-[12.5px]">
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
      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_360px]">
        <Timeline a={a} />
        <Details a={a} s={s} />
      </div>
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Coverage c={a.coverage} s={s} />
        <TopActivity s={s} />
      </div>
      <Daily s={s} />
    </div>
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

/* ── Attack timeline ───────────────────────────────────────────────────── */
const day = (iso) => new Date(iso).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', timeZone: 'UTC' });
const hm = (iso) => ts(iso).slice(11, 16);
function later(ms) {
  const h = ms / 3600e3;
  if (h < 1) return `${Math.max(1, Math.round(ms / 60000))} min later`;
  if (h < 48) return `${Math.round(h)} h later`;
  return `${Math.round(h / 24)} days later`;
}
function duration(st) {
  const m = Math.round((Date.parse(st.last) - Date.parse(st.first)) / 60000);
  return m < 90 ? `${m} min` : m < 2880 ? `${Math.round(m / 60)} h` : `${Math.round(m / 1440)} days`;
}
const PLAY_MS = 1800;

function Timeline({ a }) {
  const { go, openFinding } = useCaseNav();
  const stories = useMemo(() => [...a.stories].sort((x, y) => Date.parse(x.first) - Date.parse(y.first)), [a.stories]);
  const steps = useMemo(() => stories.flatMap((st) => st.steps.map((x) => ({ ...x, story: st.id }))), [stories]);
  const [sel, setSel] = useState(a.stories[0]?.id ?? null);
  const [at, setAt] = useState(-1); // index in `steps` while playing or paused on a step
  const [playing, setPlaying] = useState(false);
  const heads = useRef({});
  const rows = useRef({});

  const step = useCallback(
    (i) => {
      setAt(i);
      setSel(steps[i].story);
      requestAnimationFrame(() => rows.current[steps[i].finding_id]?.scrollIntoView({ block: 'nearest', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }));
    },
    [steps],
  );
  /* Play: one step every PLAY_MS, opening each attack as it is reached. */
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

  /* J and K walk the attacks. */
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

  const cur = at >= 0 ? steps[at] : null;
  return (
    <section aria-labelledby="timeline-h" className="min-w-0 rounded-lg border border-line bg-surface">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-line px-4 py-3">
        <div className="min-w-0">
          <h2 id="timeline-h" className="text-[14px] font-semibold text-ink">
            Attack timeline
          </h2>
          <p className="text-[12px] text-ink-3">
            {stories.length ? `${stories.length} attack${stories.length === 1 ? '' : 's'}, ${steps.length} steps, oldest first.` : 'No findings in this case form an attack sequence.'}
            <span className={stories.length > 1 ? 'hidden sm:inline' : 'hidden'}>
              {' '}
              <Kbd>J</Kbd> <Kbd>K</Kbd> to move between attacks.
            </span>
          </p>
        </div>
        {steps.length > 1 && (
          <div className="flex items-center gap-1.5">
            {cur && (
              <span className="text-[12px] text-ink-3 tabular-nums">
                Step {at + 1} of {steps.length}
              </span>
            )}
            <Btn size="sm" icon={playing ? Pause : Play} onClick={toggle} aria-pressed={playing}>
              {playing ? 'Pause' : at >= 0 && at < steps.length - 1 ? 'Resume' : 'Play the attack'}
            </Btn>
            {cur && (
              <Btn size="icon-sm" variant="ghost" aria-label="Next step" disabled={at + 1 >= steps.length} onClick={() => step(at + 1)}>
                <SkipForward aria-hidden="true" />
              </Btn>
            )}
            {cur && !playing && (
              <Btn
                size="sm"
                variant="ghost"
                onClick={() => {
                  setAt(-1);
                }}
              >
                Reset
              </Btn>
            )}
          </div>
        )}
      </div>
      <p aria-live="polite" className="sr-only">
        {cur ? `Step ${at + 1} of ${steps.length}, ${ts(cur.time)} UTC: ${cur.title}. ${cur.summary}` : ''}
      </p>
      {stories.length > 0 && (
        <ol className="px-2 py-2 sm:px-3">
          {stories.map((st, i) => {
            const open = sel === st.id;
            const prev = stories[i - 1];
            const possible = st.label === 'Possible';
            return (
              <li key={st.id}>
                {prev && (
                  <p className="grid grid-cols-[64px_20px_minmax(0,1fr)] text-[11.5px] text-ink-3 sm:grid-cols-[76px_24px_minmax(0,1fr)]">
                    <span />
                    <span aria-hidden="true" className="mx-auto h-6 w-px border-l border-dashed border-line-strong" />
                    <span className="self-center pl-1 italic">{later(Date.parse(st.first) - Date.parse(prev.last))}</span>
                  </p>
                )}
                <div className="grid grid-cols-[64px_20px_minmax(0,1fr)] sm:grid-cols-[76px_24px_minmax(0,1fr)]">
                  <time dateTime={st.first} className="pt-2.5 text-right font-mono text-[11px] leading-tight text-ink-3 tabular-nums">
                    <span className="block text-ink-2">{day(st.first)}</span>
                    {hm(st.first)}
                  </time>
                  <span aria-hidden="true" className="relative flex justify-center">
                    <span className={cn('absolute top-0 bottom-0 w-px', open ? 'bg-line-strong' : 'bg-line')} />
                    <span className={cn('relative mt-3 size-3 rounded-full border-2', possible ? 'bg-surface' : 'border-surface', !possible && SEV[st.severity].bar, possible && SEV[st.severity].border)} />
                  </span>
                  <div className="min-w-0 pb-1 pl-1">
                    <button
                      ref={(el) => (heads.current[st.id] = el)}
                      type="button"
                      aria-expanded={open}
                      aria-controls={`story-${st.id}`}
                      onClick={() => setSel(open ? null : st.id)}
                      className={cn('group flex w-full items-start gap-2 rounded-md px-2 py-2 text-left', open ? 'bg-surface-2' : 'hover:bg-surface-2/60')}
                    >
                      <span className="min-w-0 flex-1">
                        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                          <span className="text-[13px] font-semibold text-ink">{st.title}</span>
                          <Pill>{st.label}</Pill>
                          <span className="sr-only">, {SEV[st.severity].label} severity</span>
                        </span>
                        <span className="mt-0.5 block text-[11.5px] text-ink-3">
                          {st.tactics.join(' → ')} · {st.steps.length} steps in {duration(st)}
                        </span>
                      </span>
                      <ChevronDown aria-hidden="true" className={cn('mt-1 size-4 shrink-0 text-ink-3 transition-transform', !open && '-rotate-90')} />
                    </button>
                    {open && (
                      <div id={`story-${st.id}`} className="px-2 pt-1 pb-3">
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
                        <ol className="mt-2 border-l border-line">
                          {st.steps.map((x) => {
                            const live = cur?.finding_id === x.finding_id;
                            return (
                              <li
                                key={x.finding_id}
                                ref={(el) => (rows.current[x.finding_id] = el)}
                                aria-current={live ? 'step' : undefined}
                                className={cn('relative -ml-px flex flex-wrap items-start gap-1 border-l-2 pl-2 sm:flex-nowrap', live ? 'border-aws-link bg-aws-select' : 'border-transparent')}
                              >
                                <button
                                  type="button"
                                  onClick={() => openFinding(x.finding_id)}
                                  className="grid min-w-0 flex-1 basis-full grid-cols-1 gap-x-3 rounded-md px-1.5 py-1.5 text-left hover:bg-surface-2/70 sm:basis-auto sm:grid-cols-[44px_minmax(0,1fr)]"
                                >
                                  <span className="pt-px font-mono text-[11px] text-ink-3 tabular-nums">{hm(x.time)}</span>
                                  <span className="min-w-0">
                                    <span className="flex items-center gap-2 text-[12.5px] font-medium text-ink">
                                      <SevIcon value={x.severity} />
                                      <span className="sr-only">{SEV[x.severity].label}: </span>
                                      {x.title}
                                    </span>
                                    <span className="mt-0.5 block text-[12px] leading-snug text-ink-3">{x.summary}</span>
                                  </span>
                                </button>
                                {x.events > 0 && (
                                  <button
                                    type="button"
                                    onClick={() => go('events', { finding: x.finding_id })}
                                    className="-mt-1 mb-1 ml-1 shrink-0 rounded-md px-1.5 py-0.5 text-[11.5px] whitespace-nowrap text-ink-3 tabular-nums hover:bg-surface-2 hover:text-ink sm:mt-1 sm:mb-0 sm:ml-0"
                                  >
                                    {n(x.events)} {x.events === 1 ? 'event' : 'events'}
                                  </button>
                                )}
                              </li>
                            );
                          })}
                        </ol>
                        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 pl-2 text-[12px]">
                          <button type="button" onClick={() => go('events', { from: st.first, to: st.last })} className="text-aws-link underline-offset-4 hover:underline">
                            All events {hm(st.first)}–{hm(st.last)} {day(st.last)}
                          </button>
                          {st.attack_id && (
                            <Link to={`/assessment/attacks/${st.attack_id}`} className="inline-flex items-center gap-1 text-aws-link underline-offset-4 hover:underline">
                              Attack page and plan <ArrowRight aria-hidden="true" className="size-3.5" />
                            </Link>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}

/* ── Case details: the right-hand rail ─────────────────────────────────── */
function Row({ k, children }) {
  return (
    <div className="grid grid-cols-[116px_minmax(0,1fr)] gap-x-3 py-1.5">
      <dt className="text-ink-3">{k}</dt>
      <dd className="min-w-0 text-ink">{children}</dd>
    </div>
  );
}
function Links({ items, k }) {
  const { go } = useCaseNav();
  return items.map((x, i) => (
    <Fragment key={x.v}>
      <span className="whitespace-nowrap">
        <button type="button" onClick={() => go('events', { [k]: x.v })} title={x.name ? `${x.name} ${x.v}` : x.v} className="hover:underline">
          {x.name ?? x.v}
        </button>
        {i < items.length - 1 && ','}
      </span>{' '}
    </Fragment>
  ));
}
const link = 'text-aws-link underline-offset-4 hover:underline';

function Details({ a, s }) {
  const { go, openFinding } = useCaseNav();
  const incident = a.verdict === 'Compromised';
  const inc = useIncident(incident ? a : null);
  const v = VERDICT[a.verdict];
  return (
    <aside aria-label="Case details" className="flex min-w-0 flex-col rounded-lg border border-line bg-surface text-[12.5px] xl:sticky xl:top-[132px]">
      <section aria-labelledby="details-h" className="px-4 py-3">
        <h2 id="details-h" className="text-[13px] font-semibold text-ink">
          Case details
        </h2>
        <dl className="mt-1.5">
          <Row k="Verdict">
            <span className={cn('inline-flex items-center gap-1.5 font-medium', v.tone)}>
              <span aria-hidden="true" className={cn('size-2 rounded-full', v.dot)} />
              {a.verdict}
            </span>
          </Row>
          <Row k="Open findings">
            <span className="flex flex-wrap gap-x-3 gap-y-0.5">
              {SEV_ORDER.filter((k) => a.counts[k]).map((k) => (
                <button key={k} type="button" onClick={() => go('findings', { sev: k })} className="inline-flex items-center gap-1 hover:underline">
                  <SevIcon value={k} />
                  <span className="font-medium tabular-nums">{a.counts[k]}</span> {SEV[k].label.toLowerCase()}
                </button>
              ))}
              {a.cleared > 0 && (
                <button type="button" onClick={() => go('findings', { status: 'cleared' })} className="text-ink-3 hover:underline">
                  {a.cleared} cleared
                </button>
              )}
            </span>
          </Row>
          {incident && inc && !inc.loading && (
            <>
              <Row k="Attack began">
                <span className="font-mono text-[12px] tabular-nums">{ts(inc.first)}</span> <span className="text-ink-3">· {ago(inc.first)}</span>
              </Row>
              <Row k="Attack last seen">
                <span className="font-mono text-[12px] tabular-nums">{ts(inc.last)}</span> <span className="text-ink-3">· {ago(inc.last)}</span>
              </Row>
              <Row k="Active for">{span(Date.parse(inc.last) - Date.parse(inc.first))}</Row>
              <Row k="Accounts breached">{inc.accounts.length ? inc.accounts.map((x) => x.name ?? x.id).join(', ') : 'None confirmed'}</Row>
            </>
          )}
        </dl>
        <dl className="mt-1.5 border-t border-line pt-1.5">
          <Row k="Events">
            <button type="button" onClick={() => go('events')} className="font-medium tabular-nums hover:underline">
              {n(s.events)}
            </button>
            {s.errors > 0 && (
              <>
                {' · '}
                <button type="button" onClick={() => go('events', { errors: '1' })} className="text-aws-error hover:underline">
                  {n(s.errors)} failed
                </button>
              </>
            )}
          </Row>
          <Row k="Identities">
            <button type="button" onClick={() => go('identities')} className="font-medium tabular-nums hover:underline">
              {n(s.distinct_actors)}
            </button>
            {' · '}
            <button type="button" onClick={() => go('identities', { nature: 'non-human' })} className="text-ink-3 hover:text-ink hover:underline">
              {n(a.identities.non_human)} non-human
            </button>
          </Row>
          <Row k="Accounts">
            <Links items={s.accounts} k="account" />
          </Row>
          <Row k="Regions">
            <Links items={s.regions} k="region" />
          </Row>
          <Row k="Log span">
            {s.days_total} days <span className={s.gap_days.length ? 'text-sev-medium-ink' : 'text-ink-3'}>· {s.gap_days.length ? `${s.gap_days.length} without events` : 'no gaps'}</span>
          </Row>
        </dl>
      </section>
      {incident ? <StillOpen inc={inc} /> : a.verdict !== 'No evidence of compromise' && <ReviewNext a={a} />}
      {a.reasons.length > 0 && (
        <section aria-labelledby="why-h" className="border-t border-line px-4 py-3">
          <h2 id="why-h" className="text-[13px] font-semibold text-ink">
            Why this verdict
          </h2>
          <ul className="mt-1.5 flex flex-col gap-1">
            {a.reasons.map((r, i) => {
              const ref = a.reason_refs?.[i];
              return (
                <li key={r} className="flex gap-2 leading-snug">
                  <span aria-hidden="true" className="mt-[7px] size-1 shrink-0 rounded-full bg-ink-3" />
                  {ref?.finding ? (
                    <button type="button" onClick={() => openFinding(ref.finding)} className="text-left text-ink hover:underline">
                      {r}
                    </button>
                  ) : (
                    r
                  )}
                </li>
              );
            })}
          </ul>
          {a.more_reasons > 0 && (
            <button type="button" onClick={() => go('findings')} className={cn('mt-1.5', link)}>
              and {a.more_reasons} more in Findings
            </button>
          )}
        </section>
      )}
    </aside>
  );
}

/* Compromised: what still gives the attacker a way in. */
function StillOpen({ inc }) {
  const [more, setMore] = useState(false);
  if (!inc || inc.loading)
    return (
      <div className="flex flex-col gap-2 border-t border-line px-4 py-3" aria-busy="true">
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-9 animate-pulse rounded-md bg-surface-2" />
        ))}
      </div>
    );
  const plan = inc.breached[0] ?? inc.attacks[0];
  const shown = more ? inc.open : inc.open.slice(0, 5);
  return (
    <section id="containment" tabIndex={-1} aria-labelledby="open-h" className="scroll-mt-40 border-t border-line px-4 py-3 outline-none focus-visible:ring-2 focus-visible:ring-sev-critical focus-visible:ring-inset">
      <div className="flex items-baseline justify-between gap-2">
        <h2 id="open-h" className="text-[13px] font-semibold text-ink">
          Still open <span className="font-normal text-ink-3">({inc.open.length})</span>
        </h2>
        {inc.steps > 0 && (
          <span className="text-[11.5px] text-ink-3 tabular-nums">
            {inc.done} of {inc.steps} plan steps done
          </span>
        )}
      </div>
      {inc.open.length ? (
        <ul className="mt-1.5 flex flex-col">
          {shown.map((x) => (
            <li key={`${x.attack}-${x.step}`}>
              <Link to={`/assessment/attacks/${x.attack}#plan`} className="group -mx-1.5 flex items-start gap-2 rounded-md px-1.5 py-1.5 hover:bg-surface-2">
                <Square aria-hidden="true" className="mt-0.5 size-3.5 shrink-0 text-sev-critical" />
                <span className="min-w-0 flex-1">
                  <span className="block leading-snug text-ink group-hover:underline">{x.text}</span>
                  <span className="block truncate text-[11.5px] text-ink-3">
                    <span className="font-mono">{x.attack}</span> · {x.title}
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-1.5 flex items-center gap-2 text-ink-2">
          <CircleCheck aria-hidden="true" className="size-4 text-aws-success" /> Every containment step is done.
        </p>
      )}
      <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1">
        {inc.open.length > 5 && (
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
    </section>
  );
}

/* Suspicious or needs review: the next findings to confirm. */
function ReviewNext({ a }) {
  const { caseId, go, openFinding } = useCaseNav();
  const q = useQuery((signal) => fetchFindings(caseId, { status: 'open' }, signal), [caseId, a.ran_at]);
  const list = q.data?.findings?.slice(0, 5);
  const total = SEV_ORDER.reduce((x, k) => x + a.counts[k], 0);
  return (
    <section aria-labelledby="next-h" className="border-t border-line px-4 py-3">
      <div className="flex items-baseline justify-between gap-2">
        <h2 id="next-h" className="text-[13px] font-semibold text-ink">
          Review next
        </h2>
        <span className="text-[11.5px] text-ink-3 tabular-nums">
          {a.cleared} of {total + a.cleared} reviewed
        </span>
      </div>
      {!list ? (
        <div className="mt-2 flex flex-col gap-2" aria-busy="true">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-8 animate-pulse rounded-md bg-surface-2" />
          ))}
        </div>
      ) : (
        <ul className="mt-1.5 flex flex-col">
          {list.map((f) => (
            <li key={f.id}>
              <button type="button" onClick={() => openFinding(f.id)} className="group -mx-1.5 flex w-[calc(100%+12px)] items-start gap-2 rounded-md px-1.5 py-1.5 text-left hover:bg-surface-2">
                <SevIcon value={f.severity} className="mt-0.5" />
                <span className="sr-only">{SEV[f.severity].label}: </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-ink group-hover:underline">{f.title}</span>
                  <span className="block truncate font-mono text-[11px] text-ink-3">{short(f.actor)}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {total > 5 && (
        <button type="button" onClick={() => go('findings')} className={cn('mt-1.5', link)}>
          All {total} open findings
        </button>
      )}
    </section>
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
