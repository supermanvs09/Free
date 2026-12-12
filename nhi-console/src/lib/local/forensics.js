/*
 * Compromise assessment: "was this account compromised?" over the logs the customer
 * handed us for the last 30 days (CloudTrail management and data events, S3
 * server access logs, VPC Flow Logs, the IAM credential report, Bedrock
 * invocation logs).
 *
 * Every incident below is told by the same estate the rest of the console
 * shows: the identities, their real access keys and roles, their accounts and
 * regions, the Genome anomalies already raised on them (same IP, same API
 * call, same hour), the exposure finding that leaked a key, and what each
 * identity is actually allowed to do - an attacker's call the identity has no
 * permission for is recorded as AccessDenied, never as a success.
 *
 * Containment is live: deactivating an entry key here (or anywhere else in
 * the console) closes that step and moves the incident to Contained.
 */
import { estate, scopeById, person } from './seed';
import { slice, save } from './state';
import { keyDeactivated, keyRotated } from './response';
import { allFindings } from './exposureData';
import { B32, DAY, HOUR, MIN, NOW as LOADED, hashB32, iso, rng } from './util';

/* The assessment is a report on logs that were collected once: anchor it to the hour so its timestamps do not move on every reload. */
const NOW = Math.floor(LOADED / HOUR) * HOUR;
/* That day, or the Friday before it if it falls on a weekend, at hh:mm UTC. */
const workday = (ms, h, m) => {
  let day = Math.floor(ms / DAY) * DAY;
  while ([0, 6].includes(new Date(day).getUTCDay())) day -= DAY;
  return day + h * HOUR + m * MIN;
};
/* The access-denied error each service really returns, with the IAM action it checked. */
const ACTION = { ListBuckets: 'ListAllMyBuckets', ListObjectsV2: 'ListBucket', ListFunctions20150331: 'ListFunctions' };
const deny = (arn, service, name) => {
  const svc = service.split('.')[0];
  const act = `${svc}:${ACTION[name] ?? name}`;
  const why = `User: ${arn} is not authorized to perform: ${act} because no identity-based policy allows the ${act} action`;
  if (svc === 'ec2') return { error_code: 'Client.UnauthorizedOperation', error_message: `You are not authorized to perform this operation. ${why}` };
  if (svc === 'sns') return { error_code: 'AuthorizationError', error_message: why };
  if (['dynamodb', 'lambda', 'secretsmanager', 'glue'].includes(svc) || (svc === 'ses' && name === 'GetAccount')) return { error_code: 'AccessDeniedException', error_message: why };
  return { error_code: 'AccessDenied', error_message: why };
};

const P = '482915736104';
const D = '739204185562';
const S = '215660394871';
const SH = '605218934417';
const ACCOUNTS = [P, D, S, SH];
const WINDOW_DAYS = 30;
/* The logs were exported, then analysed: the window ends before the analysis started. */
export const WINDOW = { start: NOW - WINDOW_DAYS * DAY, end: NOW - 21 * MIN };

/* When the analysis over the uploaded logs ran. */
const ANALYZED_AT = NOW - 8 * MIN;
const ANALYSIS_SECONDS = 742;

const idn = (name) => estate().identities.find((i) => i.name === name) ?? null;
const keysOf = (i) => (i ? estate().credentials.filter((c) => c.bound_identities?.includes(i.id) && c.credential_type === 'access_key') : []);
const roleOf = (i) => (i ? estate().credentials.find((c) => c.bound_identities?.includes(i.id) && c.credential_type === 'iam_role') : null);
const acct = (id) => scopeById(id)?.name ?? id;

/* ── Attacker infrastructure ───────────────────────────────────────────── */
export const NETWORKS = {
  '45.137.21.9': { kind: 'Hosting provider', country: 'Netherlands', cc: 'NL', asn: 'AS-HOSTING', reputation: 'Listed for credential stuffing and S3 scanning in the last 30 days' },
  '103.251.167.20': { kind: 'VPS provider', country: 'Singapore', cc: 'SG', asn: 'AS-VPS', reputation: 'No prior reports; first seen against this organisation' },
  '91.92.242.17': { kind: 'Hosting provider', country: 'Bulgaria', cc: 'BG', asn: 'AS-HOSTING', reputation: 'Known LLM-proxy reseller infrastructure' },
  '185.220.101.47': { kind: 'Tor exit node', country: 'Germany', cc: 'DE', asn: 'AS-TOR', reputation: 'Public Tor exit relay' },
  '194.165.16.11': { kind: 'Hosting provider', country: 'Seychelles', cc: 'SC', asn: 'AS-OFFSHORE', reputation: 'Bulletproof hosting; SES-abuse tooling seen from this range' },
};

const UA = {
  cli: 'aws-cli/2.17.43 md/awscrt#0.21.2 ua/2.0 os/linux#6.8.0-45-generic md/arch#x86_64 lang/python#3.12.6 md/pyimpl#CPython cfg/retry-mode#standard md/installer#exe md/distrib#ubuntu.24 md/prompt#off',
  cliOld: 'aws-cli/2.15.30 Python/3.11.8 Linux/6.5.0-1016-aws exe/x86_64.ubuntu.22 prompt/off',
  boto: 'Boto3/1.35.20 md/Botocore#1.35.20 ua/2.0 os/linux#6.1.0-25-amd64 md/arch#x86_64 lang/python#3.11.2 md/pyimpl#CPython cfg/retry-mode#legacy Botocore/1.35.20',
  botoWin: 'Boto3/1.28.57 md/Botocore#1.31.57 ua/2.0 os/windows#10 md/arch#amd64 lang/python#3.10.11 md/pyimpl#CPython cfg/retry-mode#legacy Botocore/1.31.57',
  botoPod: 'Boto3/1.34.144 md/Botocore#1.34.144 ua/2.0 os/linux#5.10.225-213.878.amzn2.x86_64 md/arch#x86_64 lang/python#3.11.9 md/pyimpl#CPython cfg/retry-mode#legacy Botocore/1.34.144',
  airflow: 'Boto3/1.34.162 md/Botocore#1.34.162 ua/2.0 os/linux#5.10.225-213.878.amzn2.x86_64 md/arch#x86_64 lang/python#3.11.9 md/pyimpl#CPython cfg/retry-mode#legacy Botocore/1.34.162 airflow/2.9.3',
  terraform: 'APN/1.0 HashiCorp/1.0 Terraform/1.9.5 (+https://www.terraform.io) terraform-provider-aws/5.68.0 (+https://registry.terraform.io/providers/hashicorp/aws) aws-sdk-go-v2/1.30.5 ua/2.1 os/linux lang/go#1.22.6 md/GOOS#linux md/GOARCH#amd64',
  console: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
};

/* ── Detection rules (what the model looks for) ───────────────────────── */
export const RULES = {
  'CA-IA-01': { name: 'Credential used from a network it has never used', tactic: 'Initial access', technique: 'T1078.004', technique_name: 'Valid Accounts: Cloud Accounts' },
  'CA-IA-02': { name: 'Access key used soon after it was committed to code', tactic: 'Initial access', technique: 'T1552.001', technique_name: 'Unsecured Credentials: Credentials In Files' },
  'CA-IA-03': { name: 'Workload session used outside its workload', tactic: 'Credential access', technique: 'T1528', technique_name: 'Steal Application Access Token' },
  'CA-DI-01': { name: 'Reconnaissance burst: identity check, then list calls', tactic: 'Discovery', technique: 'T1087.004', technique_name: 'Account Discovery: Cloud Account' },
  'CA-DI-02': { name: 'Permission probing (many AccessDenied in a short window)', tactic: 'Discovery', technique: 'T1580', technique_name: 'Cloud Infrastructure Discovery' },
  'CA-DI-03': { name: 'Bucket and object enumeration from an external address', tactic: 'Discovery', technique: 'T1619', technique_name: 'Cloud Storage Object Discovery' },
  'CA-DI-04': { name: 'Service capability check (SES quota, Bedrock models)', tactic: 'Discovery', technique: 'T1526', technique_name: 'Cloud Service Discovery' },
  'CA-PE-01': { name: 'Access key created for another user', tactic: 'Persistence', technique: 'T1098.001', technique_name: 'Account Manipulation: Additional Cloud Credentials' },
  'CA-PE-02': { name: 'New IAM user created and given administrator access', tactic: 'Persistence', technique: 'T1136.003', technique_name: 'Create Account: Cloud Account' },
  'CA-PE-03': { name: 'Principal widened its own permissions', tactic: 'Privilege escalation', technique: 'T1098.003', technique_name: 'Account Manipulation: Additional Cloud Roles' },
  'CA-DE-01': { name: 'Audit or invocation logging switched off', tactic: 'Defense evasion', technique: 'T1562.008', technique_name: 'Impair Defenses: Disable or Modify Cloud Logs' },
  'CA-LM-01': { name: 'Cross-account role assumption denied repeatedly', tactic: 'Lateral movement', technique: 'T1550.001', technique_name: 'Use Alternate Authentication Material: Application Access Token' },
  'CA-CC-01': { name: 'Periodic outbound connections to an anonymising network', tactic: 'Command and control', technique: 'T1090.003', technique_name: 'Proxy: Multi-hop Proxy' },
  'CA-IM-01': { name: 'GPU instance launch probed with DryRun', tactic: 'Impact', technique: 'T1496.001', technique_name: 'Resource Hijacking: Compute Hijacking' },
  'CA-IM-02': { name: 'Foundation model access enabled, then invocation burst', tactic: 'Impact', technique: 'T1496.004', technique_name: 'Resource Hijacking: Cloud Service Hijacking' },
  'CA-EX-01': { name: 'Bulk object download to an external address', tactic: 'Collection', technique: 'T1530', technique_name: 'Data from Cloud Storage' },
  'CA-IM-03': { name: 'Objects rewritten with a customer-provided key (SSE-C)', tactic: 'Impact', technique: 'T1486', technique_name: 'Data Encrypted for Impact' },
  'CA-IM-04': { name: 'Ransom note written to a bucket', tactic: 'Impact', technique: 'T1657', technique_name: 'Financial Theft' },
  'CA-IA-04': { name: 'Console sign-in without MFA', tactic: 'Initial access', technique: 'T1078.004', technique_name: 'Valid Accounts: Cloud Accounts' },
};
/* How serious one match is on its own (a finding); incidents rate the chain. */
export const RULE_SEVERITY = {
  'CA-IA-01': 'high', 'CA-IA-02': 'high', 'CA-IA-03': 'high', 'CA-IA-04': 'low',
  'CA-DI-01': 'medium', 'CA-DI-02': 'medium', 'CA-DI-03': 'medium', 'CA-DI-04': 'medium',
  'CA-PE-01': 'high', 'CA-PE-02': 'high', 'CA-PE-03': 'high', 'CA-DE-01': 'high',
  'CA-LM-01': 'high', 'CA-CC-01': 'high', 'CA-IM-01': 'medium', 'CA-IM-02': 'critical',
  'CA-EX-01': 'critical', 'CA-IM-03': 'critical', 'CA-IM-04': 'critical',
};
export const RULE_DESCRIPTION = {
  'CA-IA-01': 'A long-term access key or session was used from a public address it had never used in these logs. The classic sign of a leaked credential.',
  'CA-IA-02': 'The key was found in a repository, then used from outside its usual network soon after.',
  'CA-IA-03': 'A role session issued to a workload (EKS/IRSA, EC2, Lambda) was used from an address outside that workload\'s network.',
  'CA-IA-04': 'A user signed in to the AWS Management Console with a password only.',
  'CA-DI-01': 'sts:GetCallerIdentity followed by List/Describe/Get calls within minutes - mapping what a credential can reach.',
  'CA-DI-02': 'Many authorization failures from one principal in a short time: someone is probing permissions they do not have.',
  'CA-DI-03': 'Buckets and objects listed from an external address, often right before a bulk download.',
  'CA-DI-04': 'Calls that check whether a service can be abused: SES sending quota and status, Bedrock model access.',
  'CA-PE-01': 'A principal created an access key for a different IAM user - a common way to mint credentials for a backdoor.',
  'CA-PE-02': 'A new IAM user was created and given AdministratorAccess within minutes.',
  'CA-PE-03': 'A principal changed the policy of the role it runs as, widening its own permissions.',
  'CA-DE-01': 'CloudTrail, GuardDuty or Bedrock invocation logging was stopped, deleted or weakened.',
  'CA-LM-01': 'Repeated AssumeRole calls into another account, denied - an attempt to move sideways.',
  'CA-CC-01': 'Accepted outbound connections at a fixed interval to an anonymising network (VPC Flow Logs).',
  'CA-IM-01': 'RunInstances for GPU instance types, often with DryRun first - the favourite of crypto-mining after a key leak.',
  'CA-IM-02': 'Foundation-model access enabled by a new principal, then a burst of InvokeModel calls (LLMjacking).',
  'CA-EX-01': 'One principal downloaded many objects from the same bucket to an external address within an hour.',
  'CA-IM-03': 'Objects copied onto themselves with a customer-provided encryption key (SSE-C): unreadable without the attacker\'s key.',
  'CA-IM-04': 'An object named like a ransom note was written to a bucket.',
};
export const TACTICS = ['Initial access', 'Credential access', 'Discovery', 'Persistence', 'Privilege escalation', 'Defense evasion', 'Lateral movement', 'Command and control', 'Collection', 'Impact'];

/* ── The events ─────────────────────────────────────────────────────────
   One builder per incident. `at` is milliseconds; `count` > 1 is an
   aggregate of identical calls (bulk GetObject, InvokeModel bursts) that
   the explorer shows as one row with its count and span. */

function principalIAMUser(i, key) {
  return { type: 'IAMUser', name: i.name, arn: `arn:aws:iam::${i.account_id}:user/${i.name}`, account_id: i.account_id, access_key_id: key };
}
function principalRole(roleName, account, session, key) {
  return { type: 'AssumedRole', name: `${roleName}/${session}`, arn: `arn:aws:sts::${account}:assumed-role/${roleName}/${session}`, account_id: account, access_key_id: key, role: roleName };
}

let built = null;
function build() {
  const r = rng(41020);
  const tmpKey = () => `ASIA${r.alnum(16, B32)}`;
  const reqId = () => r.uuid();
  const incidents = [];
  const events = [];
  let seq = 0;
  const push = (inc, e) => {
    seq += 1;
    const row = {
      id: `fev_${seq.toString(36).padStart(4, '0')}${r.hex(6)}`,
      incident: inc.id,
      request_id: reqId(),
      event_id: r.uuid(),
      count: 1,
      outcome: 'Success',
      source: 'cloudtrail',
      ...e,
      at: Math.round(e.at / 1000) * 1000 + (((Math.imul(seq, 2654435761) >>> 0) % 19) - 9 + (hashB32(inc.id ?? e.event_name, 2).charCodeAt(1) % 47)) * 1000,
    };
    if (row.error_code) row.outcome = row.error_code;
    events.push(row);
    return row;
  };

  /* 1 ─ Leaked data-platform key: recon, exfiltration, SSE-C ransom. */
  const airflow = idn('svc-airflow-scheduler');
  if (airflow) {
    const key = keysOf(airflow)[0];
    const inc = {
      id: 'CA-1042',
      slug: 'leaked-key-data-lake-ransom',
      title: 'Leaked data-platform key used to steal and ransom data-lake objects',
      severity: 'critical',
      verdict: 'confirmed',
      summary: `The access key of ${airflow.name} was committed to DATA/airflow-dags. Twenty-two minutes later it was used from a hosting provider in the Netherlands: an identity check, a sweep of list calls (most denied), a GPU launch probe, then a bulk download of ${'20,452'} objects (48.0 GB) from the data lake. The attacker then rewrote 1,204 settlement files with its own encryption key (SSE-C) and left a ransom note. Bucket versioning was on, so the previous versions of every file are intact.`,
      entry: { identity_id: airflow.id, credential_id: key?.id ?? null, access_key_id: key?.access_key_id ?? null, how: 'Access key committed to DATA/airflow-dags (dags/s3_export.py:41)' },
      accounts: [D],
      ips: ['45.137.21.9'],
      impact: [
        { label: 'Objects downloaded', value: '20,452', detail: '48.0 GB to 45.137.21.9, from dpa-data-lake-raw and dpa-data-lake-curated' },
        { label: 'Objects re-encrypted (SSE-C)', value: '1,204', detail: 'settlements/2026/ in dpa-data-lake-raw; previous versions kept' },
        { label: 'Ransom notes', value: '2', detail: 'README-RECOVER-YOUR-FILES.txt' },
        { label: 'Calls denied', value: '15', detail: 'IAM, EC2, Lambda, Secrets Manager, Glue, version deletes' },
      ],
      data_classes: ['Financial', 'Personal data'],
    };
    incidents.push(inc);
    const pr = principalIAMUser(airflow, key?.access_key_id);
    const ip = '45.137.21.9';
    const t0 = NOW - 5 * HOUR;
    const base = { account_id: D, region: 'eu-west-1', principal: pr, source_ip: ip, user_agent: UA.cli };
    push(inc, { at: t0 - 22 * MIN, source: 'code-scan', service: 'bitbucket', event_name: 'SecretCommitted', principal: null, source_ip: null, user_agent: null, region: null, account_id: D, summary: `Access key ${key?.access_key_id?.slice(0, 4)}…${key?.access_key_id?.slice(-4)} committed to DATA/airflow-dags on master (dags/s3_export.py:41)`, rule: 'CA-IA-02', phase: 'Initial access' });
    push(inc, { ...base, at: t0, service: 'sts.amazonaws.com', event_name: 'GetCallerIdentity', region: 'us-east-1', rule: 'CA-IA-01', phase: 'Initial access', summary: 'First use from 45.137.21.9: confirms the key works and which account it is' });
    push(inc, { ...base, at: t0 + 1.6 * MIN, service: 's3.amazonaws.com', event_name: 'ListBuckets', region: 'us-east-1', rule: 'CA-DI-01', phase: 'Discovery', summary: 'Listed every bucket in the account (allowed by s3:ListAllMyBuckets)', response: { buckets: 14 } });
    const denied = [
      ['iam.amazonaws.com', 'GetAccountAuthorizationDetails', 'us-east-1'],
      ['iam.amazonaws.com', 'ListUsers', 'us-east-1'],
      ['iam.amazonaws.com', 'ListAttachedUserPolicies', 'us-east-1'],
      ['ec2.amazonaws.com', 'DescribeInstances', 'eu-west-1'],
      ['ec2.amazonaws.com', 'DescribeRegions', 'us-east-1'],
      ['lambda.amazonaws.com', 'ListFunctions20150331', 'eu-west-1'],
      ['secretsmanager.amazonaws.com', 'ListSecrets', 'eu-west-1'],
      ['glue.amazonaws.com', 'GetDatabases', 'eu-west-1'],
    ];
    denied.forEach(([service, name, region], k) => push(inc, { ...base, at: t0 + (2.4 + k * 0.35) * MIN, service, event_name: name, region, ...deny(pr.arn, service, name), rule: 'CA-DI-02', phase: 'Discovery' }));
    for (const [k, region] of ['us-east-1', 'eu-west-1'].entries()) {
      push(inc, { ...base, at: t0 + (5.6 + k * 0.4) * MIN, service: 'ec2.amazonaws.com', event_name: 'RunInstances', region, error_code: 'Client.UnauthorizedOperation', error_message: 'You are not authorized to perform this operation.', request: { instanceType: 'g5.12xlarge', minCount: 1, maxCount: 20, dryRun: true, imageId: 'ami-0e86e20dae9224db8' }, rule: 'CA-IM-01', phase: 'Impact', summary: 'Tried to launch 20 GPU instances (DryRun) - the key has no EC2 access' });
    }
    push(inc, { ...base, at: t0 + 18 * MIN, source: 'cloudtrail-data', service: 's3.amazonaws.com', event_name: 'ListObjectsV2', count: 37, span_ms: 4 * MIN, resource: 'dpa-data-lake-raw', rule: 'CA-DI-03', phase: 'Discovery', summary: '37 pages listed under settlements/, merchant-payouts/ and kyc-extracts/' });
    push(inc, { ...base, at: t0 + 23 * MIN, source: 'cloudtrail-data', service: 's3.amazonaws.com', event_name: 'ListObjectsV2', count: 12, span_ms: 2 * MIN, resource: 'dpa-data-lake-curated', rule: 'CA-DI-03', phase: 'Discovery' });
    push(inc, { ...base, at: t0 + 29 * MIN, source: 's3-access', service: 's3.amazonaws.com', event_name: 'REST.GET.OBJECT', count: 18342, span_ms: 86 * MIN, bytes: 41.7e9, resource: 'dpa-data-lake-raw', rule: 'CA-EX-01', phase: 'Collection', summary: '18,342 objects, 41.7 GB sent to 45.137.21.9 (S3 server access logs; matches 18,342 GetObject data events)' });
    push(inc, { ...base, at: t0 + 1.95 * HOUR, source: 'cloudtrail-data', service: 's3.amazonaws.com', event_name: 'GetObject', count: 2110, span_ms: 9 * MIN, bytes: 6.3e9, resource: 'dpa-data-lake-curated', rule: 'CA-EX-01', phase: 'Collection', summary: '2,110 objects under customer_360/, 6.3 GB' });
    push(inc, { ...base, at: t0 + 2.2 * HOUR, source: 'cloudtrail', service: 's3.amazonaws.com', event_name: 'GetBucketVersioning', resource: 'dpa-data-lake-raw', response: { Status: 'Enabled' }, rule: 'CA-DI-03', phase: 'Discovery', summary: 'Checked whether old versions would survive: versioning is on' });
    push(inc, { ...base, at: t0 + 2.21 * HOUR, source: 'cloudtrail', service: 's3.amazonaws.com', event_name: 'GetBucketEncryption', resource: 'dpa-data-lake-raw', response: { SSEAlgorithm: 'aws:kms' }, phase: 'Discovery' });
    push(inc, { ...base, at: t0 + 2.23 * HOUR, source: 'cloudtrail-data', service: 's3.amazonaws.com', event_name: 'CopyObject', count: 1204, span_ms: 25 * MIN, resource: 'dpa-data-lake-raw', request: { 'x-amz-server-side-encryption-customer-algorithm': 'AES256', 'x-amz-server-side-encryption-customer-key-MD5': 'pV2F1c3QtYXR0YWNrZXIta2V5LW1kNQ==', 'x-amz-metadata-directive': 'REPLACE' }, rule: 'CA-IM-03', phase: 'Impact', summary: '1,204 objects under settlements/2026/ copied onto themselves with an attacker-held key' });
    push(inc, { ...base, at: t0 + 2.67 * HOUR, source: 'cloudtrail-data', service: 's3.amazonaws.com', event_name: 'PutObject', resource: 'dpa-data-lake-raw', request: { key: 'settlements/2026/README-RECOVER-YOUR-FILES.txt', contentLength: 1184 }, rule: 'CA-IM-04', phase: 'Impact', summary: 'Ransom note: settlements/2026/README-RECOVER-YOUR-FILES.txt' });
    push(inc, { ...base, at: t0 + 2.68 * HOUR, source: 'cloudtrail-data', service: 's3.amazonaws.com', event_name: 'PutObject', resource: 'dpa-data-lake-curated', request: { key: 'README-RECOVER-YOUR-FILES.txt', contentLength: 1184 }, rule: 'CA-IM-04', phase: 'Impact' });
    push(inc, { ...base, at: t0 + 2.7 * HOUR, source: 'cloudtrail-data', service: 's3.amazonaws.com', event_name: 'DeleteObject', count: 3, span_ms: 40 * 1000, resource: 'dpa-data-lake-raw', request: { versionId: 'ALL' }, error_code: 'AccessDenied', error_message: 'Access Denied', rule: 'CA-IM-03', phase: 'Impact', summary: 'Tried to delete the previous versions - denied, the key has no s3:DeleteObjectVersion' });
    push(inc, { ...base, at: t0 + 2.92 * HOUR, service: 'sts.amazonaws.com', event_name: 'GetCallerIdentity', region: 'us-east-1', phase: 'Impact', summary: 'Last call from 45.137.21.9' });
  }

  /* 2 ─ Admin automation key: backdoor user, Bedrock hijacking. */
  const raju = idn('raju-ops-automation');
  const tally = idn('svc-tally-sync');
  if (raju) {
    const key = keysOf(raju).sort((a, b) => b.age_days - a.age_days)[0];
    const users = estate().identities.filter((i) => i.account_id === P && String(i.identity_type).startsWith('iam_user')).length;
    const backdoorKey = `AKIA${r.alnum(12, B32)}${hashB32('svc-backup-sync', 4)}`;
    const inc = {
      id: 'CA-1041',
      slug: 'admin-key-backdoor-llmjacking',
      title: 'Admin automation key abused for a backdoor user and Bedrock model hijacking',
      severity: 'critical',
      verdict: 'confirmed',
      summary: `The older access key of ${raju.name} (administrator) was used from a VPS in Singapore. The attacker tried to add a third key to ${tally?.name ?? 'svc-tally-sync'} (refused: it already has two), then created the IAM user svc-backup-sync with AdministratorAccess and its own key. With that user it switched off Bedrock invocation logging, enabled Claude model access and ran 38,940 model invocations over 25 hours from two hosting networks. Raju Varma deleted the backdoor user and restored logging, but the original key is still active.`,
      entry: { identity_id: raju.id, credential_id: key?.id ?? null, access_key_id: key?.access_key_id ?? null, how: 'Long-lived access key (288 days old) used outside its usual network' },
      accounts: [P],
      ips: ['103.251.167.20', '91.92.242.17'],
      impact: [
        { label: 'Model invocations', value: '38,940', detail: 'anthropic.claude-3-5-sonnet in us-east-1 and us-west-2' },
        { label: 'Estimated Bedrock spend', value: '≈ $9,800', detail: 'Estimate: invocations × median request size × on-demand price (prompt logs were off)' },
        { label: 'Backdoor user', value: 'svc-backup-sync', detail: 'AdministratorAccess; deleted by Raju Varma during containment' },
        { label: 'Logging gap', value: '24.6 h', detail: 'Bedrock invocation logging deleted by the attacker' },
      ],
      data_classes: [],
      backdoor: { user: 'svc-backup-sync', access_key_id: backdoorKey },
    };
    incidents.push(inc);
    const pr = principalIAMUser(raju, key?.access_key_id);
    const bd = { type: 'IAMUser', name: 'svc-backup-sync', arn: `arn:aws:iam::${P}:user/system/svc-backup-sync`, account_id: P, access_key_id: backdoorKey, deleted: true };
    const t0 = NOW - 52 * HOUR - 12 * MIN;
    const base = { account_id: P, region: 'us-east-1', principal: pr, source_ip: '103.251.167.20', user_agent: UA.cliOld };
    push(inc, { ...base, at: t0, service: 'sts.amazonaws.com', event_name: 'GetCallerIdentity', rule: 'CA-IA-01', phase: 'Initial access', summary: 'First use of this key outside 10.20.0.0/16 in 288 days' });
    push(inc, { ...base, at: t0 + 2 * MIN, service: 'iam.amazonaws.com', event_name: 'ListUsers', rule: 'CA-DI-01', phase: 'Discovery', response: { users }, summary: `Listed the ${users} IAM users in prod-core` });
    push(inc, { ...base, at: t0 + 4 * MIN, service: 'iam.amazonaws.com', event_name: 'ListAccessKeys', request: { userName: tally?.name ?? 'svc-tally-sync' }, rule: 'CA-DI-01', phase: 'Discovery', response: { accessKeys: 2 } });
    push(inc, { ...base, at: t0 + 12 * MIN, service: 'iam.amazonaws.com', event_name: 'CreateAccessKey', request: { userName: tally?.name ?? 'svc-tally-sync' }, error_code: 'LimitExceeded', error_message: 'Cannot exceed quota for AccessKeysPerUser: 2', rule: 'CA-PE-01', phase: 'Persistence', summary: `Tried to add a third key to ${tally?.name ?? 'svc-tally-sync'} - refused, it already has two` });
    push(inc, { ...base, at: t0 + 14 * MIN, service: 'iam.amazonaws.com', event_name: 'CreateUser', request: { userName: 'svc-backup-sync', path: '/system/' }, rule: 'CA-PE-02', phase: 'Persistence', summary: 'Created the IAM user svc-backup-sync' });
    push(inc, { ...base, at: t0 + 14.6 * MIN, service: 'iam.amazonaws.com', event_name: 'AttachUserPolicy', request: { userName: 'svc-backup-sync', policyArn: 'arn:aws:iam::aws:policy/AdministratorAccess' }, rule: 'CA-PE-02', phase: 'Persistence' });
    push(inc, { ...base, at: t0 + 15 * MIN, service: 'iam.amazonaws.com', event_name: 'CreateAccessKey', request: { userName: 'svc-backup-sync' }, response: { accessKeyId: backdoorKey, status: 'Active' }, rule: 'CA-PE-02', phase: 'Persistence' });
    const b2 = { account_id: P, principal: bd, user_agent: UA.boto };
    push(inc, { ...b2, at: t0 + 22 * MIN, region: 'us-east-1', source_ip: '103.251.167.20', service: 'sts.amazonaws.com', event_name: 'GetCallerIdentity', phase: 'Persistence', summary: 'Backdoor key works' });
    for (const [k, region] of ['us-east-1', 'us-west-2'].entries()) push(inc, { ...b2, at: t0 + (24 + k) * MIN, region, source_ip: '103.251.167.20', service: 'bedrock.amazonaws.com', event_name: 'ListFoundationModels', rule: 'CA-DI-04', phase: 'Discovery' });
    push(inc, { ...b2, at: t0 + 26 * MIN, region: 'us-east-1', source_ip: '103.251.167.20', service: 'bedrock.amazonaws.com', event_name: 'GetModelInvocationLoggingConfiguration', response: { s3Config: { bucketName: 'dpa-bedrock-invocation-logs' } }, rule: 'CA-DI-04', phase: 'Discovery' });
    push(inc, { ...b2, at: t0 + 26.5 * MIN, region: 'us-east-1', source_ip: '103.251.167.20', service: 'bedrock.amazonaws.com', event_name: 'DeleteModelInvocationLoggingConfiguration', rule: 'CA-DE-01', phase: 'Defense evasion', summary: 'Switched off Bedrock invocation logging - prompts from here on were never recorded' });
    for (const [k, region] of ['us-east-1', 'us-west-2'].entries()) {
      push(inc, { ...b2, at: t0 + (27 + k) * MIN, region, source_ip: '103.251.167.20', service: 'bedrock.amazonaws.com', event_name: 'PutUseCaseForModelAccess', rule: 'CA-IM-02', phase: 'Impact' });
      push(inc, { ...b2, at: t0 + (27.5 + k) * MIN, region, source_ip: '103.251.167.20', service: 'bedrock.amazonaws.com', event_name: 'PutFoundationModelEntitlement', request: { modelId: 'anthropic.claude-3-5-sonnet-20240620-v1:0' }, rule: 'CA-IM-02', phase: 'Impact' });
    }
    push(inc, { ...b2, at: t0 + 32 * MIN, region: 'us-east-1', source_ip: '103.251.167.20', service: 'bedrock.amazonaws.com', event_name: 'InvokeModel', count: 24112, span_ms: 24.4 * HOUR, request: { modelId: 'anthropic.claude-3-5-sonnet-20240620-v1:0' }, rule: 'CA-IM-02', phase: 'Impact', summary: '24,112 invocations in us-east-1 from 103.251.167.20' });
    push(inc, { ...b2, at: t0 + 41 * MIN, region: 'us-west-2', source_ip: '91.92.242.17', service: 'bedrock.amazonaws.com', event_name: 'InvokeModel', count: 14828, span_ms: 24.1 * HOUR, request: { modelId: 'anthropic.claude-3-5-sonnet-20240620-v1:0' }, rule: 'CA-IM-02', phase: 'Impact', summary: '14,828 invocations from 91.92.242.17' });
    const rv = { type: 'AssumedRole', name: `AWSReservedSSO_AdministratorAccess_8f2c/${person('raju').email}`, arn: `arn:aws:sts::${P}:assumed-role/AWSReservedSSO_AdministratorAccess_8f2c/${person('raju').email}`, account_id: P, human: true };
    const c0 = t0 + 25 * HOUR + 2 * MIN;
    const b3 = { account_id: P, region: 'us-east-1', principal: rv, source_ip: '49.207.61.18', user_agent: UA.console, phase: 'Containment', responder: true };
    push(inc, { ...b3, at: c0, service: 'iam.amazonaws.com', event_name: 'UpdateAccessKey', request: { userName: 'svc-backup-sync', accessKeyId: backdoorKey, status: 'Inactive' }, summary: 'Raju Varma switched the backdoor key off' });
    push(inc, { ...b3, at: c0 + 3 * MIN, service: 'iam.amazonaws.com', event_name: 'DeleteAccessKey', request: { userName: 'svc-backup-sync', accessKeyId: backdoorKey } });
    push(inc, { ...b3, at: c0 + 4 * MIN, service: 'iam.amazonaws.com', event_name: 'DetachUserPolicy', request: { userName: 'svc-backup-sync', policyArn: 'arn:aws:iam::aws:policy/AdministratorAccess' } });
    push(inc, { ...b3, at: c0 + 5 * MIN, service: 'iam.amazonaws.com', event_name: 'DeleteUser', request: { userName: 'svc-backup-sync' }, summary: 'Backdoor user deleted' });
    push(inc, { ...b3, at: c0 + 9 * MIN, service: 'bedrock.amazonaws.com', event_name: 'PutModelInvocationLoggingConfiguration', request: { s3Config: { bucketName: 'dpa-bedrock-invocation-logs' } }, summary: 'Invocation logging restored' });
  }

  /* 3 ─ Pod session credentials used from Tor. */
  const fraud = idn('fraud-scoring-api');
  if (fraud) {
    const role = roleOf(fraud);
    const sessionKey = tmpKey();
    const N40 = NOW - 6 * DAY + 2 * HOUR + 17 * MIN;
    const session = `botocore-session-${Math.floor((N40 - 4 * HOUR - 23 * MIN) / 1000)}`;
    const inc = {
      id: 'CA-1040',
      slug: 'pod-session-from-tor',
      title: 'Pod session credentials used from a Tor exit node',
      severity: 'high',
      verdict: 'attempted',
      summary: `A pod of ${fraud.name} opened a steady 60-second beacon to a Tor exit node (VPC Flow Logs). Minutes later its role session (${role?.name}) was used from that same Tor address: an identity check, list calls that were denied, then six attempts to assume OrganizationAccountAccessRole in data-platform, all denied. The session's own permissions allow item reads on two DynamoDB tables; DynamoDB data events were not in the logs provided, so those reads cannot be ruled out.`,
      entry: { identity_id: fraud.id, credential_id: role?.id ?? null, access_key_id: sessionKey, how: 'Web-identity (IRSA) session taken from the pod' },
      accounts: [P, D],
      ips: ['185.220.101.47'],
      impact: [
        { label: 'Privilege gained', value: 'None', detail: '6 cross-account AssumeRole attempts denied' },
        { label: 'Calls denied', value: '10', detail: 'DynamoDB, S3, IAM, STS' },
        { label: 'Beacon', value: '52 flows', detail: '10.0.42.17 → 185.220.101.47:443 every 60 s ± 2 s' },
        { label: 'Not visible', value: 'Item reads', detail: 'DynamoDB data events were not provided' },
      ],
      data_classes: ['Financial'],
    };
    incidents.push(inc);
    const pr = principalRole(role?.name ?? 'fraud-scoring-api-role', P, session, sessionKey);
    const t0 = N40 - 3 * HOUR - 52 * MIN;
    push(inc, { at: t0, source: 'vpc-flow', service: 'vpc-flow-logs', event_name: 'OUTBOUND ACCEPT', count: 52, span_ms: 52 * MIN, account_id: P, region: 'ap-south-1', principal: null, source_ip: '10.0.42.17', dest_ip: '185.220.101.47', dest_port: 443, bytes: 108 * 1024, interface_id: 'eni-0a4f1c9e27b3d5680', rule: 'CA-CC-01', phase: 'Command and control', summary: 'Pod 10.0.42.17 → 185.220.101.47:443, 52 flows, one every 60 s ± 2 s, 2.1 KB each' });
    const base = { account_id: P, region: 'ap-south-1', principal: pr, source_ip: '185.220.101.47', user_agent: UA.botoPod };
    push(inc, { ...base, at: N40 - 3 * HOUR - 18 * MIN, service: 'sts.amazonaws.com', event_name: 'GetCallerIdentity', rule: 'CA-IA-03', phase: 'Credential access', summary: 'Pod session used from outside the EKS VPC (Tor exit)' });
    const denied = [
      ['dynamodb.amazonaws.com', 'ListTables'],
      ['dynamodb.amazonaws.com', 'DescribeTable'],
      ['s3.amazonaws.com', 'ListBuckets'],
      ['iam.amazonaws.com', 'ListRoles'],
    ];
    denied.forEach(([service, name], k) => push(inc, { ...base, at: N40 - 3 * HOUR - (16 - k) * MIN, service, event_name: name, ...deny(pr.arn, service, name), rule: 'CA-DI-02', phase: 'Discovery' }));
    push(inc, { ...base, at: N40 - 3 * HOUR, service: 'sts.amazonaws.com', event_name: 'AssumeRole', count: 6, span_ms: 3 * MIN, request: { roleArn: `arn:aws:iam::${D}:role/OrganizationAccountAccessRole`, roleSessionName: 'sync' }, error_code: 'AccessDenied', error_message: `User: ${pr.arn} is not authorized to perform: sts:AssumeRole on resource: arn:aws:iam::${D}:role/OrganizationAccountAccessRole`, rule: 'CA-LM-01', phase: 'Lateral movement', summary: '6 attempts to step into data-platform, all denied' });
  }

  /* 4 ─ CI role widened its own permissions. */
  const tf = idn('terraform-apply');
  if (tf) {
    const role = roleOf(tf);
    const session = 'AWSCodeBuild-6b1f0c2e-4d7a-4f8e-9a3b-2c5d8e1f7a90';
    const inc = {
      id: 'CA-1039',
      slug: 'ci-role-self-escalation',
      title: 'CI role granted itself iam:PassRole on every role',
      severity: 'high',
      verdict: 'review',
      summary: `During build terraform-apply:4812, the role ${role?.name ?? 'terraform-runner'} added an inline policy to itself allowing iam:PassRole on *. The calls came from CodeBuild in ap-south-1 with the usual Terraform user agent, so the pipeline itself made the change; what needs review is the commit that asked for it - it was merged without an approval. With PassRole on every role, anyone who can change this pipeline can run code as any role in prod-core.`,
      entry: { identity_id: tf.id, credential_id: role?.id ?? null, access_key_id: null, how: 'Pipeline run from the main branch' },
      accounts: [P],
      ips: [],
      impact: [
        { label: 'Permission added', value: 'iam:PassRole *', detail: 'Inline policy tf-runner-extra on terraform-runner' },
        { label: 'Used since', value: 'Not yet', detail: 'No PassRole to a new role seen after the change' },
        { label: 'Reviewed', value: 'No', detail: 'Merged to main without an approving review' },
      ],
      data_classes: [],
    };
    incidents.push(inc);
    const pr = principalRole(role?.name ?? 'terraform-runner', P, session, tmpKey());
    const base = { account_id: P, region: 'ap-south-1', principal: pr, source_ip: '13.233.177.42', user_agent: UA.terraform };
    const t0 = workday(NOW - 11 * DAY, 9, 24);
    push(inc, { ...base, at: t0, service: 'codebuild.amazonaws.com', event_name: 'StartBuild', principal: principalRole('github-actions-deploy', P, 'GitHubActions', tmpKey()), source_ip: '20.42.73.150', user_agent: 'aws-sdk-nodejs/2.1691.0 linux/v20.17.0 configure-aws-credentials-for-github-actions', request: { projectName: 'terraform-apply', sourceVersion: 'refs/heads/main' }, phase: 'Initial access', summary: 'GitHub Actions started build terraform-apply:4812 from main' });
    push(inc, { ...base, at: t0 + 3 * MIN, service: 'iam.amazonaws.com', event_name: 'GetRolePolicy', request: { roleName: 'terraform-runner', policyName: 'tf-runner-base' }, phase: 'Discovery' });
    push(inc, { ...base, at: t0 + 6 * MIN, service: 'iam.amazonaws.com', event_name: 'PutRolePolicy', request: { roleName: 'terraform-runner', policyName: 'tf-runner-extra', policyDocument: { Version: '2012-10-17', Statement: [{ Effect: 'Allow', Action: 'iam:PassRole', Resource: '*' }] } }, rule: 'CA-PE-03', phase: 'Privilege escalation', summary: 'The role added iam:PassRole on * to itself' });
  }

  /* 5 ─ Leaked webhook key probed for SES phishing. */
  const rzp = idn('svc-razorpay-webhook');
  if (rzp) {
    const key = keysOf(rzp)[0];
    const leak = allFindings().find((f) => f.identity_id === rzp.id);
    const last = Date.parse(rzp.last_activity_at);
    const inc = {
      id: 'CA-1038',
      slug: 'webhook-key-ses-probe',
      title: 'Leaked webhook key probed for SES phishing',
      severity: 'medium',
      verdict: 'attempted',
      summary: `The key of ${rzp.name} sits in ${leak ? `${leak.repository} (${leak.file_path}:${leak.line_number})` : 'a repository'}. It was picked up from an offshore hosting range and tested for Amazon SES: quota, account status, verified senders, then an attempt to switch sending on. Every call but the identity check was denied - the key can only send to one SQS queue and write to one DynamoDB table. Nothing was sent. The key is still active and still in the repository.`,
      entry: { identity_id: rzp.id, credential_id: key?.id ?? null, access_key_id: key?.access_key_id ?? null, how: leak ? `Access key in ${leak.repository}/${leak.file_path}` : 'Access key in a repository' },
      accounts: [P],
      ips: ['194.165.16.11'],
      impact: [
        { label: 'Emails sent', value: '0', detail: 'UpdateAccountSendingEnabled denied' },
        { label: 'Calls denied', value: '8', detail: 'SES, IAM, SNS, S3, EC2' },
        { label: 'Key exposed since', value: leak ? new Date(leak.created_at).toISOString().slice(0, 10) : '-', detail: 'Still active, still in the repository' },
      ],
      data_classes: [],
      exposure_finding: leak?.finding_id ?? null,
      leak_where: leak ? `${leak.repository}, ${leak.file_path}` : null,
      leak_before_window: leak ? Date.parse(leak.created_at) < WINDOW.start : false,
    };
    incidents.push(inc);
    const pr = principalIAMUser(rzp, key?.access_key_id);
    const base = { account_id: P, region: 'us-east-1', principal: pr, source_ip: '194.165.16.11', user_agent: UA.botoWin };
    const t0 = last - 6 * MIN;
    push(inc, { ...base, at: t0, service: 'sts.amazonaws.com', event_name: 'GetCallerIdentity', rule: 'CA-IA-01', phase: 'Initial access' });
    const probes = [
      ['ses.amazonaws.com', 'GetSendQuota', 'CA-DI-04'],
      ['ses.amazonaws.com', 'GetAccount', 'CA-DI-04'],
      ['ses.amazonaws.com', 'ListIdentities', 'CA-DI-04'],
      ['ses.amazonaws.com', 'UpdateAccountSendingEnabled', 'CA-DI-04'],
      ['iam.amazonaws.com', 'ListUsers', 'CA-DI-02'],
      ['sns.amazonaws.com', 'ListTopics', 'CA-DI-02'],
      ['s3.amazonaws.com', 'ListBuckets', 'CA-DI-02'],
      ['ec2.amazonaws.com', 'DescribeRegions', 'CA-DI-02'],
    ];
    probes.forEach(([service, name, rule], k) => push(inc, { ...base, at: t0 + (0.7 + k * 0.66) * MIN, service, event_name: name, ...deny(pr.arn, service, name), rule, phase: name === 'UpdateAccountSendingEnabled' ? 'Impact' : 'Discovery', summary: name === 'UpdateAccountSendingEnabled' ? 'Tried to switch SES sending on - denied' : undefined }));
  }

  /* Normal activity of the same identities over the window: what "new IP",
     "new user agent" and "new region" are measured against. Aggregated per
     day, the way the explorer shows bulk calls. */
  const baseline = (i, rows) => {
    if (!i) return;
    for (let d = WINDOW_DAYS - 1; d >= 0; d -= 1) {
      const day = Math.floor((NOW - d * DAY) / DAY) * DAY;
      for (const row of rows) {
        if (row.weekdays && [0, 6].includes(new Date(day).getUTCDay())) continue;
        const at = day + row.hour * HOUR + r.int(0, 50) * MIN;
        if (at > WINDOW.end) continue;
        /* A batch spread over hours stops at the end of the window: today's
           batch is cut short (fewer events), never dated in the future. */
        const span = row.span ?? 0;
        const fit = span ? Math.min(1, (WINDOW.end - at) / span) : 1;
        const count = Math.max(1, Math.round(r.int(row.n[0], row.n[1]) * fit));
        push({ id: null }, { ...row.e, at, count, span_ms: Math.round(span * fit), baseline: true });
      }
    }
  };
  if (airflow) {
    const pr = principalIAMUser(airflow, keysOf(airflow)[0]?.access_key_id);
    const e = { account_id: D, region: 'eu-west-1', principal: pr, source_ip: '10.40.12.31', user_agent: UA.airflow };
    baseline(airflow, [
      { hour: 2, n: [1700, 1900], span: 40 * MIN, e: { ...e, source: 'cloudtrail-data', service: 's3.amazonaws.com', event_name: 'GetObject', resource: 'dpa-data-lake-raw' } },
      { hour: 2.7, n: [380, 420], span: 20 * MIN, e: { ...e, source: 'cloudtrail-data', service: 's3.amazonaws.com', event_name: 'PutObject', resource: 'dpa-data-lake-curated' } },
      { hour: 3.2, n: [3, 4], e: { ...e, service: 'glue.amazonaws.com', event_name: 'StartJobRun', request: { jobName: 'analytics-nightly' } } },
    ]);
  }
  if (raju) {
    const pr = principalIAMUser(raju, keysOf(raju).sort((a, b) => a.age_days - b.age_days)[0]?.access_key_id);
    const e = { account_id: P, region: 'us-east-1', principal: pr, source_ip: '10.20.4.12', user_agent: UA.boto };
    baseline(raju, [
      { hour: 5, n: [40, 70], span: 6 * HOUR, weekdays: true, e: { ...e, service: 'ec2.amazonaws.com', event_name: 'DescribeInstances', region: 'ap-south-1' } },
      { hour: 6, n: [8, 14], span: 4 * HOUR, weekdays: true, e: { ...e, service: 'iam.amazonaws.com', event_name: 'GetRole' } },
      { hour: 9, n: [2, 5], weekdays: true, e: { ...e, service: 'ssm.amazonaws.com', event_name: 'SendCommand', region: 'ap-south-1' } },
    ]);
  }
  if (fraud) {
    const role = roleOf(fraud);
    const pr = principalRole(role?.name ?? 'fraud-scoring-api-role', P, 'botocore-session-pod', null);
    const e = { account_id: P, region: 'ap-south-1', principal: pr, source_ip: '10.0.42.17', user_agent: UA.botoPod };
    baseline(fraud, [
      { hour: 0, n: [24, 24], span: 23 * HOUR, e: { ...e, service: 'sts.amazonaws.com', event_name: 'AssumeRoleWithWebIdentity', request: { roleArn: `arn:aws:iam::${P}:role/${role?.name ?? 'fraud-scoring-api-role'}`, roleSessionName: 'botocore-session-pod' }, principal: { ...pr, name: 'system:serviceaccount:fraud:fraud-scoring-api', type: 'WebIdentityUser', arn: 'system:serviceaccount:fraud:fraud-scoring-api' } } },
      { hour: 0.2, n: [2800, 3400], span: 23 * HOUR, e: { ...e, service: 'kms.amazonaws.com', event_name: 'Decrypt', resource: 'payments-cmk' } },
    ]);
  }
  if (tf) {
    const role = roleOf(tf);
    const pr = principalRole(role?.name ?? 'terraform-runner', P, 'AWSCodeBuild-plan', null);
    const e = { account_id: P, region: 'ap-south-1', principal: pr, source_ip: '13.233.177.42', user_agent: UA.terraform };
    baseline(tf, [
      { hour: 7, n: [180, 240], span: 6 * MIN, weekdays: true, e: { ...e, service: 'iam.amazonaws.com', event_name: 'GetRole' } },
      { hour: 7.1, n: [40, 60], span: 6 * MIN, weekdays: true, e: { ...e, service: 'ec2.amazonaws.com', event_name: 'DescribeSecurityGroups' } },
    ]);
  }

  /* Hits reviewed and set aside: real rule matches, expected activity. */
  const pranav = idn('pranav.reddy');
  const benign = [];
  if (pranav) {
    for (const [k, d] of [3, 9, 16, 24].entries()) {
      const row = push({ id: null }, { at: workday(NOW - d * DAY, ...[[3, 47], [5, 12], [4, 26], [8, 3]][k]), service: 'signin.amazonaws.com', event_name: 'ConsoleLogin', account_id: P, region: 'us-east-1', principal: principalIAMUser(pranav, null), source_ip: '49.207.61.18', user_agent: UA.console, response: { ConsoleLogin: 'Success' }, additional: { MFAUsed: 'No', MobileVersion: 'No' }, rule: 'CA-IA-04', phase: 'Initial access' });
      row.disposition = { status: 'expected', note: 'Human admin, corporate egress IP 49.207.61.18 (Bengaluru office). MFA enforced through IAM Identity Center from Dec 1; legacy IAM user sign-in kept for break-glass.', by: person('pranav').name };
      benign.push(row.id);
    }
  }

  events.sort((a, b) => a.at - b.at);
  for (const inc of incidents) {
    const mine = events.filter((e) => e.incident === inc.id);
    const attacker = mine.filter((e) => !e.responder && e.source !== 'code-scan');
    inc.first_at = mine[0]?.at ?? null;
    inc.last_attacker_at = attacker.at(-1)?.at ?? null;
    inc.event_rows = mine.length;
    inc.event_count = mine.reduce((s, e) => s + e.count, 0);
    inc.denied = mine.filter((e) => e.error_code).reduce((s, e) => s + e.count, 0);
    inc.rules = [...new Set(mine.map((e) => e.rule).filter(Boolean))];
    inc.tactics = TACTICS.filter((t) => mine.some((e) => e.rule && RULES[e.rule].tactic === t));
    inc.techniques = [...new Set(inc.rules.map((x) => RULES[x].technique))].map((t) => ({ id: t, name: Object.values(RULES).find((x) => x.technique === t).technique_name }));
    inc.sources = [...new Set(mine.map((e) => e.source))];
    inc.regions = [...new Set(mine.map((e) => e.region).filter(Boolean))];
  }
  return { incidents, events, benign };
}
const model = () => (built ??= build());

/* ── Containment: steps per incident, some closed by the response model ── */
const state = () => slice('forensics', () => ({ steps: {}, sources: [] }));

const STEPS = {
  'CA-1042': [
    { key: 'deactivate', phase: 'now', label: 'Switch off the leaked access key', detail: 'Stops every further call from 45.137.21.9. Deactivate rather than delete: the key stays in the case file.', action: 'deactivate_key', critical: true, risk: 'The leaked key still works' },
    { key: 'notify', phase: 'now', label: 'Tell the data owner and assess notification duty', detail: 'Settlement and KYC extracts left the account: financial and personal data.' },
    { key: 'restore', phase: 'clean', label: 'Restore the 1,204 encrypted files from their previous versions', detail: 'Copy each file\'s prior version over the current one. The attacker\'s key is not needed.', risk: '1,204 settlement files are still encrypted', cli: 'aws s3api list-object-versions --bucket dpa-data-lake-raw --prefix settlements/2026/ \\\n  --query "Versions[?IsLatest==`false`].[Key,VersionId]" --output text |\n  while read k v; do aws s3api copy-object --bucket dpa-data-lake-raw --key "$k" \\\n    --copy-source "dpa-data-lake-raw/$k?versionId=$v"; done' },
    { key: 'notes', phase: 'clean', label: 'Remove the two ransom notes', detail: 'Keep a copy as evidence first.' },
    { key: 'repo', phase: 'clean', label: 'Purge the key from DATA/airflow-dags history', detail: 'Deleting the file is not enough: it stays in every clone and in git history.', risk: 'The key is still in the repository history' },
    { key: 'ssec', phase: 'prevent', label: 'Block customer-provided encryption (SSE-C) on the data-lake buckets', detail: 'No one can re-encrypt objects with their own key again.', cli: 'aws s3api put-bucket-encryption --bucket dpa-data-lake-raw --server-side-encryption-configuration \\\n  \'{"Rules":[{"ApplyServerSideEncryptionByDefault":{"SSEAlgorithm":"aws:kms"},"BlockedEncryptionTypes":{"EncryptionType":["SSE-C"]}}]}\'' },
  ],
  'CA-1041': [
    { key: 'deactivate', phase: 'now', label: 'Switch off the abused admin key of raju-ops-automation', detail: 'This 288-day-old key is how the attacker came in, and it still works.', action: 'deactivate_key', critical: true, risk: 'The abused admin key still works' },
    { key: 'backdoor', phase: 'now', label: 'Delete the backdoor user svc-backup-sync', detail: 'Done by Raju Varma during containment.', done_by_log: true },
    { key: 'logging', phase: 'now', label: 'Turn AI request logging back on', detail: 'Done by Raju Varma during containment.', done_by_log: true },
    { key: 'billing', phase: 'clean', label: 'Open a billing case for the Bedrock charges', detail: 'AWS reviews charges from a confirmed credential compromise case by case.' },
    { key: 'scp', phase: 'prevent', label: 'Allow Bedrock only in approved regions and models', detail: 'A service control policy that denies bedrock:InvokeModel* outside ap-south-1 and the approved model list.' },
  ],
  'CA-1040': [
    { key: 'revoke', phase: 'now', label: 'Revoke every active session of fraud-scoring-api-role', detail: 'Denies sessions issued before now (AWSRevokeOlderSessions).', critical: true },
    { key: 'egress', phase: 'now', label: 'Block the EKS cluster from reaching Tor', detail: 'Network policy on namespace fraud, plus a security-group egress allowlist.', risk: 'The pod can still reach the Tor network' },
    { key: 'image', phase: 'clean', label: 'Rebuild the fraud-scoring-api image and audit its dependencies', detail: 'The beacon came from inside the pod: treat the running image as compromised.', risk: 'The compromised image is still running' },
    { key: 'ddb', phase: 'prevent', label: 'Record DynamoDB data events for payments tables', detail: 'So item reads can be answered next time.' },
  ],
  'CA-1039': [
    { key: 'review', phase: 'now', label: 'Find out who asked for the change', detail: 'The commit that added tf-runner-extra was merged to main without an approving review.', critical: true },
    { key: 'revert', phase: 'clean', label: 'Take iam:PassRole on * away from terraform-runner', detail: 'Scope it to the roles Terraform actually passes.', risk: 'terraform-runner can still pass any role' },
    { key: 'branch', phase: 'prevent', label: 'Require an approval on main for infra-terraform', detail: 'Branch protection: one approving review from platform security.' },
  ],
  'CA-1038': [
    { key: 'deactivate', phase: 'now', label: 'Switch off the leaked key of svc-razorpay-webhook', detail: 'Nothing was sent, but the key still works and is public in the repository.', action: 'deactivate_key', critical: true, risk: 'The leaked key still works and is public' },
    { key: 'repo', phase: 'clean', label: 'Remove the key from the repository history', detail: 'Issue the replacement first, then purge.' },
  ],
};

/* ── Attacks, told as stories ─────────────────────────────────────────────
   Each step says in plain words what the attacker did, and owns the log
   events that prove it (`match`). Its outcome comes from those events:
   every call denied → blocked, some → partly blocked, none → succeeded. */
export const STAGES = {
  entry: 'Entry', credential: 'Credential theft', c2: 'Hidden channel', recon: 'Reconnaissance', persistence: 'Persistence', escalation: 'Privilege escalation',
  evasion: 'Defense evasion', lateral: 'Lateral movement', theft: 'Data theft', impact: 'Impact', response: 'Response',
};
/* The columns of "how far they got": a few stages fold into the nearest one. */
export const DEPTH = ['entry', 'recon', 'persistence', 'escalation', 'evasion', 'lateral', 'theft', 'impact'];
const DEPTH_OF = { credential: 'entry', c2: 'entry' };
const is = (...names) => (e) => names.includes(e.event_name);
const STORIES = {
  'CA-1042': {
    title: 'Data stolen and held for ransom',
    category: 'Ransomware',
    technical: 'S3 data exfiltration and SSE-C re-encryption with a leaked IAM access key',
    targets: [{ name: 'dpa-data-lake-raw', kind: 'S3 bucket', outcome: 'succeeded', note: '18,342 files taken, 1,204 encrypted' }, { name: 'dpa-data-lake-curated', kind: 'S3 bucket', outcome: 'succeeded', note: '2,110 files taken' }, { name: 'EC2 GPU capacity', kind: 'Compute', outcome: 'blocked', note: 'Launch denied' }],
    steps: [
      { stage: 'entry', short: 'Key leaked', title: 'An access key leaked in a Git repository', detail: 'Committed to DATA/airflow-dags on master (dags/s3_export.py, line 41).', match: (e) => e.source === 'code-scan' },
      { stage: 'entry', short: 'Key used', title: 'The attacker started using it 22 minutes later', detail: 'From a hosting provider in the Netherlands, a network this key had never used.', match: (e) => e.event_name === 'GetCallerIdentity' && Boolean(e.rule) },
      { stage: 'recon', short: 'Access probed', title: 'Probed what the key could reach', detail: 'Listed every bucket (allowed), then tried IAM, EC2, Lambda, Secrets Manager and Glue (all denied).', match: (e) => ['CA-DI-01', 'CA-DI-02'].includes(e.rule) },
      { stage: 'impact', short: 'Crypto-mining', title: 'Tried to launch 20 GPU servers for crypto-mining', detail: 'g5.12xlarge in two regions. The key has no EC2 access.', match: is('RunInstances') },
      { stage: 'recon', short: 'Data lake mapped', title: 'Mapped the data lake', detail: '49 listing pages across settlements/, merchant-payouts/, kyc-extracts/ and customer_360/.', match: is('ListObjectsV2') },
      { stage: 'theft', short: '48 GB stolen', title: 'Downloaded 20,452 files (48.0 GB)', detail: 'Settlement, payout and KYC extracts, plus customer_360/ - all sent to 45.137.21.9.', match: (e) => e.rule === 'CA-EX-01' },
      { stage: 'impact', short: 'Files encrypted', title: 'Encrypted 1,204 settlement files with its own key', detail: 'Checked that old versions exist, then rewrote each file in place with a key only the attacker holds (SSE-C).', match: is('GetBucketVersioning', 'GetBucketEncryption', 'CopyObject') },
      { stage: 'impact', short: 'Ransom note', title: 'Left a ransom note in both buckets', detail: 'README-RECOVER-YOUR-FILES.txt. Then the attacker checked the key once more and stopped.', match: (e) => e.rule === 'CA-IM-04' || (e.event_name === 'GetCallerIdentity' && !e.rule) },
      { stage: 'impact', short: 'Backups attacked', title: 'Tried to destroy the backups', detail: 'Deleting old versions was denied, so every encrypted file can be restored.', match: is('DeleteObject') },
    ],
  },
  'CA-1041': {
    title: 'Backdoor admin created, AI models hijacked',
    category: 'Account takeover',
    technical: 'IAM persistence and Amazon Bedrock resource hijacking (LLMjacking) with a stolen admin key',
    targets: [{ name: 'svc-backup-sync', kind: 'IAM user (backdoor)', outcome: 'succeeded', note: 'AdministratorAccess; deleted in containment' }, { name: 'Amazon Bedrock', kind: 'us-east-1, us-west-2', outcome: 'succeeded', note: '38,940 model invocations' }, { name: 'svc-tally-sync', kind: 'IAM user', outcome: 'blocked', note: 'Extra key refused' }],
    steps: [
      { stage: 'entry', short: 'Admin key used', title: 'An old admin key was used from a VPS in Singapore', detail: 'The first use of this 288-day-old key outside the office network.', match: (e) => e.event_name === 'GetCallerIdentity' && e.principal?.name === 'raju-ops-automation' },
      { stage: 'recon', short: 'Users listed', title: 'Listed every IAM user and their keys', detail: 'Looking for a user to hide in.', match: is('ListUsers', 'ListAccessKeys') },
      { stage: 'persistence', short: 'Extra key', title: 'Tried to add a key to svc-tally-sync', detail: 'Refused: the user already has the maximum of two keys.', match: (e) => e.event_name === 'CreateAccessKey' && Boolean(e.error_code) },
      { stage: 'persistence', short: 'Backdoor admin', title: 'Created a hidden admin user, svc-backup-sync', detail: 'Gave it AdministratorAccess and its own access key, and tested the key.', match: (e) => ['CreateUser', 'AttachUserPolicy'].includes(e.event_name) || (e.event_name === 'CreateAccessKey' && !e.error_code && !e.responder) || (e.event_name === 'GetCallerIdentity' && e.principal?.name === 'svc-backup-sync') },
      { stage: 'recon', short: 'AI models listed', title: 'Checked which AI models it could use', detail: 'Listed Bedrock models in two regions and read the logging settings.', match: is('ListFoundationModels', 'GetModelInvocationLoggingConfiguration') },
      { stage: 'evasion', short: 'Logging off', title: 'Switched off AI request logging', detail: 'From here on, nothing records what was asked of the models.', match: is('DeleteModelInvocationLoggingConfiguration') },
      { stage: 'impact', short: 'Models unlocked', title: 'Unlocked Claude models in two regions', detail: 'Submitted the use-case form and enabled the model.', match: is('PutUseCaseForModelAccess', 'PutFoundationModelEntitlement') },
      { stage: 'impact', short: '≈ $9,800 of AI', title: 'Ran 38,940 AI requests on your bill (≈ $9,800)', detail: 'For about 25 hours, from two hosting networks.', match: is('InvokeModel') },
      { stage: 'response', short: 'Backdoor removed', title: 'Raju Varma removed the backdoor and turned logging back on', detail: 'Switched the backdoor key off, deleted it and the user, and restored invocation logging. The original key was not touched.', match: (e) => Boolean(e.responder) },
    ],
  },
  'CA-1040': {
    title: 'Stolen workload session tried to break into data-platform',
    category: 'Credential theft',
    technical: 'EKS web-identity session exfiltrated over Tor; cross-account AssumeRole attempts',
    targets: [{ name: 'OrganizationAccountAccessRole', kind: 'Role in data-platform', outcome: 'blocked', note: '6 attempts denied' }, { name: 'payments-ledger, merchant-profiles', kind: 'DynamoDB tables', outcome: 'unknown', note: 'Readable by the session; no data events' }],
    steps: [
      { stage: 'c2', short: 'Tor channel', title: 'A pod opened a hidden channel to the Tor network', detail: 'From 10.0.42.17: one connection every 60 seconds for 52 minutes (VPC Flow Logs).', match: (e) => e.source === 'vpc-flow' },
      { stage: 'credential', short: 'Session stolen', title: 'The pod\'s AWS session was used from Tor', detail: 'The same Tor address used the session issued to fraud-scoring-api.', match: is('GetCallerIdentity') },
      { stage: 'recon', short: 'Access probed', title: 'Probed tables, buckets and roles', detail: 'All four calls denied.', match: is('ListTables', 'DescribeTable', 'ListBuckets', 'ListRoles') },
      { stage: 'lateral', short: 'Account hop', title: 'Tried 6 times to break into data-platform', detail: 'AssumeRole into OrganizationAccountAccessRole - denied every time.', match: is('AssumeRole'), accounts: [P, D] },
      { stage: 'theft', short: 'Table reads?', title: 'May have read two DynamoDB tables', detail: 'The session is allowed item reads on payments-ledger and merchant-profiles. DynamoDB data events were not in the logs, so this cannot be ruled out.', match: () => false, outcome: 'unknown', accounts: [P] },
    ],
  },
  'CA-1039': {
    title: 'A pipeline gave itself power over every role',
    category: 'Privilege escalation',
    technical: 'CI role self-modification: inline policy granting iam:PassRole on *',
    targets: [{ name: 'Every IAM role in prod-core', kind: 'iam:PassRole *', outcome: 'succeeded', note: 'Not used yet' }],
    steps: [
      { stage: 'entry', short: 'Build started', title: 'GitHub Actions started a build from main', detail: 'Build terraform-apply:4812, the usual pipeline.', match: is('StartBuild'), outcome: 'seen' },
      { stage: 'recon', short: 'Policy read', title: 'The build read its own role policy', detail: 'terraform-runner / tf-runner-base.', match: is('GetRolePolicy'), outcome: 'seen' },
      { stage: 'escalation', short: 'Self-escalation', title: 'The role granted itself iam:PassRole on every role', detail: 'Anyone who can change this pipeline can now run code as any role in prod-core.', match: is('PutRolePolicy') },
      { stage: 'impact', short: 'Not used yet', title: 'Not used yet', detail: 'No role has been passed with the new permission since.', match: () => false, outcome: 'none' },
    ],
  },
  'CA-1038': {
    title: 'Leaked key tested for sending phishing email',
    category: 'Leaked credential',
    technical: 'Amazon SES abuse reconnaissance with a leaked IAM access key',
    targets: [{ name: 'Amazon SES', kind: 'Email sending', outcome: 'blocked', note: 'Sending could not be enabled' }],
    steps: [
      { stage: 'entry', short: 'Key leaked', title: 'An access key leaked in a repository', detail: (inc) => `${inc.leak_where ?? 'A repository'} - ${inc.leak_before_window ? 'before this assessment window' : 'inside this assessment window'}.`, match: () => false, outcome: 'exposed' },
      { stage: 'entry', short: 'Key used', title: 'Used from an offshore hosting network', detail: 'Seychelles, a range known for SES-abuse tooling.', match: is('GetCallerIdentity') },
      { stage: 'recon', short: 'Email limits', title: 'Checked how much email it could send', detail: 'Sending quota, account status and verified senders - all denied.', match: is('GetSendQuota', 'GetAccount', 'ListIdentities') },
      { stage: 'impact', short: 'Sending on', title: 'Tried to switch email sending on', detail: 'Denied. Nothing was sent.', match: is('UpdateAccountSendingEnabled') },
      { stage: 'recon', short: 'Access probed', title: 'Probed other services', detail: 'IAM, SNS, S3 and EC2 - all denied.', match: is('ListUsers', 'ListTopics', 'ListBuckets', 'DescribeRegions') },
    ],
  },
};

function stepsOf(inc) {
  const marks = state().steps[inc.id] ?? {};
  return (STEPS[inc.id] ?? []).map((s) => {
    let done = marks[s.key] ?? null;
    if (s.action === 'deactivate_key' && inc.entry.credential_id) {
      const off = keyDeactivated(inc.entry.credential_id) ?? keyRotated(inc.entry.credential_id);
      done = off ? { at: off.at ? new Date(off.at).toISOString() : null, by: off.by_name ?? off.by ?? null, via: off.via === 'vault' ? 'Rotated in Vault' : 'Key deactivated' } : null;
    }
    if (s.done_by_log) {
      const ev = model().events.find((e) => e.incident === inc.id && e.responder && (s.key === 'backdoor' ? e.event_name === 'DeleteUser' : e.event_name === 'PutModelInvocationLoggingConfiguration'));
      if (ev) done = { at: iso(ev.at), by: person('raju').name, via: 'Seen in CloudTrail' };
    }
    return { ...s, done };
  });
}

function statusOf(inc, steps) {
  if (steps.length && steps.every((s) => s.done)) return 'closed';
  if (steps.some((s) => s.critical && s.done)) return 'contained';
  if (inc.verdict === 'review') return 'review';
  return 'open';
}

export function markStep(incidentId, key, done, user) {
  const st = state();
  st.steps[incidentId] ??= {};
  if (done) st.steps[incidentId][key] = { at: iso(Date.now()), by: user?.full_name ?? user?.email ?? 'someone', via: 'Marked done' };
  else delete st.steps[incidentId][key];
  save();
}

/* ── Read models ───────────────────────────────────────────────────────── */
const PRINCIPAL_OUT = (p) => (p ? { type: p.type, name: p.name, arn: p.arn, account_id: p.account_id, access_key_id: p.access_key_id ?? null, deleted: Boolean(p.deleted), human: Boolean(p.human) } : null);

export function eventOut(e, { raw = false } = {}) {
  const rule = e.rule ? RULES[e.rule] : null;
  const out = {
    id: e.id,
    incident_id: e.incident,
    at: iso(e.at),
    end_at: e.span_ms ? iso(e.at + e.span_ms) : null,
    source: e.source,
    service: e.service,
    event_name: e.event_name,
    account_id: e.account_id,
    account_name: e.account_id ? acct(e.account_id) : null,
    region: e.region ?? null,
    principal: PRINCIPAL_OUT(e.principal),
    source_ip: e.source_ip ?? null,
    network: e.source_ip && NETWORKS[e.source_ip] ? NETWORKS[e.source_ip] : null,
    dest_ip: e.dest_ip ?? null,
    user_agent: e.user_agent ?? null,
    outcome: e.outcome,
    error_code: e.error_code ?? null,
    error_message: e.error_message ?? null,
    count: e.count,
    bytes: e.bytes ?? null,
    resource: e.resource ?? null,
    summary: e.summary ?? null,
    phase: e.phase ?? null,
    responder: Boolean(e.responder),
    rule: rule ? { id: e.rule, name: rule.name, tactic: rule.tactic, technique: rule.technique } : null,
    disposition: e.disposition ?? null,
  };
  if (raw) out.raw = rawRecord(e);
  return out;
}

/* The record as it sits in the source, for the evidence drawer. */
function rawRecord(e) {
  if (e.source === 'vpc-flow') {
    const start = Math.floor(e.at / 1000);
    return { format: 'vpc-flow-v2', lines: Array.from({ length: Math.min(6, e.count) }, (_, k) => `2 ${e.account_id} ${e.interface_id} ${e.source_ip} ${e.dest_ip} ${41822 + k * 7} ${e.dest_port} 6 ${11 + (k % 3)} ${2100 + k * 13} ${start + k * 60} ${start + k * 60 + 58} ACCEPT OK`), note: `${e.count} records like these; ${e.count - Math.min(6, e.count)} more not shown.` };
  }
  if (e.source === 's3-access') {
    const d = new Date(e.at);
    const ts = `[${String(d.getUTCDate()).padStart(2, '0')}/${d.toLocaleString('en', { month: 'short', timeZone: 'UTC' })}/${d.getUTCFullYear()}:${d.toISOString().slice(11, 19)} +0000]`;
    return { format: 's3-server-access-log', lines: [0, 1, 2].map((k) => `8f6c1d0e2b7a4c39 ${e.resource} ${ts} ${e.source_ip} ${e.principal?.arn} ${e.request_id.replace(/-/g, '').slice(0, 16).toUpperCase()} REST.GET.OBJECT settlements/2026/11/settlement_${String(1000 + k * 37).padStart(5, '0')}.parquet "GET /settlements/2026/11/settlement_${String(1000 + k * 37).padStart(5, '0')}.parquet HTTP/1.1" 200 - ${2280000 + k * 4119} ${2280000 + k * 4119} ${31 + k} ${12 + k} "-" "${e.user_agent}" - Zm9yZW5zaWNz SigV4 TLS_AES_128_GCM_SHA256 AuthHeader ${e.resource}.s3.${e.region}.amazonaws.com TLSv1.3 - -`), note: `${e.count.toLocaleString('en')} lines like these.` };
  }
  if (e.source === 'code-scan') {
    return { format: 'exposure-finding', record: { repository: 'DATA/airflow-dags', branch: 'master', file: 'dags/s3_export.py', line: 41, detector: 'AWS', verified: true, committed_at: iso(e.at) } };
  }
  const p = e.principal;
  const userIdentity = !p
    ? null
    : p.type === 'WebIdentityUser'
      ? { type: 'WebIdentityUser', principalId: `arn:aws:iam::${p.account_id}:oidc-provider/oidc.eks.${e.region}.amazonaws.com/id/${hashB32('eks/fraud', 32)}:sts.amazonaws.com:${p.name}`, userName: p.name, identityProvider: `arn:aws:iam::${p.account_id}:oidc-provider/oidc.eks.${e.region}.amazonaws.com/id/${hashB32('eks/fraud', 32)}` }
      : p.type === 'IAMUser'
      ? { type: 'IAMUser', principalId: `AIDA${hashB32(`user/${p.name}`, 17)}`, arn: p.arn, accountId: p.account_id, accessKeyId: p.access_key_id, userName: p.name }
      : { type: 'AssumedRole', principalId: `AROA${hashB32(`role/${p.name.split('/')[0]}`, 17)}:${p.name.split('/').pop()}`, arn: p.arn, accountId: p.account_id, accessKeyId: p.access_key_id ?? undefined, sessionContext: { sessionIssuer: { type: 'Role', arn: `arn:aws:iam::${p.account_id}:role/${p.name.startsWith('AWSReservedSSO_') ? 'aws-reserved/sso.amazonaws.com/ap-south-1/' : ''}${p.name.split('/')[0]}`, accountId: p.account_id, userName: p.name.split('/')[0] }, attributes: { creationDate: iso(e.at - 23 * MIN), mfaAuthenticated: 'false' } } };
  const record = {
    eventVersion: '1.10',
    userIdentity,
    eventTime: iso(e.at).replace(/\.\d+Z$/, 'Z'),
    eventSource: e.service,
    eventName: e.event_name,
    awsRegion: e.region,
    sourceIPAddress: e.source_ip,
    userAgent: e.user_agent,
    ...(e.error_code ? { errorCode: e.error_code, errorMessage: e.error_message } : {}),
    requestParameters: e.request ?? (e.resource ? { bucketName: e.resource } : null),
    responseElements: e.error_code ? null : (e.response ?? null),
    ...(e.additional ? { additionalEventData: e.additional } : {}),
    requestID: e.request_id,
    eventID: e.event_id,
    readOnly: /^(Get|List|Describe|Head|Lookup|Decrypt|GenerateDataKey|AssumeRole|InvokeModel|Converse|Search)/.test(e.event_name),
    eventType: e.event_name === 'ConsoleLogin' ? 'AwsConsoleSignIn' : 'AwsApiCall',
    managementEvent: e.source !== 'cloudtrail-data',
    recipientAccountId: e.account_id,
    eventCategory: e.source === 'cloudtrail-data' ? 'Data' : 'Management',
    tlsDetails: { tlsVersion: 'TLSv1.3', cipherSuite: 'TLS_AES_128_GCM_SHA256', clientProvidedHostHeader: `${e.service.split('.')[0]}.${e.region}.amazonaws.com` },
  };
  return { format: e.source === 'cloudtrail-data' ? 'cloudtrail-data-event' : 'cloudtrail', record, note: e.count > 1 ? `One of ${e.count.toLocaleString('en')} identical calls between ${iso(e.at).slice(11, 19)} and ${iso(e.at + (e.span_ms ?? 0)).slice(11, 19)} UTC.` : null };
}

function incidentSummary(inc) {
  const steps = stepsOf(inc);
  const status = statusOf(inc, steps);
  const ident = estate().identities.find((i) => i.id === inc.entry.identity_id);
  const contained = steps.find((s) => s.critical && s.done)?.done?.at ?? null;
  return {
    id: inc.id,
    title: inc.title,
    severity: inc.severity,
    verdict: inc.verdict,
    status,
    first_at: iso(inc.first_at),
    last_attacker_at: inc.last_attacker_at ? iso(inc.last_attacker_at) : null,
    contained_at: contained,
    dwell_ms: (contained ? Date.parse(contained) : NOW) - inc.first_at,
    entry: { ...inc.entry, identity_name: ident?.name ?? null, identity_type: ident?.identity_type ?? null, account_id: ident?.account_id ?? null, account_name: ident ? acct(ident.account_id) : null, provider: 'aws' },
    accounts: inc.accounts.map((id) => ({ id, name: acct(id) })),
    ips: inc.ips.map((ip) => ({ ip, ...NETWORKS[ip] })),
    tactics: inc.tactics,
    techniques: inc.techniques,
    event_rows: inc.event_rows,
    event_count: inc.event_count,
    denied: inc.denied,
    sources: inc.sources,
    regions: inc.regions,
    steps_total: steps.length,
    steps_done: steps.filter((s) => s.done).length,
    steps,
    rules: inc.rules,
  };
}

export function incidents() {
  return model().incidents.map(incidentSummary);
}

export function incident(id) {
  const inc = model().incidents.find((x) => x.id === id);
  if (!inc) return null;
  const events = model().events.filter((e) => e.incident === id).map((e) => eventOut(e));
  const steps = stepsOf(inc);
  const identities = new Map();
  const add = (i, role) => i && !identities.has(i.id) && identities.set(i.id, { id: i.id, name: i.name, type: i.identity_type, account_id: i.account_id, account_name: acct(i.account_id), role });
  add(estate().identities.find((i) => i.id === inc.entry.identity_id), 'Entry point');
  if (id === 'CA-1041') add(idn('svc-tally-sync'), 'Targeted (key creation refused)');
  if (id === 'CA-1039') add(idn('gha-payments-api-deploy'), 'Started the build');
  const credentials = [];
  if (inc.entry.credential_id) {
    const c = estate().credentials.find((x) => x.id === inc.entry.credential_id);
    if (c) credentials.push({ id: c.id, name: c.name, type: c.credential_type, access_key_id: c.access_key_id ?? null, role: 'Used by the attacker', status: keyDeactivated(c.id) ? 'inactive' : c.status, age_days: c.age_days });
  }
  if (inc.backdoor) credentials.push({ id: null, name: `svc-backup-sync · ${inc.backdoor.access_key_id.slice(0, 4)}…${inc.backdoor.access_key_id.slice(-4)}`, type: 'access_key', access_key_id: inc.backdoor.access_key_id, role: 'Created by the attacker', status: 'deleted', age_days: null });
  if (id === 'CA-1040') credentials.push({ id: null, name: `Session ${inc.entry.access_key_id.slice(0, 4)}…${inc.entry.access_key_id.slice(-4)}`, type: 'session', access_key_id: inc.entry.access_key_id, role: 'Stolen web-identity session', status: 'expires within 1 h of issue', age_days: null });
  return {
    ...incidentSummary(inc),
    summary: inc.summary,
    impact: inc.impact,
    data_classes: inc.data_classes,
    exposure_finding: inc.exposure_finding ?? null,
    events,
    steps,
    identities: [...identities.values()],
    credentials,
    rules: inc.rules.map((x) => ({ id: x, ...RULES[x], hits: model().events.filter((e) => e.incident === id && e.rule === x).reduce((s, e) => s + e.count, 0) })),
  };
}

export function event(id) {
  const e = model().events.find((x) => x.id === id);
  return e ? eventOut(e, { raw: true }) : null;
}

export function allEvents() {
  return model().events;
}

/* ── Log sources the customer provided ─────────────────────────────────── */
const BASE_SOURCES = [
  { key: 'cloudtrail', name: 'CloudTrail management events', location: 's3://dpa-cloudtrail-archive/AWSLogs/o-7k2v9x4q1m/', format: 'Organization trail, JSON.gz', accounts: ACCOUNTS, regions: 'All regions', records: 14862317, status: 'complete' },
  { key: 'cloudtrail-data', name: 'CloudTrail data events (S3)', location: 's3://dpa-cloudtrail-archive/AWSLogs/o-7k2v9x4q1m/ (data events)', format: 'Organization trail, JSON.gz', accounts: [D], regions: 'eu-west-1', records: 3904118, status: 'partial', gap: 'Only dpa-data-lake-raw and dpa-data-lake-curated have data events; other buckets and accounts do not.' },
  { key: 's3-access', name: 'S3 server access logs', location: 's3://dpa-s3-access-logs/dpa-data-lake-raw/', format: 'Server access log lines', accounts: [D], regions: 'eu-west-1', records: 2118442, status: 'complete' },
  { key: 'vpc-flow', name: 'VPC Flow Logs', location: 's3://dpa-vpc-flow-logs/vpc-0b7e1a2c94d3f5168/', format: 'Version 2, Parquet, hourly partitions', accounts: [P], regions: 'ap-south-1', records: 96410552, status: 'complete' },
  { key: 'credential-report', name: 'IAM credential report', location: 'Uploaded: credential-report-{account}.csv (4 files)', format: 'CSV', accounts: ACCOUNTS, regions: 'Global', records: estate().identities.filter((i) => String(i.identity_type).startsWith('iam_user')).length + 4, status: 'complete' },
  { key: 'bedrock', name: 'Bedrock model invocation logs', location: 's3://dpa-bedrock-invocation-logs/AWSLogs/482915736104/BedrockModelInvocationLogs/', format: 'JSON.gz', accounts: [P], regions: 'us-east-1', records: 61240, status: 'gap', gap: 'Missing for 24.6 hours: logging was deleted by the attacker (CA-1041) and restored during containment.' },
];
const NOT_PROVIDED = [
  { key: 'dynamodb-data', name: 'DynamoDB data events', why: 'Item-level reads by the stolen pod session (CA-1040) cannot be confirmed or ruled out.' },
  { key: 'guardduty', name: 'GuardDuty findings export', why: 'Optional: would add AWS-side threat-intel verdicts to the IPs above.' },
];

export function sources() {
  const added = state().sources.map((s) => {
    const age = Date.now() - Date.parse(s.added_at);
    return { ...s, status: age > 20000 ? 'complete' : 'processing', records: age > 20000 ? s.records : null };
  });
  return {
    sources: [...BASE_SOURCES.map((s) => ({ ...s, accounts: s.accounts.map((id) => ({ id, name: acct(id) })) })), ...added],
    not_provided: NOT_PROVIDED,
  };
}

export function addSource(body, user) {
  const kinds = { cloudtrail: 'CloudTrail management events', 'cloudtrail-data': 'CloudTrail data events', 's3-access': 'S3 server access logs', 'vpc-flow': 'VPC Flow Logs', 'credential-report': 'IAM credential report', bedrock: 'Bedrock model invocation logs', 'event-history': 'CloudTrail event history export', 'lake-csv': 'CloudTrail Lake export' };
  const location = String(body.location ?? '').trim();
  if (!kinds[body.type]) return { error: 'Choose what kind of log this is.' };
  if (!/^s3:\/\/[a-z0-9.-]{3,63}(\/.*)?$/.test(location) && !/\.(json|jsonl|gz|csv|parquet|log)$/i.test(location)) return { error: 'Give an S3 location (s3://bucket/prefix/) or the name of an uploaded file (.json, .json.gz, .csv, .parquet, .log).' };
  const r = rng(location.length * 977 + location.charCodeAt(location.length - 1));
  const row = { key: `added_${Date.now().toString(36)}`, name: kinds[body.type], location, format: location.startsWith('s3://') ? 'S3 prefix' : 'Uploaded file', accounts: [], regions: '-', records: r.int(40000, 900000), added_at: iso(Date.now()), added_by: user?.full_name ?? null, added: true };
  state().sources.push(row);
  save();
  return { data: row };
}

/* ── Overview ─────────────────────────────────────────────────────────── */
export function overview() {
  const list = incidents();
  const m = model();
  const attackerIps = [...new Set(m.incidents.flatMap((i) => i.ips))];
  const confirmed = list.filter((i) => i.verdict === 'confirmed');
  const first = list.length ? Math.min(...list.map((i) => Date.parse(i.first_at))) : null;
  /* Daily volume: what each source holds per day, and what was flagged. */
  const r = rng(7311);
  const days = [];
  const srcs = BASE_SOURCES.filter((s) => ['cloudtrail', 'cloudtrail-data', 's3-access', 'vpc-flow'].includes(s.key));
  const totals = Object.fromEntries(srcs.map((s) => [s.key, 0]));
  for (let d = WINDOW_DAYS - 1; d >= 0; d -= 1) {
    const dayStart = Math.floor((NOW - d * DAY) / DAY) * DAY;
    const weekend = [0, 6].includes(new Date(dayStart).getUTCDay());
    const row = { date: iso(dayStart).slice(0, 10), flagged: 0, incidents: [] };
    for (const s of srcs) {
      const v = Math.round((s.records / WINDOW_DAYS) * (weekend ? 0.72 : 1.08) * (0.9 + r.next() * 0.2));
      row[s.key] = v;
      totals[s.key] += v;
    }
    for (const e of m.events) {
      if (e.at >= dayStart && e.at < dayStart + DAY && (e.incident || e.disposition)) {
        row.flagged += e.count;
        if (e.incident && !row.incidents.includes(e.incident)) row.incidents.push(e.incident);
      }
    }
    days.push(row);
  }
  /* Scale each source so its days add up to the record count it reports. */
  for (const s of srcs) {
    const f = s.records / totals[s.key];
    let sum = 0;
    for (const d of days) sum += (d[s.key] = Math.round(d[s.key] * f));
    days[days.length - 1][s.key] += s.records - sum;
  }
  const tactics = TACTICS.map((t) => ({ tactic: t, incidents: list.filter((i) => i.tactics.includes(t)).map((i) => i.id), hits: m.events.filter((e) => e.incident && e.rule && RULES[e.rule].tactic === t).reduce((s, e) => s + e.count, 0) }));
  const records = BASE_SOURCES.reduce((s, x) => s + x.records, 0);
  return {
    analysis: { window_start: iso(WINDOW.start), window_end: iso(WINDOW.end), analyzed_at: iso(ANALYZED_AT), duration_seconds: ANALYSIS_SECONDS, records, accounts: ACCOUNTS.map((id) => ({ id, name: acct(id) })), sources: BASE_SOURCES.length },
    verdict: {
      compromised: confirmed.length > 0,
      confirmed: confirmed.length,
      attempted: list.filter((i) => i.verdict === 'attempted').length,
      review: list.filter((i) => i.verdict === 'review').length,
      accounts_affected: [...new Set(confirmed.flatMap((i) => i.accounts.map((a) => a.id)))].map((id) => ({ id, name: acct(id) })),
      first_malicious_at: first ? iso(first) : null,
      open: list.filter((i) => i.status === 'open' || i.status === 'review').length,
      contained: list.filter((i) => i.status === 'contained' || i.status === 'closed').length,
      attacker_ips: attackerIps.length,
      identities: new Set(m.incidents.map((i) => i.entry.identity_id)).size,
      flagged_events: m.events.filter((e) => e.incident).reduce((s, e) => s + e.count, 0),
    },
    incidents: list,
    days,
    tactics,
    gaps: [...BASE_SOURCES.filter((s) => s.gap).map((s) => ({ name: s.name, why: s.gap })), ...NOT_PROVIDED.map((s) => ({ name: s.name, why: `Not provided. ${s.why}` }))],
  };
}

/* ── Detections and indicators ────────────────────────────────────────── */
/* Findings: one per rule and incident (or reviewed hit), with the evidence behind it. */
export function findings() {
  const m = model();
  const groups = new Map();
  for (const e of m.events) {
    if (!e.rule) continue;
    const k = `${e.rule}|${e.incident ?? 'none'}`;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(e);
  }
  const W = { critical: 4, high: 3, medium: 2, low: 1 };
  return [...groups.entries()]
    .map(([k, evs]) => {
      const [rule, inc] = k.split('|');
      const rl = RULES[rule];
      const uniq = (f) => [...new Set(evs.map(f).filter(Boolean))];
      const expected = evs.every((e) => e.disposition);
      return {
        id: `${rule}:${inc}`,
        rule,
        name: rl.name,
        description: RULE_DESCRIPTION[rule],
        severity: expected ? 'low' : RULE_SEVERITY[rule],
        tactic: rl.tactic,
        technique: rl.technique,
        technique_name: rl.technique_name,
        incident_id: inc === 'none' ? null : inc,
        expected,
        disposition: expected ? evs[0].disposition : null,
        first_at: iso(evs[0].at),
        last_at: iso(Math.max(...evs.map((e) => e.at + (e.span_ms ?? 0)))),
        events: evs.reduce((s2, e) => s2 + e.count, 0),
        evidence: evs.map((e) => e.id),
        details: {
          ip: uniq((e) => e.source_ip),
          dest: uniq((e) => e.dest_ip),
          key: uniq((e) => e.principal?.access_key_id),
          principal: uniq((e) => e.principal?.arn),
          region: uniq((e) => e.region),
          resource: uniq((e) => e.resource),
          user_agent: uniq((e) => e.user_agent),
        },
      };
    })
    .sort((a, b) => W[b.severity] - W[a.severity] || Date.parse(a.first_at) - Date.parse(b.first_at));
}

export function detections() {
  const m = model();
  return Object.entries(RULES)
    .map(([id, rl]) => {
      const hits = m.events.filter((e) => e.rule === id);
      return {
        id,
        ...rl,
        hits: hits.reduce((s, e) => s + e.count, 0),
        rows: hits.length,
        incidents: [...new Set(hits.map((e) => e.incident).filter(Boolean))],
        expected: hits.filter((e) => e.disposition).length,
        last_at: hits.length ? iso(Math.max(...hits.map((e) => e.at))) : null,
      };
    })
    .filter((d) => d.hits > 0);
}

export function indicators() {
  const m = model();
  const ips = Object.entries(NETWORKS).map(([ip, n]) => {
    const evs = m.events.filter((e) => e.source_ip === ip || e.dest_ip === ip);
    return { type: 'ip', value: ip, ...n, events: evs.reduce((s, e) => s + e.count, 0), first_at: evs.length ? iso(evs[0].at) : null, last_at: evs.length ? iso(evs.at(-1).at) : null, incidents: [...new Set(evs.map((e) => e.incident))] };
  });
  const keys = [];
  for (const inc of m.incidents) {
    if (inc.entry.access_key_id) {
      const evs = m.events.filter((e) => e.principal?.access_key_id === inc.entry.access_key_id && !e.responder);
      keys.push({ type: 'access_key', value: inc.entry.access_key_id, role: inc.id === 'CA-1040' ? 'Stolen session' : 'Entry key', identity_id: inc.entry.identity_id, credential_id: inc.entry.credential_id, events: evs.reduce((s, e) => s + e.count, 0), incidents: [inc.id] });
    }
    if (inc.backdoor) keys.push({ type: 'access_key', value: inc.backdoor.access_key_id, role: 'Created by the attacker (deleted)', identity_id: null, credential_id: null, events: m.events.filter((e) => e.principal?.access_key_id === inc.backdoor.access_key_id).reduce((s, e) => s + e.count, 0), incidents: [inc.id] });
  }
  const uas = [...new Set(m.events.filter((e) => e.incident && e.source_ip && NETWORKS[e.source_ip]).map((e) => e.user_agent))].map((ua) => ({ type: 'user_agent', value: ua, events: m.events.filter((e) => e.user_agent === ua && e.source_ip && NETWORKS[e.source_ip]).reduce((s, e) => s + e.count, 0), incidents: [...new Set(m.events.filter((e) => e.user_agent === ua && e.incident).map((e) => e.incident))] }));
  const artefacts = [
    { type: 'iam_user', value: 'svc-backup-sync', note: 'Backdoor user with AdministratorAccess (deleted)', incidents: ['CA-1041'] },
    { type: 's3_object', value: 's3://dpa-data-lake-raw/settlements/2026/README-RECOVER-YOUR-FILES.txt', note: 'Ransom note', incidents: ['CA-1042'] },
    { type: 's3_object', value: 's3://dpa-data-lake-curated/README-RECOVER-YOUR-FILES.txt', note: 'Ransom note', incidents: ['CA-1042'] },
    { type: 'sse_c_key', value: 'pV2F1c3QtYXR0YWNrZXIta2V5LW1kNQ==', note: 'MD5 of the attacker\'s SSE-C key (x-amz-server-side-encryption-customer-key-MD5)', incidents: ['CA-1042'] },
    { type: 'iam_policy', value: 'terraform-runner / tf-runner-extra', note: 'Inline policy allowing iam:PassRole on *', incidents: ['CA-1039'] },
  ];
  return { ips, keys, user_agents: uas, artefacts };
}

export { WINDOW_DAYS };

/* ── Attack read models (the Compromise assessment screens) ───────────── */
const RANK = { succeeded: 4, partial: 3, exposed: 3, unknown: 2, blocked: 1, seen: 0, none: 0, response: 0 };
const isCall = (e) => !['code-scan', 'vpc-flow'].includes(e.source);

function storyOf(inc) {
  const st = STORIES[inc.id];
  const mine = model().events.filter((e) => e.incident === inc.id);
  return st.steps.map((step, k) => {
    const evs = mine.filter(step.match);
    const denied = evs.filter((e) => isCall(e) && e.error_code).length;
    const calls = evs.filter(isCall).length;
    let outcome = step.outcome;
    if (!outcome) outcome = step.stage === 'response' ? 'response' : !evs.length ? 'none' : !calls && evs.every((e) => e.source === 'code-scan') ? 'exposed' : calls && denied === calls ? 'blocked' : denied ? 'partial' : 'succeeded';
    const accounts = step.accounts ?? [...new Set(evs.map((e) => e.account_id).filter(Boolean))];
    return {
      n: k + 1,
      stage: step.stage,
      stage_label: STAGES[step.stage],
      short: step.short,
      title: step.title,
      detail: typeof step.detail === 'function' ? step.detail(inc) : step.detail,
      outcome,
      at: evs.length ? iso(evs[0].at) : null,
      end_at: evs.length ? iso(Math.max(...evs.map((e) => e.at + (e.span_ms ?? 0)))) : null,
      calls: evs.reduce((s2, e) => s2 + e.count, 0),
      evidence: evs.map((e) => e.id),
      accounts,
    };
  });
}

function outcomeOf(inc, story) {
  if (inc.verdict === 'review') return 'review';
  return story.some((s) => ['theft', 'impact', 'persistence', 'escalation', 'evasion'].includes(s.stage) && s.outcome === 'succeeded') ? 'succeeded' : 'blocked';
}

/* Activity in bursts: events closer than 2 h belong to one bar of the lane. */
function lanesOf(inc) {
  const evs = model().events.filter((e) => e.incident === inc.id).sort((a, b) => a.at - b.at);
  const out = [];
  for (const e of evs) {
    const end = e.at + (e.span_ms ?? 0);
    const kind = e.source === 'code-scan' ? 'leak' : e.responder ? 'response' : 'attack';
    const last = [...out].reverse().find((x) => x.kind === kind);
    if (last && e.at - last.end <= 2 * HOUR) {
      last.end = Math.max(last.end, end);
      last.calls += e.count;
    } else out.push({ start: e.at, end, calls: e.count, kind });
  }
  return out.map((x) => ({ start: iso(x.start), end: iso(x.end), calls: x.calls, kind: x.kind }));
}

function attackSummary(inc) {
  const base = incidentSummary(inc);
  const st = STORIES[inc.id];
  const story = storyOf(inc);
  const exposures = base.steps.filter((s) => s.risk && !s.done).map((s) => ({ attack: inc.id, text: s.risk, step: s.key }));
  return {
    ...base,
    title: st.title,
    category: st.category,
    technical: st.technical,
    outcome: outcomeOf(inc, story),
    story: story.map(({ n, stage, stage_label, short, title, outcome, at }) => ({ n, stage, stage_label, short, title, outcome, at })),
    exposures,
    damage: inc.impact,
    lanes: lanesOf(inc),
  };
}

export function attacksOverview() {
  const attacks = model().incidents.map(attackSummary);
  const ov = overview();
  const cov = coverage();
  /* How far attackers got, per account and stage: the worst outcome seen. */
  const matrix = ov.analysis.accounts.map((a) => {
    const cells = Object.fromEntries(DEPTH.map((d) => [d, null]));
    for (const inc of model().incidents) {
      for (const step of storyOf(inc)) {
        const col = DEPTH_OF[step.stage] ?? step.stage;
        if (!DEPTH.includes(col) || !step.accounts.includes(a.id)) continue;
        if (['none', 'seen', 'response'].includes(step.outcome)) continue;
        const prev = cells[col];
        const seen = prev?.attacks ?? [];
        const mine = seen.find((x) => x.id === inc.id);
        if (mine) {
          if (RANK[step.outcome] > RANK[mine.outcome]) Object.assign(mine, { outcome: step.outcome, step: step.title });
        } else seen.push({ id: inc.id, outcome: step.outcome, step: step.title });
        if (!prev || RANK[step.outcome] > RANK[prev.outcome]) cells[col] = { outcome: step.outcome, attack: inc.id, title: step.title, attacks: seen };
        else prev.attacks = seen;
      }
    }
    /* What the assessment could see for this account, and what it could not:
       a stage with nothing in it means "not seen", which is only as good as
       the logs behind it. */
    const best = {};
    for (const r of cov.rows) {
      const lvl = r.cells[a.id];
      const rank = { full: 3, partial: 2, pending: 1, missing: 0 }[lvl] ?? 0;
      if (!best[r.name] || rank > best[r.name].rank) best[r.name] = { name: r.name, level: lvl, rank };
    }
    const logs = Object.values(best).filter((x) => x.rank >= 2).map((x) => ({ name: x.name, partial: x.level === 'partial' }));
    const blind = [...Object.values(best).filter((x) => x.rank < 2).map((x) => x.name), ...cov.not_provided.filter((x) => !/^Optional/.test(x.why)).map((x) => x.name)];
    return { account: a, cells, logs, blind };
  });
  const cleared = model().events.filter((e) => e.disposition).map((e) => eventOut(e));
  return {
    analysis: ov.analysis,
    verdict: {
      breached: attacks.some((x) => x.outcome === 'succeeded'),
      succeeded: attacks.filter((x) => x.outcome === 'succeeded').length,
      blocked: attacks.filter((x) => x.outcome === 'blocked').length,
      review: attacks.filter((x) => x.outcome === 'review').length,
      accounts_breached: [...new Set(attacks.filter((x) => x.outcome === 'succeeded').flatMap((x) => x.accounts.map((a) => a.id)))].map((id) => ({ id, name: acct(id) })),
      first_at: ov.verdict.first_malicious_at,
      exposures: attacks.flatMap((x) => x.exposures.map((e) => ({ ...e, severity: x.severity, title: x.title }))),
    },
    depth: DEPTH.map((d) => ({ key: d, label: STAGES[d] })),
    matrix,
    attacks,
    cleared: { count: cleared.length, rule: RULES['CA-IA-04'].name, who: cleared[0]?.principal?.name ?? null, note: cleared[0]?.disposition?.note ?? null, by: cleared[0]?.disposition?.by ?? null, last_at: cleared.at(-1)?.at ?? null },
    window: { start: iso(WINDOW.start), end: iso(WINDOW.end) },
  };
}

export function attackDetail(id) {
  const inc = model().incidents.find((x) => x.id === id);
  if (!inc) return null;
  const sum = attackSummary(inc);
  const full = incident(id);
  const byId = new Map(model().events.map((e) => [e.id, e]));
  const story = storyOf(inc).map((s) => ({ ...s, events: s.evidence.map((eid) => eventOut(byId.get(eid))) }));
  const st = STORIES[inc.id];
  return {
    ...sum,
    summary: inc.summary,
    story,
    plan: ['now', 'clean', 'prevent'].map((phase) => ({ phase, steps: full.steps.filter((s) => s.phase === phase) })),
    path: {
      attackers: sum.ips,
      credential: full.credentials[0] ?? null,
      identity: full.identities[0] ?? null,
      targets: st.targets,
    },
    identities: full.identities,
    credentials: full.credentials,
    techniques: inc.rules.map((r) => ({ id: RULES[r].technique, name: RULES[r].technique_name, tactic: RULES[r].tactic, seen_as: RULES[r].name, calls: model().events.filter((e) => e.incident === id && e.rule === r).reduce((s2, e) => s2 + e.count, 0) })).filter((t, k, all) => all.findIndex((x) => x.id === t.id) === k),
    exposure_finding: inc.exposure_finding ?? null,
    data_classes: inc.data_classes,
  };
}

/* The evidence log: attack evidence first; normal activity on request. */
export function evidenceLog({ attack, source, result, q, normal, limit = 100, offset = 0 } = {}) {
  let rows = model().events.filter((e) => (normal ? true : e.incident || e.disposition));
  if (attack) rows = rows.filter((e) => (attack === 'none' ? !e.incident : e.incident === attack));
  if (source) rows = rows.filter((e) => e.source === source);
  if (result === 'succeeded') rows = rows.filter((e) => !e.error_code && isCall(e) && !e.responder);
  if (result === 'blocked') rows = rows.filter((e) => e.error_code);
  if (result === 'response') rows = rows.filter((e) => e.responder);
  if (q) {
    const s2 = String(q).toLowerCase();
    rows = rows.filter((e) => [e.event_name, e.service, e.source_ip, e.dest_ip, e.principal?.arn, e.principal?.access_key_id, e.resource, e.region, e.summary].some((v) => String(v ?? '').toLowerCase().includes(s2)));
  }
  rows = [...rows].sort((a, b) => b.at - a.at);
  const titles = Object.fromEntries(Object.entries(STORIES).map(([k, v]) => [k, v.title]));
  return {
    total: rows.length,
    calls: rows.reduce((s2, e) => s2 + e.count, 0),
    events: rows.slice(Number(offset) || 0, (Number(offset) || 0) + Math.min(500, Number(limit) || 100)).map((e) => ({ ...eventOut(e), baseline: Boolean(e.baseline), attack_title: e.incident ? titles[e.incident] : null })),
    sources: [...new Set(model().events.map((e) => e.source))],
  };
}

/* Who attacked: each address with what it used, what it did and its tooling. */
const tool = (ua) => {
  if (!ua) return null;
  if (ua.startsWith('aws-cli/')) return `AWS CLI ${ua.split(' ')[0].split('/')[1]} on ${/ubuntu/i.test(ua) ? 'Ubuntu Linux' : 'Linux'}`;
  if (ua.startsWith('Boto3/')) return `Python boto3 ${ua.split(' ')[0].split('/')[1]} on ${/windows/i.test(ua) ? 'Windows' : 'Linux'}`;
  if (ua.startsWith('APN/1.0 HashiCorp')) return 'Terraform';
  return ua.split(' ')[0];
};
export function adversary() {
  const m = model();
  const titles = Object.fromEntries(Object.entries(STORIES).map(([k, v]) => [k, v.title]));
  const actors = Object.entries(NETWORKS).map(([ip, n]) => {
    const evs = m.events.filter((e) => e.source_ip === ip || e.dest_ip === ip).sort((a, b) => a.at - b.at);
    const incs = [...new Set(evs.map((e) => e.incident).filter(Boolean))];
    return {
      ip,
      ...n,
      calls: evs.reduce((s2, e) => s2 + e.count, 0),
      denied: evs.filter((e) => e.error_code).reduce((s2, e) => s2 + e.count, 0),
      first_at: evs.length ? iso(evs[0].at) : null,
      last_at: evs.length ? iso(Math.max(...evs.map((e) => e.at + (e.span_ms ?? 0)))) : null,
      attacks: incs.map((id) => ({ id, title: titles[id] })),
      credentials: [...new Set(evs.map((e) => e.principal?.access_key_id).filter(Boolean))],
      principals: [...new Set(evs.map((e) => e.principal?.name).filter(Boolean))],
      tools: [...new Set(evs.map((e) => tool(e.user_agent)).filter(Boolean))],
      regions: [...new Set(evs.map((e) => e.region).filter(Boolean))],
      services: [...new Set(evs.filter((e) => e.source !== 'vpc-flow').map((e) => e.service?.split('.')[0]).filter(Boolean))],
    };
  });
  return { actors, artefacts: indicators().artefacts.map((a) => ({ ...a, attacks: a.incidents.map((id) => ({ id, title: titles[id] })) })) };
}

/* Which log types we had for which account, and what that hides. */
export function coverage() {
  const src = sources();
  const accounts = overview().analysis.accounts;
  const rows = src.sources.map((s) => ({
    key: s.key,
    name: s.name,
    location: s.location,
    format: s.format,
    records: s.records,
    status: s.status,
    gap: s.gap ?? null,
    added: Boolean(s.added),
    added_at: s.added_at ?? null,
    added_by: s.added_by ?? null,
    /* A connected source counts for the account its path names (or all of them), once read. */
    cells: Object.fromEntries(
      accounts.map((a) => {
        if (s.added) {
          if (s.status === 'processing') return [a.id, 'pending'];
          const named = accounts.filter((x) => s.location.includes(x.id));
          return [a.id, !named.length || named.some((x) => x.id === a.id) ? 'full' : 'missing'];
        }
        return [a.id, s.accounts.some((x) => x.id === a.id) ? (s.status === 'complete' ? 'full' : 'partial') : 'missing'];
      }),
    ),
  }));
  return { accounts, rows, not_provided: src.not_provided };
}
