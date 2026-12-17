import { useMemo, useRef, useState } from 'react';
import { CalendarClock, ChevronDown, Search, X } from 'lucide-react';
import { fetchEventValues } from '../../lib/api/cases';
import { useQuery } from '../../lib/hooks';
import { Btn } from './kit';
import { FloatingPanel } from '../../ui/Floating';
import { cn } from '../../ui/cn';
import { n, short, ts } from './caseKit';

/*
 * The Events filter bar, after the AWS console's property filter: type a
 * property (Region), pick = or ≠, pick a value from the case, and it becomes
 * a token. Free text searches. Every token lives in the URL, so a filtered
 * view can be shared and the other tabs can open it.
 */
export const PROPS = [
  { k: 'actor', label: 'Identity', fmt: short },
  { k: 'event_name', label: 'Event name' },
  { k: 'source', label: 'Service' },
  { k: 'ip', label: 'Source IP' },
  { k: 'region', label: 'Region' },
  { k: 'error', label: 'Error code' },
  { k: 'account', label: 'Account' },
  { k: 'type', label: 'Identity type' },
  { k: 'session', label: 'Session' },
  { k: 'key', label: 'Access key' },
  {
    k: 'errors',
    label: 'Result',
    fixed: [{ value: '1', label: 'Failed (has an error code)' }],
    eqOnly: true,
  },
  {
    k: 'writes',
    label: 'Access',
    fixed: [{ value: '1', label: 'Write (changes something)' }],
    eqOnly: true,
  },
];
const BY_KEY = Object.fromEntries(PROPS.map((p) => [p.k, p]));
/* Tokens other tabs can set but the bar does not offer as properties. */
const EXTRA = { finding: 'Finding', file: 'File', q: 'Contains' };
export const RANGE_LABEL = {
  '1h': 'Last hour',
  '6h': 'Last 6 hours',
  '24h': 'Last 24 hours',
  '7d': 'Last 7 days',
  '30d': 'Last 30 days',
};

/* Every URL key the bar can set or clear. */
export const EVENT_FILTER_KEYS = [...PROPS.flatMap((p) => (p.eqOnly ? [p.k] : [p.k, `not_${p.k}`])), ...Object.keys(EXTRA), 'from', 'to', 'range'];

export function tokensOf(filters) {
  const out = [];
  for (const [key, value] of Object.entries(filters)) {
    if (!value) continue;
    const not = key.startsWith('not_');
    const k = not ? key.slice(4) : key;
    const p = BY_KEY[k];
    if (p)
      out.push({
        key,
        label: p.label,
        op: not ? '≠' : '=',
        value: p.fixed ? (p.fixed.find((f) => f.value === value)?.label.split(' (')[0] ?? value) : p.fmt ? p.fmt(value) : value,
        raw: value,
      });
    else if (EXTRA[k])
      out.push({
        key,
        label: EXTRA[k],
        op: k === 'q' ? ':' : '=',
        value: k === 'file' ? value.split('/').pop() : value,
        raw: value,
      });
  }
  return out;
}

export function FilterBar({ caseId, filters, setFilters, matches, all }) {
  const [text, setText] = useState('');
  const [prop, setProp] = useState(null);
  const [op, setOp] = useState('=');
  const [open, setOpen] = useState(false);
  const [hi, setHi] = useState(0);
  const boxRef = useRef(null);
  const inputRef = useRef(null);

  /* Values come from the case, counted within the other active filters. */
  const sig = JSON.stringify(filters);
  const values = useQuery((signal) => (prop && !prop.fixed && open ? fetchEventValues(caseId, prop.k, filters, signal) : Promise.resolve(null)), [caseId, prop?.k, open, sig]);

  const options = useMemo(() => {
    const t = text.trim().toLowerCase();
    if (!prop) {
      const props = PROPS.filter((p) => !t || p.label.toLowerCase().includes(t)).map((p) => ({ kind: 'prop', p, label: p.label }));
      /* A matching property comes first (Reg → Region); free text after. */
      return t ? [...props, { kind: 'text', label: `Search for "${text.trim()}"` }] : props;
    }
    const list = prop.fixed ?? values.data?.values ?? [];
    const vals = list
      .filter(
        (v) =>
          !t ||
          String(v.label ?? v.value)
            .toLowerCase()
            .includes(t),
      )
      .slice(0, 60)
      .map((v) => ({
        kind: 'value',
        value: v.value,
        label: v.label ?? (prop.fmt ? prop.fmt(v.value) : v.value),
        count: v.count,
      }));
    if (t && !prop.fixed && !vals.some((v) => v.value.toLowerCase() === t))
      vals.unshift({
        kind: 'value',
        value: text.trim(),
        label: `Use "${text.trim()}"`,
      });
    return vals;
  }, [prop, text, values.data]);

  const choose = (o) => {
    if (!o) return;
    if (o.kind === 'text') {
      setFilters({ q: text.trim() });
      setText('');
      setOpen(false);
    } else if (o.kind === 'prop') {
      setProp(o.p);
      setOp('=');
      setText('');
      setHi(0);
      inputRef.current?.focus();
    } else {
      const k = prop.k;
      setFilters({
        [k]: op === '=' ? o.value : undefined,
        ...(prop.eqOnly ? {} : { [`not_${k}`]: op === '≠' ? o.value : undefined }),
      });
      setProp(null);
      setText('');
      setOpen(false);
    }
  };
  const onKey = (e) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setOpen(true);
      setHi((h) => Math.min(options.length - 1, h + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHi((h) => Math.max(0, h - 1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (!prop && !text.trim()) return;
      choose(options[hi]);
    } else if (e.key === 'Backspace' && !text && prop) {
      setProp(null);
      setHi(0);
    }
  };

  const tokens = tokensOf(filters);
  const clearAll = () => setFilters(Object.fromEntries(EVENT_FILTER_KEYS.map((k) => [k, undefined])));
  const placeholder = prop ? `Choose or type a ${prop.label.toLowerCase()}` : 'Filter events by property or search';

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <div
          ref={boxRef}
          className="flex h-8 w-full min-w-0 flex-none items-center gap-1.5 rounded-md border border-line bg-surface px-2.5 shadow-xs focus-within:border-ink-3 focus-within:ring-2 focus-within:ring-ink-3/20 sm:w-auto sm:max-w-[560px] sm:flex-1"
        >
          <Search aria-hidden="true" className="size-3.5 shrink-0 text-ink-3" />
          {prop && (
            <span className="flex shrink-0 items-center gap-1 text-[12px] text-ink">
              <span className="font-medium">{prop.label}</span>
              {prop.eqOnly ? (
                <span className="text-ink-3">=</span>
              ) : (
                <button
                  type="button"
                  onClick={() => setOp((o) => (o === '=' ? '≠' : '='))}
                  title="Switch between equals and does not equal"
                  className="rounded-[4px] border border-line bg-surface-2 px-1 font-mono text-[12px] text-ink hover:bg-surface-3"
                >
                  {op}
                </button>
              )}
            </span>
          )}
          <input
            ref={inputRef}
            type="search"
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              setOpen(true);
              setHi(0);
            }}
            onFocus={() => setOpen(true)}
            onKeyDown={onKey}
            placeholder={placeholder}
            aria-label="Filter events"
            aria-expanded={open}
            role="combobox"
            aria-autocomplete="list"
            className="h-full min-w-0 flex-1 bg-transparent text-[12.5px] text-ink outline-none placeholder:text-ink-3 focus-visible:rounded-none focus-visible:shadow-none [&::-webkit-search-cancel-button]:hidden"
          />
          {(text || prop) && (
            <button
              type="button"
              aria-label="Clear what you typed"
              onClick={() => {
                setText('');
                setProp(null);
                inputRef.current?.focus();
              }}
              className="grid size-5 place-items-center rounded-full text-ink-3 hover:bg-surface-3 hover:text-ink"
            >
              <X aria-hidden="true" className="size-3.5" />
            </button>
          )}
        </div>
        <RangePicker filters={filters} setFilters={setFilters} />
        <span role="status" className="ml-auto text-[12px] whitespace-nowrap text-ink-3 tabular-nums">
          {matches == null ? '' : tokens.length || filters.range || filters.from || filters.to ? `${n(matches)} of ${n(all)} events` : `${n(all)} events`}
        </span>
      </div>
      <FloatingPanel anchorRef={boxRef} open={open && options.length > 0} onClose={() => setOpen(false)} align="start" minWidthOfAnchor className="max-h-[360px] overflow-auto rounded-lg border border-line bg-surface p-1 shadow-lg">
        <p className="px-2 pt-1 pb-1.5 text-[11px] font-medium text-ink-3">{prop ? `${prop.label} values${values.status === 'loading' && !values.data ? ' …' : ''}` : 'Properties'}</p>
        <ul role="listbox" aria-label={prop ? `${prop.label} values` : 'Properties'}>
          {options.map((o, i) => (
            <li key={`${o.kind}:${o.value ?? o.label}`} role="option" aria-selected={i === hi}>
              <button
                type="button"
                onMouseEnter={() => setHi(i)}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => choose(o)}
                className={cn('flex w-full items-center gap-3 rounded-md px-2 py-1.5 text-left text-[12.5px]', i === hi ? 'bg-surface-2 text-ink' : 'text-ink-2')}
              >
                <span className={cn('min-w-0 flex-1 truncate', (prop?.k === 'actor' || prop?.k === 'ip' || prop?.k === 'key') && o.kind === 'value' && 'font-mono text-[11.5px]')}>
                  {prop && o.kind === 'value' && !o.label.startsWith('Use "') && (
                    <span className="mr-1 text-ink-3">
                      {prop.label} {op}
                    </span>
                  )}
                  {o.label}
                </span>
                {o.count != null && (
                  <span className="shrink-0 text-[11.5px] text-ink-3" data-numeric="">
                    {n(o.count)}
                  </span>
                )}
              </button>
            </li>
          ))}
        </ul>
      </FloatingPanel>
      {tokens.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          {tokens.map((t) => (
            <span key={t.key} className="inline-flex h-6 max-w-full items-stretch overflow-hidden rounded-md border border-line bg-surface-2 text-[12px] text-ink">
              <span className="flex min-w-0 items-center pr-1.5 pl-2" title={`${t.label} ${t.op} ${t.raw}`}>
                <span className="truncate">
                  <span className="text-ink-3">{t.label}</span> <span className="font-medium text-ink-2">{t.op}</span>{' '}
                  <span className={cn(['actor', 'not_actor', 'ip', 'not_ip', 'key', 'not_key'].includes(t.key) && 'font-mono text-[11.5px]')}>{t.value}</span>
                </span>
              </span>
              <button
                type="button"
                aria-label={`Remove filter ${t.label} ${t.op} ${t.value}`}
                onClick={() => setFilters({ [t.key]: undefined })}
                className="flex items-center border-l border-line px-1.5 text-ink-3 hover:bg-surface-3 hover:text-ink focus-visible:rounded-none"
              >
                <X aria-hidden="true" className="size-3" />
              </button>
            </span>
          ))}
          <button type="button" onClick={clearAll} className="inline-flex h-6 items-center gap-1 rounded-md px-2 text-[12px] font-medium text-ink-2 hover:bg-surface-2 hover:text-ink">
            Clear filters <X aria-hidden="true" className="size-3" />
          </button>
        </div>
      )}
    </div>
  );
}

/* ── Time range ────────────────────────────────────────────────────────── */
const toLocal = (iso) => (iso ? new Date(iso).toISOString().slice(0, 16) : '');
function rangeLabel(f) {
  if (f.range) return RANGE_LABEL[f.range] ?? f.range;
  const fmt = (v) => (String(v).includes('T') ? ts(v) : String(v));
  if (f.from && f.to) return f.from === f.to ? fmt(f.from) : `${fmt(f.from)} → ${fmt(f.to)}`;
  if (f.from) return `From ${fmt(f.from)}`;
  if (f.to) return `Until ${fmt(f.to)}`;
  return 'All time';
}

function RangePicker({ filters, setFilters }) {
  const ref = useRef(null);
  const [open, setOpen] = useState(false);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const active = Boolean(filters.range || filters.from || filters.to);
  const start = () => {
    const day = (v) => (v && !String(v).includes('T') ? `${v}T00:00` : toLocal(v));
    setFrom(day(filters.from));
    setTo(filters.to && !String(filters.to).includes('T') ? `${filters.to}T23:59` : toLocal(filters.to));
    setOpen((o) => !o);
  };
  const pick = (patch) => {
    setFilters({ range: undefined, from: undefined, to: undefined, ...patch });
    setOpen(false);
  };
  return (
    <>
      <button
        ref={ref}
        type="button"
        onClick={start}
        aria-expanded={open}
        className={cn(
          'flex h-8 max-w-full items-center gap-1.5 rounded-md border px-2.5 text-[12.5px] font-medium whitespace-nowrap shadow-xs',
          active ? 'border-line-strong bg-surface-2 text-ink' : 'border-line bg-surface text-ink hover:bg-surface-2',
        )}
      >
        <CalendarClock aria-hidden="true" className="size-3.5 text-ink-3" />
        <span className="truncate">{rangeLabel(filters)}</span>
        <ChevronDown aria-hidden="true" className="size-3.5 text-ink-3" />
      </button>
      <FloatingPanel anchorRef={ref} open={open} onClose={() => setOpen(false)} align="start" className="w-[300px] rounded-lg border border-line bg-surface p-3 shadow-lg">
        <p className="text-[11.5px] font-medium text-ink-3">Relative to the last event in the logs</p>
        <div className="mt-1.5 grid grid-cols-2 gap-1">
          {Object.entries(RANGE_LABEL).map(([k, label]) => (
            <button
              key={k}
              type="button"
              onClick={() => pick({ range: k })}
              className={cn('rounded-md border px-2 py-1 text-left text-[12px]', filters.range === k ? 'border-ink bg-surface-2 font-medium text-ink' : 'border-line text-ink-2 hover:bg-surface-2')}
            >
              {label}
            </button>
          ))}
          <button type="button" onClick={() => pick({})} className={cn('rounded-md border px-2 py-1 text-left text-[12px]', !active ? 'border-ink bg-surface-2 font-medium text-ink' : 'border-line text-ink-2 hover:bg-surface-2')}>
            All time
          </button>
        </div>
        <form
          className="mt-3 border-t border-line pt-2.5"
          onSubmit={(e) => {
            e.preventDefault();
            pick({
              from: from ? `${from}:00Z` : undefined,
              to: to ? `${to}:59Z` : undefined,
            });
          }}
        >
          <p className="text-[11.5px] font-medium text-ink-3">Exact range (UTC)</p>
          <label className="mt-1.5 flex items-center justify-between gap-2 text-[12px] text-ink-2">
            From
            <input type="datetime-local" value={from} onChange={(e) => setFrom(e.target.value)} className="h-7 rounded-md border border-line bg-surface px-1.5 text-[12px] text-ink" />
          </label>
          <label className="mt-1.5 flex items-center justify-between gap-2 text-[12px] text-ink-2">
            To
            <input type="datetime-local" value={to} onChange={(e) => setTo(e.target.value)} className="h-7 rounded-md border border-line bg-surface px-1.5 text-[12px] text-ink" />
          </label>
          <div className="mt-2.5 flex justify-end gap-1.5">
            <Btn size="sm" variant="ghost" onClick={() => setOpen(false)}>
              Cancel
            </Btn>
            <Btn size="sm" variant="default" type="submit">
              Apply
            </Btn>
          </div>
        </form>
      </FloatingPanel>
    </>
  );
}
