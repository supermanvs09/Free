import { useState } from 'react';
import { X } from 'lucide-react';
import { fetchEvent, fetchEvents } from '../../lib/api/cases';
import { useQuery } from '../../lib/hooks';
import { Button } from '../../ui/Button';
import { CopyButton } from '../../ui/Copyable';
import { Input, SearchInput } from '../../ui/Field';
import { Drawer } from '../../ui/Overlay';
import { Panel } from '../../ui/Panel';
import { DetailSkeleton, GridSkeleton } from '../../ui/Skeleton';
import { EmptyState, ErrorState } from '../../ui/States';
import { Switch } from '../../ui/Switch';
import { cn } from '../../ui/cn';
import { Mono, Pivot, SevTag, TD, TH, n, short, ts, useCaseNav } from './caseKit';

/*
 * Events: every event in the case, newest first, with the filters the
 * other tabs open it with (an identity, an IP, a day, a finding).
 */
const PIVOTS = { actor: 'Identity', ip: 'Source IP', key: 'Access key', source: 'Service', region: 'Region', type: 'Identity type', error: 'Error', account: 'Account', finding: 'Finding', event_name: 'Event', from: 'From', to: 'To', q: 'Search', errors: 'Errors only', writes: 'Writes only' };
const PAGE = 100;

export function EventsTab({ filters, setFilters }) {
  const { caseId, openEvent } = useCaseNav();
  const [draft, setDraft] = useState({ q: filters.q ?? '', event_name: filters.event_name ?? '', from: filters.from ?? '', to: filters.to ?? '', errors: filters.errors === '1', writes: filters.writes === '1' });
  const [offset, setOffset] = useState(0);
  const sig = JSON.stringify(filters);
  const query = useQuery((signal) => fetchEvents(caseId, { ...filters, limit: PAGE, offset }, signal), [caseId, sig, offset]);
  const d = query.data;
  const apply = (e) => {
    e?.preventDefault();
    setFilters({ q: draft.q || undefined, event_name: draft.event_name || undefined, from: draft.from || undefined, to: draft.to || undefined, errors: draft.errors ? '1' : undefined, writes: draft.writes ? '1' : undefined });
  };
  const reset = () => setFilters(Object.fromEntries(Object.keys(PIVOTS).map((k) => [k, undefined])));
  const chips = Object.entries(filters).filter(([k, v]) => PIVOTS[k] && v);
  return (
    <Panel flush className="overflow-hidden">
      <form onSubmit={apply} className="flex flex-wrap items-end gap-2 border-b border-line p-3">
        <SearchInput size="sm" className="w-full sm:w-[260px]" value={draft.q} onChange={(v) => setDraft((x) => ({ ...x, q: v }))} placeholder="Search name, identity, IP, key, agent" />
        <Input size="sm" className="w-full sm:w-[190px]" value={draft.event_name} onChange={(e) => setDraft((x) => ({ ...x, event_name: e.target.value }))} placeholder="Exact event name" aria-label="Exact event name" />
        <label className="flex items-center gap-1.5 text-[12px] text-ink-3">
          From
          <Input size="sm" type="date" value={draft.from} onChange={(e) => setDraft((x) => ({ ...x, from: e.target.value }))} />
        </label>
        <label className="flex items-center gap-1.5 text-[12px] text-ink-3">
          To
          <Input size="sm" type="date" value={draft.to} onChange={(e) => setDraft((x) => ({ ...x, to: e.target.value }))} />
        </label>
        <label className="flex h-8 items-center gap-1.5 text-[12px] text-ink-2">
          <Switch checked={draft.errors} onChange={(v) => setDraft((x) => ({ ...x, errors: v }))} label="Errors only" size="sm" /> Errors
        </label>
        <label className="flex h-8 items-center gap-1.5 text-[12px] text-ink-2">
          <Switch checked={draft.writes} onChange={(v) => setDraft((x) => ({ ...x, writes: v }))} label="Writes only" size="sm" /> Writes
        </label>
        <span className="flex gap-1.5">
          <Button size="sm" variant="primary" type="submit">
            Apply
          </Button>
          <Button size="sm" variant="ghost" type="button" onClick={reset}>
            Reset
          </Button>
        </span>
      </form>
      {chips.length > 0 && (
        <div className="flex flex-wrap gap-1.5 border-b border-line px-3 py-2">
          {chips.map(([k, v]) => (
            <span key={k} className="inline-flex max-w-full items-center gap-1 rounded-full border border-brand/30 bg-info-soft/50 py-0.5 pr-0.5 pl-2 text-[11.5px] text-ink">
              <span className="text-ink-3">{PIVOTS[k]}:</span>
              <span className="truncate font-mono">{k === 'actor' ? short(v) : v === '1' ? 'yes' : v}</span>
              <button type="button" aria-label={`Remove ${PIVOTS[k]} filter`} onClick={() => setFilters({ [k]: undefined })} className="grid size-4.5 place-items-center rounded-full text-ink-3 hover:bg-surface-3 hover:text-ink">
                <X aria-hidden="true" className="size-3" />
              </button>
            </span>
          ))}
        </div>
      )}
      {query.isError && !d ? (
        <ErrorState error={query.error} onRetry={query.refetch} compact />
      ) : !d ? (
        <GridSkeleton columns={8} rows={10} />
      ) : !d.total ? (
        <EmptyState compact title="No events match" description="Remove a filter, or widen the dates." />
      ) : (
        <>
          <div className={cn('overflow-x-auto', query.status === 'loading' && 'opacity-60')}>
            <table className="w-full min-w-[1100px] text-[12px]">
              <thead>
                <tr>
                  {['Time (UTC)', 'Identity', 'Session', 'Event', 'Service', 'Source IP', 'Region', 'Error'].map((h) => (
                    <th key={h} scope="col" className={TH}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {d.rows.map((e) => (
                  <tr key={e.event_id} onClick={() => openEvent(e.event_id)} className="cursor-pointer hover:bg-surface-2/70">
                    <td className={cn(TD, 'py-1.5 font-mono text-[11.5px] whitespace-nowrap text-ink-2')}>{ts(e.event_time, { seconds: true })}</td>
                    <td className={cn(TD, 'max-w-[260px] py-1.5')}>
                      <Pivot k="actor" v={e.actor}>
                        {short(e.actor)}
                      </Pivot>
                    </td>
                    <td className={cn(TD, 'max-w-[160px] truncate py-1.5 text-ink-3')} title={e.session_name ?? ''}>
                      {e.session_name ?? '-'}
                    </td>
                    <td className={cn(TD, 'py-1.5 font-medium text-ink')}>
                      {e.event_name}
                      {e.write && <span className="ml-1.5 rounded-[3px] bg-surface-3 px-1 text-[10px] font-medium text-ink-3">W</span>}
                    </td>
                    <td className={cn(TD, 'py-1.5 text-ink-2')}>{e.event_source}</td>
                    <td className={cn(TD, 'max-w-[170px] py-1.5')}>
                      <Pivot k="ip" v={e.source_ip} />
                    </td>
                    <td className={cn(TD, 'py-1.5 text-ink-2')}>{e.aws_region}</td>
                    <td className={cn(TD, 'py-1.5', e.error_code ? 'text-high' : 'text-ink-3')}>{e.error_code ?? '-'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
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
        </>
      )}
    </Panel>
  );
}

/* ── One event ─────────────────────────────────────────────────────────── */
export function EventDrawer({ id, onClose }) {
  const { caseId, go, openFinding } = useCaseNav();
  const q = useQuery((signal) => (id ? fetchEvent(caseId, id, signal) : Promise.resolve(null)), [caseId, id]);
  const d = q.data;
  const e = d?.event;
  const pivot = (k, v) => {
    onClose();
    go('events', { [k]: v });
  };
  const raw = e ? JSON.stringify(e, null, 2) : '';
  return (
    <Drawer open={Boolean(id)} onClose={onClose} eyebrow="Event" title={e ? e.eventName : 'Loading'} subtitle={e ? `${ts(e.eventTime, { seconds: true })} UTC` : ''} width="lg">
      <div className="px-4 py-4 sm:px-5">
        {q.isError ? (
          <ErrorState error={q.error} onRetry={q.refetch} compact />
        ) : !e ? (
          <DetailSkeleton rows={8} />
        ) : (
          <div className="flex flex-col gap-4">
            <div className="flex flex-wrap items-center gap-1.5">
              {e.errorCode ? <span className="rounded-full bg-high-soft/80 px-2 py-px text-[11px] font-semibold text-high">{e.errorCode}</span> : <span className="rounded-full bg-surface-3 px-2 py-px text-[11px] font-medium text-ink-2">{e.readOnly === false ? 'Write' : 'Read'}</span>}
              <span className="rounded-full border border-line px-2 py-px font-mono text-[11px] text-ink-2">{e.eventSource}</span>
              {e.eventCategory === 'Data' && <span className="rounded-full border border-line px-2 py-px text-[11px] text-ink-2">Data event</span>}
            </div>
            {e.errorMessage && <p className="-mt-1 text-[12.5px] text-ink-2">{e.errorMessage}</p>}
            <dl className="grid grid-cols-[max-content_minmax(0,1fr)] gap-x-5 gap-y-2 rounded-[10px] border border-line p-3 text-[12.5px]">
              <F k="Time">{ts(e.eventTime, { seconds: true })} UTC</F>
              <F k="Identity">
                <Mono className="break-all text-ink">{d.actor}</Mono>
                {d.session_name && <span className="block text-[11.5px] text-ink-3">Session {d.session_name}</span>}
              </F>
              <F k="Source IP">
                <Mono className="text-ink">{e.sourceIPAddress}</Mono>
                {d.net && (
                  <span className={cn('block text-[11.5px]', d.net.hostile ? 'text-critical' : 'text-ink-3')}>
                    {[d.net.kind, d.net.country].filter(Boolean).join(', ')}
                    {d.net.reputation || d.net.note ? ` · ${d.net.reputation ?? d.net.note}` : ''}
                  </span>
                )}
              </F>
              <F k="User agent">
                <Mono className="break-all">{e.userAgent}</Mono>
              </F>
              <F k="Region">
                {e.awsRegion} · account <Mono>{e.recipientAccountId}</Mono>
              </F>
              <F k="Log source">{d.sources}</F>
              <F k="File">
                <Mono className="break-all">{d.file}</Mono>
              </F>
            </dl>
            <div className="flex flex-wrap gap-1.5">
              <Button size="sm" variant="secondary" onClick={() => pivot('actor', d.actor)}>
                Identity's events
              </Button>
              {e.sourceIPAddress && (
                <Button size="sm" variant="secondary" onClick={() => pivot('ip', e.sourceIPAddress)}>
                  IP's events
                </Button>
              )}
              {e.userIdentity?.accessKeyId && (
                <Button size="sm" variant="secondary" onClick={() => pivot('key', e.userIdentity.accessKeyId)}>
                  Key's events
                </Button>
              )}
              <Button size="sm" variant="secondary" onClick={() => pivot('event_name', e.eventName)}>
                All {e.eventName}
              </Button>
            </div>
            {d.findings.length > 0 && (
              <section>
                <h3 className="text-[12.5px] font-semibold text-ink">In findings</h3>
                <ul className="mt-1.5 flex flex-col gap-1">
                  {d.findings.map((f) => (
                    <li key={f.id}>
                      <button type="button" onClick={() => openFinding(f.id)} className="flex items-center gap-2 text-left text-[12.5px] hover:text-brand">
                        <SevTag value={f.severity} /> <span className={cn(f.cleared && 'text-ink-3')}>{f.title}</span>
                        {f.cleared && <span className="text-[11px] text-low">cleared</span>}
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            )}
            <section>
              <div className="flex items-center justify-between">
                <h3 className="text-[12.5px] font-semibold text-ink">Raw event</h3>
                <CopyButton value={raw} label="Copy raw event" size="sm" />
              </div>
              <pre className="mt-1.5 max-h-[420px] overflow-auto rounded-[8px] border border-line bg-inset px-3 py-2.5 font-mono text-[11px] leading-relaxed text-ink-2">{raw}</pre>
            </section>
          </div>
        )}
      </div>
    </Drawer>
  );
}
function F({ k, children }) {
  return (
    <>
      <dt className="text-ink-3">{k}</dt>
      <dd className="min-w-0 text-ink">{children}</dd>
    </>
  );
}
