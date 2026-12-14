import { useMemo, useState } from 'react';
import { Braces, Hand, Plus, TriangleAlert, Wand2 } from 'lucide-react';
import { Button } from '../../ui/Button';
import { Field, Input, Textarea } from '../../ui/Field';
import { Panel, PanelHeader, SectionLabel } from '../../ui/Panel';
import { Tag } from '../../ui/Tag';
import { cn } from '../../ui/cn';
import { ACTION_NAME, accountOf, asksOf, buildPolicy, defaultKeep, isRead, policyRows, principalsOf, suggestions, usageOf } from './oneClick';

const ARN = /^arn:aws[\w-]*:[\w-]*:[\w-]*:\d{12}:\S+$/;
const FIELD_LABEL = {
  policy_arn: 'Policy ARN',
  version_id: 'Policy version (for example v3)',
  bucket: 'S3 bucket name',
  instance_id: 'EC2 instance id',
  snapshot_id: 'Snapshot ARN or name',
  target_arn: 'Resource ARN',
  actions: 'Actions, comma separated',
  hop_limit: 'Hop limit',
};

function Check({ checked, onChange, children, tone }) {
  return (
    <label className="flex cursor-pointer items-start gap-2 rounded-md px-1.5 py-1 text-[12.5px] hover:bg-surface-2">
      <input type="checkbox" className="mt-0.5 size-4 shrink-0 accent-[var(--t-brand)]" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span className={cn('min-w-0 break-all', tone)}>{children}</span>
    </label>
  );
}

/* ── Policy editor: keep only the actions the app uses ─────────────────── */

function PolicyEditor({ doc, usage, state, onChange }) {
  const rows = useMemo(() => policyRows(doc, usage), [doc, usage]);
  const [adding, setAdding] = useState({});
  const set = (patch) => onChange({ ...state, ...patch });
  const keep = state.keep;
  const add = (r) => {
    const key = `${r.statement}|${r.service}`;
    const raw = String(adding[key] ?? '').trim();
    const action = raw.includes(':') || r.service === '*' ? raw : `${r.service}:${raw}`;
    if (!ACTION_NAME.test(action)) return;
    set({ extra: { ...state.extra, [key]: [...(state.extra[key] ?? []), action] }, keep: { ...keep, [`${r.statement}|${action}`]: true } });
    setAdding({ ...adding, [key]: '' });
  };
  const generated = buildPolicy(doc, rows, keep, state.extra);
  const notUsed = usage ? `Not used in the last ${usage.days} days` : '';
  if (state.json !== null) {
    return (
      <div className="flex flex-col gap-2">
        <Textarea rows={14} className="font-mono text-[12px]" value={state.json} onChange={(e) => set({ json: e.target.value })} aria-label="New policy JSON" />
        <Button size="sm" variant="ghost" className="self-start" onClick={() => set({ json: null })}>
          Back to the checklist
        </Button>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-3">
      <div className="overflow-hidden rounded-[var(--radius-control)] border border-line">
        <div className="hidden grid-cols-[7rem_9rem_minmax(0,1fr)] gap-3 border-b border-line bg-surface-2 px-3 py-1.5 text-[11px] font-medium tracking-[0.06em] text-ink-3 uppercase sm:grid">
          <span>Service</span>
          <span>Today</span>
          <span>Keep</span>
        </div>
        {rows.map((r) => {
          const key = `${r.statement}|${r.service}`;
          const all = [...r.options, ...(state.extra[key] ?? [])];
          return (
            <div key={key} className="grid items-start gap-x-3 gap-y-1 border-b border-line px-3 py-2.5 last:border-b-0 sm:grid-cols-[7rem_9rem_minmax(0,1fr)]">
              <span className="flex flex-col items-start gap-1">
                <span className="text-[13px] font-semibold text-ink uppercase">{r.service === '*' ? 'Every service' : r.service}</span>
                {r.used === false && (
                  <span title={notUsed}>
                    <Tag size="sm" tone="neutral">
                      Not used
                    </Tag>
                  </span>
                )}
              </span>
              <span className="flex flex-wrap gap-1">
                {r.today.map((a) => (
                  <code key={a} className={cn('rounded bg-surface-3 px-1.5 py-0.5 font-mono text-[11.5px]', a.includes('*') ? 'text-critical' : 'text-ink-2')}>
                    {a}
                  </code>
                ))}
              </span>
              <div className="flex min-w-0 flex-col">
                {all.length === 0 && <span className="px-1.5 py-1 text-[12px] text-ink-3">Nothing kept. Add the actions the app needs.</span>}
                {all.map((a) => (
                  <Check key={a} checked={Boolean(keep[`${r.statement}|${a}`])} onChange={(v) => set({ keep: { ...keep, [`${r.statement}|${a}`]: v } })}>
                    <span className="font-mono">{a}</span>
                    {usage?.used.has(a) && <span className="ml-1.5 text-[11px] font-medium text-low">used</span>}
                    {!isRead(a) && <span className="ml-1.5 text-[11px] text-ink-3">changes data</span>}
                  </Check>
                ))}
                <form
                  className="mt-1 grid grid-cols-[minmax(0,1fr)_auto] gap-1.5"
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
                    aria-label={`Add an action for ${r.service}`}
                    list={`ni-sugg-${r.statement}-${r.service}`}
                    autoComplete="off"
                  />
                  <datalist id={`ni-sugg-${r.statement}-${r.service}`}>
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
            </div>
          );
        })}
      </div>
      <Button size="sm" variant="ghost" icon={Braces} className="self-start" onClick={() => set({ json: JSON.stringify(generated, null, 2) })}>
        Advanced: edit the JSON
      </Button>
    </div>
  );
}

/* ── Principals: who keeps access, or who loses it ─────────────────────── */

function PrincipalPicker({ principals, mode, accountId, state, onChange }) {
  const [draft, setDraft] = useState('');
  const [error, setError] = useState('');
  const list = [...principals, ...state.added.map((value) => ({ value, kind: 'AWS' }))];
  const toggle = (value, on) => onChange({ ...state, chosen: { ...state.chosen, [value]: on } });
  const addOne = () => {
    const v = draft.trim();
    if (!ARN.test(v) && !/^\d{12}$/.test(v)) return setError('Enter an ARN or a 12-digit account id.');
    setError('');
    setDraft('');
    onChange({ ...state, added: [...state.added, v], chosen: { ...state.chosen, [v]: true } });
  };
  return (
    <div className="flex flex-col gap-1">
      {list.length === 0 && <p className="text-[12.5px] text-ink-3">AWS shows no principal today.</p>}
      {list.map((p) => {
        const own = accountId && accountOf(p.value) === accountId;
        const outside = p.value === '*' || (!own && accountOf(p.value));
        return (
          <Check key={p.value} checked={Boolean(state.chosen[p.value])} onChange={(v) => toggle(p.value, v)}>
            <span className="font-mono">{p.value === '*' ? '* (anyone)' : p.value}</span>
            <span className="ml-1.5 inline-flex gap-1 align-middle">
              {p.kind !== 'AWS' && p.kind !== 'Anyone' && <Tag size="sm">{p.kind}</Tag>}
              {own && <Tag size="sm" tone="low">your account</Tag>}
              {outside && <Tag size="sm" tone={p.value === '*' ? 'critical' : 'medium'}>{p.value === '*' ? 'public' : 'another account'}</Tag>}
            </span>
          </Check>
        );
      })}
      <form
        className="mt-1 grid grid-cols-[minmax(0,1fr)_auto] gap-1.5"
        onSubmit={(e) => {
          e.preventDefault();
          addOne();
        }}
      >
        <Input
          size="sm"
          className="font-mono text-[12px]"
          placeholder={`arn:aws:iam::${accountId || '123456789012'}:role/app`}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          aria-label={mode === 'keep' ? 'Add a principal to keep' : 'Add a principal to remove'}
        />
        <Button size="sm" type="submit" icon={Plus}>
          Add
        </Button>
      </form>
      {error && <p className="text-[12px] text-critical">{error}</p>}
    </div>
  );
}

/* ── The panel ─────────────────────────────────────────────────────────── */

function initial(asks, plan) {
  const before = plan.beforeState ?? {};
  const v = {};
  for (const a of asks) {
    if (a.kind === 'policy') {
      const usage = usageOf(plan);
      v.policy = { keep: defaultKeep(policyRows(before.document, usage), usage), extra: {}, json: null };
    } else if (a.kind === 'keep') {
      const chosen = {};
      for (const p of principalsOf(before.trust_policy)) chosen[p.value] = p.kind === 'AWS' && accountOf(p.value) === plan.accountId;
      v.keep = { chosen, added: [], external_id: '', org_id: '', mfa: false };
    } else if (a.kind === 'remove') {
      const chosen = {};
      for (const p of principalsOf(before.policy)) chosen[p.value] = p.value === '*';
      for (const s of before.shares ?? []) chosen[String(s)] = false;
      v.remove = { chosen, added: [], all: false };
    } else if (a.kind === 'oidc') v.oidc = { sub: '', aud: 'sts.amazonaws.com' };
    else if (a.kind === 'delivery') v.delivery = { how: 'show_once', secret: '' };
    else if (a.kind === 'grant') v.grant = { id: '', grantee: '' };
    else if (a.kind === 'name') v.name = '';
    else if (a.kind === 'field') v[`field:${a.param}`] = '';
  }
  return v;
}

/** The form as `params`, or errors by ask kind. */
function toParams(asks, v) {
  const params = {};
  const errors = {};
  const picked = (s) => Object.entries(s.chosen).filter(([, on]) => on).map(([k]) => k);
  for (const a of asks) {
    if (a.kind === 'policy') {
      if (v.policy.json !== null) {
        try {
          params.proposed_document = JSON.parse(v.policy.json);
        } catch {
          errors.policy = 'The JSON is not valid.';
        }
      } else params.proposed_document = null; // filled by the caller, which has the rows
    } else if (a.kind === 'keep') {
      const keep = picked(v.keep);
      if (keep.length) params.keep_principals = keep;
      if (v.keep.external_id.trim()) params.external_id = v.keep.external_id.trim();
      if (v.keep.org_id.trim()) {
        if (!/^o-[a-z0-9]{10,32}$/.test(v.keep.org_id.trim())) errors.keep = 'An Organization id looks like o-a1b2c3d4e5.';
        else params.org_id = v.keep.org_id.trim();
      }
      if (v.keep.mfa) params.require_mfa = true;
      if (!keep.length && !params.org_id && !errors.keep) errors.keep = 'Keep at least one principal, or name an Organization.';
    } else if (a.kind === 'remove') {
      if (v.remove.all) params.remove_all_accounts = true;
      else {
        const rm = picked(v.remove);
        if (!rm.length) errors.remove = 'Tick at least one principal to remove.';
        else params.remove_principals = rm;
      }
    } else if (a.kind === 'oidc') {
      if (!v.oidc.sub.trim()) errors.oidc = 'The subject is needed. Ask the app owner which one the workload uses.';
      else {
        params.oidc_sub = v.oidc.sub.trim();
        params.oidc_aud = v.oidc.aud.trim() || 'sts.amazonaws.com';
        params.oidc_pin = true;
      }
    } else if (a.kind === 'delivery') {
      if (v.delivery.how === 'show_once') params.show_once = true;
      else if (!ARN.test(v.delivery.secret.trim())) errors.delivery = 'Enter the ARN of a Secrets Manager secret.';
      else params.delivery_secret_arn = v.delivery.secret.trim();
    } else if (a.kind === 'grant') {
      if (v.grant.id) params.grant_id = v.grant.id;
      else if (v.grant.grantee.trim()) params.grantee_principal = v.grant.grantee.trim();
      else errors.grant = 'Choose a grant, or enter the grantee.';
    } else if (a.kind === 'name') {
      if (!v.name.trim()) errors.name = 'Enter a policy name.';
      else params.new_policy_name = v.name.trim();
    } else if (a.kind === 'field') {
      const val = String(v[`field:${a.param}`] ?? '').trim();
      if (!val) errors[`field:${a.param}`] = 'This value is needed.';
      else if (a.param === 'actions') params.actions = val.split(/[\s,]+/).filter(Boolean);
      else if (a.param === 'hop_limit') params.hop_limit = Number(val) || 2;
      else params[a.param] = val;
    }
  }
  return { params, errors };
}

/**
 * Step B of the flow: the plan is blocked by a pre-check. Shows why, what AWS
 * has today, and a picker for each value; Submit makes a new plan with the
 * values (the backend replaces this DRAFT).
 */
export function NeedsInput({ plan, busy, onSubmit, onGuided }) {
  const asks = useMemo(() => asksOf(plan), [plan]);
  const [v, setV] = useState(() => initial(asks, plan));
  const [errors, setErrors] = useState({});
  const before = plan.beforeState ?? {};
  const fixable = asks.filter((a) => a.kind !== 'none');
  const noHistory = asks.some((a) => a.kind === 'policy') && /usage|used none/i.test(asks.find((a) => a.kind === 'policy').detail);
  const usage = useMemo(() => usageOf(plan), [plan]);

  const submit = () => {
    const { params, errors: errs } = toParams(fixable, v);
    if (params.proposed_document === null) {
      const rows = policyRows(before.document, usage);
      params.proposed_document = buildPolicy(before.document, rows, v.policy.keep, v.policy.extra);
      if (!params.proposed_document.Statement.length) errs.policy = 'Keep at least one action: AWS does not accept an empty policy.';
    }
    setErrors(errs);
    if (!Object.keys(errs).length) onSubmit(params);
  };

  return (
    <Panel prominence="lead" className="border-medium/40">
      <PanelHeader
        title="Needs your input"
        icon={TriangleAlert}
        subtitle={fixable.length ? 'The plan cannot run until you choose these values. Nothing has changed in AWS.' : 'A value cannot fix this. Use the guided steps instead.'}
      />
      <div className="mt-4 flex flex-col gap-5">
        {asks.map((a) => (
          <section key={`${a.kind}:${a.param ?? a.check}`} className="flex flex-col gap-2">
            <p className="flex gap-2 rounded-[var(--radius-control)] border border-medium/30 bg-medium-soft px-3 py-2 text-[12.5px] text-ink-2">
              <TriangleAlert aria-hidden="true" className="mt-0.5 size-3.5 shrink-0 text-medium" />
              <span>
                <b className="font-semibold text-ink">{a.check}: </b>
                {a.kind === 'policy' && noHistory && !usage ? 'This role has no usage history, so we cannot tell which permissions it needs. Choose what to keep.' : a.detail}
              </span>
            </p>

            {a.kind === 'policy' && (
              <>
                <p className="text-[12.5px] text-ink-3">
                  Policy <b className="font-mono font-medium text-ink-2">{before.policy_ref || 'unnamed'}</b>
                  {before.policy_kind ? ` (${before.policy_kind})` : ''}. Wildcards in red are what the finding is about.
                </p>
                <PolicyEditor doc={before.document} usage={usage} state={v.policy} onChange={(policy) => setV({ ...v, policy })} />
                <p className="text-[12px] text-ink-3">
                  {usage
                    ? `Ticked: what AWS saw it use in the last ${usage.days} days. Resources and conditions stay as they are.`
                    : 'Ask the app owner which actions the app really uses. Resources and conditions stay as they are.'}
                </p>
              </>
            )}

            {a.kind === 'keep' && (
              <>
                <SectionLabel>Who may assume the role (ticked ones stay)</SectionLabel>
                <PrincipalPicker principals={principalsOf(before.trust_policy).filter((p) => p.kind === 'AWS' || p.kind === 'Anyone')} mode="keep" accountId={plan.accountId} state={v.keep} onChange={(keep) => setV({ ...v, keep })} />
                <details className="text-[12.5px]">
                  <summary className="cursor-pointer font-medium text-brand">More options: ExternalId, Organization, MFA</summary>
                  <div className="mt-2 grid gap-3 sm:grid-cols-2">
                    <Field label="ExternalId (for a vendor)" htmlFor="ni-ext">
                      <Input id="ni-ext" value={v.keep.external_id} onChange={(e) => setV({ ...v, keep: { ...v.keep, external_id: e.target.value } })} />
                    </Field>
                    <Field label="AWS Organization id" htmlFor="ni-org">
                      <Input id="ni-org" placeholder="o-xxxxxxxxxx" value={v.keep.org_id} onChange={(e) => setV({ ...v, keep: { ...v.keep, org_id: e.target.value } })} />
                    </Field>
                  </div>
                  <Check checked={v.keep.mfa} onChange={(mfa) => setV({ ...v, keep: { ...v.keep, mfa } })}>
                    Require MFA to assume the role
                  </Check>
                </details>
              </>
            )}

            {a.kind === 'remove' && (
              <>
                <SectionLabel>Who loses access (ticked ones are removed)</SectionLabel>
                <PrincipalPicker
                  principals={[...principalsOf(before.policy), ...(before.shares ?? []).map((s) => ({ value: String(s), kind: 'AWS' }))]}
                  mode="remove"
                  accountId={plan.accountId}
                  state={v.remove}
                  onChange={(remove) => setV({ ...v, remove })}
                />
                {/remove_all_accounts/.test(a.detail) && (
                  <Check checked={v.remove.all} onChange={(all) => setV({ ...v, remove: { ...v.remove, all } })}>
                    Stop sharing with every account
                  </Check>
                )}
              </>
            )}

            {a.kind === 'oidc' && (
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Subject the workload uses" htmlFor="ni-sub" hint="For example repo:my-org/my-repo:ref:refs/heads/main or system:serviceaccount:default:my-sa">
                  <Input id="ni-sub" className="font-mono text-[12.5px]" value={v.oidc.sub} onChange={(e) => setV({ ...v, oidc: { ...v.oidc, sub: e.target.value } })} />
                </Field>
                <Field label="Audience" htmlFor="ni-aud" hint="Usually sts.amazonaws.com">
                  <Input id="ni-aud" className="font-mono text-[12.5px]" value={v.oidc.aud} onChange={(e) => setV({ ...v, oidc: { ...v.oidc, aud: e.target.value } })} />
                </Field>
              </div>
            )}

            {a.kind === 'delivery' && (
              <div className="flex flex-col gap-1">
                <label className="flex items-start gap-2 text-[12.5px]">
                  <input type="radio" name="ni-delivery" className="mt-0.5 accent-[var(--t-brand)]" checked={v.delivery.how === 'show_once'} onChange={() => setV({ ...v, delivery: { ...v.delivery, how: 'show_once' } })} />
                  <span>
                    <b className="font-medium text-ink">Show me the new key once</b>
                    <span className="block text-ink-3">You copy it into the app yourself; it is not stored.</span>
                  </span>
                </label>
                <label className="flex items-start gap-2 text-[12.5px]">
                  <input type="radio" name="ni-delivery" className="mt-0.5 accent-[var(--t-brand)]" checked={v.delivery.how === 'secret'} onChange={() => setV({ ...v, delivery: { ...v.delivery, how: 'secret' } })} />
                  <span>
                    <b className="font-medium text-ink">Put it in a Secrets Manager secret</b>
                    <span className="block text-ink-3">The secret the app reads its key from.</span>
                  </span>
                </label>
                {v.delivery.how === 'secret' && (
                  <Input className="ml-6 font-mono text-[12.5px]" placeholder="arn:aws:secretsmanager:region:account:secret:name" value={v.delivery.secret} onChange={(e) => setV({ ...v, delivery: { ...v.delivery, secret: e.target.value } })} aria-label="Secret ARN" />
                )}
              </div>
            )}

            {a.kind === 'grant' && (
              <div className="flex flex-col gap-1">
                {(before.grants ?? []).map((g) => (
                  <label key={g.id} className="flex items-start gap-2 rounded-md px-1.5 py-1 text-[12.5px] hover:bg-surface-2">
                    <input type="radio" name="ni-grant" className="mt-0.5 accent-[var(--t-brand)]" checked={v.grant.id === g.id} onChange={() => setV({ ...v, grant: { id: g.id, grantee: '' } })} />
                    <span className="min-w-0 break-all">
                      <span className="font-mono">{g.grantee}</span>
                      <span className="block text-ink-3">{(g.operations ?? []).join(', ')}</span>
                    </span>
                  </label>
                ))}
                <Field label="Or the grantee (ARN, pattern or account id)" htmlFor="ni-grantee">
                  <Input id="ni-grantee" className="font-mono text-[12.5px]" value={v.grant.grantee} onChange={(e) => setV({ ...v, grant: { id: '', grantee: e.target.value } })} />
                </Field>
              </div>
            )}

            {a.kind === 'name' && (
              <Field label="Name for the new policy" htmlFor="ni-name">
                <Input id="ni-name" value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} />
              </Field>
            )}

            {a.kind === 'field' && (
              <Field label={FIELD_LABEL[a.param] ?? a.param} htmlFor={`ni-${a.param}`}>
                <Input id={`ni-${a.param}`} className="font-mono text-[12.5px]" value={v[`field:${a.param}`]} onChange={(e) => setV({ ...v, [`field:${a.param}`]: e.target.value })} />
              </Field>
            )}

            {errors[a.kind === 'field' ? `field:${a.param}` : a.kind] && <p className="text-[12.5px] font-medium text-critical">{errors[a.kind === 'field' ? `field:${a.param}` : a.kind]}</p>}
          </section>
        ))}
      </div>
      <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-line pt-4">
        {fixable.length > 0 && (
          <Button variant="primary" icon={Wand2} loading={busy} onClick={submit}>
            Make the fix plan
          </Button>
        )}
        <Button variant={fixable.length ? 'ghost' : 'primary'} icon={Hand} onClick={onGuided} disabled={busy}>
          Do it by hand instead
        </Button>
      </div>
    </Panel>
  );
}
