import { useState } from 'react';
import { fetchFiles, fetchIdentities } from '../../lib/api/assessment';
import { useQuery } from '../../lib/hooks';
import { Button } from '../../ui/Button';
import { CopyButton } from '../../ui/Copyable';
import { Panel } from '../../ui/Panel';
import { GridSkeleton } from '../../ui/Skeleton';
import { EmptyState, ErrorState } from '../../ui/States';
import { SegmentedControl } from '../../ui/Tabs';
import { cn } from '../../ui/cn';
import { Mono, SevTag, TD, TH, bytes, n, short, useCaseNav } from './caseKit';

/* ── Identities ────────────────────────────────────────────────────────── */
export function IdentitiesTab({ filters, setFilters }) {
  const { caseId, go } = useCaseNav();
  const nature = ['human', 'non-human'].includes(filters.nature) ? filters.nature : '';
  const q = useQuery((signal) => fetchIdentities(caseId, signal), [caseId]);
  const all = q.data?.identities;
  const kind = filters.kind ?? '';
  const rows = all?.filter((x) => (!nature || x.nature === nature) && (!kind || x.kind === kind));
  const count = (v) => all?.filter((x) => !v || x.nature === v).length ?? 0;
  return (
    <Panel flush className="overflow-hidden">
      <div className="flex flex-wrap items-center gap-2 border-b border-line p-3">
        <SegmentedControl
          label="Kind of identity"
          value={nature}
          onChange={(v) => setFilters({ nature: v || undefined })}
          options={[
            { value: '', label: `All ${count('')}` },
            { value: 'human', label: `Human ${count('human')}` },
            { value: 'non-human', label: `Non-human ${count('non-human')}` },
          ]}
        />
        {kind && (
          <span className="inline-flex h-6 items-stretch overflow-hidden rounded-[6px] border border-aws-link/60 bg-aws-select text-[12px] text-ink">
            <span className="flex items-center pr-1.5 pl-2">Type = {kind}</span>
            <button type="button" aria-label={`Remove filter Type = ${kind}`} onClick={() => setFilters({ kind: undefined })} className="flex items-center border-l border-aws-link/40 px-1.5 text-ink-3 hover:bg-aws-link/10 hover:text-aws-link">
              ×
            </button>
          </span>
        )}
        <p className="ml-auto text-[12px] text-ink-3">Click a type to filter by it. Origin is who handed the identity its credentials, worked out from AssumeRole calls in these logs.</p>
      </div>
      {q.isError && !all ? (
        <ErrorState error={q.error} onRetry={q.refetch} compact />
      ) : !rows ? (
        <GridSkeleton columns={10} rows={8} />
      ) : !rows.length ? (
        <EmptyState compact title="No identities" description="This case has no events yet." />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1100px] text-[12.5px]">
            <thead>
              <tr>
                {['Identity', 'Kind', 'Type', 'Events', 'Errors', 'IPs', 'Keys', 'Findings', 'Highest', 'Origin'].map((h) => (
                  <th key={h} scope="col" className={cn(TH, ['Events', 'Errors', 'IPs', 'Keys', 'Findings'].includes(h) && 'text-right')}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((x) => (
                <tr key={x.actor} onClick={() => go('events', { actor: x.actor })} title="Show this identity's events" className="cursor-pointer hover:bg-surface-2/70">
                  <td className={cn(TD, 'max-w-[340px]')}>
                    <Mono className="block truncate text-ink" title={x.actor}>
                      {short(x.actor)}
                    </Mono>
                  </td>
                  <td className={cn(TD, 'whitespace-nowrap text-ink-2')}>{x.nature === 'human' ? 'Human' : 'Non-human'}</td>
                  <td className={cn(TD, 'whitespace-nowrap text-ink-2')}>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setFilters({ kind: x.kind });
                      }}
                      title={`Show only ${x.kind} identities`}
                      className="hover:text-aws-link hover:underline"
                    >
                      {x.kind}
                    </button>
                  </td>
                  <Num v={x.events} />
                  <Num v={x.errors} warn={x.errors > 0} onClick={x.errors ? () => go('events', { actor: x.actor, errors: '1' }) : null} title="Show this identity's failed events" />
                  <Num v={x.ips} />
                  <Num v={x.keys} />
                  <Num v={x.findings} />
                  <td className={TD}>{x.max_severity ? <SevTag value={x.max_severity} /> : <span className="text-ink-3">-</span>}</td>
                  <td className={cn(TD, 'max-w-[300px]')}>
                    {x.origin === x.actor || x.origin?.startsWith('(') || !all.some((y) => y.actor === x.origin) ? (
                      <Mono className={cn('block truncate', (x.origin?.startsWith('(') || x.origin === x.actor) && 'font-sans text-ink-3')} title={x.origin}>
                        {x.origin === x.actor ? 'Own credentials' : short(x.origin)}
                      </Mono>
                    ) : (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          go('events', { actor: x.origin });
                        }}
                        title={`${x.origin}\nShow this origin's events`}
                        className="block max-w-full truncate text-left font-mono text-[11.5px] text-ink-2 hover:text-aws-link hover:underline"
                      >
                        {short(x.origin)}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  );
}
function Num({ v, warn, onClick, title }) {
  return (
    <td className={cn(TD, 'text-right', warn ? 'text-aws-error' : v ? 'text-ink' : 'text-ink-3')} data-numeric="">
      {onClick ? (
        <button
          type="button"
          title={title}
          onClick={(e) => {
            e.stopPropagation();
            onClick();
          }}
          className="hover:underline"
        >
          {n(v)}
        </button>
      ) : (
        n(v)
      )}
    </td>
  );
}

/* ── Files ─────────────────────────────────────────────────────────────── */
const STATUS = {
  parsed: ['Read', 'text-aws-success'],
  stored: ['Stored', 'text-ink-2'],
  processing: ['Reading', 'text-aws-link'],
  duplicate: ['Duplicate', 'text-ink-3'],
  skipped: ['Skipped', 'text-sev-medium-ink'],
  error: ['Error', 'text-aws-error'],
};
/* awsca_files.kind, as people read it. */
const KIND = {
  cloudtrail_trail: 'Trail file',
  cloudtrail_json: 'CloudTrail JSON',
  cloudtrail_lookup: 'lookup-events output',
  cloudtrail_csv: 'Event history CSV',
  cloudtrail_digest: 'Digest file',
  guardduty_findings: 'GuardDuty findings',
  securityhub_findings: 'Security Hub findings',
  inspector_findings: 'Inspector findings',
  vpc_flow_log: 'VPC Flow Log',
  waf_log: 'WAF log',
  eks_audit: 'EKS audit log',
  apigw_access_log: 'API Gateway access log',
  dns_resolver_log: 'Route 53 Resolver log',
  ocsf_security_lake: 'Security Lake (OCSF)',
  duplicate: 'Duplicate',
  pending: 'Waiting',
  unknown: 'Not recognised',
};
const kindLabel = (k) => KIND[k] ?? (k ? k.replace(/_/g, ' ') : '-');
const PAGE = 200;

export function FilesTab({ filters, setFilters }) {
  const { caseId, go } = useCaseNav();
  const status = filters.status ?? '';
  const [offset, setOffset] = useState(0);
  const q = useQuery((signal) => fetchFiles(caseId, { status, limit: PAGE, offset }, signal), [caseId, status, offset]);
  const d = q.data;
  const total = d ? Object.values(d.counts).reduce((s, v) => s + v, 0) : 0;
  return (
    <Panel flush className="overflow-hidden">
      <div className="flex flex-wrap items-center gap-1.5 border-b border-line p-3">
        {[['', 'All', total], ...Object.entries(d?.counts ?? {}).map(([k, v]) => [k, STATUS[k]?.[0] ?? k, v])].map(([k, label, v]) => (
          <button
            key={k || 'all'}
            type="button"
            onClick={() => {
              setOffset(0);
              setFilters({ status: k || undefined });
            }}
            className={cn('rounded-full border px-2.5 py-0.5 text-[12px]', status === k ? 'border-aws-link/60 bg-aws-select font-medium text-ink' : 'border-line text-ink-2 hover:bg-surface-2')}
          >
            {label} <span className="text-ink-3">{n(v)}</span>
          </button>
        ))}
        <p className="ml-auto text-[12px] text-ink-3">Every uploaded file, how it was read, and its SHA-256 for chain of custody.</p>
      </div>
      {q.isError && !d ? (
        <ErrorState error={q.error} onRetry={q.refetch} compact />
      ) : !d ? (
        <GridSkeleton columns={11} rows={10} />
      ) : !d.total ? (
        <EmptyState compact title="No files" description="Upload logs to add files to this case." />
      ) : (
        <>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1220px] table-fixed text-[12px]">
              <colgroup>
                <col className="w-[44px]" />
                <col />
                <col className="w-[124px]" />
                <col className="w-[76px]" />
                <col className="w-[60px]" />
                <col className="w-[48px]" />
                <col className="w-[108px]" />
                <col className="w-[100px]" />
                <col className="w-[66px]" />
                <col className="w-[124px]" />
                <col className="w-[132px]" />
              </colgroup>
              <thead>
                <tr>
                  {['#', 'File', 'Kind', 'Status', 'Events', 'New', 'Account', 'Region', 'Size', 'SHA-256', 'Note'].map((h) => (
                    <th key={h} scope="col" className={cn(TH, ['#', 'Events', 'New', 'Size'].includes(h) && 'text-right')}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {d.rows.map((f) => {
                  const open = f.status === 'parsed' && f.new_events > 0 ? () => go('events', { file: String(f.id) }) : null;
                  return (
                    <tr key={f.id} onClick={open ?? undefined} title={open ? 'Show the events read from this file' : undefined} className={cn('hover:bg-surface-2/50', open && 'cursor-pointer')}>
                      <td className={cn(TD, 'py-1.5 text-right text-ink-3')} data-numeric="">
                        {f.id}
                      </td>
                      <td className={cn(TD, 'py-1.5')}>
                        <Mono className="block truncate text-ink" title={f.rel_path}>
                          {f.account ? f.rel_path.split('/').pop().replace(`${f.account}_`, '') : f.rel_path.split('/').pop()}
                        </Mono>
                        {f.rel_path.includes('/') && !f.rel_path.includes('/CloudTrail') && (
                          <span className="block truncate text-[11px] text-ink-3" title={f.rel_path}>
                            {f.rel_path.split('/').slice(0, -1).join('/')}
                          </span>
                        )}
                      </td>
                      <td className={cn(TD, 'truncate py-1.5 text-ink-2')} title={f.kind}>
                        {kindLabel(f.kind)}
                      </td>
                      <td className={cn(TD, 'py-1.5 whitespace-nowrap', STATUS[f.status]?.[1])}>{STATUS[f.status]?.[0] ?? f.status}</td>
                      <td className={cn(TD, 'py-1.5 text-right')} data-numeric="">
                        {f.records == null ? '-' : n(f.records)}
                      </td>
                      <td className={cn(TD, 'py-1.5 text-right')} data-numeric="">
                        {open ? <span className="text-aws-link hover:underline">{n(f.new_events)}</span> : n(f.new_events)}
                      </td>
                      <td className={cn(TD, 'py-1.5 font-mono text-[11.5px]')}>{f.account ?? '-'}</td>
                      <td className={cn(TD, 'py-1.5 whitespace-nowrap')}>{f.region ?? '-'}</td>
                      <td className={cn(TD, 'py-1.5 text-right whitespace-nowrap')} data-numeric="">
                        {bytes(f.size)}
                      </td>
                      <td className={cn(TD, 'py-1.5')} onClick={(e) => e.stopPropagation()}>
                        {f.sha256 ? (
                          <span className="flex items-center gap-1">
                            <Mono title={f.sha256}>{f.sha256.slice(0, 12)}…</Mono>
                            <CopyButton value={f.sha256} label="Copy SHA-256" size="sm" />
                          </span>
                        ) : (
                          <span className="text-ink-3">Too large to hash here</span>
                        )}
                      </td>
                      <td className={cn(TD, 'truncate py-1.5 text-ink-3')} title={f.note ?? ''}>
                        {f.note ?? ''}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {d.total > PAGE && (
            <div className="flex items-center justify-between gap-3 border-t border-line px-3 py-2 text-[12px] text-ink-3">
              <span data-numeric="">
                {n(offset + 1)}–{n(Math.min(d.total, offset + PAGE))} of {n(d.total)}
              </span>
              <span className="flex gap-1.5">
                <Button size="sm" variant="secondary" disabled={offset === 0} onClick={() => setOffset((o) => Math.max(0, o - PAGE))}>
                  Previous
                </Button>
                <Button size="sm" variant="secondary" disabled={offset + PAGE >= d.total} onClick={() => setOffset((o) => o + PAGE)}>
                  Next
                </Button>
              </span>
            </div>
          )}
        </>
      )}
    </Panel>
  );
}
