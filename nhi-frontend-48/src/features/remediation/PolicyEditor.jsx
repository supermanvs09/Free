import { useMemo, useState } from 'react';
import { ArrowLeft, ArrowRight, Braces, CheckCircle2, Eye, Hand, Plus, TriangleAlert, Wand2, X, XCircle } from 'lucide-react';
import { Button } from '../../ui/Button';
import { Field, Input, Textarea } from '../../ui/Field';
import { SectionLabel } from '../../ui/Panel';
import { Tag } from '../../ui/Tag';
import { cn } from '../../ui/cn';
import { CodeBlock } from './parts';
import { targetLabel } from './meta';
import {
  ACTION_NAME,
  addActions,
  arnTemplate,
  buildPolicy,
  defaultKeep,
  fillArn,
  flaggedActions,
  isRead,
  limitResources,
  policyChecks,
  policyRows,
  policyTask,
  redActions,
  statements,
  suggestions,
  usageOf,
} from './oneClick';

const arr = (v) => (v === undefined || v === null ? [] : Array.isArray(v) ? v : [v]);
const placed = (doc) => new Set(statements(doc).flatMap((s) => (s?.Effect === 'Allow' ? arr(s.Action).map((a) => `${a}@${JSON.stringify(s.Resource ?? null)}`) : [])));

function Chip({ children, tone, strike }) {
  return (
    <code
      className={cn(
        'rounded px-1.5 py-0.5 font-mono text-[11.5px] break-all',
        tone === 'red' ? 'bg-critical-soft text-critical ring-1 ring-critical/30' : tone === 'green' ? 'bg-low-soft text-low ring-1 ring-low/30' : 'bg-surface-3 text-ink-2',
        strike && 'line-through',
      )}
    >
      {children}
    </code>
  );
}

/**
 * Step 2: one statement as a card. `red` marks the problem ('i|action');
 * `marks` (review) marks actions 'added' or 'removed'. Conditions, Deny and
 * NotAction statements are shown as they are: the editor never changes them.
 */
function StatementCard({ s, i, red, marks, label, selectable, selected, onSelect }) {
  const deny = s?.Effect !== 'Allow' || s?.NotAction !== undefined;
  const actions = arr(s?.Action ?? s?.NotAction).map(String);
  const resources = arr(s?.Resource ?? s?.NotResource).map(String);
  const redHere = actions.some((a) => red?.has(`${i}|${a}`));
  const body = (
    <>
      <p className="flex flex-wrap items-center gap-2 text-[12px] font-semibold text-ink">
        {label ?? `Statement ${i + 1}`}
        {s?.Sid && <span className="font-mono font-normal text-ink-3">{s.Sid}</span>}
        {deny && <Tag size="sm">{s?.NotAction !== undefined ? 'NotAction' : s?.Effect}: kept as it is</Tag>}
      </p>
      <dl className="mt-2 grid gap-x-3 gap-y-1.5 text-[12px] sm:grid-cols-[5.5rem_minmax(0,1fr)]">
        <dt className="text-ink-3">Effect</dt>
        <dd className="text-ink-2">{s?.Effect ?? '-'}</dd>
        <dt className="text-ink-3">{s?.NotAction !== undefined ? 'NotAction' : 'Actions'}</dt>
        <dd className="flex flex-wrap gap-1">
          {actions.map((a) => {
            const m = marks?.get(a);
            return (
              <Chip key={a} tone={red?.has(`${i}|${a}`) || m === 'removed' ? 'red' : m === 'added' ? 'green' : ''} strike={m === 'removed'}>
                {m === 'added' ? '+ ' : m === 'removed' ? '− ' : ''}
                {a}
              </Chip>
            );
          })}
        </dd>
        <dt className="text-ink-3">{s?.NotResource !== undefined ? 'NotResource' : 'Resource'}</dt>
        <dd className="flex flex-wrap items-center gap-1">
          {resources.map((r) => (
            <Chip key={r} tone={r === '*' && redHere ? 'red' : ''}>
              {r}
            </Chip>
          ))}
          {resources.includes('*') && redHere && <span className="text-[11.5px] text-critical">every resource</span>}
        </dd>
        <dt className="text-ink-3">Condition</dt>
        <dd className="min-w-0 font-mono text-[11.5px] break-all text-ink-2">{s?.Condition ? JSON.stringify(s.Condition) : '-'}</dd>
      </dl>
    </>
  );
  const box = cn('rounded-[var(--radius-control)] border px-3 py-2.5', redHere ? 'border-critical/40' : 'border-line', deny && 'bg-surface-2');
  if (!selectable) return <div className={box}>{body}</div>;
  return (
    <label className={cn(box, 'flex cursor-pointer gap-2.5', selected && 'border-brand ring-2 ring-brand/15')}>
      <input type="radio" name="pe-statement" className="mt-0.5 size-4 shrink-0 accent-[var(--t-brand)]" checked={selected} onChange={onSelect} />
      <div className="min-w-0 flex-1">{body}</div>
    </label>
  );
}

/* Task "Keep actions": tick what the role keeps; the editor replaces the wildcard with the ticked actions. */
function KeepActions({ rows, keep, setKeep, extra, setExtra, usage }) {
  const [adding, setAdding] = useState({});
  const add = (r) => {
    const key = `${r.statement}|${r.service}`;
    const raw = String(adding[key] ?? '').trim();
    const action = raw.includes(':') || r.service === '*' ? raw : `${r.service}:${raw}`;
    if (!ACTION_NAME.test(action)) return;
    setExtra({ ...extra, [key]: [...(extra[key] ?? []), action] });
    setKeep({ ...keep, [`${r.statement}|${action}`]: true });
    setAdding({ ...adding, [key]: '' });
  };
  return (
    <div className="flex flex-col gap-3">
      {rows.map((r) => {
        const key = `${r.statement}|${r.service}`;
        const all = [...r.options, ...(extra[key] ?? [])];
        return (
          <div key={key} className="rounded-[var(--radius-control)] border border-line px-3 py-2.5">
            <p className="flex flex-wrap items-center gap-2 text-[12.5px]">
              <b className="font-semibold text-ink">Statement {r.statement + 1}</b>
              {r.today.map((a) => (
                <Chip key={a} tone={a.includes('*') ? 'red' : ''}>
                  {a}
                </Chip>
              ))}
              {r.used === false && <Tag size="sm">Not used{usage ? ` in ${usage.days} days` : ''}</Tag>}
            </p>
            <div className="mt-1.5 grid gap-x-4 sm:grid-cols-2">
              {all.length === 0 && <span className="px-1.5 py-1 text-[12px] text-ink-3">Nothing to tick. Add the actions the role needs.</span>}
              {all.map((a) => (
                <label key={a} className="flex cursor-pointer items-start gap-2 rounded-md px-1.5 py-1 text-[12.5px] hover:bg-surface-2">
                  <input type="checkbox" className="mt-0.5 size-4 shrink-0 accent-[var(--t-brand)]" checked={Boolean(keep[`${r.statement}|${a}`])} onChange={(e) => setKeep({ ...keep, [`${r.statement}|${a}`]: e.target.checked })} />
                  <span className="min-w-0 break-all">
                    <span className="font-mono">{a}</span>
                    {usage?.used.has(a) && <span className="ml-1.5 text-[11px] font-medium text-low">used</span>}
                    {!isRead(a) && <span className="ml-1.5 text-[11px] text-ink-3">changes data</span>}
                  </span>
                </label>
              ))}
            </div>
            <form
              className="mt-1.5 grid grid-cols-[minmax(0,1fr)_auto] gap-1.5 sm:max-w-md"
              onSubmit={(e) => {
                e.preventDefault();
                add(r);
              }}
            >
              <Input
                size="sm"
                className="font-mono text-[12px]"
                placeholder={r.service === '*' ? 's3:GetObject' : `${r.service}:ActionName`}
                value={adding[key] ?? ''}
                onChange={(e) => setAdding({ ...adding, [key]: e.target.value })}
                aria-label={`Add an action to statement ${r.statement + 1}`}
                list={`pe-sugg-${key}`}
                autoComplete="off"
              />
              <datalist id={`pe-sugg-${key}`}>
                {suggestions(r.service, usage)
                  .filter((a) => !all.includes(a))
                  .map((a) => (
                    <option key={a} value={a} />
                  ))}
              </datalist>
              <Button size="sm" type="submit" icon={Plus}>
                Add action
              </Button>
            </form>
          </div>
        );
      })}
    </div>
  );
}

/* Task "Limit resources": the user types only the name; the template has the rest of the ARN. */
function LimitResources({ doc, red, limits, setLimits, free, setFree, account, region }) {
  const keys = [...red];
  if (!keys.length) return <p className="text-[12.5px] text-ink-3">No action of this policy is on every resource.</p>;
  return (
    <div className="flex flex-col gap-4">
      {keys.map((key) => {
        const action = key.slice(key.indexOf('|') + 1);
        const tpl = free[key] ? null : arnTemplate(action, account, region);
        const values = limits[key]?.length ? limits[key] : [''];
        const set = (j, v) => setLimits({ ...limits, [key]: values.map((x, k) => (k === j ? v : x)) });
        return (
          <fieldset key={key} className="flex flex-col gap-1.5">
            <legend className="mb-1 text-[13px] font-semibold text-ink">
              Which resources may <code className="font-mono text-critical">{action}</code> use?
              {statements(doc).length > 1 && <span className="ml-1.5 text-[12px] font-normal text-ink-3">(statement {Number(key.split('|')[0]) + 1})</span>}
            </legend>
            {values.map((v, j) => (
              <div key={j} className="flex items-center gap-1.5">
                <div className="flex min-w-0 flex-1 items-center rounded-[var(--radius-control)] border border-line bg-surface focus-within:border-brand focus-within:ring-2 focus-within:ring-brand/15">
                  {tpl && <span className="shrink-0 truncate py-1.5 pl-2.5 font-mono text-[12px] text-ink-3" title={tpl.before}>{tpl.before}</span>}
                  <input
                    className="min-w-[6rem] flex-1 bg-transparent px-1 py-1.5 font-mono text-[12.5px] text-ink outline-none"
                    placeholder={tpl ? tpl.name : `arn:aws:${action.split(':')[0]}:<region>:${account || '<account>'}:<resource>`}
                    value={v}
                    onChange={(e) => set(j, e.target.value)}
                    aria-label={`Resource ${j + 1} for ${action}`}
                  />
                  {tpl?.after && <span className="shrink-0 py-1.5 pr-2.5 font-mono text-[12px] text-ink-3">{tpl.after}</span>}
                </div>
                {values.length > 1 && (
                  <Button size="sm" variant="ghost" icon={X} aria-label="Remove this resource" onClick={() => setLimits({ ...limits, [key]: values.filter((_, k) => k !== j) })} />
                )}
              </div>
            ))}
            <span className="flex flex-wrap gap-2">
              <Button size="sm" variant="ghost" icon={Plus} onClick={() => setLimits({ ...limits, [key]: [...values, ''] })}>
                Add another
              </Button>
              {arnTemplate(action, account, region) && (
                <Button size="sm" variant="ghost" onClick={() => setFree({ ...free, [key]: !free[key] })}>
                  {free[key] ? 'Use the template' : 'Write the full ARN'}
                </Button>
              )}
            </span>
            {tpl && !region && /:\*:/.test(tpl.before) && <p className="text-[11.5px] text-ink-3">The region is not known, so the ARN matches every region.</p>}
          </fieldset>
        );
      })}
    </div>
  );
}

/* Task "Write statements": the new policy is empty, so the user writes it card by card. */
function WriteStatements({ drafts, setDrafts }) {
  const [adding, setAdding] = useState({});
  const set = (i, patch) => setDrafts(drafts.map((d, j) => (j === i ? { ...d, ...patch } : d)));
  return (
    <div className="flex flex-col gap-3">
      {drafts.map((d, i) => (
        <div key={i} className="flex flex-col gap-2 rounded-[var(--radius-control)] border border-line px-3 py-2.5">
          <p className="flex items-center justify-between text-[12.5px] font-semibold text-ink">
            Statement {i + 1}
            {drafts.length > 1 && <Button size="sm" variant="ghost" icon={X} aria-label={`Remove statement ${i + 1}`} onClick={() => setDrafts(drafts.filter((_, j) => j !== i))} />}
          </p>
          <span className="flex flex-wrap gap-1">
            {d.actions.map((a) => (
              <button key={a} type="button" onClick={() => set(i, { actions: d.actions.filter((x) => x !== a) })} title="Remove">
                <Chip>{a} ×</Chip>
              </button>
            ))}
          </span>
          <form
            className="grid grid-cols-[minmax(0,1fr)_auto] gap-1.5 sm:max-w-md"
            onSubmit={(e) => {
              e.preventDefault();
              const a = String(adding[i] ?? '').trim();
              if (!ACTION_NAME.test(a) || d.actions.includes(a)) return;
              set(i, { actions: [...d.actions, a] });
              setAdding({ ...adding, [i]: '' });
            }}
          >
            <Input size="sm" className="font-mono text-[12px]" placeholder="iam:GetRole" value={adding[i] ?? ''} onChange={(e) => setAdding({ ...adding, [i]: e.target.value })} aria-label={`Add an action to statement ${i + 1}`} list="pe-sugg-all" autoComplete="off" />
            <Button size="sm" type="submit" icon={Plus}>
              Add action
            </Button>
          </form>
          <Field label="Resources, one per line" htmlFor={`pe-res-${i}`}>
            <Textarea id={`pe-res-${i}`} rows={2} className="font-mono text-[12px]" value={d.resources} onChange={(e) => set(i, { resources: e.target.value })} />
          </Field>
        </div>
      ))}
      <datalist id="pe-sugg-all">
        {suggestions('*').map((a) => (
          <option key={a} value={a} />
        ))}
      </datalist>
      <Button size="sm" variant="ghost" icon={Plus} className="self-start" onClick={() => setDrafts([...drafts, { actions: [], resources: '*' }])}>
        Add a statement
      </Button>
    </div>
  );
}

/* Step 5: Before / After, statement by statement, with what moved marked. */
function BeforeAfter({ before, after }) {
  const was = placed(before);
  const now = placed(after);
  const side = (doc, other, mark, title) => (
    <div className="flex min-w-0 flex-col gap-2">
      <SectionLabel>{title}</SectionLabel>
      {statements(doc).map((s, i) => {
        const marks = new Map(arr(s?.Action).map((a) => [String(a), s?.Effect === 'Allow' && !other.has(`${a}@${JSON.stringify(s.Resource ?? null)}`) ? mark : '']));
        const isNew = mark === 'added' && [...marks.values()].every((m) => m === 'added');
        return <StatementCard key={i} s={s} i={i} marks={marks} label={`Statement ${i + 1}${isNew ? ' (new)' : ''}`} />;
      })}
      {!statements(doc).length && <p className="text-[12.5px] text-ink-3">No statement.</p>}
    </div>
  );
  return <div className="grid gap-4 lg:grid-cols-2">{before ? side(before, now, 'removed', 'Before') : null}{side(after, was, 'added', before ? 'After' : 'The new policy')}</div>;
}

function CheckLine({ ok, warn, children }) {
  const Icon = ok ? CheckCircle2 : warn ? TriangleAlert : XCircle;
  return (
    <li className="flex gap-2 text-[12.5px]">
      <Icon aria-hidden="true" className={cn('mt-0.5 size-3.5 shrink-0', ok ? 'text-low' : warn ? 'text-medium' : 'text-critical')} />
      <span className={ok ? 'text-ink-2' : 'text-ink'}>{children}</span>
    </li>
  );
}

/**
 * The guided policy editor (§5.5) for scope_policy, remove_statement and
 * replace_managed_policy. The user answers one question; the editor builds
 * proposed_document from today's policy and changes only that part.
 * `c` is the plan's classification (classify), `finding` the finding's fix data.
 */
export function PolicyEditor({ plan, c, finding, userParams, admin, busy, onSend, onGuided }) {
  const before = plan.beforeState?.document ?? null;
  const afterDoc = plan.afterState?.document ?? null;
  const ruleId = finding?.rule_id || plan.ruleIds?.[0] || '';
  const flagged = useMemo(() => flaggedActions(finding?.description), [finding?.description]);
  const usage = useMemo(() => (c.noUsage ? null : usageOf(plan)), [plan, c.noUsage]);
  const managed = plan.actionType === 'replace_managed_policy' || plan.beforeState?.policy_kind === 'managed';
  const base = useMemo(() => {
    if (c.step === 'review') return userParams.proposed_document ?? afterDoc ?? before;
    return (c.from === 'after' ? (afterDoc ?? before) : (before ?? afterDoc)) ?? { Version: '2012-10-17', Statement: [] };
  }, [c.step, c.from, userParams.proposed_document, afterDoc, before]);
  const task = c.task ?? policyTask(base, ruleId, flagged);
  const role = plan.beforeState?.role_arn || plan.afterState?.role_arn || plan.targetArn;

  const [step, setStep] = useState(c.step === 'which' || c.step === 'statement' ? c.step : c.step === 'review' ? 'review' : 'edit');
  /* step 1 */
  const [which, setWhich] = useState(() => (c.managedOnly || (userParams.policy_arn && !userParams.policy_name) ? 'managed' : 'inline'));
  const [policyName, setPolicyName] = useState(userParams.policy_name ?? (plan.params?.policy_hint && typeof plan.params.policy_hint === 'string' ? plan.params.policy_hint : ''));
  const [policyArn, setPolicyArn] = useState(userParams.policy_arn ?? '');
  const [whichError, setWhichError] = useState('');
  /* step 3 */
  const [back, setBack] = useState([]);
  const doc = useMemo(() => (back.length ? addActions(base, back, before ?? base) : base), [base, back, before]);
  const rows = useMemo(() => policyRows(doc, usage), [doc, usage]);
  const [keepEdits, setKeepEdits] = useState({});
  const keep = useMemo(() => ({ ...defaultKeep(rows, usage), ...keepEdits }), [rows, usage, keepEdits]);
  const [extra, setExtra] = useState({});
  const red = useMemo(() => redActions(doc, task, flagged), [doc, task, flagged]);
  const [limits, setLimits] = useState({});
  const [free, setFree] = useState({});
  const [drafts, setDrafts] = useState([{ actions: [], resources: '*' }]);
  const [pick, setPick] = useState(-1);
  /* step 5 */
  const [showJson, setShowJson] = useState(false);
  const [jsonText, setJsonText] = useState(null);
  const [confirmed, setConfirmed] = useState(false);

  const built = useMemo(() => {
    if (task === 'write') {
      return {
        Version: '2012-10-17',
        Statement: drafts
          .filter((d) => d.actions.length)
          .map((d) => {
            const res = String(d.resources).split(/[\n,]+/).map((x) => x.trim()).filter(Boolean);
            return { Effect: 'Allow', Action: d.actions.length === 1 ? d.actions[0] : d.actions, Resource: res.length === 1 ? res[0] : res.length ? res : '*' };
          }),
      };
    }
    if (task === 'limit') {
      const filled = {};
      for (const [key, values] of Object.entries(limits)) {
        const action = key.slice(key.indexOf('|') + 1);
        filled[key] = values.map((v) => fillArn(free[key] ? null : arnTemplate(action, plan.accountId, plan.region || plan.params?.region), v)).filter(Boolean);
      }
      return limitResources(doc, filled);
    }
    return buildPolicy(doc, rows, keep, extra);
  }, [task, drafts, limits, free, doc, rows, keep, extra, plan.accountId, plan.region, plan.params?.region]);

  let jsonError = '';
  let edited = null;
  if (jsonText !== null) {
    try {
      edited = JSON.parse(jsonText);
      if (!edited || typeof edited !== 'object' || Array.isArray(edited)) {
        jsonError = 'The policy must be a JSON object.';
        edited = null;
      }
    } catch (e) {
      jsonError = `The JSON cannot be read: ${e.message}`;
    }
  }
  const finalDoc = edited ?? built;
  const limitFlagged = task === 'limit' ? (flagged.length ? flagged : [...redActions(base, 'limit', [])].map((k) => k.slice(k.indexOf('|') + 1))) : [];
  const checks = policyChecks(before, finalDoc, { kind: managed ? 'managed' : 'inline', task: task === 'write' ? '' : task, flagged: limitFlagged, ruleId });
  if (jsonError) checks.errors.unshift(jsonError);
  const blocked = checks.errors.length > 0 || (checks.warnings.length > 0 && !confirmed);

  if (step === 'which') {
    const submit = () => {
      const v = which === 'inline' ? policyName.trim() : policyArn.trim();
      if (!v) return setWhichError(which === 'inline' ? 'Enter the name of the inline policy.' : 'Enter the ARN of the managed policy.');
      if (which === 'managed' && !/^arn:aws[\w-]*:iam::(\d{12}|aws):policy\/\S+$/.test(v)) return setWhichError('A managed policy ARN looks like arn:aws:iam::123456789012:policy/name.');
      setWhichError('');
      onSend(which === 'inline' ? { policy_name: v, policy_arn: undefined } : { policy_arn: v, policy_name: undefined });
    };
    return (
      <form
        className="flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        {!c.retry && !c.managedOnly && <p className="text-[12.5px] text-ink-2">The fix looks for wildcard actions by itself. For this finding, name the policy.</p>}
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1.5 text-[13px] font-semibold text-ink">Which policy is this about?</legend>
          {!c.managedOnly && (
            <label className="grid items-center gap-2 text-[12.5px] sm:grid-cols-[9rem_minmax(0,1fr)]">
              <span className="flex items-center gap-2">
                <input type="radio" name="pe-which" className="size-4 accent-[var(--t-brand)]" checked={which === 'inline'} onChange={() => setWhich('inline')} />
                Inline policy
              </span>
              <Input className="font-mono text-[12.5px]" placeholder="Name, e.g. test-escalation" value={policyName} onFocus={() => setWhich('inline')} onChange={(e) => setPolicyName(e.target.value)} aria-label="Inline policy name" />
            </label>
          )}
          <label className="grid items-center gap-2 text-[12.5px] sm:grid-cols-[9rem_minmax(0,1fr)]">
            <span className="flex items-center gap-2">
              <input type="radio" name="pe-which" className="size-4 accent-[var(--t-brand)]" checked={which === 'managed'} onChange={() => setWhich('managed')} />
              Managed policy
            </span>
            <Input className="font-mono text-[12.5px]" placeholder="arn:aws:iam::…:policy/…" value={policyArn} onFocus={() => setWhich('managed')} onChange={(e) => setPolicyArn(e.target.value)} aria-label="Managed policy ARN" />
          </label>
        </fieldset>
        <p className="text-[12px] text-ink-3">
          Find it in the AWS console: IAM &gt; Roles &gt; {targetLabel(role)} &gt; Permissions.
        </p>
        {whichError && <p className="text-[12.5px] font-medium text-critical">{whichError}</p>}
        <div className="flex flex-wrap items-center gap-2 border-t border-line pt-4">
          <Button type="submit" variant="primary" iconRight={ArrowRight} loading={busy}>
            Continue
          </Button>
          <Button variant="ghost" icon={Hand} onClick={onGuided} disabled={busy}>
            Do it by hand instead
          </Button>
        </div>
      </form>
    );
  }

  const header = (
    <p className="text-[12.5px] text-ink-3">
      Policy <b className="font-mono font-medium text-ink-2">{plan.beforeState?.policy_ref || userParams.policy_name || userParams.policy_arn || plan.params?.policy_name || 'the new policy'}</b>
      {plan.beforeState?.policy_kind ? ` (${plan.beforeState.policy_kind})` : managed ? ' (managed)' : ''} on role <b className="font-mono font-medium text-ink-2">{targetLabel(role)}</b>
    </p>
  );

  if (step === 'statement') {
    return (
      <div className="flex flex-col gap-3">
        {header}
        <p className="text-[13px] font-semibold text-ink">Which statement should go?</p>
        {statements(before).map((s, i) => (
          <StatementCard key={i} s={s} i={i} selectable selected={pick === i} onSelect={() => setPick(i)} />
        ))}
        <div className="flex flex-wrap items-center gap-2 border-t border-line pt-4">
          <Button variant="primary" icon={Wand2} loading={busy} disabled={pick < 0} onClick={() => onSend({ statement_index: pick, statement_sid: undefined, proposed_document: undefined })}>
            Make the fix plan
          </Button>
          <Button variant="ghost" icon={Hand} onClick={onGuided} disabled={busy}>
            Do it by hand instead
          </Button>
        </div>
      </div>
    );
  }

  if (step === 'edit') {
    const lost = (c.addBack ?? []).filter((a) => !back.includes(a));
    return (
      <div className="flex flex-col gap-4">
        {header}
        {task !== 'write' && (
          <div className="flex flex-col gap-2">
            {statements(doc).map((s, i) => (
              <StatementCard key={i} s={s} i={i} red={red} />
            ))}
          </div>
        )}
        {task === 'limit' && red.size > 0 && (
          <p className="flex gap-2 text-[12.5px] text-critical">
            <TriangleAlert aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" />
            {ruleId ? `${ruleId}: ` : ''}
            {[...red].map((k) => k.slice(k.indexOf('|') + 1)).join(', ')} can be used on every resource.
          </p>
        )}
        {lost.length > 0 && (
          <div className="flex flex-col gap-1.5">
            <SectionLabel>Used in the last days: add these back</SectionLabel>
            <span className="flex flex-wrap gap-1.5">
              {lost.map((a) => (
                <Button key={a} size="sm" variant="secondary" icon={Plus} onClick={() => setBack([...back, a])}>
                  <span className="font-mono">{a}</span>
                </Button>
              ))}
            </span>
          </div>
        )}
        <div className="border-t border-line pt-4">
          {task === 'keep' && (
            <>
              <p className="mb-2 text-[13px] font-semibold text-ink">Which actions should the role keep?</p>
              {c.noUsage && <p className="mb-2 text-[12.5px] text-ink-3">AWS usage data is not available, so choose by hand.</p>}
              <KeepActions rows={rows} keep={keep} setKeep={(k) => setKeepEdits({ ...keepEdits, ...k })} extra={extra} setExtra={setExtra} usage={usage} />
              <p className="mt-2 text-[12px] text-ink-3">{usage ? `Ticked: what AWS saw the role use in the last ${usage.days} days.` : 'Ask the app owner which actions the app really uses.'} Resources and conditions stay as they are.</p>
            </>
          )}
          {task === 'limit' && <LimitResources doc={doc} red={red} limits={limits} setLimits={setLimits} free={free} setFree={setFree} account={plan.accountId} region={plan.region || plan.params?.region || ''} />}
          {task === 'write' && (
            <>
              <p className="mb-2 text-[13px] font-semibold text-ink">Add the actions the role needs.</p>
              <WriteStatements drafts={drafts} setDrafts={setDrafts} />
            </>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2 border-t border-line pt-4">
          <Button variant="primary" iconRight={ArrowRight} onClick={() => setStep('review')}>
            Review
          </Button>
          <Button variant="ghost" icon={Hand} onClick={onGuided} disabled={busy}>
            Do it by hand instead
          </Button>
        </div>
      </div>
    );
  }

  /* step 5: review */
  const passed = [
    !checks.errors.some((e) => /^Statement \d+ has no|not an object/.test(e)) && 'Every statement has Effect, Action and Resource',
    !checks.errors.some((e) => /not an ARN|Fill in/.test(e)) && 'All resources are valid ARNs',
    checks.fixed && `${ruleId || 'The finding'} is fixed: ${task === 'limit' ? 'no write action left on every resource' : 'no wildcard action left'}`,
    before && !checks.warnings.some((w) => /added|gone|loses/.test(w)) && 'No new permissions added, nothing removed',
  ].filter(Boolean);
  return (
    <div className="flex flex-col gap-4">
      {header}
      <BeforeAfter before={before} after={finalDoc} />
      <ul className="flex flex-col gap-1.5 rounded-[var(--radius-control)] border border-line bg-surface-2 px-3 py-2.5">
        {passed.map((t) => (
          <CheckLine key={t} ok>
            {t}
          </CheckLine>
        ))}
        {checks.errors.map((t) => (
          <CheckLine key={t}>{t}</CheckLine>
        ))}
        {checks.warnings.map((t) => (
          <CheckLine key={t} warn>
            {t}
          </CheckLine>
        ))}
      </ul>
      {checks.warnings.length > 0 && !checks.errors.length && (
        <label className="flex cursor-pointer items-start gap-2 text-[12.5px] text-ink">
          <input type="checkbox" className="mt-0.5 size-4 shrink-0 accent-[var(--t-brand)]" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />I read the warnings and want this change.
        </label>
      )}
      <span className="flex flex-wrap gap-2">
        <Button size="sm" variant="ghost" icon={Eye} onClick={() => setShowJson((v) => !v)}>
          {showJson ? 'Hide JSON' : 'View JSON'}
        </Button>
        {admin && jsonText === null && (
          <Button
            size="sm"
            variant="ghost"
            icon={Braces}
            onClick={() => {
              setJsonText(JSON.stringify(built, null, 2));
              setConfirmed(false);
            }}
          >
            Edit JSON
          </Button>
        )}
        {admin && jsonText !== null && (
          <Button size="sm" variant="ghost" onClick={() => setJsonText(null)}>
            Drop my JSON edits
          </Button>
        )}
      </span>
      {jsonText !== null ? (
        <Textarea
          rows={14}
          className="font-mono text-[12px]"
          value={jsonText}
          onChange={(e) => {
            setJsonText(e.target.value);
            setConfirmed(false);
          }}
          aria-label="Policy JSON (admins)"
        />
      ) : (
        showJson && <CodeBlock code={finalDoc} label="proposed_document (read-only)" />
      )}
      <div className="flex flex-wrap items-center gap-2 border-t border-line pt-4">
        <Button variant="primary" icon={Wand2} loading={busy} disabled={blocked} onClick={() => onSend({ proposed_document: finalDoc })}>
          Make the fix plan
        </Button>
        <Button variant="ghost" icon={ArrowLeft} onClick={() => setStep('edit')} disabled={busy}>
          Back
        </Button>
        <Button variant="ghost" icon={Hand} onClick={onGuided} disabled={busy}>
          Do it by hand instead
        </Button>
      </div>
    </div>
  );
}
