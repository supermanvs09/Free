import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { FileDown, FolderSearch, RefreshCw, Upload } from 'lucide-react';
import { fetchAnalysis, fetchAnalyzeStatus, fetchCases, fetchFindings, fetchSummary, startAnalysis } from '../../lib/api/cases';
import { refreshEverywhere } from '../../lib/local/state';
import { useQuery } from '../../lib/hooks';
import { Button } from '../../ui/Button';
import { Panel } from '../../ui/Panel';
import { DetailSkeleton } from '../../ui/Skeleton';
import { ErrorState } from '../../ui/States';
import { useToast } from '../../ui/Toast';
import { cn } from '../../ui/cn';
import { CaseNameForm, CaseSwitcher } from './CaseBox';
import { EventDrawer, EventsTab } from './Events';
import { EVENT_FILTER_KEYS } from './FilterBar';
import { FindingDrawer, FindingsTab, useSplit } from './Findings';
import { SectionBar, sectionCounts } from './Sections';
import { Overview } from './Overview';
import { FilesTab, IdentitiesTab } from './Tables';
import { UploadView } from './Upload';
import { CaseNav, n, short, ts } from './caseKit';

/*
 * Compromise assessment. One case per AWS account (or investigation): its
 * logs are uploaded, analysed, and read through five tabs. The case box
 * top left picks the case; everything below it is that case only.
 */
const TABS = ['overview', 'findings', 'identities', 'events', 'files', 'upload'];
const FILTER_KEYS = [...new Set(['min', 'q', 'status', 'nature', 'kind', 'sort', ...EVENT_FILTER_KEYS])];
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
  const split = useSplit();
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

  if (cases.isError && !list) return <ErrorState error={cases.error} onRetry={cases.refetch} />;
  if (list && !list.length) return <FirstCase onCreated={(c) => selectCase(c.id)} />;

  const files = s ? s.files.reduce((x, f) => x + f.n, 0) : undefined;
  return (
    <CaseNav.Provider value={nav}>
      <div className="flex flex-col gap-4">
        <header className="-mx-3 -mt-4 border-b border-line bg-surface px-3 pt-4 sm:-mx-5 sm:px-5 lg:-mx-6 lg:px-6">
          <div className="mx-auto flex w-full max-w-[1760px] flex-wrap items-start justify-between gap-x-6 gap-y-3 pb-4">
            <div className="min-w-0">
              {list ? (
                <CaseSwitcher cases={list} current={caseId} onSelect={selectCase} onCreated={(c) => selectCase(c.id)} onDeleted={() => setParams(new URLSearchParams())} />
              ) : (
                <div className="h-7 w-[340px] animate-pulse rounded-md bg-surface-2" />
              )}
              {s?.events > 0 && (
                <p className="mt-1.5 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[12px] text-ink-3">
                  <span data-numeric="" className="text-ink-2">
                    {n(s.events)} events
                  </span>
                  <span aria-hidden="true">·</span>
                  <span data-numeric="">
                    {ts(s.first).slice(0, 10)} → {ts(s.last).slice(0, 10)} UTC
                  </span>
                  <span aria-hidden="true">·</span>
                  <span title={s.accounts.map((x) => x.name ?? x.v).join(', ')}>
                    {more(
                      s.accounts.map((x) => x.name ?? x.v),
                      'account',
                    )}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span title={s.regions.map((x) => x.v).join(', ')}>
                    {more(
                      s.regions.map((x) => x.v),
                      'region',
                    )}
                  </span>
                </p>
              )}
            </div>
            <div role="group" aria-label="Case actions" className="inline-flex overflow-hidden rounded-md border border-line bg-surface shadow-xs">
              <GroupButton icon={Upload} pressed={tab === 'upload'} onClick={() => go('upload')}>
                Upload logs
              </GroupButton>
              <GroupButton icon={RefreshCw} spin={job?.state === 'running'} disabled={!caseId || job?.state === 'running'} onClick={rerun}>
                {job?.state === 'running' ? 'Analysing…' : 'Re-run analysis'}
              </GroupButton>
              <GroupButton icon={FileDown} disabled={!a || !s} onClick={() => downloadReport(caseId, meta, a, s)}>
                Report
              </GroupButton>
            </div>
          </div>
          {tab !== 'overview' && (
            <div className="mx-auto w-full max-w-[1760px] border-t border-line">
              <SectionBar tab={tab} counts={sectionCounts(a, s)} caseName={meta?.name ?? ''} />
            </div>
          )}
        </header>

        <div data-case-tab="">
          {!caseId || !s || analysis.status === 'loading' || summary.status === 'loading' ? (
            <Panel>
              <DetailSkeleton rows={8} />
            </Panel>
          ) : tab === 'upload' ? (
            <UploadView key={caseId} />
          ) : tab === 'files' ? (
            <FilesTab filters={filters} setFilters={setFilters} />
          ) : !a ? (
            <NoResults onUpload={() => go('upload')} hasFiles={Boolean(files)} />
          ) : tab === 'overview' ? (
            <Overview a={a} s={s} job={job} onRerun={rerun} />
          ) : tab === 'findings' ? (
            <FindingsTab counts={a.counts} cleared={a.cleared} filters={filters} setFilters={setFilters} selected={params.get('f')} />
          ) : tab === 'identities' ? (
            <IdentitiesTab filters={filters} setFilters={setFilters} />
          ) : tab === 'events' ? (
            <EventsTab key={JSON.stringify(filters)} filters={filters} setFilters={setFilters} />
          ) : null}
        </div>
        <FindingDrawer id={split && tab === 'findings' ? null : params.get('f')} onClose={() => setParams((prev) => withParam(prev, 'f', null, 'e'))} />
        <EventDrawer id={params.get('e')} onClose={() => setParams((prev) => withParam(prev, 'e', null))} />
      </div>
    </CaseNav.Provider>
  );
}

const more = (xs, noun) => (xs.length <= 1 ? (xs[0] ?? `no ${noun}s`) : `${xs[0]} +${xs.length - 1} ${noun}${xs.length > 2 ? 's' : ''}`);

function GroupButton({ icon: Icon, children, pressed, spin, ...props }) {
  return (
    <button
      type="button"
      aria-pressed={pressed == null ? undefined : pressed}
      className={cn(
        'inline-flex h-8 items-center gap-1.5 border-r border-line px-3 text-[12.5px] font-medium whitespace-nowrap text-ink-2 transition-colors last:border-r-0 hover:bg-surface-2 hover:text-ink focus-visible:relative focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:outline-none disabled:pointer-events-none disabled:opacity-50',
        pressed && 'bg-surface-3 text-ink',
      )}
      {...props}
    >
      <Icon aria-hidden="true" className={cn('size-3.5', spin && 'animate-spin motion-reduce:animate-none')} />
      {children}
    </button>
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
    <div className="mx-auto mt-10 w-full max-w-md">
      <Panel>
        <span className="grid size-10 place-items-center rounded-[10px] bg-info-soft text-brand">
          <FolderSearch aria-hidden="true" className="size-5" />
        </span>
        <h1 className="mt-3 text-[17px] font-semibold text-ink">Create your first case</h1>
        <p className="mt-1 mb-4 text-[12.5px] text-ink-3">A case holds the logs of one AWS account or one investigation, and everything found in them.</p>
        <CaseNameForm onCreated={onCreated} defaultName={name} />
      </Panel>
    </div>
  );
}

function NoResults({ onUpload, hasFiles }) {
  return (
    <Panel className="flex flex-col items-start gap-3">
      <p className="text-[13.5px] font-semibold text-ink">{hasFiles ? 'Waiting for the analysis' : 'No logs in this case yet'}</p>
      <p className="max-w-xl text-[12.5px] text-ink-3">
        {hasFiles ? 'The files are stored with their SHA-256. Results appear here once the assessment server has read them and run the analysis.' : 'Upload CloudTrail logs, an Event history export or lookup-events output to start.'}
      </p>
      <Button variant="primary" size="sm" icon={Upload} onClick={onUpload}>
        Upload logs
      </Button>
    </Panel>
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
