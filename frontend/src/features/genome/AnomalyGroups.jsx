import { useMemo } from 'react';
import { Layers, Repeat2 } from 'lucide-react';
import { severityMeta } from '../../lib/domain';
import { formatDateTime, formatNumber, formatRelative } from '../../lib/format';
import { Button } from '../../ui/Button';
import { Tag } from '../../ui/Tag';
import { TONE_BG, cn } from '../../ui/cn';
import { dimensionLabel } from './meta';

const SEVERITY_ORDER = ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW', 'UNRATED'];
const DAY_MS = 86400000;
const SPARK_DAYS = 14;

const sevKey = (item) => {
  const s = String(item.severity ?? '').toUpperCase();
  return SEVERITY_ORDER.includes(s) ? s : 'UNRATED';
};

const numbersIn = (text) => (String(text ?? '').match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number);

/* "640 was observed outside the stored baseline" and "641 was observed…"
   are the same departure repeating: the numbers are the measurement, the
   rest is the pattern. */
const patternText = (text) => String(text ?? '').replace(/-?\d+(?:\.\d+)?/g, '#');

/**
 * Anomalies folded twice: by identity, then by repeating pattern (same
 * departure type, same wording apart from the numbers). A volume rule that
 * raises one anomaly per period as a count climbs reads as one line with how
 * often it fired and the range it climbed through, instead of hundreds of
 * near-identical rows.
 */
export function groupAnomalies(items) {
  const identities = new Map();
  for (const item of items) {
    const idKey = `${item.identity?.source_type}|${item.identity?.identity_name}`;
    let group = identities.get(idKey);
    if (!group) {
      group = { key: idKey, identity: item.identity, items: [], patterns: new Map(), sev: {}, last: 0, open: 0 };
      identities.set(idKey, group);
    }
    group.items.push(item);
    const sev = sevKey(item);
    group.sev[sev] = (group.sev[sev] ?? 0) + 1;
    const at = new Date(item.detected_at).getTime() || 0;
    group.last = Math.max(group.last, at);
    if (String(item.state).toLowerCase() === 'open') group.open += 1;

    const pKey = `${item.dimension}|${patternText(item.what_changed)}`;
    let pattern = group.patterns.get(pKey);
    if (!pattern) {
      pattern = { key: pKey, dimension: item.dimension, text: item.what_changed, items: [], min: null, max: null, first: at, last: at, worst: 'UNRATED' };
      group.patterns.set(pKey, pattern);
    }
    pattern.items.push(item);
    for (const n of numbersIn(item.what_changed)) {
      pattern.min = pattern.min === null ? n : Math.min(pattern.min, n);
      pattern.max = pattern.max === null ? n : Math.max(pattern.max, n);
    }
    if (at >= pattern.last) {
      pattern.last = at;
      pattern.text = item.what_changed; // the newest wording stands for the pattern
    }
    pattern.first = Math.min(pattern.first, at);
    if (SEVERITY_ORDER.indexOf(sev) < SEVERITY_ORDER.indexOf(pattern.worst)) pattern.worst = sev;
  }
  const rank = (g) => SEVERITY_ORDER.map((s) => g.sev[s] ?? 0);
  return [...identities.values()]
    .map((g) => ({
      ...g,
      patterns: [...g.patterns.values()].sort(
        (a, b) => SEVERITY_ORDER.indexOf(a.worst) - SEVERITY_ORDER.indexOf(b.worst) || b.items.length - a.items.length || b.last - a.last,
      ),
    }))
    .sort((a, b) => {
      const ra = rank(a);
      const rb = rank(b);
      for (let i = 0; i < ra.length - 1; i += 1) if (ra[i] !== rb[i]) return rb[i] - ra[i];
      return b.items.length - a.items.length || b.last - a.last;
    });
}

/** Anomalies per day over the last two weeks, as a small bar sparkline. */
export function Spark({ items, className }) {
  const bars = useMemo(() => {
    const end = Math.floor(Date.now() / DAY_MS);
    const counts = new Array(SPARK_DAYS).fill(0);
    for (const item of items) {
      const day = Math.floor(new Date(item.detected_at).getTime() / DAY_MS);
      const index = SPARK_DAYS - 1 - (end - day);
      if (index >= 0 && index < SPARK_DAYS) counts[index] += 1;
    }
    const max = Math.max(1, ...counts);
    return counts.map((count) => ({ count, h: count === 0 ? 2 : 4 + Math.round((count / max) * 20) }));
  }, [items]);
  return (
    <span className={cn('flex h-6 items-end gap-[2px]', className)} aria-label={`Raised per day over the last ${SPARK_DAYS} days`} role="img">
      {bars.map((bar, index) => (
        <span
          key={index}
          title={`${formatNumber(bar.count)} on day ${index + 1} of ${SPARK_DAYS}`}
          className={cn('w-[4px] rounded-full', bar.count ? 'bg-ink-3/60' : 'bg-line')}
          style={{ height: bar.h }}
        />
      ))}
    </span>
  );
}

function rangeText(pattern) {
  if (pattern.min === null || pattern.min === pattern.max) return null;
  return `${formatNumber(pattern.min)} → ${formatNumber(pattern.max)}`;
}

/* The service's per-severity group counts, mapped onto the display order.
   Pending and unknown fold into UNRATED, as the rows do. */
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
 * The first read of the tab: how much is waiting, how much of it is serious,
 * and where it concentrates. The numbers are the service's own (severity_counts
 * over the whole filtered result), not a client-side scan - so they are right
 * however many pages there are. One number, one sentence, one bar.
 */
export function AnomalyOverview({ severityCounts, total, totalIdentities, onSeverity, activeSeverity = '', windowLabel }) {
  const sev = useMemo(() => severityStats(severityCounts), [severityCounts]);
  const shown = Number.isFinite(total) ? total : 0;
  /* "Critical or high" unless filtered to one of them: then the line names
     only that severity, so it never says more than the filter. */
  const picked = ['CRITICAL', 'HIGH'].includes(activeSeverity) ? [activeSeverity] : ['CRITICAL', 'HIGH'];
  const severe = picked.reduce((sum, s) => sum + (sev[s] ?? 0), 0);
  const severeLabel = picked.length === 1 ? severityMeta(picked[0]).label.toLowerCase() : 'critical or high';
  return (
    <section aria-label="Anomaly summary" className="border-b border-line">
      <div className="px-5 pt-6 pb-5 sm:px-6">
        <div className="flex min-w-0 flex-col">
          <p className="text-[11px] font-semibold tracking-[0.14em] text-ink-3 uppercase">
            Waiting for review{windowLabel ? ` · last ${windowLabel}` : ''}
          </p>
          <p className="mt-2 flex items-baseline gap-2.5">
            <span data-numeric="" className="font-display text-[48px] leading-none font-bold tracking-tight text-ink">
              {formatNumber(shown)}
            </span>
            <span className="text-[14px] text-ink-2">{shown === 1 ? 'departure' : 'departures'}</span>
          </p>
          <p className="mt-3 max-w-[48ch] text-[13.5px] leading-relaxed text-ink-2">
            {severe > 0 ? (
              <>
                <span className="font-semibold text-critical" data-numeric="">
                  {formatNumber(severe)} {severeLabel}
                </span>{' '}
                - start there.{' '}
              </>
            ) : (
              `Nothing ${severeLabel}. `
            )}
            {Number.isFinite(totalIdentities) && totalIdentities > 0 && (
              <>
                Across <span data-numeric="">{formatNumber(totalIdentities)}</span> {totalIdentities === 1 ? 'identity' : 'identities'}.
              </>
            )}
          </p>

          <div className="mt-auto max-w-[560px] pt-5">
            <span className="flex h-[6px] w-full gap-[3px]" aria-hidden="true">
              {SEVERITY_ORDER.map((s) =>
                sev[s] ? (
                  <span
                    key={s}
                    className={cn('h-full rounded-full', s === 'UNRATED' ? 'bg-neutral' : TONE_BG[severityMeta(s).tone], 'opacity-90')}
                    style={{ flexGrow: sev[s], flexBasis: 0 }}
                  />
                ) : null,
              )}
            </span>
            <span className="mt-2.5 flex flex-wrap gap-1.5">
              {SEVERITY_ORDER.filter((s) => s !== 'UNRATED' && sev[s]).map((s) => {
                const active = activeSeverity === s;
                return (
                  <button
                    key={s}
                    type="button"
                    onClick={() => onSeverity?.(active ? '' : s)}
                    aria-pressed={active}
                    className={cn(
                      'flex items-center gap-1.5 rounded-full border px-2 py-[3px] text-[11.5px] transition-colors',
                      active ? 'border-ink bg-ink text-surface' : 'border-line text-ink-2 hover:border-line-strong hover:bg-surface-2',
                    )}
                  >
                    <span className={cn('size-1.5 rounded-full', TONE_BG[severityMeta(s).tone])} />
                    {severityMeta(s).label}
                    <span data-numeric="" className={cn('font-semibold', active ? 'text-surface' : 'text-ink')}>
                      {formatNumber(sev[s])}
                    </span>
                  </button>
                );
              })}
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}

function PatternRow({ pattern, onOpen }) {
  const count = pattern.items.length;
  const latest = pattern.items.reduce((a, b) => (new Date(b.detected_at) > new Date(a.detected_at) ? b : a));
  const meta = severityMeta(pattern.worst === 'UNRATED' ? '' : pattern.worst);
  const range = rangeText(pattern);
  return (
    <li className="grid gap-3 px-4 py-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center sm:px-5">
      <button type="button" onClick={() => onOpen(latest, pattern)} className="group flex min-w-0 items-start gap-3 text-left">
        <span
          className={cn(
            'mt-0.5 grid size-8 shrink-0 place-items-center rounded-[9px] border',
            count > 1 ? 'border-brand/25 bg-info-soft text-brand' : 'border-line bg-surface-2 text-ink-3',
          )}
        >
          {count > 1 ? <Repeat2 aria-hidden="true" className="size-4" /> : <Layers aria-hidden="true" className="size-4" />}
        </span>
        <span className="min-w-0">
          <span className="flex flex-wrap items-center gap-1.5">
            <span className="text-[13px] font-semibold text-ink group-hover:text-brand">{dimensionLabel(pattern.dimension)}</span>
            {pattern.worst !== 'UNRATED' && (
              <Tag size="sm" tone={meta.tone} dot>
                {meta.label}
              </Tag>
            )}
            {count > 1 && (
              <span data-numeric="" className="rounded-full bg-surface-3 px-2 py-0.5 text-[11px] font-semibold text-ink-2">
                ×{formatNumber(count)}
              </span>
            )}
          </span>
          <span className="mt-0.5 block truncate text-[12.5px] text-ink-2" title={pattern.text}>
            {count > 1 && range ? `Repeating as the measure moved ${range}` : pattern.text}
          </span>
          <span className="mt-0.5 block text-[11.5px] text-ink-3">
            {count > 1 ? (
              <>
                First {formatRelative(new Date(pattern.first).toISOString())} · latest{' '}
                <span title={formatDateTime(latest.detected_at)}>{formatRelative(latest.detected_at)}</span>
              </>
            ) : (
              <span title={formatDateTime(latest.detected_at)}>Detected {formatRelative(latest.detected_at)}</span>
            )}
          </span>
        </span>
      </button>
      <span className="flex items-center gap-3 sm:justify-end">
        {count > 1 && <Spark items={pattern.items} />}
        <Button size="sm" variant="secondary" onClick={() => onOpen(latest, pattern)}>
          {count > 1 ? 'Review latest' : 'Review'}
        </Button>
      </span>
    </li>
  );
}

/** One identity's anomalies as repeating patterns (the identity page's tab). */
export function AnomalyPatterns({ items, onOpen }) {
  const patterns = useMemo(() => groupAnomalies(items)[0]?.patterns ?? [], [items]);
  return (
    <ul className="divide-y divide-line overflow-hidden rounded-[var(--radius-panel)] border border-line bg-surface shadow-[var(--t-shadow-sm)]">
        {patterns.map((pattern) => (
          <PatternRow key={pattern.key} pattern={pattern} onOpen={onOpen} />
        ))}
      </ul>
  );
}
