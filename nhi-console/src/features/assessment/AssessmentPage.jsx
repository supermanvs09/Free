import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowRight, CalendarDays, Database, FileDown, Globe2, PlugZap, ShieldAlert, ShieldCheck, ShieldX } from 'lucide-react';
import { fetchAttacks } from '../../lib/api/assessment';
import { useQuery } from '../../lib/hooks';
import { formatCompact, formatNumber } from '../../lib/format';
import { PageHeader } from '../../shell/PageHeader';
import { Button } from '../../ui/Button';
import { Panel, PanelHeader } from '../../ui/Panel';
import { DetailSkeleton } from '../../ui/Skeleton';
import { ErrorState } from '../../ui/States';
import { Tabs } from '../../ui/Tabs';
import { Tag } from '../../ui/Tag';
import { cn } from '../../ui/cn';
import { ATTACK_OUTCOME, Chip, OUTCOME, RAIL, SEVERITY, STATUS, briefAll, utc } from './parts';
import { EvidenceLog } from './EvidenceLog';
import { Adversary } from './Adversary';
import { Coverage, ConnectLogs } from './Coverage';

/*
 * Compromise assessment: did an attacker get in during the window the logs
 * cover, how far did they get, and what is still exposed. Each attack is told
 * as a story of plain steps; the evidence, the attackers and the log coverage
 * sit in their own sections.
 */

const SECTIONS = ['attacks', 'evidence', 'adversary', 'coverage'];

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
    <div className="flex flex-col gap-5">
      <PageHeader
        title="Compromise assessment"
        lede="Did an attacker get in? We read the last 30 days of your AWS logs and rebuilt every attack step by step, with the log records that prove each one."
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
    <div className="flex flex-wrap items-center gap-x-5 gap-y-2 rounded-[12px] border border-line bg-surface px-4 py-2.5 text-[12.5px] text-ink-2">
      <span className="flex items-center gap-1.5">
        <CalendarDays aria-hidden="true" className="size-4 text-ink-3" /> {utc(a.window_start, { seconds: false })} → {utc(a.window_end, { seconds: false })} UTC
      </span>
      <span className="flex items-center gap-1.5">
        <Globe2 aria-hidden="true" className="size-4 text-ink-3" /> {a.accounts.length} AWS accounts
      </span>
      <button type="button" onClick={onCoverage} className="flex items-center gap-1.5 hover:text-brand">
        <Database aria-hidden="true" className="size-4 text-ink-3" /> {a.sources} log types · {formatCompact(a.records)} records
      </button>
      <span className="text-ink-3">Assessed {utc(a.analyzed_at, { seconds: false })} UTC</span>
    </div>
  );
}

/* ── Attacks ──────────────────────────────────────────────────────────── */
function Attacks({ o }) {
  return (
    <div className="flex flex-col gap-5">
      <Verdict o={o} />
      <div className="grid grid-cols-1 items-start gap-5 2xl:grid-cols-2">
        <DepthMatrix o={o} />
        <Lanes o={o} />
      </div>
      <section className="flex flex-col gap-3" aria-label="Attacks">
        <h2 className="text-[15px] font-semibold text-ink">Attacks found</h2>
        {o.attacks.map((a) => (
          <AttackCard key={a.id} a={a} />
        ))}
      </section>
      {o.cleared.count > 0 && (
        <p className="flex items-start gap-2.5 rounded-[12px] border border-line bg-surface px-4 py-3 text-[12.5px] text-ink-2">
          <ShieldCheck aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-low" />
          <span>
            <b className="font-semibold text-ink">Reviewed and cleared:</b> {o.cleared.count} console sign-ins without MFA by <span className="font-mono">{o.cleared.who}</span>. {o.cleared.note} ({o.cleared.by})
          </span>
        </p>
      )}
    </div>
  );
}

function Verdict({ o }) {
  const v = o.verdict;
  const W = { critical: 4, high: 3, medium: 2, low: 1 };
  const exposures = [...v.exposures].sort((a, b) => W[b.severity] - W[a.severity]);
  return (
    <section className="grid grid-cols-1 items-start gap-5 xl:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]" aria-label="Verdict">
      <div className={cn('min-w-0 rounded-[var(--radius-panel)] border p-5', v.breached ? 'border-critical/35 bg-critical-soft/40' : 'border-low/35 bg-low-soft/40')}>
        <div className="flex items-start gap-3.5">
          <span className={cn('grid size-12 shrink-0 place-items-center rounded-[14px]', v.breached ? 'bg-critical text-white' : 'bg-low text-white')}>
            {v.breached ? <ShieldX aria-hidden="true" className="size-6" /> : <ShieldCheck aria-hidden="true" className="size-6" />}
          </span>
          <div className="min-w-0">
            <h2 className="text-[22px] leading-tight font-semibold text-ink">{v.breached ? 'Breach confirmed' : 'No breach found'}</h2>
            <p className="mt-1 text-[13px] text-ink-2">
              {v.breached ? (
                <>
                  Attackers got into <b className="font-semibold text-ink">{v.accounts_breached.map((x) => x.name).join(' and ')}</b>. The first attacker activity in these logs was on {utc(v.first_at, { seconds: false })} UTC.
                </>
              ) : (
                'No attacker activity was found in these logs.'
              )}
            </p>
          </div>
        </div>
        <div className="mt-5 grid grid-cols-3 gap-2 sm:gap-3">
          {[
            ['succeeded', v.succeeded, 'got through', 'text-critical'],
            ['blocked', v.blocked, 'stopped by permissions', 'text-low'],
            ['review', v.review, 'to review', 'text-brand'],
          ].map(([k, n, label, color]) => (
            <div key={k} className="min-w-0 rounded-[12px] border border-line bg-surface px-3 py-3 sm:px-3.5">
              <p data-numeric="" className={cn('text-[26px] leading-none font-semibold', color)}>
                {n}
              </p>
              <p className="mt-1.5 text-[12px] text-ink-3">{n === 1 ? 'attack' : 'attacks'} {label}</p>
            </div>
          ))}
        </div>
      </div>
      <div className="min-w-0 rounded-[var(--radius-panel)] border border-line bg-surface p-5">
        <div className="flex items-center justify-between gap-3">
          <h2 className="flex items-center gap-2 text-[15px] font-semibold text-ink">
            <ShieldAlert aria-hidden="true" className="size-4 text-critical" /> Still exposed right now
          </h2>
          <Tag tone={exposures.length ? 'critical' : 'low'} size="sm">
            {exposures.length ? `${exposures.length} open` : 'None'}
          </Tag>
        </div>
        {exposures.length ? (
          <ul className="mt-3 divide-y divide-line">
            {exposures.map((x) => (
              <li key={`${x.attack}-${x.step}`} data-scene="exposure">
                <Link to={`/assessment/attacks/${x.attack}#plan`} className="flex items-start gap-2.5 py-2.5 hover:text-brand">
                  <span aria-hidden="true" className={cn('mt-1.5 size-2 shrink-0 rounded-full', { critical: 'bg-critical', high: 'bg-high', medium: 'bg-medium', low: 'bg-low' }[x.severity])} />
                  <span className="min-w-0 flex-1">
                    <span className="block text-[13px] font-medium text-ink">{x.text}</span>
                    <span className="block truncate text-[11.5px] text-ink-3">
                      {x.attack} · {x.title}
                    </span>
                  </span>
                  <ArrowRight aria-hidden="true" className="mt-1 size-3.5 shrink-0 text-ink-3" />
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-3 text-[12.5px] text-ink-3">Every risk the attacks left behind has been closed.</p>
        )}
      </div>
    </section>
  );
}

/* How far attackers got, per account: the worst outcome at each stage. */
function DepthMatrix({ o }) {
  return (
    <Panel>
      <PanelHeader title="How far they got" subtitle="Per account and attack stage, the furthest any attacker reached. Select a cell to open the attack." />
      <div className="mt-4 overflow-x-auto">
        <table className="w-full min-w-[640px] border-separate border-spacing-1 text-[11.5px]">
          <thead>
            <tr>
              <th className="w-[120px]" />
              {o.depth.map((d) => (
                <th key={d.key} scope="col" className="px-1 pb-1 text-center font-medium text-ink-3">
                  {d.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {o.matrix.map((row) => (
              <tr key={row.account.id}>
                <th scope="row" className="pr-2 text-left font-medium whitespace-nowrap text-ink">
                  {row.account.name}
                </th>
                {o.depth.map((d) => {
                  const c = row.cells[d.key];
                  const meta = c ? OUTCOME[c.outcome] : null;
                  return (
                    <td key={d.key} className="p-0">
                      {c ? (
                        <Link to={`/assessment/attacks/${c.attack}`} title={`${c.title} (${c.attack})`} className={cn('flex h-9 items-center justify-center gap-1 rounded-[8px] border font-medium', meta.ring)}>
                          <meta.icon aria-hidden="true" className="size-3.5" />
                          <span className="hidden sm:inline">{meta.label === 'Partly blocked' ? 'Partly' : meta.label}</span>
                        </Link>
                      ) : (
                        <span className="block h-9 rounded-[8px] border border-dashed border-line" aria-label="Nothing" />
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[11.5px] text-ink-3">
        {['succeeded', 'partial', 'blocked', 'unknown'].map((k) => (
          <span key={k} className="flex items-center gap-1.5">
            <span aria-hidden="true" className={cn('size-2 rounded-full', OUTCOME[k].dot)} /> {OUTCOME[k].label}
          </span>
        ))}
        <span className="flex items-center gap-1.5">
          <span aria-hidden="true" className="size-2 rounded-full border border-dashed border-ink-3" /> No attacker activity
        </span>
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
    for (let t = first.getTime() + 86400000; t < end; t += 7 * 86400000) out.push(new Date(t).toISOString());
    return out;
  }, [start, end]);
  return (
    <Panel>
      <PanelHeader title="When it happened" subtitle="Each attack's activity over the 30 days. The leak, the attacker's work and your team's response are told apart." />
      <div className="mt-4 overflow-hidden">
        <div className="relative ml-[118px] h-5 sm:ml-[218px] border-b border-line text-[10.5px] text-ink-3">
          {ticks.map((t) => (
            <span key={t} className="absolute -translate-x-1/2" style={{ left: pct(t) }}>
              {utc(t, { seconds: false }).slice(0, 6)}
            </span>
          ))}
        </div>
        <ul className="mt-1">
          {o.attacks.map((a) => (
            <li key={a.id} className="flex items-center gap-2 py-1.5">
              <Link to={`/assessment/attacks/${a.id}`} className="w-[110px] shrink-0 truncate sm:w-[210px] text-[12px] font-medium text-ink hover:text-brand" title={a.title}>
                <span className="font-mono text-ink-3">{a.id}</span> {a.title}
              </Link>
              <div className="relative h-6 min-w-0 flex-1 rounded-[6px] bg-surface-2">
                {a.lanes.map((l) => (
                  <span
                    key={`${l.start}-${l.kind}`}
                    title={`${l.kind === 'leak' ? 'Key leaked' : l.kind === 'response' ? 'Your response' : 'Attacker activity'}: ${utc(l.start)} → ${utc(l.end)} UTC · ${formatNumber(l.calls)} records`}
                    className={cn('absolute top-1 bottom-1 min-w-[5px] rounded-[3px]', l.kind === 'leak' ? 'bg-high' : l.kind === 'response' ? 'bg-brand' : { critical: 'bg-critical', high: 'bg-high', medium: 'bg-medium', low: 'bg-low' }[a.severity])}
                    style={{ left: pct(l.start), width: `max(5px, calc(${pct(l.end)} - ${pct(l.start)}))` }}
                  />
                ))}
              </div>
            </li>
          ))}
        </ul>
      </div>
    </Panel>
  );
}

function AttackCard({ a }) {
  return (
    <Link
      to={`/assessment/attacks/${a.id}`}
      data-scene="attack-card"
      className={cn('group relative block overflow-hidden rounded-[var(--radius-panel)] border border-line bg-surface p-5 pl-6 transition-shadow hover:shadow-[var(--t-shadow-md)] before:absolute before:inset-y-0 before:left-0 before:w-1', RAIL[a.severity])}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-mono text-[12px] text-ink-3">{a.id}</span>
            <Chip map={SEVERITY} value={a.severity} />
            <Tag tone="neutral" size="sm">
              {a.category}
            </Tag>
            <Chip map={ATTACK_OUTCOME} value={a.outcome} />
            <Chip map={STATUS} value={a.status} />
          </div>
          <h3 className="mt-2 text-[17px] font-semibold text-ink group-hover:text-brand">{a.title}</h3>
          <p className="mt-0.5 text-[12.5px] text-ink-3">{a.technical}</p>
        </div>
        <span className="flex items-center gap-1 text-[12.5px] font-medium text-brand">
          Open attack <ArrowRight aria-hidden="true" className="size-3.5 transition-transform group-hover:translate-x-0.5" />
        </span>
      </div>
      {/* The story in one line: each step and whether it worked. */}
      <ol className="mt-4 flex flex-wrap items-center gap-y-2" aria-label="Attack steps">
        {a.story.map((s, k) => {
          const m = OUTCOME[s.outcome] ?? OUTCOME.seen;
          return (
            <li key={s.n} className="flex items-center">
              {k > 0 && <span aria-hidden="true" className="mx-1 h-px w-3 bg-line" />}
              <span title={`${s.n}. ${s.stage_label}: ${s.title} - ${m.label}`} className={cn('flex max-w-[220px] items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11.5px] font-medium', m.ring)}>
                <m.icon aria-hidden="true" className="size-3 shrink-0" />
                <span className="truncate">{s.short ?? s.stage_label}</span>
              </span>
            </li>
          );
        })}
      </ol>
      <div className="mt-4 grid gap-x-6 gap-y-3 border-t border-line pt-3.5 text-[12.5px] sm:grid-cols-2 xl:grid-cols-4">
        {a.damage.slice(0, 2).map((d) => (
          <div key={d.label} className="min-w-0">
            <p className="text-[11px] text-ink-3">{d.label}</p>
            <p data-numeric="" className="truncate text-[15px] font-semibold text-ink">
              {d.value}
            </p>
          </div>
        ))}
        <div className="min-w-0">
          <p className="text-[11px] text-ink-3">Way in</p>
          <p className="truncate font-mono text-ink">{a.entry.identity_name}</p>
          <p className="truncate text-[11.5px] text-ink-3">{a.ips.length ? a.ips.map((x) => `${x.ip} (${x.country})`).join(', ') : 'From inside the CI pipeline'}</p>
        </div>
        <div className="min-w-0">
          <p className="text-[11px] text-ink-3">Started</p>
          <p className="font-mono text-ink">{utc(a.first_at, { seconds: false })}</p>
          <p className={cn('text-[11.5px] font-medium', a.exposures.length ? 'text-critical' : 'text-low')}>{a.exposures.length ? `${a.exposures.length} still exposed` : 'Nothing left exposed'}</p>
        </div>
      </div>
    </Link>
  );
}
