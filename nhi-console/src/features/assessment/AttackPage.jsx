import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, ChevronDown, CircleCheck, ExternalLink, FileDown, ShieldAlert } from 'lucide-react';
import { fetchAttack } from '../../lib/api/assessment';
import { onResponseChange } from '../../lib/api/response';
import { useQuery } from '../../lib/hooks';
import { formatNumber } from '../../lib/format';
import { identityTypeLabel } from '../identities/meta';
import { PageHeader } from '../../shell/PageHeader';
import { Button } from '../../ui/Button';
import { Panel } from '../../ui/Panel';
import { DetailSkeleton } from '../../ui/Skeleton';
import { ErrorState } from '../../ui/States';
import { Tabs } from '../../ui/Tabs';
import { Tag } from '../../ui/Tag';
import { cn } from '../../ui/cn';
import { ATTACK_OUTCOME, Chip, LOG, OUTCOME, OutcomeTag, PHASE, PlanStep, RecordDrawer, SEVERITY, STATUS, briefAttack, duration, shortArn, utc } from './parts';

/*
 * One attack, laid out the way incident pages in security consoles are read:
 * the story in the main column (a single timeline, then the remediation plan
 * and the techniques behind tabs) and every fact about the attack in one
 * details pane beside it.
 */
const TABS = ['story', 'plan', 'techniques'];

export default function AttackPage() {
  const { id } = useParams();
  const { hash } = useLocation();
  const navigate = useNavigate();
  const [rev, setRev] = useState(0);
  const q = useQuery((signal) => fetchAttack(id, signal), [id, rev]);
  const [record, setRecord] = useState(null);
  const a = q.data;
  const tab = TABS.includes(hash.slice(1)) ? hash.slice(1) : 'story';
  const setTab = (t) => navigate({ hash: t === 'story' ? '' : t }, { replace: true });
  /* A key switched off anywhere in the console closes its step here too. */
  useEffect(() => onResponseChange(() => setRev((n) => n + 1)), []);
  if (q.isError && !a) return <ErrorState error={q.error} onRetry={q.refetch} />;
  if (!a) {
    return (
      <Panel>
        <DetailSkeleton rows={10} />
      </Panel>
    );
  }
  const refresh = () => setRev((n) => n + 1);
  const open = a.steps_total - a.steps_done;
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
            <span className="text-[12px] text-ink-3">{a.technical}</span>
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
        tabs={
          <Tabs
            tabs={[
              { value: 'story', label: 'Attack story', count: a.story.length },
              { value: 'plan', label: 'Remediation plan', count: open || undefined },
              { value: 'techniques', label: 'MITRE ATT&CK', count: a.techniques.length },
            ]}
            value={tab}
            onChange={setTab}
          />
        }
      />

      <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[minmax(0,1fr)_320px]">
        <div className="min-w-0">
          {tab === 'story' && <Story a={a} onRecord={setRecord} />}
          {tab === 'plan' && <Plan a={a} onChanged={refresh} />}
          {tab === 'techniques' && <Techniques a={a} />}
        </div>
        <Details a={a} onPlan={() => setTab('plan')} />
      </div>
      <RecordDrawer id={record} onClose={() => setRecord(null)} />
    </div>
  );
}

/* ── Details pane: every fact about the attack, in one place ──────────── */
function Section({ title, children, className }) {
  return (
    <section className={cn('border-t border-line px-4 py-3.5 first:border-t-0', className)}>
      {title && <h2 className="mb-2 text-[12.5px] font-semibold text-ink">{title}</h2>}
      {children}
    </section>
  );
}

function Row({ label, children }) {
  return (
    <div className="grid grid-cols-[112px_minmax(0,1fr)] gap-x-3 py-1 text-[12.5px]">
      <dt className="text-ink-3">{label}</dt>
      <dd className="min-w-0 text-ink">{children}</dd>
    </div>
  );
}

function Details({ a, onPlan }) {
  const p = a.path;
  const over = a.exposures.length === 0;
  return (
    <aside className="min-w-0 xl:sticky xl:top-4">
      <Panel flush className="overflow-hidden">
        <Section className={over ? 'bg-low-soft/40' : 'bg-critical-soft/30'}>
          <div data-scene="is-it-over">
            <p className={cn('flex items-center gap-1.5 text-[13px] font-semibold', over ? 'text-low' : 'text-critical')}>
              {over ? <CircleCheck aria-hidden="true" className="size-4" /> : <ShieldAlert aria-hidden="true" className="size-4" />}
              {over ? 'Nothing left exposed' : `${a.exposures.length} ${a.exposures.length === 1 ? 'risk' : 'risks'} still open`}
            </p>
            {over ? (
              <p className="mt-1 text-[12px] text-ink-2">Every risk this attack left is closed.</p>
            ) : (
              <ul className="mt-1.5 flex flex-col gap-1">
                {a.exposures.map((x) => (
                  <li key={x.step} className="flex items-start gap-2 text-[12.5px] text-ink">
                    <span aria-hidden="true" className="mt-[6px] size-1.5 shrink-0 rounded-full bg-critical" />
                    <span className="min-w-0">{x.text}</span>
                  </li>
                ))}
              </ul>
            )}
            <button type="button" onClick={onPlan} className="mt-2 text-[12px] font-medium text-brand hover:underline">
              {a.steps_done} of {a.steps_total} remediation steps done
            </button>
          </div>
        </Section>

        <Section title="Overview">
          <dl>
            <Row label="Type">{a.category}</Row>
            <Row label="Started">{utc(a.first_at, { seconds: false })} UTC</Row>
            <Row label="Last activity">{a.last_attacker_at ? `${utc(a.last_attacker_at, { seconds: false })} UTC` : '-'}</Row>
            <Row label={a.contained_at ? 'Contained in' : 'Open for'}>{duration(a.dwell_ms)}</Row>
          </dl>
        </Section>

        <Section title="Impact">
          <dl>
            {a.damage.map((d) => (
              <Row key={d.label} label={d.label}>
                <span data-numeric="" className="font-semibold" title={d.detail}>
                  {d.value}
                </span>
              </Row>
            ))}
          </dl>
        </Section>

        <Section title="Attacker">
          {p.attackers.length ? (
            <ul className="flex flex-col gap-1">
              {p.attackers.map((x) => (
                <li key={x.ip} className="text-[12.5px]">
                  <span className="font-mono text-ink">{x.ip}</span>
                  <span className="block text-[12px] text-ink-3">
                    {x.kind}, {x.country}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-[12.5px] text-ink-2">No outside address: the change came from your own pipeline.</p>
          )}
        </Section>

        <Section title="Way in">
          {p.credential && (
            <p className="flex flex-wrap items-center gap-1.5 text-[12.5px]">
              <span className="font-mono [overflow-wrap:anywhere] text-ink">{p.credential.name}</span>
              {p.credential.status === 'active' && (
                <Tag tone="critical" size="sm">
                  Still works
                </Tag>
              )}
            </p>
          )}
          <p className="mt-0.5 text-[12px] text-ink-3">{a.entry.how}</p>
          {p.identity && (
            <p className="mt-2 text-[12.5px]">
              <span className="text-ink-3">Acting as </span>
              <Link to={`/identities/${p.identity.id}`} className="font-mono text-brand hover:underline">
                {p.identity.name}
              </Link>
              <span className="block text-[12px] text-ink-3">
                {identityTypeLabel(p.identity.type)} in {p.identity.account_name}
              </span>
            </p>
          )}
          {a.exposure_finding && (
            <Link to={`/exposure?finding=${encodeURIComponent(a.exposure_finding)}`} className="mt-2 inline-flex items-center gap-1 text-[12px] font-medium text-brand hover:underline">
              See the leak <ExternalLink aria-hidden="true" className="size-3" />
            </Link>
          )}
        </Section>

        <Section title="Reached">
          <ul className="flex flex-col gap-2">
            {p.targets.map((t) => (
              <li key={t.name} className="text-[12.5px]">
                <span className="flex items-start justify-between gap-2">
                  <span className="min-w-0 font-mono [overflow-wrap:anywhere] text-ink">{t.name}</span>
                  <OutcomeTag value={t.outcome} />
                </span>
                <span className="block text-[12px] text-ink-3">{t.note}</span>
              </li>
            ))}
          </ul>
        </Section>
      </Panel>
    </aside>
  );
}

/* ── Story: one timeline, each step with the records that prove it ────── */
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
      <div className="border-b border-line px-5 py-4">
        <h2 className="text-[14px] font-semibold text-ink">What happened</h2>
        <p className="mt-1 max-w-[80ch] text-[13px] leading-relaxed text-ink-2">{a.summary}</p>
      </div>
      <ol className="py-2">
        {a.story.map((s, i) => {
          const m = OUTCOME[s.outcome] ?? OUTCOME.seen;
          const isOpen = open.has(s.n);
          const canOpen = s.events.length > 0;
          const last = i === a.story.length - 1;
          const newDay = i === 0 || (s.at && a.story[i - 1].at && s.at.slice(0, 10) !== a.story[i - 1].at.slice(0, 10));
          return (
            <li key={s.n} data-scene={`step-${s.n}`} className="relative">
              <button
                type="button"
                disabled={!canOpen}
                onClick={() => toggle(s.n)}
                aria-expanded={canOpen ? isOpen : undefined}
                className={cn('grid w-full grid-cols-[64px_20px_minmax(0,1fr)] gap-x-3 px-5 text-left sm:grid-cols-[84px_20px_minmax(0,1fr)]', canOpen && 'hover:bg-surface-2/60')}
              >
                <span className="pt-3 text-right text-[11.5px] leading-tight text-ink-3" data-numeric="">
                  {s.at ? (
                    <>
                      {newDay && <span className="block font-medium text-ink-2">{utc(s.at, { seconds: false }).slice(0, 6)}</span>}
                      {utc(s.at, { date: false })}
                    </>
                  ) : (
                    'Not logged'
                  )}
                </span>
                <span className="relative flex justify-center">
                  <span aria-hidden="true" className={cn('absolute left-1/2 w-px -translate-x-1/2 bg-line', i === 0 ? 'top-4' : 'top-0', last ? 'h-4' : 'bottom-0')} />
                  <span aria-hidden="true" className={cn('relative mt-3 size-2.5 rounded-full ring-4 ring-surface', m.dot)} />
                </span>
                <span className="min-w-0 py-2.5">
                  <span className="flex items-start justify-between gap-3">
                    <span className="min-w-0 text-[13px] font-medium text-ink">{s.title}</span>
                    <span className="flex shrink-0 items-center gap-1.5">
                      <OutcomeTag value={s.outcome} />
                      <ChevronDown aria-hidden="true" className={cn('size-4 text-ink-3 transition-transform', !canOpen && 'invisible', isOpen && 'rotate-180')} />
                    </span>
                  </span>
                  <span className="mt-0.5 block text-[12px] text-ink-2">{s.detail}</span>
                  <span className="mt-0.5 block text-[11.5px] text-ink-3">
                    {s.stage_label}
                    {s.calls > 0 && ` · ${formatNumber(s.calls)} ${s.calls === 1 ? 'record' : 'records'}`}
                    {s.end_at && s.at && s.end_at !== s.at && ` · until ${utc(s.end_at, { date: s.end_at.slice(0, 10) !== s.at.slice(0, 10) })}`}
                  </span>
                </span>
              </button>
              {isOpen && (
                <div className="grid grid-cols-[64px_20px_minmax(0,1fr)] gap-x-3 px-5 sm:grid-cols-[84px_20px_minmax(0,1fr)]">
                  <span />
                  <span className="relative">{!last && <span aria-hidden="true" className="absolute inset-y-0 left-1/2 w-px -translate-x-1/2 bg-line" />}</span>
                  <div className="mb-2 min-w-0 overflow-x-auto rounded-[8px] border border-line">
                    <table className="w-full min-w-[620px] text-left text-[12px]">
                      <tbody className="divide-y divide-line">
                        {s.events.map((e) => (
                          <tr key={e.id} onClick={() => onRecord(e.id)} className="cursor-pointer hover:bg-surface-2/60">
                            <td className="py-1.5 pr-3 pl-3 whitespace-nowrap text-ink-2" data-numeric="">
                              {utc(e.at)}
                            </td>
                            <td className="px-3 py-1.5 whitespace-nowrap text-ink-3">{LOG[e.source] ?? e.source}</td>
                            <td className="px-3 py-1.5 font-mono text-ink">
                              {e.service.split('.')[0]}:{e.event_name}
                              {e.count > 1 && <span className="ml-1 text-ink-3">×{formatNumber(e.count)}</span>}
                            </td>
                            <td className="max-w-[200px] truncate px-3 py-1.5 font-mono text-ink-2">{shortArn(e.principal?.arn) || '-'}</td>
                            <td className="px-3 py-1.5 font-mono text-ink-2">{e.source_ip ?? '-'}</td>
                            <td className="py-1.5 pr-3 pl-3 text-right">
                              <OutcomeTag value={e.responder ? 'response' : e.error_code ? 'blocked' : e.source === 'code-scan' ? 'exposed' : 'succeeded'} />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </li>
          );
        })}
      </ol>
      <p className="border-t border-line px-5 py-2.5 text-[11.5px] text-ink-3">Times in UTC. Open a step to see its log records; open a record for the raw entry.</p>
    </Panel>
  );
}

/* ── Remediation plan: one checklist, grouped by when to do it ─────────── */
function Plan({ a, onChanged }) {
  return (
    <Panel flush className="overflow-hidden" id="plan">
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-line px-5 py-3.5">
        <h2 className="text-[14px] font-semibold text-ink">Remediation plan</h2>
        <span className="text-[12px] text-ink-3">
          {a.steps_done} of {a.steps_total} done · switching a key off anywhere in the console closes its step
        </span>
      </div>
      {a.plan.map((col) => (
        <section key={col.phase} aria-label={PHASE[col.phase].label}>
          <h3 className="border-b border-line bg-surface-2/60 px-5 py-2 text-[12.5px] font-semibold text-ink">
            {PHASE[col.phase].label} <span className="font-normal text-ink-3">· {PHASE[col.phase].hint}</span>
          </h3>
          <ol className="divide-y divide-line border-b border-line last:border-b-0">
            {col.steps.length ? col.steps.map((s) => <PlanStep key={s.key} attack={a} step={s} onChanged={onChanged} />) : <li className="px-5 py-3 text-[12px] text-ink-3">Nothing needed.</li>}
          </ol>
        </section>
      ))}
    </Panel>
  );
}

/* ── Techniques: what the attacker did, in ATT&CK terms ───────────────── */
function Techniques({ a }) {
  return (
    <Panel flush className="overflow-hidden">
      <div className="border-b border-line px-5 py-3.5">
        <h2 className="text-[14px] font-semibold text-ink">MITRE ATT&CK techniques</h2>
        <p className="mt-0.5 text-[12px] text-ink-3">Each technique, and how it showed up in the logs.</p>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[640px] text-left text-[12.5px]">
          <thead className="text-[11px] text-ink-3">
            <tr className="border-b border-line">
              <th className="px-5 py-2 font-medium">Technique</th>
              <th className="px-3 py-2 font-medium">Tactic</th>
              <th className="px-3 py-2 font-medium">How it showed</th>
              <th className="px-5 py-2 text-right font-medium">Records</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {a.techniques.map((t) => (
              <tr key={t.id}>
                <td className="px-5 py-2">
                  <a href={`https://attack.mitre.org/techniques/${t.id.replace('.', '/')}/`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-mono text-[12px] text-brand hover:underline">
                    {t.id} <ExternalLink aria-hidden="true" className="size-3" />
                  </a>{' '}
                  <span className="text-ink">{t.name}</span>
                </td>
                <td className="px-3 py-2 whitespace-nowrap text-ink-2">{t.tactic}</td>
                <td className="px-3 py-2 text-ink-2">{t.seen_as}</td>
                <td className="px-5 py-2 text-right text-ink-2" data-numeric="">
                  {formatNumber(t.calls)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Panel>
  );
}
