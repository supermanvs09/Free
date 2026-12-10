import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Download, ExternalLink, FileWarning, Fingerprint, Globe2, KeyRound } from 'lucide-react';
import { fetchForensicIncident, SOURCE_LABEL } from '../../lib/api/forensics';
import { useQuery } from '../../lib/hooks';
import { formatNumber } from '../../lib/format';
import { identityTypeLabel } from '../identities/meta';
import { PageHeader } from '../../shell/PageHeader';
import { Button } from '../../ui/Button';
import { CopyableValue } from '../../ui/Copyable';
import { Panel, PanelHeader } from '../../ui/Panel';
import { DetailSkeleton } from '../../ui/Skeleton';
import { ErrorState } from '../../ui/States';
import { SegmentedControl } from '../../ui/Tabs';
import { Tag } from '../../ui/Tag';
import { cn } from '../../ui/cn';
import { EventDrawer, KillChain, OutcomeTag, SeverityTag, StatusTag, TimeZoneContext, VerdictTag, bytes, exportIncident, span, useStamp } from './parts';
import { StepRow } from './RemediationTab';

/*
 * One incident: the story, the chain of tactics it reached, its impact, the
 * evidence in order (each row opens its raw record), who and what was
 * involved, and the containment steps.
 */
export default function IncidentPage() {
  const { id } = useParams();
  const [rev, setRev] = useState(0);
  const q = useQuery((signal) => fetchForensicIncident(id, signal), [id, rev]);
  const [tz, setTz] = useState('utc');
  const [eventId, setEventId] = useState(null);
  const inc = q.data;
  if (q.isError && !inc) return <ErrorState error={q.error} onRetry={q.refetch} />;
  if (!inc) {
    return (
      <Panel>
        <DetailSkeleton rows={10} />
      </Panel>
    );
  }
  return (
    <TimeZoneContext.Provider value={tz}>
      <div className="flex flex-col gap-5">
        <PageHeader
          title={inc.title}
          lede={
            <span className="flex flex-wrap items-center gap-1.5">
              <span className="font-mono text-[12.5px] text-ink-3">{inc.id}</span>
              <SeverityTag value={inc.severity} />
              <VerdictTag value={inc.verdict} />
              <StatusTag value={inc.status} />
            </span>
          }
          actions={
            <>
              <SegmentedControl label="Time zone" value={tz} onChange={setTz} options={[{ value: 'utc', label: 'UTC' }, { value: 'local', label: 'Local' }]} />
              <Button variant="secondary" icon={Download} onClick={() => exportIncident(inc)}>
                Export
              </Button>
              <Button variant="secondary" as={Link} to="/assessment" icon={ArrowLeft}>
                Assessment
              </Button>
            </>
          }
        />
        <Story inc={inc} />
        <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_380px]">
          <div className="flex min-w-0 flex-col gap-5">
            <Panel>
              <PanelHeader title="Containment" subtitle={`${inc.steps_done} of ${inc.steps_total} done. The key step closes itself when the key is deactivated, here or anywhere in the console.`} />
              <ol className="mt-3 flex flex-col gap-2">
                {inc.steps.map((s) => (
                  <StepRow key={s.key} incident={inc} step={s} compact onChanged={() => setRev((n) => n + 1)} />
                ))}
              </ol>
            </Panel>
            <Panel>
              <PanelHeader title="ATT&CK tactics reached" subtitle={inc.techniques.map((t) => `${t.id} ${t.name}`).join(' · ')} />
              <div className="mt-3">
                <KillChain tactics={inc.tactics} />
              </div>
            </Panel>
            <Timeline inc={inc} onOpen={setEventId} />
          </div>
          <aside className="flex flex-col gap-5">
            <Involved inc={inc} />
            <Panel>
              <PanelHeader title="Detections that fired" />
              <ul className="mt-3 flex flex-col gap-2">
                {inc.rules.map((r) => (
                  <li key={r.id} className="text-[12.5px]">
                    <span className="flex items-center justify-between gap-2">
                      <span className="font-medium text-ink">{r.name}</span>
                      <span className="shrink-0 font-mono text-[11.5px] text-ink-3" data-numeric="">
                        ×{formatNumber(r.hits)}
                      </span>
                    </span>
                    <span className="block text-[11.5px] text-ink-3">
                      <span className="font-mono">{r.id}</span> · {r.tactic} ·{' '}
                      <a href={`https://attack.mitre.org/techniques/${r.technique.replace('.', '/')}/`} target="_blank" rel="noreferrer" className="font-mono hover:text-brand">
                        {r.technique}
                      </a>
                    </span>
                  </li>
                ))}
              </ul>
            </Panel>
          </aside>
        </div>
        <EventDrawer eventId={eventId} onClose={() => setEventId(null)} />
      </div>
    </TimeZoneContext.Provider>
  );
}

function Story({ inc }) {
  const stamp = useStamp();
  const facts = [
    ['Entry point', <Link key="e" to={`/identities/${inc.entry.identity_id}`} className="font-mono text-brand hover:underline">{inc.entry.identity_name}</Link>],
    ['How it got in', inc.entry.how],
    ['Accounts', inc.accounts.map((a) => `${a.name} (${a.id})`).join(', ')],
    ['First activity', <span key="f" className="font-mono">{stamp(inc.first_at)}</span>],
    ['Last attacker call', <span key="l" className="font-mono">{inc.last_attacker_at ? stamp(inc.last_attacker_at) : '-'}</span>],
    [inc.contained_at ? 'Time to contain' : 'Open for', span(inc.dwell_ms)],
  ];
  return (
    <section className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_380px]">
      <Panel>
        <PanelHeader title="What happened" />
        <p className="mt-2 max-w-4xl text-[13.5px] leading-relaxed text-ink">{inc.summary}</p>
        <dl className="mt-4 grid gap-x-6 gap-y-3 text-[12.5px] sm:grid-cols-2 xl:grid-cols-3">
          {facts.map(([k, v]) => (
            <div key={k} className="min-w-0">
              <dt className="text-[11px] text-ink-3">{k}</dt>
              <dd className="mt-0.5 text-ink">{v}</dd>
            </div>
          ))}
        </dl>
      </Panel>
      <Panel>
        <PanelHeader title="Impact" subtitle={inc.data_classes.length ? `Data involved: ${inc.data_classes.join(', ')}` : undefined} />
        <ul className="mt-3 flex flex-col gap-3">
          {inc.impact.map((x) => (
            <li key={x.label}>
              <p className="flex items-baseline justify-between gap-3">
                <span className="text-[12.5px] text-ink-3">{x.label}</span>
                <span data-numeric="" className="text-[16px] font-semibold text-ink">
                  {x.value}
                </span>
              </p>
              <p className="text-[11.5px] text-ink-3">{x.detail}</p>
            </li>
          ))}
        </ul>
      </Panel>
    </section>
  );
}

const PHASE_TONE = { 'Initial access': 'high', 'Credential access': 'high', Discovery: 'medium', Persistence: 'high', 'Privilege escalation': 'high', 'Defense evasion': 'high', 'Lateral movement': 'high', 'Command and control': 'high', Collection: 'critical', Impact: 'critical', Containment: 'low' };

function Timeline({ inc, onOpen }) {
  const stamp = useStamp();
  return (
    <Panel flush className="overflow-hidden">
      <div className="border-b border-line px-5 py-3.5">
        <h2 className="text-[14px] font-semibold text-ink">Attack timeline</h2>
        <p className="text-[12px] text-ink-3">Every attacker call in order, with responders&apos; containment calls. Select a row for its raw log record.</p>
      </div>
      <ol>
        {inc.events.map((e, k) => {
          const d = stamp(e.at).slice(0, 10);
          const head = k === 0 || stamp(inc.events[k - 1].at).slice(0, 10) !== d;
          return (
            <li key={e.id}>
              {head && <p className="border-b border-line bg-surface-2/60 px-5 py-1.5 text-[11px] font-semibold tracking-wide text-ink-3 uppercase">{d}</p>}
              <button type="button" onClick={() => onOpen(e.id)} className={cn('grid w-full gap-x-4 gap-y-1 border-b border-line px-5 py-2.5 text-left hover:bg-surface-2/60 md:grid-cols-[86px_minmax(0,1fr)_auto]', e.responder && 'bg-low-soft/30')}>
                <span className="font-mono text-[12px] text-ink-3">{stamp(e.at, { date: false })}</span>
                <span className="min-w-0">
                  <span className="flex flex-wrap items-center gap-2">
                    <Tag tone={PHASE_TONE[e.phase] ?? 'neutral'} size="sm">
                      {e.phase ?? 'Activity'}
                    </Tag>
                    <span className="font-mono text-[12.5px] font-semibold text-ink">
                      {e.service.split('.')[0]}:{e.event_name}
                    </span>
                    {e.count > 1 && (
                      <span className="text-[12px] text-ink-3" data-numeric="">
                        ×{formatNumber(e.count)}
                        {e.end_at ? ` until ${stamp(e.end_at, { date: stamp(e.end_at).slice(0, 10) !== d })}` : ''}
                      </span>
                    )}
                    {e.bytes ? <span className="text-[12px] text-ink-3">· {bytes(e.bytes)}</span> : null}
                  </span>
                  {e.summary && <span className="mt-0.5 block text-[12.5px] text-ink-2">{e.summary}</span>}
                  <span className="mt-0.5 block truncate text-[11.5px] text-ink-3">
                    {SOURCE_LABEL[e.source] ?? e.source}
                    {e.principal ? ` · ${e.principal.arn.replace(/^arn:aws:(iam|sts)::\d+:/, '')}` : ''}
                    {e.source_ip ? ` · ${e.source_ip}` : ''}
                    {e.dest_ip ? ` → ${e.dest_ip}` : ''}
                    {e.region ? ` · ${e.region}` : ''}
                  </span>
                </span>
                <span className="justify-self-start md:justify-self-end">
                  <OutcomeTag e={e} />
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </Panel>
  );
}

function Involved({ inc }) {
  const stamp = useStamp();
  return (
    <Panel>
      <PanelHeader title="Involved" />
      <h3 className="mt-3 flex items-center gap-1.5 text-[11.5px] font-semibold tracking-wide text-ink-3 uppercase">
        <Fingerprint aria-hidden="true" className="size-3.5" /> Identities
      </h3>
      <ul className="mt-1.5 flex flex-col gap-1.5">
        {inc.identities.map((i) => (
          <li key={i.id} className="text-[12.5px]">
            <Link to={`/identities/${i.id}`} className="font-mono font-medium text-brand hover:underline">
              {i.name}
            </Link>
            <span className="block text-[11.5px] text-ink-3">
              {identityTypeLabel(i.type)} · {i.account_name} · {i.role}
            </span>
          </li>
        ))}
      </ul>
      <h3 className="mt-4 flex items-center gap-1.5 text-[11.5px] font-semibold tracking-wide text-ink-3 uppercase">
        <KeyRound aria-hidden="true" className="size-3.5" /> Credentials
      </h3>
      <ul className="mt-1.5 flex flex-col gap-1.5">
        {inc.credentials.map((c) => (
          <li key={c.name} className="text-[12.5px]">
            <span className="flex flex-wrap items-center gap-1.5">
              {c.id ? (
                <Link to={`/credentials?credential=${encodeURIComponent(c.id)}`} className="font-mono text-brand hover:underline">
                  {c.name}
                </Link>
              ) : (
                <span className="font-mono text-ink">{c.name}</span>
              )}
              <Tag tone={c.status === 'active' ? 'critical' : 'neutral'} size="sm">
                {c.status === 'active' ? 'Still active' : c.status}
              </Tag>
            </span>
            <span className="block text-[11.5px] text-ink-3">
              {c.role}
              {c.age_days != null ? ` · ${c.age_days} days old` : ''}
            </span>
          </li>
        ))}
      </ul>
      {inc.ips.length > 0 && (
        <>
          <h3 className="mt-4 flex items-center gap-1.5 text-[11.5px] font-semibold tracking-wide text-ink-3 uppercase">
            <Globe2 aria-hidden="true" className="size-3.5" /> Attacker addresses
          </h3>
          <ul className="mt-1.5 flex flex-col gap-2">
            {inc.ips.map((x) => (
              <li key={x.ip} className="text-[12.5px]">
                <CopyableValue value={x.ip} />
                <span className="block text-[11.5px] text-ink-3">
                  {x.kind}, {x.country} · {x.reputation}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
      {inc.exposure_finding && (
        <Link to={`/exposure?finding=${encodeURIComponent(inc.exposure_finding)}`} className="mt-4 inline-flex items-center gap-1.5 text-[12.5px] font-medium text-brand hover:underline">
          <FileWarning aria-hidden="true" className="size-3.5" /> The leak on Credential exposure <ExternalLink aria-hidden="true" className="size-3" />
        </Link>
      )}
      <p className="mt-3 text-[11.5px] text-ink-3">Window of evidence: {stamp(inc.first_at)} → {inc.last_attacker_at ? stamp(inc.last_attacker_at) : '-'}</p>
    </Panel>
  );
}
