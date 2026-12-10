import { useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, Circle, KeyRound } from 'lucide-react';
import { markForensicStep } from '../../lib/api/forensics';
import { deactivateKey } from '../../lib/api/response';
import { Button } from '../../ui/Button';
import { useToast } from '../../ui/Toast';
import { cn } from '../../ui/cn';
import { CodeBlock } from '../remediation/parts';
import { SeverityTag, useStamp } from './parts';

/*
 * One containment step, wherever it is shown. A step with an action (the
 * entry key) is done by doing it - here or anywhere else in the console;
 * a step seen in CloudTrail (the responder already did it) closes itself;
 * the rest are ticked by the person who did them.
 */
/* The key containment step carries the incident's severity; the rest one step lower. */
const DOWN = { critical: 'high', high: 'medium', medium: 'low', low: 'low' };

export function StepRow({ incident, step, n, onChanged, compact = false }) {
  const stamp = useStamp();
  const { notify } = useToast();
  const [busy, setBusy] = useState(false);
  const done = Boolean(step.done);
  const run = async (fn, ok) => {
    setBusy(true);
    try {
      await fn();
      notify({ variant: 'success', ...ok });
      onChanged?.();
    } catch (error) {
      notify({ variant: 'error', title: 'Not changed', description: error?.message });
    } finally {
      setBusy(false);
    }
  };
  return (
    <li data-scene={`step-${incident.id}-${step.key}`} className={cn('flex gap-3 rounded-[12px] border px-4 py-3', done ? 'border-low/35 bg-low-soft/30' : 'border-line bg-surface')}>
      {n != null && <span className="mt-0.5 w-6 shrink-0 font-mono text-[11.5px] text-ink-3">{String(n).padStart(2, '0')}</span>}
      {done ? <CheckCircle2 aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-low" /> : <Circle aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-ink-3" />}
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-center gap-2 text-[13px] font-medium text-ink">
          {!compact && <SeverityTag value={step.critical ? incident.severity : DOWN[incident.severity]} />}
          <span className={cn(done && 'text-ink-2')}>{step.label}</span>
        </p>
        <p className="mt-0.5 text-[12px] text-ink-3">
          {step.detail}
          {!compact && (
            <>
              {' '}
              From{' '}
              <Link to={`/assessment/incidents/${incident.id}`} className="font-medium text-brand hover:underline">
                {incident.id}
              </Link>
              .
            </>
          )}
        </p>
        {done && (
          <p className="mt-1 text-[11.5px] text-low">
            {step.done.via}
            {step.done.by ? ` · ${step.done.by}` : ''}
            {step.done.at ? ` · ${stamp(step.done.at)}` : ''}
          </p>
        )}
        {step.cli && !done && <CodeBlock className="mt-2" label="AWS CLI" code={step.cli} />}
      </div>
      <div className="shrink-0">
        {step.action === 'deactivate_key' && !done && incident.entry.credential_id && (
          <Button size="sm" variant="danger" icon={KeyRound} loading={busy} data-scene={`deactivate-${incident.id}`} onClick={() => run(() => deactivateKey(incident.entry.credential_id), { title: 'Access key deactivated', description: `${incident.entry.access_key_id} can no longer sign requests.` })}>
            Deactivate key
          </Button>
        )}
        {!step.action && !step.done_by_log && (
          <Button size="sm" variant={done ? 'ghost' : 'secondary'} loading={busy} onClick={() => run(() => markForensicStep(incident.id, step.key, !done), { title: done ? 'Step reopened' : 'Step marked done' })}>
            {done ? 'Reopen' : 'Mark done'}
          </Button>
        )}
      </div>
    </li>
  );
}

/* All steps of all incidents: containment first, then by severity. */
export function RemediationTab({ incidents, onChanged }) {
  const W = { critical: 4, high: 3, medium: 2, low: 1 };
  const rows = incidents
    .flatMap((i) => i.steps.map((s, k) => ({ i, s, k })))
    .sort((a, b) => Number(Boolean(a.s.done)) - Number(Boolean(b.s.done)) || Number(Boolean(b.s.critical)) - Number(Boolean(a.s.critical)) || W[b.i.severity] - W[a.i.severity] || a.k - b.k);
  const done = rows.filter((r) => r.s.done).length;
  return (
    <div className="flex flex-col gap-3">
      <p className="text-[12.5px] text-ink-3">
        Built from the incidents, containment first. {done} of {rows.length} steps done. Steps that change AWS close on their own when the change is made, here or anywhere in the console.
      </p>
      <ol className="flex flex-col gap-2">
        {rows.map((r, n) => (
          <StepRow key={`${r.i.id}-${r.s.key}`} incident={r.i} step={r.s} n={n + 1} onChanged={onChanged} />
        ))}
      </ol>
    </div>
  );
}
