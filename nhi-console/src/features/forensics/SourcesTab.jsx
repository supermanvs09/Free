import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, CircleDashed, FileUp, Loader2, Plus } from 'lucide-react';
import { addForensicSource, fetchForensicSources } from '../../lib/api/forensics';
import { useQuery } from '../../lib/hooks';
import { formatNumber } from '../../lib/format';
import { Button } from '../../ui/Button';
import { Field, Input, Select } from '../../ui/Field';
import { Drawer, Modal } from '../../ui/Overlay';
import { ListSkeleton } from '../../ui/Skeleton';
import { ErrorState } from '../../ui/States';
import { SegmentedControl } from '../../ui/Tabs';
import { Tag } from '../../ui/Tag';
import { useToast } from '../../ui/Toast';
import { CodeBlock } from '../remediation/parts';
import { useStamp } from './parts';

const STATE = {
  complete: { label: 'Complete', tone: 'low', icon: CheckCircle2 },
  partial: { label: 'Partial', tone: 'medium', icon: AlertTriangle },
  gap: { label: 'Gap in coverage', tone: 'high', icon: AlertTriangle },
  processing: { label: 'Parsing', tone: 'brand', icon: Loader2 },
};

/* What the analysis read, how much, and where coverage stops. */
export function SourcesTab({ onAdd }) {
  const stamp = useStamp();
  const q = useQuery((signal) => fetchForensicSources(signal), []);
  /* A source being parsed: look again until it is done. */
  const parsing = q.data?.sources.some((s) => s.status === 'processing');
  useEffect(() => {
    if (!parsing) return undefined;
    const t = setInterval(() => q.refetch(), 4000);
    return () => clearInterval(t);
  }, [parsing, q.refetch]); // eslint-disable-line react-hooks/exhaustive-deps
  if (q.isError && !q.data) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const d = q.data;
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-[12.5px] text-ink-3">The logs this analysis read, the format detected and what each one could not show. Add more to widen what the findings can see.</p>
        <Button size="sm" variant="secondary" icon={Plus} onClick={onAdd}>
          Add logs
        </Button>
      </div>
      <div className="overflow-x-auto rounded-[var(--radius-panel)] border border-line bg-surface">
        {!d ? (
          <div className="p-5">
            <ListSkeleton rows={6} />
          </div>
        ) : (
          <table className="w-full min-w-[920px] text-left text-[12.5px]">
            <thead className="text-[11px] tracking-wide text-ink-3 uppercase">
              <tr className="border-b border-line">
                <th className="px-4 py-2.5 font-semibold">Source</th>
                <th className="px-3 py-2.5 font-semibold">Location</th>
                <th className="px-3 py-2.5 font-semibold">Format</th>
                <th className="px-3 py-2.5 font-semibold">Accounts · regions</th>
                <th className="px-3 py-2.5 text-right font-semibold">Records</th>
                <th className="px-4 py-2.5 font-semibold">Coverage</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {d.sources.map((s) => {
                const st = STATE[s.status] ?? STATE.complete;
                return (
                  <tr key={s.key} className="align-top">
                    <td className="px-4 py-3">
                      <span className="block font-medium text-ink">{s.name}</span>
                      {s.added && <span className="block text-[11.5px] text-ink-3">Added {stamp(s.added_at)}{s.added_by ? ` by ${s.added_by}` : ''}</span>}
                    </td>
                    <td className="max-w-[300px] px-3 py-3 font-mono text-[11.5px] break-all text-ink-2">{s.location}</td>
                    <td className="px-3 py-3 text-ink-2">{s.format}</td>
                    <td className="px-3 py-3 text-ink-2">
                      {s.accounts.length ? s.accounts.map((a) => a.name).join(', ') : '-'}
                      <span className="block text-[11.5px] text-ink-3">{s.regions}</span>
                    </td>
                    <td className="px-3 py-3 text-right" data-numeric="">
                      {s.records == null ? '-' : formatNumber(s.records)}
                    </td>
                    <td className="px-4 py-3">
                      <Tag tone={st.tone} size="sm" icon={st.icon}>
                        {st.label}
                      </Tag>
                      {s.gap && <span className="mt-1 block max-w-[280px] text-[11.5px] text-ink-3">{s.gap}</span>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
      {d && (
        <section className="rounded-[var(--radius-panel)] border border-line bg-surface px-5 py-4">
          <h3 className="flex items-center gap-2 text-[14px] font-semibold text-ink">
            <CircleDashed aria-hidden="true" className="size-4 text-ink-3" /> Not provided
          </h3>
          <p className="mt-1 text-[12.5px] text-ink-3">A finding can only be as complete as the logs behind it. These would have answered more.</p>
          <ul className="mt-3 flex flex-col gap-2">
            {d.not_provided.map((n) => (
              <li key={n.key} className="text-[12.5px]">
                <b className="font-medium text-ink">{n.name}</b> <span className="text-ink-3">- {n.why}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

const TYPES = [
  { value: 'cloudtrail', label: 'CloudTrail trail (S3 prefix or .json.gz files)' },
  { value: 'event-history', label: 'CloudTrail event history (JSON or CSV)' },
  { value: 'lake-csv', label: 'CloudTrail Lake query results (CSV)' },
  { value: 'cloudtrail-data', label: 'CloudTrail data events' },
  { value: 's3-access', label: 'S3 server access logs' },
  { value: 'vpc-flow', label: 'VPC Flow Logs (text v2 or Parquet)' },
  { value: 'credential-report', label: 'IAM credential report (CSV)' },
  { value: 'bedrock', label: 'Bedrock model invocation logs' },
];

export function AddLogsModal({ open, onClose }) {
  const { notify } = useToast();
  const [type, setType] = useState('cloudtrail');
  const [location, setLocation] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const file = useRef(null);
  const submit = async () => {
    setBusy(true);
    setError('');
    try {
      const row = await addForensicSource(type, location);
      notify({ variant: 'success', title: 'Logs added', description: `${row.name} is being parsed; findings update when it is done.` });
      setLocation('');
      onClose();
    } catch (e) {
      setError(e?.message ?? 'Could not add these logs.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      open={open}
      onClose={() => !busy && onClose()}
      title="Add logs to the analysis"
      description="Point to where the logs live in S3, or choose exported files. Detections correlate across every source you add."
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" loading={busy} disabled={!location.trim()} onClick={submit}>
            Add logs
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <Field label="What it is" htmlFor="fx-type">
          <Select id="fx-type" value={type} onChange={(e) => setType(e.target.value)} options={TYPES} />
        </Field>
        <Field label="Where it is" htmlFor="fx-loc" error={error} hint="An S3 prefix (s3://bucket/AWSLogs/…/) or an exported file name.">
          <Input id="fx-loc" value={location} invalid={Boolean(error)} onChange={(e) => setLocation(e.target.value)} placeholder="s3://dpa-cloudtrail-archive/AWSLogs/o-7k2v9x4q1m/" />
        </Field>
        <div>
          <input ref={file} type="file" className="hidden" accept=".json,.gz,.csv,.parquet,.log,.jsonl" onChange={(e) => e.target.files?.[0] && setLocation(e.target.files[0].name)} />
          <Button size="sm" variant="ghost" icon={FileUp} onClick={() => file.current?.click()}>
            Choose a file instead
          </Button>
        </div>
      </div>
    </Modal>
  );
}

/* How to get each log out of AWS, with the commands. */
const GUIDE = {
  quickest: [
    { title: 'CloudTrail trail in S3 - best source', tag: 'Recommended', needs: "AWS CLI v2 with read access to the trail's bucket (ReadOnlyAccess is enough; plus kms:Decrypt if the bucket uses SSE-KMS).", code: 'B=$(aws cloudtrail describe-trails --query \'trailList[0].S3BucketName\' --output text) && aws s3 sync "s3://$B" ./aws-logs/cloudtrail --exclude \'*\' --include "*/CloudTrail/*/$(date -u +%Y/%m)/*"', note: "Downloads this month's logs of the first trail: every region, and every account of an organisation trail. For an earlier month, change the date part (for example 2026/11)." },
    { title: 'No trail? Download the event history', needs: 'Console access with permission to view CloudTrail event history.', steps: ['CloudTrail console → Event history.', 'Remove the "Read-only: false" filter so read events (the attacker\'s reconnaissance) are included, and set the time range.', 'Download events → Download as JSON (CSV works too).', 'Repeat in every region you use: event history is per region.'] },
  ],
  more: [
    { title: 'IAM credential report', needs: 'iam:GenerateCredentialReport and iam:GetCredentialReport.', code: 'mkdir -p aws-logs && until [ "$(aws iam generate-credential-report --query State --output text)" = COMPLETE ]; do sleep 2; done && aws iam get-credential-report --query Content --output text | base64 -d > aws-logs/credential-report.csv', note: 'Every user with password, MFA and access-key status: shows root keys, missing MFA and users created by the attacker.' },
    { title: 'VPC Flow Logs (S3 destination)', needs: 'Read access to the flow-log bucket - aws ec2 describe-flow-logs shows it (LogDestination).', code: 'aws s3 sync s3://<flow-log-bucket> ./aws-logs/vpcflowlogs --exclude \'*\' --include "*/vpcflowlogs/*/$(date -u +%Y/%m)/*"', note: 'Text (default v2, or a custom format with its header line) and Parquet are both read.' },
    { title: 'S3 server access logs', needs: 'Read access to the logging target bucket - aws s3api get-bucket-logging --bucket <bucket> shows it.', code: 'aws s3 sync s3://<log-bucket>/<prefix> ./aws-logs/s3-access --exclude \'*\' --include "*$(date -u +%Y-%m)-*"', note: 'The objects have no extension: add the folder as-is.' },
    { title: 'Bedrock model invocation logs', needs: 'Read access to the invocation-log bucket - aws bedrock get-model-invocation-logging-configuration shows it.', code: 'aws s3 sync s3://<invocation-log-bucket>/AWSLogs/ ./aws-logs/bedrock', note: 'If logging was never on (or was switched off), say so in the report: CloudTrail shows that InvokeModel happened, not what was asked.' },
  ],
  other: [
    { title: 'Event history of every region (CLI)', needs: 'cloudtrail:LookupEvents and ec2:DescribeRegions.', code: 'mkdir -p aws-logs/event-history && for r in $(aws ec2 describe-regions --query \'Regions[].RegionName\' --output text); do aws cloudtrail lookup-events --region "$r" --start-time 2026-11-01 --output json > "aws-logs/event-history/$r.json"; done', note: 'Management events only, 90 days at most, and slow (the API is rate-limited).' },
    { title: 'CloudTrail Lake', needs: 'Permission to run CloudTrail Lake queries and write access to the result bucket.', code: 'aws cloudtrail start-query --query-statement "SELECT eventJson FROM <event-data-store-id> WHERE eventTime > \'2026-11-01 00:00:00\'" --delivery-s3-uri s3://<bucket>/lake-results', note: 'Download the result_*.csv.gz files: the eventJson column gives full-fidelity analysis.' },
    { title: 'CloudTrail or VPC Flow Logs in CloudWatch Logs', needs: 'logs:CreateExportTask and a bucket policy that lets CloudWatch Logs write to <bucket>.', code: 'aws logs create-export-task --log-group-name <log-group> --from 1793491200000 --to $(date +%s000) --destination <bucket> --destination-prefix cwl-export', note: '--from is in epoch milliseconds (here 1 November 2026, UTC).' },
  ],
  where: [
    ['s3://<bucket>/[<prefix>/]AWSLogs/<account-id>/CloudTrail/<region>/YYYY/MM/DD/*.json.gz', 'CloudTrail trail: gzip JSON files per account, region and day.'],
    ['s3://<bucket>/[<prefix>/]AWSLogs/<o-org-id>/<account-id>/CloudTrail/…', 'Organisation trail: one folder per member account - analysed together.'],
    ['…/AWSLogs/<account-id>/CloudTrail-Digest/…', 'Digest files are integrity proofs, not events: keep them for the case file; they are skipped.'],
    ['s3://<bucket>/[<prefix>/]AWSLogs/<account-id>/vpcflowlogs/<region>/YYYY/MM/DD/*.log.gz', 'VPC Flow Logs delivered to S3.'],
    ['s3://<log-bucket>/<prefix>YYYY-MM-DD-HH-MM-SS-<id>', 'S3 server access logs: one object per delivery, no extension.'],
  ],
};

export function CollectGuide({ open, onClose }) {
  const [tab, setTab] = useState('quickest');
  const items = GUIDE[tab];
  return (
    <Drawer open={open} onClose={onClose} eyebrow="Log collection" title="How to get your logs" subtitle="Collect as much as you can, as early as you can: attackers delete trails, and event history keeps only 90 days." width="xl">
      <div className="flex flex-col gap-4 px-4 py-4 sm:px-5">
        <SegmentedControl label="Guide section" value={tab} onChange={setTab} options={[{ value: 'quickest', label: 'Quickest' }, { value: 'more', label: 'More evidence' }, { value: 'other', label: 'Other routes' }, { value: 'where', label: 'Where it lives' }]} />
        {tab === 'where'
          ? items.map(([path, what]) => (
              <div key={path} className="rounded-[12px] border border-line px-4 py-3">
                <p className="font-mono text-[12px] break-all text-ink">{path}</p>
                <p className="mt-1 text-[12.5px] text-ink-3">{what}</p>
              </div>
            ))
          : items.map((g) => (
              <section key={g.title} className="rounded-[12px] border border-line px-4 py-3.5">
                <h3 className="flex items-center gap-2 text-[14px] font-semibold text-ink">
                  {g.title} {g.tag && <Tag tone="brand" size="sm">{g.tag}</Tag>}
                </h3>
                <p className="mt-1 text-[12.5px] text-ink-2">
                  <b className="font-medium">Needs:</b> {g.needs}
                </p>
                {g.code && <CodeBlock className="mt-2" label="bash / zsh / CloudShell" code={g.code} />}
                {g.steps && (
                  <ol className="mt-2 list-decimal pl-5 text-[12.5px] text-ink-2">
                    {g.steps.map((s) => (
                      <li key={s} className="mt-1">
                        {s}
                      </li>
                    ))}
                  </ol>
                )}
                {g.note && <p className="mt-2 text-[12px] text-ink-3">{g.note}</p>}
              </section>
            ))}
        <section className="rounded-[12px] border border-medium/35 bg-medium-soft/40 px-4 py-3">
          <h3 className="flex items-center gap-2 text-[13px] font-semibold text-ink">
            <AlertTriangle aria-hidden="true" className="size-4 text-medium" /> Gotchas
          </h3>
          <ul className="mt-1.5 list-disc pl-5 text-[12.5px] text-ink-2">
            <li>Event history keeps only 90 days of management events, per region, without S3 data events: a trail&apos;s bucket is always better.</li>
            <li>Collect before you contain: attackers stop trails and disable GuardDuty, and the console&apos;s default &quot;Read-only: false&quot; filter hides their reconnaissance.</li>
            <li>Include a few quiet days before the incident: &quot;new IP&quot; and &quot;new region&quot; are measured against them. AWS timestamps are UTC.</li>
          </ul>
        </section>
      </div>
    </Drawer>
  );
}
