import { useMemo, useState } from 'react';
import { CheckCircle2, CircleDashed, CloudCog, Download, Layers, Power, Settings2, ShieldAlert, ShieldCheck } from 'lucide-react';
import { fetchAccountSetup, fetchActions, fetchRemediationAccounts, oneClickProblem, updateRemediationAccount, validateRemediationAccount } from '../../lib/api/remediation';
import { useWorkspace } from '../../app/WorkspaceContext';
import { useQuery } from '../../lib/hooks';
import { formatRelative } from '../../lib/format';
import { Button } from '../../ui/Button';
import { CopyButton, CopyableValue } from '../../ui/Copyable';
import { Field, Input } from '../../ui/Field';
import { Drawer } from '../../ui/Overlay';
import { Panel } from '../../ui/Panel';
import { EmptyState, ErrorState, InlineError } from '../../ui/States';
import { Tag } from '../../ui/Tag';
import { useToast } from '../../ui/Toast';
import { cn } from '../../ui/cn';
import { riskMeta } from './meta';
import { pool } from './oneClick';
/* ponytail: a copy of nhi-backend/docs/remediation/remediation-role.yaml, so the
   console can hand it out; update both together. */
import TEMPLATE from './remediation-role.yaml?raw';

const ROLE_NAME = 'NHIPlatformRemediator';
/* Permission policies for a role made by hand in the IAM console (the template has its own). */
const POLICIES = [
  {
    name: 'NHIPlatformRemediatorPolicy',
    doc: {
      Version: '2012-10-17',
      Statement: [
        { Sid: 'DisableStaleKeys', Effect: 'Allow', Action: ['iam:ListAccessKeys', 'iam:GetAccessKeyLastUsed', 'iam:UpdateAccessKey'], Resource: '*' },
        { Sid: 'FixRiskyTrust', Effect: 'Allow', Action: ['iam:GetRole', 'iam:UpdateAssumeRolePolicy'], Resource: '*' },
        {
          Sid: 'RestrictKeySecretAccess',
          Effect: 'Allow',
          Action: ['kms:GetKeyPolicy', 'kms:PutKeyPolicy', 'kms:ListGrants', 'kms:RevokeGrant', 'kms:CreateGrant', 'secretsmanager:GetResourcePolicy', 'secretsmanager:PutResourcePolicy', 'secretsmanager:DeleteResourcePolicy'],
          Resource: '*',
        },
        {
          Sid: 'RotateCredentials',
          Effect: 'Allow',
          Action: [
            'kms:DescribeKey', 'kms:GetKeyRotationStatus', 'kms:EnableKeyRotation', 'kms:DisableKeyRotation', 'iam:GetRole', 'iam:UpdateRole',
            'secretsmanager:DescribeSecret', 'secretsmanager:RotateSecret', 'secretsmanager:UpdateSecretVersionStage', 'lambda:InvokeFunction',
            'iam:CreateAccessKey', 'iam:DeleteAccessKey', 'iam:ListAccessKeys', 'iam:GetAccessKeyLastUsed', 'iam:UpdateAccessKey',
            'secretsmanager:CreateSecret', 'secretsmanager:PutSecretValue',
          ],
          Resource: '*',
        },
        {
          Sid: 'RemoveExcessivePermissions',
          Effect: 'Allow',
          Action: [
            'iam:ListRolePolicies', 'iam:GetRolePolicy', 'iam:PutRolePolicy', 'iam:ListAttachedRolePolicies', 'iam:AttachRolePolicy', 'iam:DetachRolePolicy',
            'iam:GetPolicy', 'iam:GetPolicyVersion', 'iam:ListPolicyVersions', 'iam:CreatePolicyVersion', 'iam:DeletePolicyVersion', 'iam:SetDefaultPolicyVersion',
            'iam:CreatePolicy', 'iam:DeletePolicy', 'iam:GenerateServiceLastAccessedDetails', 'iam:GetServiceLastAccessedDetails',
          ],
          Resource: '*',
        },
      ],
    },
  },
  {
    name: 'NHIPlatformRemediatorImds',
    doc: { Version: '2012-10-17', Statement: [{ Sid: 'ISPMRemediationImds', Effect: 'Allow', Action: ['ec2:DescribeInstances', 'ec2:ModifyInstanceMetadataOptions'], Resource: '*' }] },
  },
  {
    /* The rest of the template: its reads, the sharing/exposure fixes, the undo of inline-policy
       fixes and quarantine, and its two Deny limits. Account '*' = this role's own account. */
    name: 'NHIPlatformRemediatorExposure',
    doc: {
      Version: '2012-10-17',
      Statement: [
        {
          Sid: 'ReadForPlanning',
          Effect: 'Allow',
          Action: [
            'iam:Get*', 'iam:List*', 'iam:Generate*', 'kms:Describe*', 'kms:Get*', 'kms:List*', 'secretsmanager:Describe*', 'secretsmanager:List*',
            'access-analyzer:ValidatePolicy', 's3:GetBucketLocation', 's3:GetBucketPublicAccessBlock', 's3:GetBucketPolicy', 's3:GetBucketWebsite',
            'ec2:DescribeImageAttribute', 'ec2:DescribeSnapshotAttribute', 'rds:DescribeDBSnapshotAttributes', 'rds:DescribeDBClusterSnapshotAttributes',
            'sqs:GetQueueUrl', 'sqs:GetQueueAttributes', 'sns:GetTopicAttributes',
          ],
          Resource: '*',
        },
        {
          Sid: 'R6PublicAndCrossAccountExposure',
          Effect: 'Allow',
          Action: [
            's3:PutBucketPublicAccessBlock', 's3:PutBucketPolicy', 's3:DeleteBucketPolicy', 'sqs:SetQueueAttributes', 'sns:SetTopicAttributes',
            'ec2:ModifyImageAttribute', 'ec2:ModifySnapshotAttribute', 'rds:ModifyDBSnapshotAttribute', 'rds:ModifyDBClusterSnapshotAttribute',
          ],
          Resource: '*',
        },
        { Sid: 'R8RoleQuarantineAndEscalation', Effect: 'Allow', Action: ['iam:DeleteRolePolicy'], Resource: '*' },
        { Sid: 'NeverTouchAwsManagedRoles', Effect: 'Deny', Action: ['iam:*'], Resource: ['arn:aws:iam::*:role/aws-service-role/*', 'arn:aws:iam::*:role/aws-reserved/*'] },
        { Sid: 'NeverTouchThisRole', Effect: 'Deny', Action: ['iam:*'], Resource: `arn:aws:iam::*:role/${ROLE_NAME}` },
      ],
    },
  },
];
const json = (doc) => JSON.stringify(doc, null, 2);

function CodeCopy({ value, copy = value, label }) {
  return (
    <div className="mt-1.5 flex items-start gap-1 rounded-[var(--radius-control)] border border-line bg-inset py-1.5 pr-1 pl-3">
      <code className="max-h-72 min-w-0 flex-1 overflow-auto py-0.5 font-mono text-[12px] leading-relaxed whitespace-pre-wrap text-ink-2">{value}</code>
      <CopyButton value={copy} size="sm" label={label} />
    </div>
  );
}
/* The fixes that never need an approval (engine.ApprovalRequired): a cautious start. */
const SAFE = ['deactivate_key', 'enable_key_rotation', 'set_session_duration'];
const ARN = /^arn:aws[\w-]*:iam::\d{12}:role\/\S+$/;

const toggled = (set, v) => {
  const next = new Set(set);
  if (next.has(v)) next.delete(v);
  else next.add(v);
  return next;
};
/* [] means every fix (the backend's "empty = all"). */
const typesOf = (preset, allowed, catalog) => (preset === 'all' ? [] : preset === 'safe' ? SAFE.filter((t) => catalog.some((c) => c.action_type === t)) : [...allowed]);

function stateOf(a) {
  if (!a?.enabled) return { key: a?.roleArn ? 'off' : 'none', label: a?.roleArn ? 'Turned off' : 'Not set up', tone: 'neutral', icon: CircleDashed };
  const problem = oneClickProblem(a);
  if (problem) return { key: 'broken', label: 'Role not working', tone: 'critical', icon: ShieldAlert, problem };
  return { key: 'ready', label: 'Ready', tone: 'low', icon: ShieldCheck };
}

function Step({ n, title, done, last, children }) {
  return (
    <li className="relative flex gap-3.5 pb-6 last:pb-0">
      {!last && <span aria-hidden="true" className="absolute top-8 bottom-0 left-[13px] w-px bg-line" />}
      <span className={cn('relative z-[1] grid size-7 shrink-0 place-items-center rounded-full border text-[12px] font-bold', done ? 'border-low bg-low text-white' : 'border-brand/30 bg-info-soft text-brand')}>
        {done ? <CheckCircle2 aria-hidden="true" className="size-4" /> : n}
      </span>
      <div className="min-w-0 flex-1 pt-0.5">
        <p className="text-[13.5px] font-semibold text-ink">{title}</p>
        <div className="mt-2 flex flex-col gap-2.5 text-[12.5px] text-ink-2">{children}</div>
      </div>
    </li>
  );
}

/** Which fixes One-click may make: the safe ones, every one, or a hand-picked list. */
function FixChoice({ catalog, preset, setPreset, allowed, setAllowed }) {
  return (
    <>
      <div role="radiogroup" aria-label="Fixes allowed" className="grid gap-2 sm:grid-cols-3">
        {[
          { value: 'safe', title: 'Safe fixes only', text: 'Deactivate a key, turn on rotation, shorten sessions. Never needs approval.' },
          { value: 'all', title: 'Every fix', text: 'Risky fixes still need an approver first.' },
          { value: 'custom', title: 'Let me choose', text: 'Tick the fixes one by one.' },
        ].map((o) => (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={preset === o.value}
            onClick={() => setPreset(o.value)}
            className={cn('rounded-[var(--radius-control)] border p-2.5 text-left', preset === o.value ? 'border-brand bg-info-soft/60 ring-2 ring-brand/15' : 'border-line hover:border-line-strong')}
          >
            <span className="block text-[12.5px] font-semibold text-ink">{o.title}</span>
            <span className="block text-[11.5px] text-ink-3">{o.text}</span>
          </button>
        ))}
      </div>
      {preset === 'custom' && (
        <div className="grid max-h-64 gap-0.5 overflow-y-auto rounded-[var(--radius-control)] border border-line p-1.5 sm:grid-cols-2">
          {catalog.map((c) => (
            <label key={c.action_type} className="flex cursor-pointer items-start gap-2 rounded px-1.5 py-1 hover:bg-surface-2">
              <input type="checkbox" className="mt-0.5 size-4 accent-[var(--t-brand)]" checked={allowed.has(c.action_type)} onChange={() => setAllowed(toggled(allowed, c.action_type))} />
              <span className="min-w-0">
                <span className="block text-ink">{c.title}</span>
                <span className="block text-[11px] text-ink-3">
                  {riskMeta(c.risk_level).label}
                  {c.reversible ? ' · can be undone' : ''}
                  {SAFE.includes(c.action_type) ? ' · no approval' : ''}
                </span>
              </span>
            </label>
          ))}
        </div>
      )}
    </>
  );
}

function SetupDrawer({ accountId, account, regions, catalog, platformAccountId, onClose, onSaved }) {
  const { notify } = useToast();
  const setup = useQuery((signal) => fetchAccountSetup(accountId, signal).catch(() => null), [accountId]);
  const externalId = setup.data?.external_id || '';
  const suggested = `arn:aws:iam::${accountId}:role/${ROLE_NAME}`;
  const [roleArn, setRoleArn] = useState(account?.roleArn || '');
  const [preset, setPreset] = useState(() => (!account ? 'safe' : account.allowedActionTypes.length ? 'custom' : 'all'));
  const [allowed, setAllowed] = useState(() => new Set(account?.allowedActionTypes?.length ? account.allowedActionTypes : SAFE));
  const [chosenRegions, setChosenRegions] = useState(() => new Set(account?.enabledRegions ?? []));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [result, setResult] = useState(account?.roleArn ? account : null);

  const command = [
    'aws cloudformation deploy',
    '--stack-name ispm-remediation',
    '--template-file remediation-role.yaml',
    '--capabilities CAPABILITY_NAMED_IAM',
    `--parameter-overrides PlatformAccountId=${platformAccountId || '<platform account id>'} ExternalId=${externalId || '<external id>'} RoleName=${ROLE_NAME}`,
  ].join(' \\\n  ');
  const download = () => {
    const url = URL.createObjectURL(new Blob([TEMPLATE], { type: 'text/yaml' }));
    Object.assign(document.createElement('a'), { href: url, download: 'remediation-role.yaml' }).click();
    URL.revokeObjectURL(url);
  };
  const trust = {
    Version: '2012-10-17',
    Statement: [
      {
        Effect: 'Allow',
        Principal: { AWS: `arn:aws:iam::${platformAccountId || '<platform account id>'}:root` },
        Action: 'sts:AssumeRole',
        Condition: { StringEquals: { 'sts:ExternalId': externalId || '<external id>' } },
      },
    ],
  };
  const types = typesOf(preset, allowed, catalog);

  const save = async (enabled) => {
    const arn = roleArn.trim();
    if (enabled && !ARN.test(arn)) return setError({ message: `Paste the role ARN, for example ${suggested}` });
    if (enabled && preset === 'custom' && !types.length) return setError({ message: 'Choose at least one fix, or pick “Every fix”.' });
    setBusy(true);
    setError(null);
    try {
      const saved = await updateRemediationAccount(accountId, { enabled, roleArn: arn, allowedActionTypes: types, enabledRegions: [...chosenRegions] });
      setResult(saved);
      const problem = enabled ? oneClickProblem(saved) : '';
      notify(
        !enabled
          ? { variant: 'success', title: 'One-click turned off', description: `Account ${accountId}.` }
          : problem
            ? { variant: 'error', title: 'Saved, but the role does not work yet', description: problem }
            : { variant: 'success', title: 'One-click is ready', description: `Account ${accountId}.` },
      );
      onSaved();
      if (!enabled || !problem) onClose();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };
  const recheck = async () => {
    setBusy(true);
    try {
      const a = await validateRemediationAccount(accountId);
      setResult(a);
      onSaved();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };
  const problem = result?.enabled ? oneClickProblem(result) : '';

  return (
    <Drawer
      open
      onClose={() => !busy && onClose()}
      eyebrow="One-click setup"
      title={`AWS account ${accountId}`}
      subtitle="One-click needs its own role in the account, with only the changes you allow. Guided fixes need nothing."
      footer={
        <div className="flex w-full flex-wrap items-center gap-2">
          {account?.enabled && (
            <Button variant="ghost" icon={Power} disabled={busy} onClick={() => save(false)}>
              Turn One-click off
            </Button>
          )}
          <span className="ml-auto flex gap-2">
            <Button onClick={onClose} disabled={busy}>
              Close
            </Button>
            <Button variant="primary" icon={ShieldCheck} loading={busy} onClick={() => save(true)}>
              Save and check the role
            </Button>
          </span>
        </div>
      }
    >
      <ol className="flex flex-col px-4 py-5 sm:px-5">
        <Step n={1} title="Create the remediation role in this AWS account" done={Boolean(result?.roleArn)}>
          <p>Deploy our CloudFormation template in account {accountId}. It makes a role named {ROLE_NAME} that only our platform can assume, and only with this External ID.</p>
          <div className="grid gap-2 rounded-[var(--radius-control)] border border-line bg-surface-2 p-3 sm:grid-cols-2">
            <div className="min-w-0">
              <p className="text-[11.5px] text-ink-3">PlatformAccountId</p>
              {platformAccountId ? <CopyableValue value={platformAccountId} className="text-[12px]" /> : <p className="text-ink-3">Shown on the Integrations page</p>}
            </div>
            <div className="min-w-0">
              <p className="text-[11.5px] text-ink-3">ExternalId</p>
              {externalId ? <CopyableValue value={externalId} className="text-[12px]" /> : <p className="text-ink-3">{setup.isLoading ? 'Loading…' : 'Not available'}</p>}
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="secondary" icon={Download} onClick={download}>
              Download the template
            </Button>
          </div>
          <details>
            <summary className="cursor-pointer font-medium text-brand">In the AWS console</summary>
            <p className="mt-1.5">
              CloudFormation → Create stack → With new resources → Upload a template file → choose remediation-role.yaml. Fill in PlatformAccountId and ExternalId as above, tick “I acknowledge that AWS CloudFormation might create IAM resources with custom names”, then Create stack. The role ARN is on the Outputs tab.
            </p>
          </details>
          <details>
            <summary className="cursor-pointer font-medium text-brand">With the AWS CLI</summary>
            <CodeCopy value={command} copy={command.replace(/ \\\n {2}/g, ' ')} label="Copy command" />
          </details>
          <details>
            <summary className="cursor-pointer font-medium text-brand">By hand in the IAM console, without the template</summary>
            <ol className="mt-1.5 flex list-decimal flex-col gap-2 pl-5">
              <li>
                IAM → Policies → Create policy → JSON. Paste each policy below and save it under the name shown.
                {POLICIES.map((p) => (
                  <div key={p.name} className="mt-2">
                    <p className="font-mono text-[12px] text-ink-2">{p.name}</p>
                    <CodeCopy value={json(p.doc)} label={`Copy ${p.name}`} />
                  </div>
                ))}
              </li>
              <li>
                IAM → Roles → Create role → Custom trust policy. Paste this trust policy:
                <CodeCopy value={json(trust)} label="Copy trust policy" />
              </li>
              <li>
                Attach all {POLICIES.length} ({POLICIES.map((p) => p.name).join(', ')}), name the role {ROLE_NAME}, then Create role.
              </li>
            </ol>
          </details>
        </Step>

        <Step n={2} title="Paste the role ARN" done={ARN.test(roleArn.trim())}>
          <Field label="Remediation role ARN" htmlFor="ocs-role">
            <Input id="ocs-role" className="font-mono text-[12.5px]" placeholder={suggested} value={roleArn} onChange={(e) => setRoleArn(e.target.value)} />
          </Field>
          {!roleArn && (
            <Button size="sm" variant="ghost" className="self-start" onClick={() => setRoleArn(suggested)}>
              Use {suggested}
            </Button>
          )}
        </Step>

        <Step n={3} title="Choose what One-click may fix here" done={preset !== 'custom' || allowed.size > 0}>
          <FixChoice catalog={catalog} preset={preset} setPreset={setPreset} allowed={allowed} setAllowed={setAllowed} />
          {regions.length > 0 && (
            <fieldset>
              <legend className="mb-1.5 font-medium text-ink">
                Regions <span className="font-normal text-ink-3">(none ticked: all of them)</span>
              </legend>
              <div className="flex flex-wrap gap-1.5">
                {regions.map((r) => (
                  <label key={r} className={cn('inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-2.5 py-1 font-mono text-[12px]', chosenRegions.has(r) ? 'border-brand bg-info-soft/60' : 'border-line')}>
                    <input type="checkbox" className="size-3.5 accent-[var(--t-brand)]" checked={chosenRegions.has(r)} onChange={() => setChosenRegions(toggled(chosenRegions, r))} />
                    {r}
                  </label>
                ))}
              </div>
            </fieldset>
          )}
        </Step>

        <Step n={4} last title="Check the role" done={Boolean(result?.enabled) && !problem}>
          {!result?.roleArn ? (
            <p>Saving checks that we can assume the role and that it has the permissions the fixes need.</p>
          ) : problem ? (
            <div className="flex flex-col gap-2 rounded-[var(--radius-control)] border border-critical/30 bg-critical-soft px-3 py-2.5">
              <p className="font-semibold text-critical">The role does not work yet</p>
              <p className="break-words">{problem}</p>
              <Button size="sm" variant="secondary" className="self-start" loading={busy} onClick={recheck}>
                Check again
              </Button>
            </div>
          ) : result?.enabled ? (
            <p className="flex items-center gap-1.5 text-low">
              <CheckCircle2 aria-hidden="true" className="size-4" /> The role works{result.accessCheckedAt ? ` (checked ${formatRelative(result.accessCheckedAt)})` : ''}.
            </p>
          ) : (
            <p>One-click is off in this account.</p>
          )}
        </Step>
      </ol>
      {error && (
        <div className="px-4 pb-5 sm:px-5">
          <InlineError error={error} label="Not saved" />
        </div>
      )}
    </Drawer>
  );
}

const EXTERNAL_ID = /^[\w+=,.@:/-]{2,1224}$/;
const ROLE_NAME_RE = /^[\w+=,.@-]{1,64}$/;
const newExternalId = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');

/**
 * Many accounts at once: one CloudFormation StackSet deploys the same role,
 * with one shared External ID, to every account chosen; then every account is
 * saved with that role, ID and set of fixes, and its role is checked.
 */
function BulkSetupDrawer({ states, catalog, platformAccountId, onClose, onSaved }) {
  const { notify } = useToast();
  const [picked, setPicked] = useState(() => new Set(states.filter((x) => x.state.key !== 'ready').map((x) => x.id)));
  const [externalId, setExternalId] = useState(newExternalId);
  const [roleName, setRoleName] = useState(ROLE_NAME);
  const [preset, setPreset] = useState('safe');
  const [allowed, setAllowed] = useState(() => new Set(SAFE));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [results, setResults] = useState({}); // id -> { account } | { error }
  const ids = states.map((x) => x.id).filter((id) => picked.has(id));
  const readyPicked = states.filter((x) => x.state.key === 'ready' && picked.has(x.id));
  const targets = JSON.stringify({ OrganizationalUnitIds: ['<ou-or-root-id>'], Accounts: ids, AccountFilterType: 'INTERSECTION' });
  const commands = [
    [
      'aws cloudformation create-stack-set',
      '--stack-set-name ispm-remediation',
      '--template-body file://remediation-role.yaml',
      '--capabilities CAPABILITY_NAMED_IAM',
      '--permission-model SERVICE_MANAGED',
      '--auto-deployment Enabled=false',
      `--parameters ParameterKey=PlatformAccountId,ParameterValue=${platformAccountId || '<platform account id>'} ParameterKey=ExternalId,ParameterValue=${externalId} ParameterKey=RoleName,ParameterValue=${roleName}`,
    ].join(' \\\n  '),
    ['aws cloudformation create-stack-instances', '--stack-set-name ispm-remediation', `--deployment-targets '${targets}'`, '--regions us-east-1'].join(' \\\n  '),
  ].join('\n\n');
  const download = () => {
    const url = URL.createObjectURL(new Blob([TEMPLATE], { type: 'text/yaml' }));
    Object.assign(document.createElement('a'), { href: url, download: 'remediation-role.yaml' }).click();
    URL.revokeObjectURL(url);
  };
  const done = Object.keys(results).length > 0;

  const save = async () => {
    const types = typesOf(preset, allowed, catalog);
    if (!ids.length) return setError('Choose at least one account.');
    if (!EXTERNAL_ID.test(externalId.trim())) return setError('The External ID is 2 to 1224 letters, digits or +=,.@:/-');
    if (!ROLE_NAME_RE.test(roleName.trim())) return setError('The role name is 1 to 64 letters, digits or +=,.@-_');
    if (preset === 'custom' && !types.length) return setError('Choose at least one fix, or pick “Every fix”.');
    setError('');
    setBusy(true);
    const out = {};
    const current = new Map(states.map((x) => [x.id, x.account]));
    await pool(
      ids,
      3,
      (id) =>
        updateRemediationAccount(id, {
          enabled: true,
          roleArn: `arn:aws:iam::${id}:role/${roleName.trim()}`,
          externalId: externalId.trim(),
          allowedActionTypes: types,
          enabledRegions: current.get(id)?.enabledRegions ?? [],
        }),
      (i, r) => {
        out[ids[i]] = r.ok ? { account: r.ok } : { error: r.error?.message || 'Not saved' };
        setResults({ ...out });
      },
    );
    setBusy(false);
    onSaved();
    const working = Object.values(out).filter((r) => r.account && !oneClickProblem(r.account)).length;
    notify({ variant: working === ids.length ? 'success' : 'error', title: `One-click ready in ${working} of ${ids.length} accounts`, description: working < ids.length ? 'The others are listed with what is wrong.' : undefined });
  };

  return (
    <Drawer
      open
      width="xl"
      onClose={() => !busy && onClose()}
      eyebrow="One-click setup"
      title="Set up several AWS accounts"
      subtitle="One StackSet deploys the same role to every account, with one shared External ID."
      footer={
        <span className="ml-auto flex gap-2">
          <Button onClick={onClose} disabled={busy}>
            {done ? 'Done' : 'Close'}
          </Button>
          <Button variant="primary" icon={ShieldCheck} loading={busy} disabled={!ids.length} onClick={save}>
            Save {ids.length} account{ids.length === 1 ? '' : 's'} and check the roles
          </Button>
        </span>
      }
    >
      <ol className="flex flex-col px-4 py-5 sm:px-5">
        <Step n={1} title="Choose the accounts" done={ids.length > 0}>
          <div className="grid gap-1.5 sm:grid-cols-2">
            {states.map(({ id, state }) => {
              const r = results[id];
              const problem = r?.error || (r?.account ? oneClickProblem(r.account) : '');
              return (
                <label key={id} className="flex cursor-pointer items-start gap-2 rounded-[var(--radius-control)] border border-line px-2.5 py-2 hover:border-line-strong">
                  <input type="checkbox" className="mt-0.5 size-4 accent-[var(--t-brand)]" checked={picked.has(id)} disabled={busy} onChange={() => setPicked(toggled(picked, id))} />
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-1.5">
                      <span className="font-mono text-[12.5px] font-semibold text-ink">{id}</span>
                      {r ? (
                        <Tag size="sm" tone={problem ? 'critical' : 'low'} icon={problem ? ShieldAlert : ShieldCheck}>
                          {problem ? 'Not working' : 'Ready'}
                        </Tag>
                      ) : (
                        <Tag size="sm" tone={state.tone}>
                          {state.label}
                        </Tag>
                      )}
                    </span>
                    {problem && <span className="mt-0.5 block text-[11.5px] break-words text-critical">{problem}</span>}
                  </span>
                </label>
              );
            })}
          </div>
          {readyPicked.length > 0 && (
            <p className="rounded-[var(--radius-control)] border border-medium/30 bg-medium-soft px-3 py-2">
              {readyPicked.map((x) => x.id).join(', ')} already work{readyPicked.length === 1 ? 's' : ''} with {readyPicked.length === 1 ? 'its' : 'their'} own External ID. Saving here switches {readyPicked.length === 1 ? 'it' : 'them'} to the shared one: deploy the StackSet to {readyPicked.length === 1 ? 'it' : 'them'} too, or untick {readyPicked.length === 1 ? 'it' : 'them'}.
            </p>
          )}
        </Step>

        <Step n={2} title="Deploy the role with a StackSet" done={false}>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="External ID (shared by every account)" htmlFor="bulk-ext" hint="Keep it: the StackSet and the saved accounts must use the same value.">
              <Input id="bulk-ext" className="font-mono text-[12.5px]" value={externalId} disabled={busy} onChange={(e) => setExternalId(e.target.value)} />
            </Field>
            <Field label="Role name" htmlFor="bulk-role">
              <Input id="bulk-role" className="font-mono text-[12.5px]" value={roleName} disabled={busy} onChange={(e) => setRoleName(e.target.value)} />
            </Field>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="secondary" icon={Download} onClick={download}>
              Download the template
            </Button>
            {platformAccountId && (
              <span className="flex min-w-0 items-center gap-1.5 text-ink-3">
                PlatformAccountId <CopyableValue value={platformAccountId} className="text-[12px]" />
              </span>
            )}
          </div>
          <details>
            <summary className="cursor-pointer font-medium text-brand">In the AWS console</summary>
            <p className="mt-1.5">
              In the Organizations management account (or a delegated administrator): CloudFormation → StackSets → Create StackSet → Service-managed permissions → upload remediation-role.yaml. Fill in PlatformAccountId, ExternalId and RoleName as above. Deploy to your organization or OU, choose “Intersection” and paste the account ids from step 1, and one region (the role is global). The roles are named arn:aws:iam::&lt;account&gt;:role/{roleName}.
            </p>
          </details>
          <details>
            <summary className="cursor-pointer font-medium text-brand">With the AWS CLI</summary>
            <div className="mt-1.5 flex items-start gap-1 rounded-[var(--radius-control)] border border-line bg-inset py-1.5 pr-1 pl-3">
              <code className="min-w-0 flex-1 overflow-x-auto py-0.5 font-mono text-[12px] leading-relaxed whitespace-pre-wrap text-ink-2">{commands}</code>
              <CopyButton value={commands.replace(/ \\\n {2}/g, ' ')} size="sm" label="Copy commands" />
            </div>
          </details>
          <p className="text-ink-3">No AWS Organizations? Deploy the same template in each account, with this External ID and role name.</p>
        </Step>

        <Step n={3} last title="Choose what One-click may fix in these accounts" done={preset !== 'custom' || allowed.size > 0}>
          <FixChoice catalog={catalog} preset={preset} setPreset={setPreset} allowed={allowed} setAllowed={setAllowed} />
          <p className="text-ink-3">Each account keeps its regions. Saving checks every role; edit one account later to change it alone.</p>
        </Step>
      </ol>
      {error && (
        <p role="alert" className="px-4 pb-5 text-[12.5px] text-critical sm:px-5">
          {error}
        </p>
      )}
    </Drawer>
  );
}

/**
 * Which AWS accounts One-click can fix in, and the setup of each: the role
 * to deploy (template, External ID), its ARN, the fixes and regions allowed,
 * and whether the role works.
 */
export function OneClickSetup({ canEdit, openAccount, onOpenAccount }) {
  const workspace = useWorkspace();
  const settings = useQuery((signal) => fetchRemediationAccounts(signal), []);
  const catalog = useQuery(() => fetchActions().catch(() => []), []);
  const connected = (workspace.integration?.accounts ?? []).filter((a) => a.connectedAt || a.isConnected);
  const byId = useMemo(() => new Map((settings.data ?? []).map((a) => [a.accountId, a])), [settings.data]);
  const ids = [...new Set([...connected.map((a) => a.accountId), ...byId.keys()])];
  const states = ids.map((id) => ({ id, account: byId.get(id) ?? null, state: stateOf(byId.get(id)) }));
  const ready = states.filter((s) => s.state.key === 'ready').length;
  const [picked, setEditing] = useState(null);
  const [bulk, setBulk] = useState(false);
  /* ?account=<id> (the finding page's "Set up One-click") opens that account. */
  const editing = picked ?? (canEdit && openAccount ? openAccount : null);
  const close = () => {
    setEditing(null);
    onOpenAccount?.('');
  };

  if (settings.isError && !settings.data) return <ErrorState error={settings.error} onRetry={settings.refetch} title="The One-click settings could not be read" />;
  if (!settings.data) {
    return (
      <Panel>
        <div className="h-24 animate-pulse rounded bg-surface-2" />
      </Panel>
    );
  }
  if (!ids.length) {
    return (
      <Panel>
        <EmptyState compact icon={CloudCog} title="No AWS account connected" description="Connect an account on the Integrations page first." />
      </Panel>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <Panel>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-[15px] font-semibold text-ink">
              One-click is ready in {ready} of {ids.length} AWS account{ids.length === 1 ? '' : 's'}
            </p>
            <p className="mt-0.5 text-[12.5px] text-ink-3">In the other accounts, findings can still be fixed with the guided steps.{!canEdit && ' An admin changes these settings.'}</p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex h-2 w-48 overflow-hidden rounded-full bg-track" aria-hidden="true">
              <span className="bg-low" style={{ width: `${(ready / ids.length) * 100}%` }} />
            </div>
            {canEdit && ids.length > 1 && (
              <Button size="sm" variant="secondary" icon={Layers} onClick={() => setBulk(true)}>
                Set up several accounts
              </Button>
            )}
          </div>
        </div>
      </Panel>
      <div className="grid gap-3 lg:grid-cols-2">
        {states.map(({ id, account: a, state }) => (
          <Panel key={id}>
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="font-mono text-[14px] font-semibold text-ink">{id}</p>
                <p className="mt-0.5 text-[12.5px] text-ink-3">
                  {state.key === 'ready'
                    ? a.allowedActionTypes.length
                      ? `${a.allowedActionTypes.length} fix${a.allowedActionTypes.length === 1 ? '' : 'es'} allowed`
                      : 'Every supported fix allowed'
                    : state.key === 'broken'
                      ? state.problem
                      : state.key === 'off'
                        ? 'The role is saved, but One-click is off.'
                        : 'Deploy the remediation role to fix findings here with one click.'}
                </p>
              </div>
              <Tag tone={state.tone} size="sm" icon={state.icon}>
                {state.label}
              </Tag>
            </div>
            {a?.roleArn && (
              <p className="mt-2 truncate font-mono text-[11.5px] text-ink-3" title={a.roleArn}>
                {a.roleArn}
              </p>
            )}
            {canEdit && (
              <div className="mt-3 border-t border-line pt-3">
                <Button size="sm" variant={state.key === 'ready' ? 'secondary' : 'primary'} icon={Settings2} onClick={() => setEditing(id)}>
                  {state.key === 'none' ? 'Set up One-click' : state.key === 'broken' ? 'Fix the setup' : 'Edit'}
                </Button>
              </div>
            )}
          </Panel>
        ))}
      </div>
      {bulk && (
        <BulkSetupDrawer
          states={states}
          catalog={(catalog.data ?? []).filter((c) => c.one_click_supported && c.enabled !== false)}
          platformAccountId={workspace.integration?.setup?.accountId || ''}
          onClose={() => setBulk(false)}
          onSaved={settings.refetch}
        />
      )}
      {editing && (
        <SetupDrawer
          key={editing}
          accountId={editing}
          account={byId.get(editing) ?? null}
          regions={connected.find((a) => a.accountId === editing)?.regions ?? []}
          catalog={(catalog.data ?? []).filter((c) => c.one_click_supported && c.enabled !== false)}
          platformAccountId={workspace.integration?.setup?.accountId || ''}
          onClose={close}
          onSaved={settings.refetch}
        />
      )}
    </div>
  );
}
