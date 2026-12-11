import { Fragment, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { CalendarDays, Database, FileDown, Globe2, PlugZap, ShieldCheck, ShieldX } from 'lucide-react';
import { fetchAttacks } from '../../lib/api/assessment';
import { useQuery } from '../../lib/hooks';
import { formatCompact, formatNumber } from '../../lib/format';
import { PageHeader } from '../../shell/PageHeader';
import { Button } from '../../ui/Button';
import { Panel, PanelHeader } from '../../ui/Panel';
import { DetailSkeleton } from '../../ui/Skeleton';
import { ErrorState } from '../../ui/States';
import { Tabs } from '../../ui/Tabs';
import { cn } from '../../ui/cn';
import { ATTACK_OUTCOME, Chip, OUTCOME, SEVERITY, briefAll, utc } from './parts';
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
              {
                value: 'adversary',
                label: 'Adversary',
                count: o ? new Set(o.attacks.flatMap((a) => a.ips.map((x) => x.ip))).size : undefined,
              },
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
          {section === 'evidence' && (
            <EvidenceLog
              attacks={o.attacks}
              initial={{
                attack: params.get('attack') ?? '',
                q: params.get('q') ?? '',
              }}
            />
          )}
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
      <Register attacks={o.attacks} depth={o.depth} />
      <Panel flush className="overflow-hidden">
        <DepthMatrix o={o} />
        <Lanes o={o} />
      </Panel>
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

/* The answer first, in one line: breached or not, where, and the scale. */
function Verdict({ o }) {
  const v = o.verdict;
  const last = Math.max(...o.attacks.map((a) => Date.parse(a.last_attacker_at ?? a.first_at)));
  const stats = [
    { n: v.succeeded, label: 'got through', tone: 'text-critical' },
    { n: v.blocked, label: 'stopped', tone: 'text-low' },
    { n: v.review, label: 'to review', tone: 'text-brand' },
    {
      n: v.exposures.length,
      label: v.exposures.length === 1 ? 'risk still open' : 'risks still open',
      tone: v.exposures.length ? 'text-critical' : 'text-low',
    },
  ];
  return (
    <section aria-label="Verdict" className={cn('flex flex-col gap-3 rounded-[var(--radius-panel)] border px-5 py-3.5 lg:flex-row lg:items-center lg:justify-between', v.breached ? 'border-critical/25 bg-critical-soft/30' : 'border-low/30 bg-low-soft/30')}>
      <div className="flex min-w-0 items-start gap-3">
        {v.breached ? <ShieldX aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-critical" /> : <ShieldCheck aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-low" />}
        <div className="min-w-0">
          <h2 className="text-[15px] font-semibold text-ink">{v.breached ? 'Breach confirmed' : 'No breach found'}</h2>
          <p className="mt-0.5 text-[12.5px] text-ink-2">
            {v.breached ? (
              <>
                Attackers got into <b className="font-semibold text-ink">{v.accounts_breached.map((x) => x.name).join(' and ')}</b>, active {utc(v.first_at, { seconds: false })} – {utc(new Date(last).toISOString(), { seconds: false })} UTC.
              </>
            ) : (
              'No attacker activity was found in these logs.'
            )}
          </p>
        </div>
      </div>
      <dl className="flex shrink-0 flex-wrap divide-x divide-line">
        {stats.map((x) => (
          <div key={x.label} className="flex flex-col-reverse px-4 first:pl-0 lg:first:pl-4">
            <dt className="mt-1 text-[11.5px] text-ink-3">{x.label}</dt>
            <dd data-numeric="" className={cn('text-[18px] leading-none font-semibold', x.tone)}>
              {x.n}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/* How far an attack got, in words: the furthest stage it succeeded at,
   or where it was stopped. Same stages as the depth view below. */
const DEPTH_OF = { credential: 'entry', c2: 'entry' };
function reach(a, depth) {
  const order = depth.map((d) => d.key);
  const idx = (s) => order.indexOf(DEPTH_OF[s.stage] ?? s.stage);
  const steps = a.story.filter((s) => idx(s) >= 0);
  const hit = steps.filter((s) => s.outcome === 'succeeded' || s.outcome === 'partial');
  const pick = (list) => list.reduce((m, s) => (idx(s) > idx(m) ? s : m));
  if (hit.length) return { worked: true, label: depth[idx(pick(hit))].label };
  const tried = steps.filter((s) => s.outcome === 'blocked');
  if (tried.length) return { worked: false, label: depth[idx(pick(tried))].label };
  return null;
}

/* The attacks, worst first. Each row answers, in words: what it was, did it
   work, how they got in, how far they got, where and when, and what is
   still open with the way to fix it. */
function Register({ attacks, depth }) {
  return (
    <Panel flush className="overflow-hidden">
      <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-3">
        <h2 className="text-[14px] font-semibold text-ink">
          Attacks found <span className="font-normal text-ink-3">· {attacks.length}</span>
        </h2>
        <span className="text-[12px] text-ink-3">Worst first</span>
      </div>
      <ul className="divide-y divide-line">
        {attacks.map((a) => (
          <AttackRow key={a.id} a={a} depth={depth} />
        ))}
      </ul>
    </Panel>
  );
}

function AttackRow({ a, depth }) {
  const r = reach(a, depth);
  const open = a.exposures.length;
  const pct = a.steps_total ? Math.round((a.steps_done / a.steps_total) * 100) : 0;
  const end = a.last_attacker_at ?? a.first_at;
  return (
    <li data-scene="attack-row" className="group relative grid grid-cols-1 gap-x-6 gap-y-3 px-5 py-4 hover:bg-surface-2/50 lg:grid-cols-[minmax(0,1fr)_300px]">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <Link to={`/assessment/attacks/${a.id}`} className="text-[14px] font-semibold text-ink after:absolute after:inset-0 hover:text-brand">
            {a.title}
          </Link>
          <Chip map={SEVERITY} value={a.severity} />
          <Chip map={ATTACK_OUTCOME} value={a.outcome} />
        </div>
        <p className="mt-0.5 text-[12px] text-ink-3">
          <span className="font-mono">{a.id}</span> · {a.category} · {a.accounts.map((x) => x.name).join(', ')} · {utc(a.first_at, { seconds: false }).slice(0, 6)}
          {utc(end, { seconds: false }).slice(0, 6) !== utc(a.first_at, { seconds: false }).slice(0, 6) && ` – ${utc(end, { seconds: false }).slice(0, 6)}`}
        </p>
        <dl className="mt-2.5 grid grid-cols-[92px_minmax(0,1fr)] gap-x-3 gap-y-1 text-[12.5px]">
          <dt className="text-ink-3">Way in</dt>
          <dd className="min-w-0 text-ink-2">
            {a.entry.how}
            {a.ips.length > 0 && <span className="text-ink-3"> · from {[...new Set(a.ips.map((x) => x.country))].join(', ')}</span>}
          </dd>
          {r && (
            <>
              <dt className="text-ink-3">{r.worked ? 'Got as far as' : 'Stopped at'}</dt>
              <dd className={cn('font-medium', r.worked ? 'text-critical' : 'text-low')}>{r.label}</dd>
            </>
          )}
        </dl>
      </div>
      <div className="relative z-[1] flex min-w-0 flex-col justify-center gap-2 lg:border-l lg:border-line lg:pl-6">
        {open ? (
          <div>
            <p className="text-[11.5px] text-ink-3">{open === 1 ? 'Still open' : `${open} risks still open`}</p>
            <p className="mt-0.5 text-[12.5px] font-medium text-critical">{a.exposures[0].text}</p>
            {open > 1 && <p className="text-[11.5px] text-ink-3">and {open - 1} more</p>}
          </div>
        ) : (
          <p className="flex items-center gap-1.5 text-[12.5px] font-medium text-low">
            <ShieldCheck aria-hidden="true" className="size-4" /> Nothing left exposed
          </p>
        )}
        <div className="flex items-center gap-3">
          <div className="min-w-0 flex-1">
            <div className="h-1.5 overflow-hidden rounded-full bg-surface-2" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Remediation progress">
              <div className={cn('h-full rounded-full', pct === 100 ? 'bg-low' : 'bg-brand')} style={{ width: `${pct}%` }} />
            </div>
            <p className="mt-1 text-[11.5px] text-ink-3">
              {a.steps_done} of {a.steps_total} remediation steps done
            </p>
          </div>
          <Button size="sm" variant={open ? 'primary' : 'secondary'} as={Link} to={`/assessment/attacks/${a.id}#plan`}>
            {open ? 'Fix' : 'Review'}
          </Button>
        </div>
      </div>
    </li>
  );
}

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
function DepthMatrix({ o }) {
  const hit = o.matrix.filter((r) => Object.values(r.cells).some(Boolean));
  const quiet = o.matrix.filter((r) => !Object.values(r.cells).some(Boolean));
  const breached = (r) => o.depth.some((d) => ['succeeded', 'partial'].includes(r.cells[d.key]?.outcome));
  const quietLogs = quiet.length ? [...new Set(quiet.flatMap((r) => r.logs.map((x) => x.name)))] : [];
  return (
    <section aria-label="How far they got" className="p-5">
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

/* When it happened: a daily view of the whole window (so quiet weeks and
   bursts are both visible), then the moments that matter, latest day first, across
   every attack. */
const DAY = 86400000;
const KIND_BAR = {
  attack: 'bg-critical',
  leak: 'bg-high',
  response: 'bg-brand',
};
function Lanes({ o }) {
  const [all, setAll] = useState(false);
  const start = Date.parse(o.window.start);
  const end = Date.parse(o.window.end);
  const days = useMemo(() => {
    const first = new Date(start);
    first.setUTCHours(0, 0, 0, 0);
    const out = [];
    for (let t = first.getTime(); t < end; t += DAY) out.push({ t, attack: 0, leak: 0, response: 0, ids: new Set() });
    for (const a of o.attacks) {
      for (const l of a.lanes) {
        const s0 = Date.parse(l.start);
        const e0 = Math.max(Date.parse(l.end), s0 + 1);
        for (const d of out) {
          const overlap = Math.min(e0, d.t + DAY) - Math.max(s0, d.t);
          if (overlap <= 0) continue;
          d[l.kind in KIND_BAR ? l.kind : 'attack'] += Math.max(1, (l.calls * overlap) / (e0 - s0));
          d.ids.add(a.id);
        }
      }
    }
    return out;
  }, [o.attacks, start, end]);
  const peak = Math.max(...days.map((d) => d.attack + d.leak + d.response), 1);
  const h = (n) => (n ? Math.max(3, (Math.log10(n + 1) / Math.log10(peak + 1)) * 100) : 0);
  const active = days.filter((d) => d.ids.size).length;
  const moments = useMemo(() => o.attacks.flatMap((a) => a.story.filter((st) => st.at).map((st) => ({ ...st, attack: a.id, severity: a.severity }))).sort((x, y) => Math.floor(Date.parse(y.at) / DAY) - Math.floor(Date.parse(x.at) / DAY) || Date.parse(x.at) - Date.parse(y.at)), [o.attacks]);
  const shown = all ? moments : moments.slice(0, 12);
  return (
    <section aria-label="When it happened" className="border-t border-line p-5">
      <PanelHeader title="When it happened" subtitle={`Attacker activity on ${active} of the ${days.length} days in the window. Bar height is the number of log records (log scale).`} />
      <div className="mt-4">
        <div className="flex h-20 items-end gap-[3px] border-b border-line" role="img" aria-label={`Daily activity over ${days.length} days`}>
          {days.map((d) => {
            const total = d.attack + d.leak + d.response;
            return (
              <div
                key={d.t}
                className="group relative flex h-full min-w-0 flex-1 flex-col justify-end"
                title={total ? `${utc(new Date(d.t).toISOString(), { seconds: false }).slice(0, 6)}: ${[...d.ids].join(', ')} · ${formatNumber(Math.round(total))} records` : `${utc(new Date(d.t).toISOString(), { seconds: false }).slice(0, 6)}: nothing`}
              >
                {total ? (
                  <div className="flex flex-col overflow-hidden rounded-t-[2px]" style={{ height: `${h(total)}%` }}>
                    {['response', 'leak', 'attack'].map((k) => (d[k] ? <div key={k} className={KIND_BAR[k]} style={{ flexGrow: d[k], minHeight: 2 }} /> : null))}
                  </div>
                ) : (
                  <div className="h-[2px] rounded-full bg-line" />
                )}
              </div>
            );
          })}
        </div>
        <div className="mt-1 flex gap-[3px] text-[10.5px] text-ink-3">
          {days.map((d, i) => (
            <span key={d.t} className="min-w-0 flex-1 overflow-visible whitespace-nowrap">
              {i % 7 === 0 ? utc(new Date(d.t).toISOString(), { seconds: false }).slice(0, 6) : ''}
            </span>
          ))}
        </div>
        <p className="mt-2 flex flex-wrap gap-x-3.5 gap-y-1 text-[11.5px] text-ink-3">
          <span className="flex items-center gap-1.5">
            <span aria-hidden="true" className="size-2 rounded-[2px] bg-critical" /> Attacker activity
          </span>
          <span className="flex items-center gap-1.5">
            <span aria-hidden="true" className="size-2 rounded-[2px] bg-high" /> Key leaked
          </span>
          <span className="flex items-center gap-1.5">
            <span aria-hidden="true" className="size-2 rounded-[2px] bg-brand" /> Your response
          </span>
        </p>
      </div>

      <h3 className="mt-5 text-[12.5px] font-semibold text-ink">
        Day by day <span className="font-normal text-ink-3">· latest day first, each day in order</span>
      </h3>
      <ol className="mt-1.5">
        {shown.map((m, i) => {
          const day = utc(m.at, { seconds: false }).slice(0, 6);
          const newDay = i === 0 || day !== utc(shown[i - 1].at, { seconds: false }).slice(0, 6);
          const meta = OUTCOME[m.outcome] ?? OUTCOME.seen;
          return (
            <li key={`${m.attack}-${m.n}`}>
              {newDay && <p className="mt-2 border-b border-line pb-1 text-[11.5px] font-semibold text-ink-2">{day}</p>}
              <Link to={`/assessment/attacks/${m.attack}`} className="grid grid-cols-[44px_10px_64px_minmax(0,1fr)_auto] items-center gap-x-2.5 rounded-[6px] px-1 py-1.5 text-[12.5px] hover:bg-surface-2/60">
                <span className="text-[11.5px] text-ink-3" data-numeric="">
                  {utc(m.at, { date: false, seconds: false })}
                </span>
                <span aria-hidden="true" className={cn('size-2 rounded-full', meta.dot)} />
                <span className="font-mono text-[11px] text-ink-3">{m.attack}</span>
                <span className="min-w-0 truncate text-ink">{m.title}</span>
                <span className="text-[11.5px] text-ink-3">{meta.label}</span>
              </Link>
            </li>
          );
        })}
      </ol>
      {moments.length > 12 && (
        <button type="button" onClick={() => setAll((v) => !v)} className="mt-2 text-[12px] font-medium text-brand hover:underline">
          {all ? 'Show fewer' : `Show all ${moments.length} moments`}
        </button>
      )}
    </section>
  );
}
