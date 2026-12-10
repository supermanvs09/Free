import { createContext, useContext } from 'react';
import { Link } from 'react-router-dom';
import { Check, ExternalLink, ShieldCheck } from 'lucide-react';
import { fetchForensicEvent, SEVERITY, SOURCE_LABEL, STATUS, VERDICT } from '../../lib/api/forensics';
import { useQuery } from '../../lib/hooks';
import { formatNumber, formatUtc } from '../../lib/format';
import { CopyableValue } from '../../ui/Copyable';
import { Drawer } from '../../ui/Overlay';
import { DetailList, DetailRow, SectionLabel } from '../../ui/Panel';
import { JsonBlock } from '../../ui/RawJson';
import { DetailSkeleton } from '../../ui/Skeleton';
import { ErrorState } from '../../ui/States';
import { Tag } from '../../ui/Tag';
import { cn } from '../../ui/cn';

export const TACTICS = ['Initial access', 'Credential access', 'Discovery', 'Persistence', 'Privilege escalation', 'Defense evasion', 'Lateral movement', 'Command and control', 'Collection', 'Impact'];

export const SeverityTag = ({ value }) => (
  <Tag tone={SEVERITY[value]?.tone ?? 'neutral'} size="sm" dot>
    {SEVERITY[value]?.label ?? value}
  </Tag>
);
export const VerdictTag = ({ value }) => (
  <Tag tone={VERDICT[value]?.tone ?? 'neutral'} size="sm">
    {VERDICT[value]?.label ?? value}
  </Tag>
);
export const StatusTag = ({ value }) => (
  <Tag tone={STATUS[value]?.tone ?? 'neutral'} size="sm" dot>
    {STATUS[value]?.label ?? value}
  </Tag>
);

/** A span of time, as an analyst says it: "2 d 6 h", "4 h 12 m", "52 m". */
export function span(ms) {
  if (!Number.isFinite(ms) || ms < 0) return '-';
  const m = Math.round(ms / 60000);
  if (m < 60) return `${m} m`;
  const h = Math.floor(m / 60);
  if (h < 48) return `${h} h ${m % 60} m`;
  return `${Math.floor(h / 24)} d ${h % 24} h`;
}

export const bytes = (n) => {
  if (!Number.isFinite(n) || n <= 0) return null;
  const u = ['B', 'KB', 'MB', 'GB', 'TB'];
  let v = n;
  let k = 0;
  while (v >= 1000 && k < u.length - 1) {
    v /= 1000;
    k += 1;
  }
  return `${v.toFixed(v < 100 && k ? 1 : 0)} ${u[k]}`;
};

/** UTC time only (the date is the group heading). */
export const clock = (iso) => (iso ? `${iso.slice(11, 19)}` : '');

/** The ten ATT&CK tactics in order, with the ones this incident reached lit. */
export function KillChain({ tactics, compact = false }) {
  const hit = new Set(tactics);
  const last = Math.max(...TACTICS.map((t, k) => (hit.has(t) ? k : -1)));
  return (
    <ol className={cn('grid gap-1', compact ? 'grid-cols-10' : 'grid-cols-2 sm:grid-cols-5')} aria-label="ATT&CK tactics reached">
      {TACTICS.map((t, k) => {
        const on = hit.has(t);
        return (
          <li
            key={t}
            title={t}
            className={cn(
              'flex min-w-0 items-center gap-1.5 rounded-[8px] border',
              compact ? 'h-2 border-0' : 'px-2 py-1.5',
              on ? (compact ? 'bg-critical' : 'border-critical/35 bg-critical-soft/60') : compact ? (k < last ? 'bg-line' : 'bg-line/50') : 'border-line bg-surface',
            )}
          >
            {!compact && (
              <>
                <span className={cn('grid size-4 shrink-0 place-items-center rounded-full text-[9px] font-bold', on ? 'bg-critical text-white' : 'bg-surface-2 text-ink-3')}>{on ? <Check aria-hidden="true" className="size-2.5" /> : k + 1}</span>
                <span className={cn('truncate text-[11px] font-medium', on ? 'text-ink' : 'text-ink-3')}>{t}</span>
              </>
            )}
          </li>
        );
      })}
    </ol>
  );
}

const OUTCOME_TONE = (e) => (e.responder ? 'low' : e.outcome === 'Success' ? 'critical' : 'neutral');
export function OutcomeTag({ e }) {
  if (e.source === 'code-scan') return <Tag tone="high" size="sm">Exposed</Tag>;
  if (e.source === 'vpc-flow') return <Tag tone="critical" size="sm">Accepted</Tag>;
  return (
    <Tag tone={OUTCOME_TONE(e)} size="sm">
      {e.responder ? 'Containment' : e.outcome === 'Success' ? 'Succeeded' : e.outcome}
    </Tag>
  );
}

/** One piece of evidence: what it says, and the record as it sits in the log. */
export function EventDrawer({ eventId, onClose }) {
  const stamp = useStamp();
  const tz = useContext(TimeZoneContext);
  const q = useQuery((signal) => (eventId ? fetchForensicEvent(eventId, signal) : Promise.resolve(null)), [eventId]);
  const e = q.data;
  return (
    <Drawer
      open={Boolean(eventId)}
      onClose={onClose}
      eyebrow={e ? `${SOURCE_LABEL[e.source] ?? e.source}${e.incident_id ? ` · ${e.incident_id}` : ''}` : 'Evidence'}
      title={e ? e.event_name : 'Loading'}
      subtitle={e ? `${stamp(e.at)} ${tz === 'utc' ? 'UTC' : 'local time'}` : ''}
      width="lg"
    >
      {q.isError ? (
        <div className="px-4 py-4 sm:px-5">
          <ErrorState error={q.error} onRetry={q.refetch} compact />
        </div>
      ) : !e ? (
        <div className="px-4 py-4 sm:px-5">
          <DetailSkeleton rows={8} />
        </div>
      ) : (
        <div className="flex flex-col gap-5 px-4 py-4 sm:px-5">
          {e.summary && <p className="rounded-[10px] bg-surface-2/70 px-3 py-2.5 text-[13px] text-ink">{e.summary}</p>}
          {e.disposition && (
            <p className="flex items-start gap-2 rounded-[10px] border border-low/35 bg-low-soft/50 px-3 py-2.5 text-[12.5px] text-ink-2">
              <ShieldCheck aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-low" />
              <span>
                <b className="font-semibold text-ink">Reviewed: expected activity.</b> {e.disposition.note} <span className="text-ink-3">({e.disposition.by})</span>
              </span>
            </p>
          )}
          <section>
            <SectionLabel>What it is</SectionLabel>
            <DetailList className="mt-2">
              <DetailRow label="Outcome">
                <OutcomeTag e={e} />
                {e.error_message && <span className="mt-1 block text-[12px] text-ink-3">{e.error_message}</span>}
              </DetailRow>
              <DetailRow label="Service" mono>
                {e.service}
              </DetailRow>
              {e.count > 1 && (
                <DetailRow label="Calls">
                  {formatNumber(e.count)} identical calls{e.end_at ? `, ${stamp(e.at)} to ${stamp(e.end_at)}` : ''}
                  {e.bytes ? ` · ${bytes(e.bytes)}` : ''}
                </DetailRow>
              )}
              {e.resource && (
                <DetailRow label="Resource" mono>
                  {e.resource}
                </DetailRow>
              )}
              {e.account_id && (
                <DetailRow label="Account">
                  {e.account_name} <span className="font-mono text-ink-3">{e.account_id}</span>
                  {e.region ? <span className="text-ink-3"> · {e.region}</span> : null}
                </DetailRow>
              )}
            </DetailList>
          </section>
          {(e.principal || e.source_ip) && (
            <section>
              <SectionLabel>Who and from where</SectionLabel>
              <DetailList className="mt-2">
                {e.principal && (
                  <DetailRow label="Principal">
                    <span className="block font-mono text-[12px] break-all text-ink">{e.principal.arn}</span>
                    {e.principal.deleted && <span className="text-[11.5px] text-ink-3">Deleted since - not in the inventory</span>}
                  </DetailRow>
                )}
                {e.principal?.access_key_id && (
                  <DetailRow label="Access key">
                    <CopyableValue value={e.principal.access_key_id} />
                  </DetailRow>
                )}
                {e.source_ip && (
                  <DetailRow label={e.source === 'vpc-flow' ? 'From' : 'Source IP'}>
                    <CopyableValue value={e.source_ip} />
                    {e.network && (
                      <span className="mt-1 block text-[12px] text-ink-3">
                        {e.network.kind}, {e.network.country} · {e.network.reputation}
                      </span>
                    )}
                  </DetailRow>
                )}
                {e.dest_ip && (
                  <DetailRow label="To">
                    <CopyableValue value={e.dest_ip} />
                  </DetailRow>
                )}
                {e.user_agent && (
                  <DetailRow label="User agent" mono>
                    <span className="text-[11.5px] break-all">{e.user_agent}</span>
                  </DetailRow>
                )}
              </DetailList>
            </section>
          )}
          {e.rule && (
            <section>
              <SectionLabel>Why it was flagged</SectionLabel>
              <div className="mt-2 rounded-[10px] border border-line p-3 text-[12.5px]">
                <p className="font-medium text-ink">
                  <span className="font-mono text-ink-3">{e.rule.id}</span> {e.rule.name}
                </p>
                <p className="mt-1 text-ink-3">
                  {e.rule.tactic} ·{' '}
                  <a href={`https://attack.mitre.org/techniques/${e.rule.technique.replace('.', '/')}/`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-mono text-brand hover:underline">
                    {e.rule.technique} <ExternalLink aria-hidden="true" className="size-3" />
                  </a>
                </p>
              </div>
            </section>
          )}
          <section>
            <SectionLabel>Raw record</SectionLabel>
            {e.raw?.note && <p className="mt-1 text-[12px] text-ink-3">{e.raw.note}</p>}
            {e.raw?.lines ? (
              <pre className="mt-2 max-h-[22rem] overflow-auto rounded-[var(--radius-control)] border border-line bg-inset px-3 py-2.5 font-mono text-[11px] leading-relaxed whitespace-pre text-ink-2">{e.raw.lines.join('\n')}</pre>
            ) : (
              <JsonBlock className="mt-2" label={e.raw?.format === 'cloudtrail-data-event' ? 'CloudTrail data event' : e.raw?.format === 'exposure-finding' ? 'Exposure finding' : 'CloudTrail record'} value={e.raw?.record} defaultOpen />
            )}
          </section>
          {e.incident_id && (
            <Link to={`/assessment/incidents/${e.incident_id}`} className="text-[12.5px] font-medium text-brand hover:underline">
              Open incident {e.incident_id}
            </Link>
          )}
        </div>
      )}
    </Drawer>
  );
}

/* ── Report export ─────────────────────────────────────────────────────── */
function download(name, text, type = 'text/markdown') {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function exportIncident(inc) {
  const lines = [
    `# ${inc.id} · ${inc.title}`,
    '',
    `Severity: ${SEVERITY[inc.severity]?.label} · Verdict: ${VERDICT[inc.verdict]?.label} · Status: ${STATUS[inc.status]?.label}`,
    `First activity: ${formatUtc(inc.first_at)} · Last attacker activity: ${inc.last_attacker_at ? formatUtc(inc.last_attacker_at) : '-'}`,
    `Entry point: ${inc.entry.identity_name} (${inc.entry.account_name} ${inc.entry.account_id})${inc.entry.access_key_id ? ` · key ${inc.entry.access_key_id}` : ''}`,
    `Attacker addresses: ${inc.ips.map((x) => `${x.ip} (${x.kind}, ${x.country})`).join(', ') || 'none - internal'}`,
    '',
    '## What happened',
    inc.summary,
    '',
    '## Impact',
    ...inc.impact.map((x) => `- **${x.label}:** ${x.value} - ${x.detail}`),
    '',
    '## ATT&CK techniques',
    ...inc.techniques.map((t) => `- ${t.id} ${t.name}`),
    '',
    '## Timeline (UTC)',
    '| Time | Source | Event | Principal | Source IP | Region | Outcome | Calls |',
    '|---|---|---|---|---|---|---|---|',
    ...inc.events.map((e) => `| ${formatUtc(e.at).replace(' UTC', '')} | ${SOURCE_LABEL[e.source] ?? e.source} | ${e.service}:${e.event_name} | ${e.principal?.name ?? '-'} | ${e.source_ip ?? '-'} | ${e.region ?? '-'} | ${e.responder ? 'Containment' : e.outcome} | ${e.count} |`),
    '',
    '## Containment',
    ...inc.steps.map((s) => `- [${s.done ? 'x' : ' '}] ${s.label}${s.done ? ` (${s.done.via}${s.done.by ? `, ${s.done.by}` : ''}${s.done.at ? `, ${formatUtc(s.done.at)}` : ''})` : ''}`),
    '',
  ];
  download(`${inc.id}-${new Date().toISOString().slice(0, 10)}.md`, lines.join('\n'));
}

export function exportOverview(o) {
  const v = o.verdict;
  const lines = [
    '# Compromise assessment report',
    '',
    `Window: ${formatUtc(o.analysis.window_start)} to ${formatUtc(o.analysis.window_end)} · Accounts: ${o.analysis.accounts.map((a) => `${a.name} (${a.id})`).join(', ')}`,
    `Records analysed: ${formatNumber(o.analysis.records)} from ${o.analysis.sources} log sources · Analysed ${formatUtc(o.analysis.analyzed_at)}`,
    '',
    `## Verdict: ${v.compromised ? `Compromise confirmed in ${v.accounts_affected.map((a) => a.name).join(' and ')}` : 'No compromise found'}`,
    `${v.confirmed} confirmed incidents, ${v.attempted} attempts stopped by permissions, ${v.review} to review. First malicious activity ${v.first_malicious_at ? formatUtc(v.first_malicious_at) : '-'}.`,
    '',
    '## Incidents',
    '| ID | Severity | Verdict | Status | Entry point | First activity | Calls |',
    '|---|---|---|---|---|---|---|',
    ...o.incidents.map((i) => `| ${i.id} | ${SEVERITY[i.severity]?.label} | ${VERDICT[i.verdict]?.label} | ${STATUS[i.status]?.label} | ${i.entry.identity_name} | ${formatUtc(i.first_at)} | ${i.event_count} |`),
    '',
    '## What the logs could not show',
    ...o.gaps.map((g) => `- **${g.name}:** ${g.why}`),
    '',
  ];
  download(`compromise-assessment-${new Date().toISOString().slice(0, 10)}.md`, lines.join('\n'));
}

/* ── Time display: UTC by default (AWS logs are UTC), local on request ── */
export const TimeZoneContext = createContext('utc');
const pad = (n) => String(n).padStart(2, '0');
/** "2026-12-10 07:38:38", in UTC or the browser's zone. */
export function useStamp() {
  const tz = useContext(TimeZoneContext);
  return (iso, { date = true } = {}) => {
    if (!iso) return '-';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '-';
    const parts = tz === 'utc'
      ? [d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate(), d.getUTCHours(), d.getUTCMinutes(), d.getUTCSeconds()]
      : [d.getFullYear(), d.getMonth() + 1, d.getDate(), d.getHours(), d.getMinutes(), d.getSeconds()];
    const time = `${pad(parts[3])}:${pad(parts[4])}:${pad(parts[5])}`;
    return date ? `${parts[0]}-${pad(parts[1])}-${pad(parts[2])} ${time}` : time;
  };
}
