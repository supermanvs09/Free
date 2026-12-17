import { useRef, useState } from 'react';
import { Check, FileUp, FolderOpen, Loader2, Upload as UploadIcon } from 'lucide-react';
import { fetchFiles, sha256, uploadFiles } from '../../lib/api/cases';
import { useQuery } from '../../lib/hooks';
import { CopyButton } from '../../ui/Copyable';
import { cn } from '../../ui/cn';
import { n, useCaseNav } from './caseKit';
import { Badge, Btn, Card, CardContent, CardFooter, CardHeader, Progress, ToggleGroup } from './kit';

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

export function UploadView() {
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
    <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_420px]">
      <div className="flex min-w-0 flex-col gap-5">
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setOver(true);
          }}
          onDragLeave={() => setOver(false)}
          onDrop={onDrop}
          className={cn('flex flex-col items-center rounded-xl border border-dashed px-6 py-12 text-center transition-colors', over ? 'border-ink-3 bg-surface-2' : 'border-line-strong bg-surface')}
        >
          <span className="grid size-11 place-items-center rounded-full border border-line bg-surface text-ink-2 shadow-xs">
            <UploadIcon aria-hidden="true" className="size-5" />
          </span>
          <h2 className="mt-4 text-[15px] font-semibold tracking-[-0.01em] text-ink">Drop CloudTrail logs here</h2>
          <p className="mt-1 max-w-md text-[12.5px] text-ink-3">Whole folders work. Each file is fingerprinted with SHA-256 before it is stored, for chain of custody.</p>
          <div className="mt-3 flex flex-wrap justify-center gap-1.5">
            {['Folders', '.json', '.json.gz', '.zip', '.tar.gz', 'Event history CSV', 'lookup-events output'].map((x) => (
              <Badge key={x} variant="secondary" className="font-normal">
                {x}
              </Badge>
            ))}
          </div>
          <div className="mt-5 flex flex-wrap justify-center gap-2">
            <Btn variant="default" icon={FileUp} onClick={() => pick.current?.click()}>
              Choose files
            </Btn>
            <Btn icon={FolderOpen} onClick={() => folder.current?.click()}>
              Choose folder
            </Btn>
          </div>
          <input ref={pick} type="file" multiple hidden onChange={fromInput} accept=".json,.gz,.zip,.tgz,.tar,.csv" />
          <input ref={folder} type="file" multiple hidden onChange={fromInput} webkitdirectory="" directory="" />
        </div>
        {run ? <UploadProgress run={run} onFiles={() => go('files')} /> : files.length > 0 && <LastIngest last={last} files={files.length} go={go} />}
      </div>
      <HowToGet />
    </div>
  );
}

function Stage({ n: no, label, pct, state, note }) {
  return (
    <div className="min-w-0">
      <div className="flex items-center gap-2 text-[12.5px] font-medium text-ink">
        {state === 'done' ? (
          <span className="grid size-5 place-items-center rounded-full bg-ink text-ink-inverse">
            <Check aria-hidden="true" className="size-3" strokeWidth={3} />
          </span>
        ) : state === 'busy' ? (
          <Loader2 aria-hidden="true" className="size-5 animate-spin text-ink-2" />
        ) : (
          <span className="grid size-5 place-items-center rounded-full border border-line-strong text-[10.5px] text-ink-3">{no}</span>
        )}
        <span className="flex-1">{label}</span>
        <span className="text-[11.5px] font-normal text-ink-3 tabular-nums">{state === 'wait' ? '' : `${pct}%`}</span>
      </div>
      <Progress value={state === 'wait' ? 0 : pct} className="mt-2" tone={state === 'done' ? 'bg-ink' : 'bg-ink-2'} />
      <p className="mt-1.5 text-[11.5px] text-ink-3">{note}</p>
    </div>
  );
}

function Counters({ items }) {
  return (
    <div className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-line bg-line sm:grid-cols-4">
      {items.map(([label, v]) => (
        <div key={label} className="bg-surface px-3 py-2.5">
          <p className="text-[11.5px] text-ink-3">{label}</p>
          <p className="mt-0.5 text-[16px] font-semibold tracking-[-0.01em] text-ink tabular-nums">{n(v)}</p>
        </div>
      ))}
    </div>
  );
}

function UploadProgress({ run, onFiles }) {
  const up = Math.round((run.done / run.total) * 100);
  const stored = run.stage === 'stored';
  const r = run.result;
  return (
    <Card>
      <CardHeader title={run.stage === 'error' ? 'Upload failed' : stored ? 'Files stored' : 'Uploading'} description={`${n(run.done)} of ${n(run.total)} files fingerprinted`} />
      <CardContent className="flex flex-col gap-4">
        <div className="grid gap-5 md:grid-cols-3">
          <Stage n={1} label="Upload" pct={up} state={stored ? 'done' : run.stage === 'upload' ? 'busy' : 'wait'} note={`${n(run.done)} of ${n(run.total)} files (SHA-256)`} />
          <Stage n={2} label="Read and store events" pct={0} state="wait" note={stored ? 'Waiting for the assessment server' : 'After upload'} />
          <Stage n={3} label="Detect attacks" pct={0} state="wait" note="Runs when the events are stored" />
        </div>
        {r && (
          <Counters
            items={[
              ['New events', 0],
              ['Events read', 0],
              ['Duplicate files', r.duplicates],
              ['Digest files', r.files.filter((f) => f.kind === 'digest').length],
              ['Other AWS logs', 0],
              ['Not recognised', r.files.filter((f) => f.kind === 'unknown').length],
              ['Unreadable lines', 0],
              ['Errors', 0],
            ]}
          />
        )}
        {run.error && <p className="text-[12.5px] text-aws-error">{run.error}</p>}
      </CardContent>
      {stored && (
        <CardFooter className="flex-wrap justify-between gap-3 text-ink-2">
          <span className="min-w-0 flex-1">
            {n(r.uploaded)} file{r.uploaded === 1 ? '' : 's'} added with {r.uploaded === 1 ? 'its' : 'their'} SHA-256{r.duplicates ? `, ${n(r.duplicates)} already in the case` : ''}. The assessment server reads them and runs the analysis; it is not
            connected in this workspace.
          </span>
          <Btn size="sm" onClick={onFiles}>
            View files
          </Btn>
        </CardFooter>
      )}
    </Card>
  );
}

function LastIngest({ last, files, go }) {
  return (
    <Card>
      <CardHeader title="Logs in this case" description={`${n(files)} file${files === 1 ? '' : 's'} received${last.waiting ? `, ${n(last.waiting)} waiting to be read` : ''}.`} />
      <CardContent className="flex flex-col gap-4">
        <div className="grid gap-5 md:grid-cols-3">
          <Stage n={1} label="Upload" pct={100} state="done" note={`${n(files)} file${files === 1 ? '' : 's'} received`} />
          <Stage n={2} label="Read and store events" pct={last.waiting ? Math.round(((files - last.waiting) / files) * 100) : 100} state={last.waiting ? 'busy' : 'done'} note={`${n(last.read)} events read · ${n(last.newEvents)} new`} />
          <Stage n={3} label="Detect attacks" pct={100} state="done" note="See Overview for the verdict" />
        </div>
        <Counters
          items={[
            ['New events', last.newEvents],
            ['Events read', last.read],
            ['Duplicate files', last.dup],
            ['Digest files', last.digest],
            ['Other AWS logs', last.other],
            ['Not recognised', last.unknown],
            ['Unreadable lines', 0],
            ['Errors', 0],
          ]}
        />
      </CardContent>
      <CardFooter className="justify-end">
        <Btn size="sm" onClick={() => go('files')}>
          View files
        </Btn>
        <Btn size="sm" variant="default" onClick={() => go('overview')}>
          View results
        </Btn>
      </CardFooter>
    </Card>
  );
}

const WAYS = {
  bucket: {
    label: 'Trail bucket',
    title: 'From the trail bucket',
    best: 'Best: data events, digest files, 90+ days.',
    cmd: 'aws s3 sync s3://<trail-bucket>/AWSLogs/<account-id>/CloudTrail/ ./cloudtrail-logs \\\n  --exclude "*" --include "*/2026/1[12]/*"',
    note: 'Include the CloudTrail-Digest folder too: it proves the files were not changed.',
  },
  history: {
    label: 'Event history',
    title: 'No trail? Event history',
    best: '90 days, management events only.',
    cmd: 'for r in us-east-1 ap-south-1; do\n  aws cloudtrail lookup-events --region "$r" --max-results 50 \\\n    --start-time 2026-09-12T00:00:00Z --output json > "eventhistory-$r.json"\ndone',
    note: 'Run it for every region you use, and us-east-1 for IAM, STS and sign-ins. The CLI pages through all events.',
  },
};
function HowToGet() {
  const [way, setWay] = useState('bucket');
  const w = WAYS[way];
  return (
    <Card>
      <CardHeader title="Get logs from your AWS account" description="Read-only commands. Nothing here changes the account." />
      <CardContent className="flex flex-col gap-3">
        <ToggleGroup className="self-start" label="Where the logs are" value={way} onChange={setWay} size="md" options={Object.entries(WAYS).map(([value, x]) => ({ value, label: x.label }))} />
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[12.5px] font-medium text-ink">{w.title}</p>
            <p className="text-[12px] text-ink-3">{w.best}</p>
          </div>
          <CopyButton value={w.cmd} label="Copy command" size="sm" />
        </div>
        <pre className="overflow-x-auto rounded-lg border border-line bg-inset px-3 py-2.5 font-mono text-[11.5px] leading-relaxed text-ink-2">{w.cmd}</pre>
        <p className="text-[12px] leading-snug text-ink-3">{w.note}</p>
      </CardContent>
    </Card>
  );
}
