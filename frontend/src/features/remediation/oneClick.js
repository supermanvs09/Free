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
 * Rows of the editor, one per (Allow statement, service): today's grants and
 * the actions it offers, read actions first. Deny, NotAction and statements
 * without Action are kept as they are and not shown.
 */
export function policyRows(doc) {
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
      if (today.some(isWildcard)) for (const name of COMMON[svc] ?? []) offered.add(`${svc}:${name}`);
      rows.push({ statement: i, service: svc, today, options: [...offered].sort((a, b) => isRead(b) - isRead(a) || a.localeCompare(b)) });
    }
  });
  return rows;
}

/** What starts ticked: actions granted by name stay; of a wildcard's suggestions only reads. */
export function defaultKeep(rows) {
  const keep = {};
  for (const r of rows) {
    for (const a of r.options) keep[`${r.statement}|${a}`] = r.today.includes(a) || (r.today.some(isWildcard) && isRead(a));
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
