import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Ban, CheckCircle2, ChevronDown, CircleHelp, Eye, KeyRound, ShieldCheck, TriangleAlert, Wrench } from 'lucide-react';
import { fetchRecord, setStepDone } from '../../lib/api/assessment';
import { deactivateKey } from '../../lib/api/response';
import { useQuery } from '../../lib/hooks';
import { formatNumber } from '../../lib/format';
import { Button } from '../../ui/Button';
import { Badge } from './kit';
import { CopyableValue } from '../../ui/Copyable';
import { Drawer } from '../../ui/Overlay';
import { JsonBlock } from '../../ui/RawJson';
import { DetailSkeleton } from '../../ui/Skeleton';
import { ErrorState } from '../../ui/States';
import { Tag } from '../../ui/Tag';
import { useToast } from '../../ui/Toast';
import { cn } from '../../ui/cn';
import { CodeBlock } from '../remediation/parts';

/* ── Vocabulary ───────────────────────────────────────────────────────── */
export const OUTCOME = {
  succeeded: { label: 'Succeeded', tone: 'critical', icon: TriangleAlert, dot: 'bg-critical', ring: 'border-critical/50 bg-critical-soft/70 text-critical' },
  partial: { label: 'Partly blocked', tone: 'high', icon: TriangleAlert, dot: 'bg-high', ring: 'border-high/50 bg-high-soft/70 text-high' },
  exposed: { label: 'Exposed', tone: 'high', icon: Eye, dot: 'bg-high', ring: 'border-high/50 bg-high-soft/70 text-high' },
  blocked: { label: 'Blocked', tone: 'low', icon: Ban, dot: 'bg-low', ring: 'border-low/50 bg-low-soft/70 text-low' },
  unknown: { label: "Can't tell", tone: 'medium', icon: CircleHelp, dot: 'bg-medium', ring: 'border-medium/50 bg-medium-soft/70 text-medium' },
  seen: { label: 'Seen', tone: 'neutral', icon: Eye, dot: 'bg-ink-3', ring: 'border-line bg-surface-2 text-ink-3' },
  none: { label: 'Nothing yet', tone: 'neutral', icon: CircleHelp, dot: 'bg-ink-3/50', ring: 'border-line bg-surface-2 text-ink-3' },
  response: { label: 'Your response', tone: 'brand', icon: ShieldCheck, dot: 'bg-brand', ring: 'border-brand/50 bg-info-soft/70 text-brand' },
};
export const ATTACK_OUTCOME = {
  succeeded: { label: 'Breach', tone: 'critical' },
  blocked: { label: 'Stopped', tone: 'low' },
  review: { label: 'Needs review', tone: 'brand' },
};
export const STATUS = {
  open: { label: 'Open', tone: 'critical' },
  review: { label: 'Under review', tone: 'brand' },
  contained: { label: 'Contained', tone: 'medium' },
  closed: { label: 'Closed', tone: 'low' },
};
export const SEVERITY = { critical: { label: 'Critical', tone: 'critical' }, high: { label: 'High', tone: 'high' }, medium: { label: 'Medium', tone: 'medium' }, low: { label: 'Low', tone: 'low' } };
export const LOG = { cloudtrail: 'CloudTrail', 'cloudtrail-data': 'CloudTrail (data)', 's3-access': 'S3 access log', 'vpc-flow': 'VPC flow log', 'code-scan': 'Code scan' };
export const RAIL = { critical: 'before:bg-sev-critical', high: 'before:bg-sev-high', medium: 'before:bg-sev-medium', low: 'before:bg-sev-low' };

export const OutcomeTag = ({ value, size = 'sm' }) => {
  const o = OUTCOME[value] ?? OUTCOME.seen;
  return (
    <Tag tone={o.tone} size={size} icon={o.icon}>
      {o.label}
    </Tag>
  );
};
const BADGE_OF = { critical: 'critical', high: 'high', medium: 'medium', low: 'success', brand: 'info' };
const DOT_OF = { critical: 'bg-sev-critical', high: 'bg-sev-high', medium: 'bg-sev-medium', low: 'bg-aws-success', brand: 'bg-aws-link' };
export const Chip = ({ map, value }) => {
  const tone = map[value]?.tone ?? 'neutral';
  return (
    <Badge variant={BADGE_OF[tone] ?? 'outline'}>
      <span aria-hidden="true" className={cn('size-1.5 rounded-full', DOT_OF[tone] ?? 'bg-ink-3')} />
      {map[value]?.label ?? value}
    </Badge>
  );
};

/* All times in UTC, the zone AWS logs are written in. */
const pad = (n) => String(n).padStart(2, '0');
export function utc(iso, { date = true, seconds = true } = {}) {
  if (!iso) return '-';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '-';
  const t = `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}${seconds ? `:${pad(d.getUTCSeconds())}` : ''}`;
  return date ? `${d.toLocaleString('en-GB', { day: '2-digit', month: 'short', timeZone: 'UTC' })} ${t}` : t;
}
export function duration(ms) {
  if (!Number.isFinite(ms) || ms < 0) return '-';
  const m = Math.round(ms / 60000);
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  if (h < 48) return `${h} h ${m % 60} min`;
  return `${Math.floor(h / 24)} days ${h % 24} h`;
}
export const shortArn = (arn) => (arn ? String(arn).replace(/^arn:aws:(iam|sts)::\d+:/, '') : '');

/* ── One log record, in plain words and as written ────────────────────── */
export function RecordDrawer({ id, onClose }) {
  const q = useQuery((signal) => (id ? fetchRecord(id, signal) : Promise.resolve(null)), [id]);
  const e = q.data;
  return (
    <Drawer open={Boolean(id)} onClose={onClose} eyebrow={e ? `${LOG[e.source] ?? e.source} record` : 'Log record'} title={e ? `${e.service.split('.')[0]} · ${e.event_name}` : 'Loading'} subtitle={e ? `${utc(e.at)} UTC` : ''} width="lg">
      <div className="px-4 py-4 sm:px-5">
        {q.isError ? (
          <ErrorState error={q.error} onRetry={q.refetch} compact />
        ) : !e ? (
          <DetailSkeleton rows={8} />
        ) : (
          <div className="flex flex-col gap-5">
            <section>
              <h3 className="text-[12.5px] font-semibold text-ink">In plain words</h3>
              <p className="mt-1.5 text-[13.5px] leading-relaxed text-ink">
                {e.summary ??
                  (e.responder ? 'A call made by your team while containing the attack.' : `${shortArn(e.principal?.arn) || 'A caller'} called ${e.event_name}${e.source_ip ? ` from ${e.source_ip}` : ''}${e.error_code ? ' and was refused.' : '.'}`)}
              </p>
              {e.disposition && (
                <p className="mt-2 flex items-start gap-2 rounded-[10px] border border-low/35 bg-low-soft/50 px-3 py-2 text-[12.5px] text-ink-2">
                  <ShieldCheck aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-low" />
                  <span>
                    <b className="font-semibold text-ink">Reviewed and cleared.</b> {e.disposition.note}
                  </span>
                </p>
              )}
            </section>
            <section>
              <h3 className="text-[12.5px] font-semibold text-ink">Details</h3>
              <dl className="mt-2 grid grid-cols-[max-content_minmax(0,1fr)] gap-x-5 gap-y-2 text-[12.5px]">
                <Row k="Result">
                  {e.responder ? <OutcomeTag value="response" /> : e.error_code ? <OutcomeTag value="blocked" /> : e.source === 'code-scan' ? <OutcomeTag value="exposed" /> : <OutcomeTag value="succeeded" />}
                  {e.error_message && <span className="mt-1 block text-[12px] text-ink-3">{e.error_message}</span>}
                </Row>
                {e.count > 1 && (
                  <Row k="Records">
                    {formatNumber(e.count)} identical, {utc(e.at, { date: false })} → {utc(e.end_at, { date: false })} UTC
                  </Row>
                )}
                {e.principal && (
                  <Row k="Who">
                    <span className="font-mono break-all">{e.principal.arn}</span>
                    {e.principal.deleted && <span className="block text-[11.5px] text-ink-3">Deleted since; not in the inventory</span>}
                  </Row>
                )}
                {e.principal?.access_key_id && (
                  <Row k="Credential">
                    <CopyableValue value={e.principal.access_key_id} />
                  </Row>
                )}
                {e.source_ip && (
                  <Row k="From">
                    <CopyableValue value={e.source_ip} />
                    {e.network && (
                      <span className="block text-[12px] text-ink-3">
                        {e.network.kind}, {e.network.country}
                      </span>
                    )}
                  </Row>
                )}
                {e.dest_ip && (
                  <Row k="To">
                    <CopyableValue value={e.dest_ip} />
                  </Row>
                )}
                {e.account_id && (
                  <Row k="Where">
                    {e.account_name} <span className="font-mono text-ink-3">{e.account_id}</span>
                    {e.region ? ` · ${e.region}` : ''}
                  </Row>
                )}
                {e.resource && (
                  <Row k="Target">
                    <span className="font-mono">{e.resource}</span>
                  </Row>
                )}
                {e.user_agent && (
                  <Row k="Tool">
                    <span className="font-mono text-[11.5px] break-all text-ink-2">{e.user_agent}</span>
                  </Row>
                )}
                {e.rule && (
                  <Row k="ATT&CK">
                    <a href={`https://attack.mitre.org/techniques/${e.rule.technique.replace('.', '/')}/`} target="_blank" rel="noreferrer" className="font-mono text-brand hover:underline">
                      {e.rule.technique}
                    </a>{' '}
                    <span className="text-ink-3">{e.rule.tactic}</span>
                  </Row>
                )}
              </dl>
            </section>
            <section>
              <h3 className="text-[12.5px] font-semibold text-ink">As written in the log</h3>
              {e.raw?.note && <p className="mt-1 text-[12px] text-ink-3">{e.raw.note}</p>}
              {e.raw?.lines ? (
                <pre className="mt-2 max-h-[22rem] overflow-auto rounded-[var(--radius-control)] border border-line bg-inset px-3 py-2.5 font-mono text-[11px] leading-relaxed whitespace-pre text-ink-2">{e.raw.lines.join('\n')}</pre>
              ) : (
                <JsonBlock className="mt-2" label="Record" value={e.raw?.record} defaultOpen />
              )}
            </section>
            {e.incident_id && (
              <Link to={`/assessment/attacks/${e.incident_id}`} className="text-[12.5px] font-medium text-brand hover:underline">
                Open attack {e.incident_id}
              </Link>
            )}
          </div>
        )}
      </div>
    </Drawer>
  );
}
function Row({ k, children }) {
  return (
    <>
      <dt className="text-ink-3">{k}</dt>
      <dd className="min-w-0 text-ink">{children}</dd>
    </>
  );
}

/* ── A response-plan step ─────────────────────────────────────────────── */
export function PlanStep({ attack, step, onChanged }) {
  const { notify } = useToast();
  const [busy, setBusy] = useState(false);
  const [cli, setCli] = useState(false);
  const done = Boolean(step.done);
  const run = async (fn, ok) => {
    setBusy(true);
    try {
      await fn();
      notify({ variant: 'success', ...ok });
      onChanged?.();
    } catch (error) {
      notify({ variant: 'error', title: 'Not changed', description: error?.message });
    } finally {
      setBusy(false);
    }
  };
  return (
    <li data-scene={`plan-${attack.id}-${step.key}`} className={cn('px-5 py-3.5', done && 'bg-low-soft/25')}>
      <div className="flex items-start gap-2.5">
        {done ? <CheckCircle2 aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-low" /> : <span aria-hidden="true" className="mt-1 size-3 shrink-0 rounded-full border-2 border-ink-3/60" />}
        <div className="min-w-0 flex-1">
          <p className={cn('text-[13px] font-medium', done ? 'text-ink-2' : 'text-ink')}>{step.label}</p>
          <p className="mt-0.5 text-[12px] text-ink-3">{step.detail}</p>
          {step.risk && !done && <p className="mt-1.5 text-[11.5px] font-medium text-critical">Until then: {step.risk.charAt(0).toLowerCase() + step.risk.slice(1)}.</p>}
          {done && (
            <p className="mt-1 text-[11.5px] text-low">
              {step.done.via}
              {step.done.by ? ` · ${step.done.by}` : ''}
              {step.done.at ? ` · ${utc(step.done.at)} UTC` : ''}
            </p>
          )}
        </div>
      </div>
      {(!done || step.cli) && (
        <div className="mt-2.5 flex flex-wrap items-center gap-2 pl-6">
          {step.action === 'deactivate_key' && !done && attack.entry.credential_id && (
            <Button
              size="sm"
              variant="danger"
              icon={KeyRound}
              loading={busy}
              data-scene={`switch-off-${attack.id}`}
              onClick={() => run(() => deactivateKey(attack.entry.credential_id), { title: 'Key switched off', description: `${attack.entry.access_key_id} can no longer sign requests.` })}
            >
              Switch off key
            </Button>
          )}
          {!step.action && !step.done_by_log && (
            <Button size="sm" variant={done ? 'ghost' : 'secondary'} loading={busy} onClick={() => run(() => setStepDone(attack.id, step.key, !done), { title: done ? 'Reopened' : 'Marked as done' })}>
              {done ? 'Reopen' : 'Mark as done'}
            </Button>
          )}
          {step.cli && !done && (
            <Button size="sm" variant="ghost" icon={Wrench} onClick={() => setCli((v) => !v)} aria-expanded={cli}>
              Command <ChevronDown aria-hidden="true" className={cn('size-3.5 transition-transform', cli && 'rotate-180')} />
            </Button>
          )}
        </div>
      )}
      {cli && step.cli && !done && <CodeBlock className="mt-2.5" label="AWS CLI" code={step.cli} />}
    </li>
  );
}

/* ── Briefing: one attack (or all), as a document to hand on ─────────── */
function save(name, text) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/markdown' }));
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export function briefAttack(a) {
  const L = [
    `# ${a.title}`,
    `${a.id} · ${SEVERITY[a.severity]?.label} · ${ATTACK_OUTCOME[a.outcome]?.label} · ${STATUS[a.status]?.label}`,
    `${a.technical}`,
    '',
    '## What happened',
    a.summary,
    '',
    '## Still exposed',
    ...(a.exposures.length ? a.exposures.map((x) => `- ${x.text}`) : ['- Nothing: every risk from this attack is closed.']),
    '',
    '## Step by step (UTC)',
    ...a.story.map((s) => `${s.n}. **${s.title}** - ${OUTCOME[s.outcome]?.label}${s.at ? `, ${utc(s.at)}` : ''}. ${s.detail}`),
    '',
    '## Damage',
    ...a.damage.map((d) => `- ${d.label}: ${d.value} (${d.detail})`),
    '',
    '## Remediation plan',
    ...a.plan.flatMap((p) => [`### ${PHASE[p.phase].label}`, ...p.steps.map((s) => `- [${s.done ? 'x' : ' '}] ${s.label}`)]),
    '',
    '## MITRE ATT&CK',
    ...a.techniques.map((t) => `- ${t.id} ${t.name} (${t.tactic})`),
    '',
  ];
  save(`${a.id}-briefing-${new Date().toISOString().slice(0, 10)}.md`, L.join('\n'));
}
export function briefAll(o) {
  const v = o.verdict;
  const L = [
    '# Compromise assessment briefing',
    `Logs from ${utc(o.analysis.window_start)} to ${utc(o.analysis.window_end)} UTC · ${o.analysis.accounts.map((a) => a.name).join(', ')} · ${formatNumber(o.analysis.records)} records`,
    '',
    `## ${v.breached ? `Breach confirmed in ${v.accounts_breached.map((a) => a.name).join(' and ')}` : 'No breach found'}`,
    `${v.succeeded} attacks succeeded, ${v.blocked} were stopped by permissions, ${v.review} needs review.`,
    '',
    '## Still exposed right now',
    ...v.exposures.map((x) => `- ${x.text} (${x.attack}: ${x.title})`),
    '',
    '## Attacks',
    ...o.attacks.map((a) => `- **${a.id} ${a.title}** - ${SEVERITY[a.severity]?.label}, ${ATTACK_OUTCOME[a.outcome]?.label}, ${STATUS[a.status]?.label}. Started ${utc(a.first_at)} UTC.`),
    '',
  ];
  save(`compromise-assessment-briefing-${new Date().toISOString().slice(0, 10)}.md`, L.join('\n'));
}
export const PHASE = {
  now: { label: 'Stop it now', hint: 'Cut the attacker off.' },
  clean: { label: 'Clean up', hint: 'Undo what was done.' },
  prevent: { label: 'Prevent it again', hint: 'Close the gap it used.' },
};
