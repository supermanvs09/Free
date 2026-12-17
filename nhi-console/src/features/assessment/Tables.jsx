import { useState } from 'react';
import { Bot, CircleCheck, CircleHelp, CircleX, Clock3, Copy, FileText, ListFilter, MoreHorizontal, PenLine, ShieldCheck, UserRound } from 'lucide-react';
import { fetchFiles, fetchIdentities } from '../../lib/api/cases';
import { useQuery } from '../../lib/hooks';
import { CopyButton } from '../../ui/Copyable';
import { GridSkeleton } from '../../ui/Skeleton';
import { EmptyState, ErrorState } from '../../ui/States';
import { useToast } from '../../ui/Toast';
import { cn } from '../../ui/cn';
import { Mono, SEV, SEV_ORDER, TD, TH, bytes, n, short, useCaseNav } from './caseKit';
import { Badge, Btn, Card, Facet, Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger, Pager, ResetButton, SevIcon, SortHead, TableSearch, joinList, listOf, rowFocus, rowProps } from './kit';

/* ── Identities ────────────────────────────────────────────────────────── */
const NATURE = { human: 'Human', 'non-human': 'Non-human' };
export function IdentitiesTab({ filters, setFilters }) {
  const { caseId, go } = useCaseNav();
  const { notify } = useToast();
  const nature = listOf(filters.nature).filter((x) => NATURE[x]);
  const kind = listOf(filters.kind);
  const max = listOf(filters.max);
  const sort = filters.sort ?? '';
  const [text, setText] = useState('');
  const q = useQuery((signal) => fetchIdentities(caseId, signal), [caseId]);
  const all = q.data?.identities;
  const rows = (() => {
    if (!all) return null;
    const t = text.trim().toLowerCase();
    const out = all.filter(
      (x) => (!nature.length || nature.includes(x.nature)) && (!kind.length || kind.includes(x.kind)) && (!max.length || max.includes(x.max_severity ?? 'none')) && (!t || `${x.actor} ${x.kind} ${x.origin}`.toLowerCase().includes(t)),
    );
    const key = sort.replace(/^-/, '');
    const dir = sort.startsWith('-') ? -1 : 1;
    if (key) out.sort((a, b) => dir * ((a[key] ?? 0) - (b[key] ?? 0)));
    return out;
  })();
  const tally = (pick) => (all ?? []).reduce((m, x) => ((m[pick(x)] = (m[pick(x)] ?? 0) + 1), m), {});
  const byNature = tally((x) => x.nature);
  const byKind = tally((x) => x.kind);
  const byMax = tally((x) => x.max_severity ?? 'none');
  const onSort = (k) => setFilters({ sort: sort === `-${k}` ? k : sort === k ? undefined : `-${k}` });
  const filtered = nature.length || kind.length || max.length || text;
  const reset = () => {
    setText('');
    setFilters({ nature: undefined, kind: undefined, max: undefined });
  };
  const copy = (v) => {
    navigator.clipboard?.writeText(v);
    notify({ variant: 'success', title: 'Copied', description: v });
  };
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <TableSearch value={text} onChange={setText} placeholder="Filter identities…" />
        <Facet title="Kind" selected={nature} onChange={(v) => setFilters({ nature: joinList(v) })} options={Object.keys(NATURE).map((k) => ({ value: k, label: NATURE[k], count: byNature[k] ?? 0 }))} />
        <Facet
          title="Type"
          selected={kind}
          onChange={(v) => setFilters({ kind: joinList(v) })}
          options={Object.keys(byKind)
            .sort()
            .map((k) => ({ value: k, label: k, count: byKind[k] }))}
        />
        <Facet
          title="Highest finding"
          selected={max}
          onChange={(v) => setFilters({ max: joinList(v) })}
          options={[...SEV_ORDER, 'none'].filter((k) => byMax[k]).map((k) => ({ value: k, label: SEV[k]?.label ?? 'No findings', icon: SEV[k] ? <SevIcon value={k} /> : null, count: byMax[k] }))}
        />
        {filtered && <ResetButton onClick={reset} />}
        <p className="ml-auto hidden max-w-[420px] text-right text-[11.5px] leading-snug text-ink-3 xl:block">Origin is who handed the identity its credentials, worked out from AssumeRole calls in these logs.</p>
      </div>
      <Card className="overflow-hidden">
        {q.isError && !all ? (
          <ErrorState error={q.error} onRetry={q.refetch} compact />
        ) : !rows ? (
          <GridSkeleton columns={9} rows={8} />
        ) : !rows.length ? (
          <div className="flex flex-col items-center gap-1 px-4 py-14 text-center">
            <p className="text-[13px] font-semibold text-ink">No identities match</p>
            {filtered ? (
              <Btn size="sm" className="mt-2" onClick={reset}>
                Clear filters
              </Btn>
            ) : (
              <p className="text-[12.5px] text-ink-3">This case has no events yet.</p>
            )}
          </div>
        ) : (
          <>
            <div className="relative overflow-x-auto">
              <table className="w-full min-w-[1100px] text-[12.5px]">
                <caption className="sr-only">Identities seen in this case. Press Enter on a row to show its events.</caption>
                <thead>
                  <tr>
                    <th scope="col" className={TH}>
                      Identity
                    </th>
                    <th scope="col" className={TH}>
                      Type
                    </th>
                    <SortHead label="Events" k="events" sort={sort} onSort={onSort} align="right" />
                    <SortHead label="Failed" k="errors" sort={sort} onSort={onSort} align="right" />
                    <SortHead label="IPs" k="ips" sort={sort} onSort={onSort} align="right" />
                    <SortHead label="Keys" k="keys" sort={sort} onSort={onSort} align="right" />
                    <SortHead label="Findings" k="findings" sort={sort} onSort={onSort} align="right" />
                    <th scope="col" className={TH}>
                      Origin
                    </th>
                    <th scope="col" className={cn(TH, 'w-[44px]')}>
                      <span className="sr-only">Actions</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((x) => (
                    <tr key={x.actor} onClick={() => go('events', { actor: x.actor })} {...rowProps(() => go('events', { actor: x.actor }))} title="Show this identity's events" className={cn('cursor-pointer hover:bg-surface-2/60', rowFocus)}>
                      <td className={TD}>
                        <span className="flex max-w-[340px] min-w-0 items-center gap-2">
                          <span className="grid size-6 shrink-0 place-items-center rounded-md border border-line text-ink-3">
                            {x.nature === 'human' ? <UserRound aria-hidden="true" className="size-3.5" /> : <Bot aria-hidden="true" className="size-3.5" />}
                          </span>
                          <span className="min-w-0">
                            <Mono className="block truncate text-ink" title={x.actor}>
                              {short(x.actor)}
                            </Mono>
                            <span className="block text-[11px] text-ink-3">{NATURE[x.nature]}</span>
                          </span>
                        </span>
                      </td>
                      <td className={cn(TD, 'whitespace-nowrap')}>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setFilters({ kind: x.kind });
                          }}
                          title={`Show only ${x.kind} identities`}
                          className="rounded-md"
                        >
                          <Badge variant="outline" className="hover:bg-surface-2">
                            {x.kind}
                          </Badge>
                        </button>
                      </td>
                      <Num v={x.events} />
                      <Num v={x.errors} warn={x.errors > 0} onClick={x.errors ? () => go('events', { actor: x.actor, errors: '1' }) : null} title="Show this identity's failed events" />
                      <Num v={x.ips} />
                      <Num v={x.keys} />
                      <td className={cn(TD, 'text-right whitespace-nowrap')}>
                        {x.findings ? (
                          <span className="inline-flex items-center gap-2">
                            <SevIcon value={x.max_severity} />
                            <span className="text-ink tabular-nums">{x.findings}</span>
                          </span>
                        ) : (
                          <span className="text-ink-3">0</span>
                        )}
                      </td>
                      <td className={cn(TD, 'max-w-[260px]')}>
                        <div className="max-w-[260px]">
                          {x.origin === x.actor || x.origin.startsWith('(') || !all.some((y) => y.actor === x.origin) ? (
                            <Mono className={cn('block truncate', (x.origin.startsWith('(') || x.origin === x.actor) && 'font-sans text-ink-3')} title={x.origin}>
                              {x.origin === x.actor ? 'Own credentials' : short(x.origin)}
                            </Mono>
                          ) : (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                go('events', { actor: x.origin });
                              }}
                              title={`${x.origin}\nShow this origin's events`}
                              className="block max-w-full truncate text-left font-mono text-[11.5px] text-ink-2 underline-offset-2 hover:text-ink hover:underline"
                            >
                              {short(x.origin)}
                            </button>
                          )}
                        </div>
                      </td>
                      <td className={cn(TD, 'px-1')} onClick={(e) => e.stopPropagation()}>
                        <Menu>
                          <MenuTrigger asChild>
                            <Btn variant="ghost" size="icon-sm" aria-label={`Actions for ${short(x.actor)}`}>
                              <MoreHorizontal aria-hidden="true" />
                            </Btn>
                          </MenuTrigger>
                          <MenuContent>
                            <MenuItem icon={ListFilter} onSelect={() => go('events', { actor: x.actor })}>
                              Show its {n(x.events)} events
                            </MenuItem>
                            <MenuItem icon={CircleX} disabled={!x.errors} onSelect={() => go('events', { actor: x.actor, errors: '1' })}>
                              Show failed events
                            </MenuItem>
                            <MenuItem icon={PenLine} onSelect={() => go('events', { actor: x.actor, writes: '1' })}>
                              Show write events
                            </MenuItem>
                            <MenuSeparator />
                            <MenuItem icon={Copy} onSelect={() => copy(x.actor)}>
                              Copy identity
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
              {rows.length === all.length ? `${all.length} identities` : `${rows.length} of ${all.length} identities`}
            </div>
          </>
        )}
      </Card>
    </div>
  );
}
function Num({ v, warn, onClick, title }) {
  return (
    <td className={cn(TD, 'text-right tabular-nums', warn ? 'text-aws-error' : v ? 'text-ink' : 'text-ink-3')}>
      {onClick ? (
        <button
          type="button"
          title={title}
          onClick={(e) => {
            e.stopPropagation();
            onClick();
          }}
          className="underline-offset-2 hover:underline"
        >
          {n(v)}
        </button>
      ) : (
        n(v)
      )}
    </td>
  );
}

/* ── Files ─────────────────────────────────────────────────────────────── */
const STATUS = {
  parsed: ['Read', CircleCheck, 'text-aws-success'],
  uploaded: ['Waiting', Clock3, 'text-aws-link'],
  duplicate: ['Duplicate', Copy, 'text-ink-3'],
  digest: ['Digest', ShieldCheck, 'text-ink-2'],
  other: ['Other AWS log', FileText, 'text-ink-2'],
  unknown: ['Not recognised', CircleHelp, 'text-sev-medium-ink'],
  error: ['Error', CircleX, 'text-aws-error'],
};
const PAGE = 100;

export function FilesTab({ filters, setFilters }) {
  const { caseId, go } = useCaseNav();
  const status = listOf(filters.status);
  const fmt = listOf(filters.kind);
  const [text, setText] = useState('');
  const [offset, setOffset] = useState(0);
  const q = useQuery((signal) => fetchFiles(caseId, { limit: 1000000 }, signal), [caseId]);
  const all = q.data?.rows;
  const rows = (() => {
    if (!all) return null;
    const t = text.trim().toLowerCase();
    return all.filter((f) => (!status.length || status.includes(f.status)) && (!fmt.length || fmt.includes(f.format)) && (!t || `${f.rel_path} ${f.sha256 ?? ''} ${f.account ?? ''} ${f.region ?? ''}`.toLowerCase().includes(t)));
  })();
  const counts = q.data?.counts ?? {};
  const byFmt = (all ?? []).reduce((m, f) => ((m[f.format] = (m[f.format] ?? 0) + 1), m), {});
  const filtered = status.length || fmt.length || text;
  const set = (patch) => {
    setOffset(0);
    setFilters(patch);
  };
  const reset = () => {
    setText('');
    set({ status: undefined, kind: undefined });
  };
  const page = rows?.slice(offset, offset + PAGE) ?? [];
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <TableSearch
          value={text}
          onChange={(v) => {
            setOffset(0);
            setText(v);
          }}
          placeholder="Filter by path, SHA-256, account…"
          className="sm:w-[280px]"
        />
        <Facet
          title="Status"
          selected={status}
          onChange={(v) => set({ status: joinList(v) })}
          options={Object.keys(counts).map((k) => {
            const [label, Icon, tone] = STATUS[k] ?? [k, FileText, 'text-ink-3'];
            return { value: k, label, icon: <Icon aria-hidden="true" className={cn('size-3.5', tone)} />, count: counts[k] };
          })}
        />
        <Facet
          title="Kind"
          selected={fmt}
          onChange={(v) => set({ kind: joinList(v) })}
          options={Object.keys(byFmt)
            .sort()
            .map((k) => ({ value: k, label: k, count: byFmt[k] }))}
        />
        {filtered && <ResetButton onClick={reset} />}
        <p className="ml-auto hidden text-[11.5px] text-ink-3 xl:block">Every uploaded file, how it was read, and its SHA-256 for chain of custody.</p>
      </div>
      <Card className="overflow-hidden">
        {q.isError && !all ? (
          <ErrorState error={q.error} onRetry={q.refetch} compact />
        ) : !rows ? (
          <GridSkeleton columns={10} rows={10} />
        ) : !all.length ? (
          <EmptyState compact title="No files" description="Upload logs to add files to this case." />
        ) : !rows.length ? (
          <div className="flex flex-col items-center gap-1 px-4 py-14 text-center">
            <p className="text-[13px] font-semibold text-ink">No files match</p>
            <Btn size="sm" className="mt-2" onClick={reset}>
              Clear filters
            </Btn>
          </div>
        ) : (
          <>
            <div className="relative overflow-x-auto">
              <table className="w-full min-w-[1180px] table-fixed text-[12px]">
                <caption className="sr-only">Log files received for this case. Press Enter on a row to show the events read from it.</caption>
                <colgroup>
                  <col className="w-[52px]" />
                  <col />
                  <col className="w-[118px]" />
                  <col className="w-[132px]" />
                  <col className="w-[72px]" />
                  <col className="w-[60px]" />
                  <col className="w-[116px]" />
                  <col className="w-[70px]" />
                  <col className="w-[148px]" />
                  <col className="w-[150px]" />
                </colgroup>
                <thead>
                  <tr>
                    {['#', 'File', 'Kind', 'Status', 'Events', 'New', 'Account · region', 'Size', 'SHA-256', 'Note'].map((h) => (
                      <th key={h} scope="col" className={cn(TH, ['#', 'Events', 'New', 'Size'].includes(h) && 'text-right')}>
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {page.map((f) => {
                    const open = f.status === 'parsed' && f.new_events > 0 ? () => go('events', { file: f.rel_path }) : null;
                    const [label, Icon, tone] = STATUS[f.status] ?? [f.status, FileText, 'text-ink-3'];
                    return (
                      <tr key={f.id} onClick={open ?? undefined} {...rowProps(open)} title={open ? 'Show the events read from this file' : undefined} className={cn('hover:bg-surface-2/60', open && cn('cursor-pointer', rowFocus))}>
                        <td className={cn(TD, 'py-1.5 text-right text-ink-3 tabular-nums')}>{f.id}</td>
                        <td className={cn(TD, 'py-1.5')}>
                          <Mono className="block truncate text-ink" title={f.rel_path}>
                            {f.account ? f.rel_path.split('/').pop().replace(`${f.account}_`, '') : f.rel_path.split('/').pop()}
                          </Mono>
                          {f.rel_path.includes('/') && !f.rel_path.includes('/CloudTrail') && (
                            <span className="block truncate text-[11px] text-ink-3" title={f.rel_path}>
                              {f.rel_path.split('/').slice(0, -1).join('/')}
                            </span>
                          )}
                        </td>
                        <td className={cn(TD, 'truncate py-1.5 text-ink-2')} title={f.format}>
                          {f.format.replace('CloudTrail trail file', 'Trail file').replace('CloudTrail digest file', 'Digest file')}
                        </td>
                        <td className={cn(TD, 'py-1.5 whitespace-nowrap')}>
                          <span className="inline-flex items-center gap-1.5 text-ink">
                            <Icon aria-hidden="true" className={cn('size-3.5', tone)} />
                            {label}
                          </span>
                        </td>
                        <td className={cn(TD, 'py-1.5 text-right tabular-nums')}>{f.records == null ? '-' : n(f.records)}</td>
                        <td className={cn(TD, 'py-1.5 text-right tabular-nums')}>{open ? <span className="font-medium text-ink underline decoration-line-strong underline-offset-2">{n(f.new_events)}</span> : n(f.new_events)}</td>
                        <td className={cn(TD, 'truncate py-1.5')}>
                          <span className="font-mono text-[11.5px]">{f.account ?? '-'}</span>
                          {f.region && <span className="block text-[11px] text-ink-3">{f.region}</span>}
                        </td>
                        <td className={cn(TD, 'py-1.5 text-right whitespace-nowrap text-ink-2 tabular-nums')}>{bytes(f.size)}</td>
                        <td className={cn(TD, 'py-1.5')} onClick={(e) => e.stopPropagation()}>
                          {f.sha256 ? (
                            <span className="flex items-center gap-1">
                              <Mono title={f.sha256}>{f.sha256.slice(0, 12)}…</Mono>
                              <CopyButton value={f.sha256} label="Copy SHA-256" size="sm" />
                            </span>
                          ) : (
                            <span className="text-ink-3">Too large to hash here</span>
                          )}
                        </td>
                        <td className={cn(TD, 'truncate py-1.5 text-ink-3')} title={f.note ?? ''}>
                          {f.note ?? ''}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <Pager offset={offset} page={PAGE} total={rows.length} onChange={setOffset} unit="files" />
          </>
        )}
      </Card>
    </div>
  );
}
