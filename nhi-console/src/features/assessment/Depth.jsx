import { Fragment } from 'react';
import { Link } from 'react-router-dom';
import { ShieldCheck } from 'lucide-react';
import { PanelHeader } from '../../ui/Panel';
import { cn } from '../../ui/cn';


/* How far attackers got, per account. Each stage says in words what
   happened there and which attacks got there; accounts with no attacker
   activity are named once underneath instead of as empty rows. */
const REACH = {
  succeeded: {
    label: 'Got through',
    cls: 'bg-critical-soft/80 text-critical',
    bar: 'bg-critical',
  },
  partial: {
    label: 'Partly blocked',
    cls: 'bg-high-soft/80 text-high',
    bar: 'bg-high',
  },
  blocked: { label: 'Blocked', cls: 'bg-low-soft/80 text-low', bar: 'bg-low' },
  unknown: {
    label: "Can't tell",
    cls: 'bg-medium-soft/80 text-medium',
    bar: 'bg-medium',
  },
  exposed: {
    label: 'Exposed',
    cls: 'bg-high-soft/80 text-high',
    bar: 'bg-high',
  },
};
export function DepthMatrix({ o }) {
  const hit = o.matrix.filter((r) => Object.values(r.cells).some(Boolean));
  const quiet = o.matrix.filter((r) => !Object.values(r.cells).some(Boolean));
  const breached = (r) => o.depth.some((d) => ['succeeded', 'partial'].includes(r.cells[d.key]?.outcome));
  const quietLogs = quiet.length ? [...new Set(quiet.flatMap((r) => r.logs.map((x) => x.name)))] : [];
  return (
    <section aria-label="How far they got">
      <PanelHeader title="How far they got" subtitle="What the logs prove attackers did in each account, by stage. Stages are not a sequence, and “Not seen” means not in the logs provided, not ruled out." />
      <div className="mt-4 overflow-x-auto">
        <table className="w-full min-w-[900px] table-fixed border-separate border-spacing-x-1 border-spacing-y-1.5 text-[12px]">
          <colgroup>
            <col className="w-[150px]" />
            {o.depth.map((d) => (
              <col key={d.key} />
            ))}
          </colgroup>
          <thead>
            <tr>
              <th scope="col" className="pb-1 text-left text-[11px] font-medium text-ink-3">
                Account
              </th>
              {o.depth.map((d) => (
                <th key={d.key} scope="col" className="pb-1 text-left align-bottom text-[11px] leading-tight font-medium text-ink-3">
                  {d.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {hit.map((row) => {
              const hitIt = breached(row);
              return (
                <Fragment key={row.account.id}>
                  <tr>
                    <th scope="row" className="pr-2 text-left align-top font-normal">
                      <span className="block pt-1.5 text-[12.5px] font-semibold text-ink">{row.account.name}</span>
                      <span className={cn('block text-[11.5px]', hitIt ? 'text-critical' : 'text-low')}>{hitIt ? 'Breached' : 'Only blocked attempts'}</span>
                    </th>
                    {o.depth.map((d) => {
                      const c = row.cells[d.key];
                      if (!c) {
                        return (
                          <td key={d.key} className="h-px align-top">
                            <span className="flex h-full min-h-[52px] items-center rounded-[8px] bg-surface-2/50 px-2.5 text-[11.5px] text-ink-3/70">Not seen</span>
                          </td>
                        );
                      }
                      const m = REACH[c.outcome] ?? REACH.unknown;
                      return (
                        <td key={d.key} className="h-px align-top">
                          <div className={cn('h-full min-h-[52px] rounded-[8px] px-2.5 py-2', m.cls)} title={c.attacks.map((x) => `${x.id}: ${x.step} (${(REACH[x.outcome] ?? REACH.unknown).label})`).join('\n')}>
                            <span className="block text-[12px] font-semibold">{m.label}</span>
                            <span className="mt-0.5 flex flex-wrap gap-x-1.5 gap-y-0">
                              {c.attacks.map((x) => (
                                <Link
                                  key={x.id}
                                  to={`/assessment/attacks/${x.id}`}
                                  className={cn('font-mono text-[10.5px] tracking-tight hover:underline', x.outcome === c.outcome ? 'opacity-90' : 'text-ink-3')}
                                  aria-label={`${row.account.name}, ${d.label}: ${x.id} ${(REACH[x.outcome] ?? REACH.unknown).label}`}
                                >
                                  {x.id}
                                </Link>
                              ))}
                            </span>
                          </div>
                        </td>
                      );
                    })}
                  </tr>
                  {row.blind.length > 0 && (
                    <tr>
                      <td />
                      <td colSpan={o.depth.length} className="pb-2 text-[11.5px] text-ink-3">
                        Not in the logs for {row.account.name}: {row.blind.join(', ')}
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-x-6 gap-y-2 text-[11.5px] text-ink-3">
        <span className="flex flex-wrap gap-x-3.5 gap-y-1">
          {['succeeded', 'partial', 'blocked', 'unknown'].map((k) => (
            <span key={k} className="flex items-center gap-1.5">
              <span aria-hidden="true" className={cn('size-2 rounded-[2px]', REACH[k].bar)} /> {REACH[k].label}
            </span>
          ))}
        </span>
        {quiet.length > 0 && (
          <span className="flex items-center gap-1.5">
            <ShieldCheck aria-hidden="true" className="size-3.5 shrink-0 text-low" />
            No attacker activity seen in {quiet.map((r) => r.account.name).join(' or ')}; only {quietLogs.join(' and ')} were provided for {quiet.length === 1 ? 'it' : 'them'}.
          </span>
        )}
      </div>
    </section>
  );
}
