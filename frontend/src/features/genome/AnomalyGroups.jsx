import { useMemo, useState } from 'react';
import { Layers, Repeat2 } from 'lucide-react';
import { severityMeta } from '../../lib/domain';
import { formatDateTime, formatNumber, formatRelative } from '../../lib/format';
import { Button } from '../../ui/Button';
import { Pagination } from '../../ui/Pagination';
import { Tag } from '../../ui/Tag';
import { TONE_BG, cn } from '../../ui/cn';
import { dimensionLabel } from './meta';

export const SEVERITY_ORDER = ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW', 'UNRATED'];

export const sevKey = (severity) => {
  const s = String(severity ?? '').toUpperCase();
  return SEVERITY_ORDER.includes(s) ? s : 'UNRATED';
};

/** "99+" when the service capped the count, the number otherwise. */
export const countText = (row) => (row.capped ? '99+' : formatNumber(row.count));

/* What the identity did that departed, from the group's observed value:
   text as is, a number formatted, an object as "key: value" pairs. */
export function observedText(value) {
  if (value === null || value === undefined || value === '') return '';
  if (typeof value === 'number') return formatNumber(value);
  if (typeof value !== 'object') return String(value);
  if (Array.isArray(value)) return value.map(observedText).filter(Boolean).join(', ');
  return Object.entries(value)
    .map(([key, v]) => `${key.replaceAll('_', ' ')}: ${observedText(v)}`)
    .join(' · ');
}

/* The drawer's anomaly: the group's newest alert. Its own detail and evidence
   are loaded by id; these fields only fill the header until they arrive. */
export const drawerAnomaly = (row) => ({
  id: row.id,
  identity: row.identity,
  state: row.state,
  severity: row.severity,
  dimension: row.dimension,
  detected_at: row.detected_at,
  what_changed: observedText(row.observed) ? `Observed ${observedText(row.observed)}` : '',
});

/* The service's per-severity group counts in display order. Pending and
   unknown are one "Not rated" bucket, so the buckets add up to the total. */
function severityStats(severityCounts) {
  const c = severityCounts ?? {};
  return {
    CRITICAL: Number(c.critical) || 0,
    HIGH: Number(c.high) || 0,
    MEDIUM: Number(c.medium) || 0,
    LOW: Number(c.low) || 0,
    UNRATED: (Number(c.pending) || 0) + (Number(c.unknown) || 0),
  };
}

/**
 * The first read of an anomalies tab: how many departures, how many are
 * serious, and the split by severity. Every number is the service's own
 * (severity_counts over the whole filtered result, not this page), and the
 * five severity figures add up to the headline when no severity is picked.
 * onSeverity makes the severity figures filter buttons.
 */
export function AnomalyOverview({ severityCounts, total, totalIdentities, onSeverity, activeSeverity = '', windowLabel, open = true }) {
  const sev = useMemo(() => severityStats(severityCounts), [severityCounts]);
  const all = SEVERITY_ORDER.reduce((sum, s) => sum + sev[s], 0);
  const shown = activeSeverity ? (Number.isFinite(total) ? total : 0) : all;
  const severe = sev.CRITICAL + sev.HIGH;
  return (
    <section aria-label="Anomaly summary" className="border-b border-line px-5 pt-6 pb-5 sm:px-6">
      <p className="text-[11px] font-semibold tracking-[0.14em] text-ink-3 uppercase">
        {open ? 'Waiting for review' : 'All departures'}
        {windowLabel ? ` · last ${windowLabel}` : ''}
      </p>
      <p className="mt-2 flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
        <span data-numeric="" className="font-display text-[44px] leading-none font-bold tracking-tight text-ink">
          {formatNumber(shown)}
        </span>
        <span className="text-[14px] text-ink-2">
          {activeSeverity ? `${severityMeta(activeSeverity).label.toLowerCase()} ` : ''}
          {shown === 1 ? 'departure' : 'departures'}
          {activeSeverity ? ` of ${formatNumber(all)}` : ''}
        </span>
      </p>
      <p className="mt-2 max-w-[60ch] text-[13px] leading-relaxed text-ink-2">
        {severe > 0 ? (
          <>
            <span className="font-semibold text-critical" data-numeric="">
              {formatNumber(severe)} critical or high
            </span>{' '}
            - start there.{' '}
          </>
        ) : (
          'Nothing critical or high. '
        )}
        {Number.isFinite(totalIdentities) && totalIdentities > 0 && (
          <>
            Across <span data-numeric="">{formatNumber(totalIdentities)}</span> {totalIdentities === 1 ? 'identity' : 'identities'}.{' '}
          </>
        )}
        <span className="text-ink-3">Repeats of the same departure count once.</span>
      </p>

      <ul className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-5" aria-label="Departures by severity">
        {SEVERITY_ORDER.map((s) => {
          const meta = s === 'UNRATED' ? { label: 'Not rated', tone: 'neutral' } : severityMeta(s);
          const count = sev[s];
          const share = all ? (count / all) * 100 : 0;
          const active = activeSeverity === s;
          const canFilter = Boolean(onSeverity) && s !== 'UNRATED' && (count > 0 || active);
          const body = (
            <>
              <span className="flex items-center gap-1.5 text-[11.5px] text-ink-2">
                <span className={cn('size-2 rounded-full', s === 'UNRATED' ? 'bg-ink-3/50' : TONE_BG[meta.tone])} aria-hidden="true" />
                {meta.label}
              </span>
              <span data-numeric="" className={cn('mt-1 block text-[20px] leading-none font-semibold', count ? 'text-ink' : 'text-ink-3')}>
                {formatNumber(count)}
              </span>
              <span className="mt-2 block h-1 overflow-hidden rounded-full bg-track" aria-hidden="true">
                <span
                  className={cn('block h-full rounded-full', s === 'UNRATED' ? 'bg-ink-3/50' : TONE_BG[meta.tone])}
                  style={{ width: `${share}%` }}
                />
              </span>
            </>
          );
          const box = cn(
            'block w-full rounded-[10px] border px-3 py-2.5 text-left transition-colors',
            active ? 'border-ink bg-surface-2' : 'border-line',
            !count && !active && 'opacity-60',
          );
          return (
            <li key={s}>
              {canFilter ? (
                <button
                  type="button"
                  onClick={() => onSeverity(active ? '' : s)}
                  aria-pressed={active}
                  title={active ? 'Show every severity' : `Show only ${meta.label.toLowerCase()}`}
                  className={cn(box, 'hover:border-line-strong hover:bg-surface-2')}
                >
                  {body}
                </button>
              ) : (
                <div className={box}>{body}</div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** One repeating departure: what departed, how often, when, and Review. */
export function GroupRow({ row, onOpen }) {
  const sev = sevKey(row.severity);
  const meta = severityMeta(sev === 'UNRATED' ? '' : sev);
  const repeats = row.count > 1;
  const observed = observedText(row.observed);
  return (
    <li className="grid gap-3 px-4 py-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center sm:px-5">
      <div className="flex min-w-0 items-start gap-3">
        <span
          className={cn(
            'mt-0.5 grid size-8 shrink-0 place-items-center rounded-[9px] border',
            repeats ? 'border-brand/25 bg-info-soft text-brand' : 'border-line bg-surface-2 text-ink-3',
          )}
        >
          {repeats ? <Repeat2 aria-hidden="true" className="size-4" /> : <Layers aria-hidden="true" className="size-4" />}
        </span>
        <span className="min-w-0">
          <span className="flex flex-wrap items-center gap-1.5">
            <span className="text-[13px] font-semibold text-ink">{dimensionLabel(row.dimension)}</span>
            {sev !== 'UNRATED' && (
              <Tag size="sm" tone={meta.tone} dot>
                {meta.label}
              </Tag>
            )}
            {repeats && (
              <span data-numeric="" className="rounded-full bg-surface-3 px-2 py-0.5 text-[11px] font-semibold text-ink-2">
                ×{countText(row)}
              </span>
            )}
            {String(row.state).toLowerCase() !== 'open' && (
              <Tag size="sm" tone="neutral">
                {String(row.state).toLowerCase()}
              </Tag>
            )}
          </span>
          {observed && (
            <span className="mt-0.5 block truncate text-[12.5px] text-ink-2" title={observed}>
              Observed {observed}
            </span>
          )}
          <span className="mt-0.5 block text-[11.5px] text-ink-3">
            {repeats && row.first && row.first < row.last ? (
              <>
                First {formatRelative(new Date(row.first).toISOString())} · latest{' '}
                <span title={formatDateTime(row.detected_at)}>{formatRelative(row.detected_at)}</span>
              </>
            ) : (
              <span title={formatDateTime(row.detected_at)}>Detected {formatRelative(row.detected_at)}</span>
            )}
          </span>
        </span>
      </div>
      <span className="flex items-center sm:justify-end">
        <Button size="sm" variant="secondary" onClick={() => onOpen(drawerAnomaly(row), row)} disabled={!row.id} title={row.id ? undefined : 'The service did not name this anomaly'}>
          Review
        </Button>
      </span>
    </li>
  );
}

/** Rows worst severity first, then most recent. */
export const byPriority = (a, b) => SEVERITY_ORDER.indexOf(sevKey(a.severity)) - SEVERITY_ORDER.indexOf(sevKey(b.severity)) || b.last - a.last;

/**
 * One identity's departures as repeating groups (the identity page's tab),
 * worst first, a page at a time: a 30-day window can hold hundreds of groups.
 * Remount it (key) to go back to page 1 when the rows are for another filter.
 */
export function AnomalyGroupList({ rows, onOpen }) {
  const sorted = useMemo(() => [...rows].sort(byPriority), [rows]);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  /* A verdict can close groups on a refetch; stay on the last page that exists. */
  const current = Math.min(page, Math.max(1, Math.ceil(sorted.length / pageSize)));
  const shown = sorted.slice((current - 1) * pageSize, current * pageSize);
  return (
    <section className="overflow-hidden rounded-[var(--radius-panel)] border border-line bg-surface shadow-[var(--t-shadow-sm)]">
      <ul className="divide-y divide-line">
        {shown.map((row) => (
          <GroupRow key={row.key} row={row} onOpen={onOpen} />
        ))}
      </ul>
      <Pagination
        page={current}
        pageSize={pageSize}
        total={sorted.length}
        unit="anomaly groups"
        onPageChange={setPage}
        onPageSizeChange={(size) => {
          setPageSize(size);
          setPage(1);
        }}
      />
    </section>
  );
}
