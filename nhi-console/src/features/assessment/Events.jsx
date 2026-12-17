import { useState } from 'react';
import { Equal, EqualNot, History } from 'lucide-react';
import { fetchEvent, fetchEvents } from '../../lib/api/cases';
import { useQuery } from '../../lib/hooks';
import { CopyButton } from '../../ui/Copyable';
import { Drawer } from '../../ui/Overlay';
import { DetailSkeleton, GridSkeleton } from '../../ui/Skeleton';
import { ErrorState } from '../../ui/States';
import { cn } from '../../ui/cn';
import { EVENT_FILTER_KEYS, FilterBar, tokensOf } from './FilterBar';
import { Mono, SevTag, TD, TH, short, ts, useCaseNav } from './caseKit';
import { Badge, Btn, Card, Pager, SortHead, rowFocus, rowProps } from './kit';

/*
 * Events: every event in the case, newest first. The filter bar (property
 * tokens, free text, time range) and every value in the table filter it;
 * the other tabs open it with filters already set.
 */
const PAGE = 100;
const COLS = [
  { h: 'Time (UTC)', sort: 'time' },
  { h: 'Identity', sort: 'actor' },
  { h: 'Session' },
  { h: 'Event', sort: 'event' },
  { h: 'Service', sort: 'service' },
  { h: 'Source IP', sort: 'ip' },
  { h: 'Region', sort: 'region' },
  { h: 'Error', sort: 'error' },
];

export function EventsTab({ filters, setFilters }) {
  const { caseId, openEvent } = useCaseNav();
  const [offset, setOffset] = useState(0);
  const sig = JSON.stringify(filters);
  const query = useQuery((signal) => fetchEvents(caseId, { ...filters, limit: PAGE, offset }, signal), [caseId, sig, offset]);
  const d = query.data;
  const sort = filters.sort ?? '-time';
  /* Newest/largest first on the first click, then the other way, then back
     to newest first. */
  const toggleSort = (k) => {
    const next = sort === `-${k}` ? k : sort === k ? '-time' : `-${k}`;
    setFilters({ sort: next === '-time' ? undefined : next });
  };
  const tokens = tokensOf(filters);
  const lastKey = tokens.at(-1)?.key ?? (filters.range ? 'range' : filters.to ? 'to' : filters.from ? 'from' : null);
  const clearAll = () => setFilters(Object.fromEntries(EVENT_FILTER_KEYS.map((k) => [k, undefined])));
  return (
    <div className="flex flex-col gap-3">
      <FilterBar caseId={caseId} filters={filters} setFilters={setFilters} matches={d?.total} all={d?.all} />
      <Card className="overflow-hidden">
        {query.isError && !d ? (
          <ErrorState error={query.error} onRetry={query.refetch} compact />
        ) : !d ? (
          <GridSkeleton columns={8} rows={10} />
        ) : !d.total ? (
          <div className="flex flex-col items-center gap-1 px-4 py-14 text-center">
            <p className="text-[13px] font-semibold text-ink">No matches</p>
            <p className="text-[12.5px] text-ink-3">No event matches every filter.</p>
            <div className="mt-2 flex gap-2">
              {lastKey && tokens.length + (filters.range || filters.from || filters.to ? 1 : 0) > 1 && (
                <Btn size="sm" onClick={() => setFilters(lastKey === 'from' || lastKey === 'to' ? { from: undefined, to: undefined } : { [lastKey]: undefined })}>
                  Remove last filter
                </Btn>
              )}
              <Btn size="sm" variant="default" onClick={clearAll}>
                Clear filters
              </Btn>
            </div>
          </div>
        ) : (
          <>
            <div className={cn('relative overflow-x-auto', query.status === 'loading' && 'opacity-60')}>
              <table className="w-full min-w-[1100px] text-[12px]">
                <caption className="sr-only">CloudTrail events matching the filters. Press Enter on a row to open the event.</caption>
                <thead>
                  <tr>
                    {COLS.map((c) =>
                      c.sort ? (
                        <SortHead key={c.h} label={c.h} k={c.sort} sort={sort} onSort={toggleSort} />
                      ) : (
                        <th key={c.h} scope="col" className={TH}>
                          {c.h}
                        </th>
                      ),
                    )}
                  </tr>
                </thead>
                <tbody>
                  {d.rows.map((e) => (
                    <tr key={e.event_id} onClick={() => openEvent(e.event_id)} {...rowProps(() => openEvent(e.event_id))} className={cn('group/row cursor-pointer hover:bg-surface-2/60', rowFocus)}>
                      <td className={cn(TD, 'py-1.5 font-mono text-[11.5px] whitespace-nowrap text-ink-2')}>{ts(e.event_time, { seconds: true })}</td>
                      <td className={cn(TD, 'max-w-[280px] py-1.5')}>
                        <Cell k="actor" v={e.actor} mono setFilters={setFilters} label="identity">
                          {short(e.actor)}
                        </Cell>
                      </td>
                      <td className={cn(TD, 'max-w-[170px] py-1.5 text-ink-3')}>
                        <Cell k="session" v={e.session_name} setFilters={setFilters} label="session" />
                      </td>
                      <td className={cn(TD, 'py-1.5 font-medium text-ink')}>
                        <Cell k="event_name" v={e.event_name} setFilters={setFilters} label="event">
                          {e.event_name}
                          {e.write && (
                            <span title="Write: changes something" className="ml-1.5 rounded-[4px] border border-line px-1 text-[10px] font-medium text-ink-3">
                              Write
                            </span>
                          )}
                        </Cell>
                      </td>
                      <td className={cn(TD, 'py-1.5 text-ink-2')}>
                        <Cell k="source" v={e.event_source} setFilters={setFilters} label="service" />
                      </td>
                      <td className={cn(TD, 'max-w-[170px] py-1.5')}>
                        <Cell k="ip" v={e.source_ip} mono setFilters={setFilters} label="source IP" />
                      </td>
                      <td className={cn(TD, 'py-1.5 text-ink-2')}>
                        <Cell k="region" v={e.aws_region} setFilters={setFilters} label="region" />
                      </td>
                      <td className={cn(TD, 'py-1.5', e.error_code ? 'text-aws-error' : 'text-ink-3')}>
                        <Cell k="error" v={e.error_code} setFilters={setFilters} label="error" />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pager offset={offset} page={PAGE} total={d.total} onChange={setOffset} unit="events" />
          </>
        )}
      </Card>
    </div>
  );
}

/* A table value: click filters to it; on hover, = and ≠ add it as a token
   (≠ excludes it). The row's own click still opens the event. */
function Cell({ k, v, children, mono, setFilters, label }) {
  if (!v) return <span className="text-ink-3">-</span>;
  const set = (not) => (e) => {
    e.stopPropagation();
    setFilters({ [k]: not ? undefined : v, [`not_${k}`]: not ? v : undefined });
  };
  return (
    <span className="flex min-w-0 items-center gap-1">
      <button type="button" onClick={set(false)} title={`Filter: ${label} = ${v}`} className={cn('min-w-0 truncate rounded-[3px] text-left underline-offset-2 hover:underline', mono && 'font-mono text-[11.5px]')}>
        {children ?? v}
      </button>
      <span className="hidden shrink-0 items-center gap-0.5 group-hover/row:flex">
        <button
          type="button"
          onClick={set(true)}
          aria-label={`Exclude ${label} ${v}`}
          title={`Exclude: ${label} ≠ ${v}`}
          className="grid size-4 place-items-center rounded-[4px] border border-line bg-surface font-mono text-[10px] leading-none text-ink-3 hover:border-ink-3 hover:text-ink"
        >
          ≠
        </button>
      </span>
    </span>
  );
}

/* ── One event ─────────────────────────────────────────────────────────── */
export function EventDrawer({ id, onClose }) {
  const { caseId, go, openFinding, addFilter } = useCaseNav();
  const q = useQuery((signal) => (id ? fetchEvent(caseId, id, signal) : Promise.resolve(null)), [caseId, id]);
  const d = q.data;
  const e = d?.event;
  /* = and ≠ beside a field filter the Events table (the drawer closes as
     the rows change). */
  const act = (k, v) => ({
    eq: () => addFilter({ [k]: v, [`not_${k}`]: undefined }),
    not: () => addFilter({ [k]: undefined, [`not_${k}`]: v }),
  });
  const around = () => {
    const t = Date.parse(e.eventTime);
    go('events', {
      from: new Date(t - 5 * 60e3).toISOString(),
      to: new Date(t + 5 * 60e3).toISOString(),
    });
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
              {e.errorCode ? <Badge variant="critical">{e.errorCode}</Badge> : <Badge variant="secondary">{e.readOnly === false ? 'Write' : 'Read'}</Badge>}
              <Badge className="font-mono font-normal">{e.eventSource}</Badge>
              {e.eventCategory === 'Data' && <Badge>Data event</Badge>}
              <Btn size="sm" icon={History} onClick={around} className="ml-auto">
                Events 5 min either side
              </Btn>
            </div>
            {e.errorMessage && <p className="-mt-1 text-[12.5px] text-ink-2">{e.errorMessage}</p>}
            <dl className="grid grid-cols-[max-content_minmax(0,1fr)_auto] gap-x-5 border-y border-line text-[12.5px] [&>*]:border-b [&>*]:border-line [&>*]:py-2 [&>*:nth-last-child(-n+3)]:border-b-0">
              <F k="Time">{ts(e.eventTime, { seconds: true })} UTC</F>
              <F k="Identity" a={act('actor', d.actor)}>
                <Mono className="break-all text-ink">{d.actor}</Mono>
              </F>
              {d.session_name && (
                <F k="Session" a={act('session', d.session_name)}>
                  <Mono className="break-all">{d.session_name}</Mono>
                </F>
              )}
              {e.userIdentity?.accessKeyId && (
                <F k="Access key" a={act('key', e.userIdentity.accessKeyId)}>
                  <Mono>{e.userIdentity.accessKeyId}</Mono>
                </F>
              )}
              <F k="Event" a={act('event_name', e.eventName)}>
                {e.eventName}
              </F>
              <F k="Service" a={act('source', e.eventSource?.replace(/\.amazonaws\.com$/, ''))}>
                <Mono>{e.eventSource}</Mono>
              </F>
              <F k="Source IP" a={e.sourceIPAddress ? act('ip', e.sourceIPAddress) : null}>
                <Mono className="text-ink">{e.sourceIPAddress}</Mono>
                {d.net && (
                  <span className={cn('block text-[11.5px]', d.net.hostile ? 'text-sev-critical-ink' : 'text-ink-3')}>
                    {[d.net.kind, d.net.country].filter(Boolean).join(', ')}
                    {d.net.reputation || d.net.note ? ` · ${d.net.reputation ?? d.net.note}` : ''}
                  </span>
                )}
              </F>
              <F k="User agent">
                <Mono className="break-all">{e.userAgent}</Mono>
              </F>
              <F k="Region" a={act('region', e.awsRegion)}>
                {e.awsRegion}
              </F>
              <F k="Account" a={act('account', e.recipientAccountId)}>
                <Mono>{e.recipientAccountId}</Mono>
              </F>
              {e.errorCode && (
                <F k="Error" a={act('error', e.errorCode)}>
                  <span className="text-aws-error">{e.errorCode}</span>
                </F>
              )}
              <F k="Log source">{d.sources}</F>
              <F k="File" a={d.file ? { eq: () => addFilter({ file: d.file }) } : null}>
                <Mono className="break-all">{d.file}</Mono>
              </F>
            </dl>
            {d.findings.length > 0 && (
              <section>
                <h3 className="text-[13px] font-semibold text-ink">In findings</h3>
                <ul className="-mx-2 mt-1.5 flex flex-col">
                  {d.findings.map((f) => (
                    <li key={f.id}>
                      <button type="button" onClick={() => openFinding(f.id)} className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[12.5px] hover:bg-surface-2">
                        <SevTag value={f.severity} /> <span className={cn(f.cleared && 'text-ink-3')}>{f.title}</span>
                        {f.cleared && <span className="text-[11px] text-aws-success">cleared</span>}
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            )}
            <section>
              <div className="flex items-center justify-between">
                <h3 className="text-[13px] font-semibold text-ink">Raw event</h3>
                <CopyButton value={raw} label="Copy raw event" size="sm" />
              </div>
              <pre className="mt-2 max-h-[420px] overflow-auto rounded-lg border border-line bg-inset px-3 py-2.5 font-mono text-[11px] leading-relaxed text-ink-2">{raw}</pre>
            </section>
          </div>
        )}
      </div>
    </Drawer>
  );
}

function F({ k, a, children }) {
  return (
    <>
      <dt className="text-ink-3">{k}</dt>
      <dd className="min-w-0 text-ink">{children}</dd>
      <dd className="flex items-start gap-0.5">
        {a?.eq && (
          <button type="button" onClick={a.eq} aria-label={`Filter events: ${k} equals this`} title={`Show only events with this ${k.toLowerCase()}`} className="grid size-6 place-items-center rounded-md text-ink-3 hover:bg-surface-2 hover:text-ink">
            <Equal aria-hidden="true" className="size-3" />
          </button>
        )}
        {a?.not && (
          <button type="button" onClick={a.not} aria-label={`Filter events: ${k} is not this`} title={`Hide events with this ${k.toLowerCase()}`} className="grid size-6 place-items-center rounded-md text-ink-3 hover:bg-surface-2 hover:text-ink">
            <EqualNot aria-hidden="true" className="size-3" />
          </button>
        )}
      </dd>
    </>
  );
}
