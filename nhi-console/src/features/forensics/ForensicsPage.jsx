import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowRight, BookOpen, CalendarRange, Download, ExternalLink, ListChecks, ShieldAlert, ShieldCheck, Upload } from 'lucide-react';
import { fetchForensicsDataset, fetchForensicsOverview } from '../../lib/api/forensics';
import { useQuery } from '../../lib/hooks';
import { formatCompact, formatNumber } from '../../lib/format';
import { PageHeader } from '../../shell/PageHeader';
import { Button } from '../../ui/Button';
import { Panel } from '../../ui/Panel';
import { DetailSkeleton } from '../../ui/Skeleton';
import { ErrorState } from '../../ui/States';
import { SegmentedControl, Tabs } from '../../ui/Tabs';
import { Tag } from '../../ui/Tag';
import { cn } from '../../ui/cn';
import { EventDrawer, KillChain, SeverityTag, StatusTag, TimeZoneContext, VerdictTag, exportOverview, span, useStamp } from './parts';
import { EntitiesTab, EventsTab, FindingsTab, TimelineTab } from './tabs';
import { RemediationTab } from './RemediationTab';
import { AddLogsModal, CollectGuide, SourcesTab } from './SourcesTab';

/*
 * Compromise assessment: was an account compromised in the last 30 days? The verdict,
 * what the logs hold, a time range that every tab follows, and the tabs:
 * incidents (findings correlated into attack chains), findings with their
 * evidence, the timeline, entities to pivot on, every event, the
 * remediation checklist and the log sources.
 */

const TABS = ['incidents', 'findings', 'timeline', 'entities', 'events', 'remediation', 'sources'];
const MIN = 60000;
const HOUR = 60 * MIN;

/* datetime-local values, in the zone the page shows. */
const pad = (n) => String(n).padStart(2, '0');
function toInput(ms, tz) {
  if (!Number.isFinite(ms)) return '';
  const d = new Date(ms);
  return tz === 'utc'
    ? `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}T${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`
    : `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
function fromInput(value, tz) {
  if (!value) return null;
  const ms = tz === 'utc' ? Date.parse(`${value}:00Z`) : new Date(value).getTime();
  return Number.isFinite(ms) ? ms : null;
}

/* An item is in range when its own span overlaps the range. */
export const inRange = (range, start, end = start) => (range.from == null || Date.parse(end) >= range.from) && (range.to == null || Date.parse(start) <= range.to);

export default function ForensicsPage() {
  const [params, setParams] = useSearchParams();
  const tab = TABS.includes(params.get('tab')) ? params.get('tab') : 'incidents';
  const setTab = (t, extra = {}) => {
    const next = new URLSearchParams();
    if (t !== 'incidents') next.set('tab', t);
    for (const [k, v] of Object.entries(extra)) if (v) next.set(k, v);
    setParams(next, { replace: false });
  };
  const overview = useQuery((signal) => fetchForensicsOverview(signal), []);
  const dataset = useQuery((signal) => fetchForensicsDataset(signal), []);
  const [tz, setTz] = useState('utc');
  const [range, setRange] = useState({ from: null, to: null, label: 'all' });
  const [eventId, setEventId] = useState(null);
  const [adding, setAdding] = useState(false);
  const [guide, setGuide] = useState(false);
  const [evidence, setEvidence] = useState(null); // { label, ids }

  const o = overview.data;
  const ds = dataset.data;
  const events = useMemo(() => (ds?.events ?? []).filter((e) => inRange(range, e.at, e.end_at ?? e.at)), [ds, range]);
  const findings = useMemo(() => (ds?.findings ?? []).filter((f) => inRange(range, f.first_at, f.last_at)), [ds, range]);
  const incidents = useMemo(() => (o?.incidents ?? []).filter((i) => inRange(range, i.first_at, i.last_attacker_at ?? i.first_at)), [o, range]);

  if ((overview.isError && !o) || (dataset.isError && !ds)) return <ErrorState error={overview.error ?? dataset.error} onRetry={() => (overview.refetch(), dataset.refetch())} />;

  const showEvidence = (finding) => {
    setEvidence({ label: finding.name, ids: finding.evidence });
    setTab('events');
  };

  return (
    <TimeZoneContext.Provider value={tz}>
      <div className="flex flex-col gap-5">
        <PageHeader
          title="Compromise assessment"
          lede="Was an account compromised? We analysed the logs you provided for the last 30 days, flagged what an attacker would leave behind, and correlated it into incidents. Every finding shows the evidence rows behind it."
          actions={
            <>
              <Button variant="ghost" icon={BookOpen} onClick={() => setGuide(true)}>
                How to collect
              </Button>
              <Button variant="secondary" icon={Upload} onClick={() => setAdding(true)}>
                Add logs
              </Button>
              <Button variant="secondary" icon={Download} disabled={!o} onClick={() => exportOverview(o)}>
                Export report
              </Button>
            </>
          }
          tabs={
            <div className="flex flex-wrap items-end justify-between gap-3">
              <Tabs
                tabs={[
                  { value: 'incidents', label: 'Incidents', count: o ? incidents.length : undefined },
                  { value: 'findings', label: 'Findings', count: ds ? findings.length : undefined },
                  { value: 'timeline', label: 'Timeline' },
                  { value: 'entities', label: 'Entities' },
                  { value: 'events', label: 'Events', count: ds ? events.length : undefined },
                  { value: 'remediation', label: 'Remediation' },
                  { value: 'sources', label: 'Log sources' },
                ]}
                value={tab}
                onChange={(t) => {
                  setEvidence(null);
                  setTab(t);
                }}
              />
              <SegmentedControl label="Time zone" value={tz} onChange={setTz} options={[{ value: 'utc', label: 'UTC' }, { value: 'local', label: 'Local' }]} className="mb-1.5" />
            </div>
          }
        />

        {!o || !ds ? (
          <Panel>
            <DetailSkeleton rows={8} />
          </Panel>
        ) : (
          <>
            {tab === 'incidents' ? <Verdict o={o} onRemediate={() => setTab('remediation')} /> : <VerdictLine o={o} />}
            {!['remediation', 'sources'].includes(tab) && <TimeRange window={ds.window} all={ds.events} range={range} setRange={setRange} tz={tz} />}
            {tab === 'incidents' && <IncidentsTab incidents={incidents} total={o.incidents.length} />}
            {tab === 'findings' && <FindingsTab findings={findings} onEvidence={showEvidence} />}
            {tab === 'timeline' && <TimelineTab events={events} findings={findings} onOpen={setEventId} onAround={(at) => setRange(around(at, 15))} />}
            {tab === 'entities' && <EntitiesTab events={events} findings={findings} onShow={(value) => setTab('events', { q: value })} />}
            {tab === 'events' && <EventsTab events={events} findings={findings} evidence={evidence} clearEvidence={() => setEvidence(null)} initialQuery={params.get('q') ?? ''} onOpen={setEventId} onAround={(at) => setRange(around(at, 15))} />}
            {tab === 'remediation' && <RemediationTab incidents={o.incidents} onChanged={overview.refetch} />}
            {tab === 'sources' && <SourcesTab onAdd={() => setAdding(true)} />}
          </>
        )}
        <EventDrawer eventId={eventId} onClose={() => setEventId(null)} />
        <AddLogsModal open={adding} onClose={() => setAdding(false)} />
        <CollectGuide open={guide} onClose={() => setGuide(false)} />
      </div>
    </TimeZoneContext.Provider>
  );
}

const around = (at, minutes) => ({ from: Date.parse(at) - minutes * MIN, to: Date.parse(at) + minutes * MIN, label: `around` });

/* ── Verdict ──────────────────────────────────────────────────────────── */
function Verdict({ o, onRemediate }) {
  const v = o.verdict;
  const stamp = useStamp();
  const a = o.analysis;
  const tiles = [
    ['Records analysed', formatCompact(a.records), `${formatNumber(a.records)} across ${a.sources} sources`],
    ['Incidents', formatNumber(o.incidents.length), `${v.confirmed} confirmed · ${v.attempted} attempted · ${v.review} to review`],
    ['Attacker addresses', formatNumber(v.attacker_ips), 'Outside every network these identities use'],
    ['Identities used', formatNumber(v.identities), 'Entry points of the incidents'],
    ['Flagged calls', formatCompact(v.flagged_events), `${formatNumber(v.flagged_events)} API calls and records`],
    ['Accounts', formatNumber(a.accounts.length), a.accounts.map((x) => x.name).join(', ')],
  ];
  return (
    <section className="flex flex-col gap-4">
      <div className={cn('rounded-[var(--radius-panel)] border px-5 py-4', v.compromised ? 'border-critical/35 bg-critical-soft/45' : 'border-low/35 bg-low-soft/45')}>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex min-w-0 items-start gap-3">
            {v.compromised ? <ShieldAlert aria-hidden="true" className="mt-0.5 size-6 shrink-0 text-critical" /> : <ShieldCheck aria-hidden="true" className="mt-0.5 size-6 shrink-0 text-low" />}
            <div className="min-w-0">
              <p className="text-[11px] font-semibold tracking-wide text-ink-3 uppercase">Verdict</p>
              <h2 className="text-[20px] leading-tight font-semibold text-ink">
                {v.compromised ? `Compromised: ${v.accounts_affected.map((x) => x.name).join(' and ')}` : 'Clean: no compromise found'}
              </h2>
              <p className="mt-1 max-w-3xl text-[13px] text-ink-2">
                {v.confirmed} confirmed {v.confirmed === 1 ? 'compromise' : 'compromises'}, {v.attempted} {v.attempted === 1 ? 'attempt' : 'attempts'} stopped by permissions and {v.review} change to review. First malicious activity {stamp(v.first_malicious_at)}. {v.open} of {o.incidents.length} incidents still open.
              </p>
            </div>
          </div>
          <div className="text-right text-[12px] text-ink-3">
            <p className="flex items-center justify-end gap-1.5">
              <CalendarRange aria-hidden="true" className="size-3.5" /> {stamp(a.window_start).slice(0, 10)} → {stamp(a.window_end).slice(0, 10)}
            </p>
            <p className="mt-0.5">
              Analysed {stamp(a.analyzed_at)} · took {span(a.duration_seconds * 1000)}
            </p>
          </div>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        {tiles.map(([label, value, hint]) => (
          <div key={label} className="rounded-[12px] border border-line bg-surface px-3.5 py-3">
            <p className="text-[11.5px] text-ink-3">{label}</p>
            <p data-numeric="" className="mt-0.5 text-[20px] font-semibold text-ink">
              {value}
            </p>
            <p className="mt-0.5 truncate text-[11px] text-ink-3" title={hint}>
              {hint}
            </p>
          </div>
        ))}
      </div>
      <div className="rounded-[var(--radius-panel)] border border-l-4 border-line border-l-critical bg-surface px-5 py-4">
        <h3 className="text-[14px] font-semibold text-ink">What to do next</h3>
        <p className="mt-1 max-w-4xl text-[12.5px] text-ink-2">Work through the remediation checklist built from the findings - containment first - and keep the original logs before changing anything. Deactivate, don&apos;t delete: an inactive key can no longer sign requests and stays in the case file.</p>
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
          <Button size="sm" variant="secondary" icon={ListChecks} onClick={onRemediate}>
            Open the remediation checklist
          </Button>
          <a href="https://docs.aws.amazon.com/whitepapers/latest/aws-security-incident-response-guide/aws-security-incident-response-guide.html" target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[12.5px] font-medium text-brand hover:underline">
            AWS Security Incident Response Guide <ExternalLink aria-hidden="true" className="size-3" />
          </a>
          <a href="https://docs.aws.amazon.com/guardduty/latest/ug/compromised-creds.html" target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[12.5px] font-medium text-brand hover:underline">
            Remediating potentially compromised AWS credentials <ExternalLink aria-hidden="true" className="size-3" />
          </a>
        </div>
      </div>
    </section>
  );
}

/* The verdict in one line, on every tab but Incidents. */
function VerdictLine({ o }) {
  const v = o.verdict;
  const stamp = useStamp();
  return (
    <p className={cn('flex flex-wrap items-center gap-x-3 gap-y-1 rounded-[12px] border px-4 py-2.5 text-[12.5px]', v.compromised ? 'border-critical/35 bg-critical-soft/40' : 'border-low/35 bg-low-soft/40')}>
      {v.compromised ? <ShieldAlert aria-hidden="true" className="size-4 text-critical" /> : <ShieldCheck aria-hidden="true" className="size-4 text-low" />}
      <b className="font-semibold text-ink">{v.compromised ? `Compromised: ${v.accounts_affected.map((x) => x.name).join(' and ')}` : 'Clean'}</b>
      <span className="text-ink-2">
        {o.incidents.length} incidents · {v.open} open · logs {stamp(o.analysis.window_start).slice(0, 10)} → {stamp(o.analysis.window_end).slice(0, 10)} · {formatCompact(o.analysis.records)} records
      </span>
    </p>
  );
}

/* ── Time range: every tab follows it ─────────────────────────────────── */
function TimeRange({ window: win, all, range, setRange, tz }) {
  const stamp = useStamp();
  const start = Date.parse(win.start);
  const end = Date.parse(win.end);
  const BUCKETS = 120;
  const width = (end - start) / BUCKETS;
  const buckets = useMemo(() => {
    const out = Array.from({ length: BUCKETS }, () => ({ calls: 0, flagged: 0 }));
    for (const e of all) {
      const k = Math.min(BUCKETS - 1, Math.max(0, Math.floor((Date.parse(e.at) - start) / width)));
      out[k].calls += e.count;
      if (e.incident_id) out[k].flagged += e.count;
    }
    return out;
  }, [all, start, width]);
  const max = Math.max(...buckets.map((b) => Math.sqrt(b.calls)), 1);
  const flagged = all.filter((e) => e.incident_id);
  const firstFlag = flagged.length ? Math.min(...flagged.map((e) => Date.parse(e.at))) : start;
  const lastData = Math.max(...all.map((e) => Date.parse(e.end_at ?? e.at)));
  const quick = [
    { key: 'all', label: 'All', set: () => setRange({ from: null, to: null, label: 'all' }) },
    { key: 'first', label: 'First hour of the attack', set: () => setRange({ from: firstFlag, to: firstFlag + HOUR, label: 'first' }) },
    { key: 'last', label: 'Last hour', set: () => setRange({ from: lastData - HOUR, to: lastData, label: 'last' }) },
    { key: 'day', label: 'Last 24 h of data', set: () => setRange({ from: lastData - 24 * HOUR, to: lastData, label: 'day' }) },
  ];
  const sel = (k) => range.from != null && Math.floor((range.from - start) / width) <= k && Math.floor(((range.to ?? end) - start) / width) >= k;
  return (
    <section aria-label="Time range" className="rounded-[var(--radius-panel)] border border-line bg-surface px-4 py-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <span className="flex items-center gap-1.5 text-[12.5px] font-semibold text-ink">
          <CalendarRange aria-hidden="true" className="size-4 text-ink-3" /> Time range
        </span>
        <label className="flex items-center gap-1.5 text-[12px] text-ink-3">
          From
          <input type="datetime-local" className="h-8 rounded-[8px] border border-line bg-surface-2 px-2 font-mono text-[12px] text-ink" value={toInput(range.from ?? start, tz)} min={toInput(start, tz)} max={toInput(end, tz)} onChange={(e) => setRange({ from: fromInput(e.target.value, tz), to: range.to, label: 'custom' })} />
        </label>
        <label className="flex items-center gap-1.5 text-[12px] text-ink-3">
          To
          <input type="datetime-local" className="h-8 rounded-[8px] border border-line bg-surface-2 px-2 font-mono text-[12px] text-ink" value={toInput(range.to ?? end, tz)} min={toInput(start, tz)} max={toInput(end, tz)} onChange={(e) => setRange({ from: range.from, to: fromInput(e.target.value, tz), label: 'custom' })} />
        </label>
        <Tag tone="neutral" size="sm">
          {tz === 'utc' ? 'UTC' : 'Local'}
        </Tag>
        <div role="group" aria-label="Quick ranges" className="flex flex-wrap items-center gap-1 rounded-[10px] border border-line p-0.5">
          {quick.map((q) => (
            <button key={q.key} type="button" onClick={q.set} aria-pressed={range.label === q.key} className={cn('rounded-[8px] px-2.5 py-1 text-[12px] font-medium', range.label === q.key ? 'bg-surface-2 text-ink' : 'text-ink-3 hover:text-ink')}>
              {q.label}
            </button>
          ))}
        </div>
        {range.label === 'around' && (
          <Tag tone="brand" size="sm">
            ±15 min around the selected event
          </Tag>
        )}
      </div>
      <div className="mt-3 flex items-end gap-2">
        <span className="hidden w-32 shrink-0 font-mono text-[10.5px] text-ink-3 sm:block">{stamp(win.start)}</span>
        <div className="flex h-10 min-w-0 flex-1 items-end gap-px" role="list" aria-label="Calls over the window">
          {buckets.map((b, k) => (
            <button
              key={k}
              type="button"
              role="listitem"
              title={`${stamp(new Date(start + k * width).toISOString())} · ${formatNumber(b.calls)} calls${b.flagged ? ` · ${formatNumber(b.flagged)} flagged` : ''}`}
              aria-label={`${stamp(new Date(start + k * width).toISOString())}: ${formatNumber(b.calls)} calls`}
              onClick={() => setRange({ from: start + k * width, to: start + (k + 1) * width, label: 'bucket' })}
              className={cn('min-w-0 flex-1 rounded-t-[2px] transition-opacity hover:opacity-80', b.flagged ? 'bg-critical' : 'bg-ink-3/35', range.from != null && !sel(k) && 'opacity-35')}
              style={{ height: `${b.calls ? Math.max(8, (Math.sqrt(b.calls) / max) * 100) : 3}%` }}
            />
          ))}
        </div>
        <span className="hidden w-32 shrink-0 text-right font-mono text-[10.5px] text-ink-3 sm:block">{stamp(win.end)}</span>
      </div>
      <p className="mt-1.5 text-[11.5px] text-ink-3">Red bars hold flagged activity. Select a bar, or a timestamp in the timeline, to zoom in.</p>
    </section>
  );
}

/* ── Incidents: findings correlated into attack chains ─────────────────── */
function IncidentsTab({ incidents, total }) {
  const stamp = useStamp();
  if (!incidents.length) return <p className="rounded-[12px] border border-line px-4 py-6 text-center text-[13px] text-ink-3">No incident falls in this time range. {total} in the whole window.</p>;
  return (
    <div className="flex flex-col gap-3">
      <p className="text-[12.5px] text-ink-3">Findings that share a credential, an address or a target, joined into one story each - from the first sign to the last attacker call.</p>
      {incidents.map((i) => (
        <Link key={i.id} to={`/assessment/incidents/${i.id}`} className={cn('group block rounded-[var(--radius-panel)] border border-l-4 bg-surface px-5 py-4 transition-colors hover:bg-surface-2/50', { critical: 'border-l-critical', high: 'border-l-high', medium: 'border-l-medium', low: 'border-l-low' }[i.severity], 'border-line')}>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="font-mono text-[12px] text-ink-3">{i.id}</span>
                <SeverityTag value={i.severity} />
                <VerdictTag value={i.verdict} />
                <StatusTag value={i.status} />
              </div>
              <h3 className="mt-1.5 text-[15px] font-semibold text-ink group-hover:text-brand">{i.title}</h3>
            </div>
            <span className="flex items-center gap-1 text-[12.5px] font-medium text-brand">
              Investigate <ArrowRight aria-hidden="true" className="size-3.5" />
            </span>
          </div>
          <dl className="mt-3 grid gap-x-6 gap-y-2 text-[12.5px] sm:grid-cols-2 xl:grid-cols-5">
            <div className="min-w-0">
              <dt className="text-[11px] text-ink-3">Entry point</dt>
              <dd className="truncate font-mono text-ink">{i.entry.identity_name}</dd>
            </div>
            <div className="min-w-0">
              <dt className="text-[11px] text-ink-3">Accounts</dt>
              <dd className="truncate text-ink">{i.accounts.map((a) => a.name).join(', ')}</dd>
            </div>
            <div className="min-w-0">
              <dt className="text-[11px] text-ink-3">Attacker addresses</dt>
              <dd className="truncate font-mono text-ink">{i.ips.map((x) => x.ip).join(', ') || 'Internal (CI pipeline)'}</dd>
            </div>
            <div>
              <dt className="text-[11px] text-ink-3">First activity</dt>
              <dd className="font-mono text-ink">{stamp(i.first_at)}</dd>
            </div>
            <div>
              <dt className="text-[11px] text-ink-3">Calls · denied · containment</dt>
              <dd className="text-ink" data-numeric="">
                {formatNumber(i.event_count)} · {formatNumber(i.denied)} · {i.steps_done}/{i.steps_total} steps
              </dd>
            </div>
          </dl>
          <div className="mt-3">
            <KillChain tactics={i.tactics} compact />
            <p className="mt-1.5 text-[11.5px] text-ink-3">{i.tactics.join(' → ')}</p>
          </div>
        </Link>
      ))}
    </div>
  );
}
