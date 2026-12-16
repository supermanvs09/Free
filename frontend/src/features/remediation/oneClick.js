/**
 * One-click as data: what a blocked plan asks for, the principals and
 * permissions a picker offers, the policy a picker builds, and where a plan is
 * in its journey. No React here; oneClick.check.mjs runs these.
 */

const arr = (v) => (v === undefined || v === null ? [] : Array.isArray(v) ? v : [v]);
export const statements = (doc) => arr(doc?.Statement);

/* ── What a DRAFT plan needs (One_Click_Input_Forms §5) ─────────────── */

export const ACTION_NAME = /^[a-z0-9-]+:[A-Za-z0-9*]+$/;

/** The check that stopped the plan. */
export const blockOf = (plan) => (plan?.prechecks ?? []).find((c) => c.result === 'BLOCK') ?? null;

export const POLICY_FIXES = new Set(['scope_policy', 'remove_statement', 'replace_managed_policy']);
const RESOURCE_POLICY_FIXES = new Set(['update_bucket_policy', 'update_queue_policy', 'update_topic_policy']);
const UNSHARE_FIXES = new Set(['unshare_ami', 'unshare_snapshot', 'unshare_rds_snapshot']);

/** §5.2: the other fix a check points to ("use replace_managed_policy for …"), if this finding offers it. */
export function switchTo(detail, fixes = []) {
  const m = /\buse ([a-z_]+_[a-z_]+)\b/.exec(String(detail ?? ''));
  return m && fixes.includes(m[1]) ? m[1] : '';
}

/* §5.3: no value can fix these. */
const C_NAMES = {
  already: ['rotation is off', 'lowers the duration', 'shared', 'resource policy exists', 'grant exists'],
  aws: ['customer managed key', 'customer managed policy', 'rotation supported', 'not a service-linked role', 'not the remediation role', 'account root statement kept', 'policy kept'],
  first: ['rotation configured', 'free key slot', 'key not in use', 'key is inactive', 'key state', 'instance exists'],
  gone: ['role exists', 'key exists'],
};
const cKindOf = (name) => Object.keys(C_NAMES).find((k) => C_NAMES[k].includes(name)) ?? '';

/* §5.1: a value fixes these. field = one text box for that params key. */
const FIELD_NAMES = {
  'policy named': ['policy_arn', 'string'],
  'previous version': ['version_id', 'string'],
  'approved version exists': ['version_id', 'string'],
  'valid duration': ['new_max_session', 'number'],
  'valid hop limit': ['hop_limit', 'number'],
  'bucket named': ['bucket', 'string'],
  'queue named': ['target_arn', 'string'],
  'topic named': ['target_arn', 'string'],
  'instance named': ['instance_id', 'string'],
};
const NUMBER_KEYS = new Set(['hop_limit', 'new_max_session', 'statement_index']);
const sendKey = (detail) => /\bsend (?:params\.)?([a-z_]+)\b/.exec(String(detail ?? ''))?.[1] ?? '';
const field = (key) => ({ form: 'field', key, type: NUMBER_KEYS.has(key) ? 'number' : 'string' });

/**
 * What to show for a DRAFT plan, decided by the BLOCK check's NAME (and, for
 * "change needed", the fix and the detail):
 *   { group: 'A', form, … }  a value fixes it: show this form
 *   { group: 'B', switchTo } another fix works: a switch button
 *   { group: 'C', kind }     no value helps: already | aws | first | gone | read | unknown
 * `fixes` are the finding's fix action types; `userParams` what the user sent so far.
 */
export function classify(plan, fixes = [], userParams = {}) {
  const block = blockOf(plan);
  if (!block) return { group: 'none', block: null };
  const name = String(block.name ?? '');
  const detail = String(block.detail ?? '');
  const action = plan?.actionType ?? '';
  const out = (x) => ({ block, ...x });
  const other = switchTo(detail, fixes);
  if (other && other !== action) return out({ group: 'B', switchTo: other });

  if (name === 'change needed') {
    if (/\balready\b|turned off|nothing to enforce/i.test(detail)) return out({ group: 'C', kind: 'already' });
    if (POLICY_FIXES.has(action)) return out({ group: 'A', form: 'policy', step: 'edit' });
    if (action === 'rewrite_trust') return out({ group: 'A', form: 'trust' });
    if (action === 'update_key_policy') return out({ group: 'A', form: 'key-policy' });
    if (action === 'update_secret_policy') return out({ group: 'A', form: 'secret-policy' });
    if (RESOURCE_POLICY_FIXES.has(action)) return out({ group: 'A', form: 'remove' });
    if (UNSHARE_FIXES.has(action)) return out({ group: 'A', form: 'unshare' });
  }
  if (name === 'key is active') return out({ group: 'C', kind: /already/i.test(detail) ? 'already' : 'first' });
  const ck = cKindOf(name);
  if (ck) return out({ group: 'C', kind: ck });
  if (/ policy exists$/.test(name)) return out({ group: 'C', kind: 'already' });

  const typedPolicy = Boolean(userParams.policy_name || userParams.policy_arn);
  switch (name) {
    case 'policy found':
      return out({ group: 'A', form: 'policy', step: 'which' });
    case 'managed policy found':
    case 'policy is attached':
      return out({ group: 'A', form: 'policy', step: 'which', managedOnly: true });
    case 'policy readable':
      if (typedPolicy && POLICY_FIXES.has(action)) return out({ group: 'A', form: 'policy', step: 'which', retry: true });
      break;
    case 'statement selected':
      return out({ group: 'A', form: 'policy', step: 'statement' });
    case 'not empty':
      return out({ group: 'A', form: 'policy', step: 'edit', task: action === 'replace_managed_policy' ? 'write' : 'keep', from: action === 'replace_managed_policy' ? 'after' : 'before' });
    case 'usage baseline':
      return out({ group: 'A', form: 'policy', step: 'edit', noUsage: true });
    case 'used permissions stay allowed':
      return out({ group: 'A', form: 'policy', step: 'edit', from: 'after', addBack: lostActions(detail) });
    case 'proposed document':
      return out({ group: 'A', form: 'policy', step: 'review' });
    case 'policy validation':
      return out(action === 'rewrite_trust' ? { group: 'A', form: 'trust' } : { group: 'A', form: 'policy', step: 'review' });
    case 'new policy name is free':
      return out({ group: 'A', ...field('new_policy_name') });
    case 'a principal remains':
    case 'trust rewrite':
      return out({ group: 'A', form: 'trust' });
    case 'OIDC subject':
      return out({ group: 'A', form: 'oidc' });
    case 'key administrators kept':
      return out({ group: 'A', form: 'key-policy' });
    case 'grant identified':
      return out({ group: 'A', form: 'grant' });
    case 'principals named':
    case 'mode':
      return out({ group: 'A', form: 'secret-policy' });
    case 'key identified':
      return out({ group: 'A', form: 'key-id' });
    case 'delivery':
    case 'delivery secret':
      return out({ group: 'A', form: 'delivery' });
    case 'policy built':
      return out({ group: 'A', form: 'deny-actions', switchTo: fixes.includes('deny_iam_escalation') ? 'deny_iam_escalation' : '' });
    default:
  }
  if (FIELD_NAMES[name]) {
    const [key, type] = FIELD_NAMES[name];
    return out({ group: 'A', form: 'field', key, type });
  }
  /* "AMI named", "snapshot named", "RDS snapshot named": the key is in the detail. */
  if (/ named$/.test(name)) return out({ group: 'A', ...field(sendKey(detail) || 'snapshot_id') });
  if (/readable$/.test(name) || name === 'target is an IAM role') return out({ group: 'C', kind: 'read' });
  /* §5.4: a check this file does not know. */
  const key = sendKey(detail);
  return key ? out({ group: 'A', ...field(key), unknown: true }) : out({ group: 'C', kind: 'unknown' });
}

/** The used actions a "used permissions stay allowed" check lists after its last colon. */
export function lostActions(detail) {
  const text = String(detail ?? '');
  const at = text.lastIndexOf(': ');
  return at < 0 ? [] : text.slice(at + 2).split(/[\s,]+/).filter((a) => ACTION_NAME.test(a));
}

/* ── The values the user typed (Fact 3) ────────────────────────────────── */

/** Keys the backend fills in itself: never sent back. */
export const SERVER_KEYS = ['rule_id', 'policy_hint', 'external_id_status', 'new_policy_arn'];

/** Everything typed so far plus this round, without the backend's own keys. */
export function mergeParams(userParams, values) {
  const out = { ...(userParams ?? {}), ...(values ?? {}) };
  for (const k of SERVER_KEYS) delete out[k];
  return out;
}

/** 32 random hex characters, for a new ExternalId. */
export function generateExternalId() {
  const b = new Uint8Array(16);
  globalThis.crypto.getRandomValues(b);
  return [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
}

/**
 * What an error from POST /plans means (§4; no plan was made):
 * target (ask the Resource ARN) | wrong-fix (reload the fixes) | setup (One-click
 * setup) | exists (open that plan) | guided (no automatic fix) | retry | other.
 */
export function planErrorOf(error) {
  const m = String(error?.message ?? '');
  const s = error?.status;
  if (s === 400 && /send params\.target_arn/.test(m)) return { kind: 'target' };
  if (s === 400 && /does not fix rule/.test(m)) return { kind: 'wrong-fix' };
  if (s === 409 && /One-click is not possible/i.test(m)) return { kind: 'setup' };
  if (s === 409 && /already have a plan/.test(m)) return { kind: 'exists', planId: /\(plan ([\w-]+)\)/.exec(m)?.[1] ?? '' };
  if (s === 422) return { kind: 'guided' };
  if (!s || s >= 500) return { kind: 'retry' };
  return { kind: 'other' };
}

/* ── Advanced: JSON (admins only, §5.0 and §10) ────────────────────────── */

const S = 'a string';
const N = 'a number';
const B = 'true or false';
const L = 'a list of strings';
const O = 'an object';
const SCOPE_KEYS = { policy_name: S, policy_arn: S, proposed_document: O, granularity: S, prune_unused: B };
const SHARE_KEYS = { region: S, remove_principals: L, remove_all_accounts: B };
/** Every key each fix accepts (§10). Every fix also takes target_arn. */
export const PARAM_KEYS = {
  scope_policy: SCOPE_KEYS,
  remove_statement: { policy_name: S, policy_arn: S, statement_index: N, statement_sid: S, proposed_document: O },
  replace_managed_policy: { policy_arn: S, new_policy_name: S, proposed_document: O, granularity: S, prune_unused: B },
  rewrite_trust: { keep_principals: L, external_id: S, add_external_id: B, org_id: S, require_mfa: B, oidc_pin: B, oidc_sub: S, oidc_aud: S },
  update_key_policy: { remove_principals: L, add_conditions: O },
  revoke_grant: { grant_id: S, grantee_principal: S },
  enable_key_rotation: {},
  update_secret_policy: { mode: S, remove_principals: L },
  rotate_secret: {},
  block_s3_public_access: { bucket: S, region: S },
  update_bucket_policy: { bucket: S, region: S, remove_principals: L },
  update_queue_policy: { queue_url: S, region: S, remove_principals: L },
  update_topic_policy: { region: S, remove_principals: L },
  unshare_ami: { image_id: S, ...SHARE_KEYS },
  unshare_snapshot: { snapshot_id: S, ...SHARE_KEYS },
  unshare_rds_snapshot: { snapshot_id: S, cluster: B, ...SHARE_KEYS },
  enforce_imds: { instance_id: S, region: S, hop_limit: N },
  deactivate_key: { user_name: S, access_key_id: S },
  rotate_access_key: { user_name: S, access_key_id: S, delivery_secret_arn: S, show_once: B },
  deny_iam_escalation: {},
  quarantine_role: {},
  deny_escalation: { actions: L },
  set_session_duration: { new_max_session: N },
  restore_policy_version: { policy_arn: S, version_id: S },
};

const isType = (v, t) =>
  t === S ? typeof v === 'string' : t === N ? typeof v === 'number' && Number.isFinite(v) : t === B ? typeof v === 'boolean' : t === L ? Array.isArray(v) && v.every((x) => typeof x === 'string') : v !== null && typeof v === 'object' && !Array.isArray(v);
const squash = (k) => k.toLowerCase().replace(/[^a-z0-9]/g, '');

/**
 * Checks the admin's params JSON before it is sent: { params, errors, warnings }.
 * Errors stop the send (bad JSON, wrong types); warnings must be confirmed
 * (unknown keys, a target other than the finding's resource).
 */
export function checkParamsJson(text, actionType, findingArn = '') {
  const errors = [];
  const warnings = [];
  let params;
  try {
    params = JSON.parse(text);
  } catch (e) {
    return { params: null, errors: [`The JSON cannot be read: ${e.message}`], warnings };
  }
  if (!params || typeof params !== 'object' || Array.isArray(params)) return { params: null, errors: ['The JSON must be an object: { … }'], warnings };
  params = mergeParams({}, params);
  const known = PARAM_KEYS[actionType];
  for (const [k, v] of Object.entries(params)) {
    const t = k === 'target_arn' ? S : known?.[k];
    if (!t) {
      if (known) {
        const like = Object.keys(known).find((x) => squash(x) === squash(k));
        warnings.push(`"${k}" is not used by this fix.${like ? ` Did you mean "${like}"?` : ''}`);
      }
    } else if (!isType(v, t)) errors.push(`"${k}" must be ${t}.`);
  }
  if (typeof params.target_arn === 'string' && findingArn && params.target_arn !== findingArn) warnings.push('This plan will change a different resource than the finding.');
  return { params, errors, warnings };
}

/* ── Principals of a trust or resource policy ─────────────────────────── */

/** Allow principals as [{ value, kind }]; kind is AWS, Service, Federated or Anyone. */
export function principalsOf(doc) {
  const out = new Map();
  for (const s of statements(doc)) {
    if (s?.Effect !== 'Allow') continue;
    const p = s.Principal;
    if (p === '*') out.set('*', { value: '*', kind: 'Anyone' });
    else if (p && typeof p === 'object') {
      for (const [kind, v] of Object.entries(p)) for (const x of arr(v)) out.set(String(x), { value: String(x), kind: x === '*' ? 'Anyone' : kind });
    }
  }
  return [...out.values()];
}

/** The 12-digit account of an ARN or account id ('' for '*' and service names). */
export const accountOf = (principal) => /^\d{12}$/.exec(principal)?.[0] ?? /^arn:aws[\w-]*:[^:]*::(\d{12}):/.exec(principal)?.[1] ?? '';

/* ── Permissions of an identity policy (the policy editor) ────────────── */

export const isRead = (action) => /^[\w-]+:(Get|List|Describe|Head|Query|Scan|BatchGet|Lookup|Search|Select|View)/.test(action);
const isWildcard = (action) => action.includes('*');

/* ponytail: a short list of common actions per service, offered when a
   statement grants a wildcard. Anything else is typed with "Add an action". */
const COMMON = {
  s3: ['GetObject', 'ListBucket', 'GetBucketLocation', 'PutObject', 'DeleteObject'],
  ec2: ['DescribeInstances', 'DescribeVolumes', 'DescribeSecurityGroups', 'StartInstances', 'StopInstances'],
  dynamodb: ['GetItem', 'Query', 'Scan', 'BatchGetItem', 'PutItem', 'UpdateItem', 'DeleteItem'],
  lambda: ['GetFunction', 'ListFunctions', 'InvokeFunction', 'UpdateFunctionCode'],
  sqs: ['ReceiveMessage', 'GetQueueAttributes', 'GetQueueUrl', 'SendMessage', 'DeleteMessage'],
  sns: ['ListTopics', 'GetTopicAttributes', 'Publish', 'Subscribe'],
  kms: ['DescribeKey', 'Decrypt', 'Encrypt', 'GenerateDataKey'],
  secretsmanager: ['GetSecretValue', 'DescribeSecret', 'ListSecrets', 'PutSecretValue'],
  ssm: ['GetParameter', 'GetParameters', 'GetParametersByPath', 'PutParameter'],
  logs: ['DescribeLogGroups', 'GetLogEvents', 'CreateLogStream', 'PutLogEvents'],
  cloudwatch: ['GetMetricData', 'ListMetrics', 'PutMetricData'],
  iam: ['GetRole', 'ListRoles', 'PassRole', 'CreateRole', 'AttachRolePolicy'],
  sts: ['GetCallerIdentity', 'AssumeRole'],
  ecr: ['GetAuthorizationToken', 'BatchGetImage', 'GetDownloadUrlForLayer', 'PutImage'],
  rds: ['DescribeDBInstances', 'DescribeDBClusters', 'CreateDBSnapshot'],
};

/**
 * What AWS Access Advisor saw the identity use (usage_basis of a scope_policy
 * plan): { used: Set of 'svc:Action' and 'svc:*', services: Map svc -> last
 * used, days }, or null when the plan has no usage data.
 */
export function usageOf(plan) {
  const u = plan?.usage_basis;
  if (u?.source !== 'access_advisor' || !u.available) return null;
  const used = new Set(arr(u.used_patterns).map(String));
  const services = new Map();
  for (const sv of arr(u.services)) {
    services.set(String(sv.namespace), sv.last_authenticated ?? null);
    for (const a of arr(sv.actions)) used.add(String(a));
  }
  return { used, services, days: Number(u.window_days) || 0 };
}

const usedHere = (usage, svc) => [...(usage?.used ?? [])].filter((a) => !isWildcard(a) && (svc === '*' || a.split(':')[0] === svc));

/**
 * Rows of the editor, one per (Allow statement, service): today's grants and
 * the actions it offers, read actions first. A wildcard offers the actions the
 * identity really used (Access Advisor), then common ones. `used` is true/false
 * when usage data says whether the service was used, null without data.
 * Deny, NotAction and statements without Action are kept as they are and not shown.
 */
export function policyRows(doc, usage = null) {
  const rows = [];
  statements(doc).forEach((s, i) => {
    if (s?.Effect !== 'Allow' || s.NotAction !== undefined || s.Action === undefined) return;
    const bySvc = new Map();
    for (const a of arr(s.Action).map(String)) {
      const svc = a === '*' ? '*' : a.split(':')[0].toLowerCase();
      if (!bySvc.has(svc)) bySvc.set(svc, []);
      bySvc.get(svc).push(a);
    }
    for (const [svc, today] of bySvc) {
      const offered = new Set(today.filter((a) => !isWildcard(a)));
      if (today.some(isWildcard)) {
        for (const a of usedHere(usage, svc)) offered.add(a);
        if (svc !== '*') for (const name of COMMON[svc] ?? []) offered.add(`${svc}:${name}`);
      }
      const used = !usage ? null : svc === '*' ? usage.services.size > 0 : usage.services.has(svc);
      rows.push({ statement: i, service: svc, today, used, options: [...offered].sort((a, b) => isRead(b) - isRead(a) || a.localeCompare(b)) });
    }
  });
  return rows;
}

/** Common and used actions of a service, for the "add an action" suggestions. */
export function suggestions(service, usage = null) {
  const common = service === '*' ? Object.entries(COMMON).flatMap(([svc, names]) => names.map((n) => `${svc}:${n}`)) : (COMMON[service] ?? []).map((n) => `${service}:${n}`);
  return [...new Set([...usedHere(usage, service), ...common])];
}

/**
 * What starts ticked (§5.5 step 3). Actions granted by name stay ticked: they
 * are not what the finding is about. From a wildcard, only what AWS saw the
 * role use; for a service used but only known per service, its reads too.
 * Without usage data nothing from a wildcard is ticked.
 */
export function defaultKeep(rows, usage = null) {
  const keep = {};
  for (const r of rows) {
    for (const a of r.options) {
      const named = r.today.includes(a);
      keep[`${r.statement}|${a}`] = named || (Boolean(usage) && (usage.used.has(a) || (usage.used.has(`${a.split(':')[0]}:*`) && isRead(a))));
    }
  }
  return keep;
}

/** The new policy: each shown statement keeps only the ticked actions (and is dropped with none). */
export function buildPolicy(doc, rows, keep, extra = {}) {
  const chosen = new Map();
  for (const r of rows) {
    const list = chosen.get(r.statement) ?? [];
    for (const a of [...r.options, ...(extra[`${r.statement}|${r.service}`] ?? [])]) if (keep[`${r.statement}|${a}`] && !list.includes(a)) list.push(a);
    chosen.set(r.statement, list);
  }
  const out = [];
  statements(doc).forEach((s, i) => {
    if (!chosen.has(i)) return out.push(s);
    const actions = chosen.get(i);
    if (actions.length) out.push({ ...s, Action: actions.length === 1 ? actions[0] : actions });
  });
  return { ...(doc ?? {}), Version: doc?.Version || '2012-10-17', Statement: out };
}

/* ── The guided policy editor (§5.5) ──────────────────────────────────── */

const globRe = (p) => new RegExp(`^${String(p).split('*').map((x) => x.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*')}$`, 'i');
/** True when the IAM action pattern (s3:*, s3:Get*) allows the action. */
export const covers = (pattern, action) => globRe(pattern).test(String(action));
const onEvery = (s) => arr(s?.Resource).includes('*');
const allows = (doc) => statements(doc).filter((s) => s?.Effect === 'Allow');
export const hasWildcardAction = (doc) => allows(doc).some((s) => arr(s.Action).some((a) => String(a).includes('*')));

/** The actions a finding names in its description: "…every resource of the account: [lambda:InvokeFunction]." */
export function flaggedActions(description) {
  const m = /\[([^\]]+)\]/.exec(String(description ?? ''));
  return m ? m[1].split(/[\s,]+/).filter((a) => ACTION_NAME.test(a)) : [];
}

/** 'limit' (an action on every resource, IAM-07) or 'keep' (a wildcard action). */
export function policyTask(doc, ruleId, flagged = []) {
  if (ruleId === 'IAM-07' || flagged.some((a) => !a.includes('*'))) return 'limit';
  return hasWildcardAction(doc) ? 'keep' : 'limit';
}

/**
 * The problem, as 'statement|action' keys to mark red: wildcard actions for
 * 'keep'; for 'limit' the finding's actions on Resource "*" (all actions on "*"
 * when the description names none).
 */
export function redActions(doc, task, flagged = []) {
  const red = new Set();
  statements(doc).forEach((s, i) => {
    if (s?.Effect !== 'Allow') return;
    for (const a of arr(s.Action).map(String)) {
      if (task === 'keep' ? a.includes('*') : onEvery(s) && (!flagged.length || flagged.some((f) => covers(a, f) || covers(f, a)))) red.add(`${i}|${a}`);
    }
  });
  return red;
}

/**
 * "Limit resources": each action with ARNs in `limits` ('statement|action' ->
 * [arn]) moves out of its Resource "*" statement into its own statement right
 * after it, with the same Condition. The other actions stay where they were; a
 * statement left with no action goes.
 */
export function limitResources(doc, limits) {
  const out = [];
  statements(doc).forEach((s, i) => {
    let actions = arr(s?.Action).map(String);
    const moved = [];
    if (s?.Effect === 'Allow' && onEvery(s)) {
      for (const a of [...actions]) {
        const arns = arr(limits[`${i}|${a}`]).filter(Boolean);
        if (!arns.length) continue;
        actions = actions.filter((x) => x !== a);
        moved.push({ Effect: 'Allow', Action: a, Resource: arns.length === 1 ? arns[0] : arns, ...(s.Condition ? { Condition: s.Condition } : {}) });
      }
    }
    if (!moved.length) return out.push(s);
    if (actions.length) out.push({ ...s, Action: actions.length === 1 ? actions[0] : actions });
    out.push(...moved);
  });
  return { ...(doc ?? {}), Version: doc?.Version || '2012-10-17', Statement: out };
}

const SIZE = { inline: 10240, managed: 6144 };

/**
 * The browser checks before a policy is sent (§5.5 step 6):
 * { errors, warnings, passed }. Errors stop the send; warnings must be confirmed.
 */
export function policyChecks(before, after, { kind = 'inline', task = '', flagged = [], ruleId = '' } = {}) {
  const errors = [];
  const warnings = [];
  const st = statements(after);
  const finding = ruleId || 'the finding';
  if (!st.length) errors.push("The policy can't be empty: keep at least one action, or do it by hand.");
  st.forEach((s, i) => {
    const n = i + 1;
    if (!s || typeof s !== 'object' || Array.isArray(s)) return errors.push(`Statement ${n} is not an object.`);
    if (s.Effect !== 'Allow' && s.Effect !== 'Deny') errors.push(`Statement ${n} has no Effect (Allow or Deny).`);
    if (s.Action === undefined && s.NotAction === undefined) errors.push(`Statement ${n} has no Action.`);
    if (s.Resource === undefined && s.NotResource === undefined) errors.push(`Statement ${n} has no Resource.`);
    for (const r of arr(s.Resource ?? s.NotResource).map(String)) {
      if (r !== '*' && !r.startsWith('arn:aws')) errors.push(`${r} is not an ARN: use the template.`);
      else if (/<[^>]*>/.test(r)) errors.push(`Fill in ${/<[^>]*>/.exec(r)[0]} in ${r}.`);
    }
  });
  const size = JSON.stringify(after ?? {}).length;
  const max = SIZE[kind] ?? SIZE.inline;
  if (size > max) errors.push(`The policy is too big for AWS: ${size} characters, at most ${max} for a ${kind === 'managed' ? 'managed' : 'inline'} policy.`);

  const now = allows(after);
  const left =
    task === 'limit'
      ? flagged.filter((f) => now.some((s) => onEvery(s) && arr(s.Action).some((a) => covers(a, f))))
      : task === 'keep'
        ? [...new Set(now.flatMap((s) => arr(s.Action).map(String)).filter((a) => a.includes('*')))]
        : [];
  if (left.length) warnings.push(`This change doesn't fix ${finding} yet: ${left.join(', ')} ${task === 'limit' ? `${left.length === 1 ? 'is' : 'are'} still on every resource` : `still ${left.length === 1 ? 'allows' : 'allow'} every action it matches`}.`);
  /* No policy today (a new one replacing an AWS managed policy): nothing to compare with. */
  if (!before) return { errors, warnings, fixed: !left.length && Boolean(task), added: false };
  const today = allows(before).flatMap((s) => arr(s.Action).map(String));
  const added = [...new Set(now.flatMap((s) => arr(s.Action).map(String)))].filter((a) => !today.some((t) => covers(t, a)));
  for (const a of added) warnings.push(`You added ${a}, which the role doesn't have today.`);
  statements(before).forEach((s, i) => {
    const goneMsg = `Statement ${i + 1} of today's policy is gone: the role loses those permissions.`;
    if (s?.Effect !== 'Allow' || s.NotAction !== undefined || s.Action === undefined) {
      if (!st.some((x) => JSON.stringify(x) === JSON.stringify(s))) warnings.push(goneMsg);
      return;
    }
    /* An action is kept when something still allows it; a wildcard is also kept when narrowed (the fix). */
    const acts = arr(s.Action).map(String);
    const lost = acts.filter((a) => !now.some((x) => arr(x.Action).some((y) => covers(y, a) || (a.includes('*') && covers(a, y)))));
    if (lost.length === acts.length) warnings.push(goneMsg);
    else if (lost.length) warnings.push(`Statement ${i + 1} of today's policy loses ${lost.join(', ')}: the role can no longer use ${lost.length === 1 ? 'it' : 'them'}.`);
  });
  return { errors, warnings, fixed: !left.length && Boolean(task), added: added.length > 0 };
}

/**
 * "Add these back": each action goes back with the Resource and Condition it
 * had today, into a statement of `doc` with the same ones, or a new statement.
 */
export function addActions(doc, actions, today) {
  const out = statements(doc).map((s) => ({ ...s }));
  const key = (s) => JSON.stringify([s.Resource ?? null, s.Condition ?? null]);
  for (const a of actions) {
    const from = allows(today).find((s) => arr(s.Action).some((t) => covers(t, a))) ?? { Resource: '*' };
    const into = out.find((s) => s.Effect === 'Allow' && s.Action !== undefined && key(s) === key(from));
    if (into) {
      const list = arr(into.Action).map(String);
      if (!list.includes(a)) into.Action = [...list, a];
    } else out.push({ Effect: 'Allow', Action: a, Resource: from.Resource ?? '*', ...(from.Condition ? { Condition: from.Condition } : {}) });
  }
  return { ...(doc ?? {}), Version: doc?.Version || '2012-10-17', Statement: out };
}

/**
 * The ARN a "Limit resources" box starts from (§5.5): { before, after, name }
 * around what the user types, or null for a service without a template (then
 * the whole ARN is typed). A region not known is "*".
 */
export function arnTemplate(action, account, region) {
  const [svc = '', op = ''] = String(action).split(':');
  const r = region || '*';
  const a = account || '<account>';
  const t = (before, name, after = '') => ({ before, after, name });
  switch (svc.toLowerCase()) {
    case 'lambda':
      return t(`arn:aws:lambda:${r}:${a}:function:`, 'function name');
    case 's3':
      return /Object|Multipart/.test(op) ? t('arn:aws:s3:::', 'bucket', '/*') : t('arn:aws:s3:::', 'bucket');
    case 'iam':
      return t(`arn:aws:iam::${a}:role/`, 'role name');
    case 'sqs':
      return t(`arn:aws:sqs:${r}:${a}:`, 'queue name');
    case 'sns':
      return t(`arn:aws:sns:${r}:${a}:`, 'topic name');
    case 'dynamodb':
      return t(`arn:aws:dynamodb:${r}:${a}:table/`, 'table name');
    case 'secretsmanager':
      return t(`arn:aws:secretsmanager:${r}:${a}:secret:`, 'secret name', '-*');
    case 'kms':
      return t(`arn:aws:kms:${r}:${a}:key/`, 'key id');
    default:
      return null;
  }
}

/** The ARN from what was typed in a template box: a full ARN is kept as typed. */
export const fillArn = (tpl, typed) => {
  const v = String(typed ?? '').trim();
  if (!v) return '';
  return !tpl || v.startsWith('arn:') || v === '*' ? v : `${tpl.before}${v}${tpl.after}`;
};

/* ── Plain language: what a plan does, and the evidence it is safe ────── */

const IMPACT = {
  deactivate_key: 'Turns the access key off. Anything still using it stops working until it is turned on again.',
  delete_key: 'Deletes the access key for good. Anything still using it stops working.',
  rotate_access_key: 'Makes a new access key and turns the old one off. The app must get the new key.',
  scope_policy: 'Narrows the policy to the permissions kept. Anything else the identity tries is then denied.',
  remove_statement: 'Removes the risky statement from the policy.',
  replace_managed_policy: 'Swaps the broad managed policy for a narrower one.',
  restore_policy_version: 'Makes an earlier version of the policy the active one.',
  rewrite_trust: 'Changes who may assume the role. Anyone left out can no longer use it.',
  set_session_duration: 'Shortens how long a session of the role lasts. Running sessions are not cut.',
  update_key_policy: 'Removes principals from the KMS key policy. They can no longer use the key.',
  revoke_grant: 'Revokes the KMS grant. Its grantee can no longer use the key.',
  enable_key_rotation: 'Turns on automatic yearly rotation of the KMS key. Nothing that uses the key changes.',
  update_secret_policy: 'Removes access from the secret’s resource policy.',
  rotate_secret: 'Rotates the secret now. Apps that cache it must read it again.',
  block_s3_public_access: 'Turns on S3 Block Public Access for the bucket. Public links stop working.',
  update_bucket_policy: 'Removes public or outside-account access from the bucket policy.',
  update_queue_policy: 'Removes public or outside-account access from the queue policy.',
  update_topic_policy: 'Removes public or outside-account access from the topic policy.',
  unshare_ami: 'Stops sharing the AMI with other accounts or the public.',
  unshare_snapshot: 'Stops sharing the EBS snapshot with other accounts or the public.',
  unshare_rds_snapshot: 'Stops sharing the RDS snapshot with other accounts or the public.',
  enforce_imds: 'Requires IMDSv2 tokens on the instance. Old SDKs that use IMDSv1 stop getting credentials.',
  quarantine_role: 'Adds a deny-all policy to the role. Nothing can use it until the policy is removed.',
  deny_iam_escalation: 'Adds a policy that denies the IAM actions that allow privilege escalation.',
  deny_escalation: 'Adds a policy that denies the actions that allow privilege escalation.',
};

const DAY = 86400000;
/** "today", "3 days ago", "never" (null), "" for a bad date. */
export function ago(when, now = Date.now()) {
  if (when === null || when === undefined || when === '') return 'never';
  const t = Date.parse(when);
  if (!Number.isFinite(t)) return '';
  const days = Math.floor((now - t) / DAY);
  return days <= 0 ? 'today' : days === 1 ? 'yesterday' : `${days} days ago`;
}

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

/**
 * { impact, counts, facts }: one sentence on what the fix does, the diff
 * counted ("2 removed · 1 added"), and the usage evidence as
 * [{ text, tone: low|medium|neutral }] (medium = look twice).
 */
export function evidence(plan, now = Date.now()) {
  const diff = plan?.diff ?? [];
  const n = (c) => diff.filter((d) => d.change === c).length;
  const counts = [n('removed') && `${n('removed')} removed`, n('added') && `${n('added')} added`, n('changed') && `${n('changed')} changed`].filter(Boolean).join(' · ');
  const u = plan?.usage_basis ?? {};
  const facts = [];
  const recent = (when) => Number.isFinite(Date.parse(when)) && now - Date.parse(when) < 30 * DAY;
  if (u.source === 'iam:GetAccessKeyLastUsed') {
    const [svc, region] = String(u.last_used_in || '').split('/');
    const where = `${svc ? ` by ${svc}` : ''}${region && region !== 'N/A' ? ` in ${region}` : ''}`;
    facts.push(u.last_used ? { text: `The key was last used ${ago(u.last_used, now)}${where}.`, tone: recent(u.last_used) ? 'medium' : 'low' } : { text: 'AWS shows the key was never used.', tone: 'low' });
  } else if (u.source === 'iam:GetRole RoleLastUsed') {
    facts.push(u.last_used ? { text: `The role was last used ${ago(u.last_used, now)}${u.region ? ` in ${u.region}` : ''}.`, tone: recent(u.last_used) ? 'medium' : 'low' } : { text: 'AWS shows the role was never used.', tone: 'low' });
  } else if (u.source === 'access_advisor') {
    if (!u.available) facts.push({ text: 'AWS Access Advisor had no data, so the permissions kept are not backed by usage. Check them by hand.', tone: 'medium' });
    else {
      const svcs = arr(u.services).map((s) => s.namespace);
      facts.push({ text: `In the last ${u.window_days} days it used ${plural(svcs.length, 'service')}${svcs.length ? `: ${svcs.slice(0, 6).join(', ')}${svcs.length > 6 ? '…' : ''}` : ''}.`, tone: 'low' });
      if (u.granularity !== 'action') facts.push({ text: 'AWS tracked use per service, not per action: check the actions kept.', tone: 'medium' });
    }
  } else if (u.source === 'secretsmanager:DescribeSecret') {
    facts.push({ text: `The secret was last rotated ${ago(u.last_rotated ?? null, now)}.`, tone: 'neutral' });
  }
  return { impact: IMPACT[plan?.actionType] ?? '', counts, facts };
}

/* ── Many plans at once ───────────────────────────────────────────────── */

/**
 * Runs fn on every item, `n` at a time (each request stays under the API's
 * 30 s limit, unlike one big batch request). onEach(index, { ok } | { error })
 * as each ends; stop() true stops starting new ones.
 */
export async function pool(items, n, fn, onEach, stop = () => false) {
  let next = 0;
  const worker = async () => {
    while (next < items.length && !stop()) {
      const i = next++;
      let r;
      try {
        r = { ok: await fn(items[i]) };
      } catch (error) {
        r = { error };
      }
      onEach(i, r);
    }
  };
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, worker));
}

/** Errors with the same message together: [{ message, count }], most first. */
export function groupErrors(messages) {
  const m = new Map();
  for (const x of messages) m.set(x, (m.get(x) ?? 0) + 1);
  return [...m].map(([message, count]) => ({ message, count })).sort((a, b) => b.count - a.count);
}

/* ── Journey ───────────────────────────────────────────────────────────── */

/** The stages a One-click plan goes through, and the index it is at (-1: stopped). */
export function journey(plan) {
  const approval = (plan?.requiredApprovals ?? 0) > 0;
  /* The last stage is done only when the account's next sync finds the issue
     gone and closes the finding (RESOLVED). VERIFIED is the re-read of AWS
     right after the run: the change is there, the sync has not confirmed it. */
  const stages = ['Plan', 'Review', ...(approval ? ['Approval'] : []), 'Run in AWS', 'Verified and finding closed'];
  const run = stages.length - 2;
  const at = {
    DRAFT: 0,
    WAITING_EXTERNAL: 0,
    READY: 1,
    PENDING_APPROVAL: 2,
    APPROVED: run,
    SCHEDULED: run,
    EXECUTING: run,
    EXECUTED: run + 1, // changed in AWS, waiting for the sync
    VERIFIED: run + 1, // checked in AWS, waiting for the sync
    RESOLVED: stages.length, // the sync closed the finding: every stage done
  }[plan?.status];
  return { stages, at: at ?? -1 };
}
