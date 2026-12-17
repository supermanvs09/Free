import { useEffect, useRef } from 'react';
import { Fingerprint, Files, Gauge, Keyboard, ScrollText, ShieldAlert } from 'lucide-react';
import { cn } from '../../ui/cn';
import { Kbd, Popover, PopoverContent, PopoverTrigger } from './kit';

/*
 * The case's sections as a sticky segmented bar. It follows the WAI-ARIA tabs
 * pattern: one tab stop, arrow keys move between tabs, Home and End jump to
 * the ends, and 1-5 open a section from anywhere on the page.
 */
export const SECTIONS = [
  { value: 'overview', label: 'Overview', icon: Gauge },
  { value: 'findings', label: 'Findings', icon: ShieldAlert },
  { value: 'identities', label: 'Identities', icon: Fingerprint },
  { value: 'events', label: 'Events', icon: ScrollText },
  { value: 'files', label: 'Files', icon: Files },
];
export const tabId = (v) => `case-tab-${v}`;
export const PANEL_ID = 'case-panel';

const typing = () => /input|textarea|select/i.test(document.activeElement?.tagName ?? '') || document.activeElement?.isContentEditable;

export function CaseTabs({ value, onChange, counts, alert }) {
  const refs = useRef({});
  /* 1-5 jump to a section when nothing is being typed. */
  useEffect(() => {
    const on = (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey || typing() || document.querySelector('[role="dialog"][aria-modal="true"]')) return;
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

  return (
    <div className="flex items-center gap-2">
      <div role="tablist" aria-label="Case sections" className="flex min-w-0 flex-1 gap-0.5 overflow-x-auto rounded-lg bg-surface-2 p-1 [scrollbar-width:none] sm:flex-none">
        {SECTIONS.map((t, i) => {
          const on = value === t.value;
          const Icon = t.icon;
          const count = counts[t.value];
          const hot = alert && t.value === 'findings';
          return (
            <button
              key={t.value}
              ref={(el) => (refs.current[t.value] = el)}
              id={tabId(t.value)}
              type="button"
              role="tab"
              aria-selected={on}
              aria-controls={PANEL_ID}
              tabIndex={on || (!SECTIONS.some((x) => x.value === value) && i === 0) ? 0 : -1}
              aria-keyshortcuts={String(i + 1)}
              onClick={() => onChange(t.value)}
              onKeyDown={(e) => move(e, i)}
              className={cn(
                'group relative flex h-8 shrink-0 items-center gap-2 rounded-md px-3 text-[12.5px] font-medium transition-all focus-visible:z-10',
                on ? 'bg-surface text-ink shadow-[0_1px_2px_rgb(0_0_0/0.08),0_0_0_1px_var(--t-line)]' : 'text-ink-3 hover:bg-surface/60 hover:text-ink',
              )}
            >
              <Icon aria-hidden="true" className={cn('size-3.5', on ? (hot ? 'text-sev-critical' : 'text-ink') : 'text-ink-3 group-hover:text-ink-2')} />
              {t.label}
              {count != null && (
                <span className={cn('rounded-[5px] px-1.5 text-[11px] leading-[18px] tabular-nums', hot ? 'bg-sev-critical text-white' : on ? 'bg-surface-2 text-ink-2' : 'text-ink-3')}>
                  {count}
                  {hot && <span className="sr-only"> open, includes critical</span>}
                </span>
              )}
            </button>
          );
        })}
      </div>
      <Shortcuts />
    </div>
  );
}

const KEYS = [
  [['1', '–', '5'], 'Open a section'],
  [['←', '→'], 'Move between sections (on the bar)'],
  [['/'], 'Search the open table'],
  [['Enter'], 'Open the focused row'],
  [['Esc'], 'Close a panel or menu'],
];
function Shortcuts() {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button type="button" aria-label="Keyboard shortcuts" className="hidden size-8 shrink-0 place-items-center rounded-md text-ink-3 hover:bg-surface-2 hover:text-ink sm:grid">
          <Keyboard aria-hidden="true" className="size-4" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[280px] p-3">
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
