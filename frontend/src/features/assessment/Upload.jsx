import { useEffect, useRef, useState } from 'react';
import { Check, CircleDashed, FileUp, FolderOpen, Loader2, Upload as UploadIcon } from 'lucide-react';
import { fetchFiles, fetchIngestStatus, uploadFiles } from '../../lib/api/assessment';
import { useQuery } from '../../lib/hooks';
import { Button } from '../../ui/Button';
import { Panel, PanelHeader } from '../../ui/Panel';
import { CopyButton } from '../../ui/Copyable';
import { cn } from '../../ui/cn';
import { useToast } from '../../ui/Toast';
import { bytes, n, useCaseNav } from './caseKit';

/*
 * Upload: files go to the assessment service in batches (multipart). It keeps
 * each as evidence with its SHA-256, reads every record into the case, and
 * then the analysis runs. While a batch is being read, its progress comes
 * from the service's ingest status.
 */
async function walk(entry, prefix = '') {
  if (entry.isFile) return [await new Promise((res, rej) => entry.file((f) => res({ file: f, path: `${prefix}${f.name}` }), rej))];
  if (!entry.isDirectory) return [];
  const reader = entry.createReader();
  const all = [];
  for (;;) {
    const batch = await new Promise((res, rej) => reader.readEntries(res, rej));
    if (!batch.length) break;
    all.push(...batch);
  }
  const out = [];
  for (const e of all) out.push(...(await walk(e, `${prefix}${entry.name}/`)));
  return out;
}

export function UploadView() {
  const { caseId, go, refresh, rerun } = useCaseNav();
  const { notify } = useToast();
  const fq = useQuery((signal) => fetchFiles(caseId, { limit: 1 }, signal), [caseId]);
  const d = fq.data;
  const pick = useRef(null);
  const folder = useRef(null);
  const [over, setOver] = useState(false);
  const [run, setRun] = useState(null);
  const poller = useRef(null);
  useEffect(() => () => clearInterval(poller.current), []);

  const send = async (list) => {
    if (!list.length || run?.stage === 'upload') return;
    const total = list.reduce((s, x) => s + x.file.size, 0);
    setRun({ stage: 'upload', files: list.length, sent: 0, total, ingest: null, results: null, error: null });
    /* What the service has read so far, while it reads. */
    poller.current = setInterval(async () => {
      try {
        const ingest = await fetchIngestStatus(caseId);
        setRun((r) => (r?.stage === 'upload' ? { ...r, ingest } : r));
      } catch {
        /* the next tick tries again */
      }
    }, 2000);
    try {
      const { results } = await uploadFiles(caseId, list, ({ sent }) => setRun((r) => ({ ...r, sent })));
      clearInterval(poller.current);
      setRun((r) => ({ ...r, stage: 'stored', sent: total, results }));
      const stored = results.filter((x) => x.status === 'parsed' || x.status === 'stored').length;
      notify({ variant: 'success', title: 'Logs stored', description: `${n(stored)} of ${n(results.length)} files read. The analysis is running.` });
      /* The guide's flow: upload, then the analysis; Overview shows its progress. */
      refresh();
      rerun();
      go('overview');
    } catch (err) {
      clearInterval(poller.current);
      /* No refresh here: it would remount this tab and take the error with it. */
      setRun((r) => ({ ...r, stage: 'error', error: err?.message ?? 'Upload failed.' }));
    }
  };
  const fromInput = (e) => {
    const list = [...(e.target.files ?? [])].map((f) => ({ file: f, path: f.webkitRelativePath || f.name }));
    e.target.value = '';
    send(list);
  };
  const onDrop = async (e) => {
    e.preventDefault();
    setOver(false);
    const items = [...(e.dataTransfer.items ?? [])].map((it) => it.webkitGetAsEntry?.()).filter(Boolean);
    const list = items.length ? (await Promise.all(items.map((it) => walk(it)))).flat() : [...e.dataTransfer.files].map((f) => ({ file: f, path: f.name }));
    send(list);
  };

  const files = d ? Object.values(d.counts).reduce((s, v) => s + v, 0) : 0;
  const busy = run?.stage === 'upload';
  return (
    <div className="flex flex-col gap-4">
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={onDrop}
        className={cn('flex flex-col items-center rounded-[var(--radius-panel)] border-[1.5px] border-dashed px-5 py-9 text-center transition-colors', over ? 'border-brand bg-info-soft/50' : 'border-brand/45 bg-surface')}
      >
        <span className="grid size-11 place-items-center rounded-[12px] bg-info-soft text-brand">
          <UploadIcon aria-hidden="true" className="size-5" />
        </span>
        <h2 className="mt-3 text-[15px] font-semibold text-ink">Drop CloudTrail logs here</h2>
        <p className="mt-1 text-[12.5px] text-ink-3">
          Folders, .json, .json.gz, .zip, .tar.gz · Event history JSON/CSV · <code className="rounded border border-line bg-inset px-1 font-mono text-[11.5px]">lookup-events</code> output · GuardDuty, VPC Flow Logs and other AWS logs
        </p>
        <div className="mt-4 flex flex-wrap justify-center gap-2">
          <Button variant="primary" icon={FileUp} disabled={busy} onClick={() => pick.current?.click()}>
            Choose files
          </Button>
          <Button variant="secondary" icon={FolderOpen} disabled={busy} onClick={() => folder.current?.click()}>
            Choose folder
          </Button>
        </div>
        <input ref={pick} type="file" multiple hidden onChange={fromInput} accept=".json,.gz,.zip,.tgz,.tar,.csv,.log,.txt" />
        <input ref={folder} type="file" multiple hidden onChange={fromInput} webkitdirectory="" directory="" />
      </div>

      {run ? <Progress run={run} onFiles={() => go('files')} onOverview={() => go('overview')} /> : files > 0 && <LastIngest d={d} files={files} go={go} />}
      <HowToGet />
    </div>
  );
}

function Stage({ label, pct, state, note, indeterminate = false }) {
  return (
    <div className="rounded-[10px] border border-line bg-surface p-3">
      <div className="flex items-center gap-2 text-[12.5px] font-semibold text-ink">
        {state === 'done' ? (
          <span className="grid size-4.5 place-items-center rounded-full bg-low text-white">
            <Check aria-hidden="true" className="size-3" strokeWidth={3} />
          </span>
        ) : state === 'busy' ? (
          <Loader2 aria-hidden="true" className="size-4.5 animate-spin text-brand" />
        ) : (
          <CircleDashed aria-hidden="true" className="size-4.5 text-ink-3" />
        )}
        <span className="flex-1">{label}</span>
        <span className="text-[11.5px] font-normal text-ink-3" data-numeric="">
          {state === 'wait' || (state === 'busy' && indeterminate) ? '' : `${pct}%`}
        </span>
      </div>
      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-surface-3">
        <div className={cn('h-full rounded-full', state === 'done' ? 'bg-low' : 'bg-brand', state === 'busy' && indeterminate && 'animate-pulse')} style={{ width: `${state === 'wait' ? 0 : state === 'busy' && indeterminate ? 100 : pct}%` }} />
      </div>
      <p className="mt-1.5 text-[11.5px] text-ink-3">{note}</p>
    </div>
  );
}

function Counters({ items }) {
  return (
    <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4 xl:grid-cols-8">
      {items.map(([label, v]) => (
        <div key={label} className="rounded-[8px] border border-line px-2.5 py-2">
          <p className="text-[15px] font-semibold text-ink" data-numeric="">
            {n(v)}
          </p>
          <p className="text-[11px] text-ink-3">{label}</p>
        </div>
      ))}
    </div>
  );
}

function Progress({ run, onFiles, onOverview }) {
  const up = run.total ? Math.min(100, Math.round((run.sent / run.total) * 100)) : 100;
  const stored = run.stage === 'stored';
  const g = run.ingest;
  const by = (st) => (run.results ?? []).filter((r) => r.status === st).length;
  return (
    <Panel>
      <PanelHeader prominence="quiet" title={run.stage === 'error' ? 'Upload failed' : stored ? 'Logs stored' : 'Uploading'} subtitle={`${n(run.files)} file${run.files === 1 ? '' : 's'}, ${bytes(run.total)}`} />
      <div className="mt-3 grid gap-2 md:grid-cols-3">
        <Stage label="Upload" pct={up} state={stored || up === 100 ? 'done' : run.stage === 'upload' ? 'busy' : 'wait'} note={`${bytes(run.sent)} of ${bytes(run.total)} sent`} />
        <Stage
          label="Read & store events"
          pct={stored ? 100 : 0}
          state={stored ? 'done' : run.stage === 'upload' && (g || up === 100) ? 'busy' : 'wait'}
          note={g ? `${n(g.records)} records read · ${n(g.new_events)} new${g.current ? ` · ${String(g.current).split('/').pop()}` : ''}` : stored ? 'Stored' : 'After upload'}
          indeterminate
        />
        <Stage label="Detect attacks" pct={0} state={stored ? 'busy' : 'wait'} note={stored ? 'Started: progress on Overview' : 'Runs when the events are stored'} indeterminate />
      </div>
      {run.results && (
        <Counters
          items={[
            ['Files', run.results.length],
            ['Read', by('parsed')],
            ['Stored', by('stored')],
            ['Duplicates', by('duplicate')],
            ['Skipped', by('skipped')],
            ['Errors', by('error')],
          ]}
        />
      )}
      {run.error && <p className="mt-3 text-[12.5px] text-critical">{run.error}</p>}
      {stored && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-[10px] bg-surface-2 px-3 py-2.5 text-[12.5px] text-ink-2">
          <span>The logs are in the case with their SHA-256, and the analysis is running.</span>
          <span className="flex gap-2">
            <Button size="sm" variant="secondary" onClick={onFiles}>
              View files
            </Button>
            <Button size="sm" variant="primary" onClick={onOverview}>
              Follow the analysis
            </Button>
          </span>
        </div>
      )}
    </Panel>
  );
}

function LastIngest({ d, files, go }) {
  const c = d.counts;
  const waiting = (c.processing ?? 0) + (c.stored ?? 0);
  return (
    <Panel>
      <PanelHeader prominence="quiet" title="Logs in this case" subtitle={`${n(files)} file${files === 1 ? '' : 's'} received${c.processing ? `, ${n(c.processing)} being read` : ''}.`} />
      <Counters
        items={[
          ['New events', d.sums.new_events],
          ['Records read', d.sums.records],
          ['Unreadable records', d.sums.rejected],
          ['Duplicate files', c.duplicate ?? 0],
          ['Digest files', d.kinds.cloudtrail_digest ?? 0],
          ['Not recognised', d.kinds.unknown ?? 0],
          ['Skipped', c.skipped ?? 0],
          ['Errors', c.error ?? 0],
        ]}
      />
      {waiting > 0 && <p className="mt-2 text-[12px] text-ink-3">{n(waiting)} file{waiting === 1 ? '' : 's'} not read into events yet.</p>}
      <div className="mt-3 flex flex-wrap gap-2">
        <Button size="sm" variant="primary" onClick={() => go('findings')}>
          Findings
        </Button>
        <Button size="sm" variant="secondary" onClick={() => go('files')}>
          Files
        </Button>
      </div>
    </Panel>
  );
}

const CMD_S3 = 'aws s3 sync s3://<trail-bucket>/AWSLogs/<account-id>/CloudTrail/ ./cloudtrail-logs \\\n  --exclude "*" --include "*/2026/1[12]/*"';
const CMD_LOOKUP = 'for r in us-east-1 ap-south-1; do\n  aws cloudtrail lookup-events --region "$r" --max-results 50 \\\n    --start-time 2026-09-12T00:00:00Z --output json > "eventhistory-$r.json"\ndone';
function HowToGet() {
  return (
    <Panel>
      <PanelHeader prominence="quiet" title="How to get logs from your AWS account" subtitle="Read-only. Nothing here changes the account." />
      <div className="mt-3 grid gap-4 lg:grid-cols-2">
        <Cmd title="From the trail bucket (best: data events, digests, 90+ days)" cmd={CMD_S3} note="Include the CloudTrail-Digest folder too: it proves the files were not changed." />
        <Cmd title="No trail? Event history (90 days, management events only)" cmd={CMD_LOOKUP} note="Run it for every region you use, and us-east-1 for IAM, STS and sign-ins. The CLI pages through all events." />
      </div>
    </Panel>
  );
}
function Cmd({ title, cmd, note }) {
  return (
    <div className="min-w-0">
      <div className="flex items-center justify-between gap-2">
        <p className="text-[12.5px] font-medium text-ink">{title}</p>
        <CopyButton value={cmd} label="Copy command" size="sm" />
      </div>
      <pre className="mt-1.5 overflow-x-auto rounded-[8px] border border-line bg-inset px-3 py-2.5 font-mono text-[11.5px] leading-relaxed text-ink-2">{cmd}</pre>
      <p className="mt-1.5 text-[11.5px] text-ink-3">{note}</p>
    </div>
  );
}
