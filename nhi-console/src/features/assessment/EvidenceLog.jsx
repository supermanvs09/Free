import { useState } from 'react';
import { FileDown } from 'lucide-react';
import { fetchEvidence } from '../../lib/api/assessment';
import { useDebouncedValue, useQuery } from '../../lib/hooks';
import { formatNumber } from '../../lib/format';
import { Button } from '../../ui/Button';
import { SearchInput, Select } from '../../ui/Field';
import { Switch } from '../../ui/Switch';
import { ListSkeleton } from '../../ui/Skeleton';
import { ErrorState } from '../../ui/States';
import { SegmentedControl } from '../../ui/Tabs';
import { cn } from '../../ui/cn';
import { LOG, OutcomeTag, RecordDrawer, shortArn, utc } from './parts';

/*
 * Every log record behind the attacks, newest first. Normal activity of the
 * same identities can be shown next to it, to see what "unusual" is measured
 * against.
 */
export function EvidenceLog({ attacks, initial }) {
  const [attack, setAttack] = useState(initial.attack);
  const [source, setSource] = useState('');
  const [result, setResult] = useState('');
  const [normal, setNormal] = useState(false);
  const [text, setText] = useState(initial.q);
  const q = useDebouncedValue(text.trim(), 250);
  const [limit, setLimit] = useState(100);
  const [open, setOpen] = useState(null);
  const data = useQuery((signal) => fetchEvidence({ attack, source, result, q, normal, limit }, signal), [attack, source, result, q, normal, limit]);
  const d = data.data;
  const download = () => {
    const head = ['time_utc', 'attack', 'log', 'service', 'action', 'principal', 'credential', 'source_ip', 'account', 'region', 'result', 'records'];
    const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows = (d?.events ?? []).map((e) => [e.at, e.incident_id ?? (e.baseline ? 'normal' : ''), LOG[e.source] ?? e.source, e.service, e.event_name, e.principal?.arn, e.principal?.access_key_id, e.source_ip, e.account_id, e.region, e.responder ? 'response' : e.error_code ? 'blocked' : 'succeeded', e.count].map(esc).join(','));
    const url = URL.createObjectURL(new Blob([[head.join(','), ...rows].join('\n')], { type: 'text/csv' }));
    const a = Object.assign(document.createElement('a'), { href: url, download: `assessment-evidence-${new Date().toISOString().slice(0, 10)}.csv` });
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  return (
    <section className="rounded-[var(--radius-panel)] border border-line bg-surface" aria-label="Evidence log">
      <div className="flex flex-wrap items-center gap-3 border-b border-line px-4 py-3">
        <Select size="sm" aria-label="Attack" className="w-64" value={attack} onChange={(e) => (setAttack(e.target.value), setLimit(100))} placeholder="Every attack" options={[...attacks.map((a) => ({ value: a.id, label: `${a.id} · ${a.title}` })), { value: 'none', label: 'Reviewed and cleared' }]} />
        <Select size="sm" aria-label="Log type" className="w-48" value={source} onChange={(e) => (setSource(e.target.value), setLimit(100))} placeholder="Every log type" options={(d?.sources ?? Object.keys(LOG)).map((s) => ({ value: s, label: LOG[s] ?? s }))} />
        <SegmentedControl label="Result" value={result} onChange={(v) => (setResult(v), setLimit(100))} options={[{ value: '', label: 'All' }, { value: 'succeeded', label: 'Succeeded' }, { value: 'blocked', label: 'Blocked' }, { value: 'response', label: 'Response' }]} />
        <SearchInput size="sm" value={text} onChange={setText} placeholder="API call, IP, key, principal, bucket…" className="w-full min-w-0 sm:w-72" aria-label="Search the evidence" />
        <label className="flex items-center gap-2 text-[12.5px] text-ink-2">
          <Switch size="sm" checked={normal} onChange={(v) => (setNormal(Boolean(v)), setLimit(100))} label="Include normal activity" />
          Include normal activity
        </label>
        <Button size="sm" variant="secondary" icon={FileDown} className="ml-auto" onClick={download} disabled={!d?.events.length}>
          Download CSV
        </Button>
      </div>
      <p className="px-4 pt-3 text-[12px] text-ink-3" data-numeric="">
        {d ? `${formatNumber(d.total)} records (${formatNumber(d.calls)} calls), newest first. Times in UTC.` : 'Loading…'}
      </p>
      {data.isError && !d ? (
        <div className="p-4">
          <ErrorState error={data.error} onRetry={data.refetch} compact />
        </div>
      ) : !d ? (
        <div className="p-4">
          <ListSkeleton rows={8} />
        </div>
      ) : d.events.length === 0 ? (
        <p className="px-4 py-10 text-center text-[13px] text-ink-3">No record matches these filters.</p>
      ) : (
        <div className="mt-2 overflow-x-auto">
          <table className="w-full min-w-[1020px] text-left text-[12.5px]">
            <thead className="text-[11px] text-ink-3">
              <tr className="border-b border-line">
                <th className="px-4 py-2 font-medium">When</th>
                <th className="px-3 py-2 font-medium">Attack</th>
                <th className="px-3 py-2 font-medium">Action</th>
                <th className="px-3 py-2 font-medium">Who</th>
                <th className="px-3 py-2 font-medium">From</th>
                <th className="px-3 py-2 font-medium">Result</th>
                <th className="px-4 py-2 text-right font-medium">Records</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {d.events.map((e) => (
                <tr key={e.id} onClick={() => setOpen(e.id)} className={cn('cursor-pointer hover:bg-surface-2/60', e.baseline && 'text-ink-3')}>
                  <td className="px-4 py-2 font-mono whitespace-nowrap">{utc(e.at)}</td>
                  <td className="max-w-[190px] px-3 py-2">
                    {e.incident_id ? (
                      <span className="block truncate" title={e.attack_title}>
                        <span className="font-mono text-ink-3">{e.incident_id}</span> <span className="text-ink-2">{e.attack_title}</span>
                      </span>
                    ) : (
                      <span className="text-ink-3">{e.disposition ? 'Cleared' : 'Normal activity'}</span>
                    )}
                  </td>
                  <td className="max-w-[300px] px-3 py-2">
                    <span className="block font-mono font-medium [overflow-wrap:anywhere] text-ink">
                      {e.service.split('.')[0]}:{e.event_name}
                    </span>
                    <span className="block text-[11px] text-ink-3">
                      {LOG[e.source] ?? e.source}
                      {e.region ? ` · ${e.region}` : ''}
                    </span>
                  </td>
                  <td className="max-w-[210px] truncate px-3 py-2 font-mono text-[12px]" title={e.principal?.arn}>
                    {shortArn(e.principal?.arn) || '-'}
                  </td>
                  <td className="px-3 py-2 whitespace-nowrap">
                    <span className="font-mono">{e.source_ip ?? '-'}</span>
                    {e.network && <span className="block text-[11px] text-ink-3">{`${e.network.kind}, ${e.network.cc}`}</span>}
                  </td>
                  <td className="px-3 py-2 whitespace-nowrap">{e.baseline ? <span className="text-[12px]">Normal</span> : <OutcomeTag value={e.responder ? 'response' : e.error_code ? 'blocked' : e.source === 'code-scan' ? 'exposed' : 'succeeded'} />}</td>
                  <td className="px-4 py-2 text-right" data-numeric="">
                    {formatNumber(e.count)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {d && d.total > d.events.length && (
        <button type="button" onClick={() => setLimit((n) => n + 200)} className="w-full border-t border-line px-4 py-2.5 text-[12.5px] font-medium text-brand hover:bg-surface-2/60">
          Load {formatNumber(Math.min(200, d.total - d.events.length))} more of {formatNumber(d.total - d.events.length)}
        </button>
      )}
      <RecordDrawer id={open} onClose={() => setOpen(null)} />
    </section>
  );
}
