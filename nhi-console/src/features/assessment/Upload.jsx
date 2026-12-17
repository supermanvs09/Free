import { useRef, useState } from 'react';
import { ArrowRight, Check, CircleAlert, CircleCheck, ClipboardPaste, FileUp, FolderOpen, FolderUp, Loader2, SquareTerminal, Upload as UploadIcon } from 'lucide-react';
import { fetchFiles, fetchSummary, sha256, uploadFiles } from '../../lib/api/cases';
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
  const [method, setMethod] = useState('files');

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
    <div className="flex flex-col gap-5">
      <section aria-labelledby="method-h">
        <h2 id="method-h" className="text-[15px] font-semibold tracking-[-0.01em] text-ink">
          How do you want to add logs?
        </h2>
        <p className="mt-0.5 text-[12.5px] text-ink-3">Three ways in. Every file is fingerprinted with SHA-256 before it is stored, for chain of custody.</p>
        <MethodPicker value={method} onChange={setMethod} />
      </section>
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_380px]">
        <div className="flex min-w-0 flex-col gap-5">
          <div id="method-panel" role="tabpanel" aria-labelledby={`method-${method}`}>
            {method === 'files' && (
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setOver(true);
                }}
                onDragLeave={() => setOver(false)}
                onDrop={onDrop}
                className={cn('relative flex flex-col items-center overflow-hidden rounded-xl border border-dashed px-6 py-14 text-center transition-colors', over ? 'border-ink-2 bg-surface-2' : 'border-line-strong bg-surface')}
              >
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 [background-image:radial-gradient(var(--t-line)_1px,transparent_1px)] [background-size:16px_16px] opacity-70 [mask-image:radial-gradient(60%_60%_at_50%_50%,black,transparent)]"
                />
                <span className="relative grid size-12 place-items-center rounded-2xl border border-line bg-surface text-ink-2 shadow-sm">
                  <UploadIcon aria-hidden="true" className="size-5" />
                </span>
                <p className="relative mt-4 text-[15px] font-semibold tracking-[-0.01em] text-ink">{over ? 'Drop to add them to the case' : 'Drag CloudTrail logs here'}</p>
                <p className="relative mt-1 max-w-md text-[12.5px] text-ink-3">Whole folders work: the AWSLogs tree from your trail bucket, archives, or exports.</p>
                <div className="relative mt-3 flex flex-wrap justify-center gap-1.5">
                  {['.json', '.json.gz', '.zip', '.tar.gz', 'Event history CSV', 'Digest files'].map((x) => (
                    <Badge key={x} variant="secondary" className="font-normal">
                      {x}
                    </Badge>
                  ))}
                </div>
                <div className="relative mt-5 flex flex-wrap justify-center gap-2">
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
            )}
            {method === 'paste' && <Paste onAdd={(file) => send([{ file, path: file.name }])} />}
            {method === 'command' && <CommandBuilder onDone={() => setMethod('files')} />}
          </div>
          <div aria-live="polite">{run ? <UploadProgress run={run} onFiles={() => go('files')} /> : files.length > 0 && <LastIngest last={last} files={files.length} go={go} />}</div>
        </div>
        <Readiness files={files} />
      </div>
    </div>
  );
}

/* ── The three ways in ─────────────────────────────────────────────────── */
const METHODS = [
  { value: 'files', icon: FolderUp, title: 'Files or folders', text: 'Trail files, archives and exports you already have.', best: 'Best when you have the trail bucket' },
  { value: 'paste', icon: ClipboardPaste, title: 'Paste output', text: 'lookup-events JSON or an Event history CSV, straight from a terminal.', best: 'Fastest for a quick look' },
  { value: 'command', icon: SquareTerminal, title: 'Build an export command', text: 'Answer four questions, get the exact read-only AWS CLI command.', best: 'Best when you have nothing yet' },
];
function MethodPicker({ value, onChange }) {
  const refs = useRef({});
  const key = (e, i) => {
    const d = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
    if (!d) return;
    e.preventDefault();
    const next = METHODS[(i + d + METHODS.length) % METHODS.length].value;
    onChange(next);
    refs.current[next]?.focus();
  };
  return (
    <div role="tablist" aria-label="Ways to add logs" className="mt-3 grid gap-2.5 md:grid-cols-3">
      {METHODS.map((m, i) => {
        const on = value === m.value;
        const Icon = m.icon;
        return (
          <button
            key={m.value}
            ref={(el) => (refs.current[m.value] = el)}
            id={`method-${m.value}`}
            type="button"
            role="tab"
            aria-selected={on}
            aria-controls="method-panel"
            tabIndex={on ? 0 : -1}
            onClick={() => onChange(m.value)}
            onKeyDown={(e) => key(e, i)}
            className={cn(
              'group relative flex items-start gap-3 rounded-xl border p-4 text-left transition-all',
              on ? 'border-ink bg-surface shadow-[0_0_0_1px_var(--t-ink),0_8px_24px_-12px_rgb(0_0_0/0.25)]' : 'border-line bg-surface shadow-xs hover:border-line-strong hover:bg-surface-2/40',
            )}
          >
            <span className={cn('grid size-9 shrink-0 place-items-center rounded-lg border transition-colors', on ? 'border-ink bg-ink text-ink-inverse' : 'border-line bg-surface-2 text-ink-2')}>
              <Icon aria-hidden="true" className="size-4" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-[13px] font-semibold text-ink">{m.title}</span>
              <span className="mt-0.5 block text-[12px] leading-snug text-ink-3">{m.text}</span>
              <span className="mt-2 block text-[11px] font-medium text-ink-2">{m.best}</span>
            </span>
            <span aria-hidden="true" className={cn('mt-0.5 grid size-4 shrink-0 place-items-center rounded-full border', on ? 'border-ink bg-ink' : 'border-line-strong')}>
              {on && <span className="size-1.5 rounded-full bg-ink-inverse" />}
            </span>
          </button>
        );
      })}
    </div>
  );
}

/* ── Paste: read what the terminal printed ─────────────────────────────── */
function sniff(text) {
  const t = text.trim();
  if (!t) return null;
  const range = (times) => {
    const ok = times.map((x) => Date.parse(x)).filter((x) => !Number.isNaN(x));
    return ok.length ? [new Date(Math.min(...ok)).toISOString(), new Date(Math.max(...ok)).toISOString()] : null;
  };
  if (t.startsWith('{') || t.startsWith('[')) {
    try {
      const j = JSON.parse(t);
      if (Array.isArray(j?.Records)) return { kind: 'CloudTrail log file', ext: 'json', events: j.Records.length, range: range(j.Records.map((r) => r.eventTime)), names: new Set(j.Records.map((r) => r.eventName)).size };
      if (Array.isArray(j?.Events)) return { kind: 'lookup-events output', ext: 'json', events: j.Events.length, range: range(j.Events.map((r) => r.EventTime)), names: new Set(j.Events.map((r) => r.EventName)).size };
      if (Array.isArray(j)) return { kind: 'JSON list of events', ext: 'json', events: j.length, range: range(j.map((r) => r.eventTime ?? r.EventTime)), names: new Set(j.map((r) => r.eventName ?? r.EventName)).size };
      return { error: 'This is JSON, but not CloudTrail: expected "Records" or "Events".' };
    } catch (e) {
      return { error: `Not valid JSON yet: ${e.message.replace(/^JSON\.parse: /, '')}` };
    }
  }
  const lines = t.split(/\r?\n/).filter(Boolean);
  const head = lines[0].toLowerCase();
  if (head.includes(',') && (head.includes('event name') || head.includes('eventname'))) {
    const cols = lines[0].split(',').map((c) => c.trim().toLowerCase());
    const ti = cols.findIndex((c) => c === 'event time' || c === 'eventtime');
    return { kind: 'Event history CSV', ext: 'csv', events: lines.length - 1, range: ti >= 0 ? range(lines.slice(1).map((l) => l.split(',')[ti])) : null, names: null };
  }
  return { error: 'Not recognised. Paste lookup-events JSON, a CloudTrail log file, or an Event history CSV.' };
}
const stampNow = () => new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
function Paste({ onAdd }) {
  const [text, setText] = useState('');
  const got = sniff(text);
  const add = () => {
    const stamp = stampNow();
    const name = `pasted-${got.kind.split(' ')[0].toLowerCase()}-${stamp}.${got.ext}`;
    onAdd(new File([text], name, { type: got.ext === 'csv' ? 'text/csv' : 'application/json' }));
    setText('');
  };
  return (
    <Card>
      <CardHeader title="Paste output" description="Run lookup-events (or open an Event history export) and paste the whole result. It is checked here before anything is stored." />
      <CardContent className="flex flex-col gap-3">
        <label htmlFor="paste-box" className="sr-only">
          Log output
        </label>
        <textarea
          id="paste-box"
          value={text}
          onChange={(e) => setText(e.target.value)}
          spellCheck={false}
          aria-describedby="paste-result"
          placeholder={'{\n  "Events": [\n    { "EventId": "…", "EventName": "ConsoleLogin", "EventTime": "2026-12-01T09:14:02Z", … }\n  ]\n}'}
          className="h-56 w-full resize-y rounded-lg border border-line bg-inset px-3 py-2.5 font-mono text-[11.5px] leading-relaxed text-ink outline-none placeholder:text-ink-3/70 focus-visible:border-ink-3 focus-visible:shadow-none focus-visible:ring-2 focus-visible:ring-ink-3/20"
        />
        <div id="paste-result" aria-live="polite" className="min-h-[44px]">
          {!got ? (
            <p className="text-[12px] text-ink-3">Waiting for input.</p>
          ) : got.error ? (
            <p className="flex items-start gap-2 rounded-lg border border-sev-medium/40 bg-sev-medium-soft/50 px-3 py-2 text-[12px] text-sev-medium-ink">
              <CircleAlert aria-hidden="true" className="mt-px size-3.5 shrink-0" />
              {got.error}
            </p>
          ) : (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border border-line bg-surface-2/50 px-3 py-2 text-[12px]">
              <span className="flex items-center gap-1.5 font-medium text-ink">
                <CircleCheck aria-hidden="true" className="size-3.5 text-aws-success" />
                {got.kind}
              </span>
              <span className="text-ink-2 tabular-nums">{n(got.events)} events</span>
              {got.range && (
                <span className="font-mono text-[11.5px] text-ink-3">
                  {got.range[0].slice(0, 16).replace('T', ' ')} → {got.range[1].slice(0, 16).replace('T', ' ')} UTC
                </span>
              )}
              {got.names != null && <span className="text-ink-3">{n(got.names)} distinct event names</span>}
            </div>
          )}
        </div>
      </CardContent>
      <CardFooter className="justify-between">
        <span>{text ? `${n(new Blob([text]).size)} bytes` : ''}</span>
        <span className="flex gap-2">
          <Btn size="sm" variant="ghost" disabled={!text} onClick={() => setText('')}>
            Clear
          </Btn>
          <Btn size="sm" variant="default" disabled={!got || got.error || !got.events} onClick={add}>
            Add to case
          </Btn>
        </span>
      </CardFooter>
    </Card>
  );
}

/* ── Command builder: the exact read-only command for this account ─────── */
const REGIONS = ['us-east-1', 'us-east-2', 'us-west-2', 'eu-west-1', 'eu-central-1', 'ap-south-1', 'ap-southeast-1', 'ap-northeast-1'];
const day = (d) => d.toISOString().slice(0, 10);
function months(from, to) {
  const out = [];
  const d = new Date(`${from.slice(0, 7)}-01T00:00:00Z`);
  const end = new Date(`${to.slice(0, 7)}-01T00:00:00Z`);
  while (d <= end && out.length < 24) {
    out.push(d.toISOString().slice(0, 7).replace('-', '/'));
    d.setUTCMonth(d.getUTCMonth() + 1);
  }
  return out;
}
function CommandBuilder({ onDone }) {
  const [src, setSrc] = useState('bucket');
  const [account, setAccount] = useState('');
  const [bucket, setBucket] = useState('');
  const [regions, setRegions] = useState(['us-east-1']);
  const [from, setFrom] = useState(() => day(new Date(Date.now() - 89 * 864e5)));
  const [to, setTo] = useState(() => day(new Date()));
  const [digest, setDigest] = useState(true);
  const [today] = useState(() => Date.now());
  const badAccount = account && !/^\d{12}$/.test(account);
  const acct = /^\d{12}$/.test(account) ? account : '<account-id>';
  const bkt = bucket.trim() || '<trail-bucket>';
  const regs = regions.length ? regions : ['us-east-1'];
  const inc = regs.flatMap((r) => months(from, to).map((m) => `--include "${r}/${m}/*"`));
  const wrap = (xs) => xs.map((x) => `    ${x}`).join(' \\\n');
  const cmd =
    src === 'bucket'
      ? [
          `aws s3 sync \\\n    s3://${bkt}/AWSLogs/${acct}/CloudTrail/ \\\n    ./cloudtrail-logs/CloudTrail \\\n    --exclude "*" \\\n${wrap(inc)}`,
          digest ? `aws s3 sync \\\n    s3://${bkt}/AWSLogs/${acct}/CloudTrail-Digest/ \\\n    ./cloudtrail-logs/CloudTrail-Digest \\\n    --exclude "*" \\\n${wrap(inc)}` : null,
        ]
          .filter(Boolean)
          .join('\n\n')
      : `for r in ${regs.join(' ')}; do\n  aws cloudtrail lookup-events --region "$r" \\\n    --start-time ${from}T00:00:00Z --end-time ${to}T23:59:59Z \\\n    --output json > "eventhistory-$r.json"\ndone`;
  const toggle = (r) => setRegions((xs) => (xs.includes(r) ? xs.filter((x) => x !== r) : [...xs, r]));
  const field = 'h-8 w-full rounded-md border border-line bg-surface px-2.5 text-[12.5px] text-ink shadow-xs outline-none focus-visible:border-ink-3 focus-visible:shadow-none focus-visible:ring-2 focus-visible:ring-ink-3/20';
  const old = src === 'history' && Date.parse(from) < today - 90 * 864e5;
  return (
    <Card>
      <CardHeader title="Build an export command" description="Read-only. Run it in AWS CloudShell or any terminal signed in to the account, then add the folder it creates." />
      <CardContent className="grid gap-5 lg:grid-cols-[minmax(0,300px)_minmax(0,1fr)]">
        <div className="flex flex-col gap-4">
          <fieldset>
            <legend className="text-[12px] font-medium text-ink">1. Where are the logs?</legend>
            <ToggleGroup
              className="mt-1.5"
              size="md"
              label="Log source"
              value={src}
              onChange={setSrc}
              options={[
                { value: 'bucket', label: 'Trail bucket' },
                { value: 'history', label: 'Event history only' },
              ]}
            />
            <p className="mt-1.5 text-[11.5px] leading-snug text-ink-3">{src === 'bucket' ? 'Every event the trail recorded, with data events and digest files.' : 'No trail: the last 90 days of management events, per region.'}</p>
          </fieldset>
          <fieldset className="flex flex-col gap-2">
            <legend className="text-[12px] font-medium text-ink">2. Which account?</legend>
            <label className="flex flex-col gap-1 text-[11.5px] text-ink-3">
              Account ID
              <input
                value={account}
                onChange={(e) => setAccount(e.target.value.replace(/\s/g, ''))}
                inputMode="numeric"
                maxLength={12}
                placeholder="12 digits"
                aria-invalid={Boolean(badAccount)}
                aria-describedby="acct-err"
                className={cn(field, 'font-mono', badAccount && 'border-aws-error')}
              />
              {badAccount && (
                <span id="acct-err" className="text-aws-error">
                  An account ID is 12 digits.
                </span>
              )}
            </label>
            {src === 'bucket' && (
              <label className="flex flex-col gap-1 text-[11.5px] text-ink-3">
                Trail bucket
                <input value={bucket} onChange={(e) => setBucket(e.target.value)} placeholder="e.g. org-cloudtrail-logs" className={cn(field, 'font-mono')} />
              </label>
            )}
          </fieldset>
          <fieldset>
            <legend className="text-[12px] font-medium text-ink">3. Which regions?</legend>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {REGIONS.map((r) => {
                const on = regions.includes(r);
                return (
                  <button
                    key={r}
                    type="button"
                    aria-pressed={on}
                    onClick={() => toggle(r)}
                    className={cn('inline-flex h-6 items-center gap-1 rounded-md border px-2 font-mono text-[11px] transition-colors', on ? 'border-ink bg-ink text-ink-inverse' : 'border-line bg-surface text-ink-2 hover:border-line-strong')}
                  >
                    {on && <Check aria-hidden="true" className="size-3" />}
                    {r}
                  </button>
                );
              })}
            </div>
            <p className="mt-1.5 text-[11.5px] text-ink-3">Keep us-east-1: IAM, STS and sign-ins are logged there.</p>
          </fieldset>
          <fieldset className="grid grid-cols-2 gap-2">
            <legend className="mb-1.5 text-[12px] font-medium text-ink">4. Which days (UTC)?</legend>
            <label className="flex flex-col gap-1 text-[11.5px] text-ink-3">
              From
              <input type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} className={field} />
            </label>
            <label className="flex flex-col gap-1 text-[11.5px] text-ink-3">
              To
              <input type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} className={field} />
            </label>
            {old && <p className="col-span-2 text-[11.5px] text-sev-medium-ink">Event history only keeps 90 days: older days will come back empty.</p>}
          </fieldset>
          {src === 'bucket' && (
            <label className="flex items-start gap-2 text-[12px] text-ink-2">
              <input type="checkbox" checked={digest} onChange={(e) => setDigest(e.target.checked)} className="mt-0.5 size-3.5 accent-[var(--t-ink)]" />
              <span>
                Include digest files
                <span className="block text-[11.5px] text-ink-3">They prove the logs were not changed.</span>
              </span>
            </label>
          )}
        </div>
        <div className="flex min-w-0 flex-col">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[12px] font-medium text-ink">Your command</p>
            <CopyButton value={cmd} label="Copy command" size="sm" />
          </div>
          <pre aria-label="Generated command" className="mt-1.5 max-h-[360px] min-h-[200px] flex-1 overflow-auto rounded-lg border border-line bg-[#0d0d0f] px-3.5 py-3 font-mono text-[11.5px] leading-relaxed text-[#e4e4e7]">
            <span className="text-[#71717a] select-none">$ </span>
            {cmd}
          </pre>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[12px] text-ink-3">
            <span>
              Creates <code className="font-mono text-ink-2">{src === 'bucket' ? './cloudtrail-logs' : 'eventhistory-<region>.json'}</code>
            </span>
            <Btn size="sm" onClick={onDone}>
              I have the files: add them <ArrowRight aria-hidden="true" />
            </Btn>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

/* ── Readiness: what a complete case has, checked against this one ─────── */
function Readiness({ files }) {
  const { caseId } = useCaseNav();
  const q = useQuery((signal) => fetchSummary(caseId, signal), [caseId, files.length]);
  const s = q.data;
  const trail = files.filter((f) => /trail/i.test(f.format) && !/digest/i.test(f.format)).length;
  const digests = files.filter((f) => /digest/i.test(f.format)).length;
  const checks = s
    ? [
        [trail > 0, 'Trail files', trail ? `${n(trail)} files` : 'Only Event history: no data events, 90 days at most'],
        [digests > 0, 'Digest files', digests ? `${n(digests)} files: integrity can be proven` : 'Without them, edits before upload cannot be ruled out'],
        [s.regions?.some((r) => r.v === 'us-east-1'), 'us-east-1 included', 'Where IAM, STS and sign-in events are written'],
        [(s.days_total ?? 0) >= 90, '90 days or more', `${s.days_total ?? 0} days so far`],
        [(s.gap_days?.length ?? 0) === 0, 'No missing days', s.gap_days?.length ? `${s.gap_days.length} days without events` : 'Every day has events'],
      ]
    : [];
  const ok = checks.filter((c) => c[0]).length;
  return (
    <Card aria-labelledby="ready-h">
      <CardHeader id="ready-h" title="Case readiness" description="What a complete compromise assessment needs, checked against what this case holds." />
      <CardContent className="pt-3">
        {!s ? (
          <div className="h-40 animate-pulse rounded-lg bg-surface-2" aria-busy="true" />
        ) : !s.events ? (
          <p className="text-[12.5px] text-ink-3">Nothing in the case yet. Add logs to see how complete they are.</p>
        ) : (
          <>
            <div className="flex items-baseline justify-between">
              <span className="text-[26px] leading-none font-semibold tracking-[-0.03em] text-ink tabular-nums">
                {ok}
                <span className="text-[15px] text-ink-3">/{checks.length}</span>
              </span>
              <span className="text-[12px] text-ink-3">{ok === checks.length ? 'Complete' : 'Gaps to close'}</span>
            </div>
            <div className="mt-2 flex gap-1" aria-hidden="true">
              {checks.map(([good], i) => (
                <span key={i} className={cn('h-1.5 flex-1 rounded-full', good ? 'bg-aws-success' : 'bg-sev-medium/70')} />
              ))}
            </div>
            <ul className="mt-3 divide-y divide-line">
              {checks.map(([good, title, sub]) => (
                <li key={title} className="flex gap-2.5 py-2">
                  {good ? <CircleCheck aria-hidden="true" className="mt-px size-4 shrink-0 text-aws-success" /> : <CircleAlert aria-hidden="true" className="mt-px size-4 shrink-0 text-sev-medium-ink" />}
                  <span className="min-w-0">
                    <span className="block text-[12.5px] font-medium text-ink">
                      <span className="sr-only">{good ? 'Done: ' : 'Missing: '}</span>
                      {title}
                    </span>
                    <span className="block text-[12px] leading-snug text-ink-3">{sub}</span>
                  </span>
                </li>
              ))}
            </ul>
          </>
        )}
      </CardContent>
    </Card>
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
