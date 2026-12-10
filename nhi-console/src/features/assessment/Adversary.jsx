import { Link } from 'react-router-dom';
import { Filter } from 'lucide-react';
import { fetchAdversary } from '../../lib/api/assessment';
import { useQuery } from '../../lib/hooks';
import { formatNumber } from '../../lib/format';
import { Button } from '../../ui/Button';
import { CopyButton } from '../../ui/Copyable';
import { Panel } from '../../ui/Panel';
import { ListSkeleton } from '../../ui/Skeleton';
import { ErrorState } from '../../ui/States';
import { duration, utc } from './parts';

/* Who attacked: each address, what it used, its tooling, and what it left. */
export function Adversary({ onEvidence }) {
  const q = useQuery((signal) => fetchAdversary(signal), []);
  if (q.isError && !q.data) return <ErrorState error={q.error} onRetry={q.refetch} />;
  if (!q.data) return <ListSkeleton rows={6} />;
  const { actors, artefacts } = q.data;
  return (
    <div className="flex flex-col gap-4">
      <Panel flush className="overflow-hidden">
        <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-line px-5 py-3">
          <h2 className="text-[14px] font-semibold text-ink">Attacker addresses</h2>
          <span className="text-[12px] text-ink-3">Block these at the edge and search your other logs for them.</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1040px] text-left text-[12.5px]">
            <thead className="text-[11px] text-ink-3">
              <tr className="border-b border-line">
                <th className="px-5 py-2 font-medium">Address</th>
                <th className="px-3 py-2 font-medium">Attack</th>
                <th className="px-3 py-2 font-medium">Used</th>
                <th className="px-3 py-2 font-medium">Tooling</th>
                <th className="px-3 py-2 text-right font-medium">Records</th>
                <th className="px-3 py-2 font-medium">Active</th>
                <th className="px-5 py-2" />
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {actors.map((x) => (
                <tr key={x.ip} data-scene="actor" className="align-top">
                  <td className="px-5 py-3">
                    <span className="flex items-center gap-1">
                      <span className="font-mono text-ink">{x.ip}</span>
                      <CopyButton value={x.ip} label={`Copy ${x.ip}`} size="sm" />
                    </span>
                    <span className="block text-[12px] text-ink-2">
                      {x.kind}, {x.country}
                    </span>
                    <span className="block max-w-[260px] text-[11.5px] text-ink-3">{x.reputation}</span>
                  </td>
                  <td className="max-w-[220px] px-3 py-3">
                    {x.attacks.map((a) => (
                      <Link key={a.id} to={`/assessment/attacks/${a.id}`} className="block text-ink hover:text-brand">
                        {a.title}
                        <span className="block font-mono text-[11.5px] text-ink-3">{a.id}</span>
                      </Link>
                    ))}
                  </td>
                  <td className="max-w-[240px] px-3 py-3">
                    {x.principals.map((p) => (
                      <span key={p} className="block truncate font-mono text-[12px] text-ink-2" title={p}>
                        {p}
                      </span>
                    ))}
                    {x.credentials.map((c) => (
                      <span key={c} className="block truncate font-mono text-[11.5px] text-ink-3">
                        {c}
                      </span>
                    ))}
                  </td>
                  <td className="px-3 py-3 text-ink-2">
                    {x.tools.map((t) => (
                      <span key={t} className="block">
                        {t}
                      </span>
                    ))}
                    <span className="block text-[11.5px] text-ink-3">{[x.services.join(', '), x.regions.join(', ')].filter(Boolean).join(' · ')}</span>
                  </td>
                  <td className="px-3 py-3 text-right" data-numeric="">
                    <span className="block text-ink">{formatNumber(x.calls)}</span>
                    <span className="block text-[11.5px] text-ink-3">{formatNumber(x.denied)} refused</span>
                  </td>
                  <td className="px-3 py-3 whitespace-nowrap">
                    <span className="block text-ink-2">{utc(x.first_at, { seconds: false })}</span>
                    <span className="block text-[11.5px] text-ink-3">for {duration(Date.parse(x.last_at) - Date.parse(x.first_at))}</span>
                  </td>
                  <td className="px-5 py-3 text-right">
                    <Button size="sm" variant="ghost" icon={Filter} onClick={() => onEvidence(x.ip)}>
                      Records
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
      <Panel flush className="overflow-hidden">
        <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-line px-5 py-3">
          <h2 className="text-[14px] font-semibold text-ink">Left behind</h2>
          <span className="text-[12px] text-ink-3">What the attackers created or changed. Search for these in your other accounts.</span>
        </div>
        <ul className="divide-y divide-line">
          {artefacts.map((a) => (
            <li key={a.value} className="grid gap-x-4 gap-y-0.5 px-5 py-2.5 text-[12.5px] md:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)_auto] md:items-center">
              <span className="text-ink-2">{a.note}</span>
              <span className="min-w-0 font-mono text-[12px] [overflow-wrap:anywhere] text-ink">{a.value}</span>
              <span className="md:text-right">
                {a.attacks.map((x) => (
                  <Link key={x.id} to={`/assessment/attacks/${x.id}`} className="font-mono text-[11.5px] text-brand hover:underline">
                    {x.id}
                  </Link>
                ))}
              </span>
            </li>
          ))}
        </ul>
      </Panel>
    </div>
  );
}
