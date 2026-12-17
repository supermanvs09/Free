import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, CheckCircle2, Download, KeyRound, RotateCcw, ShieldCheck, Wrench } from 'lucide-react';
import { fetchEvents, fetchFinding, fetchFindings, setDisposition } from '../../lib/api/cases';
import { useQuery } from '../../lib/hooks';
import { Button } from '../../ui/Button';
import { Textarea, SearchInput } from '../../ui/Field';
import { Drawer } from '../../ui/Overlay';
import { Panel } from '../../ui/Panel';
import { JsonBlock } from '../../ui/RawJson';
import { DetailSkeleton, GridSkeleton } from '../../ui/Skeleton';
import { EmptyState, ErrorState } from '../../ui/States';
import { SegmentedControl } from '../../ui/Tabs';
import { useToast } from '../../ui/Toast';
import { CodeBlock } from '../remediation/parts';
import { cn } from '../../ui/cn';
import { IpChip, Mono, Pill, Pivot, SEV, SevTag, TD, TH, n, short, ts, useCaseNav } from './caseKit';

/*
 * Findings: every detection in the case, worst first. A finding opens a
 * drawer with what it means, what to do, and the events behind it.
 */
const LEVELS = [
  ['critical', 'Critical'],
  ['high', 'High +'],
  ['medium', 'Medium +'],
  ['low', 'Low +'],
];

/* Wide screens dock the finding beside the list (list and detail, like a
   mail client); narrower ones keep the table and open a drawer. */
const WIDE = '(min-width: 1280px)';
const subscribe = (cb) => {
  const m = window.matchMedia(WIDE);
  m.addEventListener('change', cb);
  return () => m.removeEventListener('change', cb);
};
export const useSplit = () =>
  useSyncExternalStore(
    subscribe,
    () => window.matchMedia(WIDE).matches,
    () => false,
  );

export function FindingsTab({ counts, cleared, filters, setFilters, selected }) {
  const { caseId, openFinding } = useCaseNav();
  const split = useSplit();
  const min = filters.min || 'low';
  const status = filters.status === 'cleared' ? 'cleared' : 'open';
  const [q, setQ] = useState(filters.q ?? '');
  useEffect(() => {
    if ((q || '') === (filters.q || '')) return undefined;
    const t = setTimeout(() => setFilters({ q: q || undefined }), 200);
    return () => clearTimeout(t);
  }, [q]); // eslint-disable-line react-hooks/exhaustive-deps
  const query = useQuery((signal) => fetchFindings(caseId, { min, q: filters.q, status }, signal), [caseId, min, filters.q, status]);
  const rows = query.data?.findings;
  const cum = (k) => ['critical', 'high', 'medium', 'low'].slice(0, ['critical', 'high', 'medium', 'low'].indexOf(k) + 1).reduce((s, x) => s + counts[x], 0);
  const toolbar = (
    <div className="flex flex-wrap items-center gap-2 border-b border-line p-3">
      <SegmentedControl
        label="Minimum severity"
        value={status === 'cleared' ? '' : min}
        onChange={(v) => setFilters({ min: v === 'low' ? undefined : v, status: undefined })}
        options={LEVELS.map(([v, label]) => ({ value: v, label: `${label} ${cum(v)}` }))}
      />
      <Button size="sm" variant={status === 'cleared' ? 'secondary' : 'ghost'} icon={ShieldCheck} onClick={() => setFilters({ status: status === 'cleared' ? undefined : 'cleared', min: undefined })} disabled={!cleared && status !== 'cleared'}>
        Cleared {cleared}
      </Button>
      <div className={cn('ml-auto w-full', !split && 'sm:w-[300px]')}>
        <SearchInput size="sm" value={q} onChange={setQ} placeholder="Search findings  ( / )" />
      </div>
    </div>
  );
  if (split && rows?.length) {
    const current = rows.some((f) => f.id === selected) ? selected : rows[0].id;
    return (
      <div className="grid items-start gap-4 grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
        <Panel flush className="overflow-hidden">
          {toolbar}
          <FindingList rows={rows} current={current} onSelect={openFinding} />
        </Panel>
        <FindingPane id={current} />
      </div>
    );
  }
  return (
    <Panel flush className="overflow-hidden">
      {toolbar}
      {query.isError && !rows ? (
        <ErrorState error={query.error} onRetry={query.refetch} compact />
      ) : !rows ? (
        <GridSkeleton columns={8} rows={8} />
      ) : !rows.length ? (
        <EmptyState compact title={status === 'cleared' ? 'Nothing cleared' : 'No findings match'} description={filters.q ? 'Try another search, or a lower severity.' : 'Nothing at this severity in this case.'} />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1080px] table-fixed text-[12.5px]">
            <colgroup>
              <col className="w-[92px]" />
              <col />
              <col className="w-[210px]" />
              <col className="w-[170px]" />
              <col className="w-[72px]" />
              <col className="w-[132px]" />
              <col className="w-[104px]" />
              <col className="w-[128px]" />
            </colgroup>
            <thead>
              <tr>
                {['Severity', 'Finding', 'Identity', 'Target', 'Events', 'First seen (UTC)', 'Confidence', 'Tactic'].map((h) => (
                  <th key={h} scope="col" className={cn(TH, h === 'Events' && 'text-right')}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((f) => (
                <tr key={f.id} onClick={() => openFinding(f.id)} className={cn('cursor-pointer hover:bg-surface-2/70', f.cleared && 'opacity-70')}>
                  <td className={TD}>
                    <SevTag value={f.severity} />
                  </td>
                  <td className={TD}>
                    <button type="button" className="text-left font-medium text-ink hover:text-brand" onClick={() => openFinding(f.id)}>
                      {f.title}
                    </button>
                    <span className="mt-0.5 line-clamp-2 text-[12px] text-ink-3" title={f.summary}>
                      {f.summary}
                    </span>
                    {f.cleared && <span className="mt-0.5 block text-[11.5px] text-low">Cleared by {f.cleared.by}</span>}
                  </td>
                  <td className={cn(TD, 'truncate')}>
                    <Pivot k="actor" v={f.actor}>
                      {short(f.actor)}
                    </Pivot>
                  </td>
                  <td className={cn(TD, 'truncate text-ink-2')} title={f.target}>
                    {f.target}
                  </td>
                  <td className={cn(TD, 'text-right')} data-numeric="">
                    {n(f.count)}
                  </td>
                  <td className={cn(TD, 'font-mono text-[11.5px] whitespace-nowrap text-ink-2')}>{ts(f.first)}</td>
                  <td className={TD}>
                    <Pill>{f.confidence}</Pill>
                  </td>
                  <td className={cn(TD, 'text-ink-2')}>{f.tactic}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  );
}

/* The list half: one row per finding, arrow keys move the selection. */
function FindingList({ rows, current, onSelect }) {
  const ref = useRef(null);
  const onKeyDown = (e) => {
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return;
    e.preventDefault();
    const btns = [...(ref.current?.querySelectorAll('button[data-row]') ?? [])];
    const at = btns.indexOf(document.activeElement);
    const i = at >= 0 ? at : rows.findIndex((f) => f.id === current);
    const next = e.key === 'Home' ? 0 : e.key === 'End' ? rows.length - 1 : Math.max(0, Math.min(rows.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1)));
    onSelect(rows[next].id);
    btns[next]?.focus();
  };
  return (
    <ul ref={ref} aria-label="Findings, worst first. Arrow keys move between them." onKeyDown={onKeyDown} className="max-h-[calc(100dvh-210px)] min-h-[320px] overflow-y-auto">
      {rows.map((f) => {
        const on = f.id === current;
        return (
          <li key={f.id} className="border-b border-line/70 last:border-b-0">
            <button
              type="button"
              data-row=""
              aria-current={on ? 'true' : undefined}
              tabIndex={on ? 0 : -1}
              onClick={() => onSelect(f.id)}
              className={cn(
                'relative flex w-full gap-3 px-4 py-2.5 text-left transition-colors outline-none focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:ring-inset before:absolute before:inset-y-0 before:left-0 before:w-[3px]',
                on ? 'bg-surface-2 before:bg-brand' : 'hover:bg-surface-2/60',
                f.cleared && 'opacity-70',
              )}
            >
              <span aria-hidden="true" className={cn('mt-[5px] size-2 shrink-0 rounded-full', SEV[f.severity].bar)} />
              <span className="min-w-0 flex-1">
                <span className="flex items-start justify-between gap-3">
                  <span className={cn('text-[12.5px] leading-snug', on ? 'font-semibold text-ink' : 'font-medium text-ink')}>{f.title}</span>
                  <span className="shrink-0 font-mono text-[11px] text-ink-3">{ts(f.first).slice(5)}</span>
                </span>
                <span className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[11.5px] text-ink-3">
                  <span className={SEV[f.severity].text}>{SEV[f.severity].label}</span>
                  <span aria-hidden="true">·</span>
                  <span className="max-w-[220px] truncate font-mono">{short(f.actor)}</span>
                  <span aria-hidden="true">·</span>
                  <span data-numeric="">
                    {n(f.count)} event{f.count === 1 ? '' : 's'}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{f.confidence}</span>
                  {f.cleared && <span className="text-low">· Cleared</span>}
                </span>
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/* ── The finding drawer ────────────────────────────────────────────────── */
export function FindingDrawer({ id, onClose }) {
  const { caseId } = useCaseNav();
  const q = useQuery((signal) => (id ? fetchFinding(caseId, id, signal) : Promise.resolve(null)), [caseId, id]);
  const f = q.data;
  return (
    <Drawer open={Boolean(id)} onClose={onClose} eyebrow="Finding" title={f?.title ?? 'Loading'} subtitle={f ? `${f.id} · ${f.tactic}` : ''} width="xl">
      <div className="px-4 py-4 sm:px-5">
        <FindingBody q={q} onClose={onClose} />
      </div>
    </Drawer>
  );
}

/* The same detail, docked beside the list on wide screens. */
export function FindingPane({ id }) {
  const { caseId } = useCaseNav();
  const q = useQuery((signal) => (id ? fetchFinding(caseId, id, signal) : Promise.resolve(null)), [caseId, id]);
  const f = q.data;
  return (
    <section aria-label="Selected finding" aria-live="polite" className="sticky top-[76px] flex max-h-[calc(100dvh-92px)] min-w-0 flex-col overflow-hidden rounded-[10px] border border-line bg-surface">
      <header className="border-b border-line px-5 py-3.5">
        <p className="font-mono text-[11px] text-ink-3">{f ? `${f.id} · ${f.tactic}` : ' '}</p>
        <h2 className="mt-0.5 text-[15px] leading-snug font-semibold text-ink">{f?.title ?? 'Loading'}</h2>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
        <FindingBody q={q} onClose={() => {}} />
      </div>
    </section>
  );
}

function FindingBody({ q, onClose }) {
  const { caseId, go, openEvent } = useCaseNav();
  const f = q.data;
  return (
    <>
      {q.isError ? (
        <ErrorState error={q.error} onRetry={q.refetch} compact />
      ) : !f ? (
        <DetailSkeleton rows={10} />
      ) : (
        <div className="flex flex-col gap-5">
          <div className="flex flex-wrap items-center gap-2">
            <SevTag value={f.severity} />
            <Pill>{f.confidence}</Pill>
            {f.attempted && <span className="rounded-full bg-low-soft/80 px-2 py-px text-[11px] font-medium text-low">Attempt (refused)</span>}
            {f.cleared && <span className="rounded-full bg-low-soft/80 px-2 py-px text-[11px] font-medium text-low">Cleared</span>}
          </div>
          <p className="-mt-2 text-[13px] leading-relaxed text-ink">{f.summary}</p>

          <dl className="grid grid-cols-[max-content_minmax(0,1fr)] gap-x-5 gap-y-2 rounded-[10px] border border-line p-3 text-[12.5px]">
            <Fact k="Identity">
              <Pivot k="actor" v={f.actor} />
            </Fact>
            <Fact k="Origin">{f.origin === f.actor ? <span className="text-ink-3">Its own credentials</span> : <Pivot k="actor" v={f.origin} />}</Fact>
            <Fact k="Target">{f.target}</Fact>
            <Fact k="Time range">
              <span data-numeric="">
                {ts(f.first, { seconds: true })} → {ts(f.last, { seconds: true })} UTC · {n(f.evidence_total)} event{f.evidence_total === 1 ? '' : 's'}
              </span>
            </Fact>
            <Fact k="Tactic · Technique">
              {f.tactic}
              {f.technique && (
                <>
                  {' · '}
                  <a href={`https://attack.mitre.org/techniques/${f.technique.replace('.', '/')}/`} target="_blank" rel="noreferrer" className="font-mono text-aws-link hover:underline">
                    {f.technique}
                  </a>
                </>
              )}
            </Fact>
            {f.ips.length > 0 && (
              <Fact k="Source IP">
                <span className="flex flex-wrap gap-1.5">
                  {f.ips.map((x) => (
                    <IpChip key={x.ip} ip={x.ip} net={x.net} />
                  ))}
                </span>
              </Fact>
            )}
            {f.keys.length > 0 && (
              <Fact k="Access key">
                <span className="flex flex-wrap gap-x-3 gap-y-1">
                  {f.keys.map((k) => (
                    <Pivot key={k} k="key" v={k} />
                  ))}
                </span>
              </Fact>
            )}
          </dl>

          <section>
            <H>What it means</H>
            <p className="mt-1 text-[12.5px] leading-relaxed text-ink-2">{f.description}</p>
          </section>
          <section className="rounded-[10px] border border-brand/25 bg-info-soft/40 p-3">
            <H icon={Wrench}>What to do</H>
            <p className="mt-1 text-[12.5px] leading-relaxed text-ink">{f.remediation}</p>
            {f.cli && <CodeBlock className="mt-2" code={f.cli} />}
            {f.plan && <Plan plan={f.plan} attackId={f.attack_id} />}
          </section>
          {f.credential_chain && (
            <section>
              <H icon={KeyRound}>Where the credentials came from</H>
              <ol className="mt-1.5 flex flex-col gap-1.5">
                {f.credential_chain.map((c, i) => (
                  <li key={i} className="rounded-[8px] border border-line px-3 py-2 text-[12px]">
                    <p className="font-medium text-ink">{c.method}</p>
                    <p className="mt-0.5 flex flex-wrap gap-x-3 text-ink-3">
                      <Mono>{c.identity.replace(/^arn:aws:iam::/, '')}</Mono>
                      {c.key && <Mono>{c.key}</Mono>}
                      {c.ip && <Mono>{c.ip}</Mono>}
                      <span>{ts(c.time)} UTC</span>
                    </p>
                  </li>
                ))}
              </ol>
            </section>
          )}

          <section>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <H>Evidence ({n(f.evidence_total)} events)</H>
              <span className="flex gap-1.5">
                <Button size="sm" variant="ghost" icon={Download} onClick={() => evidenceCsv(caseId, f)}>
                  CSV
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    onClose();
                    go('events', { finding: f.id });
                  }}
                >
                  Open in Events
                </Button>
              </span>
            </div>
            <div className="mt-1.5 max-h-[300px] overflow-auto rounded-[8px] border border-line">
              <table className="w-full text-[12px]">
                <thead>
                  <tr>
                    {['Time (UTC)', 'Event', 'Source IP', 'Error'].map((h) => (
                      <th key={h} className={cn(TH, 'py-1.5')}>
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {f.evidence_events.map((e) => (
                    <tr key={e.event_id} onClick={() => openEvent(e.event_id)} className="cursor-pointer hover:bg-surface-2/70">
                      <td className="border-b border-line/70 px-3 py-1 font-mono text-[11.5px] whitespace-nowrap text-ink-2">{ts(e.event_time, { seconds: true })}</td>
                      <td className="border-b border-line/70 px-3 py-1">
                        <span className="text-ink">{e.event_name}</span> <span className="text-ink-3">{e.event_source}</span>
                      </td>
                      <td className="border-b border-line/70 px-3 py-1 font-mono text-[11.5px]">{e.source_ip}</td>
                      <td className={cn('border-b border-line/70 px-3 py-1', e.error_code ? 'text-high' : 'text-ink-3')}>{e.error_code ?? '-'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {f.evidence_total > f.evidence_events.length && (
              <p className="mt-1 text-[11.5px] text-ink-3">
                First {n(f.evidence_events.length)} shown. Open in Events for all {n(f.evidence_total)}.
              </p>
            )}
          </section>

          <Disposition f={f} />
          <JsonBlock label="Details" value={f.details} />
          <p className="text-[11.5px] text-ink-3">Detection source: {f.source}</p>
        </div>
      )}
    </>
  );
}

const PHASE = { now: 'Now', clean: 'Clean up', prevent: 'Prevent' };
function Plan({ plan, attackId }) {
  return (
    <div className="mt-3 border-t border-brand/20 pt-2.5">
      <p className="text-[12px] font-semibold text-ink">Remediation plan for {attackId}</p>
      <div className="mt-1.5 grid gap-3 sm:grid-cols-3">
        {plan.map((p) => (
          <div key={p.phase} className="min-w-0">
            <p className="text-[11px] font-semibold tracking-[0.05em] text-ink-3 uppercase">{PHASE[p.phase] ?? p.phase}</p>
            <ul className="mt-1 flex flex-col gap-1 text-[12px] text-ink-2">
              {p.steps.map((s) => (
                <li key={s.key} className="flex gap-1.5">
                  {s.done ? <CheckCircle2 aria-hidden="true" className="mt-0.5 size-3.5 shrink-0 text-low" /> : <span aria-hidden="true" className="mt-[7px] size-1 shrink-0 rounded-full bg-ink-3" />}
                  <span className={cn(s.done && 'text-ink-3 line-through')}>{s.label}</span>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <Link to={`/assessment/attacks/${attackId}#plan`} className="mt-2.5 inline-flex items-center gap-1 text-[12px] font-medium text-aws-link hover:underline">
        Work through the plan on the attack page <ArrowRight aria-hidden="true" className="size-3.5" />
      </Link>
    </div>
  );
}

function Disposition({ f }) {
  const { caseId } = useCaseNav();
  const { notify } = useToast();
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const act = async (status) => {
    setBusy(true);
    try {
      await setDisposition(caseId, f.id, status, note);
      notify({ variant: 'success', title: status === 'expected' ? 'Marked as expected' : 'Finding reopened', description: f.title });
      setOpen(false);
      setNote('');
    } catch (err) {
      notify({ variant: 'error', title: 'Could not save', description: err?.message });
    } finally {
      setBusy(false);
    }
  };
  if (f.cleared) {
    return (
      <section className="flex flex-wrap items-start gap-3 rounded-[10px] border border-low/35 bg-low-soft/40 p-3 text-[12.5px]">
        <ShieldCheck aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-low" />
        <p className="min-w-0 flex-1 text-ink-2">
          <b className="font-semibold text-ink">Reviewed and cleared</b> by {f.cleared.by}
          {f.cleared.at ? ` on ${ts(f.cleared.at)} UTC` : ''}. {f.cleared.note}
        </p>
        <Button size="sm" variant="secondary" icon={RotateCcw} loading={busy} onClick={() => act('open')}>
          Reopen
        </Button>
      </section>
    );
  }
  return (
    <section className="rounded-[10px] border border-line p-3">
      {open ? (
        <div className="flex flex-col gap-2">
          <label htmlFor="disp-note" className="text-[12.5px] font-medium text-ink">
            Why is this expected?
          </label>
          <Textarea id="disp-note" rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Confirmed with the owner: vendor access window, closed on 4 Dec." />
          <div className="flex justify-end gap-2">
            <Button size="sm" variant="ghost" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button size="sm" variant="primary" loading={busy} disabled={!note.trim()} onClick={() => act('expected')}>
              Mark as expected
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-2 text-[12.5px] text-ink-3">
          <span>Confirmed with the owner that this is expected?</span>
          <Button size="sm" variant="secondary" icon={ShieldCheck} onClick={() => setOpen(true)}>
            Mark as expected
          </Button>
        </div>
      )}
    </section>
  );
}

function Fact({ k, children }) {
  return (
    <>
      <dt className="text-ink-3">{k}</dt>
      <dd className="min-w-0 text-ink">{children}</dd>
    </>
  );
}
function H({ children, icon: Icon }) {
  return (
    <h3 className="flex items-center gap-1.5 text-[12.5px] font-semibold text-ink">
      {Icon && <Icon aria-hidden="true" className="size-3.5 text-brand" />}
      {children}
    </h3>
  );
}

/* Every event behind a finding, for the case file. */
async function evidenceCsv(caseId, f) {
  const rows = [];
  for (let offset = 0; offset < f.evidence_total; offset += 500) {
    const page = await fetchEvents(caseId, { finding: f.id, limit: 500, offset });
    rows.push(...page.rows);
  }
  const cols = ['event_time', 'event_id', 'actor', 'session_name', 'event_name', 'event_source', 'source_ip', 'aws_region', 'account', 'access_key', 'error_code'];
  const esc = (v) => (v == null ? '' : /[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
  const csv = [cols.join(','), ...rows.map((r) => cols.map((c) => esc(r[c])).join(','))].join('\n');
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `${f.id}-evidence.csv`;
  a.click();
  URL.revokeObjectURL(url);
}
