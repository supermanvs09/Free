import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, ArrowUpRight, CircleCheck, Clock3, ShieldCheck, Siren } from 'lucide-react';
import { fetchAttacks } from '../../lib/api/assessment';
import { fetchFindings } from '../../lib/api/cases';
import { useQuery } from '../../lib/hooks';
import { cn } from '../../ui/cn';
import { SEV, SEV_ORDER, VERDICT, ago, n, short, ts, useCaseNav } from './caseKit';
import { Btn, Progress, SevIcon } from './kit';

/*
 * The verdict sets the page's mood. A confirmed breach is an incident: a
 * dark war-room panel that leads with what is still open and how to contain
 * it. Anything short of that is a review: a calm queue of what to confirm.
 * A clean result says so, with the limits of the logs beside it.
 */
export function VerdictHero({ a }) {
  if (a.verdict === 'Compromised') return <IncidentHero a={a} />;
  if (a.verdict === 'No evidence of compromise') return <ClearHero a={a} />;
  return <ReviewHero a={a} />;
}

const total = (a) => SEV_ORDER.reduce((x, k) => x + a.counts[k], 0);
const days = (ms) => {
  const h = Math.round(ms / 3600e3);
  return h < 48 ? `${h} h` : `${Math.round(h / 24)} days`;
};

function Reasons({ a, dark }) {
  const { go, openFinding } = useCaseNav();
  if (!a.reasons.length) return null;
  return (
    <>
      <ol className={cn('divide-y border-y', dark ? 'divide-white/10 border-white/10' : 'divide-line border-line')}>
        {a.reasons.map((r, i) => {
          const ref = a.reason_refs?.[i];
          const body = (
            <>
              <span className={cn('w-5 shrink-0 font-mono text-[11px] tabular-nums', dark ? 'text-white/45' : 'text-ink-3')}>{String(i + 1).padStart(2, '0')}</span>
              <span className="min-w-0 flex-1">{r}</span>
              {ref?.finding && <ArrowUpRight aria-hidden="true" className="size-3.5 shrink-0 opacity-0 transition-opacity group-hover:opacity-70 group-focus-visible:opacity-70" />}
            </>
          );
          return (
            <li key={r}>
              {ref?.finding ? (
                <button type="button" onClick={() => openFinding(ref.finding)} className={cn('group flex w-full items-center gap-3 px-1 py-2 text-left text-[12.5px]', dark ? 'text-white/90 hover:bg-white/[0.04]' : 'text-ink hover:bg-surface-2/60')}>
                  {body}
                  <span className="sr-only">(opens the finding)</span>
                </button>
              ) : (
                <span className={cn('flex items-center gap-3 px-1 py-2 text-[12.5px]', dark ? 'text-white/90' : 'text-ink')}>{body}</span>
              )}
            </li>
          );
        })}
      </ol>
      {a.more_reasons > 0 && (
        <button type="button" onClick={() => go('findings')} className={cn('mt-2 text-[12px] font-medium underline-offset-4 hover:underline', dark ? 'text-white/70 hover:text-white' : 'text-ink-2 hover:text-ink')}>
          and {a.more_reasons} more in Findings
        </button>
      )}
    </>
  );
}

/* Severity counts as one bar and four links. */
function SevStrip({ a, dark }) {
  const { go } = useCaseNav();
  const t = total(a);
  return (
    <div>
      <div className="flex h-1.5 w-full gap-0.5 overflow-hidden rounded-full" role="img" aria-label={`${t} open findings: ${SEV_ORDER.map((k) => `${a.counts[k]} ${k}`).join(', ')}`}>
        {SEV_ORDER.map((k) => (a.counts[k] ? <span key={k} className={SEV[k].bar} style={{ width: `${(a.counts[k] / Math.max(1, t)) * 100}%` }} /> : null))}
      </div>
      <ul className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1">
        {SEV_ORDER.map((k) => (
          <li key={k}>
            <button type="button" onClick={() => go('findings', { sev: k })} className={cn('flex items-center gap-1.5 rounded-md text-[12px] underline-offset-4 hover:underline', dark ? 'text-white/75 hover:text-white' : 'text-ink-2 hover:text-ink')}>
              <SevIcon value={k} />
              <span className={cn('font-semibold tabular-nums', dark ? 'text-white' : 'text-ink')}>{a.counts[k]}</span>
              {SEV[k].label}
            </button>
          </li>
        ))}
        {a.cleared > 0 && (
          <li>
            <button type="button" onClick={() => go('findings', { status: 'cleared' })} className={cn('flex items-center gap-1.5 text-[12px] underline-offset-4 hover:underline', dark ? 'text-white/60 hover:text-white' : 'text-ink-3 hover:text-ink')}>
              <ShieldCheck aria-hidden="true" className="size-3.5 text-aws-success" />
              {a.cleared} cleared
            </button>
          </li>
        )}
      </ul>
    </div>
  );
}

function Analysed({ a, dark }) {
  return (
    <p className={cn('flex flex-wrap items-center gap-x-2 gap-y-1 text-[11.5px]', dark ? 'text-white/50' : 'text-ink-3')}>
      <Clock3 aria-hidden="true" className="size-3.5" />
      <span title={`${ts(a.ran_at, { seconds: true })} UTC`}>Analysed {ago(a.ran_at)}</span>
      <span aria-hidden="true">·</span>
      <span className="tabular-nums">{n(a.events_analyzed)} events</span>
      <span aria-hidden="true">·</span>
      <span>{a.rules} rules and behaviour checks</span>
      <span aria-hidden="true">·</span>
      <span className="tabular-nums">{a.seconds}s</span>
    </p>
  );
}

/* ── Compromised: the incident panel ───────────────────────────────────── */
function IncidentHero({ a }) {
  const ids = new Set(a.stories.map((s) => s.attack_id).filter(Boolean));
  const q = useQuery((signal) => (ids.size ? fetchAttacks(signal) : Promise.resolve(null)), [[...ids].join()]);
  const attacks = (q.data?.attacks ?? []).filter((x) => ids.has(x.id));
  const breached = attacks.filter((x) => x.outcome === 'succeeded');
  const first = attacks.length ? Math.min(...attacks.map((x) => Date.parse(x.first_at))) : Date.parse(a.stories.at(-1)?.first ?? a.ran_at);
  const lastAt = attacks.map((x) => x.last_attacker_at).filter(Boolean);
  const last = lastAt.length ? Math.max(...lastAt.map(Date.parse)) : Date.parse(a.stories[0]?.last ?? a.ran_at);
  const accounts = [...new Map(breached.flatMap((x) => x.accounts).map((x) => [x.id, x])).values()];
  const open = attacks.flatMap((x) => x.exposures.map((e) => ({ ...e, severity: x.severity, title: x.title })));
  const [more, setMore] = useState(false);
  const done = attacks.reduce((s, x) => s + x.steps_done, 0);
  const all = attacks.reduce((s, x) => s + x.steps_total, 0);
  const facts = [
    ['First attacker activity', ts(new Date(first).toISOString()), `${ago(new Date(first).toISOString())}`],
    ['Last attacker activity', ts(new Date(last).toISOString()), ago(new Date(last).toISOString())],
    ['Attacker active for', days(last - first), 'first to last malicious event'],
    ['Accounts breached', accounts.length || '-', accounts.map((x) => x.name ?? x.id).join(', ') || 'none confirmed'],
  ];
  return (
    <section
      id="containment"
      tabIndex={-1}
      aria-labelledby="incident-h"
      data-theme="dark"
      className="relative scroll-mt-32 overflow-hidden rounded-xl border border-sev-critical/40 bg-[#0d0b0c] text-white shadow-[0_10px_40px_-12px_rgb(180_35_24/0.45)] outline-none focus-visible:ring-2 focus-visible:ring-sev-critical"
    >
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-[radial-gradient(60%_90%_at_0%_0%,rgb(217_45_32/0.28),transparent_70%)]" />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 [background-image:linear-gradient(rgb(255_255_255/0.035)_1px,transparent_1px),linear-gradient(90deg,rgb(255_255_255/0.035)_1px,transparent_1px)] [background-size:28px_28px] [mask-image:linear-gradient(to_bottom,black,transparent_85%)]"
      />
      <div className="relative grid lg:grid-cols-[minmax(0,1fr)_420px]">
        <div className="min-w-0 px-5 py-5 sm:px-6">
          <p className="flex items-center gap-2 font-mono text-[11px] font-medium tracking-[0.12em] text-[#ff8a80]">
            <span className="relative flex size-2" aria-hidden="true">
              <span className="absolute inline-flex size-full rounded-full bg-[#ff5d64]/70 motion-safe:animate-ping" />
              <span className="relative inline-flex size-2 rounded-full bg-[#ff5d64]" />
            </span>
            ACTIVE INCIDENT
          </p>
          <h2 id="incident-h" className="mt-2 flex items-center gap-3 text-[34px] leading-none font-semibold tracking-[-0.035em]">
            <Siren aria-hidden="true" className="size-7 text-[#ff5d64]" />
            Compromised
          </h2>
          <p className="mt-3 max-w-[64ch] text-[13px] leading-relaxed text-white/75">{VERDICT.Compromised.note}</p>
          <dl className="mt-5 grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-white/10 bg-white/10 xl:grid-cols-4">
            {facts.map(([k, v, sub]) => (
              <div key={k} className="min-w-0 bg-[#141112] px-3 py-2.5">
                <dt className="text-[11px] text-white/50">{k}</dt>
                <dd className="mt-0.5 truncate font-mono text-[13px] font-medium text-white tabular-nums">{v}</dd>
                <dd className="truncate text-[11px] text-white/45" title={sub}>
                  {sub}
                </dd>
              </div>
            ))}
          </dl>
          <h3 className="mt-5 mb-1.5 text-[12px] font-medium text-white/55">Why this verdict</h3>
          <Reasons a={a} dark />
          <div className="mt-5">
            <SevStrip a={a} dark />
          </div>
        </div>
        <div className="flex flex-col border-t border-white/10 bg-white/[0.025] px-5 py-5 sm:px-6 lg:border-t-0 lg:border-l">
          <h3 className="flex items-center justify-between text-[13px] font-semibold">
            Contain now
            {all > 0 && (
              <span className="font-mono text-[11.5px] font-normal text-white/60 tabular-nums">
                {done}/{all} steps done
              </span>
            )}
          </h3>
          {all > 0 && <Progress value={(done / all) * 100} className="mt-2" track="bg-white/10" tone="bg-[#ff5d64]" label="Remediation steps done" />}
          {!q.data && ids.size > 0 ? (
            <div className="mt-4 flex flex-col gap-2" aria-busy="true">
              {[0, 1, 2].map((i) => (
                <div key={i} className="h-12 animate-pulse rounded-lg bg-white/[0.06]" />
              ))}
            </div>
          ) : open.length ? (
            <ul className="mt-4 flex flex-col gap-2" aria-label="Risks still open">
              {(more ? open : open.slice(0, 5)).map((x) => (
                <li key={`${x.attack}-${x.step}`}>
                  <Link to={`/assessment/attacks/${x.attack}#plan`} className="group flex items-start gap-3 rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2.5 hover:border-[#ff5d64]/50 hover:bg-[#ff5d64]/[0.07]">
                    <span aria-hidden="true" className="mt-1 size-2 shrink-0 rounded-full bg-[#ff5d64] shadow-[0_0_0_3px_rgb(255_93_100/0.18)]" />
                    <span className="min-w-0 flex-1">
                      <span className="block text-[12.5px] font-medium text-white">{x.text}</span>
                      <span className="block truncate text-[11.5px] text-white/50">
                        <span className="font-mono">{x.attack}</span> · {x.title}
                      </span>
                    </span>
                    <span className="mt-0.5 flex shrink-0 items-center gap-1 text-[11.5px] font-medium text-white/60 group-hover:text-white">
                      Fix <ArrowRight aria-hidden="true" className="size-3.5" />
                    </span>
                  </Link>
                </li>
              ))}
              {open.length > 5 && (
                <li>
                  <button type="button" aria-expanded={more} onClick={() => setMore((m) => !m)} className="text-[12px] font-medium text-white/60 underline-offset-4 hover:text-white hover:underline">
                    {more ? 'Show fewer' : `${open.length - 5} more open risks`}
                  </button>
                </li>
              )}
            </ul>
          ) : (
            <p className="mt-4 flex items-center gap-2 rounded-lg border border-white/10 px-3 py-3 text-[12.5px] text-white/80">
              <CircleCheck aria-hidden="true" className="size-4 text-[#29ad32]" /> Every containment step is done.
            </p>
          )}
          {breached[0] && (
            <Link to={`/assessment/attacks/${breached[0].id}#plan`} className="mt-4 inline-flex h-8 items-center justify-center gap-1.5 rounded-md bg-white px-3 text-[12.5px] font-medium text-[#0d0b0c] hover:bg-white/90">
              Open the remediation plan <ArrowRight aria-hidden="true" className="size-3.5" />
            </Link>
          )}
          <div className="mt-auto pt-5">
            <Analysed a={a} dark />
          </div>
        </div>
      </div>
    </section>
  );
}

/* ── Suspicious / Needs review: the review queue ───────────────────────── */
function ReviewHero({ a }) {
  const { caseId, go, openFinding } = useCaseNav();
  const v = VERDICT[a.verdict];
  const Icon = v.icon;
  const q = useQuery((signal) => fetchFindings(caseId, { status: 'open' }, signal), [caseId, a.ran_at]);
  const queue = q.data?.findings?.slice(0, 5) ?? null;
  const t = total(a);
  const reviewed = a.cleared;
  const suspicious = a.verdict === 'Suspicious';
  return (
    <section aria-labelledby="verdict-h" className={cn('relative overflow-hidden rounded-xl border bg-surface shadow-xs', suspicious ? 'border-sev-high/40' : 'border-line')}>
      <div
        aria-hidden="true"
        className={cn('pointer-events-none absolute inset-x-0 top-0 h-28', suspicious ? 'bg-[linear-gradient(to_bottom,var(--color-sev-high-soft),transparent)]' : 'bg-[linear-gradient(to_bottom,var(--color-aws-select),transparent)]')}
      />
      <div className="relative grid lg:grid-cols-[minmax(0,1fr)_420px]">
        <div className="min-w-0 px-5 py-5 sm:px-6">
          <p className={cn('flex items-center gap-1.5 text-[12px] font-medium', v.tone)}>
            <Icon aria-hidden="true" className="size-3.5" /> {suspicious ? 'Investigate' : 'Review'}
          </p>
          <h2 id="verdict-h" className="mt-1.5 text-[30px] leading-none font-semibold tracking-[-0.03em] text-ink">
            {a.verdict}
          </h2>
          <p className="mt-3 max-w-[64ch] text-[13px] leading-relaxed text-ink-2">{v.note}</p>
          <div className="mt-5">
            <SevStrip a={a} />
          </div>
          <h3 className="mt-5 mb-1.5 text-[12px] font-medium text-ink-3">Why this verdict</h3>
          <Reasons a={a} />
          <div className="mt-4">
            <Analysed a={a} />
          </div>
        </div>
        <div className="flex flex-col border-t border-line bg-surface-2/40 px-5 py-5 sm:px-6 lg:border-t-0 lg:border-l">
          <h3 className="flex items-center justify-between text-[13px] font-semibold text-ink">
            Review queue
            <span className="font-mono text-[11.5px] font-normal text-ink-3 tabular-nums">
              {reviewed}/{t + reviewed} reviewed
            </span>
          </h3>
          <Progress value={((reviewed || 0) / Math.max(1, t + reviewed)) * 100} className="mt-2" tone="bg-aws-success" label="Findings reviewed" />
          <p className="mt-2 text-[12px] leading-snug text-ink-3">Confirm each with its owner. Mark it expected if it is, and the verdict updates on the next run.</p>
          {!queue ? (
            <div className="mt-3 flex flex-col gap-2" aria-busy="true">
              {[0, 1, 2].map((i) => (
                <div key={i} className="h-11 animate-pulse rounded-lg bg-surface-2" />
              ))}
            </div>
          ) : (
            <ol className="mt-3 flex flex-col gap-1.5">
              {queue.map((f) => (
                <li key={f.id}>
                  <button type="button" onClick={() => openFinding(f.id)} className="group flex w-full items-start gap-2.5 rounded-lg border border-line bg-surface px-3 py-2 text-left shadow-xs hover:border-line-strong">
                    <SevIcon value={f.severity} className="mt-0.5" />
                    <span className="sr-only">{SEV[f.severity].label}: </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[12.5px] font-medium text-ink">{f.title}</span>
                      <span className="block truncate font-mono text-[11px] text-ink-3">{short(f.actor)}</span>
                    </span>
                    <ArrowRight aria-hidden="true" className="mt-0.5 size-3.5 shrink-0 text-ink-3 group-hover:text-ink" />
                  </button>
                </li>
              ))}
            </ol>
          )}
          {t > 5 && (
            <Btn size="sm" className="mt-3 self-start" onClick={() => go('findings')}>
              All {t} open findings
            </Btn>
          )}
        </div>
      </div>
    </section>
  );
}

/* ── No evidence: a clean result, with its limits ─────────────────────── */
function ClearHero({ a }) {
  const c = a.coverage;
  return (
    <section aria-labelledby="verdict-h" className="relative overflow-hidden rounded-xl border border-aws-success/30 bg-surface px-5 py-6 shadow-xs sm:px-6">
      <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-28 bg-[linear-gradient(to_bottom,rgb(3_127_12/0.08),transparent)]" />
      <div className="relative flex flex-wrap items-start gap-5">
        <span className="grid size-12 shrink-0 place-items-center rounded-full bg-aws-success/12 text-aws-success">
          <ShieldCheck aria-hidden="true" className="size-6" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 id="verdict-h" className="text-[28px] leading-tight font-semibold tracking-[-0.03em] text-ink">
            No evidence of compromise
          </h2>
          <p className="mt-2 max-w-[70ch] text-[13px] leading-relaxed text-ink-2">{VERDICT['No evidence of compromise'].note}</p>
          <p className="mt-2 text-[12.5px] text-ink-3">
            Coverage is <b className="font-semibold text-ink">{c.level}</b>
            {c.blind_spots.length ? ` · ${c.blind_spots.length} things these logs cannot show (see Coverage below)` : ''}.
          </p>
          <div className="mt-4">
            <Analysed a={a} />
          </div>
        </div>
      </div>
    </section>
  );
}
