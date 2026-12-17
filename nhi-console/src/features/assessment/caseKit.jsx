import { createContext, useContext } from 'react';
import { AlertOctagon, CircleCheck, Search, ShieldAlert } from 'lucide-react';
import { cn } from '../../ui/cn';
import { SevIcon } from './kit';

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
};

export const VERDICT = {
  Compromised: {
    dot: 'bg-sev-critical',
    rail: 'before:bg-sev-critical',
    icon: AlertOctagon,
    tone: 'text-sev-critical-ink',
    note: 'At least one attack reached its goal, or a critical finding stands. Treat the account as breached until the plan below is done.',
  },
  Suspicious: {
    dot: 'bg-sev-high',
    rail: 'before:bg-sev-high',
    icon: ShieldAlert,
    tone: 'text-sev-high-ink',
    note: 'High-severity activity with no confirmed impact. Investigate the findings below before closing.',
  },
  'Needs review': {
    dot: 'bg-aws-link',
    rail: 'before:bg-aws-link',
    icon: Search,
    tone: 'text-aws-link',
    note: 'Nothing high or critical. These items are weaker signals or risky settings: confirm with the owner that they are expected.',
  },
  'No evidence of compromise': {
    dot: 'bg-aws-success',
    rail: 'before:bg-aws-success',
    icon: CircleCheck,
    tone: 'text-aws-success',
    note: 'No finding in these logs points to an attacker. That holds only for the time span and log types listed under coverage.',
  },
};

/* Severity as signal bars plus a word, after shadcn's priority column. */
export function SevTag({ value, className, bare = false }) {
  const s = SEV[value];
  if (!s) return <span className="text-ink-3">-</span>;
  return (
    <span className={cn('inline-flex items-center gap-1.5 text-[12px] leading-none font-medium whitespace-nowrap text-ink', className)}>
      <SevIcon value={value} />
      {!bare && s.label}
    </span>
  );
}

const CONF = {
  Confirmed: 'border-transparent bg-surface-3 text-ink',
  Probable: 'border-line text-ink-2',
  Possible: 'border-dashed border-line-strong text-ink-3',
};
export function Pill({ children, className, title }) {
  return (
    <span title={title} className={cn('inline-flex items-center rounded-md border px-1.5 py-px text-[11px] leading-[16px] font-medium whitespace-nowrap', CONF[children] ?? 'border-line text-ink-2', className)}>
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
      className={cn('max-w-full truncate rounded-[4px] text-left text-ink underline-offset-2 hover:underline', mono && 'font-mono text-[11.5px]', className)}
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
      className={cn('inline-flex max-w-full items-center gap-1.5 rounded-md border px-1.5 py-px text-left text-[11.5px] hover:bg-surface-2', hostile ? 'border-sev-critical/30' : 'border-line bg-surface')}
    >
      <span className="font-mono text-ink">{ip}</span>
      {hostile && <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-sev-critical" />}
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
export const TH = 'h-9 border-b border-line px-3 text-left align-middle text-[11.5px] font-medium whitespace-nowrap text-ink-3';
export const TD = 'border-b border-line px-3 py-2 align-middle';
