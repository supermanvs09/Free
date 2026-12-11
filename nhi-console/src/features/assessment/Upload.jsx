import { useRef, useState } from 'react';
import { Check, CircleDashed, FileUp, FolderOpen, Loader2, PlugZap, Upload as UploadIcon } from 'lucide-react';
import { fetchFiles, sha256, uploadFiles } from '../../lib/api/cases';
import { useQuery } from '../../lib/hooks';
import { Button } from '../../ui/Button';
import { Panel, PanelHeader } from '../../ui/Panel';
import { CopyButton } from '../../ui/Copyable';
import { cn } from '../../ui/cn';
import { n, useCaseNav } from './caseKit';

/*
 * Upload: the first screen of an empty case. Files are fingerprinted
 * (SHA-256, for chain of custody) and listed in the case; reading them and
 * running detection happens on the assessment server.
 */
const MAX_HASH = 256 * 1024 * 1024;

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

export function UploadView({ onConnect }) {
  const { caseId, go } = useCaseNav();
  const fq = useQuery((signal) => fetchFiles(caseId, { limit: 100000 }, signal), [caseId]);
  const files = fq.data?.rows ?? [];
  const pick = useRef(null);
  const folder = useRef(null);
  const [over, setOver] = useState(false);
  const [run, setRun] = useState(null);

  const send = async (list) => {
    if (!list.length) return;
    setRun({ stage: 'upload', done: 0, total: list.length, result: null, error: null });
    try {
      const meta = [];
      for (let i = 0; i < list.length; i += 1) {
        const { file, path } = list[i];
        meta.push({ path, size: file.size, sha256: file.size <= MAX_HASH ? await sha256(file) : null });
        setRun((r) => ({ ...r, done: i + 1 }));
      }
      const result = await uploadFiles(caseId, meta);
      setRun((r) => ({ ...r, stage: 'stored', result }));
    } catch (err) {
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

  /* What the case already holds, counted from its files. */
  const by = (s) => files.filter((f) => f.status === s);
  const parsed = by('parsed');
  const last = {
    newEvents: parsed.reduce((s, f) => s + f.new_events, 0),
    read: parsed.reduce((s, f) => s + (f.records ?? f.new_events), 0),
    dup: by('duplicate').length,
    digest: by('digest').length,
    other: by('other').length,
    unknown: files.filter((f) => f.kind === 'unknown').length,
    waiting: by('uploaded').length,
  };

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
          Folders, .json, .json.gz, .zip, .tar.gz · Event history JSON/CSV · <code className="rounded border border-line bg-inset px-1 font-mono text-[11.5px]">lookup-events</code> output
        </p>
        <div className="mt-4 flex flex-wrap justify-center gap-2">
          <Button variant="primary" icon={FileUp} onClick={() => pick.current?.click()}>
            Choose files
          </Button>
          <Button variant="secondary" icon={FolderOpen} onClick={() => folder.current?.click()}>
            Choose folder
          </Button>
        </div>
        <input ref={pick} type="file" multiple hidden onChange={fromInput} accept=".json,.gz,.zip,.tgz,.tar,.csv" />
        <input ref={folder} type="file" multiple hidden onChange={fromInput} webkitdirectory="" directory="" />
        <button type="button" onClick={onConnect} className="mt-3 inline-flex items-center gap-1.5 text-[12px] text-ink-3 hover:text-brand">
          <PlugZap aria-hidden="true" className="size-3.5" /> Or read them from an S3 bucket instead
        </button>
      </div>

      {run ? <Progress run={run} onFiles={() => go('files')} /> : files.length > 0 && <LastIngest last={last} files={files.length} go={go} />}
      <HowToGet />
    </div>
  );
}

function Stage({ label, pct, state, note }) {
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
          {state === 'wait' ? '' : `${pct}%`}
        </span>
      </div>
      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-surface-3">
        <div className={cn('h-full rounded-full', state === 'done' ? 'bg-low' : 'bg-brand')} style={{ width: `${state === 'wait' ? 0 : pct}%` }} />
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

function Progress({ run, onFiles }) {
  const up = Math.round((run.done / run.total) * 100);
  const stored = run.stage === 'stored';
  const r = run.result;
  return (
    <Panel>
      <PanelHeader prominence="quiet" title={run.stage === 'error' ? 'Upload failed' : stored ? 'Files stored' : 'Uploading'} />
      <div className="mt-3 grid gap-2 md:grid-cols-3">
        <Stage label="Upload" pct={up} state={stored ? 'done' : run.stage === 'upload' ? 'busy' : 'wait'} note={`${n(run.done)} of ${n(run.total)} files fingerprinted (SHA-256)`} />
        <Stage label="Read & store events" pct={0} state="wait" note={stored ? 'Waiting for the assessment server' : 'After upload'} />
        <Stage label="Detect attacks" pct={0} state="wait" note="Runs when the events are stored" />
      </div>
      {r && <Counters items={[['New events', 0], ['Events read', 0], ['Duplicate files', r.duplicates], ['Digest files', r.files.filter((f) => f.kind === 'digest').length], ['Other AWS logs', 0], ['Not recognised', r.files.filter((f) => f.kind === 'unknown').length], ['Unreadable lines', 0], ['Errors', 0]]} />}
      {run.error && <p className="mt-3 text-[12.5px] text-critical">{run.error}</p>}
      {stored && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-[10px] bg-surface-2 px-3 py-2.5 text-[12.5px] text-ink-2">
          <span>
            {n(r.uploaded)} file{r.uploaded === 1 ? '' : 's'} added to the case with {r.uploaded === 1 ? 'its' : 'their'} SHA-256{r.duplicates ? `, ${n(r.duplicates)} already in it` : ''}. The assessment server reads them and runs the analysis; it is not connected in this workspace.
          </span>
          <Button size="sm" variant="secondary" onClick={onFiles}>
            View files
          </Button>
        </div>
      )}
    </Panel>
  );
}

function LastIngest({ last, files, go }) {
  return (
    <Panel>
      <PanelHeader prominence="quiet" title="Logs in this case" subtitle={`${n(files)} file${files === 1 ? '' : 's'} received${last.waiting ? `, ${n(last.waiting)} waiting to be read` : ''}.`} />
      <div className="mt-3 grid gap-2 md:grid-cols-3">
        <Stage label="Upload" pct={100} state="done" note={`${n(files)} file${files === 1 ? '' : 's'} received`} />
        <Stage label="Read & store events" pct={last.waiting ? Math.round(((files - last.waiting) / files) * 100) : 100} state={last.waiting ? 'busy' : 'done'} note={`${n(last.read)} events read · ${n(last.newEvents)} new`} />
        <Stage label="Detect attacks" pct={100} state="done" note="See Overview for the verdict" />
      </div>
      <Counters items={[['New events', last.newEvents], ['Events read', last.read], ['Duplicate files', last.dup], ['Digest files', last.digest], ['Other AWS logs', last.other], ['Not recognised', last.unknown], ['Unreadable lines', 0], ['Errors', 0]]} />
      <div className="mt-3 flex flex-wrap gap-2">
        <Button size="sm" variant="primary" onClick={() => go('findings')}>
          Findings
        </Button>
        <Button size="sm" variant="secondary" onClick={() => go('overview')}>
          View results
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
