import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Link } from 'react-router-dom';
import { CircleCheck, FileStack, Fingerprint, Keyboard, LayoutDashboard, OctagonAlert, PanelLeftClose, PanelLeftOpen, ScrollText, ShieldAlert, ShieldQuestion, Upload } from 'lucide-react';
import { cn } from '../../ui/cn';
import { CaseBox } from './CaseBox';
import { ago } from './caseKit';
import { Kbd, Popover, PopoverContent, PopoverTrigger, Progress, Tip } from './kit';

/*
 * The case workspace rail: a floating panel beside the content that holds the
 * case switcher, the case's sections as a vertical tab list, and the state of
 * the case. It collapses to icons ([ or the button at its foot). Below 1024px
 * it gives way to a tab bar pinned to the bottom of the screen.
 *
 * Keyboard: Up/Down (or Left/Right) move between sections, Home/End jump to
 * the ends, 1-5 open a section from anywhere, [ collapses, ? lists shortcuts.
 */
export const SECTIONS = [
  { value: 'overview', label: 'Overview', icon: LayoutDashboard, key: '1' },
  { value: 'findings', label: 'Findings', icon: ShieldAlert, key: '2' },
  { value: 'identities', label: 'Identities', icon: Fingerprint, key: '3' },
  { value: 'events', label: 'Events', icon: ScrollText, key: '4' },
  { value: 'files', label: 'Files', icon: FileStack, key: '5' },
  { value: 'upload', label: 'Add logs', icon: Upload, key: null },
];
export const tabId = (v) => `case-tab-${v}`;
export const PANEL_ID = 'case-panel';
export const typing = () => /input|textarea|select/i.test(document.activeElement?.tagName ?? '') || document.activeElement?.isContentEditable;
export const modalOpen = () => Boolean(document.querySelector('[role="dialog"][aria-modal="true"]'));

/* ≥1024px gets the rail, below it the bottom bar. */
const WIDE = '(min-width: 1024px)';
const subscribe = (fn) => {
  const m = window.matchMedia(WIDE);
  m.addEventListener('change', fn);
  return () => m.removeEventListener('change', fn);
};
export const useWide = () => useSyncExternalStore(subscribe, () => window.matchMedia(WIDE).matches);

const RAIL = 'nhi.assessment.rail';
export function useRailCollapsed() {
  const [collapsed, setCollapsed] = useState(() => {
    try {
      const v = localStorage.getItem(RAIL);
      if (v) return v === 'collapsed';
    } catch {
      /* no storage: fall back to width */
    }
    return window.innerWidth < 1536;
  });
  const toggle = useCallback(() => {
    setCollapsed((c) => {
      try {
        localStorage.setItem(RAIL, c ? 'expanded' : 'collapsed');
      } catch {
        /* the choice lasts for this visit only */
      }
      return !c;
    });
  }, []);
  return [collapsed, toggle];
}

/* Global keys for the workspace. */
export function useSectionKeys(onChange, onToggleRail, onHelp) {
  useEffect(() => {
    const on = (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey || typing() || modalOpen()) return;
      if (e.key === '?') {
        e.preventDefault();
        onHelp();
      } else if (e.key === '[' && onToggleRail) {
        e.preventDefault();
        onToggleRail();
      } else {
        const t = SECTIONS.find((x) => x.key === e.key);
        if (t) {
          e.preventDefault();
          onChange(t.value);
        }
      }
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, [onChange, onToggleRail, onHelp]);
}

function useRoving(onChange, keys) {
  const refs = useRef({});
  const move = (e, i) => {
    const last = SECTIONS.length - 1;
    const fwd = keys.includes(e.key) && (e.key === 'ArrowDown' || e.key === 'ArrowRight');
    const back = keys.includes(e.key) && (e.key === 'ArrowUp' || e.key === 'ArrowLeft');
    const next = fwd ? (i === last ? 0 : i + 1) : back ? (i === 0 ? last : i - 1) : e.key === 'Home' ? 0 : e.key === 'End' ? last : null;
    if (next == null) return;
    e.preventDefault();
    const v = SECTIONS[next].value;
    onChange(v);
    refs.current[v]?.focus();
  };
  return [refs, move];
}

export function CaseRail({ value, onChange, counts, critical, a, inc, caseBox, collapsed, onToggle, help, onHelp }) {
  const [refs, move] = useRoving(onChange, ['ArrowDown', 'ArrowUp', 'ArrowRight', 'ArrowLeft']);
  return (
    <aside
      aria-label="Case"
      className={cn(
        'sticky top-20 flex h-[calc(100dvh-8.5rem)] min-h-[420px] shrink-0 flex-col self-start rounded-xl border border-line bg-surface shadow-xs transition-[width] duration-200 ease-[var(--ease-out-quint)]',
        collapsed ? 'w-[60px]' : 'w-[248px]',
      )}
    >
      <div className={cn('border-b border-line', collapsed ? 'p-2' : 'p-2.5')}>
        <CaseBox variant="rail" collapsed={collapsed} {...caseBox} />
      </div>
      <nav aria-label="Case sections" className="min-h-0 flex-1 overflow-y-auto p-2">
        {!collapsed && <p className="px-2 pt-1 pb-1.5 text-[11px] font-medium text-ink-3">Investigate</p>}
        <div role="tablist" aria-orientation="vertical" aria-label="Case sections" className="flex flex-col gap-0.5">
          {SECTIONS.map((t, i) => {
            const on = value === t.value;
            const Icon = t.icon;
            const count = counts[t.value];
            const hot = critical > 0 && t.value === 'findings';
            const label = count != null ? `${t.label} (${count})` : t.label;
            const tab = (
              <button
                key={t.value}
                ref={(el) => (refs.current[t.value] = el)}
                id={tabId(t.value)}
                type="button"
                role="tab"
                aria-selected={on}
                aria-controls={PANEL_ID}
                aria-label={collapsed ? label : undefined}
                tabIndex={on ? 0 : -1}
                aria-keyshortcuts={t.key ?? undefined}
                onClick={() => onChange(t.value)}
                onKeyDown={(e) => move(e, i)}
                className={cn(
                  'group relative flex h-8 w-full items-center gap-2.5 rounded-md text-[12.5px] transition-colors',
                  collapsed ? 'justify-center' : 'px-2',
                  t.value === 'upload' && !collapsed && 'mt-3',
                  t.value === 'upload' && collapsed && 'mt-3',
                  on ? 'bg-surface-2 font-medium text-ink' : 'text-ink-2 hover:bg-surface-2/70 hover:text-ink',
                )}
              >
                {on && <span aria-hidden="true" className="absolute top-1.5 bottom-1.5 -left-2 w-[3px] rounded-r-full bg-ink" />}
                <Icon aria-hidden="true" className={cn('size-4 shrink-0', on ? 'text-ink' : 'text-ink-3 group-hover:text-ink-2')} />
                {!collapsed && <span className="min-w-0 flex-1 truncate text-left">{t.label}</span>}
                {!collapsed && count != null && (
                  <span className={cn('rounded-[5px] px-1.5 text-[11px] leading-[18px] tabular-nums', hot ? 'bg-sev-critical font-semibold text-white' : 'text-ink-3')}>
                    {count}
                    {hot && <span className="sr-only">, {critical} critical</span>}
                  </span>
                )}
                {!collapsed && t.key && <Kbd className="hidden group-hover:inline-flex group-focus-visible:inline-flex">{t.key}</Kbd>}
                {collapsed && hot && <span aria-hidden="true" className="absolute top-1 right-2.5 size-2 rounded-full bg-sev-critical ring-2 ring-surface" />}
              </button>
            );
            return collapsed ? (
              <Tip key={t.value} side="right" content={`${label}${t.key ? `  ·  ${t.key}` : ''}`}>
                {tab}
              </Tip>
            ) : (
              tab
            );
          })}
        </div>
      </nav>
      <div className={cn('border-t border-line', collapsed ? 'p-2' : 'p-2.5')}>
        {a && <StatusCard a={a} inc={inc} collapsed={collapsed} go={onChange} />}
        <div className={cn('flex items-center gap-1', collapsed ? 'mt-2 flex-col' : 'mt-2.5')}>
          {!collapsed && a && (
            <span className="min-w-0 flex-1 truncate px-1 text-[11px] text-ink-3" title={a.ran_at}>
              Analysed {ago(a.ran_at)}
            </span>
          )}
          <Shortcuts open={help} onOpenChange={onHelp} side={collapsed ? 'right' : 'top'} />
          <Tip side="right" content={collapsed ? 'Expand  ·  [' : 'Collapse  ·  ['}>
            <button
              type="button"
              onClick={onToggle}
              aria-label={collapsed ? 'Expand case panel' : 'Collapse case panel'}
              aria-expanded={!collapsed}
              aria-keyshortcuts="["
              className="grid size-7 place-items-center rounded-md text-ink-3 hover:bg-surface-2 hover:text-ink"
            >
              {collapsed ? <PanelLeftOpen aria-hidden="true" className="size-4" /> : <PanelLeftClose aria-hidden="true" className="size-4" />}
            </button>
          </Tip>
        </div>
      </div>
    </aside>
  );
}

/* The state of the case, and the one thing to do about it. */
export function StatusCard({ a, inc, collapsed, go, className }) {
  const total = a.counts.critical + a.counts.high + a.counts.medium + a.counts.low;
  const plan = inc?.breached[0] ?? inc?.attacks[0];
  if (a.verdict === 'Compromised') {
    const open = inc && !inc.loading ? inc.open.length : null;
    if (collapsed)
      return (
        <Tip side="right" content={`Breach confirmed${open != null ? `\n${open} risks still open` : ''}`}>
          <Link
            to={plan ? `/assessment/attacks/${plan.id}#plan` : '#'}
            aria-label={`Breach confirmed. ${open ?? ''} risks still open. Open the remediation plan`}
            className="mx-auto grid size-9 place-items-center rounded-lg bg-sev-critical text-white hover:bg-sev-critical/90"
          >
            <OctagonAlert aria-hidden="true" className="size-4" />
          </Link>
        </Tip>
      );
    return (
      <section aria-label="Case status" className={cn('rounded-lg border border-sev-critical/30 bg-sev-critical-soft p-3', className)}>
        <p className="flex items-center gap-1.5 text-[12.5px] font-semibold text-sev-critical-ink">
          <OctagonAlert aria-hidden="true" className="size-4" /> Breach confirmed
        </p>
        <p className="mt-1 text-[12px] leading-snug text-ink-2">
          {open == null ? 'Checking what is still open…' : open ? `${open} risk${open === 1 ? ' is' : 's are'} still open. The attacker may still have access.` : 'Every containment step is done.'}
        </p>
        {inc?.steps > 0 && (
          <>
            <Progress value={(inc.done / inc.steps) * 100} className="mt-2.5" tone="bg-sev-critical" track="bg-surface" label="Remediation plan steps done" />
            <p className="mt-1 text-[11px] text-ink-3 tabular-nums">
              {inc.done} of {inc.steps} plan steps done
            </p>
          </>
        )}
        {plan && (
          <Link to={`/assessment/attacks/${plan.id}#plan`} className="mt-2.5 flex h-8 items-center justify-center rounded-md bg-sev-critical text-[12.5px] font-medium text-white shadow-xs hover:bg-sev-critical/90">
            Open remediation plan
          </Link>
        )}
      </section>
    );
  }
  if (a.verdict === 'No evidence of compromise') {
    if (collapsed)
      return (
        <Tip side="right" content="No evidence of compromise">
          <span className="mx-auto grid size-9 place-items-center rounded-lg bg-aws-success text-white">
            <CircleCheck aria-hidden="true" className="size-4" />
            <span className="sr-only">No evidence of compromise</span>
          </span>
        </Tip>
      );
    return (
      <section aria-label="Case status" className={cn('rounded-lg border border-aws-success/30 bg-surface-2 p-3', className)}>
        <p className="flex items-center gap-1.5 text-[12.5px] font-semibold text-aws-success">
          <CircleCheck aria-hidden="true" className="size-4" /> No evidence of compromise
        </p>
        <p className="mt-1 text-[12px] leading-snug text-ink-2">Coverage is {a.coverage.level}. See what these logs cannot show on the Overview.</p>
      </section>
    );
  }
  const reviewed = a.cleared;
  if (collapsed)
    return (
      <Tip side="right" content={`${a.verdict}\n${total} findings to review`}>
        <button type="button" onClick={() => go('findings')} aria-label={`${a.verdict}. ${total} findings to review`} className="mx-auto grid size-9 place-items-center rounded-lg bg-aws-link text-white hover:bg-aws-link/90">
          <ShieldQuestion aria-hidden="true" className="size-4" />
        </button>
      </Tip>
    );
  return (
    <section aria-label="Case status" className={cn('rounded-lg border border-line bg-surface-2 p-3', className)}>
      <p className="flex items-center gap-1.5 text-[12.5px] font-semibold text-ink">
        <ShieldQuestion aria-hidden="true" className="size-4 text-aws-link" /> {a.verdict}
      </p>
      <p className="mt-1 text-[12px] leading-snug text-ink-2">
        {total} finding{total === 1 ? '' : 's'} to confirm with their owners.
      </p>
      <Progress value={(reviewed / Math.max(1, total + reviewed)) * 100} className="mt-2.5" tone="bg-aws-success" track="bg-surface" label="Findings reviewed" />
      <p className="mt-1 text-[11px] text-ink-3 tabular-nums">
        {reviewed} of {total + reviewed} reviewed
      </p>
      <button type="button" onClick={() => go('findings')} className="mt-2.5 flex h-8 w-full items-center justify-center rounded-md bg-ink text-[12.5px] font-medium text-ink-inverse hover:bg-ink/90">
        Start the review
      </button>
    </section>
  );
}

/* Below 1024px: the sections as a tab bar pinned to the bottom. */
export function BottomTabs({ value, onChange, counts, critical }) {
  const [refs, move] = useRoving(onChange, ['ArrowRight', 'ArrowLeft']);
  return (
    <nav aria-label="Case sections" className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur">
      <div role="tablist" aria-label="Case sections" className="mx-auto grid max-w-xl grid-cols-6">
        {SECTIONS.map((t, i) => {
          const on = value === t.value;
          const Icon = t.icon;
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
              aria-label={count != null ? `${t.label} (${count})` : t.label}
              tabIndex={on ? 0 : -1}
              onClick={() => onChange(t.value)}
              onKeyDown={(e) => move(e, i)}
              className={cn('relative flex h-14 flex-col items-center justify-center gap-1 text-[10.5px]', on ? 'font-medium text-ink' : 'text-ink-3')}
            >
              {on && <span aria-hidden="true" className="absolute inset-x-3 top-0 h-[2px] rounded-b-full bg-ink" />}
              <span className="relative">
                <Icon aria-hidden="true" className="size-[18px]" />
                {hot && <span aria-hidden="true" className="absolute -top-1 -right-1.5 size-2 rounded-full bg-sev-critical ring-2 ring-surface" />}
              </span>
              <span aria-hidden="true">{t.value === 'upload' ? 'Add' : t.label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}

const KEYS = [
  [['1', '–', '5'], 'Open a section'],
  [['↑', '↓'], 'Move between sections (in the panel)'],
  [['['], 'Collapse or expand the panel'],
  [['Ctrl', '/'], 'Jump to anything in the case'],
  [['J', 'K'], 'Next or previous attack (Overview)'],
  [['/'], 'Search the open table'],
  [['Enter'], 'Open the focused row'],
  [['Esc'], 'Close a panel or menu'],
  [['?'], 'Show this list'],
];
function Shortcuts({ open, onOpenChange, side }) {
  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <Tip side="right" content="Keyboard shortcuts  ·  ?">
        <PopoverTrigger asChild>
          <button type="button" aria-label="Keyboard shortcuts" aria-keyshortcuts="?" className="grid size-7 place-items-center rounded-md text-ink-3 hover:bg-surface-2 hover:text-ink">
            <Keyboard aria-hidden="true" className="size-4" />
          </button>
        </PopoverTrigger>
      </Tip>
      <PopoverContent side={side} align="start" className="w-[320px] p-3">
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
