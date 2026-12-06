import { useMemo, useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { fetchIdentityAnomalies, windowRange } from '../../lib/api/genome';
import { formatNumber } from '../../lib/format';
import { useQuery } from '../../lib/hooks';
import { Panel } from '../../ui/Panel';
import { ListSkeleton } from '../../ui/Skeleton';
import { EmptyState, InlineError } from '../../ui/States';
import { Button } from '../../ui/Button';
import { SegmentedControl } from '../../ui/Tabs';
import { AnomalyDrawer } from './AnomalyDrawer';
import { AnomalyPatterns } from './AnomalyGroups';

const STATES = [
  { value: 'open', label: 'Open' },
  { value: 'all', label: 'All' },
];

/**
 * One identity's departures from its baseline, folded into repeating
 * patterns (same departure, numbers aside) so hundreds of near-identical
 * anomalies read as one line each. The evidence and verdict open in the drawer.
 *
 * The rows are this identity's own anomalies from the per-identity endpoint,
 * which resolves the identity from its genome key (source_type + identity_name)
 * and maps it to the names its alerts are recorded under. Scoped to `window`.
 */
export function IdentityAnomalies({ sourceType, identityName, window }) {
  const [state, setState] = useState('open');
  const [selected, setSelected] = useState(null);
  const [pattern, setPattern] = useState(null);
  const query = useQuery(
    (signal) => fetchIdentityAnomalies({ sourceType, identityName, state: state === 'all' ? '' : 'open', ...windowRange(window) }, signal),
    [state, sourceType, identityName, window],
  );
  /* `total` counts anomalies (distinct departures), the rows are their events,
     a page at a time (newest first): older events load on demand, so the
     patterns and their repeat counts are only complete once no cursor is left. */
  const key = `${state}|${sourceType}|${identityName}|${window}`;
  const [older, setOlder] = useState({ key: '', items: [], cursor: null, loading: false, error: null });
  const more = older.key === key ? older : null;
  const items = useMemo(() => [...(query.data?.items ?? []), ...(more?.items ?? [])], [query.data, more]);
  const cursor = more ? more.cursor : (query.data?.nextCursor ?? null);
  const total = query.data?.total ?? 0;
  const loadOlder = async () => {
    setOlder({ key, items: more?.items ?? [], cursor, loading: true, error: null });
    try {
      const page = await fetchIdentityAnomalies({ sourceType, identityName, state: state === 'all' ? '' : 'open', ...windowRange(window), cursor });
      setOlder((cur) => (cur.key === key ? { key, items: [...cur.items, ...page.items], cursor: page.nextCursor, loading: false, error: null } : cur));
    } catch (error) {
      setOlder((cur) => (cur.key === key ? { ...cur, loading: false, error } : cur));
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-[12.5px] text-ink-2">
          {query.data ? (
            <>
              <span className="font-semibold text-ink" data-numeric="">
                {formatNumber(total)}
              </span>{' '}
              {state === 'open' ? 'open' : ''} {total === 1 ? 'anomaly' : 'anomalies'}
              {cursor ? `; the lines below are from the newest ${formatNumber(items.length)} events only` : ''}. Repeats of the same departure are folded
              into one line; open one to compare normal with what happened and give a verdict.
            </>
          ) : (
            'Repeats of the same departure are folded into one line. Open one to compare normal with what happened, and give a verdict.'
          )}
        </p>
        <SegmentedControl label="Which anomalies" options={STATES} value={state} onChange={setState} />
      </div>
      {query.isError && !query.data ? (
        <Panel prominence="quiet">
          <InlineError error={query.error} onRetry={query.refetch} />
        </Panel>
      ) : !query.data ? (
        <Panel prominence="quiet">
          <ListSkeleton rows={3} />
        </Panel>
      ) : items.length === 0 ? (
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
        <>
          <AnomalyPatterns
            items={items}
            onOpen={(item, pattern) => {
              setSelected(item);
              setPattern(pattern ?? null);
            }}
          />
          {more?.error && <InlineError error={more.error} onRetry={loadOlder} />}
          {cursor && (
            <Button variant="secondary" size="sm" className="self-center" onClick={loadOlder} loading={more?.loading}>
              Load older events
            </Button>
          )}
        </>
      )}
      <AnomalyDrawer anomaly={selected} pattern={pattern} onClose={() => setSelected(null)} onReviewed={query.refetch} />
    </div>
  );
}
