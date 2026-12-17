import { useEffect, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { cn } from '../../ui/cn';
import { Kbd, Popover, PopoverContent, PopoverTrigger } from './kit';

/*
 * The case's sections as plain underlined tabs, the way AWS, Defender and
 * Datadog lay out a record page. WAI-ARIA tabs pattern: one tab stop, arrow
 * keys move between tabs, Home and End jump to the ends, 1-5 open a section
 * from anywhere. Below 640px the strip becomes a native select, which every
 * screen reader and phone already knows how to use.
 */
export const SECTIONS = [
  { value: 'overview', label: 'Overview' },
  { value: 'findings', label: 'Findings' },
  { value: 'identities', label: 'Identities' },
  { value: 'events', label: 'Events' },
  { value: 'files', label: 'Files' },
];
export const tabId = (v) => `case-tab-${v}`;
export const PANEL_ID = 'case-panel';

export const typing = () => /input|textarea|select/i.test(document.activeElement?.tagName ?? '') || document.activeElement?.isContentEditable;
export const modalOpen = () => Boolean(document.querySelector('[role="dialog"][aria-modal="true"]'));

export function CaseTabs({ value, onChange, counts, critical }) {
  const refs = useRef({});
  const [help, setHelp] = useState(false);
  /* 1-5 open a section; ? lists the shortcuts. */
  useEffect(() => {
    const on = (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey || typing() || modalOpen()) return;
      if (e.key === '?') {
        e.preventDefault();
        setHelp((h) => !h);
        return;
      }
      const i = Number(e.key) - 1;
      if (i >= 0 && i < SECTIONS.length) {
        e.preventDefault();
        onChange(SECTIONS[i].value);
      }
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, [onChange]);

  const move = (e, i) => {
    const last = SECTIONS.length - 1;
    const next = e.key === 'ArrowRight' ? (i === last ? 0 : i + 1) : e.key === 'ArrowLeft' ? (i === 0 ? last : i - 1) : e.key === 'Home' ? 0 : e.key === 'End' ? last : null;
    if (next == null) return;
    e.preventDefault();
    const v = SECTIONS[next].value;
    onChange(v);
    refs.current[v]?.focus();
  };
  const known = SECTIONS.some((x) => x.value === value);
  const label = (t) => (counts[t.value] != null ? `${t.label} (${counts[t.value]})` : t.label);

  return (
    <div className="flex items-end gap-4">
      <div role="tablist" aria-label="Case sections" className="hidden min-w-0 flex-1 gap-6 sm:flex">
        {SECTIONS.map((t, i) => {
          const on = value === t.value;
          const count = counts[t.value];
          const hot = critical > 0 && t.value === 'findings';
          return (
            <button
              key={t.value}
              ref={(el) => (refs.current[t.value] = el)}
              id={tabId(t.value)}
              type="button"
              role="tab"
              aria-selected={on}
              aria-controls={PANEL_ID}
              tabIndex={on || (!known && i === 0) ? 0 : -1}
              aria-keyshortcuts={String(i + 1)}
              onClick={() => onChange(t.value)}
              onKeyDown={(e) => move(e, i)}
              className={cn(
                'relative -mb-px flex h-10 shrink-0 items-center gap-1 border-b-2 text-[13px] whitespace-nowrap outline-offset-[-2px]',
                on ? 'border-ink font-medium text-ink' : 'border-transparent text-ink-3 hover:border-line-strong hover:text-ink',
              )}
            >
              {t.label}
              {count != null && (
                <span className={cn('tabular-nums', hot ? 'text-sev-critical-ink' : 'text-ink-3', on && !hot && 'text-ink-2')}>
                  ({count}){hot && <span className="sr-only">, {critical} critical</span>}
                </span>
              )}
            </button>
          );
        })}
      </div>
      <div className="flex flex-1 items-center gap-2 py-2 sm:hidden">
        <label htmlFor="case-section" className="text-[12px] text-ink-3">
          Section
        </label>
        <span className="relative min-w-0 flex-1">
          <select id="case-section" value={known ? value : ''} onChange={(e) => onChange(e.target.value)} className="h-9 w-full appearance-none rounded-md border border-line-strong bg-surface pr-8 pl-3 text-[13px] font-medium text-ink">
            {!known && <option value="">Add logs</option>}
            {SECTIONS.map((t) => (
              <option key={t.value} value={t.value}>
                {label(t)}
              </option>
            ))}
          </select>
          <ChevronDown aria-hidden="true" className="pointer-events-none absolute top-1/2 right-2.5 size-4 -translate-y-1/2 text-ink-3" />
        </span>
      </div>
      <Shortcuts open={help} onOpenChange={setHelp} />
    </div>
  );
}

const KEYS = [
  [['1', '–', '5'], 'Open a section'],
  [['←', '→'], 'Next or previous tab (on the tabs)'],
  [['J', 'K'], 'Next or previous attack (Overview)'],
  [['/'], 'Search the open table'],
  [['Enter'], 'Open the focused row'],
  [['Esc'], 'Close a panel or menu'],
  [['?'], 'Show this list'],
];
function Shortcuts({ open, onOpenChange }) {
  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger asChild>
        <button type="button" className="mb-2 hidden h-7 shrink-0 items-center gap-1.5 rounded-md px-1.5 text-[12px] text-ink-3 hover:text-ink sm:inline-flex" aria-keyshortcuts="?">
          Shortcuts <Kbd>?</Kbd>
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[300px] p-3">
        <p className="text-[12.5px] font-semibold text-ink">Keyboard shortcuts</p>
        <dl className="mt-2 flex flex-col gap-1.5 text-[12px]">
          {KEYS.map(([keys, what]) => (
            <div key={what} className="flex items-center justify-between gap-3">
              <dt className="text-ink-2">{what}</dt>
              <dd className="flex shrink-0 items-center gap-1">
                {keys.map((k) =>
                  k === '–' ? (
                    <span key={k} className="text-ink-3">
                      –
                    </span>
                  ) : (
                    <Kbd key={k}>{k}</Kbd>
                  ),
                )}
              </dd>
            </div>
          ))}
        </dl>
      </PopoverContent>
    </Popover>
  );
}
