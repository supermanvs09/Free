import { forwardRef, useState } from 'react';
import * as PopoverPrimitive from '@radix-ui/react-popover';
import * as MenuPrimitive from '@radix-ui/react-dropdown-menu';
import * as TooltipPrimitive from '@radix-ui/react-tooltip';
import * as CollapsiblePrimitive from '@radix-ui/react-collapsible';
import { Command as CommandPrimitive } from 'cmdk';
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, ChevronsUpDown, Check, CirclePlus, Loader2, X } from 'lucide-react';
import { cn } from '../../ui/cn';

/*
 * The assessment page's component kit, after shadcn/ui (new-york, neutral):
 * hairline cards, a near-black primary button, quiet outline controls, and
 * Radix primitives for anything that floats. Colours come from the app's
 * tokens, so light and dark both work.
 */

/* ── Button ────────────────────────────────────────────────────────────── */
const BTN = {
  default: 'bg-ink text-ink-inverse shadow-xs hover:bg-ink/88',
  outline: 'border border-line bg-surface text-ink shadow-xs hover:bg-surface-2',
  secondary: 'bg-surface-2 text-ink hover:bg-surface-3',
  ghost: 'text-ink-2 hover:bg-surface-2 hover:text-ink',
  link: 'text-ink underline-offset-4 hover:underline',
  destructive: 'bg-sev-critical text-white shadow-xs hover:bg-sev-critical/90',
};
const SIZE = {
  default: 'h-8 gap-1.5 px-3 text-[12.5px]',
  sm: 'h-7 gap-1.5 px-2.5 text-[12px]',
  xs: 'h-6 gap-1 px-2 text-[11.5px]',
  icon: 'size-8',
  'icon-sm': 'size-7',
};
export const Btn = forwardRef(function Btn({ variant = 'outline', size = 'default', icon: Icon, loading, className, children, type = 'button', ...rest }, ref) {
  return (
    <button
      ref={ref}
      type={type}
      className={cn(
        'inline-flex shrink-0 items-center justify-center rounded-md font-medium whitespace-nowrap transition-colors disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-3.5 [&_svg]:shrink-0',
        BTN[variant],
        SIZE[size],
        className,
      )}
      disabled={loading || rest.disabled}
      {...rest}
    >
      {loading ? <Loader2 aria-hidden="true" className="animate-spin" /> : Icon ? <Icon aria-hidden="true" /> : null}
      {children}
    </button>
  );
});

/* ── Badge ─────────────────────────────────────────────────────────────── */
const BADGE = {
  outline: 'border-line text-ink-2',
  secondary: 'border-transparent bg-surface-2 text-ink-2',
  default: 'border-transparent bg-ink text-ink-inverse',
  critical: 'border-transparent bg-sev-critical-soft text-sev-critical-ink',
  high: 'border-transparent bg-sev-high-soft text-sev-high-ink',
  medium: 'border-transparent bg-sev-medium-soft text-sev-medium-ink',
  low: 'border-transparent bg-sev-low-soft text-sev-low-ink',
  success: 'border-transparent bg-aws-success/12 text-aws-success',
  info: 'border-transparent bg-aws-select text-aws-link',
};
export function Badge({ variant = 'outline', className, children, ...rest }) {
  return (
    <span className={cn('inline-flex items-center gap-1 rounded-md border px-1.5 py-px text-[11px] leading-[16px] font-medium whitespace-nowrap [&_svg]:size-3', BADGE[variant], className)} {...rest}>
      {children}
    </span>
  );
}

/* ── Card ──────────────────────────────────────────────────────────────── */
export function Card({ className, children, ...rest }) {
  return (
    <section className={cn('min-w-0 rounded-xl border border-line bg-surface text-ink shadow-xs', className)} {...rest}>
      {children}
    </section>
  );
}
export function CardHeader({ title, description, action, className, id }) {
  return (
    <header className={cn('flex flex-wrap items-start justify-between gap-x-4 gap-y-2 px-5 pt-4', className)}>
      <div className="min-w-0">
        <h2 id={id} className="text-[13.5px] leading-tight font-semibold text-ink">
          {title}
        </h2>
        {description && <p className="mt-1 text-[12px] leading-snug text-ink-3">{description}</p>}
      </div>
      {action && <div className="flex shrink-0 items-center gap-1.5">{action}</div>}
    </header>
  );
}
export function CardContent({ className, children }) {
  return <div className={cn('px-5 py-4', className)}>{children}</div>;
}
export function CardFooter({ className, children }) {
  return <footer className={cn('flex items-center gap-2 border-t border-line px-5 py-2.5 text-[12px] text-ink-3', className)}>{children}</footer>;
}

export function Separator({ vertical, className }) {
  return <div role="none" className={cn('shrink-0 bg-line', vertical ? 'w-px self-stretch' : 'h-px w-full', className)} />;
}

export function Kbd({ children, className }) {
  return <kbd className={cn('inline-flex h-[18px] min-w-[18px] items-center justify-center rounded border border-line bg-surface-2 px-1 font-sans text-[10.5px] font-medium text-ink-3', className)}>{children}</kbd>;
}

/* ── Tooltip ───────────────────────────────────────────────────────────── */
export function Tip({ content, children, side = 'top' }) {
  if (!content) return children;
  return (
    <TooltipPrimitive.Provider delayDuration={250}>
      <TooltipPrimitive.Root>
        <TooltipPrimitive.Trigger asChild>{children}</TooltipPrimitive.Trigger>
        <TooltipPrimitive.Portal>
          <TooltipPrimitive.Content side={side} sideOffset={6} className="z-[90] max-w-[320px] rounded-md bg-ink px-2.5 py-1.5 text-[11.5px] leading-snug whitespace-pre-line text-ink-inverse shadow-md">
            {content}
          </TooltipPrimitive.Content>
        </TooltipPrimitive.Portal>
      </TooltipPrimitive.Root>
    </TooltipPrimitive.Provider>
  );
}

/* ── Popover ───────────────────────────────────────────────────────────── */
export const Popover = PopoverPrimitive.Root;
export const PopoverTrigger = PopoverPrimitive.Trigger;
export function PopoverContent({ className, align = 'start', children, ...rest }) {
  return (
    <PopoverPrimitive.Portal>
      <PopoverPrimitive.Content align={align} sideOffset={6} collisionPadding={12} className={cn('z-[90] rounded-lg border border-line bg-surface text-ink shadow-lg outline-none', className)} {...rest}>
        {children}
      </PopoverPrimitive.Content>
    </PopoverPrimitive.Portal>
  );
}

/* ── Dropdown menu ─────────────────────────────────────────────────────── */
export const Menu = MenuPrimitive.Root;
export const MenuTrigger = MenuPrimitive.Trigger;
export function MenuContent({ className, align = 'end', children }) {
  return (
    <MenuPrimitive.Portal>
      <MenuPrimitive.Content align={align} sideOffset={6} collisionPadding={12} className={cn('z-[90] min-w-[180px] rounded-lg border border-line bg-surface p-1 text-ink shadow-lg', className)}>
        {children}
      </MenuPrimitive.Content>
    </MenuPrimitive.Portal>
  );
}
export function MenuItem({ icon: Icon, children, onSelect, danger, disabled, shortcut }) {
  return (
    <MenuPrimitive.Item
      disabled={disabled}
      onSelect={onSelect}
      className={cn('flex cursor-default items-center gap-2 rounded-md px-2 py-1.5 text-[12.5px] outline-none select-none data-[disabled]:opacity-50 data-[highlighted]:bg-surface-2 [&_svg]:size-3.5', danger ? 'text-sev-critical-ink' : 'text-ink')}
    >
      {Icon && <Icon aria-hidden="true" className={danger ? '' : 'text-ink-3'} />}
      <span className="flex-1">{children}</span>
      {shortcut && <span className="text-[11px] text-ink-3">{shortcut}</span>}
    </MenuPrimitive.Item>
  );
}
export function MenuLabel({ children }) {
  return <MenuPrimitive.Label className="px-2 py-1.5 text-[11.5px] font-medium text-ink-3">{children}</MenuPrimitive.Label>;
}
export const MenuSeparator = () => <MenuPrimitive.Separator className="-mx-1 my-1 h-px bg-line" />;

/* ── Command (cmdk) ────────────────────────────────────────────────────── */
export function Command({ className, children, ...rest }) {
  return (
    <CommandPrimitive className={cn('flex flex-col overflow-hidden text-ink', className)} {...rest}>
      {children}
    </CommandPrimitive>
  );
}
export function CommandInput({ placeholder, ...rest }) {
  return (
    <div className="flex h-9 items-center gap-2 border-b border-line px-3">
      <CommandPrimitive.Input placeholder={placeholder} className="h-full min-w-0 flex-1 bg-transparent text-[12.5px] outline-none placeholder:text-ink-3 focus-visible:shadow-none" {...rest} />
    </div>
  );
}
export function CommandList({ children, className }) {
  return <CommandPrimitive.List className={cn('max-h-[300px] overflow-y-auto overflow-x-hidden p-1', className)}>{children}</CommandPrimitive.List>;
}
export const CommandEmpty = ({ children }) => <CommandPrimitive.Empty className="py-6 text-center text-[12.5px] text-ink-3">{children}</CommandPrimitive.Empty>;
export function CommandGroup({ heading, children }) {
  return (
    <CommandPrimitive.Group heading={heading} className="[&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:py-1.5 [&_[cmdk-group-heading]]:text-[11px] [&_[cmdk-group-heading]]:font-medium [&_[cmdk-group-heading]]:text-ink-3">
      {children}
    </CommandPrimitive.Group>
  );
}
export function CommandItem({ className, children, ...rest }) {
  return (
    <CommandPrimitive.Item className={cn('flex cursor-default items-center gap-2 rounded-md px-2 py-1.5 text-[12.5px] outline-none select-none data-[selected=true]:bg-surface-2 [&_svg]:size-3.5', className)} {...rest}>
      {children}
    </CommandPrimitive.Item>
  );
}
export const CommandSeparator = () => <CommandPrimitive.Separator className="-mx-1 my-1 h-px bg-line" />;

/* ── Collapsible ───────────────────────────────────────────────────────── */
export const Collapsible = CollapsiblePrimitive.Root;
export const CollapsibleTrigger = CollapsiblePrimitive.Trigger;
export const CollapsibleContent = CollapsiblePrimitive.Content;

/* ── Toggle group (single choice) ──────────────────────────────────────── */
export function ToggleGroup({ value, onChange, options, label, size = 'sm', className }) {
  return (
    <div role="radiogroup" aria-label={label} className={cn('inline-flex items-center rounded-md border border-line bg-surface p-0.5 shadow-xs', className)}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={on}
            disabled={o.disabled}
            onClick={() => onChange(o.value)}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-[5px] font-medium whitespace-nowrap transition-colors disabled:opacity-50',
              size === 'sm' ? 'h-6 px-2 text-[11.5px]' : 'h-7 px-2.5 text-[12px]',
              on ? 'bg-surface-2 text-ink shadow-xs' : 'text-ink-3 hover:text-ink',
            )}
          >
            {o.label}
            {o.count != null && <span className={cn('tabular-nums', on ? 'text-ink-2' : 'text-ink-3')}>{o.count}</span>}
          </button>
        );
      })}
    </div>
  );
}

/* ── Progress ──────────────────────────────────────────────────────────── */
export function Progress({ value, className, tone = 'bg-ink', track = 'bg-surface-3', label }) {
  return (
    <div role="progressbar" aria-valuenow={Math.round(value)} aria-valuemin={0} aria-valuemax={100} aria-label={label} className={cn('h-1.5 w-full overflow-hidden rounded-full', track, className)}>
      <div className={cn('h-full rounded-full transition-[width] duration-300', tone)} style={{ width: `${Math.max(0, Math.min(100, value))}%` }} />
    </div>
  );
}

/* ── Severity: signal bars and a label ─────────────────────────────────── */
const LEVEL = { critical: 4, high: 3, medium: 2, low: 1 };
const FILL = { critical: 'fill-sev-critical', high: 'fill-sev-high', medium: 'fill-sev-medium', low: 'fill-sev-low' };
export function SevIcon({ value, className }) {
  const lv = LEVEL[value] ?? 0;
  return (
    <svg viewBox="0 0 14 12" aria-hidden="true" className={cn('h-3 w-3.5 shrink-0', className)}>
      {[0, 1, 2, 3].map((i) => (
        <rect key={i} x={i * 3.6} y={9 - i * 3} width="2.6" height={3 + i * 3} rx="0.7" className={i < lv ? FILL[value] : 'fill-ink-3/25'} />
      ))}
    </svg>
  );
}

/* ── Data table ────────────────────────────────────────────────────────── */
export const th = 'h-9 border-b border-line px-3 text-left align-middle text-[11.5px] font-medium whitespace-nowrap text-ink-3';
export const td = 'border-b border-line px-3 py-2 align-middle';

// Makes a clickable table row reachable by Tab and openable with Enter or Space.
// Keys pressed on a control inside the row are left to that control.
export const rowProps = (fn) =>
  fn
    ? {
        tabIndex: 0,
        onKeyDown: (e) => {
          if (e.target !== e.currentTarget || (e.key !== 'Enter' && e.key !== ' ')) return;
          e.preventDefault();
          fn();
        },
      }
    : {};
export const rowFocus = 'outline-none focus-visible:bg-surface-2 focus-visible:shadow-[inset_2px_0_0_var(--color-aws-link)]';
export function SortHead({ label, k, sort, onSort, align = 'left', className }) {
  const on = sort?.replace(/^-/, '') === k;
  const desc = sort?.startsWith('-');
  const Icon = !on ? ChevronsUpDown : desc ? ArrowDown : ArrowUp;
  return (
    <th scope="col" className={cn(th, align === 'right' && 'text-right', className)} aria-sort={on ? (desc ? 'descending' : 'ascending') : undefined}>
      <button type="button" onClick={() => onSort(k)} className={cn('-mx-1.5 inline-flex h-7 items-center gap-1 rounded-md px-1.5 hover:bg-surface-2 hover:text-ink', on && 'text-ink', align === 'right' && 'flex-row-reverse')}>
        {label}
        <Icon aria-hidden="true" className={cn('size-3', !on && 'opacity-50')} />
      </button>
    </th>
  );
}

export function Pager({ offset, page, total, onChange, unit = 'rows' }) {
  const pages = Math.max(1, Math.ceil(total / page));
  const at = Math.floor(offset / page) + 1;
  const to = (p) => onChange((Math.max(1, Math.min(pages, p)) - 1) * page);
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 px-3 py-2.5 text-[12px] text-ink-3">
      <span role="status" className="tabular-nums">
        {total ? `${(offset + 1).toLocaleString('en-US')}–${Math.min(total, offset + page).toLocaleString('en-US')} of ${total.toLocaleString('en-US')} ${unit}` : `0 ${unit}`}
      </span>
      {pages > 1 && (
        <div className="flex items-center gap-1.5">
          <span className="mr-2 font-medium text-ink tabular-nums">
            Page {at} of {pages.toLocaleString('en-US')}
          </span>
          <Btn size="icon-sm" aria-label="First page" disabled={at === 1} onClick={() => to(1)} className="hidden sm:inline-flex">
            <ChevronsLeft aria-hidden="true" />
          </Btn>
          <Btn size="icon-sm" aria-label="Previous page" disabled={at === 1} onClick={() => to(at - 1)}>
            <ChevronLeft aria-hidden="true" />
          </Btn>
          <Btn size="icon-sm" aria-label="Next page" disabled={at === pages} onClick={() => to(at + 1)}>
            <ChevronRight aria-hidden="true" />
          </Btn>
          <Btn size="icon-sm" aria-label="Last page" disabled={at === pages} onClick={() => to(pages)} className="hidden sm:inline-flex">
            <ChevronsRight aria-hidden="true" />
          </Btn>
        </div>
      )}
    </div>
  );
}

/* A dashed "⊕ Severity" button with a checkbox list of values and counts. */
export function Facet({ title, options, selected, onChange }) {
  const [open, setOpen] = useState(false);
  const set = new Set(selected);
  const toggle = (v) => {
    const next = new Set(set);
    if (next.has(v)) next.delete(v);
    else next.add(v);
    onChange([...next]);
  };
  const picked = options.filter((o) => set.has(o.value));
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={`${title} filter${picked.length ? `: ${picked.map((o) => o.label).join(', ')}` : ''}`}
          className="inline-flex h-8 items-center gap-1.5 rounded-md border border-dashed border-line-strong bg-surface px-2.5 text-[12px] font-medium text-ink shadow-xs hover:bg-surface-2"
        >
          <CirclePlus aria-hidden="true" className="size-3.5 text-ink-3" />
          {title}
          {picked.length > 0 && (
            <>
              <Separator vertical className="mx-0.5 h-4 self-center" />
              {picked.length > 2 ? (
                <Badge variant="secondary" className="rounded-sm px-1">
                  {picked.length} selected
                </Badge>
              ) : (
                picked.map((o) => (
                  <Badge key={o.value} variant="secondary" className="rounded-sm px-1">
                    {o.label}
                  </Badge>
                ))
              )}
            </>
          )}
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-[230px] p-0">
        <Command>
          <CommandInput placeholder={title} />
          <CommandList>
            <CommandEmpty>No results.</CommandEmpty>
            <CommandGroup>
              {options.map((o) => {
                const on = set.has(o.value);
                return (
                  <CommandItem key={o.value} value={`${o.label} ${o.value}`} onSelect={() => toggle(o.value)}>
                    <span className={cn('grid size-4 place-items-center rounded-[4px] border', on ? 'border-ink bg-ink text-ink-inverse' : 'border-line-strong')}>{on && <Check aria-hidden="true" className="size-3" strokeWidth={3} />}</span>
                    {o.icon}
                    <span className="min-w-0 flex-1 truncate">{o.label}</span>
                    {o.count != null && <span className="font-mono text-[11px] text-ink-3">{o.count.toLocaleString('en-US')}</span>}
                  </CommandItem>
                );
              })}
            </CommandGroup>
            {picked.length > 0 && (
              <>
                <CommandSeparator />
                <CommandGroup>
                  <CommandItem value="__clear" onSelect={() => onChange([])} className="justify-center">
                    Clear filters
                  </CommandItem>
                </CommandGroup>
              </>
            )}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

export function ResetButton({ onClick }) {
  return (
    <Btn variant="ghost" onClick={onClick} className="px-2">
      Reset
      <X aria-hidden="true" />
    </Btn>
  );
}

/* A search field in the table toolbar. */
export function TableSearch({ value, onChange, placeholder, className }) {
  return (
    <input
      type="search"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      aria-label={placeholder}
      className={cn(
        'h-8 w-full rounded-md border border-line bg-surface px-2.5 text-[12.5px] text-ink shadow-xs outline-none placeholder:text-ink-3 focus-visible:border-ink-3 focus-visible:shadow-none focus-visible:ring-2 focus-visible:ring-ink-3/20 sm:w-[240px]',
        className,
      )}
    />
  );
}

/* comma lists in the URL */
export const listOf = (v) => (v ? String(v).split(',').filter(Boolean) : []);
export const joinList = (a) => (a.length ? a.join(',') : undefined);
