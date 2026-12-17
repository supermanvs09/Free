import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, CheckCircle2, Copy, Download, KeyRound, ListFilter, MoreHorizontal, PanelRight, RotateCcw, ShieldCheck, UserRound, Wrench } from 'lucide-react';
import { fetchEvents, fetchFinding, fetchFindings, setDisposition } from '../../lib/api/cases';
import { useQuery } from '../../lib/hooks';
import { Textarea } from '../../ui/Field';
import { Drawer } from '../../ui/Overlay';
import { JsonBlock } from '../../ui/RawJson';
import { DetailSkeleton, GridSkeleton } from '../../ui/Skeleton';
import { ErrorState } from '../../ui/States';
import { useToast } from '../../ui/Toast';
import { CodeBlock } from '../remediation/parts';
import { cn } from '../../ui/cn';
import { IpChip, Mono, Pill, Pivot, SEV, SevTag, TD, TH, n, short, ts, useCaseNav } from './caseKit';
import { Badge, Btn, Card, Facet, Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger, ResetButton, SevIcon, SortHead, TableSearch, ToggleGroup, joinList, listOf, rowFocus, rowProps } from './kit';

/*
 * Findings: every detection in the case, worst first, as a data table with
 * faceted filters. A finding opens a drawer with what it means, what to do,
 * and the events behind it.
 */
const SEVS = ['critical', 'high', 'medium', 'low'];
const CONFS = ['Confirmed', 'Probable', 'Possible'];
const RANK = { critical: 4, high: 3, medium: 2, low: 1 };

export function FindingsTab({ counts, cleared, filters, setFilters }) {
  const { caseId, openFinding, go } = useCaseNav();
  const { notify } = useToast();
  const status = filters.status === 'cleared' ? 'cleared' : 'open';
  /* `min` (older links) means that severity and worse. */
  const sev = filters.sev ? listOf(filters.sev) : filters.min && filters.min !== 'low' ? SEVS.slice(0, SEVS.indexOf(filters.min) + 1) : [];
  const tactic = listOf(filters.tactic);
  const conf = listOf(filters.conf);
  const sort = filters.sort ?? '';
  const [q, setQ] = useState(filters.q ?? '');
  useEffect(() => {
    if ((q || '') === (filters.q || '')) return undefined;
    const t = setTimeout(() => setFilters({ q: q || undefined }), 200);
    return () => clearTimeout(t);
  }, [q]); // eslint-disable-line react-hooks/exhaustive-deps
  const query = useQuery((signal) => fetchFindings(caseId, { min: 'low', q: filters.q, status }, signal), [caseId, filters.q, status]);
  const all = query.data?.findings;
  const rows = (() => {
    if (!all) return null;
    const out = all.filter((f) => (!sev.length || sev.includes(f.severity)) && (!tactic.length || tactic.includes(f.tactic)) && (!conf.length || conf.includes(f.confidence)));
    const key = sort.replace(/^-/, '');
    const dir = sort.startsWith('-') ? -1 : 1;
    if (key === 'count') out.sort((a, b) => dir * (a.count - b.count));
    else if (key === 'first') out.sort((a, b) => dir * (Date.parse(a.first) - Date.parse(b.first)));
    else if (key === 'severity') out.sort((a, b) => dir * (RANK[a.severity] - RANK[b.severity]) || Date.parse(a.first) - Date.parse(b.first));
    return out;
  })();
  const tally = (pick) => (all ?? []).reduce((m, f) => ((m[pick(f)] = (m[pick(f)] ?? 0) + 1), m), {});
  const bySev = tally((f) => f.severity);
  const byTactic = tally((f) => f.tactic);
  const byConf = tally((f) => f.confidence);
  const onSort = (k) => setFilters({ sort: sort === `-${k}` ? k : sort === k ? undefined : `-${k}` });
  const filtered = sev.length || tactic.length || conf.length || filters.q;
  const reset = () => {
    setQ('');
    setFilters({ sev: undefined, min: undefined, tactic: undefined, conf: undefined, q: undefined });
  };
  const open = SEVS.reduce((x, k) => x + counts[k], 0);
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <TableSearch value={q} onChange={setQ} placeholder="Filter findings…" />
        <Facet title="Severity" selected={sev} onChange={(v) => setFilters({ sev: joinList(v), min: undefined })} options={SEVS.map((k) => ({ value: k, label: SEV[k].label, icon: <SevIcon value={k} />, count: bySev[k] ?? 0 }))} />
        <Facet
          title="Tactic"
          selected={tactic}
          onChange={(v) => setFilters({ tactic: joinList(v) })}
          options={Object.keys(byTactic)
            .sort()
            .map((k) => ({ value: k, label: k, count: byTactic[k] }))}
        />
        <Facet title="Confidence" selected={conf} onChange={(v) => setFilters({ conf: joinList(v) })} options={CONFS.filter((k) => byConf[k]).map((k) => ({ value: k, label: k, count: byConf[k] }))} />
        {filtered && <ResetButton onClick={reset} />}
        <ToggleGroup
          className="ml-auto"
          size="md"
          label="Status"
          value={status}
          onChange={(v) => setFilters({ status: v === 'cleared' ? 'cleared' : undefined })}
          options={[
            { value: 'open', label: 'Open', count: open },
            { value: 'cleared', label: 'Cleared', count: cleared, disabled: !cleared },
          ]}
        />
      </div>
      <Card className="overflow-hidden">
        {query.isError && !all ? (
          <ErrorState error={query.error} onRetry={query.refetch} compact />
        ) : !rows ? (
          <GridSkeleton columns={8} rows={8} />
        ) : !rows.length ? (
          <div className="flex flex-col items-center gap-1 px-4 py-14 text-center">
            <p className="text-[13px] font-semibold text-ink">{status === 'cleared' ? 'Nothing cleared' : 'No findings match'}</p>
            <p className="text-[12.5px] text-ink-3">{filtered ? 'Try fewer filters.' : 'Nothing found in this case.'}</p>
            {filtered && (
              <Btn size="sm" className="mt-2" onClick={reset}>
                Clear filters
              </Btn>
            )}
          </div>
        ) : (
          <>
            <div className="relative overflow-x-auto">
              <table className="w-full min-w-[1100px] table-fixed text-[12.5px]">
                <caption className="sr-only">Findings in this case. Open a finding's title to see its evidence.</caption>
                <colgroup>
                  <col className="w-[96px]" />
                  <col />
                  <col className="w-[170px]" />
                  <col className="w-[120px]" />
                  <col className="w-[120px]" />
                  <col className="w-[76px]" />
                  <col className="w-[136px]" />
                  <col className="w-[96px]" />
                  <col className="w-[40px]" />
                </colgroup>
                <thead>
                  <tr>
                    <SortHead label="Severity" k="severity" sort={sort} onSort={onSort} />
                    <th scope="col" className={TH}>
                      Finding
                    </th>
                    <th scope="col" className={TH}>
                      Identity
                    </th>
                    <th scope="col" className={TH}>
                      Target
                    </th>
                    <th scope="col" className={TH}>
                      Tactic
                    </th>
                    <SortHead label="Events" k="count" sort={sort} onSort={onSort} align="right" />
                    <SortHead label="First seen (UTC)" k="first" sort={sort} onSort={onSort} />
                    <th scope="col" className={TH}>
                      Confidence
                    </th>
                    <th scope="col" className={TH}>
                      <span className="sr-only">Actions</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((f) => (
                    <tr key={f.id} onClick={() => openFinding(f.id)} className={cn('cursor-pointer hover:bg-surface-2/60', f.cleared && 'text-ink-3')}>
                      <td className={TD}>
                        <SevTag value={f.severity} />
                      </td>
                      <td className={cn(TD, 'py-2.5')}>
                        <button type="button" className="block max-w-full truncate text-left font-medium text-ink hover:underline" onClick={() => openFinding(f.id)} title={f.title}>
                          {f.title}
                        </button>
                        <span className="mt-0.5 block truncate text-[12px] text-ink-3" title={f.summary}>
                          {f.cleared ? `Cleared by ${f.cleared.by}. ` : ''}
                          {f.summary}
                        </span>
                      </td>
                      <td className={cn(TD, 'truncate')}>
                        <Pivot k="actor" v={f.actor}>
                          {short(f.actor)}
                        </Pivot>
                      </td>
                      <td className={cn(TD, 'truncate text-ink-2')} title={f.target}>
                        {f.target}
                      </td>
                      <td className={cn(TD, 'truncate text-ink-2')}>{f.tactic}</td>
                      <td className={cn(TD, 'text-right tabular-nums')}>{n(f.count)}</td>
                      <td className={cn(TD, 'font-mono text-[11.5px] whitespace-nowrap text-ink-2')}>{ts(f.first)}</td>
                      <td className={TD}>
                        <Pill>{f.confidence}</Pill>
                      </td>
                      <td className={cn(TD, 'px-1')} onClick={(e) => e.stopPropagation()}>
                        <Menu>
                          <MenuTrigger asChild>
                            <Btn variant="ghost" size="icon-sm" aria-label={`Actions for ${f.title}`}>
                              <MoreHorizontal aria-hidden="true" />
                            </Btn>
                          </MenuTrigger>
                          <MenuContent>
                            <MenuItem icon={PanelRight} onSelect={() => openFinding(f.id)}>
                              Open finding
                            </MenuItem>
                            <MenuItem icon={ListFilter} onSelect={() => go('events', { finding: f.id })}>
                              Show its {n(f.count)} events
                            </MenuItem>
                            <MenuItem icon={UserRound} onSelect={() => go('events', { actor: f.actor })}>
                              All events by this identity
                            </MenuItem>
                            <MenuSeparator />
                            <MenuItem
                              icon={Copy}
                              onSelect={() => {
                                navigator.clipboard?.writeText(f.id);
                                notify({ variant: 'success', title: 'Copied', description: f.id });
                              }}
                            >
                              Copy finding ID
                            </MenuItem>
                          </MenuContent>
                        </Menu>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div role="status" className="px-3 py-2.5 text-[12px] text-ink-3 tabular-nums">
              {rows.length === (all?.length ?? 0) ? `${rows.length} ${status === 'cleared' ? 'cleared' : 'open'} findings` : `${rows.length} of ${all.length} ${status === 'cleared' ? 'cleared' : 'open'} findings`}
            </div>
          </>
        )}
      </Card>
    </div>
  );
}

/* ── The finding drawer ────────────────────────────────────────────────── */
export function FindingDrawer({ id, onClose }) {
  const { caseId, go, openEvent } = useCaseNav();
  const q = useQuery((signal) => (id ? fetchFinding(caseId, id, signal) : Promise.resolve(null)), [caseId, id]);
  const f = q.data;
  return (
    <Drawer open={Boolean(id)} onClose={onClose} eyebrow="Finding" title={f?.title ?? 'Loading'} subtitle={f ? `${f.id} · ${f.tactic}` : ''} width="xl">
      <div className="px-4 py-4 sm:px-5">
        {q.isError ? (
          <ErrorState error={q.error} onRetry={q.refetch} compact />
        ) : !f ? (
          <DetailSkeleton rows={10} />
        ) : (
          <div className="flex flex-col gap-5">
            <div className="flex flex-wrap items-center gap-2">
              <SevTag value={f.severity} />
              <Pill>{f.confidence}</Pill>
              <Badge variant="outline" className="font-normal">
                {f.tactic}
              </Badge>
              {f.attempted && <Badge variant="secondary">Attempt, refused</Badge>}
              {f.cleared && <Badge variant="success">Cleared</Badge>}
            </div>
            <p className="-mt-2 text-[13.5px] leading-relaxed text-ink">{f.summary}</p>

            <dl className="grid grid-cols-[max-content_minmax(0,1fr)] gap-x-6 border-y border-line text-[12.5px] [&>dd]:border-b [&>dd]:border-line [&>dd]:py-2 [&>dd:last-of-type]:border-b-0 [&>dt]:border-b [&>dt]:border-line [&>dt]:py-2 [&>dt:last-of-type]:border-b-0">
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
            <section className="rounded-lg border border-line bg-surface-2/50 p-4">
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
                    <li key={i} className="rounded-lg border border-line px-3 py-2 text-[12px]">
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
                  <Btn size="sm" variant="ghost" icon={Download} onClick={() => evidenceCsv(caseId, f)}>
                    CSV
                  </Btn>
                  <Btn
                    size="sm"
                    onClick={() => {
                      onClose();
                      go('events', { finding: f.id });
                    }}
                  >
                    Open in Events
                  </Btn>
                </span>
              </div>
              <div className="mt-2 max-h-[300px] overflow-auto rounded-lg border border-line">
                <table className="w-full text-[12px]">
                  <caption className="sr-only">Events behind this finding. Press Enter on a row to open the event.</caption>
                  <thead>
                    <tr>
                      {['Time (UTC)', 'Event', 'Source IP', 'Error'].map((h) => (
                        <th key={h} className={cn(TH, 'sticky top-0 h-8 bg-surface')}>
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {f.evidence_events.map((e) => (
                      <tr key={e.event_id} onClick={() => openEvent(e.event_id)} {...rowProps(() => openEvent(e.event_id))} className={cn('cursor-pointer hover:bg-surface-2/60', rowFocus)}>
                        <td className="border-b border-line/70 px-3 py-1 font-mono text-[11.5px] whitespace-nowrap text-ink-2">{ts(e.event_time, { seconds: true })}</td>
                        <td className="border-b border-line/70 px-3 py-1">
                          <span className="text-ink">{e.event_name}</span> <span className="text-ink-3">{e.event_source}</span>
                        </td>
                        <td className="border-b border-line/70 px-3 py-1 font-mono text-[11.5px]">{e.source_ip}</td>
                        <td className={cn('border-b border-line/70 px-3 py-1', e.error_code ? 'text-aws-error' : 'text-ink-3')}>{e.error_code ?? '-'}</td>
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
      </div>
    </Drawer>
  );
}

const PHASE = { now: 'Now', clean: 'Clean up', prevent: 'Prevent' };
function Plan({ plan, attackId }) {
  return (
    <div className="mt-4 border-t border-line pt-3">
      <p className="text-[12px] font-semibold text-ink">Remediation plan for {attackId}</p>
      <div className="mt-1.5 grid gap-3 sm:grid-cols-3">
        {plan.map((p) => (
          <div key={p.phase} className="min-w-0">
            <p className="text-[12px] font-medium text-ink-3">{PHASE[p.phase] ?? p.phase}</p>
            <ul className="mt-1 flex flex-col gap-1 text-[12px] text-ink-2">
              {p.steps.map((s) => (
                <li key={s.key} className="flex gap-1.5">
                  {s.done ? <CheckCircle2 aria-hidden="true" className="mt-0.5 size-3.5 shrink-0 text-aws-success" /> : <span aria-hidden="true" className="mt-[7px] size-1 shrink-0 rounded-full bg-ink-3" />}
                  <span className={cn(s.done && 'text-ink-3 line-through')}>{s.label}</span>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <Link to={`/assessment/attacks/${attackId}#plan`} className="mt-3 inline-flex items-center gap-1 text-[12px] font-medium text-ink underline-offset-4 hover:underline">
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
      <section className="flex flex-wrap items-start gap-3 rounded-lg border border-line p-3 text-[12.5px]">
        <ShieldCheck aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-aws-success" />
        <p className="min-w-0 flex-1 text-ink-2">
          <b className="font-semibold text-ink">Reviewed and cleared</b> by {f.cleared.by}
          {f.cleared.at ? ` on ${ts(f.cleared.at)} UTC` : ''}. {f.cleared.note}
        </p>
        <Btn size="sm" icon={RotateCcw} loading={busy} onClick={() => act('open')}>
          Reopen
        </Btn>
      </section>
    );
  }
  return (
    <section className="rounded-lg border border-dashed border-line-strong p-3">
      {open ? (
        <div className="flex flex-col gap-2">
          <label htmlFor="disp-note" className="text-[12.5px] font-medium text-ink">
            Why is this expected?
          </label>
          <Textarea id="disp-note" rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Confirmed with the owner: vendor access window, closed on 4 Dec." />
          <div className="flex justify-end gap-2">
            <Btn size="sm" variant="ghost" onClick={() => setOpen(false)}>
              Cancel
            </Btn>
            <Btn size="sm" variant="default" loading={busy} disabled={!note.trim()} onClick={() => act('expected')}>
              Mark as expected
            </Btn>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-2 text-[12.5px] text-ink-3">
          <span>Confirmed with the owner that this is expected?</span>
          <Btn size="sm" icon={ShieldCheck} onClick={() => setOpen(true)}>
            Mark as expected
          </Btn>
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
    <h3 className="flex items-center gap-1.5 text-[13px] font-semibold text-ink">
      {Icon && <Icon aria-hidden="true" className="size-3.5 text-ink-3" />}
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
