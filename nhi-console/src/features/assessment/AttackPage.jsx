import { useEffect, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { ArrowLeft, ChevronDown, CircleCheck, Crosshair, ExternalLink, FileDown, Fingerprint, KeyRound, ShieldAlert, Target } from 'lucide-react';
import { fetchAttack } from '../../lib/api/assessment';
import { onResponseChange } from '../../lib/api/response';
import { useQuery } from '../../lib/hooks';
import { formatNumber } from '../../lib/format';
import { identityTypeLabel } from '../identities/meta';
import { PageHeader } from '../../shell/PageHeader';
import { Button } from '../../ui/Button';
import { Panel, PanelHeader } from '../../ui/Panel';
import { DetailSkeleton } from '../../ui/Skeleton';
import { ErrorState } from '../../ui/States';
import { Tag } from '../../ui/Tag';
import { cn } from '../../ui/cn';
import { ATTACK_OUTCOME, Chip, LOG, OUTCOME, OutcomeTag, PHASE, PlanStep, RecordDrawer, SEVERITY, STATUS, briefAttack, duration, shortArn, utc } from './parts';

/*
 * One attack: is it over, the way it went (attacker → credential → identity
 * → targets), what it cost, the story step by step with the log records
 * that prove each step, and the response plan.
 */
export default function AttackPage() {
  const { id } = useParams();
  const { hash } = useLocation();
  const [rev, setRev] = useState(0);
  const q = useQuery((signal) => fetchAttack(id, signal), [id, rev]);
  const [record, setRecord] = useState(null);
  const a = q.data;
  /* A key switched off anywhere in the console closes its step here too. */
  useEffect(() => onResponseChange(() => setRev((n) => n + 1)), []);
  useEffect(() => {
    if (a && hash === '#plan') document.getElementById('plan')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [a, hash]);
  if (q.isError && !a) return <ErrorState error={q.error} onRetry={q.refetch} />;
  if (!a) {
    return (
      <Panel>
        <DetailSkeleton rows={10} />
      </Panel>
    );
  }
  const refresh = () => setRev((n) => n + 1);
  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title={a.title}
        lede={
          <span className="flex flex-col gap-1.5">
            <span className="flex flex-wrap items-center gap-1.5">
              <span className="font-mono text-[12.5px] text-ink-3">{a.id}</span>
              <Chip map={SEVERITY} value={a.severity} />
              <Tag tone="neutral" size="sm">
                {a.category}
              </Tag>
              <Chip map={ATTACK_OUTCOME} value={a.outcome} />
              <Chip map={STATUS} value={a.status} />
            </span>
            <span className="text-[12.5px] text-ink-3">{a.technical}</span>
          </span>
        }
        actions={
          <>
            <Button variant="secondary" icon={FileDown} onClick={() => briefAttack(a)}>
              Download briefing
            </Button>
            <Button variant="ghost" as={Link} to="/assessment" icon={ArrowLeft}>
              All attacks
            </Button>
          </>
        }
      />

      <section className="grid gap-5 xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <Panel>
          <PanelHeader title="What happened" />
          <p className="mt-2 text-[14px] leading-relaxed text-ink">{a.summary}</p>
          <dl className="mt-4 grid gap-x-6 gap-y-3 text-[12.5px] sm:grid-cols-3">
            <div>
              <dt className="text-[11px] text-ink-3">Started</dt>
              <dd className="font-mono text-ink">{utc(a.first_at)} UTC</dd>
            </div>
            <div>
              <dt className="text-[11px] text-ink-3">Last attacker activity</dt>
              <dd className="font-mono text-ink">{a.last_attacker_at ? `${utc(a.last_attacker_at)} UTC` : '-'}</dd>
            </div>
            <div>
              <dt className="text-[11px] text-ink-3">{a.contained_at ? 'Contained after' : 'Open for'}</dt>
              <dd className="text-ink">{duration(a.dwell_ms)}</dd>
            </div>
          </dl>
        </Panel>
        <IsItOver a={a} />
      </section>

      <AttackPath a={a} />

      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4" aria-label="Damage">
        {a.damage.map((d) => (
          <div key={d.label} className="rounded-[12px] border border-line bg-surface px-4 py-3.5">
            <p className="text-[11.5px] text-ink-3">{d.label}</p>
            <p data-numeric="" className="mt-0.5 text-[22px] leading-tight font-semibold text-ink">
              {d.value}
            </p>
            <p className="mt-1 text-[11.5px] text-ink-3">{d.detail}</p>
          </div>
        ))}
      </section>

      <Story a={a} onRecord={setRecord} />

      <section id="plan" className="scroll-mt-20" aria-label="Response plan">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="text-[15px] font-semibold text-ink">Response plan</h2>
            <p className="text-[12.5px] text-ink-3">
              {a.steps_done} of {a.steps_total} done. Switching a key off here, or anywhere in the console, closes its step.
            </p>
          </div>
        </div>
        <div className="mt-3 grid items-start gap-4 lg:grid-cols-3">
          {a.plan.map((col) => (
            <div key={col.phase} className="rounded-[var(--radius-panel)] border border-line bg-surface-2/50 p-3">
              <h3 className="px-1 text-[13px] font-semibold text-ink">{PHASE[col.phase].label}</h3>
              <p className="px-1 text-[11.5px] text-ink-3">{PHASE[col.phase].hint}</p>
              <ol className="mt-2.5 flex flex-col gap-2">
                {col.steps.length ? col.steps.map((s) => <PlanStep key={s.key} attack={a} step={s} onChanged={refresh} />) : <li className="px-1 py-2 text-[12px] text-ink-3">Nothing needed.</li>}
              </ol>
            </div>
          ))}
        </div>
      </section>

      <Panel>
        <PanelHeader title="MITRE ATT&CK" subtitle="The techniques this attack used, and how each one showed up in the logs." />
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[640px] text-left text-[12.5px]">
            <thead className="text-[11px] tracking-wide text-ink-3 uppercase">
              <tr className="border-b border-line">
                <th className="py-2 pr-3 font-semibold">Technique</th>
                <th className="px-3 py-2 font-semibold">Tactic</th>
                <th className="px-3 py-2 font-semibold">How it showed</th>
                <th className="py-2 pl-3 text-right font-semibold">Records</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {a.techniques.map((t) => (
                <tr key={t.id}>
                  <td className="py-2 pr-3">
                    <a href={`https://attack.mitre.org/techniques/${t.id.replace('.', '/')}/`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-mono text-brand hover:underline">
                      {t.id} <ExternalLink aria-hidden="true" className="size-3" />
                    </a>
                    <span className="block text-ink">{t.name}</span>
                  </td>
                  <td className="px-3 py-2 text-ink-2">{t.tactic}</td>
                  <td className="px-3 py-2 text-ink-2">{t.seen_as}</td>
                  <td className="py-2 pl-3 text-right" data-numeric="">
                    {formatNumber(t.calls)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
      <RecordDrawer id={record} onClose={() => setRecord(null)} />
    </div>
  );
}

/* Is it over? What is still exposed, said plainly, with the fix one click away. */
function IsItOver({ a }) {
  const over = a.exposures.length === 0;
  return (
    <div data-scene="is-it-over" className={cn('rounded-[var(--radius-panel)] border p-5', over ? 'border-low/40 bg-low-soft/40' : 'border-critical/35 bg-critical-soft/35')}>
      <p className="text-[11px] font-semibold tracking-wide text-ink-3 uppercase">Is it over?</p>
      <h2 className={cn('mt-1 flex items-center gap-2 text-[18px] font-semibold', over ? 'text-low' : 'text-critical')}>
        {over ? <CircleCheck aria-hidden="true" className="size-5" /> : <ShieldAlert aria-hidden="true" className="size-5" />}
        {over ? 'Nothing left exposed' : `Not yet: ${a.exposures.length} ${a.exposures.length === 1 ? 'thing is' : 'things are'} still exposed`}
      </h2>
      {over ? (
        <p className="mt-2 text-[12.5px] text-ink-2">Every risk this attack left behind has been closed. Finish the remaining clean-up and prevention steps to close the attack.</p>
      ) : (
        <ul className="mt-3 flex flex-col gap-2">
          {a.exposures.map((x) => (
            <li key={x.step} className="flex items-start gap-2 text-[13px] text-ink">
              <span aria-hidden="true" className="mt-1.5 size-2 shrink-0 rounded-full bg-critical" />
              <span>
                {x.text}.{' '}
                <a href="#plan" className="font-medium text-brand hover:underline">
                  Fix
                </a>
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Box({ icon: Icon, title, children, tone = 'neutral' }) {
  return (
    <div className={cn('min-w-0 flex-1 rounded-[12px] border bg-surface p-3.5', tone === 'critical' ? 'border-critical/40' : 'border-line')}>
      <p className="flex items-center gap-1.5 text-[11px] font-semibold tracking-wide text-ink-3 uppercase">
        <Icon aria-hidden="true" className="size-3.5" /> {title}
      </p>
      <div className="mt-2 text-[12.5px]">{children}</div>
    </div>
  );
}
function Arrow() {
  return (
    <span aria-hidden="true" className="flex shrink-0 items-center justify-center text-ink-3 lg:px-1">
      <span className="hidden h-px w-6 bg-ink-3/50 lg:block" />
      <ChevronDown className="size-4 lg:-rotate-90" />
    </span>
  );
}


/* The way the attack went: who, with what, as whom, against what. */
function AttackPath({ a }) {
  const p = a.path;
  return (
    <Panel>
      <PanelHeader title="How the attack went" subtitle="From the attacker to what they reached. Select the identity to open its page." />
      <div className="mt-4 flex flex-col items-stretch gap-2 lg:flex-row">
        <Box icon={Crosshair} title="Attacker" tone="critical">
          {p.attackers.length ? (
            p.attackers.map((x) => (
              <p key={x.ip} className="mb-1.5 last:mb-0">
                <span className="font-mono font-semibold text-ink">{x.ip}</span>
                <span className="block text-[11.5px] text-ink-3">
                  {x.kind}, {x.country}
                </span>
              </p>
            ))
          ) : (
            <p className="text-ink-2">No outside address: the change came from your own pipeline.</p>
          )}
        </Box>
        <Arrow />
        <Box icon={KeyRound} title="Way in">
          {p.credential ? (
            <>
              <p className="font-mono font-semibold [overflow-wrap:anywhere] text-ink">{p.credential.name}</p>
              <p className="text-[11.5px] text-ink-3">{a.entry.how}</p>
              {p.credential.status === 'active' && (
                <Tag tone="critical" size="sm" className="mt-1.5">
                  Still works
                </Tag>
              )}
            </>
          ) : (
            <p className="text-ink-2">{a.entry.how}</p>
          )}
        </Box>
        <Arrow />
        <Box icon={Fingerprint} title="Acting as">
          {p.identity ? (
            <>
              <Link to={`/identities/${p.identity.id}`} className="font-mono font-semibold text-brand hover:underline">
                {p.identity.name}
              </Link>
              <p className="text-[11.5px] text-ink-3">
                {identityTypeLabel(p.identity.type)} · {p.identity.account_name}
              </p>
            </>
          ) : (
            '-'
          )}
        </Box>
        <Arrow />
        <Box icon={Target} title="Reached">
          <ul className="flex flex-col gap-1.5">
            {p.targets.map((t) => (
              <li key={t.name}>
                <span className="flex flex-wrap items-center gap-1.5">
                  <span className="font-mono font-semibold text-ink">{t.name}</span>
                  <OutcomeTag value={t.outcome} />
                </span>
                <span className="block text-[11.5px] text-ink-3">
                  {t.kind} · {t.note}
                </span>
              </li>
            ))}
          </ul>
        </Box>
      </div>
      {a.exposure_finding && (
        <Link to={`/exposure?finding=${encodeURIComponent(a.exposure_finding)}`} className="mt-3 inline-flex items-center gap-1.5 text-[12.5px] font-medium text-brand hover:underline">
          The leak on Credential exposure <ExternalLink aria-hidden="true" className="size-3" />
        </Link>
      )}
    </Panel>
  );
}

/* The story: one plain step after another, each with the records behind it. */
function Story({ a, onRecord }) {
  const [open, setOpen] = useState(() => new Set());
  const toggle = (n) => setOpen((s) => {
    const next = new Set(s);
    if (next.has(n)) next.delete(n);
    else next.add(n);
    return next;
  });
  return (
    <Panel>
      <PanelHeader title="Step by step" subtitle="What the attacker did, in order, and whether each step worked. Open a step to see the log records that prove it." />
      <ol className="mt-4">
        {a.story.map((s, k) => {
          const m = OUTCOME[s.outcome] ?? OUTCOME.seen;
          const last = k === a.story.length - 1;
          return (
            <li key={s.n} data-scene={`step-${s.n}`} className="relative flex gap-4 pb-4">
              {!last && <span aria-hidden="true" className="absolute top-9 bottom-0 left-[15px] w-px bg-line" />}
              <span className={cn('relative z-[1] grid size-8 shrink-0 place-items-center rounded-full border text-[12px] font-semibold', m.ring)}>{s.n}</span>
              <div className="min-w-0 flex-1 rounded-[12px] border border-line bg-surface">
                <div className="flex flex-wrap items-start justify-between gap-2 px-4 pt-3">
                  <div className="min-w-0">
                    <p className="text-[11px] font-semibold tracking-wide text-ink-3 uppercase">{s.stage_label}</p>
                    <h3 className="text-[14px] font-semibold text-ink">{s.title}</h3>
                  </div>
                  <OutcomeTag value={s.outcome} />
                </div>
                <p className="px-4 pt-1 text-[12.5px] text-ink-2">{s.detail}</p>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 pt-2 pb-3 text-[12px] text-ink-3">
                  {s.at ? <span className="font-mono">{s.end_at && s.end_at !== s.at ? `${utc(s.at)} → ${utc(s.end_at, { date: s.end_at.slice(0, 10) !== s.at.slice(0, 10) })}` : utc(s.at)} UTC</span> : <span>No log record</span>}
                  {s.calls > 0 && <span data-numeric="">{formatNumber(s.calls)} {s.calls === 1 ? 'record' : 'records'}</span>}
                  {s.events.length > 0 && (
                    <button type="button" onClick={() => toggle(s.n)} aria-expanded={open.has(s.n)} className="inline-flex items-center gap-1 font-medium text-brand hover:underline">
                      {open.has(s.n) ? 'Hide the log records' : `See the log records (${s.events.length})`}
                      <ChevronDown aria-hidden="true" className={cn('size-3.5 transition-transform', open.has(s.n) && 'rotate-180')} />
                    </button>
                  )}
                </div>
                {open.has(s.n) && (
                  <div className="overflow-x-auto border-t border-line">
                    <table className="w-full min-w-[720px] text-left text-[12px]">
                      <tbody className="divide-y divide-line">
                        {s.events.map((e) => (
                          <tr key={e.id} onClick={() => onRecord(e.id)} className="cursor-pointer hover:bg-surface-2/60">
                            <td className="py-2 pr-3 pl-4 font-mono whitespace-nowrap text-ink-2">{utc(e.at)}</td>
                            <td className="px-3 py-2 text-ink-3">{LOG[e.source] ?? e.source}</td>
                            <td className="px-3 py-2 font-mono font-semibold text-ink">
                              {e.service.split('.')[0]}:{e.event_name}
                              {e.count > 1 && <span className="ml-1 font-normal text-ink-3">×{formatNumber(e.count)}</span>}
                            </td>
                            <td className="max-w-[220px] truncate px-3 py-2 font-mono text-ink-2">{shortArn(e.principal?.arn) || '-'}</td>
                            <td className="px-3 py-2 font-mono text-ink-2">{e.source_ip ?? '-'}</td>
                            <td className="py-2 pr-4 pl-3 text-right">
                              <OutcomeTag value={e.responder ? 'response' : e.error_code ? 'blocked' : e.source === 'code-scan' ? 'exposed' : 'succeeded'} />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </li>
          );
        })}
      </ol>
    </Panel>
  );
}
