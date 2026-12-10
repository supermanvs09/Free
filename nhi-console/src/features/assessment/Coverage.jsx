import { useEffect, useRef, useState } from 'react';
import { CheckCircle2, CircleDashed, CircleSlash, Loader2, PlugZap, TriangleAlert, Upload } from 'lucide-react';
import { connectLogs, fetchCoverage } from '../../lib/api/assessment';
import { useQuery } from '../../lib/hooks';
import { formatNumber } from '../../lib/format';
import { Button } from '../../ui/Button';
import { Field, Input, Select } from '../../ui/Field';
import { Modal } from '../../ui/Overlay';
import { ListSkeleton } from '../../ui/Skeleton';
import { ErrorState } from '../../ui/States';
import { useToast } from '../../ui/Toast';
import { cn } from '../../ui/cn';
import { utc } from './parts';

const CELL = {
  full: { label: 'Provided', icon: CheckCircle2, cls: 'border-low/40 bg-low-soft/60 text-low' },
  partial: { label: 'Partly', icon: TriangleAlert, cls: 'border-medium/40 bg-medium-soft/60 text-medium' },
  missing: { label: 'None', icon: CircleSlash, cls: 'border-dashed border-line text-ink-3' },
  pending: { label: 'Reading', icon: Loader2, cls: 'border-brand/40 bg-info-soft/60 text-brand' },
};

/* Which logs the assessment could read, per account, and what that hides. */
export function Coverage({ onConnect }) {
  const q = useQuery((signal) => fetchCoverage(signal), []);
  const reading = q.data?.rows.some((r) => r.status === 'processing');
  useEffect(() => {
    if (!reading) return undefined;
    const t = setInterval(() => q.refetch(), 4000);
    return () => clearInterval(t);
  }, [reading]); // eslint-disable-line react-hooks/exhaustive-deps
  if (q.isError && !q.data) return <ErrorState error={q.error} onRetry={q.refetch} />;
  if (!q.data) return <ListSkeleton rows={6} />;
  const { accounts, rows, not_provided } = q.data;
  return (
    <div className="flex flex-col gap-5">
      <section className="rounded-[var(--radius-panel)] border border-line bg-surface">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-3.5">
          <div>
            <h2 className="text-[15px] font-semibold text-ink">What we could read</h2>
            <p className="text-[12.5px] text-ink-3">An attack can only be seen in the logs it touches. Each cell says whether that log type was provided for that account.</p>
          </div>
          <Button size="sm" variant="secondary" icon={PlugZap} onClick={onConnect}>
            Connect logs
          </Button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[900px] text-left text-[12.5px]">
            <thead className="text-[11px] tracking-wide text-ink-3 uppercase">
              <tr className="border-b border-line">
                <th className="px-5 py-2.5 font-semibold">Log type</th>
                {accounts.map((a) => (
                  <th key={a.id} className="px-2 py-2.5 text-center font-semibold">
                    {a.name}
                  </th>
                ))}
                <th className="px-3 py-2.5 text-right font-semibold">Records</th>
                <th className="px-5 py-2.5 font-semibold">Note</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {rows.map((r) => (
                <tr key={r.key} className="align-top">
                  <td className="px-5 py-3">
                    <span className="block font-medium text-ink">{r.name}</span>
                    <span className="block max-w-[300px] truncate font-mono text-[11px] text-ink-3" title={r.location}>
                      {r.location}
                    </span>
                    {r.added && <span className="block text-[11px] text-ink-3">Connected {utc(r.added_at, { seconds: false })} UTC{r.added_by ? ` by ${r.added_by}` : ''}</span>}
                  </td>
                  {accounts.map((a) => {
                    const c = CELL[r.cells[a.id]] ?? CELL.missing;
                    return (
                      <td key={a.id} className="px-2 py-3">
                        <span className={cn('mx-auto flex h-8 max-w-[120px] items-center justify-center gap-1.5 rounded-[8px] border text-[11.5px] font-medium whitespace-nowrap', c.cls)}>
                          <c.icon aria-hidden="true" className={cn('size-3.5', c === CELL.pending && 'animate-spin')} /> {c.label}
                        </span>
                      </td>
                    );
                  })}
                  <td className="px-3 py-3 text-right" data-numeric="">
                    {r.records == null ? '-' : formatNumber(r.records)}
                  </td>
                  <td className="max-w-[300px] px-5 py-3 text-[12px] text-ink-3">{r.gap ?? r.format}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      <section className="rounded-[var(--radius-panel)] border border-medium/35 bg-medium-soft/30 p-5">
        <h2 className="flex items-center gap-2 text-[15px] font-semibold text-ink">
          <CircleDashed aria-hidden="true" className="size-4 text-medium" /> Blind spots
        </h2>
        <p className="mt-1 text-[12.5px] text-ink-2">These logs were not provided. Where an attack could have used them, its story says &quot;Can&apos;t tell&quot; rather than &quot;nothing happened&quot;.</p>
        <ul className="mt-3 flex flex-col gap-2">
          {not_provided.map((n) => (
            <li key={n.key} className="text-[12.5px]">
              <b className="font-medium text-ink">{n.name}.</b> <span className="text-ink-2">{n.why}</span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

const TYPES = [
  { value: 'cloudtrail', label: 'CloudTrail trail', hint: 'The trail bucket: s3://<bucket>/AWSLogs/<org-or-account>/' },
  { value: 'event-history', label: 'CloudTrail event history export', hint: 'The JSON or CSV downloaded from the CloudTrail console, per region.' },
  { value: 'lake-csv', label: 'CloudTrail Lake query result', hint: 'The result_*.csv.gz files of a query that selects eventJson.' },
  { value: 'cloudtrail-data', label: 'CloudTrail data events', hint: 'S3 object-level events from the same trail, if enabled.' },
  { value: 's3-access', label: 'S3 server access logs', hint: 'The logging target bucket and prefix (aws s3api get-bucket-logging shows it).' },
  { value: 'vpc-flow', label: 'VPC Flow Logs', hint: 'The flow-log bucket (aws ec2 describe-flow-logs shows it).' },
  { value: 'credential-report', label: 'IAM credential report', hint: 'credential-report.csv from aws iam get-credential-report.' },
  { value: 'bedrock', label: 'Bedrock invocation logs', hint: 'The bucket set in Bedrock model invocation logging.' },
];

export function ConnectLogs({ open, onClose }) {
  const { notify } = useToast();
  const [type, setType] = useState('cloudtrail');
  const [location, setLocation] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const file = useRef(null);
  const hint = TYPES.find((t) => t.value === type)?.hint;
  const submit = async () => {
    setBusy(true);
    setError('');
    try {
      const row = await connectLogs(type, location);
      notify({ variant: 'success', title: 'Logs connected', description: `${row.name} is being read. The attacks update when it is done.` });
      setLocation('');
      onClose();
    } catch (e) {
      setError(e?.message ?? 'These logs could not be connected.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      open={open}
      onClose={() => !busy && onClose()}
      icon={PlugZap}
      title="Connect logs"
      description="Give the assessment more to read. The read-only role in each account is used for S3 locations; uploaded files stay in this workspace."
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" loading={busy} disabled={!location.trim()} onClick={submit}>
            Connect
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <Field label="Log type" htmlFor="ca-type">
          <Select id="ca-type" value={type} onChange={(e) => (setType(e.target.value), setError(''))} options={TYPES.map(({ value, label }) => ({ value, label }))} />
        </Field>
        <Field label="Location" htmlFor="ca-loc" error={error} hint={hint}>
          <Input id="ca-loc" value={location} invalid={Boolean(error)} onChange={(e) => setLocation(e.target.value)} placeholder="s3://bucket/prefix/" />
        </Field>
        <div>
          <input ref={file} type="file" className="hidden" accept=".json,.gz,.csv,.parquet,.log,.jsonl" onChange={(e) => e.target.files?.[0] && setLocation(e.target.files[0].name)} />
          <Button size="sm" variant="ghost" icon={Upload} onClick={() => file.current?.click()}>
            Upload a file instead
          </Button>
        </div>
      </div>
    </Modal>
  );
}
