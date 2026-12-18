import { ArrowLeft, ArrowUpRight, ChevronDown, FileStack, Swords, Fingerprint, LayoutDashboard, ScrollText, ShieldAlert, Upload } from 'lucide-react';
import { Menu } from '../../ui/Menu';
import { cn } from '../../ui/cn';
import { SEV, SEV_ORDER, n, short, useCaseNav } from './caseKit';

/*
 * No tab strip. The overview is the case's home: four cards lead into the
 * findings, identities, events and files. Inside one of them a slim bar
 * leads back, and its title is a menu for moving to a sibling directly.
 */
export const SECTIONS = {
  overview: { label: 'Overview', icon: LayoutDashboard, about: '' },
  stories: { label: 'Attack stories', icon: Swords, about: 'Findings that link up into one attack, most severe first: each step, when, from where and by whom.' },
  findings: { label: 'Findings', icon: ShieldAlert, about: 'Every detection in this case, worst first. Pick one to read what it means, what to do and the events behind it.' },
  identities: { label: 'Identities', icon: Fingerprint, about: 'Every user, role and service that appears in the logs, and what each one did.' },
  events: { label: 'Events', icon: ScrollText, about: 'Every log record in the case. Filter by identity, IP, action or error.' },
  files: { label: 'Files', icon: FileStack, about: 'The log files uploaded to this case, with their checksums and what was read from each.' },
  upload: { label: 'Add logs', icon: Upload, about: 'Add log files to this case, then re-run the analysis.' },
};

export function sectionCounts(a, s) {
  const files = s ? s.files.reduce((x, f) => x + f.n, 0) : undefined;
  return {
    stories: a?.stories.length,
    findings: a ? SEV_ORDER.reduce((x, k) => x + a.counts[k], 0) : undefined,
    identities: s?.distinct_actors,
    events: s?.events,
    files,
  };
}

/* ── The way in: one card per part of the case ─────────────────────────── */
export function SectionCards({ a, s }) {
  const { go } = useCaseNav();
  const c = sectionCounts(a, s);
  const total = c.findings || 1;
  const failed = s.events ? s.errors / s.events : 0;
  const read = s.files.find((f) => f.status === 'parsed' || f.status === 'read')?.n;
  return (
    <nav aria-label="Explore this case" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
      <Card id="stories" count={c.stories} onOpen={() => go('stories')} tone={a.stories.some((x) => x.severity === 'critical') ? 'critical' : null}>
        {a.stories.length ? (
          <ul className="flex flex-col gap-0.5 text-[11.5px]">
            {a.stories.slice(0, 2).map((x) => (
              <li key={x.id} className="flex items-center gap-1.5">
                <span aria-hidden="true" className={cn('size-1.5 shrink-0 rounded-full', (SEV[x.severity] ?? SEV.low).bar)} />
                <span className="truncate text-ink-2">{x.title}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-[11.5px] text-ink-3">No findings link into an attack.</p>
        )}
      </Card>
      <Card id="findings" count={c.findings} onOpen={() => go('findings')} tone={a.counts.critical ? 'critical' : null}>
        <div className="flex h-1.5 overflow-hidden rounded-full bg-surface-3" aria-hidden="true">
          {SEV_ORDER.map((k) => a.counts[k] > 0 && <span key={k} className={SEV[k].bar} style={{ width: `${(a.counts[k] / total) * 100}%` }} />)}
        </div>
        <p className="mt-2 flex flex-wrap gap-x-3 gap-y-0.5 text-[11.5px] text-ink-3">
          {SEV_ORDER.map((k) => (
            <span key={k} className="flex items-center gap-1">
              <span aria-hidden="true" className={cn('size-1.5 rounded-full', SEV[k].bar)} />
              <span className="text-ink-2 tabular-nums">{a.counts[k]}</span> {SEV[k].label.toLowerCase()}
            </span>
          ))}
          {a.cleared > 0 && <span>{a.cleared} cleared</span>}
        </p>
      </Card>
      <Card id="identities" count={c.identities} onOpen={() => go('identities')}>
        <p className="text-[11.5px] text-ink-3">Most active</p>
        <ul className="mt-1 flex flex-col gap-0.5 text-[11.5px]">
          {s.top_actors.slice(0, 2).map((x) => (
            <li key={x.v} className="flex justify-between gap-3">
              <span className="truncate font-mono text-ink-2" title={x.v}>
                {short(x.v)}
              </span>
              <span className="shrink-0 text-ink-3 tabular-nums">{n(x.n)}</span>
            </li>
          ))}
        </ul>
      </Card>
      <Card id="events" count={c.events} onOpen={() => go('events')}>
        <Spark daily={s.daily} />
        <p className="mt-1.5 text-[11.5px] text-ink-3">
          <span className="text-ink-2 tabular-nums">{n(s.errors)}</span> failed ({(failed * 100).toFixed(1)}%) over {s.days_total} days
        </p>
      </Card>
      <Card id="files" count={c.files} onOpen={() => go('files')}>
        <p className="text-[11.5px] text-ink-3">
          {s.files.map((f, i) => (
            <span key={f.status}>
              {i > 0 && ' · '}
              <span className="text-ink-2 tabular-nums">{n(f.n)}</span> {f.status}
            </span>
          ))}
        </p>
        <p className="mt-1 text-[11.5px] text-ink-3">{s.digests ? `${n(s.digests)} digest files for integrity checks` : read ? 'No digest files' : ''}</p>
      </Card>
    </nav>
  );
}

function Card({ id, count, onOpen, tone, children }) {
  const { label, icon: Icon } = SECTIONS[id];
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={`${label}: ${n(count)}. Open`}
      className="group relative flex min-w-0 flex-col rounded-[10px] border border-line bg-surface p-4 text-left shadow-xs transition-[border-color,box-shadow,transform] outline-none hover:-translate-y-px hover:border-line-strong hover:shadow-md focus-visible:ring-2 focus-visible:ring-brand/40 motion-reduce:transition-none motion-reduce:hover:translate-y-0"
    >
      <span className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-2 text-[12px] font-medium text-ink-2">
          <Icon aria-hidden="true" className={cn('size-4', tone === 'critical' ? 'text-sev-critical' : 'text-ink-3')} />
          {label}
        </span>
        <ArrowUpRight aria-hidden="true" className="size-4 text-ink-3 transition-colors group-hover:text-aws-link" />
      </span>
      <span className="mt-2 mb-3 text-[24px] leading-none font-semibold tracking-[-0.02em] text-ink tabular-nums">{n(count)}</span>
      <span className="mt-auto block">{children}</span>
    </button>
  );
}

function Spark({ daily }) {
  const max = Math.max(1, ...daily.map((d) => d.n));
  const w = 200;
  const h = 26;
  const step = daily.length > 1 ? w / (daily.length - 1) : w;
  const pts = daily.map((d, i) => `${(i * step).toFixed(1)},${(h - (d.n / max) * (h - 2) - 1).toFixed(1)}`).join(' ');
  return (
    <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" aria-hidden="true" className="h-[26px] w-full text-aws-chart">
      <polygon points={`0,${h} ${pts} ${w},${h}`} className="fill-current opacity-15" />
      <polyline points={pts} fill="none" stroke="currentColor" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

/* ── Inside a section: back, where you are, and a jump to the siblings ──── */
export function SectionBar({ tab, counts, caseName }) {
  const { go } = useCaseNav();
  const here = SECTIONS[tab];
  const Icon = here.icon;
  const others = ['stories', 'findings', 'identities', 'events', 'files'].filter((k) => k !== tab).map((k) => ({ key: k, label: SECTIONS[k].label, icon: SECTIONS[k].icon, meta: counts[k] == null ? null : n(counts[k]), onSelect: () => go(k) }));
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 py-2.5">
      <button
        type="button"
        onClick={() => go('overview')}
        className="inline-flex h-8 items-center gap-1.5 rounded-md border border-line bg-surface px-2.5 text-[12.5px] font-medium text-ink-2 shadow-xs transition-colors hover:bg-surface-2 hover:text-ink focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:outline-none"
      >
        <ArrowLeft aria-hidden="true" className="size-3.5" />
        Overview
      </button>
      <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-1.5 text-[12.5px]">
        <span className="max-w-[260px] truncate text-ink-3">{caseName}</span>
        <span aria-hidden="true" className="text-ink-3">
          /
        </span>
        <Menu
          label="Go to another part of this case"
          align="start"
          items={[{ key: 'overview', label: 'Overview', icon: LayoutDashboard, onSelect: () => go('overview') }, ...others, { key: 'upload', label: 'Add logs', icon: Upload, onSelect: () => go('upload') }].filter((x) => x.key !== tab)}
          triggerClassName="inline-flex h-8 items-center gap-1.5 rounded-md px-2 font-semibold text-ink transition-colors hover:bg-surface-3 focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:outline-none"
        >
          <Icon aria-hidden="true" className="size-4 text-ink-3" />
          <span aria-current="page">{here.label}</span>
          {counts[tab] != null && <span className="rounded-full bg-surface-3 px-1.5 text-[11px] font-medium text-ink-2 tabular-nums">{n(counts[tab])}</span>}
          <ChevronDown aria-hidden="true" className="size-3.5 text-ink-3" />
          <span className="sr-only">, switch to another part of this case</span>
        </Menu>
      </nav>
      <p className="hidden min-w-0 flex-1 text-right text-[12px] text-ink-3 lg:block">{here.about}</p>
    </div>
  );
}
