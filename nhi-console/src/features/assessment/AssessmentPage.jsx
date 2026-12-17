import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { FileDown, FolderSearch, RefreshCw, Upload } from 'lucide-react';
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
import { Badge, Btn, Card, Tip } from './kit';
import { CaseTabs, PANEL_ID, tabId } from './CaseTabs';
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

  if (cases.isError && !list) return <ErrorState error={cases.error} onRetry={cases.refetch} />;
  if (list && !list.length) return <FirstCase onCreated={(c) => selectCase(c.id)} />;

  const files = s ? s.files.reduce((x, f) => x + f.n, 0) : undefined;
  const v = a ? VERDICT[a.verdict] : null;
  const incident = a?.verdict === 'Compromised';
  const counts = {
    findings: a ? a.counts.critical + a.counts.high + a.counts.medium + a.counts.low : undefined,
    identities: s ? n(s.distinct_actors) : undefined,
    events: s ? n(s.events) : undefined,
    files: files == null ? undefined : n(files),
  };
  const toContain = () => {
    go('overview');
    // The overview loads its data first, so wait (up to ~3s) for the section to exist.
    let tries = 0;
    const land = () => {
      const el = document.getElementById('containment');
      if (!el) return void (tries++ < 60 && setTimeout(land, 50));
      el.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
      el.focus({ preventScroll: true });
    };
    setTimeout(land, 50);
  };
  return (
    <CaseNav.Provider value={nav}>
      <div className="flex flex-col gap-5" data-verdict={a?.verdict ?? 'none'}>
        <a href={`#${PANEL_ID}`} className="sr-only rounded-md bg-ink px-3 py-2 text-[12.5px] font-medium text-ink-inverse focus:not-sr-only focus:fixed focus:top-20 focus:left-4 focus:z-[100]">
          Skip to case content
        </a>
        <header className="relative -mx-3 -mt-4 overflow-hidden border-b border-line bg-surface px-3 pb-4 sm:-mx-5 sm:px-5 lg:-mx-6 lg:px-6">
          {incident && (
            <>
              <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-[radial-gradient(70%_140%_at_0%_0%,var(--color-sev-critical-soft),transparent_70%)]" />
              <div role="status" className="relative -mx-3 flex flex-wrap items-center gap-x-3 gap-y-1 bg-sev-critical px-3 py-1.5 text-[12px] text-white sm:-mx-5 sm:px-5 lg:-mx-6 lg:px-6">
                <span className="relative flex size-2" aria-hidden="true">
                  <span className="absolute inline-flex size-full rounded-full bg-white/70 motion-safe:animate-ping" />
                  <span className="relative inline-flex size-2 rounded-full bg-white" />
                </span>
                <span className="font-semibold tracking-[0.01em]">Incident mode</span>
                <span className="hidden text-white/85 sm:inline">A breach is confirmed in this case. Contain first, then investigate.</span>
                <button type="button" onClick={toContain} className="ml-auto rounded-[5px] bg-white/15 px-2 py-0.5 font-medium hover:bg-white/25">
                  Go to containment →
                </button>
              </div>
            </>
          )}
          <div className="relative mx-auto flex w-full max-w-[1760px] flex-col pt-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              {list ? <CaseBox cases={list} current={caseId} onSelect={selectCase} onCreated={(c) => selectCase(c.id)} onDeleted={() => setParams(new URLSearchParams())} /> : <div className="h-8 w-[260px] animate-pulse rounded-md bg-surface-2" />}
              <div className="flex flex-wrap items-center gap-1.5">
                <Btn variant={tab === 'upload' ? 'secondary' : 'outline'} icon={Upload} onClick={() => go('upload')} aria-pressed={tab === 'upload'}>
                  Add logs
                </Btn>
                <Btn icon={RefreshCw} disabled={!caseId || job?.state === 'running'} loading={job?.state === 'running'} onClick={rerun}>
                  Re-run analysis
                </Btn>
                <Btn variant="default" icon={FileDown} disabled={!a || !s} onClick={() => downloadReport(caseId, meta, a, s)}>
                  Download report
                </Btn>
              </div>
            </div>
            <div className="mt-5 flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1.5">
              <h1 className="text-[24px] leading-tight font-semibold tracking-[-0.03em] text-ink">Compromise assessment</h1>
              {v && (
                <Badge variant={incident ? 'critical' : a.verdict === 'Suspicious' ? 'high' : a.verdict === 'Needs review' ? 'info' : 'success'} className="text-[11.5px]">
                  <span aria-hidden="true" className={cn('size-1.5 rounded-full', v.dot)} />
                  <span className="sr-only">Verdict: </span>
                  {a.verdict}
                </Badge>
              )}
            </div>
            {s?.events > 0 ? (
              <p className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12.5px] text-ink-3">
                <span className="tabular-nums">
                  {ts(s.first).slice(0, 10)} → {ts(s.last).slice(0, 10)} UTC
                </span>
                <span aria-hidden="true" className="text-line-strong">
                  /
                </span>
                <Tip content={s.accounts.map((x) => `${x.name ?? ''} ${x.v}`.trim()).join('\n')}>
                  <span tabIndex={0} className="cursor-default underline decoration-line-strong decoration-dotted underline-offset-4">
                    {s.accounts.length} account{s.accounts.length === 1 ? '' : 's'}
                  </span>
                </Tip>
                <span aria-hidden="true" className="text-line-strong">
                  /
                </span>
                <Tip content={s.regions.map((x) => x.v).join('\n')}>
                  <span tabIndex={0} className="cursor-default underline decoration-line-strong decoration-dotted underline-offset-4">
                    {s.regions.length} region{s.regions.length === 1 ? '' : 's'}
                  </span>
                </Tip>
                {a && (
                  <>
                    <span aria-hidden="true" className="text-line-strong">
                      /
                    </span>
                    <span title={`${ts(a.ran_at, { seconds: true })} UTC`}>Analysed {ago(a.ran_at)}</span>
                  </>
                )}
              </p>
            ) : (
              <p className="mt-1.5 text-[12.5px] text-ink-3">Did an attacker get in, how far did they get, and how complete are the logs?</p>
            )}
          </div>
        </header>
        <div className="sticky top-16 z-30 -mx-3 -mt-5 border-b border-line bg-canvas/85 px-3 py-2 backdrop-blur-md sm:-mx-5 sm:px-5 lg:-mx-6 lg:px-6">
          <div className="mx-auto w-full max-w-[1760px]">
            <CaseTabs value={tab} onChange={go} counts={counts} alert={incident && a.counts.critical > 0} />
          </div>
        </div>

        <div id={PANEL_ID} data-case-tab="" role="tabpanel" tabIndex={-1} aria-labelledby={tab === 'upload' ? undefined : tabId(tab)} aria-label={tab === 'upload' ? 'Add logs' : undefined} className="outline-none">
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
        <FindingDrawer id={params.get('f')} onClose={() => setParams((prev) => withParam(prev, 'f', null, 'e'))} />
        <EventDrawer id={params.get('e')} onClose={() => setParams((prev) => withParam(prev, 'e', null))} />
      </div>
    </CaseNav.Provider>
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
