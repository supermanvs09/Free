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

/** This identity's departures in a window, from the genome anomaly list (the same API and counts as the Anomalies tab of the genome page). */
export const fetchIdentityAnomalyGroups = ({ sourceType, identityName, state, window }, signal) =>
  fetchAnomalies({ sourceType, identityName, state: state === 'all' ? '' : 'open', ...windowRange(window), limit: 100 }, signal);

/**
 * One identity's departures from its baseline, one line per repeating
 * departure (same type, same observed value), worst first. The evidence and
 * verdict open in the drawer on the newest alert of the line.
 *
 * The rows come from GET /genome/anomalies filtered to this identity's genome
 * key, which the service resolves to the names its alerts are recorded under.
 * `openQuery` is the page's own open-anomalies read (it also counts the tab),
 * reused here so the tab and its badge never disagree.
 */
export function IdentityAnomalies({ sourceType, identityName, window, openQuery }) {
  const [state, setState] = useState('open');
  const [selected, setSelected] = useState(null);
  const [pattern, setPattern] = useState(null);
  const all = useQuery(
    (signal) => (state === 'all' ? fetchIdentityAnomalyGroups({ sourceType, identityName, state, window }, signal) : Promise.resolve(null)),
    [state, sourceType, identityName, window],
  );
  const query = state === 'all' ? all : openQuery;
  const data = query?.data;
  const rows = useMemo(() => anomalyGroupRows(data?.items), [data]);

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
          {rows.length === 0 ? (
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
              key={`${state}|${window}|${sourceType}|${identityName}`}
              rows={rows}
              onOpen={(anomaly, row) => {
                setSelected(anomaly);
                setPattern(row);
              }}
            />
          )}
        </>
      )}
      <AnomalyDrawer anomaly={selected} pattern={pattern} onClose={() => setSelected(null)} onReviewed={query?.refetch} />
    </div>
  );
}
