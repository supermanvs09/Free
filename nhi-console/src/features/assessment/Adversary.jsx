import { Link } from 'react-router-dom';
import { Crosshair, Filter, Package } from 'lucide-react';
import { fetchAdversary } from '../../lib/api/assessment';
import { useQuery } from '../../lib/hooks';
import { formatNumber } from '../../lib/format';
import { Button } from '../../ui/Button';
import { CopyableValue } from '../../ui/Copyable';
import { ListSkeleton } from '../../ui/Skeleton';
import { ErrorState } from '../../ui/States';
import { Tag } from '../../ui/Tag';
import { duration, utc } from './parts';

/* Who attacked: each address, what it used, what it did, and what it left. */
export function Adversary({ onEvidence }) {
  const q = useQuery((signal) => fetchAdversary(signal), []);
  if (q.isError && !q.data) return <ErrorState error={q.error} onRetry={q.refetch} />;
  if (!q.data) return <ListSkeleton rows={6} />;
  const { actors, artefacts } = q.data;
  return (
    <div className="flex flex-col gap-5">
      <p className="text-[12.5px] text-ink-3">Every address an attacker worked from, with the credentials it used and the tooling its requests reveal. Block them at the edge and search your other logs for them.</p>
      <div className="grid gap-4 lg:grid-cols-2">
        {actors.map((x) => (
          <article key={x.ip} data-scene="actor" className="rounded-[var(--radius-panel)] border border-line bg-surface p-5">
            <header className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <p className="flex items-center gap-2 text-[15px] font-semibold text-ink">
                  <Crosshair aria-hidden="true" className="size-4 text-critical" />
                  <CopyableValue value={x.ip} />
                </p>
                <p className="mt-0.5 text-[12.5px] text-ink-2">
                  {x.kind} · {x.country}
                </p>
              </div>
              <Tag tone={x.kind === 'Tor exit node' ? 'high' : 'critical'} size="sm">
                {x.kind === 'Tor exit node' ? 'Anonymising network' : 'Attacker infrastructure'}
              </Tag>
            </header>
            <p className="mt-2 text-[12px] text-ink-3">{x.reputation}</p>
            <dl className="mt-3 grid grid-cols-3 gap-3 rounded-[10px] bg-surface-2/70 px-3 py-2.5 text-[12px]">
              <div>
                <dt className="text-ink-3">Records</dt>
                <dd data-numeric="" className="text-[15px] font-semibold text-ink">
                  {formatNumber(x.calls)}
                </dd>
              </div>
              <div>
                <dt className="text-ink-3">Refused</dt>
                <dd data-numeric="" className="text-[15px] font-semibold text-ink">
                  {formatNumber(x.denied)}
                </dd>
              </div>
              <div>
                <dt className="text-ink-3">Active for</dt>
                <dd className="text-[15px] font-semibold text-ink">{duration(Date.parse(x.last_at) - Date.parse(x.first_at))}</dd>
              </div>
            </dl>
            <dl className="mt-3 grid grid-cols-[max-content_minmax(0,1fr)] gap-x-4 gap-y-1.5 text-[12.5px]">
              <dt className="text-ink-3">Seen</dt>
              <dd className="font-mono text-ink">
                {utc(x.first_at, { seconds: false })} → {utc(x.last_at, { seconds: false })} UTC
              </dd>
              <dt className="text-ink-3">Used</dt>
              <dd className="font-mono break-all text-ink">{[...x.principals, ...x.credentials].join(', ') || '-'}</dd>
              <dt className="text-ink-3">Tooling</dt>
              <dd className="text-ink">{x.tools.join(', ') || '-'}</dd>
              <dt className="text-ink-3">Touched</dt>
              <dd className="text-ink">
                {x.services.join(', ')}
                {x.regions.length ? <span className="text-ink-3"> · {x.regions.join(', ')}</span> : null}
              </dd>
              <dt className="text-ink-3">Attack</dt>
              <dd>
                {x.attacks.map((a) => (
                  <Link key={a.id} to={`/assessment/attacks/${a.id}`} className="block font-medium text-brand hover:underline">
                    {a.id} · {a.title}
                  </Link>
                ))}
              </dd>
            </dl>
            <Button size="sm" variant="ghost" icon={Filter} className="mt-3" onClick={() => onEvidence(x.ip)}>
              Its records in the evidence log
            </Button>
          </article>
        ))}
      </div>
      <section className="rounded-[var(--radius-panel)] border border-line bg-surface p-5">
        <h2 className="flex items-center gap-2 text-[15px] font-semibold text-ink">
          <Package aria-hidden="true" className="size-4 text-ink-3" /> Left behind
        </h2>
        <p className="mt-1 text-[12.5px] text-ink-3">What the attackers created or changed. Search for these across your other accounts.</p>
        <ul className="mt-3 divide-y divide-line">
          {artefacts.map((a) => (
            <li key={a.value} className="grid gap-2 py-2.5 text-[12.5px] md:grid-cols-[170px_minmax(0,1fr)_260px] md:items-center">
              <span className="text-ink-3">{a.note}</span>
              <span className="min-w-0 font-mono break-all text-ink">{a.value}</span>
              <span className="md:text-right">
                {a.attacks.map((x) => (
                  <Link key={x.id} to={`/assessment/attacks/${x.id}`} className="text-brand hover:underline">
                    {x.id} · {x.title}
                  </Link>
                ))}
              </span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
