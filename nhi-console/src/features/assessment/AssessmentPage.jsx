import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { FileDown, FolderSearch, Link2, Loader2, RefreshCw, Upload } from 'lucide-react';
import { fetchAnalysis, fetchAnalyzeStatus, fetchCases, fetchFindings, fetchSummary, startAnalysis } from '../../lib/api/cases';
import { refreshEverywhere } from '../../lib/local/state';
import { useQuery } from '../../lib/hooks';
import { DetailSkeleton } from '../../ui/Skeleton';
import { ErrorState } from '../../ui/States';
import { useToast } from '../../ui/Toast';
import { CaseBox, CaseNameForm } from './CaseBox';
import { EventDrawer, EventsTab } from './Events';
import { EVENT_FILTER_KEYS } from './FilterBar';
import { FindingDrawer, FindingsTab } from './Findings';
import { Overview } from './Overview';
import { FilesTab, IdentitiesTab } from './Tables';
import { UploadView } from './Upload';
import { CaseNav, VERDICT, ago, n, short, ts } from './caseKit';
import { Btn, Card, Tip } from './kit';
import { BottomTabs, CaseRail, PANEL_ID, SECTIONS, StatusCard, tabId, useRailCollapsed, useSectionKeys, useWide } from './CaseRail';
import { JumpButton, JumpTo } from './JumpTo';
import { useIncident } from './useIncident';
import { cn } from '../../ui/cn';

/*
 * Compromise assessment. One case per AWS account (or investigation): its
 * logs are uploaded, analysed, and read through five tabs. The case box
 * top left picks the case; everything below it is that case only.
 */
const TABS = ['overview', 'findings', 'identities', 'events', 'files', 'upload'];
const FILTER_KEYS = [...new Set(['min', 'sev', 'tactic', 'conf', 'q', 'status', 'nature', 'kind', 'max', 'sort', ...EVENT_FILTER_KEYS])];
const LAST = 'nhi.assessment.case';
const remember = (id) => {
  try {
    localStorage.setItem(LAST, id);
  } catch {
    /* private mode: the case is still in the URL */
  }
};
const recall = () => {
  try {
    return localStorage.getItem(LAST);
  } catch {
    return null;
  }
};

export default function AssessmentPage() {
  const [params, setParams] = useSearchParams();
  const cases = useQuery((signal) => fetchCases(signal), []);
  const list = cases.data?.cases;
  const wanted = params.get('case') ?? recall();
  const caseId = list?.some((c) => c.id === wanted) ? wanted : (list?.[0]?.id ?? null);
  const meta = list?.find((c) => c.id === caseId);

  const analysis = useQuery((signal) => (caseId ? fetchAnalysis(caseId, signal) : Promise.resolve(null)), [caseId]);
  const summary = useQuery((signal) => (caseId ? fetchSummary(caseId, signal) : Promise.resolve(null)), [caseId]);
  const a = analysis.data;
  const s = summary.data;
  const inc = useIncident(a?.verdict === 'Compromised' ? a : null);
  const empty = meta && !meta.events;
  const tab = TABS.includes(params.get('tab')) ? params.get('tab') : empty ? 'upload' : 'overview';
  /* In URL order, so the newest filter is last ("Remove last filter"). */
  const filters = useMemo(() => Object.fromEntries([...params].filter(([k, v]) => FILTER_KEYS.includes(k) && v)), [params]);

  useEffect(() => {
    if (caseId) remember(caseId);
  }, [caseId]);

  const go = useCallback(
    (next, extra = {}) => {
      const p = new URLSearchParams();
      p.set('case', caseId);
      if (next !== 'overview' || empty) p.set('tab', next);
      for (const [k, v] of Object.entries(extra)) if (v) p.set(k, v);
      setParams(p);
    },
    [caseId, empty, setParams],
  );
  const setFilters = useCallback(
    (patch) => {
      setParams((prev) => {
        const p = new URLSearchParams(prev);
        for (const [k, v] of Object.entries(patch)) {
          if (v == null || v === '') p.delete(k);
          else p.set(k, v);
        }
        p.delete('f');
        p.delete('e');
        return p;
      });
    },
    [setParams],
  );
  const openFinding = useCallback((id) => setParams((prev) => withParam(prev, 'f', id, 'e')), [setParams]);
  const openEvent = useCallback((id) => setParams((prev) => withParam(prev, 'e', id)), [setParams]);
  const selectCase = (id) => {
    remember(id);
    setParams(new URLSearchParams({ case: id }));
  };

  /* Re-run: the stages play through, then every tab reloads. */
  const { notify } = useToast();
  const [jobState, setJobState] = useState(null);
  const timer = useRef(null);
  useEffect(() => () => clearTimeout(timer.current), []);
  const job = jobState?.caseId === caseId ? jobState : null;
  const setJob = (j) => setJobState({ ...j, caseId: j.caseId ?? caseId });
  const rerun = async () => {
    try {
      let j = await startAnalysis(caseId);
      j.caseId = caseId;
      setJob(j);
      const poll = async () => {
        j = await fetchAnalyzeStatus(caseId);
        j.caseId = caseId;
        setJob(j);
        if (j.state === 'running') timer.current = setTimeout(poll, 250);
        else if (j.state === 'done') {
          refreshEverywhere();
          notify({
            variant: 'success',
            title: `Analysis finished: ${j.verdict}`,
            description: `${n(j.total)} events in ${j.elapsed}s.`,
          });
        } else if (j.state === 'error')
          notify({
            variant: 'error',
            title: 'Analysis could not run',
            description: j.error,
          });
      };
      if (j.state === 'running') timer.current = setTimeout(poll, 250);
      else if (j.state === 'error')
        notify({
          variant: 'error',
          title: 'Analysis could not run',
          description: j.error,
        });
    } catch (err) {
      notify({
        variant: 'error',
        title: 'Analysis could not start',
        description: err?.message,
      });
    }
  };

  /* `/` searches the open tab; Esc closes drawers (the drawer handles it). */
  useEffect(() => {
    const on = (e) => {
      if (e.key !== '/' || e.metaKey || e.ctrlKey || /input|textarea|select/i.test(document.activeElement?.tagName ?? '')) return;
      const box = document.querySelector('[data-case-tab] input[type="search"]');
      if (box) {
        e.preventDefault();
        box.focus();
      }
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, []);

  /* Add filters to the Events tab: merged when Events is open, a fresh view
     from any other tab. */
  const addFilter = useCallback((patch) => (tab === 'events' ? setFilters(patch) : go('events', patch)), [tab, setFilters, go]);
  const nav = useMemo(() => ({ caseId, go, openFinding, openEvent, addFilter }), [caseId, go, openFinding, openEvent, addFilter]);
  const wide = useWide();
  const [collapsed, toggleRail] = useRailCollapsed();
  const [help, setHelp] = useState(false);
  const [jump, setJump] = useState(false);
  const toggleHelp = useCallback(() => setHelp((h) => !h), []);
  useSectionKeys(go, wide ? toggleRail : null, toggleHelp);

  if (cases.isError && !list) return <ErrorState error={cases.error} onRetry={cases.refetch} />;
  if (list && !list.length) return <FirstCase onCreated={(c) => selectCase(c.id)} />;

  const files = s ? s.files.reduce((x, f) => x + f.n, 0) : undefined;
  const v = a ? VERDICT[a.verdict] : null;
  const counts = {
    findings: a ? a.counts.critical + a.counts.high + a.counts.medium + a.counts.low : undefined,
    identities: s ? n(s.distinct_actors) : undefined,
    events: s ? n(s.events) : undefined,
    files: files == null ? undefined : n(files),
  };
  const running = job?.state === 'running';
  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(`${location.origin}/assessment?case=${caseId}`);
      notify({ variant: 'success', title: 'Link copied' });
    } catch {
      notify({ variant: 'error', title: 'Could not copy the link' });
    }
  };
  const section = SECTIONS.find((x) => x.value === tab) ?? SECTIONS[0];
  const caseBox = list ? { cases: list, current: caseId, onSelect: selectCase, onCreated: (c) => selectCase(c.id), onDeleted: () => setParams(new URLSearchParams()) } : null;
  const actions = [
    { label: 'Re-run analysis', icon: RefreshCw, run: rerun, disabled: !caseId || running },
    { label: 'Add logs', icon: Upload, run: () => go('upload') },
    { label: 'Download report', icon: FileDown, run: () => downloadReport(caseId, meta, a, s), disabled: !a || !s },
    { label: 'Copy link to this case', icon: Link2, run: copyLink },
  ];
  return (
    <CaseNav.Provider value={nav}>
      <div className="flex items-start gap-5" data-verdict={a?.verdict ?? 'none'}>
        <a href={`#${PANEL_ID}`} className="sr-only rounded-md bg-ink px-3 py-2 text-[12.5px] font-medium text-ink-inverse focus:not-sr-only focus:fixed focus:top-20 focus:left-4 focus:z-[100]">
          Skip to case content
        </a>
        {wide &&
          (caseBox ? (
            <CaseRail value={tab} onChange={go} counts={counts} critical={a?.counts.critical ?? 0} a={a} inc={inc} caseBox={caseBox} collapsed={collapsed} onToggle={toggleRail} help={help} onHelp={setHelp} />
          ) : (
            <div className="h-[60vh] w-[248px] animate-pulse rounded-xl bg-surface-2" />
          ))}
        <div className="flex min-w-0 flex-1 flex-col gap-4 pb-16 lg:pb-0">
          {!wide && (
            <div className="flex flex-col gap-3">
              {caseBox ? <CaseBox {...caseBox} /> : <div className="h-8 w-[260px] animate-pulse rounded-md bg-surface-2" />}
              {a && tab === 'overview' && <StatusCard a={a} inc={inc} go={go} />}
            </div>
          )}
          <header className="flex flex-col gap-3 border-b border-line pb-4 xl:flex-row xl:items-end xl:justify-between">
            <div className="min-w-0">
              <p className="flex min-w-0 items-center gap-1.5 text-[12px] text-ink-3">
                <span className="shrink-0">Compromise assessment</span>
                <span aria-hidden="true">/</span>
                <span className="truncate text-ink-2">{meta?.name ?? '…'}</span>
              </p>
              <h1 className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[24px] leading-tight font-semibold tracking-[-0.03em] text-ink">
                {section.label}
                {counts[tab] != null && <span className="text-[15px] font-normal tracking-normal text-ink-3 tabular-nums">{counts[tab]}</span>}
                {tab === 'overview' && v && <VerdictTag verdict={a.verdict} />}
              </h1>
              <Describe tab={tab} s={s} a={a} />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <JumpButton onOpen={() => setJump(true)} />
              <div role="group" aria-label="Case actions" className="inline-flex h-8 divide-x divide-line overflow-hidden rounded-md border border-line bg-surface text-[12.5px] font-medium text-ink shadow-xs">
                <button type="button" onClick={rerun} disabled={!caseId || running} className="inline-flex items-center gap-1.5 px-2.5 hover:bg-surface-2 disabled:opacity-50">
                  {running ? <Loader2 aria-hidden="true" className="size-3.5 animate-spin" /> : <RefreshCw aria-hidden="true" className="size-3.5" />}
                  {running ? 'Analysing…' : 'Re-run'}
                </button>
                <button type="button" onClick={() => downloadReport(caseId, meta, a, s)} disabled={!a || !s} className="inline-flex items-center gap-1.5 px-2.5 hover:bg-surface-2 disabled:opacity-50">
                  <FileDown aria-hidden="true" className="size-3.5" /> Report
                </button>
                <Tip content="Copy link to this case">
                  <button type="button" onClick={copyLink} aria-label="Copy link to this case" className="grid w-8 place-items-center hover:bg-surface-2">
                    <Link2 aria-hidden="true" className="size-3.5" />
                  </button>
                </Tip>
              </div>
            </div>
          </header>

          <div id={PANEL_ID} data-case-tab="" role="tabpanel" tabIndex={-1} aria-labelledby={tabId(tab)} className="outline-none">
            {!caseId || !s || analysis.status === 'loading' || summary.status === 'loading' ? (
              <Card className="p-5">
                <DetailSkeleton rows={8} />
              </Card>
            ) : tab === 'upload' ? (
              <UploadView key={caseId} />
            ) : tab === 'files' ? (
              <FilesTab filters={filters} setFilters={setFilters} />
            ) : !a ? (
              <NoResults onUpload={() => go('upload')} hasFiles={Boolean(files)} />
            ) : tab === 'overview' ? (
              <Overview a={a} s={s} job={job} onRerun={rerun} />
            ) : tab === 'findings' ? (
              <FindingsTab counts={a.counts} cleared={a.cleared} filters={filters} setFilters={setFilters} />
            ) : tab === 'identities' ? (
              <IdentitiesTab filters={filters} setFilters={setFilters} />
            ) : tab === 'events' ? (
              <EventsTab key={JSON.stringify(filters)} filters={filters} setFilters={setFilters} />
            ) : null}
          </div>
        </div>
        <FindingDrawer id={params.get('f')} onClose={() => setParams((prev) => withParam(prev, 'f', null, 'e'))} />
        <EventDrawer id={params.get('e')} onClose={() => setParams((prev) => withParam(prev, 'e', null))} />
      </div>
      {!wide && <BottomTabs value={tab} onChange={go} counts={counts} critical={a?.counts.critical ?? 0} />}
      <JumpTo open={jump} onOpenChange={setJump} caseId={caseId} stories={a?.stories ?? []} onSection={go} onAttack={(st) => go('overview', { attack: st.id })} onFinding={openFinding} actions={actions} />
    </CaseNav.Provider>
  );
}

const ABOUT = {
  findings: 'What the analysis found, worst first. Open one for its evidence and the events behind it.',
  identities: 'Every identity that acted in these logs, human and non-human, with what each one did.',
  events: 'Every event in the case. Filter down, then open one for its full CloudTrail record.',
  files: 'Every file received, with its SHA-256 fingerprint and what was read from it.',
  upload: 'Files, folders, archives or pasted output. Each file is fingerprinted with SHA-256 before it is stored.',
};
function Describe({ tab, s, a }) {
  if (tab !== 'overview' || !s?.events) return <p className="mt-1 max-w-[80ch] text-[12.5px] text-ink-3">{tab === 'overview' ? 'Did an attacker get in, how far did they get, and how complete are the logs?' : ABOUT[tab]}</p>;
  return (
    <p className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[12.5px] text-ink-3">
      <span className="tabular-nums">
        {ts(s.first).slice(0, 10)} → {ts(s.last).slice(0, 10)} UTC
      </span>
      <span aria-hidden="true">·</span>
      <Tip content={s.accounts.map((x) => `${x.name ?? ''} ${x.v}`.trim()).join('\n')}>
        <span tabIndex={0} className="cursor-default underline decoration-line-strong decoration-dotted underline-offset-4">
          {s.accounts.length} account{s.accounts.length === 1 ? '' : 's'}
        </span>
      </Tip>
      <span aria-hidden="true">·</span>
      <Tip content={s.regions.map((x) => x.v).join('\n')}>
        <span tabIndex={0} className="cursor-default underline decoration-line-strong decoration-dotted underline-offset-4">
          {s.regions.length} region{s.regions.length === 1 ? '' : 's'}
        </span>
      </Tip>
      {a && (
        <>
          <span aria-hidden="true">·</span>
          <span title={`${ts(a.ran_at, { seconds: true })} UTC`}>
            Analysed {ago(a.ran_at)} with {a.rules} checks
          </span>
        </>
      )}
    </p>
  );
}

/* The verdict as a squared status tag, solid when it is a breach. */
function VerdictTag({ verdict }) {
  const solid = verdict === 'Compromised';
  const tone = solid
    ? 'bg-sev-critical text-white border-sev-critical'
    : verdict === 'Suspicious'
      ? 'border-sev-high/50 text-sev-high-ink bg-sev-high-soft'
      : verdict === 'Needs review'
        ? 'border-line-strong text-ink bg-surface-2'
        : 'border-aws-success/40 text-aws-success bg-surface';
  return (
    <span className={cn('inline-flex h-6 items-center gap-1.5 rounded-[4px] border px-2 text-[11.5px] font-semibold', tone)}>
      <span className="sr-only">Verdict: </span>
      {!solid && <span aria-hidden="true" className={cn('size-1.5 rounded-full', VERDICT[verdict]?.dot)} />}
      {verdict}
    </span>
  );
}

function withParam(prev, k, v, alsoDrop) {
  const p = new URLSearchParams(prev);
  if (v) p.set(k, v);
  else p.delete(k);
  if (alsoDrop) p.delete(alsoDrop);
  return p;
}

function FirstCase({ onCreated }) {
  const [name] = useState(() => `Case ${new Date().toISOString().slice(0, 10)}`);
  return (
    <div className="mx-auto mt-12 w-full max-w-md">
      <Card className="p-6">
        <span className="grid size-9 place-items-center rounded-lg border border-line text-ink-2 shadow-xs">
          <FolderSearch aria-hidden="true" className="size-4" />
        </span>
        <h1 className="mt-4 text-[17px] font-semibold tracking-[-0.01em] text-ink">Create your first case</h1>
        <p className="mt-1 mb-5 text-[12.5px] text-ink-3">A case holds the logs of one AWS account or one investigation, and everything found in them.</p>
        <CaseNameForm onCreated={onCreated} defaultName={name} />
      </Card>
    </div>
  );
}

function NoResults({ onUpload, hasFiles }) {
  return (
    <Card className="flex flex-col items-center gap-2 px-6 py-14 text-center">
      <span className="grid size-9 place-items-center rounded-lg border border-line text-ink-2 shadow-xs">
        <Upload aria-hidden="true" className="size-4" />
      </span>
      <p className="mt-2 text-[14px] font-semibold text-ink">{hasFiles ? 'Waiting for the analysis' : 'No logs in this case yet'}</p>
      <p className="max-w-xl text-[12.5px] text-ink-3">
        {hasFiles ? 'The files are stored with their SHA-256. Results appear here once the assessment server has read them and run the analysis.' : 'Upload CloudTrail logs, an Event history export or lookup-events output to start.'}
      </p>
      <Btn variant="default" icon={Upload} onClick={onUpload} className="mt-2">
        Upload logs
      </Btn>
    </Card>
  );
}

/* A plain-text report of the case: verdict, stories, findings, coverage. */
async function downloadReport(caseId, meta, a, s) {
  const { findings } = await fetchFindings(caseId, { status: 'all' });
  const L = [];
  L.push(`# Compromise assessment: ${meta.name}`, '');
  L.push(
    `Verdict: ${a.verdict}`,
    `Analysed: ${ts(a.ran_at)} UTC · ${n(a.events_analyzed)} events · ${a.rules} rules`,
    `Logs: ${ts(s.first)} → ${ts(s.last)} UTC (${s.days_total} days) · accounts ${s.accounts.map((x) => `${x.name ?? ''} ${x.v}`.trim()).join(', ')} · regions ${s.regions.map((x) => x.v).join(', ')}`,
    '',
  );
  L.push(`Findings: ${a.counts.critical} critical, ${a.counts.high} high, ${a.counts.medium} medium, ${a.counts.low} low${a.cleared ? `, ${a.cleared} cleared` : ''}`, '');
  if (a.reasons.length) L.push('## Why', ...a.reasons.map((r) => `- ${r}`), '');
  for (const st of a.stories) {
    L.push(`## ${st.title} (${st.severity}, ${st.label.toLowerCase()})`, `${ts(st.first)} → ${ts(st.last)} UTC · IPs ${st.ips.map((x) => x.ip).join(', ') || '-'} · ${st.tactics.join(' > ')}`);
    for (const step of st.steps) L.push(`- ${ts(step.time)}  [${step.severity}] ${step.title}: ${step.summary}`);
    L.push('');
  }
  L.push('## All findings');
  for (const f of findings) L.push(`- [${f.severity}] ${f.title} · ${short(f.actor)} · ${f.target} · ${n(f.count)} events · first ${ts(f.first)} UTC · ${f.confidence}${f.cleared ? ` · CLEARED by ${f.cleared.by}: ${f.cleared.note}` : ''}`);
  L.push(
    '',
    `## Coverage: ${a.coverage.level}`,
    ...a.coverage.notes.map((x) => `- ${x.text}`),
    `- Integrity: ${a.coverage.integrity.digests ? `${n(a.coverage.integrity.verified)} files verified against ${n(a.coverage.integrity.digests)} digests` : 'not provable (no digest files)'}`,
  );
  if (a.coverage.blind_spots.length) L.push('', 'What these logs cannot show:', ...a.coverage.blind_spots.map((b) => `- ${b}`));
  const url = URL.createObjectURL(new Blob([L.join('\n')], { type: 'text/markdown' }));
  const el = document.createElement('a');
  el.href = url;
  el.download = `${meta.name.replace(/[^\w.-]+/g, '-').toLowerCase()}-assessment.md`;
  el.click();
  URL.revokeObjectURL(url);
}
