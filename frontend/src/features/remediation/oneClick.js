/**
 * One-click as data: what a blocked plan asks for, the principals and
 * permissions a picker offers, the policy a picker builds, and where a plan is
 * in its journey. No React here; oneClick.check.mjs runs these.
 */

const arr = (v) => (v === undefined || v === null ? [] : Array.isArray(v) ? v : [v]);
export const statements = (doc) => arr(doc?.Statement);

/* ── What a DRAFT plan asks for (ONE_CLICK_DASHBOARD_FLOW §2 Step B) ───── */

const ASKS = [
  ['policy', /proposed_document/],
  ['keep', /keep_principals/],
  ['remove', /remove_principals|remove_all_accounts/],
  ['oidc', /oidc_sub/],
  ['name', /new_policy_name/],
  ['delivery', /delivery_secret_arn|show_once/],
  ['grant', /grant_id|grantee_principal/],
];
const FIELD = /params\.(policy_arn|version_id|bucket|instance_id|snapshot_id|target_arn|actions|hop_limit)\b/;

/** One entry per value the person must give: { kind, param?, check, detail }. kind 'none': no value fixes it. */
export function asksOf(plan) {
  const out = [];
  const seen = new Set();
  for (const c of plan?.prechecks ?? []) {
    if (c.result !== 'BLOCK') continue;
    const text = String(c.detail ?? '');
    const field = FIELD.exec(text)?.[1];
    const kind = ASKS.find(([, re]) => re.test(text))?.[0] ?? (field ? 'field' : 'none');
    const key = kind === 'field' ? `field:${field}` : kind === 'none' ? `none:${c.name}` : kind;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ kind, param: field, check: c.name, detail: text });
  }
  return out;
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
 * What starts ticked. Without usage data: actions granted by name, and the
 * reads of a wildcard. With it: what was used; for a service used but only
 * known per service, the named actions and reads; for an unused service, nothing.
 */
export function defaultKeep(rows, usage = null) {
  const keep = {};
  for (const r of rows) {
    for (const a of r.options) {
      const safe = r.today.includes(a) || (r.today.some(isWildcard) && isRead(a));
      keep[`${r.statement}|${a}`] = !usage ? safe : usage.used.has(a) || (usage.used.has(`${a.split(':')[0]}:*`) && safe);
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

export const ACTION_NAME = /^[a-z0-9-]+:[A-Za-z0-9*]+$/;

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
  const stages = ['Plan', 'Review', ...(approval ? ['Approval'] : []), 'Run in AWS', 'Verified', 'Finding closed'];
  const at = {
    DRAFT: 0,
    WAITING_EXTERNAL: 0,
    READY: 1,
    PENDING_APPROVAL: 2,
    APPROVED: approval ? 3 : 2,
    SCHEDULED: approval ? 3 : 2,
    EXECUTING: approval ? 3 : 2,
    EXECUTED: approval ? 4 : 3,
    VERIFIED: approval ? 4 : 3,
    RESOLVED: approval ? 5 : 4,
  }[plan?.status];
  return { stages, at: at ?? -1 };
}
