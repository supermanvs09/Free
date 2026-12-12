import { useMemo, useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { anomalyGroupRows, fetchAnomalies, windowRange } from '../../lib/api/genome';
import { useQuery } from '../../lib/hooks';
import { Panel } from '../../ui/Panel';
import { ListSkeleton } from '../../ui/Skeleton';
import { EmptyState, InlineError } from '../../ui/States';
import { SegmentedControl } from '../../ui/Tabs';
import { AnomalyDrawer } from './AnomalyDrawer';
import { AnomalyGroupList, AnomalyOverview } from './AnomalyGroups';

const STATES = [
  { value: 'open', label: 'Open' },
  { value: 'all', label: 'All' },
];

const WINDOW_WORDS = { '24h': '24 hours', '7d': '7 days', '14d': '14 days', '30d': '30 days' };

/** Groups a page of the tab shows unless the reader picks another size. */
export const GROUP_PAGE_SIZE = 25;

/**
 * One page of this identity's departures in a window, worst first, from the
 * genome anomaly list (the same API and counts as the genome page's Anomalies
 * tab). `total` counts every group of the window, not just the page.
 */
export const fetchIdentityAnomalyGroups = ({ sourceType, identityName, state, window, groupPage = 1, groupLimit = GROUP_PAGE_SIZE }, signal) =>
  fetchAnomalies(
    { sourceType, identityName, state: state === 'all' ? '' : 'open', ...windowRange(window), limit: 100, groupPage, groupLimit },
    signal,
  );

/**
 * One identity's departures from its baseline, one line per repeating
 * departure (same type, same observed value), worst first. The evidence and
 * verdict open in the drawer on the newest alert of the line.
 *
 * The rows come from GET /genome/anomalies filtered to this identity's genome
 * key, which the service resolves to the names its alerts are recorded under.
 * `openQuery` is the page's own open-anomalies read of the first page (it
 * also counts the tab), reused here so the tab and its badge never disagree.
 * Other pages, page sizes and All are read a page at a time from the server:
 * a busy identity has lakhs of groups in 30 days.
 */
export function IdentityAnomalies({ sourceType, identityName, window, openQuery }) {
  const [state, setState] = useState('open');
  const [selected, setSelected] = useState(null);
  const [pattern, setPattern] = useState(null);
  /* Paging starts over for another filter. */
  const filter = `${state}|${window}|${sourceType}|${identityName}`;
  const [paging, setPaging] = useState({ filter, page: 1, size: GROUP_PAGE_SIZE });
  const page = paging.filter === filter ? paging.page : 1;
  const size = paging.size;
  const setPage = (next) => setPaging({ filter, page: next, size });
  const reuseOpen = state === 'open' && page === 1 && size === GROUP_PAGE_SIZE;
  const own = useQuery(
    (signal) =>
      reuseOpen ? Promise.resolve(null) : fetchIdentityAnomalyGroups({ sourceType, identityName, state, window, groupPage: page, groupLimit: size }, signal),
    [reuseOpen, state, sourceType, identityName, window, page, size],
  );
  const query = reuseOpen ? openQuery : own;
  const data = query?.data;
  const rows = useMemo(() => anomalyGroupRows(data?.items), [data]);
  /* A verdict can close groups on a refetch: go to the last page that exists. */
  const last = Math.max(1, Math.ceil((data?.total ?? 0) / size));
  if (data && page > last) setPaging({ filter, page: last, size });
  const refetch = () => {
    openQuery?.refetch?.();
    if (!reuseOpen) own.refetch();
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-[70ch] text-[12.5px] text-ink-2">
          Repeats of the same departure are one line. Open one to compare normal with what happened and give a verdict.
        </p>
        <SegmentedControl label="Which anomalies" options={STATES} value={state} onChange={setState} />
      </div>
      {query?.isError && !data ? (
        <Panel prominence="quiet">
          <InlineError error={query.error} onRetry={query.refetch} />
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
          {rows.length === 0 && page === 1 ? (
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
          ) : (
            <AnomalyGroupList
              rows={rows}
              page={page}
              pageSize={size}
              total={data.total}
              onPageChange={setPage}
              onPageSizeChange={(next) => setPaging({ filter, page: 1, size: next })}
              onOpen={(anomaly, row) => {
                setSelected(anomaly);
                setPattern(row);
              }}
            />
          )}
        </>
      )}
      <AnomalyDrawer anomaly={selected} pattern={pattern} onClose={() => setSelected(null)} onReviewed={refetch} />
    </div>
  );
}
