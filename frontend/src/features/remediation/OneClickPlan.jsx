import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRightLeft, Check, CheckCircle2, CircleSlash, History, KeyRound, Layers, Loader2, RotateCcw, Send, ShieldCheck, ThumbsDown, ThumbsUp, TriangleAlert, Wand2, XCircle } from 'lucide-react';
import { approvePlan, cancelPlan, confirmExternal, executeBatch, executePlan, fetchExecutionCredential, rejectPlan, rollbackPlan, submitPlan } from '../../lib/api/remediation';
import { useAuth } from '../../app/AuthContext';
import { formatDateTime, formatRelative } from '../../lib/format';
import { Button } from '../../ui/Button';
import { CopyableValue } from '../../ui/Copyable';
import { Textarea } from '../../ui/Field';
import { Modal } from '../../ui/Overlay';
import { Panel, PanelHeader, SectionLabel } from '../../ui/Panel';
import { Tag } from '../../ui/Tag';
import { useToast } from '../../ui/Toast';
import { cn } from '../../ui/cn';
import { EXEC_STATUS, approvalBlockedReason, executeRunOf, isCreator, isStalled, targetLabel } from './meta';
import { evidence, journey } from './oneClick';

/** Plan → Review → (Approval) → Run → Verified and finding closed, with where this plan is.
    compact: a vertical list without its own panel, for a side column. */
export function Journey({ plan, compact = false }) {
  const { stages, at } = journey(plan);
  const stopped = at < 0;
  const list = (
    <ol className={compact ? 'flex flex-col gap-2' : 'flex flex-wrap items-center gap-y-2'} aria-label="Progress of the fix">
      {stages.map((label, i) => {
        const done = !stopped && i < at;
        const now = !stopped && i === at;
        return (
          <li key={label} className="flex items-center" aria-current={now ? 'step' : undefined}>
            {i > 0 && !compact && <span aria-hidden="true" className={cn('mx-2 h-px w-6 sm:w-10', done || now ? 'bg-brand' : 'bg-line')} />}
            <span className="flex items-center gap-2">
              <span
                className={cn(
                  'grid size-6 shrink-0 place-items-center rounded-full border text-[11px] font-bold',
                  done && 'border-brand bg-brand text-white',
                  now && 'border-brand bg-info-soft text-brand ring-3 ring-brand/15',
                  !done && !now && 'border-line bg-surface text-ink-3',
                )}
              >
                {done ? <Check aria-hidden="true" className="size-3.5" /> : i + 1}
              </span>
              <span className={cn('text-[12.5px] whitespace-nowrap', now ? 'font-semibold text-ink' : done ? 'text-ink-2' : 'text-ink-3')}>{label}</span>
            </span>
          </li>
        );
      })}
    </ol>
  );
  return compact ? list : <Panel>{list}</Panel>;
}

const FACT_TONE = { low: 'text-low', medium: 'text-medium', neutral: 'text-ink-3' };

/**
 * What the fix does in plain words, how much changes, and what AWS says about
 * use: the "is this safe?" a reviewer or approver needs before the JSON.
 */
export function WhatChanges({ plan, compact = false }) {
  const { impact, counts, facts } = evidence(plan);
  if (!impact && !counts && !facts.length) return null;
  const body = (
    <div className="flex flex-col gap-2 text-[12.5px] text-ink-2">
      {impact && <p className={compact ? '' : 'text-[13.5px] text-ink'}>{impact}</p>}
      {(counts || facts.length > 0) && (
        <ul className="flex flex-col gap-1.5">
          {counts && (
            <li className="flex gap-2">
              <ArrowRightLeft aria-hidden="true" className="mt-0.5 size-3.5 shrink-0 text-ink-3" />
              <span>
                In {targetLabel(plan.targetArn)}: {counts}.
              </span>
            </li>
          )}
          {facts.map((f) => (
            <li key={f.text} className="flex gap-2">
              {f.tone === 'medium' ? (
                <TriangleAlert aria-hidden="true" className={cn('mt-0.5 size-3.5 shrink-0', FACT_TONE[f.tone])} />
              ) : (
                <History aria-hidden="true" className={cn('mt-0.5 size-3.5 shrink-0', FACT_TONE[f.tone])} />
              )}
              <span>{f.text}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
  if (compact) return <div className="rounded-[var(--radius-control)] border border-line bg-surface-2 px-3 py-2.5">{body}</div>;
  return (
    <Panel>
      <PanelHeader title="What this fix does" subtitle="In plain words, with what AWS says about use." />
      <div className="mt-3">{body}</div>
    </Panel>
  );
}

/** Every AWS call of every run, newest run first. */
export function RunLog({ executions }) {
  if (!executions.length) return null;
  return (
    <Panel>
      <PanelHeader title="What ran in AWS" subtitle="Every call the fix made, with its AWS request id." />
      <div className="mt-3 flex flex-col gap-4">
        {executions.map((e) => {
          const m = EXEC_STATUS[e.status] ?? { label: e.status, tone: 'neutral' };
          return (
            <div key={e.id}>
              <p className="flex flex-wrap items-center gap-2 text-[12.5px]">
                <b className="font-semibold text-ink">{e.kind === 'ROLLBACK' ? 'Rollback' : 'Fix run'}</b>
                <Tag size="sm" tone={m.tone} dot>
                  {m.label}
                </Tag>
                <span className="text-ink-3" title={formatDateTime(e.started_at || e.created_at)}>
                  {formatRelative(e.started_at || e.created_at)}
                </span>
              </p>
              {e.errorMessage && <p className="mt-1 text-[12.5px] text-critical">{e.errorMessage}</p>}
              <ol className="mt-2 flex flex-col gap-1">
                {e.steps.map((s, i) => (
                  <li key={i} className="flex gap-2 text-[12px]">
                    {s.status === 'OK' ? (
                      <CheckCircle2 aria-hidden="true" className="mt-0.5 size-3.5 shrink-0 text-low" />
                    ) : s.status === 'FAILED' ? (
                      <XCircle aria-hidden="true" className="mt-0.5 size-3.5 shrink-0 text-critical" />
                    ) : (
                      <CircleSlash aria-hidden="true" className="mt-0.5 size-3.5 shrink-0 text-ink-3" />
                    )}
                    <span className="min-w-0 break-all">
                      <code className="font-mono text-ink">{s.api}</code>
                      {s.step && <span className="text-ink-3"> · {s.step}</span>}
                      {s.request_id && <span className="text-ink-3"> · request {s.request_id}</span>}
                      {s.error && <span className="block text-critical">{s.error}</span>}
                    </span>
                  </li>
                ))}
              </ol>
            </div>
          );
        })}
      </div>
    </Panel>
  );
}

function Outcome({ tone, icon: Icon, title, children }) {
  return (
    <div className={cn('flex gap-2.5 rounded-[var(--radius-control)] border px-3 py-2.5', tone === 'low' ? 'border-low/30 bg-low-soft' : tone === 'critical' ? 'border-critical/30 bg-critical-soft' : tone === 'medium' ? 'border-medium/30 bg-medium-soft' : 'border-line bg-surface-2')}>
      <Icon aria-hidden="true" className={cn('mt-0.5 size-4 shrink-0', Icon === Loader2 && 'animate-spin', tone === 'low' ? 'text-low' : tone === 'critical' ? 'text-critical' : tone === 'medium' ? 'text-medium' : 'text-ink-3')} />
      <div className="min-w-0 text-[12.5px] text-ink-2">
        <p className="text-[13px] font-semibold text-ink">{title}</p>
        {children}
      </div>
    </div>
  );
}

/**
 * The right-hand panel of a One-click plan: what happens next and the one or
 * two buttons that move it on, by status (§2 C–E and §3).
 */
export function OneClickActions({ plan, approvals, executions, can, onChanged, onNewPlan, busyNew }) {
  const { user } = useAuth();
  const { notify } = useToast();
  const [dialog, setDialog] = useState(null); // run | approve | reject | cancel | rollback
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [credential, setCredential] = useState(null);
  const s = plan.status;
  const write = can('remediation.plan');
  const execute = can('remediation.execute');
  const lock = write ? undefined : 'Analysts and admins can run fixes. Your role can read only.';
  const mayApprove = can('remediation.approve') && !isCreator(plan, user);
  const run = executeRunOf(executions);
  const stalled = isStalled(plan, executions);
  const needsApproval = plan.requiredApprovals > 0;

  const act = async (fn, success) => {
    setBusy(true);
    try {
      await fn();
      if (success) notify({ variant: 'success', ...success });
      setDialog(null);
      setNote('');
      onChanged();
    } catch (error) {
      notify({ variant: 'error', title: 'Not done', description: error?.message });
      if (error?.status === 409) onChanged();
    } finally {
      setBusy(false);
    }
  };

  const showKey = async () => {
    try {
      setCredential(await fetchExecutionCredential(run.id));
    } catch (error) {
      notify({ variant: 'error', title: 'The key cannot be shown', description: error?.status === 410 ? 'It was shown once already, or more than 10 minutes passed.' : error?.message });
    }
  };

  const cancelButton = write && ['DRAFT', 'READY', 'WAITING_EXTERNAL', 'PENDING_APPROVAL'].includes(s) && (
    <Button variant="ghost" onClick={() => setDialog('cancel')}>
      {s === 'PENDING_APPROVAL' ? 'Withdraw the plan' : 'Cancel the plan'}
    </Button>
  );
  const newPlan = (label = 'Make a new plan') =>
    write && (
      <Button variant="primary" icon={Wand2} loading={busyNew} onClick={onNewPlan}>
        {label}
      </Button>
    );

  let body;
  if (s === 'DRAFT') {
    body = <p className="text-[12.5px] text-ink-2">Choose the values on the left, then make the fix plan. Nothing changes in AWS until the plan runs.</p>;
  } else if (s === 'WAITING_EXTERNAL') {
    body = (
      <>
        <p className="text-[12.5px] text-ink-2">Give this External ID to the vendor. When they have added it on their side, confirm here.</p>
        <CopyableValue value={String(plan.params.external_id ?? '')} className="text-[12px]" />
        <Button variant="primary" icon={Check} loading={busy} locked={lock} onClick={() => act(() => confirmExternal(plan.id), { title: 'Confirmed', description: 'The plan is ready to run.' })}>
          The vendor has added it
        </Button>
      </>
    );
  } else if (s === 'READY') {
    body = (
      <>
        <p className="text-[12.5px] text-ink-2">
          The plan is ready, but it was not sent on its own.{' '}
          {needsApproval
            ? 'Send it: an approver gets an e-mail, and once they approve, the fix runs in AWS by itself.'
            : 'Run it: nobody else needs to approve it.'}
        </p>
        <Button variant="primary" size="lg" icon={needsApproval ? Send : Wand2} locked={write && execute ? undefined : lock} onClick={() => setDialog('run')}>
          {needsApproval ? 'Send for approval' : 'Run fix'}
        </Button>
      </>
    );
  } else if (s === 'PENDING_APPROVAL') {
    const reason = approvalBlockedReason(plan, { can, user });
    body = (
      <>
        <Outcome tone="brand" icon={Send} title="Waiting for approval">
          {plan.validUntil && <p>Approve before {formatDateTime(plan.validUntil)}, or the plan expires.</p>}
          {!mayApprove && reason && <p>{reason}</p>}
        </Outcome>
        {mayApprove && (
          <div className="grid grid-cols-2 gap-2">
            <Button variant="primary" icon={ThumbsUp} onClick={() => setDialog('approve')}>
              Approve
            </Button>
            <Button variant="danger" icon={ThumbsDown} onClick={() => setDialog('reject')}>
              Reject
            </Button>
          </div>
        )}
      </>
    );
  } else if (s === 'APPROVED' && plan.batchId && !run && !executions.length) {
    /* Plans of a batch do not start on approval: the batch is started as one. */
    body = (
      <>
        <Outcome tone="brand" icon={Layers} title="Approved, waiting for its batch">
          <p>This fix is part of a batch: it does not start on approval. Starting the batch starts every approved fix in it.</p>
        </Outcome>
        <Button
          variant="primary"
          icon={Wand2}
          loading={busy}
          locked={write && execute ? undefined : lock}
          onClick={() =>
            act(async () => {
              const { queued, skipped } = await executeBatch(plan.batchId);
              notify({ variant: queued.length ? 'success' : 'info', title: `${queued.length} fix${queued.length === 1 ? '' : 'es'} started`, description: skipped.length ? `${skipped.length} not started: ${skipped[0].error}` : undefined });
            })
          }
        >
          Start the batch&rsquo;s approved fixes
        </Button>
      </>
    );
  } else if (['APPROVED', 'SCHEDULED', 'EXECUTING'].includes(s)) {
    const retry = s === 'APPROVED' && (plan.statusReason || stalled);
    body = retry ? (
      <>
        <Outcome tone="medium" icon={TriangleAlert} title="The run did not start">
          <p>{plan.statusReason || 'It was approved over a minute ago and has not started.'}</p>
        </Outcome>
        <Button variant="primary" icon={RotateCcw} loading={busy} locked={execute ? undefined : lock} onClick={() => act(() => executePlan(plan.id), { title: 'Run started' })}>
          Retry the run
        </Button>
      </>
    ) : (
      <Outcome tone="brand" icon={Loader2} title={s === 'APPROVED' ? 'Starting…' : 'Fix in progress…'}>
        <p>This page updates by itself. You can leave it; the fix carries on.</p>
      </Outcome>
    );
  } else if (['EXECUTED', 'VERIFIED', 'RESOLVED'].includes(s)) {
    body = (
      <>
        <Outcome tone="low" icon={s === 'RESOLVED' ? ShieldCheck : CheckCircle2} title={s === 'RESOLVED' ? 'Fixed, and the finding is closed' : 'Fixed in AWS'}>
          {s !== 'RESOLVED' && <p>The finding closes after the next scan.</p>}
        </Outcome>
        {run && plan.params.show_once && (
          <Button variant="secondary" icon={KeyRound} onClick={showKey}>
            Show the new key once
          </Button>
        )}
        {run && execute && write && (
          <Button variant="ghost" icon={RotateCcw} onClick={() => setDialog('rollback')}>
            Undo the fix
          </Button>
        )}
      </>
    );
  } else if (s === 'SUPERSEDED') {
    body = (
      <Outcome tone="neutral" icon={CircleSlash} title="Replaced by a newer plan">
        {plan.supersededBy && (
          <Link className="font-medium text-brand hover:underline" to={`/remediation/plans/${encodeURIComponent(plan.supersededBy)}`}>
            Open the newer plan
          </Link>
        )}
      </Outcome>
    );
  } else {
    const rejected = approvals.find((a) => a.decision === 'REJECTED');
    const reason = plan.statusReason;
    const drift = /DRIFT_DETECTED/.test(reason);
    const noCreds = /STATE_READ/.test(reason) && /cannot assume the remediation role|IMDS|credential/i.test(reason);
    const denied = /AccessDenied|not authorized/i.test(reason);
    const text = {
      FAILED: drift
        ? 'AWS changed after the plan was made, so it did not run. Make a new plan from what AWS has now, and approve it again.'
        : noCreds
          ? 'The platform has no AWS credentials to assume the remediation role. An admin must restart the backend with AWS credentials; then make a new plan.'
          : denied
            ? 'The remediation role (NHIPlatformRemediator) is missing a permission. Fix its policy in AWS, then make a new plan.'
            : reason || 'The run failed.',
      REJECTED: rejected?.comment ? `${rejected.approver}: “${rejected.comment}”` : 'The approver said no.',
      EXPIRED: 'Nobody approved it in time.',
      ROLLED_BACK: 'Undone: AWS is back to how it was before. After the next sync the finding is back in To fix.',
      CANCELLED: plan.statusReason || 'Cancelled.',
    }[s];
    body = (
      <>
        <Outcome tone={['FAILED', 'REJECTED'].includes(s) ? 'critical' : 'neutral'} icon={s === 'FAILED' ? XCircle : CircleSlash} title={{ FAILED: 'The fix failed', REJECTED: 'Rejected', EXPIRED: 'Expired', ROLLED_BACK: 'Rolled back', CANCELLED: 'Cancelled' }[s] ?? s}>
          <p className="break-words">{text}</p>
          {s === 'FAILED' && (drift || noCreds || denied) && reason && <p className="mt-1 font-mono text-[11.5px] break-words text-ink-3">{reason}</p>}
        </Outcome>
        {s === 'FAILED' && denied && can('remediation.settings') && plan.accountId && (
          <Button variant="secondary" as={Link} to={`/remediation?tab=setup&account=${encodeURIComponent(plan.accountId)}`}>
            One-click setup
          </Button>
        )}
        {plan.findingIds[0] && newPlan(s === 'EXPIRED' || s === 'FAILED' ? 'Create a new plan' : 'Make a new plan')}
      </>
    );
  }

  return (
    <Panel prominence="lead">
      <PanelHeader title="Next step" />
      <div className="mt-3 flex flex-col gap-2.5">
        {body}
        {cancelButton}
      </div>

      {approvals.length > 0 && (
        <div className="mt-4 border-t border-line pt-3">
          <SectionLabel className="mb-2">Approvals</SectionLabel>
          <ul className="flex flex-col gap-1.5">
            {approvals.map((a) => (
              <li key={a.approval_id} className="text-[12.5px]">
                <span className={cn('font-medium', a.decision === 'REJECTED' ? 'text-critical' : 'text-low')}>{a.decision === 'REJECTED' ? 'Rejected' : 'Approved'}</span>
                <span className="text-ink-3">
                  {' '}
                  by {a.approver} · {formatRelative(a.decided_at)}
                </span>
                {a.comment && <span className="block text-ink-2">“{a.comment}”</span>}
              </li>
            ))}
          </ul>
        </div>
      )}

      <Modal
        open={dialog === 'run'}
        onClose={() => !busy && setDialog(null)}
        icon={needsApproval ? Send : Wand2}
        title={needsApproval ? 'Send this fix for approval?' : 'Run this fix in AWS now?'}
        description={
          needsApproval
            ? 'The approvers get an e-mail. When one approves, the change is made in AWS without another click.'
            : `This changes ${plan.targetArn || 'the target'} in account ${plan.accountId} right away.`
        }
        footer={
          <>
            <Button onClick={() => setDialog(null)}>Not yet</Button>
            <Button variant="primary" loading={busy} onClick={() => act(() => submitPlan(plan.id), needsApproval ? { title: 'Sent for approval', description: 'The approvers got an e-mail.' } : { title: 'Fix started' })}>
              {needsApproval ? 'Send for approval' : 'Run fix'}
            </Button>
          </>
        }
      >
        <WhatChanges plan={plan} compact />
      </Modal>

      <Modal
        open={dialog === 'approve' || dialog === 'reject'}
        onClose={() => !busy && setDialog(null)}
        tone={dialog === 'reject' ? 'critical' : 'brand'}
        title={dialog === 'reject' ? 'Reject this fix?' : 'Approve this fix?'}
        description={
          dialog === 'reject'
            ? 'The plan stops here. Say why, so the person who made it knows what to change.'
            : plan.batchId
              ? 'It then runs when the batch is started.'
              : 'The fix then runs in AWS by itself.'
        }
        footer={
          <>
            <Button onClick={() => setDialog(null)}>Back</Button>
            {dialog === 'reject' ? (
              <Button variant="danger" loading={busy} disabled={!note.trim()} onClick={() => act(() => rejectPlan(plan.id, note.trim()), { title: 'Rejected' })}>
                Reject
              </Button>
            ) : (
              <Button variant="primary" loading={busy} onClick={() => act(() => approvePlan(plan.id, note.trim()), { title: 'Approved', description: plan.batchId ? 'It runs when the batch is started.' : 'The fix starts by itself.' })}>
                Approve
              </Button>
            )}
          </>
        }
      >
        {dialog === 'approve' && (
          <div className="mb-3">
            <WhatChanges plan={plan} compact />
          </div>
        )}
        <label className="text-[12.5px] text-ink-3" htmlFor="oc-comment">
          {dialog === 'reject' ? 'Why (needed)' : 'Comment (optional)'}
        </label>
        <Textarea id="oc-comment" rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
      </Modal>

      <Modal
        open={dialog === 'cancel'}
        onClose={() => !busy && setDialog(null)}
        tone="critical"
        title="Cancel this plan?"
        description="Nothing changes in AWS. The finding stays open; you can make a new plan later."
        footer={
          <>
            <Button onClick={() => setDialog(null)}>Keep the plan</Button>
            <Button variant="danger" loading={busy} onClick={() => act(() => cancelPlan(plan.id, note.trim()), { title: 'Plan cancelled' })}>
              Cancel the plan
            </Button>
          </>
        }
      >
        <label className="text-[12.5px] text-ink-3" htmlFor="oc-cancel">
          Reason (optional)
        </label>
        <Textarea id="oc-cancel" rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
      </Modal>

      <Modal
        open={dialog === 'rollback'}
        onClose={() => !busy && setDialog(null)}
        tone="critical"
        icon={RotateCcw}
        title="Undo this fix?"
        description="AWS is put back to how it was before the fix. After the next sync the finding is back in To fix."
        footer={
          <>
            <Button onClick={() => setDialog(null)}>Keep the fix</Button>
            <Button variant="danger" loading={busy} onClick={() => act(() => rollbackPlan(plan.id), { title: 'Undo started' })}>
              Undo the fix
            </Button>
          </>
        }
      />

      <Modal
        open={Boolean(credential)}
        onClose={() => setCredential(null)}
        icon={KeyRound}
        title="The new access key"
        description="Shown once. Copy it into the app now: it cannot be shown again."
        footer={
          <Button variant="primary" onClick={() => setCredential(null)}>
            I have copied it
          </Button>
        }
      >
        <div className="flex flex-col gap-2 text-[12.5px]">
          {Object.entries(credential ?? {}).map(([k, v]) => (
            <div key={k}>
              <p className="text-ink-3">{k.replace(/_/g, ' ')}</p>
              <CopyableValue value={v} className="text-[12px]" />
            </div>
          ))}
        </div>
      </Modal>
    </Panel>
  );
}
