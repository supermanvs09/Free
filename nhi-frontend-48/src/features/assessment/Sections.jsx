import { ArrowLeft, ChevronDown, FileStack, Swords, Fingerprint, LayoutDashboard, ScrollText, ShieldAlert, Upload } from 'lucide-react';
import { Menu } from '../../ui/Menu';
import { SEV_ORDER, n, useCaseNav } from './caseKit';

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
