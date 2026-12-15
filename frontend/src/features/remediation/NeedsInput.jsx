import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRightLeft, Braces, CircleSlash, Hand, RefreshCw, Shuffle, TriangleAlert, Wand2 } from 'lucide-react';
import { Button } from '../../ui/Button';
import { Field, Input, Textarea } from '../../ui/Field';
import { Panel, PanelHeader, SectionLabel } from '../../ui/Panel';
import { Tag } from '../../ui/Tag';
import { cn } from '../../ui/cn';
import { fixName } from './meta';
import { ACTION_NAME, PARAM_KEYS, POLICY_FIXES, accountOf, checkParamsJson, classify, generateExternalId, mergeParams, principalsOf, statements } from './oneClick';
import { PolicyEditor } from './PolicyEditor';

const ARN = /^arn:aws[\w-]*:[\w-]*:[\w-]*:(\d{12})?:\S+$/;
const arr = (v) => (v === undefined || v === null ? [] : Array.isArray(v) ? v : [v]);

const FIELD = {
  policy_arn: { label: 'Managed policy ARN', placeholder: 'arn:aws:iam::123456789012:policy/name' },
  version_id: { label: 'Policy version id', placeholder: 'v3' },
  new_max_session: { label: 'Maximum session, in seconds', hint: '3600 (1 hour) to 43200 (12 hours)', min: 3600, max: 43200 },
  hop_limit: { label: 'Hop limit', hint: '1 to 64. Use 2 for EKS or Kubernetes nodes.', min: 1, max: 64 },
  bucket: { label: 'Bucket name' },
  target_arn: { label: 'Resource ARN' },
  instance_id: { label: 'Instance id', placeholder: 'i-0abc1234def567890' },
  snapshot_id: { label: 'Snapshot id or ARN' },
  image_id: { label: 'AMI id', placeholder: 'ami-0abc1234def567890' },
  new_policy_name: { label: 'Name of the new policy' },
};

/* §5.3: what to tell the user when no value can fix the plan. */
const C_TEXT = {
  already: { title: 'Nothing to fix: this is already done', text: 'The finding closes after the next scan.' },
  gone: { title: 'The resource no longer exists', text: 'The finding closes after the next scan.' },
  aws: { title: 'AWS does not allow this fix here', text: '' },
  first: { title: 'Something must be done first', text: '' },
  read: { title: 'AWS refused a read', text: '' },
  unknown: { title: 'A value cannot fix this', text: '' },
};

function Check({ checked, onChange, disabled, children }) {
  return (
    <label className={cn('flex items-start gap-2 rounded-md px-1.5 py-1 text-[12.5px]', disabled ? 'opacity-60' : 'cursor-pointer hover:bg-surface-2')}>
      <input type="checkbox" className="mt-0.5 size-4 shrink-0 accent-[var(--t-brand)]" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span className="min-w-0 break-all">{children}</span>
    </label>
  );
}

function Radio({ name, checked, onChange, title, text }) {
  return (
    <label className="flex cursor-pointer items-start gap-2 text-[12.5px]">
      <input type="radio" name={name} className="mt-0.5 size-4 shrink-0 accent-[var(--t-brand)]" checked={checked} onChange={onChange} />
      <span>
        <b className="font-medium text-ink">{title}</b>
        {text && <span className="block text-ink-3">{text}</span>}
      </span>
    </label>
  );
}

function PrincipalTags({ value, accountId }) {
  const own = accountId && accountOf(value) === accountId;
  const outside = value === '*' || (!own && accountOf(value));
  return (
    <span className="ml-1.5 inline-flex gap-1 align-middle">
      {own && <Tag size="sm" tone="low">your account</Tag>}
      {outside && <Tag size="sm" tone={value === '*' ? 'critical' : 'medium'}>{value === '*' ? 'anyone' : 'another account'}</Tag>}
    </span>
  );
}

/** The ExternalId a trust policy has today (sts:ExternalId in a condition). */
function currentExternalIds(doc) {
  const ids = [];
  for (const s of statements(doc)) for (const cond of Object.values(s?.Condition ?? {})) ids.push(...arr(cond?.['sts:ExternalId']).map(String));
  return ids;
}

/* ── One form per group A check (§5.1). Each returns { values } or { error }. ── */

function initialValues(c, plan, userParams, finding) {
  const before = plan.beforeState ?? {};
  switch (c.form) {
    case 'trust': {
      const keep = {};
      for (const p of principalsOf(before.trust_policy)) if (p.kind === 'AWS' || p.kind === 'Anyone') keep[p.value] = userParams.keep_principals ? userParams.keep_principals.includes(p.value) : true;
      return { keep, external_id: userParams.external_id ?? '', org_id: userParams.org_id ?? '', mfa: Boolean(userParams.require_mfa) };
    }
    case 'oidc':
      return { sub: userParams.oidc_sub ?? '', aud: userParams.oidc_aud ?? 'sts.amazonaws.com' };
    case 'key-policy':
      return { remove: Object.fromEntries(arr(userParams.remove_principals).map((p) => [p, true])), caller: userParams.add_conditions?.caller_account ?? '', via: userParams.add_conditions?.via_service ?? '' };
    case 'grant':
      return { text: userParams.grant_id ?? userParams.grantee_principal ?? '' };
    case 'secret-policy':
      return { mode: userParams.mode === 'delete' ? 'delete' : 'remove_principals', remove: Object.fromEntries(arr(userParams.remove_principals).map((p) => [p, true])) };
    case 'remove':
    case 'unshare':
      return { remove: Object.fromEntries(arr(userParams.remove_principals).map((p) => [p, true])), all: Boolean(userParams.remove_all_accounts) };
    case 'key-id':
      return { user: userParams.user_name ?? '', key: userParams.access_key_id ?? '' };
    case 'delivery':
      return { how: userParams.delivery_secret_arn ? 'secret' : 'show_once', secret: userParams.delivery_secret_arn ?? '' };
    case 'deny-actions':
      return { text: arr(userParams.actions).join(', ') };
    case 'field':
      return { value: String(userParams[c.key] ?? (c.key === 'target_arn' ? finding?.resource || '' : '')) };
    default:
      return {};
  }
}

function toValues(c, v, plan) {
  const before = plan.beforeState ?? {};
  const picked = (m) => Object.entries(m ?? {}).filter(([, on]) => on).map(([k]) => k);
  switch (c.form) {
    case 'trust': {
      const all = Object.keys(v.keep);
      const keep = picked(v.keep);
      const ext = v.external_id.trim();
      const org = v.org_id.trim();
      if (org && !/^o-[a-z0-9]{10,32}$/.test(org)) return { error: 'An AWS Organization id looks like o-a1b2c3d4e5.' };
      if (ext && ext.length < 16) return { error: 'Use at least 16 characters for the ExternalId (click Generate), or the finding stays open.' };
      if (ext && currentExternalIds(before.trust_policy).includes(ext)) return { error: 'This ExternalId is already in the trust policy: use a new one (click Generate).' };
      if (all.length && !keep.length && !org) return { error: 'Keep at least one principal, or add an Organization ID.' };
      const changed = keep.length < all.length || ext || org || v.mfa;
      if (!changed) return { error: 'Change at least one thing: untick a principal, or add an ExternalId, an Organization ID or MFA.' };
      return {
        values: {
          keep_principals: keep.length < all.length ? keep : undefined,
          external_id: ext || undefined,
          org_id: org || undefined,
          require_mfa: v.mfa || undefined,
        },
      };
    }
    case 'oidc':
      if (!v.sub.trim()) return { error: 'The subject is needed. Ask the app owner which one the workload uses.' };
      return { values: { oidc_sub: v.sub.trim(), oidc_aud: v.aud.trim() || 'sts.amazonaws.com', oidc_pin: true } };
    case 'key-policy': {
      const rm = picked(v.remove);
      const caller = v.caller.trim();
      const via = v.via.trim();
      if (caller && !/^\d{12}$/.test(caller)) return { error: 'The caller account is 12 digits.' };
      if (!rm.length && !caller && !via) return { error: 'Tick a principal to remove, or add a condition.' };
      const add = { ...(caller ? { caller_account: caller } : {}), ...(via ? { via_service: via } : {}) };
      return { values: { remove_principals: rm.length ? rm : undefined, add_conditions: Object.keys(add).length ? add : undefined } };
    }
    case 'grant': {
      const t = v.text.trim();
      if (!t) return { error: 'Enter the grantee or the grant id.' };
      return { values: /^[0-9a-f]{64}$/.test(t) ? { grant_id: t, grantee_principal: undefined } : { grantee_principal: t, grant_id: undefined } };
    }
    case 'secret-policy': {
      if (v.mode === 'delete') return { values: { mode: 'delete', remove_principals: undefined } };
      const rm = picked(v.remove);
      if (!rm.length) return { error: 'Tick at least one principal to remove, or delete the whole policy.' };
      return { values: { mode: 'remove_principals', remove_principals: rm } };
    }
    case 'remove': {
      const rm = picked(v.remove);
      if (!rm.length) return { error: 'Tick at least one principal to remove.' };
      return { values: { remove_principals: rm } };
    }
    case 'unshare': {
      if (v.all) return { values: { remove_all_accounts: true, remove_principals: undefined } };
      const rm = picked(v.remove);
      if (!rm.length) return { error: 'Tick at least one account, or stop sharing with every account.' };
      return { values: { remove_principals: rm, remove_all_accounts: undefined } };
    }
    case 'key-id':
      if (!v.user.trim()) return { error: 'Enter the IAM user name.' };
      if (!/^(AKIA|ASIA)[A-Z0-9]{12,}$/.test(v.key.trim())) return { error: 'An access key id starts with AKIA, for example AKIAIOSFODNN7EXAMPLE.' };
      return { values: { user_name: v.user.trim(), access_key_id: v.key.trim() } };
    case 'delivery':
      if (v.how === 'show_once') return { values: { show_once: true, delivery_secret_arn: undefined } };
      if (!/^arn:aws[\w-]*:secretsmanager:/.test(v.secret.trim())) return { error: 'Enter the ARN of a Secrets Manager secret.' };
      return { values: { delivery_secret_arn: v.secret.trim(), show_once: undefined } };
    case 'deny-actions': {
      const list = v.text.split(/[\s,]+/).filter(Boolean);
      const bad = list.find((a) => !ACTION_NAME.test(a));
      if (!list.length) return { error: 'Enter at least one IAM action, e.g. iam:CreatePolicyVersion.' };
      if (bad) return { error: `${bad} is not an action name like iam:CreatePolicyVersion.` };
      return { values: { actions: list } };
    }
    case 'field': {
      const t = v.value.trim();
      if (!t) return { error: 'This value is needed.' };
      if (c.type === 'number') {
        const n = Number(t);
        const f = FIELD[c.key] ?? {};
        if (!Number.isInteger(n)) return { error: 'Enter a whole number.' };
        if ((f.min !== undefined && n < f.min) || (f.max !== undefined && n > f.max)) return { error: `Enter a number from ${f.min} to ${f.max}.` };
        return { values: { [c.key]: n } };
      }
      if ((c.key === 'target_arn' || c.key === 'policy_arn') && !ARN.test(t)) return { error: 'Enter a full ARN, starting with arn:aws:' };
      return { values: { [c.key]: t } };
    }
    default:
      return { values: {} };
  }
}

function TrustForm({ plan, v, set }) {
  const before = plan.beforeState ?? {};
  const all = principalsOf(before.trust_policy);
  const aws = all.filter((p) => p.kind === 'AWS' || p.kind === 'Anyone');
  const fixed = all.filter((p) => p.kind !== 'AWS' && p.kind !== 'Anyone');
  const onlyAnyone = aws.length === 1 && aws[0].value === '*';
  return (
    <div className="flex flex-col gap-3">
      <fieldset>
        <legend className="mb-1 text-[13px] font-semibold text-ink">Who may assume this role?</legend>
        <p className="mb-1.5 text-[12px] text-ink-3">Ticked principals stay; untick the ones that should lose access.</p>
        {aws.map((p) => (
          <Check key={p.value} checked={Boolean(v.keep[p.value])} onChange={(on) => set({ keep: { ...v.keep, [p.value]: on } })}>
            <span className="font-mono">{p.value === '*' ? '* (anyone)' : p.value}</span>
            <PrincipalTags value={p.value} accountId={plan.accountId} />
          </Check>
        ))}
        {fixed.map((p) => (
          <p key={p.value} className="flex items-start gap-2 px-1.5 py-1 text-[12.5px] text-ink-2">
            <span className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <span className="min-w-0 break-all">
              <span className="font-mono">{p.value}</span> <Tag size="sm">{p.kind}: always kept</Tag>
            </span>
          </p>
        ))}
        {!aws.length && !fixed.length && <p className="text-[12.5px] text-ink-3">AWS shows no principal today.</p>}
        {onlyAnyone && <p className="mt-1 text-[12px] text-medium">Anyone may assume it today. Keep * ticked and add the AWS Organization ID below: unticking it leaves nobody.</p>}
      </fieldset>
      <fieldset className="flex flex-col gap-3 border-t border-line pt-3">
        <legend className="text-[12.5px] font-semibold text-ink">More options</legend>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="ExternalId" htmlFor="ni-ext" hint="16 or more random characters, different from today's.">
            <div className="flex gap-1.5">
              <Input id="ni-ext" className="font-mono text-[12.5px]" value={v.external_id} onChange={(e) => set({ external_id: e.target.value })} />
              <Button size="sm" variant="secondary" icon={Shuffle} onClick={() => set({ external_id: generateExternalId() })}>
                Generate
              </Button>
            </div>
          </Field>
          <Field label="AWS Organization ID" htmlFor="ni-org">
            <Input id="ni-org" placeholder="o-a1b2c3d4e5" value={v.org_id} onChange={(e) => set({ org_id: e.target.value })} />
          </Field>
        </div>
        <Check checked={v.mfa} onChange={(mfa) => set({ mfa })}>
          Require MFA to assume the role
        </Check>
      </fieldset>
    </div>
  );
}

function PrincipalChecks({ list, v, set, accountId, disabledOf, label }) {
  return (
    <fieldset>
      <legend className="mb-1 text-[13px] font-semibold text-ink">{label}</legend>
      {list.map((p) => {
        const off = disabledOf?.(p);
        return (
          <Check key={p} checked={Boolean(v.remove[p]) && !off} disabled={off} onChange={(on) => set({ remove: { ...v.remove, [p]: on } })}>
            <span className="font-mono">{p === '*' ? '* (anyone)' : p}</span>
            <PrincipalTags value={p} accountId={accountId} />
            {off && <span className="ml-1.5 text-[11.5px] text-ink-3">{off}</span>}
          </Check>
        );
      })}
      {!list.length && <p className="text-[12.5px] text-ink-3">AWS shows no principal to choose from.</p>}
    </fieldset>
  );
}

function GroupAForm({ c, plan, v, set, finding }) {
  const before = plan.beforeState ?? {};
  const awsPrincipals = (doc) => principalsOf(doc).filter((p) => p.kind === 'AWS' || p.kind === 'Anyone').map((p) => p.value);
  switch (c.form) {
    case 'trust':
      return <TrustForm plan={plan} v={v} set={set} />;
    case 'oidc':
      return (
        <fieldset className="grid gap-3 sm:grid-cols-2">
          <legend className="mb-1 text-[13px] font-semibold text-ink">Which workload may use this role?</legend>
          <Field label="Subject" htmlFor="ni-sub" hint="GitHub: repo:<org>/<repo>:ref:refs/heads/main · EKS: system:serviceaccount:<namespace>:<service-account>">
            <Input id="ni-sub" className="font-mono text-[12.5px]" value={v.sub} onChange={(e) => set({ sub: e.target.value })} />
          </Field>
          <Field label="Audience" htmlFor="ni-aud" hint="Usually sts.amazonaws.com">
            <Input id="ni-aud" className="font-mono text-[12.5px]" value={v.aud} onChange={(e) => set({ aud: e.target.value })} />
          </Field>
        </fieldset>
      );
    case 'key-policy': {
      const root = `arn:aws:iam::${plan.accountId}:root`;
      return (
        <div className="flex flex-col gap-3">
          <PrincipalChecks label="Remove principals (ticked ones lose access to the key)" list={awsPrincipals(before.policy)} v={v} set={set} accountId={plan.accountId} disabledOf={(p) => (p === root ? 'the account root keeps the key manageable' : '')} />
          <fieldset className="grid gap-3 border-t border-line pt-3 sm:grid-cols-2">
            <legend className="text-[12.5px] font-semibold text-ink">Add conditions</legend>
            <Field label="Only callers from account" htmlFor="ni-caller" hint="12 digits">
              <Input id="ni-caller" className="font-mono text-[12.5px]" value={v.caller} onChange={(e) => set({ caller: e.target.value })} />
            </Field>
            <Field label="Only through service" htmlFor="ni-via" hint="For example s3.ap-south-1.amazonaws.com">
              <Input id="ni-via" className="font-mono text-[12.5px]" value={v.via} onChange={(e) => set({ via: e.target.value })} />
            </Field>
          </fieldset>
        </div>
      );
    }
    case 'grant':
      return (
        <div className="flex flex-col gap-2">
          {arr(before.grants).length > 0 && (
            <ul className="flex flex-col gap-1 text-[12.5px]">
              {arr(before.grants).map((g) => (
                <li key={g.id ?? g.grant_id}>
                  <button type="button" className="text-left hover:underline" onClick={() => set({ text: String(g.id ?? g.grant_id) })}>
                    <span className="font-mono">{g.grantee ?? g.grantee_principal}</span>
                    <span className="block text-ink-3">{arr(g.operations).join(', ')}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          <Field label="Grantee (ARN, pattern, or 12-digit account ID) or grant ID" htmlFor="ni-grant">
            <Input id="ni-grant" className="font-mono text-[12.5px]" value={v.text} onChange={(e) => set({ text: e.target.value })} />
          </Field>
        </div>
      );
    case 'secret-policy':
      return (
        <div className="flex flex-col gap-2">
          <Radio name="ni-secret" checked={v.mode === 'remove_principals'} onChange={() => set({ mode: 'remove_principals' })} title="Remove these principals" />
          {v.mode === 'remove_principals' && (
            <div className="ml-6">
              <PrincipalChecks label="Ticked ones lose access to the secret" list={awsPrincipals(before.policy)} v={v} set={set} accountId={plan.accountId} />
            </div>
          )}
          <Radio name="ni-secret" checked={v.mode === 'delete'} onChange={() => set({ mode: 'delete' })} title="Delete the whole resource policy" text="Only identities of this account with their own IAM permissions keep access." />
        </div>
      );
    case 'remove': {
      const own = (p) => plan.accountId && accountOf(p) === plan.accountId;
      return <PrincipalChecks label="Who loses access (ticked ones are removed)" list={awsPrincipals(before.policy).filter((p) => !own(p))} v={v} set={set} accountId={plan.accountId} />;
    }
    case 'unshare':
      return (
        <div className="flex flex-col gap-2">
          {!v.all && <PrincipalChecks label="Stop sharing with (ticked accounts lose access)" list={arr(before.shares).map(String)} v={v} set={set} accountId={plan.accountId} />}
          <Check checked={v.all} onChange={(all) => set({ all })}>
            Stop sharing with every account
          </Check>
        </div>
      );
    case 'key-id':
      return (
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="IAM user name" htmlFor="ni-user">
            <Input id="ni-user" className="font-mono text-[12.5px]" value={v.user} onChange={(e) => set({ user: e.target.value })} />
          </Field>
          <Field label="Access key ID" htmlFor="ni-key">
            <Input id="ni-key" className="font-mono text-[12.5px]" placeholder="AKIA…" value={v.key} onChange={(e) => set({ key: e.target.value })} />
          </Field>
        </div>
      );
    case 'delivery':
      return (
        <div className="flex flex-col gap-2">
          <Radio name="ni-delivery" checked={v.how === 'secret'} onChange={() => set({ how: 'secret' })} title="Store the new key in a Secrets Manager secret" text="The secret the app reads its key from." />
          {v.how === 'secret' && <Input className="ml-6 font-mono text-[12.5px]" placeholder="arn:aws:secretsmanager:region:account:secret:name" value={v.secret} onChange={(e) => set({ secret: e.target.value })} aria-label="Secret ARN" />}
          <Radio name="ni-delivery" checked={v.how === 'show_once'} onChange={() => set({ how: 'show_once' })} title="Show the new key once" text="After the fix you copy it into the app yourself; it is not stored." />
        </div>
      );
    case 'deny-actions':
      return (
        <Field label="IAM actions to deny" htmlFor="ni-actions" hint="Comma or line separated, e.g. iam:CreatePolicyVersion, iam:AttachRolePolicy">
          <Textarea id="ni-actions" rows={3} className="font-mono text-[12px]" value={v.text} onChange={(e) => set({ text: e.target.value })} />
        </Field>
      );
    case 'field': {
      const f = FIELD[c.key] ?? { label: c.key };
      return (
        <Field label={f.label} htmlFor={`ni-${c.key}`} hint={f.hint ?? (c.key === 'target_arn' && finding?.resource ? 'Filled in from the finding.' : undefined)}>
          <Input id={`ni-${c.key}`} type={c.type === 'number' ? 'number' : 'text'} min={f.min} max={f.max} className="font-mono text-[12.5px]" placeholder={f.placeholder} value={v.value} onChange={(e) => set({ value: e.target.value })} />
        </Field>
      );
    }
    default:
      return null;
  }
}

/* ── Advanced: JSON of params, admins only (§5.0) ───────────────────────── */

const SAMPLE = { 'a string': '', 'a number': 0, 'true or false': false, 'a list of strings': [], 'an object': {} };

function AdvancedJson({ plan, c, userParams, formValues, finding, busy, onSend, onClose }) {
  const [text, setText] = useState(() => {
    const keys = c.form === 'field' ? { [c.key]: c.type === 'number' ? 0 : '' } : Object.fromEntries(Object.entries(PARAM_KEYS[plan.actionType] ?? {}).map(([k, t]) => [k, SAMPLE[t]]));
    const start = mergeParams(userParams, formValues ?? {});
    return JSON.stringify(Object.keys(start).length ? start : keys, null, 2);
  });
  const [ok, setOk] = useState(false);
  const { params, errors, warnings } = useMemo(() => checkParamsJson(text, plan.actionType, finding?.resource || plan.targetArn), [text, plan.actionType, plan.targetArn, finding?.resource]);
  const keys = Object.entries(PARAM_KEYS[plan.actionType] ?? {});
  return (
    <div className="flex flex-col gap-2 rounded-[var(--radius-control)] border border-line bg-surface-2 p-3">
      <p className="text-[12.5px] text-ink-2">
        <b className="font-semibold text-ink">Advanced: params JSON.</b> For unusual cases. The backend checks everything again, and nothing changes in AWS before approval.
      </p>
      {keys.length > 0 && (
        <p className="text-[12px] text-ink-3">
          Keys of {fixName(plan.actionType)}: {keys.map(([k, t]) => `${k} (${t})`).join(', ')}, and target_arn.
        </p>
      )}
      <Textarea
        rows={10}
        className="font-mono text-[12px]"
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          setOk(false);
        }}
        aria-label="params JSON"
      />
      {errors.map((e) => (
        <p key={e} className="text-[12.5px] font-medium text-critical">
          {e}
        </p>
      ))}
      {!errors.length &&
        warnings.map((w) => (
          <p key={w} className="flex gap-1.5 text-[12.5px] text-medium">
            <TriangleAlert aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" />
            {w}
          </p>
        ))}
      {!errors.length && warnings.length > 0 && (
        <Check checked={ok} onChange={setOk}>
          I read the warnings and want to send it.
        </Check>
      )}
      <span className="flex flex-wrap gap-2">
        <Button size="sm" variant="primary" loading={busy} disabled={errors.length > 0 || (warnings.length > 0 && !ok)} onClick={() => onSend(params, { replace: true })}>
          Send this JSON
        </Button>
        <Button size="sm" variant="ghost" onClick={onClose}>
          Back to the form
        </Button>
      </span>
    </div>
  );
}

/**
 * The "Resource ARN" box a 400 "send params.target_arn" asks for (§4),
 * pre-filled with the finding's resource.
 */
export function TargetArnForm({ initial, busy, onSend }) {
  const [value, setValue] = useState(initial || '');
  const [error, setError] = useState('');
  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (!ARN.test(value.trim())) return setError('Enter a full ARN, starting with arn:aws:');
        setError('');
        onSend(value.trim());
      }}
    >
      <Field label="Resource ARN" htmlFor="ni-target" hint="The plan could not tell which resource to change from the finding." error={error}>
        <Input id="ni-target" className="font-mono text-[12.5px]" value={value} onChange={(e) => setValue(e.target.value)} />
      </Field>
      <Button type="submit" size="sm" variant="primary" loading={busy} className="self-start">
        Continue
      </Button>
    </form>
  );
}

/**
 * A POST /plans that made no plan (§4), other than the Resource ARN case:
 * the message, and the one way on it offers.
 */
export function PlanError({ error, accountId, busy, onRetry, onGuided, canSetup = true }) {
  const title = { setup: 'One-click is not set up for this', exists: 'A plan already exists', guided: 'No automatic fix for this rule', retry: 'AWS could not be read', 'wrong-fix': 'That fix does not apply here' }[error.kind] ?? 'The plan was not made';
  return (
    <div role="alert" className="flex flex-col gap-2 rounded-[var(--radius-control)] border border-critical/30 bg-critical-soft px-3 py-2.5 text-[12.5px] text-ink-2">
      <p className="text-[13px] font-semibold text-ink">{title}</p>
      <p className="break-words">{error.message}</p>
      <span className="flex flex-wrap gap-2">
        {error.kind === 'setup' && canSetup && accountId && (
          <Button size="sm" variant="secondary" as={Link} to={`/remediation?tab=setup&account=${encodeURIComponent(accountId)}`}>
            One-click setup
          </Button>
        )}
        {error.kind === 'exists' && error.planId && (
          <Button size="sm" variant="secondary" as={Link} to={`/remediation/plans/${encodeURIComponent(error.planId)}`}>
            Open that plan
          </Button>
        )}
        {error.kind === 'retry' && onRetry && (
          <Button size="sm" variant="secondary" icon={RefreshCw} loading={busy} onClick={onRetry}>
            Try again
          </Button>
        )}
        {error.kind === 'guided' && onGuided && (
          <Button size="sm" variant="secondary" icon={Hand} onClick={onGuided}>
            Fix it with the guided steps
          </Button>
        )}
      </span>
    </div>
  );
}

/**
 * A DRAFT plan (§5): the BLOCK check's name decides the screen. Group A shows
 * the form for the value (or the guided policy editor), group B a button to
 * switch to the fix that works, group C the reason only.
 *   onSend(values, { replace })  a new plan with these values added to userParams
 *   onSwitch(actionType)         cancel this plan, make one with the other fix
 */
export function NeedsInput({ plan, finding, userParams, admin, busy, onSend, onSwitch, onGuided, onCancel, onRetry }) {
  const fixes = useMemo(() => [finding?.fix?.action_type, ...(finding?.other_fixes ?? []).map((o) => o.action_type)].filter(Boolean), [finding]);
  const c = useMemo(() => classify(plan, fixes, userParams), [plan, fixes, userParams]);
  const [v, setV] = useState(() => initialValues(c, plan, userParams, finding));
  const [error, setError] = useState('');
  const [json, setJson] = useState(false);
  const set = (patch) => setV((cur) => ({ ...cur, ...patch }));
  const detail = c.block?.detail || plan.statusReason;
  const denied = /AccessDenied|not authorized/i.test(detail);
  const isPolicy = c.group === 'A' && c.form === 'policy' && POLICY_FIXES.has(plan.actionType);

  const submit = () => {
    const r = toValues(c, v, plan);
    setError(r.error ?? '');
    if (!r.error) onSend(r.values);
  };

  let body;
  if (c.group === 'B') {
    body = (
      <div className="flex flex-col gap-3">
        <p className="text-[12.5px] text-ink-2">A different fix works for this finding. This plan is cancelled and a new one is made with that fix.</p>
        <div className="flex flex-wrap items-center gap-2 border-t border-line pt-4">
          <Button variant="primary" icon={ArrowRightLeft} loading={busy} onClick={() => onSwitch(c.switchTo)}>
            Use “{fixName(c.switchTo)}”
          </Button>
          <Button variant="ghost" icon={Hand} onClick={onGuided} disabled={busy}>
            Do it by hand instead
          </Button>
        </div>
      </div>
    );
  } else if (c.group === 'C' || c.group === 'none') {
    const t = C_TEXT[c.kind] ?? C_TEXT.unknown;
    body = (
      <div className="flex flex-col gap-3">
        <p className="text-[13px] font-semibold text-ink">{t.title}</p>
        {t.text && <p className="text-[12.5px] text-ink-2">{t.text}</p>}
        {c.kind === 'read' && denied && (
          <p className="text-[12.5px] text-ink-2">
            The remediation role is missing a read permission. Ask an admin to check{' '}
            <Link className="font-medium text-brand hover:underline" to={`/remediation?tab=setup&account=${encodeURIComponent(plan.accountId)}`}>
              One-click setup
            </Link>
            .
          </p>
        )}
        <div className="flex flex-wrap items-center gap-2 border-t border-line pt-4">
          {c.kind === 'read' && (
            <Button variant="primary" icon={RefreshCw} loading={busy} onClick={onRetry}>
              Try again
            </Button>
          )}
          {['already', 'gone'].includes(c.kind) ? (
            <Button variant="primary" icon={CircleSlash} onClick={onCancel} disabled={busy}>
              Cancel the plan
            </Button>
          ) : (
            <Button variant={c.kind === 'read' ? 'ghost' : 'primary'} icon={Hand} onClick={onGuided} disabled={busy}>
              Do it by hand
            </Button>
          )}
          {!['already', 'gone'].includes(c.kind) && (
            <Button variant="ghost" icon={CircleSlash} onClick={onCancel} disabled={busy}>
              Cancel the plan
            </Button>
          )}
        </div>
      </div>
    );
  } else if (isPolicy) {
    body = <PolicyEditor plan={plan} c={c} finding={finding} userParams={userParams} admin={admin} busy={busy} onSend={onSend} onGuided={onGuided} />;
  } else if (json) {
    body = <AdvancedJson plan={plan} c={c} userParams={userParams} formValues={toValues(c, v, plan).values} finding={finding} busy={busy} onSend={onSend} onClose={() => setJson(false)} />;
  } else {
    body = (
      <form
        className="flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        {c.form === 'trust' && plan.beforeState?.trust_policy && <SectionLabel>Today's trust policy is read from AWS</SectionLabel>}
        <GroupAForm c={c} plan={plan} v={v} set={set} finding={finding} />
        {error && <p className="text-[12.5px] font-medium text-critical">{error}</p>}
        <div className="flex flex-wrap items-center gap-2 border-t border-line pt-4">
          <Button type="submit" variant="primary" icon={Wand2} loading={busy}>
            Make the fix plan
          </Button>
          {c.form === 'deny-actions' && c.switchTo && (
            <Button variant="secondary" icon={ArrowRightLeft} disabled={busy} onClick={() => onSwitch(c.switchTo)}>
              Switch to “{fixName(c.switchTo)}”
            </Button>
          )}
          <Button variant="ghost" icon={Hand} onClick={onGuided} disabled={busy}>
            Do it by hand instead
          </Button>
          {admin && (
            <Button variant="ghost" size="sm" icon={Braces} className="ml-auto" onClick={() => setJson(true)}>
              Advanced: JSON
            </Button>
          )}
        </div>
      </form>
    );
  }

  return (
    <Panel prominence="lead" className="border-medium/40">
      <PanelHeader
        title={c.group === 'A' ? 'Needs your input' : c.group === 'B' ? 'Another fix works' : 'The plan stopped'}
        icon={TriangleAlert}
        subtitle="Nothing has changed in AWS."
      />
      {detail && (
        <p className="mt-4 flex gap-2 rounded-[var(--radius-control)] border border-medium/30 bg-medium-soft px-3 py-2 text-[12.5px] text-ink-2">
          <TriangleAlert aria-hidden="true" className="mt-0.5 size-3.5 shrink-0 text-medium" />
          <span className="min-w-0 break-words">
            {c.block?.name && <b className="font-semibold text-ink">{c.block.name}: </b>}
            {detail}
          </span>
        </p>
      )}
      <div className="mt-4">{body}</div>
    </Panel>
  );
}
