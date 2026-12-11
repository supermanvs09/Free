/*
 * Demo case 2: a real breach. The organisation trail for all four accounts
 * (management + S3 data events) with digest files, plus the VPC Flow Logs
 * and S3 access logs that were handed over with it. Its events are the
 * attack model in forensics.js (the same events the attack pages show), so
 * every number here agrees with them.
 */
import * as F from './forensics';
import { DAY, iso, rng } from './util';

const BASELINE_SAMPLE = 25; // normal activity is kept 1 in 25 so the demo stays light; attacker activity is complete

const SEV = { critical: 4, high: 3, medium: 2, low: 1 };
const DOWN = { critical: 'high', high: 'medium', medium: 'low', low: 'low' };

export function breachCase() {
  const r = rng(90211);
  const model = F.allEvents();
  const events = [];
  const expandOf = new Map(); // model event id → its CloudTrail records
  for (const e of model) {
    if (e.source !== 'cloudtrail' && e.source !== 'cloudtrail-data') continue;
    const base = F.eventOut(e, { raw: true }).raw?.record;
    if (!base) continue;
    const n = e.baseline ? Math.max(1, Math.round(e.count / BASELINE_SAMPLE)) : e.count;
    const span = e.span_ms ?? 0;
    const list = [];
    for (let k = 0; k < n; k += 1) {
      const t = e.at + (n > 1 ? Math.round((span * k) / (n - 1)) : 0);
      const rec = k === 0 ? base : { ...base, eventTime: iso(t).replace(/\.\d+Z$/, 'Z'), eventID: r.uuid(), requestID: r.uuid() };
      list.push(rec);
      events.push(rec);
    }
    expandOf.set(e.id, list);
  }
  events.push(...quietAccounts(r));
  events.sort((a, b) => Date.parse(a.eventTime) - Date.parse(b.eventTime));

  /* Findings: one per story step that has log evidence, in the vocabulary of the detections. */
  const overview = F.attacksOverview();
  const findings = [];
  const stories = [];
  for (const a of overview.attacks) {
    const d = F.attackDetail(a.id);
    const ids = [];
    for (const step of d.story) {
      if (step.stage === 'response') continue;
      const evs = step.events.filter((x) => x.source === 'cloudtrail' || x.source === 'cloudtrail-data');
      if (!evs.length) continue;
      const ruled = evs.find((x) => x.rule) ?? evs[0];
      const ruleId = ruled.rule?.id ?? null;
      const rule = ruleId ? F.RULES[ruleId] : null;
      const sev = evs.reduce((m, x) => (x.rule && SEV[F.RULE_SEVERITY[x.rule.id]] > SEV[m] ? F.RULE_SEVERITY[x.rule.id] : m), 'low');
      const blocked = step.outcome === 'blocked';
      const severity = blocked ? DOWN[sev] : sev;
      const records = evs.flatMap((x) => expandOf.get(x.id) ?? []);
      const p = evs[0].principal;
      const id = `${a.id}-${step.n}`;
      ids.push(id);
      findings.push({
        id,
        attack_id: a.id,
        severity,
        confidence: blocked ? 'Probable' : SEV[severity] >= 3 ? 'Confirmed' : 'Probable',
        attempted: blocked,
        title: `${blocked ? 'Attempted: ' : ''}${rule?.name ?? step.title}`,
        summary: `${step.title}. ${step.detail}`,
        actor: actorName(p),
        target: targetOf(evs, a),
        tactic: rule?.tactic ?? ruled.phase ?? F.STAGES[step.stage],
        technique: rule?.technique ?? null,
        description: ruleId ? F.RULE_DESCRIPTION[ruleId] : step.detail,
        remediation: planText(d),
        plan: d.plan,
        evidence: records,
        evidence_total: records.length,
        details: { attack: a.id, step: step.n, stage: F.STAGES[step.stage], outcome: step.outcome },
        chain: d.entry?.access_key_id ? [{ method: d.entry.how, identity: p?.arn ?? actorName(p), ip: evs[0].source_ip, time: evs[0].at, key: d.entry.access_key_id }] : null,
      });
    }
    stories.push({
      id: a.id,
      attack_id: a.id,
      title: a.title,
      severity: a.severity,
      label: a.outcome === 'succeeded' ? 'Confirmed' : a.outcome === 'blocked' ? 'Probable' : 'Possible',
      findings: ids,
    });
  }

  /* Reviewed and set aside: the office console sign-ins. */
  const cleared = model.filter((e) => e.disposition && !e.incident);
  if (cleared.length) {
    const recs = cleared.flatMap((e) => expandOf.get(e.id) ?? []);
    findings.push({
      id: 'CA-CLEARED-SIGNIN',
      severity: 'low',
      confidence: 'Probable',
      title: 'Console sign-in without MFA',
      summary: `${recs.length} console sign-ins by pranav.reddy with a password only, from 49.207.61.18.`,
      actor: actorName(cleared[0].principal),
      target: 'AWS Management Console',
      tactic: 'Initial access',
      technique: 'T1078.004',
      description: F.RULE_DESCRIPTION['CA-IA-04'],
      remediation: 'Enforce MFA on IAM users that can sign in to the console, or move people to IAM Identity Center.',
      evidence: recs,
      evidence_total: recs.length,
      cleared: { note: cleared[0].disposition.note, by: cleared[0].disposition.by },
    });
  }

  /* The files as they were handed over: one trail file per account, region and hour with activity. */
  const files = [];
  const groups = new Map();
  for (const rec of events) {
    const acct = rec.recipientAccountId;
    const hour = rec.eventTime.slice(0, 13);
    const k = `${acct}|${rec.awsRegion}|${hour}|${rec.eventCategory === 'Data' ? 'd' : 'm'}`;
    if (!groups.has(k)) groups.set(k, { acct, region: rec.awsRegion, hour, n: 0, data: rec.eventCategory === 'Data' });
    groups.get(k).n += 1;
  }
  for (const g of [...groups.values()].sort((x, y) => (x.hour < y.hour ? -1 : 1))) {
    const [y, m, dd] = g.hour.slice(0, 10).split('-');
    const stamp = `${y}${m}${dd}T${g.hour.slice(11, 13)}${String(r.int(0, 59)).padStart(2, '0')}Z`;
    files.push({
      rel_path: `AWSLogs/o-7k2v9x4q1m/${g.acct}/CloudTrail/${g.region}/${y}/${m}/${dd}/${g.acct}_CloudTrail_${g.region}_${stamp}_${r.alnum(16, 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789')}.json.gz`,
      kind: 'trail',
      format: g.data ? 'CloudTrail trail file (data events)' : 'CloudTrail trail file',
      status: 'parsed',
      account: g.acct,
      region: g.region,
      sha256: r.hex(64),
      records: g.n,
      new_events: g.n,
      size: Math.round(g.n * 212 + 380),
    });
  }
  /* Digest files: one per account and region per day, all verified. */
  const digestDays = new Map();
  for (const f of files) {
    const day = f.rel_path.split('/').slice(5, 8).join('/');
    const k = `${f.account}|${f.region}|${day}`;
    digestDays.set(k, (digestDays.get(k) ?? 0) + 1);
  }
  for (const [k, n] of digestDays) {
    const [acct, region, day] = k.split('|');
    const [y, m, dd] = day.split('/');
    files.push({ rel_path: `AWSLogs/o-7k2v9x4q1m/${acct}/CloudTrail-Digest/${region}/${y}/${m}/${dd}/${acct}_CloudTrail-Digest_${region}_org-trail_us-east-1_${y}${m}${dd}T235959Z.json.gz`, kind: 'digest', format: 'CloudTrail digest file', status: 'digest', account: acct, region, sha256: r.hex(64), records: 0, new_events: 0, size: 600 + n * 190, note: `${n} log file${n === 1 ? '' : 's'} listed, all verified` });
  }
  /* One file sent twice (the customer re-ran the copy), and the non-CloudTrail evidence. */
  const dup = files.find((f) => f.kind === 'trail' && f.records > 40);
  if (dup) files.push({ ...dup, rel_path: dup.rel_path.replace('AWSLogs/', 'AWSLogs (1)/'), status: 'duplicate', new_events: 0, note: 'Same SHA-256 as a file already in the case' });
  const W = F.WINDOW;
  for (let d = 0; d < 3; d += 1) files.push({ rel_path: `vpc-flow-logs/vpc-0b7e1a2c94d3f5168/${iso(W.end - (6 - d) * DAY).slice(0, 10)}/eni-0a4f1c9e27b3d5680.log.gz`, kind: 'other', format: 'VPC Flow Logs', status: 'other', account: '482915736104', region: 'ap-south-1', sha256: r.hex(64), records: 0, new_events: 0, size: 18_400_000 + r.int(0, 900_000), note: 'VPC Flow Logs: kept as evidence, not read for events.' });
  files.push({ rel_path: `s3-access-logs/dpa-data-lake-raw/${iso(W.end - 2 * DAY).slice(0, 10)}.log.gz`, kind: 'other', format: 'S3 server access logs', status: 'other', account: '739204185562', region: 'eu-west-1', sha256: r.hex(64), records: 0, new_events: 0, size: 4_200_000, note: 'S3 server access logs: kept as evidence, not read for events.' });

  const cov = F.coverage();
  const blind = [];
  for (const row of overview.matrix) if (row.blind?.length) blind.push(`${row.account.name}: ${row.blind.join(', ')} not provided.`);
  for (const nb of cov.not_provided ?? []) if (!/^Optional/.test(nb.why)) blind.push(`${nb.name}: ${nb.why}`);

  const end = Math.max(...events.map((x) => Date.parse(x.eventTime)));
  return {
    id: 'case_breach',
    name: 'Organisation trail - incident Dec 2026',
    created_at: iso(end + 40 * 60 * 1000),
    ran_at: iso(Date.parse(overview.analysis.analyzed_at)),
    seconds: 41.6,
    rules: 115,
    outdated: false,
    files,
    events,
    findings,
    stories,
    coverage: { blind_spots: blind },
    window: { start: iso(W.start), end: iso(W.end) },
    expandOf,
  };
}

function actorName(p) {
  if (!p) return 'unknown';
  if (p.type === 'IAMUser') return `${p.account_id}:user/${p.name}`;
  if (p.type === 'AssumedRole') return `${p.account_id}:role/${p.name.split('/')[0]}`;
  return p.arn?.replace(/^arn:aws:(iam|sts)::/, '') ?? p.name;
}

function targetOf(evs, a) {
  const res = evs.find((x) => x.resource)?.resource;
  if (res) return res;
  const svc = [...new Set(evs.map((x) => (x.service ?? '').replace('.amazonaws.com', '')))];
  return svc.length > 2 ? `${svc.length} services` : svc.join(', ') || a.title;
}

function planText(d) {
  const now = d.plan.find((p) => p.phase === 'now')?.steps ?? [];
  return now.length ? now.map((s) => s.label).join('. ') + '.' : 'See the remediation plan for this attack.';
}


/* staging and shared-services are in the organisation trail too, with no
   attacker activity: a staging ECS task and its CI, the stack set role and
   AWS Config in shared-services (sampled like the rest of the baseline). */
function quietAccounts(r) {
  const STG = '215660394871';
  const SHR = '605218934417';
  const BOTO = 'Boto3/1.35.20 md/Botocore#1.35.20 ua/2.0 os/linux#6.1.0-25-amd64 md/arch#x86_64 lang/python#3.11.2 md/pyimpl#CPython cfg/retry-mode#legacy Botocore/1.35.20';
  const key = () => `ASIA${r.alnum(16, 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567')}`;
  const role = (acct, name, session, path = '') => ({
    type: 'AssumedRole',
    principalId: `AROA${r.alnum(17, 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567')}:${session}`,
    arn: `arn:aws:sts::${acct}:assumed-role/${name}/${session}`,
    accountId: acct,
    accessKeyId: key(),
    sessionContext: { sessionIssuer: { type: 'Role', principalId: `AROA${r.alnum(17, 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567')}`, arn: `arn:aws:iam::${acct}:role/${path}${name}`, accountId: acct, userName: name }, attributes: { creationDate: '', mfaAuthenticated: 'false' } },
  });
  const svc = (invokedBy) => ({ type: 'AWSService', invokedBy });
  const rec = (t, ui, acct, region, source, name, ip, ua, req, ro = true) => ({
    eventVersion: '1.10',
    userIdentity: ui.type === 'AssumedRole' ? { ...ui, sessionContext: { ...ui.sessionContext, attributes: { creationDate: iso(t - 7 * 60000).replace(/\.\d+Z$/, 'Z'), mfaAuthenticated: 'false' } } } : ui,
    eventTime: iso(t).replace(/\.\d+Z$/, 'Z'),
    eventSource: `${source}.amazonaws.com`,
    eventName: name,
    awsRegion: region,
    sourceIPAddress: ip,
    userAgent: ua,
    requestParameters: req,
    responseElements: null,
    requestID: r.uuid(),
    eventID: r.uuid(),
    readOnly: ro,
    eventType: 'AwsApiCall',
    managementEvent: true,
    recipientAccountId: acct,
    eventCategory: 'Management',
    ...(ip.endsWith('.amazonaws.com') ? {} : { tlsDetails: { tlsVersion: 'TLSv1.3', cipherSuite: 'TLS_AES_128_GCM_SHA256', clientProvidedHostHeader: `${source}.${region}.amazonaws.com` } }),
  });
  const out = [];
  const W = F.WINDOW;
  const task = role(STG, 'payments-api-staging-task', 'a1f39c0e7d2b4f5e9c81d6b07e4a2c35');
  const qa = role(STG, 'qa-regression-runner-role', 'AWSCodeBuild-6f0e2b14-9d7a-4c3e-8b51-2a7f0c9e4d18');
  const stack = role(SHR, 'AWSCloudFormationStackSetExecutionRole', 'org-stackset-shared-services');
  const config = role(SHR, 'AWSServiceRoleForConfig', 'AWSConfig-Describe', 'aws-service-role/config.amazonaws.com/');
  for (let day = Math.floor(W.start / DAY) * DAY; day < W.end; day += DAY) {
    const at = (h, m = r.int(0, 59)) => day + h * 3600000 + m * 60000 + r.int(0, 59) * 1000;
    /* staging task: a few secret reads a day (sampled), office hours */
    for (const h of [5, 9]) {
      const t = at(h);
      if (t >= W.end || t < W.start) continue;
      out.push(rec(t - 900, svc('ecs-tasks.amazonaws.com'), STG, 'ap-south-1', 'sts', 'AssumeRole', 'ecs-tasks.amazonaws.com', 'ecs-tasks.amazonaws.com', { roleArn: `arn:aws:iam::${STG}:role/payments-api-staging-task`, roleSessionName: task.arn.split('/').pop() }));
      out.push(rec(t, task, STG, 'ap-south-1', 'secretsmanager', 'GetSecretValue', '13.235.' + r.int(2, 250) + '.' + r.int(2, 250), BOTO, { secretId: 'staging/payments/razorpay-test-key' }));
    }
    const dow = new Date(day).getUTCDay();
    if (dow >= 1 && dow <= 5) {
      const t = at(7);
      if (t < W.end && t >= W.start) out.push(rec(t, qa, STG, 'ap-south-1', 's3', 'ListObjects', '13.235.' + r.int(2, 250) + '.' + r.int(2, 250), BOTO, { bucketName: 'dpa-qa-fixtures-staging', prefix: 'regression/' }));
    }
    /* shared-services: AWS Config describes daily; the stack set role on Mondays */
    for (const region of ['us-east-1', 'ap-south-1']) {
      const t = at(3);
      if (t < W.end && t >= W.start) out.push(rec(t, config, SHR, region, 'ec2', 'DescribeSecurityGroups', 'config.amazonaws.com', 'config.amazonaws.com', { filterSet: {} }));
    }
    if (dow === 1) {
      const t = at(4, 10);
      if (t < W.end && t >= W.start) out.push(rec(t, stack, SHR, 'ap-south-1', 'cloudformation', 'DescribeStacks', 'cloudformation.amazonaws.com', 'cloudformation.amazonaws.com', { stackName: 'StackSet-org-baseline-shared-services' }));
    }
  }
  return out;
}
