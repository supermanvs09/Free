import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Crosshair, ExternalLink, Filter, ShieldCheck, X } from 'lucide-react';
import { SOURCE_LABEL } from '../../lib/api/forensics';
import { formatNumber } from '../../lib/format';
import { Button } from '../../ui/Button';
import { SearchInput, Select } from '../../ui/Field';
import { Tag } from '../../ui/Tag';
import { cn } from '../../ui/cn';
import { OutcomeTag, SeverityTag, bytes, useStamp } from './parts';

const W = { critical: 4, high: 3, medium: 2, low: 1 };
const DOT = { critical: 'bg-critical', high: 'bg-high', medium: 'bg-medium', low: 'bg-low' };
const RAIL = { critical: 'border-l-critical', high: 'border-l-high', medium: 'border-l-medium', low: 'border-l-low' };
const shortArn = (arn) => (arn ? String(arn).replace(/^arn:aws:(iam|sts)::\d+:/, '') : '');
const mitre = (t) => `https://attack.mitre.org/techniques/${t.replace('.', '/')}/`;

/* Findings by event id, worst first: what each piece of evidence is part of. */
function useFindingIndex(findings) {
  return useMemo(() => {
    const map = new Map();
    for (const f of [...findings].sort((a, b) => W[b.severity] - W[a.severity])) for (const id of f.evidence) map.set(id, [...(map.get(id) ?? []), f]);
    return map;
  }, [findings]);
}

/* ── Findings ─────────────────────────────────────────────────────────── */
export function FindingsTab({ findings, onEvidence }) {
  const stamp = useStamp();
  const [sev, setSev] = useState('');
  const shown = findings.filter((f) => !sev || f.severity === sev);
  const count = (s) => findings.filter((f) => f.severity === s).length;
  if (!findings.length) return <Empty text="No finding in this time range." />;
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[12.5px] text-ink-3">Each finding is one detection rule matching in these logs, with the evidence rows behind it. Worst first.</p>
        <div role="group" aria-label="Severity" className="flex flex-wrap gap-1">
          {['', 'critical', 'high', 'medium', 'low'].map((s) => (
            <button key={s || 'all'} type="button" aria-pressed={sev === s} onClick={() => setSev(s)} className={cn('rounded-full border px-2.5 py-1 text-[12px] font-medium', sev === s ? 'border-ink bg-ink text-surface' : 'border-line text-ink-2 hover:text-ink')}>
              {s ? `${s[0].toUpperCase()}${s.slice(1)} ${count(s)}` : `All ${findings.length}`}
            </button>
          ))}
        </div>
      </div>
      {shown.map((f) => (
        <article key={f.id} data-scene="finding" className={cn('rounded-[var(--radius-panel)] border border-l-4 border-line bg-surface px-5 py-4', RAIL[f.severity])}>
          <header className="flex flex-wrap items-start justify-between gap-2">
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <SeverityTag value={f.severity} />
              <h3 className="text-[15px] font-semibold text-ink">{f.name}</h3>
              <span className="text-[12px] text-ink-3">{f.tactic}</span>
            </div>
            <span className="rounded-[6px] border border-line px-1.5 py-0.5 font-mono text-[11px] text-ink-3">{f.rule}</span>
          </header>
          <p className="mt-1.5 text-[13px] text-ink-2">{f.description}</p>
          <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-ink-3">
            <span className="font-mono">
              {stamp(f.first_at)} → {stamp(f.last_at)}
            </span>
            <span data-numeric="">{formatNumber(f.events)} events</span>
            <a href={mitre(f.technique)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 hover:text-brand" title={f.technique_name}>
              MITRE ATT&amp;CK: <span className="font-mono">{f.technique}</span> <ExternalLink aria-hidden="true" className="size-3" />
            </a>
            {f.incident_id && (
              <Link to={`/assessment/incidents/${f.incident_id}`} className="inline-flex items-center gap-1 font-medium text-brand hover:underline">
                Part of {f.incident_id} <ArrowRight aria-hidden="true" className="size-3" />
              </Link>
            )}
          </p>
          {f.disposition && (
            <p className="mt-2 flex items-start gap-2 rounded-[10px] border border-low/35 bg-low-soft/50 px-3 py-2 text-[12px] text-ink-2">
              <ShieldCheck aria-hidden="true" className="mt-0.5 size-3.5 shrink-0 text-low" />
              <span>
                <b className="font-semibold text-ink">Reviewed, expected.</b> {f.disposition.note} ({f.disposition.by})
              </span>
            </p>
          )}
          <dl className="mt-3 grid grid-cols-[max-content_minmax(0,1fr)] gap-x-4 gap-y-1 rounded-[10px] border border-line bg-surface-2/50 px-3.5 py-2.5 text-[12px]">
            {[
              ['IP address', f.details.ip],
              ['Destination', f.details.dest],
              ['Access key', f.details.key],
              ['Principal', f.details.principal],
              ['Resource', f.details.resource],
              ['Region', f.details.region],
              ['User agent', f.details.user_agent],
            ]
              .filter(([, v]) => v.length)
              .map(([k, v]) => (
                <div key={k} className="contents">
                  <dt className="text-ink-3">{k}</dt>
                  <dd className="min-w-0 font-mono break-all text-ink">{v.join(', ')}</dd>
                </div>
              ))}
          </dl>
          <Button size="sm" variant="secondary" icon={Filter} className="mt-3" onClick={() => onEvidence(f)}>
            Show evidence ({f.evidence.length})
          </Button>
        </article>
      ))}
    </div>
  );
}

/* ── Timeline: the evidence of every finding, in order ───────────────── */
export function TimelineTab({ events, findings, onOpen, onAround }) {
  const stamp = useStamp();
  const index = useFindingIndex(findings);
  const rows = events.filter((e) => index.has(e.id) || e.responder);
  if (!rows.length) return <Empty text="No flagged event in this time range." />;
  return (
    <div className="rounded-[var(--radius-panel)] border border-line bg-surface px-5 py-4">
      <p className="text-[12.5px] text-ink-3">Every evidence event of every finding, in order, with the containment calls responders made. Select an event for its full record; the target icon zooms the time range to it.</p>
      <ol className="mt-3">
        {rows.map((e, k) => {
          const fs = index.get(e.id) ?? [];
          const worst = e.responder ? 'low' : fs[0]?.severity ?? 'low';
          const d = stamp(e.at).slice(0, 10);
          const head = k === 0 || stamp(rows[k - 1].at).slice(0, 10) !== d;
          return (
            <li key={e.id}>
              {head && <p className="mt-3 mb-1 pl-6 text-[11px] font-semibold tracking-wide text-ink-3 uppercase first:mt-0">{d}</p>}
              <div className="relative flex gap-3 border-l border-line pb-3 pl-5">
                <span aria-hidden="true" className={cn('absolute top-1.5 -left-[5px] size-2.5 rounded-full ring-2 ring-surface', DOT[worst])} />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-[12px] text-ink-3">{stamp(e.at, { date: false })}</span>
                    {e.responder ? <Tag tone="low" size="sm">Containment</Tag> : <SeverityTag value={worst} />}
                    <button type="button" onClick={() => onOpen(e.id)} className="min-w-0 text-left text-[13px] font-semibold text-ink hover:text-brand">
                      {e.responder ? e.summary ?? e.event_name : fs.map((f) => f.name).join(' · ')}
                    </button>
                  </div>
                  <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[12px] text-ink-3">
                    <span className="font-mono font-semibold text-ink-2">{e.event_name}</span>
                    {e.count > 1 && <span data-numeric="">×{formatNumber(e.count)}</span>}
                    <span className="font-mono">{shortArn(e.principal?.arn) || '-'}</span>
                    {e.source_ip && <span className="font-mono">· {e.source_ip}</span>}
                    {e.region && <span>· {e.region}</span>}
                    {e.outcome !== 'Success' && !e.responder && <span className="text-ink-2">· {e.outcome}</span>}
                    <button type="button" onClick={() => onAround(e.at)} aria-label="Zoom the time range to this event" title="Zoom to ±15 min" className="rounded p-0.5 text-ink-3 hover:text-brand">
                      <Crosshair aria-hidden="true" className="size-3.5" />
                    </button>
                  </p>
                </div>
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

/* ── Entities: pivot on a principal, key, address, region, resource, agent ─ */
const KINDS = [
  { key: 'principal', label: 'Principals', of: (e) => e.principal?.arn },
  { key: 'key', label: 'Access keys', of: (e) => e.principal?.access_key_id },
  { key: 'ip', label: 'IP addresses', of: (e) => e.source_ip },
  { key: 'region', label: 'Regions', of: (e) => e.region },
  { key: 'resource', label: 'Resources', of: (e) => e.resource },
  { key: 'ua', label: 'User agents', of: (e) => e.user_agent },
];
export function EntitiesTab({ events, findings, onShow }) {
  const stamp = useStamp();
  const [kind, setKind] = useState('principal');
  const [q, setQ] = useState('');
  const index = useFindingIndex(findings);
  const tables = useMemo(() => {
    const out = {};
    for (const k of KINDS) {
      const map = new Map();
      for (const e of events) {
        const v = k.of(e);
        if (!v) continue;
        const row = map.get(v) ?? { value: v, events: 0, errors: 0, first: e.at, last: e.at, sev: null, with: new Set() };
        row.events += e.count;
        if (e.outcome !== 'Success' && !e.responder && e.source !== 'vpc-flow' && e.source !== 'code-scan') row.errors += e.count;
        if (e.at < row.first) row.first = e.at;
        if ((e.end_at ?? e.at) > row.last) row.last = e.end_at ?? e.at;
        const f = index.get(e.id)?.[0];
        if (f && (!row.sev || W[f.severity] > W[row.sev])) row.sev = f.severity;
        for (const o of KINDS) if (o.key !== k.key && o.key !== 'ua') {
          const w = o.of(e);
          if (w && row.with.size < 8) row.with.add(o.key === 'principal' ? shortArn(w) : w);
        }
        map.set(v, row);
      }
      out[k.key] = [...map.values()].sort((a, b) => (W[b.sev] ?? 0) - (W[a.sev] ?? 0) || b.events - a.events);
    }
    return out;
  }, [events, index]);
  const rows = tables[kind].filter((r) => !q || r.value.toLowerCase().includes(q.toLowerCase()));
  return (
    <div className="rounded-[var(--radius-panel)] border border-line bg-surface">
      <div className="flex flex-wrap items-center gap-3 border-b border-line px-4 py-3">
        <div role="group" aria-label="Entity type" className="flex flex-wrap gap-1 rounded-[10px] border border-line p-0.5">
          {KINDS.map((k) => (
            <button key={k.key} type="button" aria-pressed={kind === k.key} onClick={() => setKind(k.key)} className={cn('rounded-[8px] px-2.5 py-1 text-[12.5px] font-medium', kind === k.key ? 'bg-surface-2 text-ink' : 'text-ink-3 hover:text-ink')}>
              {k.label} <span className="text-ink-3">{tables[k.key].length}</span>
            </button>
          ))}
        </div>
        <SearchInput size="sm" value={q} onChange={setQ} placeholder="Filter entities…" className="w-full min-w-0 sm:w-72" aria-label="Filter entities" />
      </div>
      <p className="px-4 pt-3 text-[12px] text-ink-3">Every principal, key, address, region, resource and user agent in these logs. Show events pivots the event list onto one.</p>
      {rows.length === 0 ? (
        <Empty text="Nothing matches." bare />
      ) : (
        <div className="overflow-x-auto">
          <table className="mt-2 w-full min-w-[860px] text-left text-[12.5px]">
            <thead className="text-[11px] tracking-wide text-ink-3 uppercase">
              <tr className="border-b border-line">
                <th className="px-4 py-2 font-semibold">Entity</th>
                <th className="px-3 py-2 text-right font-semibold">Events</th>
                <th className="px-3 py-2 text-right font-semibold">Errors</th>
                <th className="px-3 py-2 font-semibold">First seen</th>
                <th className="px-3 py-2 font-semibold">Last seen</th>
                <th className="px-3 py-2 font-semibold">Seen with</th>
                <th className="px-4 py-2" />
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {rows.map((r) => (
                <tr key={r.value} className={cn(r.sev && r.sev !== 'low' && 'bg-critical-soft/15')}>
                  <td className="max-w-[340px] px-4 py-2.5 align-top">
                    <span className="block font-mono break-all text-ink">{kind === 'ua' ? r.value.slice(0, 120) + (r.value.length > 120 ? '…' : '') : r.value}</span>
                    {r.sev && (
                      <span className="mt-1 flex items-center gap-1.5 text-[11.5px] text-ink-3">
                        <SeverityTag value={r.sev} /> <span className="whitespace-nowrap">In findings</span>
                      </span>
                    )}
                  </td>
                  <td className="px-3 py-2.5 text-right align-top" data-numeric="">
                    {formatNumber(r.events)}
                  </td>
                  <td className="px-3 py-2.5 text-right align-top text-ink-2" data-numeric="">
                    {r.errors ? formatNumber(r.errors) : ''}
                  </td>
                  <td className="px-3 py-2.5 align-top font-mono whitespace-nowrap">{stamp(r.first)}</td>
                  <td className="px-3 py-2.5 align-top font-mono whitespace-nowrap">{stamp(r.last)}</td>
                  <td className="px-3 py-2.5 align-top">
                    <span className="flex flex-wrap gap-1">
                      {[...r.with].map((w) => (
                        <span key={w} className="max-w-[220px] truncate rounded-[6px] border border-line bg-surface-2 px-1.5 py-0.5 font-mono text-[11px] text-ink-2" title={w}>
                          {w}
                        </span>
                      ))}
                    </span>
                  </td>
                  <td className="px-4 py-2.5 text-right align-top">
                    <Button size="sm" variant="ghost" icon={Filter} onClick={() => onShow(kind === 'principal' ? shortArn(r.value).split('/').pop() : r.value)}>
                      Show events
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

/* ── Events: everything in the window, normal activity included ───────── */
const WRITE = /^(Create|Put|Delete|Update|Attach|Detach|Run|Start|Stop|Copy|Modify|Invoke|Assume|Send|Set|Tag|Untag|Enable|Disable|Revoke|Authorize|Import|Export|Restore|REST\.PUT|REST\.POST|REST\.DELETE)/;
export function EventsTab({ events, findings, evidence, clearEvidence, initialQuery, onOpen, onAround }) {
  const stamp = useStamp();
  const [q, setQ] = useState(initialQuery);
  const [source, setSource] = useState('');
  const [onlyFindings, setOnlyFindings] = useState(false);
  const [onlyErrors, setOnlyErrors] = useState(false);
  const [onlyWrites, setOnlyWrites] = useState(false);
  const [limit, setLimit] = useState(100);
  const index = useFindingIndex(findings);
  const ids = evidence ? new Set(evidence.ids) : null;
  const rows = events
    .filter((e) => !ids || ids.has(e.id))
    .filter((e) => !source || e.source === source)
    .filter((e) => !onlyFindings || index.has(e.id))
    .filter((e) => !onlyErrors || (e.outcome !== 'Success' && !['vpc-flow', 'code-scan'].includes(e.source)))
    .filter((e) => !onlyWrites || WRITE.test(e.event_name))
    .filter((e) => {
      if (!q) return true;
      const s = q.toLowerCase();
      return [e.event_name, e.service, e.source_ip, e.dest_ip, e.principal?.arn, e.principal?.access_key_id, e.resource, e.region, e.user_agent, e.summary, ...(index.get(e.id) ?? []).map((f) => `${f.rule} ${f.name}`)].some((v) => String(v ?? '').toLowerCase().includes(s));
    })
    .sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  const sources = [...new Set(events.map((e) => e.source))];
  const exportCsv = () => {
    const head = ['time', 'source', 'service', 'event', 'principal', 'access_key', 'source_ip', 'region', 'outcome', 'count', 'resource', 'findings'];
    const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const lines = rows.map((e) => [e.at, e.source, e.service, e.event_name, e.principal?.arn, e.principal?.access_key_id, e.source_ip, e.region, e.outcome, e.count, e.resource, (index.get(e.id) ?? []).map((f) => f.rule).join(' ')].map(esc).join(','));
    save('assessment-events.csv', [head.join(','), ...lines].join('\n'), 'text/csv');
  };
  const exportJson = () => save('assessment-events.json', JSON.stringify({ generated_at: new Date().toISOString(), events: rows.map((e) => ({ ...e, findings: (index.get(e.id) ?? []).map((f) => f.rule) })) }, null, 2), 'application/json');
  return (
    <div className="rounded-[var(--radius-panel)] border border-line bg-surface">
      <div className="flex flex-wrap items-center gap-2.5 border-b border-line px-4 py-3">
        <SearchInput size="sm" value={q} onChange={(v) => (setQ(v), setLimit(100))} placeholder="Filter by event, principal, key, IP, resource, rule…" className="w-full min-w-0 sm:w-96" aria-label="Filter events" />
        <Select size="sm" aria-label="Source" className="w-48" value={source} onChange={(e) => setSource(e.target.value)} placeholder="All sources" options={sources.map((s) => ({ value: s, label: SOURCE_LABEL[s] ?? s }))} />
        {[
          ['In findings only', onlyFindings, setOnlyFindings],
          ['Errors only', onlyErrors, setOnlyErrors],
          ['Writes only', onlyWrites, setOnlyWrites],
        ].map(([label, value, set]) => (
          <label key={label} className="flex items-center gap-1.5 text-[12.5px] text-ink-2">
            <input type="checkbox" checked={value} onChange={(e) => set(e.target.checked)} className="size-3.5 accent-[var(--t-brand)]" />
            {label}
          </label>
        ))}
        <span className="ml-auto flex gap-1.5">
          <Button size="sm" variant="secondary" onClick={exportCsv}>
            CSV
          </Button>
          <Button size="sm" variant="secondary" onClick={exportJson}>
            JSON report
          </Button>
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-2 px-4 pt-3 text-[12px] text-ink-3">
        <span data-numeric="">
          {formatNumber(rows.length)} of {formatNumber(events.length)} events · {formatNumber(rows.reduce((s, e) => s + e.count, 0))} calls
        </span>
        {evidence && (
          <span className="inline-flex items-center gap-1 rounded-full border border-brand/40 bg-info-soft/60 px-2 py-0.5 text-ink-2">
            Evidence of: {evidence.label}
            <button type="button" aria-label="Clear the evidence filter" onClick={clearEvidence} className="rounded-full p-0.5 hover:text-ink">
              <X aria-hidden="true" className="size-3" />
            </button>
          </span>
        )}
      </div>
      {rows.length === 0 ? (
        <Empty text="No event matches these filters." bare />
      ) : (
        <div className="overflow-x-auto">
          <table className="mt-2 w-full min-w-[980px] text-left text-[12.5px]">
            <thead className="text-[11px] tracking-wide text-ink-3 uppercase">
              <tr className="border-b border-line">
                <th className="px-4 py-2 font-semibold">Time</th>
                <th className="px-3 py-2 font-semibold">Source</th>
                <th className="px-3 py-2 font-semibold">Event</th>
                <th className="px-3 py-2 font-semibold">Principal</th>
                <th className="px-3 py-2 font-semibold">IP address</th>
                <th className="px-3 py-2 font-semibold">Region</th>
                <th className="px-3 py-2 font-semibold">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {rows.slice(0, limit).map((e) => {
                const fs = index.get(e.id) ?? [];
                return (
                  <tr key={e.id} onClick={() => onOpen(e.id)} className={cn('cursor-pointer hover:bg-surface-2/60', fs.length && 'bg-critical-soft/15', e.responder && 'bg-low-soft/30')}>
                    <td className="px-4 py-2 font-mono whitespace-nowrap">
                      <span className="inline-flex items-center gap-1.5">
                        {stamp(e.at)}
                        <button type="button" onClick={(ev) => (ev.stopPropagation(), onAround(e.at))} aria-label="Zoom the time range to this event" title="Zoom to ±15 min" className="rounded p-0.5 text-ink-3 hover:text-brand">
                          <Crosshair aria-hidden="true" className="size-3" />
                        </button>
                      </span>
                    </td>
                    <td className="px-3 py-2 whitespace-nowrap text-ink-3">{SOURCE_LABEL[e.source] ?? e.source}</td>
                    <td className="px-3 py-2">
                      <span className="font-semibold text-ink">{e.event_name}</span>
                      {e.count > 1 && <span className="ml-1 text-ink-3">×{formatNumber(e.count)}</span>}
                    </td>
                    <td className="max-w-[240px] truncate px-3 py-2 font-mono text-ink-2" title={e.principal?.arn}>
                      {shortArn(e.principal?.arn) || '-'}
                    </td>
                    <td className="px-3 py-2 font-mono whitespace-nowrap">{e.source_ip ?? '-'}</td>
                    <td className="px-3 py-2 whitespace-nowrap">{e.region ?? '-'}</td>
                    <td className="px-3 py-2">
                      <span className="flex flex-wrap items-center gap-1.5">
                        {e.outcome !== 'Success' || e.responder || ['vpc-flow', 'code-scan'].includes(e.source) ? <OutcomeTag e={e} /> : null}
                        {fs.slice(0, 1).map((f) => (
                          <span key={f.id} className="font-mono text-[11px] text-ink-3">
                            {f.rule}
                          </span>
                        ))}
                        <span className="min-w-0 truncate text-ink-2">{e.summary ?? (e.resource ? `${e.resource}${e.bytes ? ` · ${bytes(e.bytes)}` : ''}` : e.baseline ? 'Normal activity' : '')}</span>
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {rows.length > limit && (
        <button type="button" onClick={() => setLimit((n) => n + 200)} className="w-full border-t border-line px-4 py-2.5 text-[12.5px] font-medium text-brand hover:bg-surface-2/60">
          Show {formatNumber(Math.min(200, rows.length - limit))} more of {formatNumber(rows.length - limit)}
        </button>
      )}
    </div>
  );
}

function save(name, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function Empty({ text, bare = false }) {
  return <p className={cn('px-4 py-8 text-center text-[13px] text-ink-3', !bare && 'rounded-[var(--radius-panel)] border border-line bg-surface')}>{text}</p>;
}
