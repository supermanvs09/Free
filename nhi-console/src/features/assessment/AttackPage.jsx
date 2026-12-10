import { useEffect, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { ArrowLeft, ChevronDown, ChevronRight, CircleCheck, Crosshair, ExternalLink, FileDown, Fingerprint, KeyRound, ShieldAlert, Target } from 'lucide-react';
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
 * One attack: is it over, what happened and what it cost, the way it went
 * (attacker → way in → identity → what was reached), the steps with the log
 * records that prove each one, and the remediation plan.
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
    <div className="flex flex-col gap-4">
      <PageHeader
        title={a.title}
        lede={
          <span className="flex flex-wrap items-center gap-1.5">
            <span className="font-mono text-[12px] text-ink-3">{a.id}</span>
            <Chip map={SEVERITY} value={a.severity} />
            <Chip map={ATTACK_OUTCOME} value={a.outcome} />
            <Chip map={STATUS} value={a.status} />
            <span className="text-[12px] text-ink-3">
              {a.category} · {a.technical}
            </span>
          </span>
        }
        actions={
          <>
            <Button variant="ghost" as={Link} to="/assessment" icon={ArrowLeft}>
              All attacks
            </Button>
            <Button variant="secondary" icon={FileDown} onClick={() => briefAttack(a)}>
              Download briefing
            </Button>
          </>
        }
      />

      <section className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <Panel>
          <PanelHeader title="What happened" />
          <p className="mt-2 max-w-[78ch] text-[13px] leading-relaxed text-ink-2">{a.summary}</p>
          <dl className="mt-4 grid grid-cols-2 gap-x-5 gap-y-3 border-t border-line pt-3.5 sm:grid-cols-4">
            {a.damage.map((d) => (
              <div key={d.label} className="min-w-0" title={d.detail}>
                <dt className="text-[11.5px] leading-snug text-ink-3">{d.label}</dt>
                <dd data-numeric="" className="mt-0.5 truncate text-[15px] font-semibold text-ink">
                  {d.value}
                </dd>
              </div>
            ))}
          </dl>
          <p className="mt-3 text-[12px] text-ink-3">
            Started {utc(a.first_at, { seconds: false })} UTC · last attacker activity {a.last_attacker_at ? `${utc(a.last_attacker_at, { seconds: false })} UTC` : '-'} · {a.contained_at ? 'contained after' : 'open for'} {duration(a.dwell_ms)}
          </p>
        </Panel>
        <IsItOver a={a} />
      </section>

      <AttackPath a={a} />
      <Story a={a} onRecord={setRecord} />

      <section id="plan" className="scroll-mt-20" aria-label="Remediation plan">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-[14px] font-semibold text-ink">Remediation plan</h2>
          <span className="text-[12px] text-ink-3">
            {a.steps_done} of {a.steps_total} done · switching a key off anywhere in the console closes its step
          </span>
        </div>
        <div className="mt-2.5 grid grid-cols-1 items-start gap-3 lg:grid-cols-3">
          {a.plan.map((col) => (
            <div key={col.phase} className="min-w-0 rounded-[var(--radius-panel)] border border-line bg-surface-2/50 p-2.5">
              <p className="px-1.5 pt-0.5 text-[13px] font-semibold text-ink">
                {PHASE[col.phase].label} <span className="font-normal text-ink-3">· {PHASE[col.phase].hint}</span>
              </p>
              <ol className="mt-2 flex flex-col gap-2">
                {col.steps.length ? col.steps.map((s) => <PlanStep key={s.key} attack={a} step={s} onChanged={refresh} />) : <li className="px-1.5 py-2 text-[12px] text-ink-3">Nothing needed.</li>}
              </ol>
            </div>
          ))}
        </div>
      </section>

      <Panel>
        <PanelHeader title="MITRE ATT&CK" subtitle="Techniques used, and how each showed up in the logs." />
        <div className="mt-2.5 overflow-x-auto">
          <table className="w-full min-w-[640px] text-left text-[12.5px]">
            <thead className="text-[11px] text-ink-3">
              <tr className="border-b border-line">
                <th className="py-2 pr-3 font-medium">Technique</th>
                <th className="px-3 py-2 font-medium">Tactic</th>
                <th className="px-3 py-2 font-medium">How it showed</th>
                <th className="py-2 pl-3 text-right font-medium">Records</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {a.techniques.map((t) => (
                <tr key={t.id}>
                  <td className="py-2 pr-3">
                    <a href={`https://attack.mitre.org/techniques/${t.id.replace('.', '/')}/`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-mono text-[12px] text-brand hover:underline">
                      {t.id} <ExternalLink aria-hidden="true" className="size-3" />
                    </a>{' '}
                    <span className="text-ink">{t.name}</span>
                  </td>
                  <td className="px-3 py-2 text-ink-2">{t.tactic}</td>
                  <td className="px-3 py-2 text-ink-2">{t.seen_as}</td>
                  <td className="py-2 pl-3 text-right text-ink-2" data-numeric="">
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
    <div data-scene="is-it-over" className={cn('rounded-[var(--radius-panel)] border p-4', over ? 'border-low/40 bg-low-soft/40' : 'border-critical/30 bg-critical-soft/30')}>
      <h2 className={cn('flex items-center gap-2 text-[14px] font-semibold', over ? 'text-low' : 'text-critical')}>
        {over ? <CircleCheck aria-hidden="true" className="size-4" /> : <ShieldAlert aria-hidden="true" className="size-4" />}
        {over ? 'Nothing left exposed' : `Not over: ${a.exposures.length} ${a.exposures.length === 1 ? 'risk' : 'risks'} still open`}
      </h2>
      {over ? (
        <p className="mt-1.5 text-[12.5px] text-ink-2">Every risk this attack left behind is closed. Finish the remaining clean-up and prevention steps to close the attack.</p>
      ) : (
        <ul className="mt-2 flex flex-col gap-1.5">
          {a.exposures.map((x) => (
            <li key={x.step} className="flex items-start gap-2 text-[13px] text-ink">
              <span aria-hidden="true" className="mt-[7px] size-1.5 shrink-0 rounded-full bg-critical" />
              <span className="min-w-0 flex-1">{x.text}</span>
            </li>
          ))}
        </ul>
      )}
      {!over && (
        <a href="#plan" className="mt-3 inline-flex items-center gap-1 text-[12.5px] font-medium text-brand hover:underline">
          Go to the remediation plan <ChevronRight aria-hidden="true" className="size-3.5" />
        </a>
      )}
    </div>
  );
}

function PathCell({ icon: Icon, title, children }) {
  return (
    <div className="min-w-0 flex-1 px-4 py-3">
      <p className="flex items-center gap-1.5 text-[12px] font-medium text-ink-3">
        <Icon aria-hidden="true" className="size-3.5" /> {title}
      </p>
      <div className="mt-1.5 text-[12.5px]">{children}</div>
    </div>
  );
}

/* The way the attack went: who, with what, as whom, against what. */
function AttackPath({ a }) {
  const p = a.path;
  return (
    <Panel flush className="overflow-hidden">
      <div className="border-b border-line px-4 py-2.5">
        <h2 className="text-[14px] font-semibold text-ink">How the attack went</h2>
      </div>
      <div className="flex flex-col divide-y divide-line lg:flex-row lg:divide-x lg:divide-y-0">
        <PathCell icon={Crosshair} title="Attacker">
          {p.attackers.length ? (
            p.attackers.map((x) => (
              <p key={x.ip} className="mb-1 last:mb-0">
                <span className="font-mono text-ink">{x.ip}</span> <span className="text-ink-3">· {x.kind}, {x.country}</span>
              </p>
            ))
          ) : (
            <p className="text-ink-2">No outside address: the change came from your own pipeline.</p>
          )}
        </PathCell>
        <PathCell icon={KeyRound} title="Way in">
          {p.credential ? (
            <>
              <p className="flex flex-wrap items-center gap-1.5">
                <span className="font-mono [overflow-wrap:anywhere] text-ink">{p.credential.name}</span>
                {p.credential.status === 'active' && (
                  <Tag tone="critical" size="sm">
                    Still works
                  </Tag>
                )}
              </p>
              <p className="mt-0.5 text-[12px] text-ink-3">{a.entry.how}</p>
            </>
          ) : (
            <p className="text-ink-2">{a.entry.how}</p>
          )}
        </PathCell>
        <PathCell icon={Fingerprint} title="Acting as">
          {p.identity ? (
            <>
              <Link to={`/identities/${p.identity.id}`} className="font-mono text-brand hover:underline">
                {p.identity.name}
              </Link>
              <p className="mt-0.5 text-[12px] text-ink-3">
                {identityTypeLabel(p.identity.type)} in {p.identity.account_name}
              </p>
            </>
          ) : (
            '-'
          )}
        </PathCell>
        <PathCell icon={Target} title="Reached">
          <ul className="flex flex-col gap-1.5">
            {p.targets.map((t) => (
              <li key={t.name} className="min-w-0">
                <span className="flex flex-wrap items-center gap-1.5">
                  <span className="font-mono text-ink">{t.name}</span>
                  <OutcomeTag value={t.outcome} />
                </span>
                <span className="block text-[12px] text-ink-3">{t.note}</span>
              </li>
            ))}
          </ul>
        </PathCell>
      </div>
      {a.exposure_finding && (
        <div className="border-t border-line px-4 py-2.5">
          <Link to={`/exposure?finding=${encodeURIComponent(a.exposure_finding)}`} className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-brand hover:underline">
            The leak on Credential exposure <ExternalLink aria-hidden="true" className="size-3" />
          </Link>
        </div>
      )}
    </Panel>
  );
}

/* The story: one plain step after another, each with the records behind it. */
function Story({ a, onRecord }) {
  const [open, setOpen] = useState(() => new Set());
  const toggle = (n) =>
    setOpen((s) => {
      const next = new Set(s);
      if (next.has(n)) next.delete(n);
      else next.add(n);
      return next;
    });
  return (
    <Panel flush className="overflow-hidden">
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-line px-4 py-2.5">
        <h2 className="text-[14px] font-semibold text-ink">Step by step</h2>
        <span className="text-[12px] text-ink-3">Open a step for the log records that prove it</span>
      </div>
      <ol className="divide-y divide-line">
        {a.story.map((s) => {
          const m = OUTCOME[s.outcome] ?? OUTCOME.seen;
          const isOpen = open.has(s.n);
          const canOpen = s.events.length > 0;
          return (
            <li key={s.n} data-scene={`step-${s.n}`}>
              <button
                type="button"
                disabled={!canOpen}
                onClick={() => toggle(s.n)}
                aria-expanded={canOpen ? isOpen : undefined}
                className={cn('grid w-full grid-cols-[28px_minmax(0,1fr)_auto] items-start gap-x-3 px-4 py-3 text-left', canOpen && 'hover:bg-surface-2/60')}
              >
                <span className={cn('grid size-6 place-items-center rounded-full border text-[11px] font-semibold', m.ring)}>{s.n}</span>
                <span className="min-w-0">
                  <span className="block text-[13px] font-medium text-ink">{s.title}</span>
                  <span className="mt-0.5 block text-[12px] text-ink-3">{s.detail}</span>
                  <span className="mt-1 flex flex-wrap items-center gap-x-2 text-[11.5px] text-ink-3">
                    <span>{s.stage_label}</span>
                    <span aria-hidden="true">·</span>
                    {s.at ? <span>{s.end_at && s.end_at !== s.at ? `${utc(s.at)} – ${utc(s.end_at, { date: s.end_at.slice(0, 10) !== s.at.slice(0, 10) })}` : utc(s.at)} UTC</span> : <span>No log record</span>}
                    {s.calls > 0 && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span data-numeric="">
                          {formatNumber(s.calls)} {s.calls === 1 ? 'record' : 'records'}
                        </span>
                      </>
                    )}
                  </span>
                </span>
                <span className="flex items-center gap-2">
                  <OutcomeTag value={s.outcome} />
                  {canOpen && <ChevronDown aria-hidden="true" className={cn('size-4 text-ink-3 transition-transform', isOpen && 'rotate-180')} />}
                </span>
              </button>
              {isOpen && (
                <div className="overflow-x-auto bg-surface-2/40 pb-2 pl-[52px]">
                  <table className="w-full min-w-[700px] text-left text-[12px]">
                    <tbody className="divide-y divide-line">
                      {s.events.map((e) => (
                        <tr key={e.id} onClick={() => onRecord(e.id)} className="cursor-pointer hover:bg-surface">
                          <td className="py-1.5 pr-3 whitespace-nowrap text-ink-2">{utc(e.at)}</td>
                          <td className="px-3 py-1.5 whitespace-nowrap text-ink-3">{LOG[e.source] ?? e.source}</td>
                          <td className="px-3 py-1.5 font-mono text-ink">
                            {e.service.split('.')[0]}:{e.event_name}
                            {e.count > 1 && <span className="ml-1 text-ink-3">×{formatNumber(e.count)}</span>}
                          </td>
                          <td className="max-w-[220px] truncate px-3 py-1.5 font-mono text-ink-2">{shortArn(e.principal?.arn) || '-'}</td>
                          <td className="px-3 py-1.5 font-mono text-ink-2">{e.source_ip ?? '-'}</td>
                          <td className="py-1.5 pr-4 pl-3 text-right">
                            <OutcomeTag value={e.responder ? 'response' : e.error_code ? 'blocked' : e.source === 'code-scan' ? 'exposed' : 'succeeded'} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </li>
          );
        })}
      </ol>
    </Panel>
  );
}
