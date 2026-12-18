import { useMemo, useState } from 'react';
import { ArrowLeft, ChevronRight, ShieldCheck } from 'lucide-react';
import { anomalyDimensions, fetchAnomalies, windowRange } from '../../lib/api/genome';
import { severityMeta } from '../../lib/domain';
import { formatDateTime, formatNumber, formatRelative } from '../../lib/format';
import { useQuery } from '../../lib/hooks';
import { Button } from '../../ui/Button';
import { Panel } from '../../ui/Panel';
import { ListSkeleton } from '../../ui/Skeleton';
import { EmptyState, InlineError } from '../../ui/States';
import { SegmentedControl } from '../../ui/Tabs';
import { Tag } from '../../ui/Tag';
import { AnomalyDrawer } from './AnomalyDrawer';
import { AnomalyGroupList, AnomalyOverview, SEVERITY_ORDER, sevKey } from './AnomalyGroups';
import { dimensionLabel } from './meta';

const STATES = [
  { value: 'open', label: 'Open' },
  { value: 'all', label: 'All' },
];

const WINDOW_WORDS = { '24h': '24 hours', '7d': '7 days', '30d': '30 days' };

/** Groups a page of the tab shows unless the reader picks another size. */
export const GROUP_PAGE_SIZE = 25;

/**
 * One page of this identity's departures in a window, from the genome anomaly
 * list (the same API and counts as the genome page's Anomalies tab): every
 * departure type with its first page of groups, or with `dimension` one type
 * and the page asked for. `total` counts every group of the window.
 */
export const fetchIdentityAnomalyGroups = ({ sourceType, identityName, state, window, dimension, groupPage = 1, groupLimit = GROUP_PAGE_SIZE }, signal) =>
  fetchAnomalies(
    { sourceType, identityName, state: state === 'all' ? '' : 'open', dimension, ...windowRange(window), limit: 100, groupPage, groupLimit },
    signal,
  );

/* The worst severity of a type when it is certain: every group of the type is
   on the first page, or one of them is already critical. */
function knownWorst({ rows, total }) {
  const worst = rows.map((row) => sevKey(row.severity)).sort((a, b) => SEVERITY_ORDER.indexOf(a) - SEVERITY_ORDER.indexOf(b))[0];
  if (!worst || worst === 'UNRATED') return '';
  return worst === 'CRITICAL' || rows.length >= total ? worst : '';
}

/** One line per departure type: how many groups, how bad, how recent. */
function DimensionList({ dimensions, onPick }) {
  return (
    <section className="overflow-hidden rounded-[var(--radius-panel)] border border-line bg-surface shadow-[var(--t-shadow-sm)]">
      <ul className="divide-y divide-line" aria-label="Departures by type">
        {dimensions.map((dim) => {
          const worst = knownWorst(dim);
          const latest = dim.rows.reduce((max, row) => (row.last > max.last ? row : max), { last: 0 });
          return (
            <li key={dim.dimension}>
              <button
                type="button"
                onClick={() => onPick(dim.dimension)}
                className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-surface-2 sm:px-5"
              >
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[13px] font-semibold text-ink">{dimensionLabel(dim.dimension)}</span>
                    {worst && (
                      <Tag size="sm" tone={severityMeta(worst).tone} dot>
                        {severityMeta(worst).label}
                      </Tag>
                    )}
                  </span>
                  {latest.detected_at && (
                    <span className="mt-0.5 block text-[11.5px] text-ink-3" title={formatDateTime(latest.detected_at)}>
                      Latest {formatRelative(latest.detected_at)}
                    </span>
                  )}
                </span>
                <span data-numeric="" className="shrink-0 text-[12.5px] text-ink-2">
                  {formatNumber(dim.total)} {dim.total === 1 ? 'group' : 'groups'}
                </span>
                <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-ink-3" />
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/**
 * One identity's departures from its baseline: first one line per departure
 * type (resource pattern, API operation, ...), then, for the type picked, its
 * repeating departures (same observed value), a page at a time. The evidence
 * and verdict open in the drawer on the newest alert of a line.
 *
 * The rows come from GET /genome/anomalies filtered to this identity's genome
 * key. `openQuery` is the page's own open-anomalies read (it also counts the
 * tab), reused here so the tab and its badge never disagree; it also carries
 * each type's first page, so opening a type reads nothing more until the
 * reader pages on.
 */
export function IdentityAnomalies({ sourceType, identityName, window, openQuery }) {
  const [state, setState] = useState('open');
  const [dimension, setDimension] = useState('');
  const [selected, setSelected] = useState(null);
  const [pattern, setPattern] = useState(null);

  const overviewOwn = useQuery(
    (signal) => (state === 'open' ? Promise.resolve(null) : fetchIdentityAnomalyGroups({ sourceType, identityName, state, window }, signal)),
    [state, sourceType, identityName, window],
  );
  const overview = state === 'open' ? openQuery : overviewOwn;
  const data = overview?.data;
  const dimensions = useMemo(() => anomalyDimensions(data?.items), [data]);

  /* Paging starts over for another filter or type. */
  const filter = `${state}|${window}|${sourceType}|${identityName}|${dimension}`;
  const [paging, setPaging] = useState({ filter, page: 1, size: GROUP_PAGE_SIZE });
  const page = paging.filter === filter ? paging.page : 1;
  const size = paging.size;
  const firstPage = page === 1 && size === GROUP_PAGE_SIZE;
  const pageQuery = useQuery(
    (signal) =>
      !dimension || firstPage
        ? Promise.resolve(null)
        : fetchIdentityAnomalyGroups({ sourceType, identityName, state, window, dimension, groupPage: page, groupLimit: size }, signal),
    [dimension, firstPage, state, sourceType, identityName, window, page, size],
  );
  const shown = useMemo(() => {
    if (!dimension) return null;
    const source = firstPage ? dimensions : pageQuery.data ? anomalyDimensions(pageQuery.data.items) : null;
    return source ? (source.find((dim) => dim.dimension === dimension) ?? { dimension, total: 0, rows: [] }) : null;
  }, [dimension, firstPage, dimensions, pageQuery.data]);
  const pageError = dimension && !firstPage && pageQuery.isError && !pageQuery.data;

  /* A verdict can close groups on a refetch: go to the last page that exists. */
  const last = Math.max(1, Math.ceil((shown?.total ?? 0) / size));
  if (shown && page > last) setPaging({ filter, page: last, size });
  const refetch = () => {
    overview?.refetch?.();
    if (dimension && !firstPage) pageQuery.refetch();
  };
  const pick = (next) => {
    setDimension(next);
    setPaging({ filter: `${state}|${window}|${sourceType}|${identityName}|${next}`, page: 1, size });
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-[70ch] text-[12.5px] text-ink-2">
          {dimension
            ? 'Repeats of the same departure are one line. Open one to compare normal with what happened and give a verdict.'
            : 'Departures by type. Open a type to see what was observed, grouped by value.'}
        </p>
        <SegmentedControl label="Which anomalies" options={STATES} value={state} onChange={setState} />
      </div>
      {overview?.isError && !data ? (
        <Panel prominence="quiet">
          <InlineError error={overview.error} onRetry={overview.refetch} />
        </Panel>
      ) : !data ? (
        <Panel prominence="quiet">
          <ListSkeleton rows={3} />
        </Panel>
      ) : (
        <>
          <Panel prominence="quiet" flush className="overflow-hidden">
            <AnomalyOverview severityCounts={data.severityCounts} total={data.total} windowLabel={WINDOW_WORDS[window]} open={state === 'open'} />
          </Panel>
          {dimensions.length === 0 ? (
            <Panel prominence="quiet">
              <EmptyState
                compact
                icon={ShieldCheck}
                title={state === 'open' ? 'No open anomalies' : 'No anomalies recorded'}
                description={
                  state === 'open'
                    ? 'This identity is behaving like its baseline. Choose All to see the ones already reviewed.'
                    : 'Everything this identity did matched its normal behaviour.'
                }
              />
            </Panel>
          ) : !dimension ? (
            <DimensionList dimensions={dimensions} onPick={pick} />
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-3">
                <Button variant="secondary" size="sm" icon={ArrowLeft} onClick={() => pick('')}>
                  All types
                </Button>
                <h3 className="text-[14px] font-semibold text-ink">
                  {dimensionLabel(dimension)}
                  {shown && <span className="ml-2 text-[12.5px] font-normal text-ink-3">{formatNumber(shown.total)} {shown.total === 1 ? 'group' : 'groups'}</span>}
                </h3>
              </div>
              {pageError ? (
                <Panel prominence="quiet">
                  <InlineError error={pageQuery.error} onRetry={pageQuery.refetch} />
                </Panel>
              ) : !shown ? (
                <Panel prominence="quiet">
                  <ListSkeleton rows={3} />
                </Panel>
              ) : (
                <AnomalyGroupList
                  rows={shown.rows}
                  page={page}
                  pageSize={size}
                  total={shown.total}
                  onPageChange={(next) => setPaging({ filter, page: next, size })}
                  onPageSizeChange={(next) => setPaging({ filter, page: 1, size: next })}
                  onOpen={(anomaly, row) => {
                    setSelected(anomaly);
                    setPattern(row);
                  }}
                />
              )}
            </>
          )}
        </>
      )}
      <AnomalyDrawer anomaly={selected} pattern={pattern} onClose={() => setSelected(null)} onReviewed={refetch} />
    </div>
  );
}
