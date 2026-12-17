import { createContext, useContext } from 'react';
import { AlertOctagon, CircleCheck, Search, ShieldAlert } from 'lucide-react';
import { cn } from '../../ui/cn';

/*
 * Shared vocabulary for the case tabs: severity, confidence, verdicts, and
 * the small chips that link one tab to another (an identity opens its
 * events, an IP opens its events, and so on).
 */

export const SEV_ORDER = ['critical', 'high', 'medium', 'low'];
/* Severity colours follow the AWS console (Cloudscape): fills for bars and
   dots, darker "ink" for text so light fills stay readable. */
export const SEV = {
  critical: {
    label: 'Critical',
    bar: 'bg-sev-critical',
    text: 'text-sev-critical-ink',
    soft: 'bg-sev-critical-soft text-sev-critical-ink',
    border: 'border-sev-critical',
    lborder: 'border-l-sev-critical',
  },
  high: {
    label: 'High',
    bar: 'bg-sev-high',
    text: 'text-sev-high-ink',
    soft: 'bg-sev-high-soft text-sev-high-ink',
    border: 'border-sev-high',
    lborder: 'border-l-sev-high',
  },
  medium: {
    label: 'Medium',
    bar: 'bg-sev-medium',
    text: 'text-sev-medium-ink',
    soft: 'bg-sev-medium-soft text-sev-medium-ink',
    border: 'border-sev-medium',
    lborder: 'border-l-sev-medium',
  },
  low: {
    label: 'Low',
    bar: 'bg-sev-low',
    text: 'text-sev-low-ink',
    soft: 'bg-sev-low-soft text-sev-low-ink',
    border: 'border-sev-low',
    lborder: 'border-l-sev-low',
  },
  info: {
    label: 'Info',
    bar: 'bg-ink-3/50',
    text: 'text-ink-3',
    soft: 'bg-surface-3 text-ink-2',
    border: 'border-line-strong',
    lborder: 'border-l-line-strong',
  },
};
/* Any severity the service writes; an unknown one reads as info. */
export const sevOf = (k) => SEV[k] ?? SEV.info;

export const VERDICT = {
  Compromised: {
    pill: 'bg-sev-critical text-white',
    dot: 'bg-sev-critical',
    rail: 'before:bg-sev-critical',
    icon: AlertOctagon,
    tone: 'text-sev-critical-ink',
    note: 'At least one attack reached its goal, or a critical finding stands. Treat the account as breached until the plan below is done.',
  },
  Suspicious: {
    pill: 'bg-sev-high text-white',
    dot: 'bg-sev-high',
    rail: 'before:bg-sev-high',
    icon: ShieldAlert,
    tone: 'text-sev-high-ink',
    note: 'High-severity activity with no confirmed impact. Investigate the findings below before closing.',
  },
  'Needs review': {
    pill: 'bg-aws-link text-white',
    dot: 'bg-aws-link',
    rail: 'before:bg-aws-link',
    icon: Search,
    tone: 'text-aws-link',
    note: 'Nothing high or critical. These items are weaker signals or risky settings: confirm with the owner that they are expected.',
  },
  'No evidence of compromise': {
    pill: 'bg-aws-success text-white',
    dot: 'bg-aws-success',
    rail: 'before:bg-aws-success',
    icon: CircleCheck,
    tone: 'text-aws-success',
    note: 'No finding in these logs points to an attacker. That holds only for the time span and log types listed under coverage.',
  },
};

export function SevTag({ value, className }) {
  const s = SEV[value];
  if (!s) return <span className="text-ink-3">-</span>;
  return (
    <span className={cn('inline-flex items-center gap-1.5 rounded-[5px] px-1.5 py-0.5 text-[11px] leading-none font-semibold', s.soft, className)}>
      <span aria-hidden="true" className={cn('size-1.5 rounded-[1.5px]', s.bar)} />
      {s.label}
    </span>
  );
}

const CONF = {
  Confirmed: 'border-sev-critical/40 text-sev-critical-ink',
  Probable: 'border-line-strong text-ink-2',
  Possible: 'border-line text-ink-3',
};
export function Pill({ children, className, title }) {
  return (
    <span title={title} className={cn('inline-flex items-center rounded-full border px-2 py-px text-[11px] leading-[16px] font-medium whitespace-nowrap', CONF[children] ?? 'border-line text-ink-2', className)}>
      {children}
    </span>
  );
}

/* All times in UTC, as AWS writes them. */
export function ts(iso, { seconds = false, date = true } = {}) {
  if (!iso) return '-';
  const s = new Date(iso).toISOString();
  const t = s.slice(11, seconds ? 19 : 16);
  return date ? `${s.slice(0, 10)} ${t}` : t;
}
export function ago(iso) {
  if (!iso) return '';
  const m = Math.round((Date.now() - Date.parse(iso)) / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 48) return `${h} h ago`;
  return `${Math.round(h / 24)} days ago`;
}
export const n = (v) => (v == null ? '-' : Number(v).toLocaleString('en-US'));
export const short = (actor) =>
  actor
    ? String(actor)
        .replace(/^\d{12}:/, '')
        .replace(/^role\/aws-reserved\/sso\.amazonaws\.com\/(?:[a-z0-9-]+\/)?/, 'role/')
    : '';
export function bytes(v) {
  if (!v) return '0 B';
  const u = ['B', 'KB', 'MB', 'GB'];
  let i = 0;
  let x = v;
  while (x >= 1024 && i < u.length - 1) {
    x /= 1024;
    i += 1;
  }
  return `${x >= 10 || i === 0 ? Math.round(x) : x.toFixed(1)} ${u[i]}`;
}

/* The page's navigation, shared with every tab: open a tab with filters. */
export const CaseNav = createContext({
  caseId: null,
  go: () => {},
  openFinding: () => {},
  openEvent: () => {},
  addFilter: () => {},
});
export const useCaseNav = () => useContext(CaseNav);

/* A value that opens the Events tab filtered on it. */
export function Pivot({ k, v, children, mono = true, className, title }) {
  const { go } = useCaseNav();
  if (!v) return <span className="text-ink-3">-</span>;
  return (
    <button
      type="button"
      title={title ?? `Show events where ${k} is ${v}`}
      onClick={(e) => {
        e.stopPropagation();
        go('events', { [k]: v });
      }}
      className={cn('max-w-full truncate rounded-[4px] text-left text-ink hover:text-aws-link hover:underline focus-visible:text-aws-link', mono && 'font-mono text-[11.5px]', className)}
    >
      {children ?? v}
    </button>
  );
}

/* An IP address with what it is (owner, country, reputation). */
export function IpChip({ ip, net, compact = false }) {
  const { go } = useCaseNav();
  if (!ip) return <span className="text-ink-3">-</span>;
  const hostile = net?.hostile;
  const what = [net?.kind, net?.country].filter(Boolean).join(', ');
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        go('events', { ip });
      }}
      title={[what, net?.reputation ?? net?.note, 'Show events from this address'].filter(Boolean).join('\n')}
      className={cn('inline-flex max-w-full items-center gap-1.5 rounded-[6px] border px-1.5 py-0.5 text-left text-[11.5px] hover:border-aws-link/60', hostile ? 'border-sev-critical/35 bg-sev-critical-soft' : 'border-line bg-surface')}
    >
      <span className="font-mono text-ink">{ip}</span>
      {!compact && what && <span className={cn('truncate', hostile ? 'text-sev-critical-ink' : 'text-ink-3')}>{what}</span>}
    </button>
  );
}

export function Mono({ children, className, title }) {
  return (
    <span title={title} className={cn('font-mono text-[11.5px] text-ink-2', className)}>
      {children}
    </span>
  );
}

/* Table chrome shared by the four list tabs. */
export const TH = 'sticky top-0 z-[1] border-b border-line bg-surface-2 px-3 py-2 text-left text-[11px] font-medium whitespace-nowrap text-ink-3';
export const TD = 'border-b border-line/70 px-3 py-2 align-top';
