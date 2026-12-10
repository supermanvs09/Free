import { useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { CalendarDays, Database, FileDown, Globe2, PlugZap, ShieldCheck, ShieldX } from 'lucide-react';
import { fetchAttacks } from '../../lib/api/assessment';
import { useQuery } from '../../lib/hooks';
import { formatCompact, formatNumber } from '../../lib/format';
import { PageHeader } from '../../shell/PageHeader';
import { Button } from '../../ui/Button';
import { DataGrid } from '../../ui/DataGrid';
import { Panel, PanelHeader } from '../../ui/Panel';
import { DetailSkeleton } from '../../ui/Skeleton';
import { ErrorState } from '../../ui/States';
import { Tabs } from '../../ui/Tabs';
import { cn } from '../../ui/cn';
import { ATTACK_OUTCOME, Chip, OUTCOME, SEVERITY, briefAll, duration, utc } from './parts';
import { EvidenceLog } from './EvidenceLog';
import { Adversary } from './Adversary';
import { Coverage, ConnectLogs } from './Coverage';

/*
 * Compromise assessment: did an attacker get in during the window the logs
 * cover, how far did they get, and what is still exposed. The attacks are a
 * register (one row each); evidence, attackers and log coverage have their
 * own sections.
 */

const SECTIONS = ['attacks', 'evidence', 'adversary', 'coverage'];
const SEV_DOT = { critical: 'bg-critical', high: 'bg-high', medium: 'bg-medium', low: 'bg-low' };

export default function AssessmentPage() {
  const [params, setParams] = useSearchParams();
  const section = SECTIONS.includes(params.get('view')) ? params.get('view') : 'attacks';
  const go = (v, extra = {}) => {
    const next = new URLSearchParams();
    if (v !== 'attacks') next.set('view', v);
    for (const [k, val] of Object.entries(extra)) if (val) next.set(k, val);
    setParams(next);
  };
  const q = useQuery((signal) => fetchAttacks(signal), []);
  const [connect, setConnect] = useState(false);
  const o = q.data;
  if (q.isError && !o) return <ErrorState error={q.error} onRetry={q.refetch} />;
  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="Compromise assessment"
        lede="Did an attacker get in? 30 days of your AWS logs, read end to end, with every attack rebuilt step by step and the records that prove it."
        actions={
          <>
            <Button variant="secondary" icon={PlugZap} onClick={() => setConnect(true)}>
              Connect logs
            </Button>
            <Button variant="primary" icon={FileDown} disabled={!o} onClick={() => briefAll(o)}>
              Download briefing
            </Button>
          </>
        }
        tabs={
          <Tabs
            tabs={[
              { value: 'attacks', label: 'Attacks', count: o?.attacks.length },
              { value: 'evidence', label: 'Evidence log' },
              { value: 'adversary', label: 'Adversary', count: o ? new Set(o.attacks.flatMap((a) => a.ips.map((x) => x.ip))).size : undefined },
              { value: 'coverage', label: 'Data coverage' },
            ]}
            value={section}
            onChange={(v) => go(v)}
          />
        }
      />
      {!o ? (
        <Panel>
          <DetailSkeleton rows={8} />
        </Panel>
      ) : (
        <>
          <Scope o={o} onCoverage={() => go('coverage')} />
          {section === 'attacks' && <Attacks o={o} />}
          {section === 'evidence' && <EvidenceLog attacks={o.attacks} initial={{ attack: params.get('attack') ?? '', q: params.get('q') ?? '' }} />}
          {section === 'adversary' && <Adversary onEvidence={(ip) => go('evidence', { q: ip })} />}
          {section === 'coverage' && <Coverage onConnect={() => setConnect(true)} />}
        </>
      )}
      <ConnectLogs open={connect} onClose={() => setConnect(false)} />
    </div>
  );
}

/* What this assessment is based on, in one line. */
function Scope({ o, onCoverage }) {
  const a = o.analysis;
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[12px] text-ink-3">
      <span className="flex items-center gap-1.5">
        <CalendarDays aria-hidden="true" className="size-3.5" /> {utc(a.window_start, { seconds: false })} – {utc(a.window_end, { seconds: false })} UTC
      </span>
      <span className="flex items-center gap-1.5">
        <Globe2 aria-hidden="true" className="size-3.5" /> {a.accounts.map((x) => x.name).join(', ')}
      </span>
      <button type="button" onClick={onCoverage} className="flex items-center gap-1.5 rounded hover:text-brand focus-visible:text-brand">
        <Database aria-hidden="true" className="size-3.5" /> {a.sources} log types, {formatCompact(a.records)} records
      </button>
      <span>Assessed {utc(a.analyzed_at, { seconds: false })} UTC</span>
    </div>
  );
}

/* ── Attacks ──────────────────────────────────────────────────────────── */
function Attacks({ o }) {
  return (
    <div className="flex flex-col gap-4">
      <Verdict o={o} />
      <Register attacks={o.attacks} />
      <div className="grid grid-cols-1 items-start gap-4 2xl:grid-cols-2">
        <DepthMatrix o={o} />
        <Lanes o={o} />
      </div>
      {o.cleared.count > 0 && (
        <p className="flex items-start gap-2 text-[12px] text-ink-3">
          <ShieldCheck aria-hidden="true" className="mt-px size-3.5 shrink-0 text-low" />
          <span>
            Reviewed and cleared: {o.cleared.count} console sign-ins without MFA by <span className="font-medium text-ink-2">{o.cleared.who}</span>, from the Bengaluru office. {o.cleared.by} confirmed them as expected.
          </span>
        </p>
      )}
    </div>
  );
}

/* The answer first: breached or not, the scale, and what is still open. */
function Verdict({ o }) {
  const v = o.verdict;
  const W = { critical: 4, high: 3, medium: 2, low: 1 };
  const exposures = [...v.exposures].sort((a, b) => W[b.severity] - W[a.severity]);
  const last = Math.max(...o.attacks.map((a) => Date.parse(a.last_attacker_at ?? a.first_at)));
  const counts = [
    { n: v.succeeded, label: 'got through', dot: 'bg-critical' },
    { n: v.blocked, label: 'stopped by permissions', dot: 'bg-low' },
    { n: v.review, label: 'to review', dot: 'bg-brand' },
  ];
  return (
    <section aria-label="Verdict" className="grid grid-cols-1 overflow-hidden rounded-[var(--radius-panel)] border border-line bg-surface lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <div className={cn('flex min-w-0 flex-col p-5', v.breached ? 'bg-critical-soft/35' : 'bg-low-soft/35')}>
        <div className="flex items-center gap-2.5">
          <span className={cn('grid size-8 shrink-0 place-items-center rounded-[10px] text-white', v.breached ? 'bg-critical' : 'bg-low')}>
            {v.breached ? <ShieldX aria-hidden="true" className="size-4" /> : <ShieldCheck aria-hidden="true" className="size-4" />}
          </span>
          <h2 className="text-[17px] font-semibold text-ink">{v.breached ? 'Breach confirmed' : 'No breach found'}</h2>
        </div>
        <p className="mt-2 mb-4 max-w-[60ch] text-[13px] leading-relaxed text-ink-2">
          {v.breached ? (
            <>
              Attackers got into <b className="font-semibold text-ink">{v.accounts_breached.map((x) => x.name).join(' and ')}</b>. Their first activity in these logs was {utc(v.first_at, { seconds: false })} UTC, the latest {utc(new Date(last).toISOString(), { seconds: false })} UTC.
            </>
          ) : (
            'No attacker activity was found in these logs.'
          )}
        </p>
        <ul className="mt-auto flex flex-wrap gap-x-6 gap-y-2 border-t border-line/70 pt-4">
          {counts.map((c) => (
            <li key={c.label} className="flex items-baseline gap-2">
              <span aria-hidden="true" className={cn('size-2 shrink-0 translate-y-[-1px] rounded-full', c.dot)} />
              <span data-numeric="" className="text-[18px] font-semibold text-ink">
                {c.n}
              </span>
              <span className="text-[12.5px] text-ink-2">
                {c.n === 1 ? 'attack' : 'attacks'} {c.label}
              </span>
            </li>
          ))}
        </ul>
      </div>
      <div className="min-w-0 border-t border-line p-5 lg:border-t-0 lg:border-l">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-[14px] font-semibold text-ink">Still exposed right now</h2>
          <span className={cn('text-[12px] font-medium', exposures.length ? 'text-critical' : 'text-low')}>{exposures.length ? `${exposures.length} open` : 'None'}</span>
        </div>
        {exposures.length ? (
          <ul className="mt-2 -mx-2">
            {exposures.map((x) => (
              <li key={`${x.attack}-${x.step}`} data-scene="exposure">
                <Link to={`/assessment/attacks/${x.attack}#plan`} className="group flex items-center gap-2.5 rounded-[8px] px-2 py-1.5 hover:bg-surface-2">
                  <span aria-hidden="true" className={cn('size-1.5 shrink-0 rounded-full', SEV_DOT[x.severity])} />
                  <span className="min-w-0 flex-1 truncate text-[13px] text-ink">{x.text}</span>
                  <span className="shrink-0 font-mono text-[11.5px] text-ink-3 group-hover:text-brand">{x.attack}</span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-2 text-[12.5px] text-ink-3">Every risk the attacks left behind has been closed.</p>
        )}
      </div>
    </section>
  );
}

/* One row per attack: what it was, whether it worked, how far it went. */
function Register({ attacks }) {
  const navigate = useNavigate();
  const columns = [
    {
      key: 'attack',
      header: 'Attack',
      primary: true,
      width: '34%',
      cell: (a) => (
        <span className="flex min-w-0 items-start gap-2.5">
          <span aria-hidden="true" title={SEVERITY[a.severity].label} className={cn('mt-[7px] size-2 shrink-0 rounded-full', SEV_DOT[a.severity])} />
          <span className="min-w-0">
            <span className="block truncate text-[13px] font-semibold text-ink" title={a.title}>
              {a.title}
            </span>
            <span className="block truncate text-[11.5px] text-ink-3" title={a.technical}>
              <span className="font-mono">{a.id}</span> · {a.category}
            </span>
          </span>
        </span>
      ),
    },
    { key: 'result', header: 'Result', width: '15%', cell: (a) => <Chip map={ATTACK_OUTCOME} value={a.outcome} /> },
    { key: 'steps', header: 'Steps', width: '17%', priority: 'wide', cell: (a) => <StepDots story={a.story} /> },
    {
      key: 'entry',
      header: 'Way in',
      width: '17%',
      priority: 'wide',
      cell: (a) => (
        <span className="block min-w-0">
          <span className="block truncate font-mono text-[12px] text-ink">{a.entry.identity_name}</span>
          <span className="block truncate text-[11.5px] text-ink-3">{a.ips.length ? a.ips.map((x) => x.country).join(', ') : 'Own CI pipeline'}</span>
        </span>
      ),
    },
    {
      key: 'open',
      header: 'Open',
      width: '17%',
      cell: (a) => (
        <span className="block min-w-0">
          <span className={cn('block text-[12.5px] font-medium', a.exposures.length ? 'text-critical' : 'text-low')}>{a.exposures.length ? `${a.exposures.length} exposed` : 'Nothing exposed'}</span>
          <span className="block text-[11.5px] text-ink-3">
            {a.steps_done}/{a.steps_total} remediation steps
          </span>
        </span>
      ),
    },
  ];
  return (
    <Panel flush className="overflow-hidden">
      <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-3">
        <h2 className="text-[14px] font-semibold text-ink">Attacks found</h2>
        <span className="text-[12px] text-ink-3">Worst first. Open one for its full story.</span>
      </div>
      <DataGrid caption="Attacks found" columns={columns} rows={attacks} rowKey={(a) => a.id} onRowClick={(a) => navigate(`/assessment/attacks/${a.id}`)} density="comfortable" />
    </Panel>
  );
}

/* The story in one glance: a dot per step, coloured by whether it worked. */
export function StepDots({ story }) {
  return (
    <span className="flex items-center gap-[3px]" role="img" aria-label={story.map((s) => `${s.short ?? s.title}: ${OUTCOME[s.outcome]?.label}`).join(', ')}>
      {story.map((s) => (
        <span key={s.n} title={`${s.n}. ${s.short ?? s.title}: ${OUTCOME[s.outcome]?.label}`} className={cn('h-2.5 w-3 shrink-0 rounded-[3px]', OUTCOME[s.outcome]?.dot ?? 'bg-ink-3/40')} />
      ))}
    </span>
  );
}

/* How far attackers got, per account: the furthest outcome at each stage. */
function DepthMatrix({ o }) {
  return (
    <Panel>
      <PanelHeader title="How far they got" subtitle="The furthest any attacker reached, per account and stage." />
      <div className="mt-3 overflow-x-auto">
        <table className="w-full min-w-[560px] border-separate border-spacing-[3px] text-[11.5px]">
          <thead>
            <tr>
              <th className="w-[108px]" />
              {o.depth.map((d) => (
                <th key={d.key} scope="col" className="px-0.5 pb-1 text-center align-bottom font-medium leading-tight text-ink-3">
                  {d.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {o.matrix.map((row) => (
              <tr key={row.account.id}>
                <th scope="row" className="pr-2 text-left font-medium whitespace-nowrap text-ink-2">
                  {row.account.name}
                </th>
                {o.depth.map((d) => {
                  const c = row.cells[d.key];
                  const meta = c ? OUTCOME[c.outcome] : null;
                  return (
                    <td key={d.key} className="p-0">
                      {c ? (
                        <Link to={`/assessment/attacks/${c.attack}`} title={`${meta.label}: ${c.title} (${c.attack})`} aria-label={`${row.account.name}, ${d.label}: ${meta.label}`} className={cn('grid h-7 place-items-center rounded-[6px] border', meta.ring)}>
                          <meta.icon aria-hidden="true" className="size-3.5" />
                        </Link>
                      ) : (
                        <span className="block h-7 rounded-[6px] bg-surface-2/70" />
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-2.5 flex flex-wrap gap-x-3.5 gap-y-1 text-[11.5px] text-ink-3">
        {['succeeded', 'partial', 'blocked', 'unknown'].map((k) => {
          const m = OUTCOME[k];
          return (
            <span key={k} className="flex items-center gap-1">
              <m.icon aria-hidden="true" className={cn('size-3', m.ring.split(' ').find((x) => x.startsWith('text-')))} /> {m.label}
            </span>
          );
        })}
      </p>
    </Panel>
  );
}

/* When each attack was active, across the window. */
function Lanes({ o }) {
  const start = Date.parse(o.window.start);
  const end = Date.parse(o.window.end);
  const pct = (t) => `${Math.min(100, Math.max(0, ((Date.parse(t) - start) / (end - start)) * 100))}%`;
  const ticks = useMemo(() => {
    const out = [];
    const first = new Date(start);
    first.setUTCHours(0, 0, 0, 0);
    for (let t = first.getTime() + 86400000; t < end - 86400000 * 2; t += 7 * 86400000) out.push(new Date(t).toISOString());
    return out;
  }, [start, end]);
  const KIND = { leak: 'bg-high', response: 'bg-brand' };
  return (
    <Panel>
      <PanelHeader title="When it happened" subtitle="Activity of each attack over the 30 days." />
      <div className="mt-3 overflow-hidden">
        <div className="relative ml-[92px] h-4 text-[10.5px] text-ink-3 sm:ml-[232px]">
          {ticks.map((t) => (
            <span key={t} className="absolute -translate-x-1/2 whitespace-nowrap" style={{ left: pct(t) }}>
              {utc(t, { seconds: false }).slice(0, 6)}
            </span>
          ))}
        </div>
        <ul>
          {o.attacks.map((a) => (
            <li key={a.id} className="flex items-center gap-3 py-1">
              <Link to={`/assessment/attacks/${a.id}`} className="w-[80px] shrink-0 truncate text-[12px] text-ink-2 hover:text-brand sm:w-[220px]" title={a.title}>
                {a.title}
              </Link>
              <div className="relative h-5 min-w-0 flex-1 rounded-[3px] bg-surface-2/60" style={{ backgroundImage: 'linear-gradient(to right, var(--t-line) 1px, transparent 1px)', backgroundSize: 'calc(100% / 30) 100%' }}>
                {a.lanes.map((l) => (
                  <span
                    key={`${l.start}-${l.kind}`}
                    title={`${l.kind === 'leak' ? 'Key leaked' : l.kind === 'response' ? 'Your response' : 'Attacker activity'}: ${utc(l.start)} – ${utc(l.end)} UTC, ${formatNumber(l.calls)} records, ${duration(Date.parse(l.end) - Date.parse(l.start))}`}
                    className={cn('absolute top-1 bottom-1 min-w-[4px] rounded-[2px]', KIND[l.kind] ?? SEV_DOT[a.severity])}
                    style={{ left: pct(l.start), width: `max(4px, calc(${pct(l.end)} - ${pct(l.start)}))` }}
                  />
                ))}
              </div>
            </li>
          ))}
        </ul>
        <p className="mt-2 ml-[92px] flex flex-wrap gap-x-3.5 gap-y-1 text-[11.5px] text-ink-3 sm:ml-[232px]">
          <span className="flex items-center gap-1.5">
            <span aria-hidden="true" className="h-2 w-3 rounded-[2px] bg-critical" /> Attacker activity
          </span>
          <span className="flex items-center gap-1.5">
            <span aria-hidden="true" className="h-2 w-3 rounded-[2px] bg-high" /> Key leaked
          </span>
          <span className="flex items-center gap-1.5">
            <span aria-hidden="true" className="h-2 w-3 rounded-[2px] bg-brand" /> Your response
          </span>
        </p>
      </div>
    </Panel>
  );
}

