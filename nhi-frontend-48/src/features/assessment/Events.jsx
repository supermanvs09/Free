import { useState } from 'react';
import { ArrowDown, ArrowUp, Equal, EqualNot, History, Search } from 'lucide-react';
import { fetchEvent, fetchEvents } from '../../lib/api/assessment';
import { useQuery } from '../../lib/hooks';
import { Button } from '../../ui/Button';
import { CopyButton } from '../../ui/Copyable';
import { Drawer } from '../../ui/Overlay';
import { Panel } from '../../ui/Panel';
import { DetailSkeleton, GridSkeleton } from '../../ui/Skeleton';
import { ErrorState } from '../../ui/States';
import { cn } from '../../ui/cn';
import { EVENT_FILTER_KEYS, FilterBar, tokensOf } from './FilterBar';
import { Mono, SevTag, TD, TH, n, short, ts, useCaseNav } from './caseKit';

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
    <Panel flush className="overflow-hidden">
      <FilterBar caseId={caseId} filters={filters} setFilters={setFilters} matches={d?.total} all={d?.all} />
      {query.isError && !d ? (
        <ErrorState error={query.error} onRetry={query.refetch} compact />
      ) : !d ? (
        <GridSkeleton columns={8} rows={10} />
      ) : !d.total ? (
        <div className="flex flex-col items-center gap-1 px-4 py-12 text-center">
          <p className="text-[13px] font-semibold text-ink">No matches</p>
          <p className="text-[12.5px] text-ink-3">No event matches every filter.</p>
          <div className="mt-2 flex gap-2">
            {lastKey && tokens.length + (filters.range || filters.from || filters.to ? 1 : 0) > 1 && (
              <Button size="sm" variant="secondary" onClick={() => setFilters(lastKey === 'from' || lastKey === 'to' ? { from: undefined, to: undefined } : { [lastKey]: undefined })}>
                Remove last filter
              </Button>
            )}
            <Button size="sm" variant="secondary" onClick={clearAll}>
              Clear filters
            </Button>
          </div>
        </div>
      ) : (
        <>
          <div className={cn('overflow-x-auto', query.status === 'loading' && 'opacity-60')}>
            <table className="w-full min-w-[1100px] text-[12px]">
              <thead>
                <tr>
                  {COLS.map((c) => {
                    const on = sort.replace(/^-/, '') === c.sort;
                    const Arrow = on && !sort.startsWith('-') ? ArrowUp : ArrowDown;
                    return (
                      <th key={c.h} scope="col" className={TH} aria-sort={on ? (sort.startsWith('-') ? 'descending' : 'ascending') : undefined}>
                        {c.sort ? (
                          <button type="button" onClick={() => toggleSort(c.sort)} className={cn('group inline-flex items-center gap-1 hover:text-ink', on && 'text-ink')} title={`Sort by ${c.h.toLowerCase()}`}>
                            {c.h}
                            <Arrow aria-hidden="true" className={cn('size-3', on ? 'text-aws-link' : 'opacity-0 group-hover:opacity-60')} />
                          </button>
                        ) : (
                          c.h
                        )}
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody>
                {d.rows.map((e) => (
                  <tr key={e.event_id} onClick={() => openEvent(e.event_id)} className="group/row cursor-pointer hover:bg-surface-2/70">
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
                        {e.write && <span className="ml-1.5 rounded-[3px] bg-surface-3 px-1 text-[10px] font-medium text-ink-3">W</span>}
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
          <div className="flex items-center justify-between gap-3 border-t border-line px-3 py-2 text-[12px] text-ink-3">
            <span data-numeric="">
              {n(offset + 1)}–{n(Math.min(d.total, offset + PAGE))} of {n(d.total)}
              {d.capped ? '+' : ''}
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
      <button type="button" onClick={set(false)} title={`Filter: ${label} = ${v}`} className={cn('min-w-0 truncate rounded-[3px] text-left hover:text-aws-link hover:underline', mono && 'font-mono text-[11.5px]')}>
        {children ?? v}
      </button>
      <span className="hidden shrink-0 items-center gap-0.5 group-hover/row:flex">
        <button
          type="button"
          onClick={set(true)}
          aria-label={`Exclude ${label} ${v}`}
          title={`Exclude: ${label} ≠ ${v}`}
          className="grid size-4 place-items-center rounded-[3px] border border-line bg-surface font-mono text-[10px] leading-none text-ink-3 hover:border-aws-link hover:text-aws-link"
        >
          ≠
        </button>
      </span>
    </span>
  );
}

/* ── One event ─────────────────────────────────────────────────────────── */
export function EventDrawer({ id, onClose }) {
  const { caseId, go, openFinding, addFilter, rev } = useCaseNav();
  const q = useQuery((signal) => (id ? fetchEvent(caseId, id, signal) : Promise.resolve(null)), [caseId, id, rev]);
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
              {e.errorCode ? (
                <span className="rounded-full bg-sev-critical-soft px-2 py-px text-[11px] font-semibold text-aws-error">{e.errorCode}</span>
              ) : (
                <span className="rounded-full bg-surface-3 px-2 py-px text-[11px] font-medium text-ink-2">{e.readOnly === false ? 'Write' : 'Read'}</span>
              )}
              <span className="rounded-full border border-line px-2 py-px font-mono text-[11px] text-ink-2">{e.eventSource}</span>
              {e.eventCategory === 'Data' && <span className="rounded-full border border-line px-2 py-px text-[11px] text-ink-2">Data event</span>}
              <Button size="sm" variant="ghost" icon={History} onClick={around} className="ml-auto">
                Events 5 min either side
              </Button>
            </div>
            {e.errorMessage && <p className="-mt-1 text-[12.5px] text-ink-2">{e.errorMessage}</p>}
            <dl className="grid grid-cols-[max-content_minmax(0,1fr)_auto] gap-x-4 gap-y-2 rounded-[10px] border border-line p-3 text-[12.5px]">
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
              <F k="File" a={d.file_id != null ? { eq: () => addFilter({ file: String(d.file_id) }) } : null}>
                <Mono className="break-all">{d.file}</Mono>
              </F>
            </dl>
            <Pivots
              items={[
                ['Identity', 'actor', d.actor, short(d.actor)],
                ['Session', 'session', d.session_name],
                ['Key', 'key', e.userIdentity?.accessKeyId],
                ['IP', 'ip', e.sourceIPAddress],
                ['Event', 'event_name', e.eventName],
                ['Service', 'source', e.eventSource?.replace(/\.amazonaws\.com$/, '')],
                ['Region', 'region', e.awsRegion],
                ...(e.errorCode ? [['Error', 'error', e.errorCode]] : []),
              ]}
              onPivot={(k, v) => go('events', { [k]: v })}
            />
            {d.findings.length > 0 && (
              <section>
                <h3 className="text-[12.5px] font-semibold text-ink">In findings</h3>
                <ul className="mt-1.5 flex flex-col gap-1">
                  {d.findings.map((f) => (
                    <li key={f.id}>
                      <button type="button" onClick={() => openFinding(f.id)} className="flex items-center gap-2 text-left text-[12.5px] hover:text-aws-link">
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

/* Pivot: open the Events tab filtered on just this value (other filters
   cleared), to see everything else that identity, IP or key did. */
function Pivots({ items, onPivot }) {
  const shown = items.filter(([, , v]) => v);
  return (
    <section aria-labelledby="pivot-h">
      <h3 id="pivot-h" className="text-[11px] font-semibold tracking-[0.07em] text-ink-3 uppercase">
        Pivot
      </h3>
      <p className="mt-0.5 text-[12px] text-ink-3">Open every event with the same value.</p>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {shown.map(([label, k, v, text]) => (
          <button key={k} type="button" onClick={() => onPivot(k, v)} title={`Show all events where ${label.toLowerCase()} is ${v}`} className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-line bg-surface px-2.5 py-1 text-[12px] text-ink-2 transition-colors hover:border-aws-link/50 hover:bg-surface-2 hover:text-ink">
            <Search aria-hidden="true" className="size-3.5 shrink-0 text-ink-3" />
            <span className="shrink-0 text-ink-3">{label}:</span>
            <span className="truncate font-mono text-[11.5px] text-ink">{text ?? v}</span>
          </button>
        ))}
      </div>
    </section>
  );
}

function F({ k, a, children }) {
  return (
    <>
      <dt className="text-ink-3">{k}</dt>
      <dd className="min-w-0 text-ink">{children}</dd>
      <dd className="flex items-start gap-0.5">
        {a?.eq && (
          <button
            type="button"
            onClick={a.eq}
            aria-label={`Filter events: ${k} equals this`}
            title={`Show only events with this ${k.toLowerCase()}`}
            className="grid size-5 place-items-center rounded-[4px] border border-line text-ink-3 hover:border-aws-link hover:text-aws-link"
          >
            <Equal aria-hidden="true" className="size-3" />
          </button>
        )}
        {a?.not && (
          <button
            type="button"
            onClick={a.not}
            aria-label={`Filter events: ${k} is not this`}
            title={`Hide events with this ${k.toLowerCase()}`}
            className="grid size-5 place-items-center rounded-[4px] border border-line text-ink-3 hover:border-aws-link hover:text-aws-link"
          >
            <EqualNot aria-hidden="true" className="size-3" />
          </button>
        )}
      </dd>
    </>
  );
}
