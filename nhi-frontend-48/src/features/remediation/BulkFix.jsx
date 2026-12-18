import { useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, Layers, Send, TriangleAlert, Wand2, XCircle } from 'lucide-react';
import { createPlan, fetchFindingsToFix, fetchRemediationAccounts, oneClickProblem, submitPlan } from '../../lib/api/remediation';
import { useAccess } from '../../app/useAccess';
import { useQuery } from '../../lib/hooks';
import { Button } from '../../ui/Button';
import { Meter } from '../../ui/Meter';
import { Drawer } from '../../ui/Overlay';
import { Panel, PanelHeader, SectionLabel } from '../../ui/Panel';
import { InlineError } from '../../ui/States';
import { Tag } from '../../ui/Tag';
import { useToast } from '../../ui/Toast';
import { cn } from '../../ui/cn';
import { targetLabel } from './meta';
import { evidence, groupErrors, pool } from './oneClick';

/* ponytail: one page of the worst 200; "run it again" covers the rest. */
const MAX = 200;
/* Plans are made and sent 3 at a time: each request stays under the API's 30 s limit. */
const AT_ONCE = 3;

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const findingsOf = (ruleId, signal) => fetchFindingsToFix({ ruleId, stage: 'todo', status: 'OPEN' }, { page: 1, pageSize: MAX }, signal);

/** Why One-click cannot run this fix in an account ('' when it can). */
function accountProblem(account, actionType) {
  const p = oneClickProblem(account);
  if (p) return p;
  if (actionType && account.allowedActionTypes.length && !account.allowedActionTypes.includes(actionType)) return 'This fix is not allowed in this account.';
  return '';
}

/**
 * "Fix all like this": the open findings of the same rule with no plan yet,
 * in the accounts chosen, each made into its own One-click plan; then the
 * person reviews them and sends the ones ticked (approval, or a run).
 */
function BulkFixDrawer({ ruleId, ruleName, actionType, onClose }) {
  const { notify } = useToast();
  const { can } = useAccess();
  const findings = useQuery((signal) => findingsOf(ruleId, signal), [ruleId]);
  const accounts = useQuery((signal) => fetchRemediationAccounts(signal).catch(() => null), []);
  const [phase, setPhase] = useState('scope'); // scope | planning | review | sending | done
  const [off, setOff] = useState(() => new Set()); // accounts unticked
  const [results, setResults] = useState([]); // per finding: { finding, plan?, existing?, error? }
  const [skip, setSkip] = useState(null); // plan ids unticked in review
  const [sent, setSent] = useState([]); // { plan, error? }
  const [progress, setProgress] = useState(0);
  const stopped = useRef(false);
  const [stopping, setStopping] = useState(false);
  const stop = () => {
    stopped.current = true;
    setStopping(true);
  };
  const begin = (next) => {
    stopped.current = false;
    setStopping(false);
    setProgress(0);
    setPhase(next);
  };

  const groups = useMemo(() => {
    const byId = new Map((accounts.data ?? []).map((a) => [a.accountId, a]));
    const m = new Map();
    for (const f of findings.data?.findings ?? []) {
      if (!m.has(f.account_id)) m.set(f.account_id, []);
      m.get(f.account_id).push(f);
    }
    return [...m].map(([id, list]) => ({ id, list, problem: accounts.data ? accountProblem(byId.get(id), actionType) : '' })).sort((a, b) => Boolean(a.problem) - Boolean(b.problem) || b.list.length - a.list.length);
  }, [findings.data, accounts.data, actionType]);
  const chosen = groups.filter((g) => !g.problem && !off.has(g.id)).flatMap((g) => g.list);
  const total = findings.data?.total ?? 0;

  const plan = async () => {
    begin('planning');
    const out = [];
    await pool(
      chosen,
      AT_ONCE,
      (f) => createPlan({ findingIds: [f.finding_id], mode: 'ONE_CLICK', actionType: actionType || undefined }),
      (i, r) => {
        out.push(r.ok ? { finding: chosen[i], plan: r.ok.plan, existing: r.ok.existing } : { finding: chosen[i], error: r.error?.message || 'Not planned' });
        setProgress(out.length);
      },
      () => stopped.current,
    );
    setResults(out);
    /* A key or role used in the last 30 days starts unticked: look at it first. */
    setSkip(new Set(out.filter((r) => r.plan?.status === 'READY' && !r.existing && evidence(r.plan).facts.some((x) => x.tone === 'medium')).map((r) => r.plan.id)));
    setPhase('review');
  };

  const ready = results.filter((r) => r.plan?.status === 'READY' && !r.existing);
  const toSend = ready.filter((r) => !skip?.has(r.plan.id)).map((r) => r.plan);
  const approvalCount = toSend.filter((p) => p.requiredApprovals > 0).length;
  const runCount = toSend.length - approvalCount;
  const drafts = results.filter((r) => r.plan?.status === 'DRAFT' && !r.existing);
  const existing = results.filter((r) => r.existing);
  const failed = groupErrors(results.filter((r) => r.error).map((r) => r.error));

  const send = async () => {
    begin('sending');
    const out = [];
    await pool(
      toSend,
      AT_ONCE,
      (p) => submitPlan(p.id),
      (i, r) => {
        out.push({ plan: toSend[i], error: r.error?.message });
        setProgress(out.length);
      },
      () => stopped.current,
    );
    setSent(out);
    setPhase('done');
    const bad = out.filter((x) => x.error).length;
    notify({ variant: bad ? 'error' : 'success', title: `${plural(out.length - bad, 'fix', 'fixes')} sent`, description: bad ? `${bad} could not be sent.` : undefined });
  };

  const toggle = (set, setter, v) => {
    const next = new Set(set);
    if (next.has(v)) next.delete(v);
    else next.add(v);
    setter(next);
  };
  const busy = phase === 'planning' || phase === 'sending';
  const close = () => {
    if (busy) return stop();
    onClose();
  };

  let body;
  let footer;
  if (phase === 'scope') {
    const loading = !findings.data && !findings.isError;
    body = (
      <div className="flex flex-col gap-4 px-4 py-5 sm:px-5">
        {findings.isError && <InlineError error={findings.error} label="The findings could not be read" />}
        {loading && <div className="h-24 animate-pulse rounded bg-surface-2" />}
        {findings.data && (
          <>
            <p className="text-[13px] text-ink-2">
              {plural(total, 'open finding')} of this rule {total === 1 ? 'has' : 'have'} no fix yet{total > MAX ? `; the ${MAX} worst are here (run this again for the rest)` : ''}. Each becomes its own One-click plan. Nothing changes in AWS until you review them and send them.
            </p>
            <fieldset className="flex flex-col gap-1.5">
              <legend className="mb-1.5 text-[12.5px] font-medium text-ink">AWS accounts</legend>
              {groups.map((g) => (
                <label key={g.id} className={cn('flex items-start gap-2.5 rounded-[var(--radius-control)] border px-3 py-2', g.problem ? 'border-line bg-surface-2' : 'cursor-pointer border-line hover:border-line-strong')}>
                  <input type="checkbox" className="mt-0.5 size-4 accent-[var(--t-brand)]" disabled={Boolean(g.problem)} checked={!g.problem && !off.has(g.id)} onChange={() => toggle(off, setOff, g.id)} />
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-[13px] font-semibold text-ink">{g.id || 'Unknown account'}</span>
                      <Tag size="sm">{plural(g.list.length, 'finding')}</Tag>
                    </span>
                    {g.problem && (
                      <span className="mt-0.5 block text-[12px] text-ink-3">
                        {g.problem}{' '}
                        {can('remediation.settings') && g.id && (
                          <Link className="font-medium text-brand hover:underline" to={`/remediation?tab=setup&account=${encodeURIComponent(g.id)}`}>
                            Set it up
                          </Link>
                        )}
                      </span>
                    )}
                  </span>
                </label>
              ))}
            </fieldset>
          </>
        )}
      </div>
    );
    footer = (
      <span className="ml-auto flex gap-2">
        <Button onClick={onClose}>Close</Button>
        <Button variant="primary" icon={Wand2} disabled={!chosen.length} onClick={plan}>
          Plan {plural(chosen.length, 'fix', 'fixes')}
        </Button>
      </span>
    );
  } else if (busy) {
    const of = phase === 'planning' ? chosen.length : toSend.length;
    body = (
      <div className="flex flex-col gap-3 px-4 py-8 sm:px-5" aria-live="polite">
        <p className="text-[14px] font-semibold text-ink">
          {phase === 'planning' ? 'Reading AWS and making the plans' : 'Sending the fixes'}: {progress} of {of}
        </p>
        <Meter value={(progress / Math.max(1, of)) * 100} label="Progress" />
        <p className="text-[12.5px] text-ink-3">{phase === 'planning' ? 'Nothing changes in AWS yet. ' : ''}You can stop: what is done stays done.</p>
      </div>
    );
    footer = (
      <Button className="ml-auto" disabled={stopping} onClick={stop}>
        {stopping ? 'Stopping…' : 'Stop'}
      </Button>
    );
  } else if (phase === 'review') {
    body = (
      <div className="flex flex-col gap-4 px-4 py-5 sm:px-5">
        <div className="flex flex-wrap gap-1.5">
          <Tag tone="low" icon={CheckCircle2}>
            {ready.length} ready
          </Tag>
          {drafts.length > 0 && <Tag tone="medium">{drafts.length} need your input</Tag>}
          {existing.length > 0 && <Tag>{existing.length} already in progress</Tag>}
          {failed.length > 0 && <Tag tone="critical">{results.filter((r) => r.error).length} not planned</Tag>}
        </div>
        {ready.length > 0 && (
          <section>
            <SectionLabel className="mb-1">Ready: untick any you do not want</SectionLabel>
            {ready.some((r) => skip.has(r.plan.id)) && <p className="mb-2 text-[12px] text-ink-3">Fixes on a key or role used in the last 30 days start unticked: open them and check first.</p>}
            <ul className="flex max-h-[45vh] flex-col overflow-y-auto rounded-[var(--radius-control)] border border-line">
              {ready.map(({ plan: p }) => {
                const ev = evidence(p);
                const warn = ev.facts.find((x) => x.tone === 'medium');
                return (
                  <li key={p.id} className="border-b border-line last:border-b-0">
                    <label className="flex cursor-pointer items-start gap-2.5 px-3 py-2 hover:bg-surface-2">
                      <input type="checkbox" className="mt-0.5 size-4 accent-[var(--t-brand)]" checked={!skip.has(p.id)} onChange={() => toggle(skip, setSkip, p.id)} />
                      <span className="min-w-0 flex-1 text-[12.5px]">
                        <span className="flex flex-wrap items-center gap-x-2">
                          <span className="font-mono font-semibold text-ink">{targetLabel(p.targetArn)}</span>
                          <span className="text-ink-3">{p.accountId}</span>
                          <span className="text-ink-3">· {p.requiredApprovals ? 'approval' : 'runs right away'}</span>
                        </span>
                        {ev.counts && <span className="block text-ink-3">{ev.counts}</span>}
                        {(warn ?? ev.facts[0]) && <span className={cn('block', warn ? 'text-medium' : 'text-ink-2')}>{(warn ?? ev.facts[0]).text}</span>}
                      </span>
                      <Link className="shrink-0 text-[12px] font-medium text-brand hover:underline" to={`/remediation/plans/${encodeURIComponent(p.id)}`} target="_blank" rel="noreferrer">
                        Open
                      </Link>
                    </label>
                  </li>
                );
              })}
            </ul>
          </section>
        )}
        {drafts.length > 0 && (
          <section>
            <SectionLabel className="mb-1.5">Need your input: open each to choose its values</SectionLabel>
            <ul className="flex flex-wrap gap-x-3 gap-y-1 text-[12.5px]">
              {drafts.map(({ plan: p }) => (
                <li key={p.id}>
                  <Link className="font-mono text-brand hover:underline" to={`/remediation/plans/${encodeURIComponent(p.id)}`} target="_blank" rel="noreferrer">
                    {targetLabel(p.targetArn)}
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}
        {failed.length > 0 && (
          <section>
            <SectionLabel className="mb-1.5">Not planned</SectionLabel>
            <ul className="flex flex-col gap-1 text-[12.5px] text-ink-2">
              {failed.map((e) => (
                <li key={e.message} className="flex gap-2">
                  <XCircle aria-hidden="true" className="mt-0.5 size-3.5 shrink-0 text-critical" />
                  <span className="break-words">
                    {e.count} × {e.message}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}
        {toSend.length > 0 && (
          <p className="flex gap-2 rounded-[var(--radius-control)] border border-medium/30 bg-medium-soft px-3 py-2 text-[12.5px] text-ink-2">
            <TriangleAlert aria-hidden="true" className="mt-0.5 size-3.5 shrink-0 text-medium" />
            <span>
              {runCount > 0 && `${plural(runCount, 'fix', 'fixes')} change${runCount === 1 ? 's' : ''} AWS as soon as you send. `}
              {approvalCount > 0 && `${plural(approvalCount, 'fix', 'fixes')} go${approvalCount === 1 ? 'es' : ''} to an approver and then run${approvalCount === 1 ? 's' : ''} by itself.`}
            </span>
          </p>
        )}
      </div>
    );
    footer = (
      <span className="ml-auto flex gap-2">
        <Button onClick={onClose}>Close</Button>
        <Button variant="primary" icon={Send} disabled={!toSend.length} locked={can('remediation.execute') ? undefined : 'Analysts and admins can send fixes.'} onClick={send}>
          Send {plural(toSend.length, 'fix', 'fixes')}
        </Button>
      </span>
    );
  } else {
    const bad = groupErrors(sent.filter((x) => x.error).map((x) => x.error));
    const ok = sent.filter((x) => !x.error);
    body = (
      <div className="flex flex-col gap-3 px-4 py-5 sm:px-5">
        <p className="flex items-center gap-2 text-[14px] font-semibold text-ink">
          <CheckCircle2 aria-hidden="true" className="size-5 text-low" />
          {plural(ok.length, 'fix', 'fixes')} sent
        </p>
        <p className="text-[12.5px] text-ink-2">
          {ok.filter((x) => x.plan.requiredApprovals > 0).length} wait for an approver; {ok.filter((x) => !x.plan.requiredApprovals).length} are running. Each one is on the Plans tab.
        </p>
        {bad.map((e) => (
          <p key={e.message} className="text-[12.5px] text-critical">
            {e.count} × {e.message}
          </p>
        ))}
      </div>
    );
    footer = (
      <span className="ml-auto flex gap-2">
        <Button as={Link} to="/remediation?tab=plans&mode=ONE_CLICK">
          See the plans
        </Button>
        <Button variant="primary" onClick={onClose}>
          Done
        </Button>
      </span>
    );
  }

  return (
    <Drawer open onClose={close} eyebrow="Fix all like this" title={ruleName || ruleId} subtitle="One One-click plan per finding, reviewed together." footer={<div className="flex w-full items-center gap-2">{footer}</div>}>
      {body}
    </Drawer>
  );
}

/** The finding page's "same problem elsewhere" panel: how many more, and the button. */
export function FixSimilar({ ruleId, ruleName, actionType }) {
  const count = useQuery((signal) => fetchFindingsToFix({ ruleId, stage: 'todo', status: 'OPEN' }, { page: 1, pageSize: 1 }, signal).catch(() => null), [ruleId]);
  const [open, setOpen] = useState(false);
  const total = count.data?.total ?? 0;
  if (total < 2) return null;
  return (
    <Panel>
      <PanelHeader title="Same problem elsewhere" icon={Layers} />
      <p className="mt-2 text-[12.5px] text-ink-2">{total} open findings of this rule have no fix yet, in every account. Plan them together, review them in one list, then send.</p>
      <Button className="mt-3" variant="secondary" icon={Layers} onClick={() => setOpen(true)}>
        Fix all {total} like this
      </Button>
      {open && <BulkFixDrawer ruleId={ruleId} ruleName={ruleName} actionType={actionType} onClose={() => setOpen(false)} />}
    </Panel>
  );
}
