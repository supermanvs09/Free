/*
 * Demo case 1: what most real assessments look like. One account
 * (prod-core), one region, the Event history export a customer pulls with
 * `aws cloudtrail lookup-events` - management events only, no digests.
 * Nothing high or critical: a handful of risky settings and one key used
 * from a network it had never used, which needs the owner to confirm.
 *
 * Every event is a full CloudTrail record. The findings point at the exact
 * events that support them.
 */
import { estate } from './seed';
import { DAY, HOUR, MIN, NOW, B32, iso, rng } from './util';

const P = '482915736104';
const R = 'ap-south-1';
const NAT = '13.233.41.207'; // prod-core NAT gateway
const TALLY_EIP = '13.233.152.9'; // EC2 running the Tally connector
const OFFICE = '49.207.61.18';
const ODD = '103.211.18.77'; // residential broadband, never seen before
const DD = '464622532012'; // Datadog's AWS account
const SSO_DEV = 'AWSReservedSSO_PaymentsDeveloper_3f1a9c2e7b5d4a60';
const SSO_DATA = 'AWSReservedSSO_DataEngineer_8c2d4e6f1a3b5c79';

const UA = {
  boto: 'Boto3/1.35.20 md/Botocore#1.35.20 ua/2.0 os/linux#5.10.226-214.880.amzn2.x86_64 md/arch#x86_64 lang/python#3.11.9 md/pyimpl#CPython exec-env/AWS_ECS_FARGATE cfg/retry-mode#legacy Botocore/1.35.20',
  node: 'aws-sdk-nodejs/2.1691.0 linux/v20.17.0 exec-env/AWS_Lambda_nodejs20.x promise',
  java: 'aws-sdk-java/2.25.60 Linux/5.10.226-214.880.amzn2.x86_64 OpenJDK_64-Bit_Server_VM/17.0.12+7-LTS Java/17.0.12 vendor/Amazon.com_Inc. io/sync http/Apache cfg/retry-mode/standard',
  go: 'aws-sdk-go-v2/1.30.3 os/linux lang/go#1.22.5 md/GOOS#linux md/GOARCH#amd64 api/sts#1.30.3',
  dd: 'Datadog/2.0 aws-sdk-go/1.55.5 (go1.22.6; linux; amd64)',
  sf: 'aws-sdk-java/1.12.705 Linux/5.4.0-1103-aws OpenJDK_64-Bit_Server_VM/17.0.10+7 java/17.0.10 vendor/Eclipse_Adoptium cfg/retry-mode/standard Snowflake',
  console: 'AWS Internal',
  browser: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  cli: 'aws-cli/2.22.4 md/awscrt#0.22.0 ua/2.0 os/windows#10 md/arch#amd64 lang/python#3.12.6 md/pyimpl#CPython cfg/retry-mode#standard md/installer#exe md/prompt#off md/command#cloudtrail.lookup-events',
  tally: 'Boto3/1.26.137 md/Botocore#1.29.137 ua/2.0 os/windows#10 md/arch#amd64 lang/python#3.9.13 md/pyimpl#CPython cfg/retry-mode#legacy Botocore/1.29.137',
  explorer: 'resource-explorer-2.amazonaws.com',
};

export function quietCase() {
  const r = rng(77031);
  const es = estate();
  const idn = (name) => es.identities.find((i) => i.name === name);
  const credOf = (name, type) => {
    const i = idn(name);
    return i ? es.credentials.find((c) => c.bound_identities.includes(i.id) && c.credential_type === type) : null;
  };
  const tallyKey = es.credentials.filter((c) => c.bound_identities.includes(idn('svc-tally-sync')?.id) && c.credential_type === 'access_key').sort((a, b) => b.age_days - a.age_days)[0]?.access_key_id ?? 'AKIA4IGKPOY4M5GJZVXP';
  const billingKey = credOf('svc-billing', 'access_key')?.access_key_id ?? 'AKIAKXYJ4GLIALHZQW2J';
  const rajuKey = es.credentials.filter((c) => c.bound_identities.includes(idn('raju-ops-automation')?.id) && c.credential_type === 'access_key').sort((a, b) => a.age_days - b.age_days)[0]?.access_key_id ?? 'AKIA52AMJZELFJLIL4ER';
  const pranavKey = credOf('pranav.reddy', 'access_key')?.access_key_id ?? 'AKIAMO36IU622E7VGERZ';
  const SF = idn('snowflake-storage-integration')?.external_account ?? '898466741296';

  const end = Math.floor((NOW - 2 * HOUR) / MIN) * MIN;
  const firstDay = Math.floor(end / DAY) * DAY - 40 * DAY;
  const GAP = new Set([5, 6, 7]); // the export has nothing for three days
  const events = [];
  const tmp = () => `ASIA${r.alnum(16, B32)}`;
  const sessionKeys = new Map();
  const keyFor = (session, ttlH = 1) => (t) => {
    const k = `${session}:${Math.floor(t / (ttlH * HOUR))}`;
    if (!sessionKeys.has(k)) sessionKeys.set(k, tmp());
    return sessionKeys.get(k);
  };
  const pid = (s) => `AROA${s}`;

  /* identities as CloudTrail writes them */
  const role = (name, session, keyFn, { path = '', mfa = false } = {}) => (t) => ({
    type: 'AssumedRole',
    principalId: `${pid(roleIds[name] ?? (roleIds[name] = r.alnum(17, B32)))}:${session}`,
    arn: `arn:aws:sts::${P}:assumed-role/${name}/${session}`,
    accountId: P,
    accessKeyId: keyFn(t),
    sessionContext: { sessionIssuer: { type: 'Role', principalId: pid(roleIds[name]), arn: `arn:aws:iam::${P}:role/${path}${name}`, accountId: P, userName: name }, attributes: { creationDate: iso(Math.floor(t / HOUR) * HOUR), mfaAuthenticated: String(mfa) } },
  });
  const roleIds = {};
  const user = (name, key) => () => ({ type: 'IAMUser', principalId: `AIDA${userIds[name] ?? (userIds[name] = r.alnum(17, B32))}`, arn: `arn:aws:iam::${P}:user/${name}`, accountId: P, accessKeyId: key, userName: name });
  const userIds = {};
  const service = (svc) => () => ({ type: 'AWSService', invokedBy: svc });
  const account = (acct) => () => ({ type: 'AWSAccount', principalId: `AROA${r.alnum(17, B32)}:${acct === DD ? 'datadog-aws-integration' : 'snowflake'}`, accountId: acct });

  const add = (t, who, source, name, { ip, ua, req = null, resp = null, err = null, ro, region = R, extra = {} }) => {
    const rec = {
      eventVersion: '1.10',
      userIdentity: who(t),
      eventTime: iso(t).replace(/\.\d+Z$/, 'Z'),
      eventSource: `${source}.amazonaws.com`,
      eventName: name,
      awsRegion: region,
      sourceIPAddress: ip,
      userAgent: ua,
      ...(err ? { errorCode: err.code, errorMessage: err.msg } : {}),
      requestParameters: req,
      responseElements: err ? null : resp,
      requestID: r.uuid(),
      eventID: r.uuid(),
      readOnly: ro ?? /^(Get|List|Describe|Lookup|Head|Search|Check|Decrypt|GenerateDataKey|AssumeRole)/.test(name),
      eventType: 'AwsApiCall',
      managementEvent: true,
      recipientAccountId: P,
      eventCategory: 'Management',
      ...(ip && !ip.endsWith('.amazonaws.com') && ua !== UA.console ? { tlsDetails: { tlsVersion: 'TLSv1.3', cipherSuite: 'TLS_AES_128_GCM_SHA256', clientProvidedHostHeader: `${source}.${region}.amazonaws.com` } } : {}),
      ...extra,
    };
    if (rec.userIdentity.type === 'AWSService') delete rec.tlsDetails;
    events.push(rec);
    return rec;
  };
  const deny = (arn, action) => ({ code: 'AccessDenied', msg: `User: ${arn} is not authorized to perform: ${action} because no identity-based policy allows the ${action} action` });
  const denyEx = (arn, action) => ({ code: 'AccessDeniedException', msg: `User: ${arn} is not authorized to perform: ${action} because no identity-based policy allows the ${action} action` });
  const assumeResp = (roleName, session, t, key) => ({ credentials: { accessKeyId: key, sessionToken: 'IQoJb3JpZ2luX2VjEJr//////////wEaCmFwLXNvdXRoLTE...', expiration: iso(t + HOUR).replace(/\.\d+Z$/, 'Z') }, assumedRoleUser: { assumedRoleId: `${pid(roleIds[roleName] ?? (roleIds[roleName] = r.alnum(17, B32)))}:${session}`, arn: `arn:aws:sts::${P}:assumed-role/${roleName}/${session}` } });
  const at = (day, h, m, s = r.int(0, 59)) => firstDay + day * DAY + h * HOUR + m * MIN + s * 1000 + r.int(0, 999);
  const weekday = (day) => ![0, 6].includes(new Date(firstDay + day * DAY).getUTCDay());

  const SETTLE = 'settlement-batch-worker-role';
  const PAY = 'payments-lambda-exec';
  const NOTIFY = 'notification-dispatcher-role';
  const FRAUD = 'fraud-scoring-api-role';
  const DDR = 'datadog-integration';
  const SFR = 'snowflake-external-stage';
  const REP = 'reporting-readonly';
  const EXPLORER = 'AWSServiceRoleForResourceExplorer';
  const ddExt = 'c1f7a3e9b4d24a8e9f0b6d3c2a1e5f47';
  const DD_SWEEP = [
    ['ec2', 'DescribeInstances'], ['ec2', 'DescribeVolumes'], ['ec2', 'DescribeSecurityGroups'], ['rds', 'DescribeDBInstances'], ['lambda', 'ListFunctions20150331'],
    ['elasticloadbalancing', 'DescribeLoadBalancers'], ['ecs', 'ListClusters'], ['sqs', 'ListQueues'], ['dynamodb', 'ListTables'], ['tag', 'GetResources'],
  ];
  const REP_SWEEP = [['s3', 'ListBuckets'], ['glue', 'GetDatabases'], ['glue', 'GetTables'], ['athena', 'ListWorkGroups'], ['s3', 'GetBucketLocation']];

  for (let d = 0; d <= 40; d += 1) {
    if (GAP.has(d)) continue;
    const last = d === 40;
    const hoursToday = last ? Math.floor((end - (firstDay + 40 * DAY)) / HOUR) : 24;

    /* Settlement batch: ECS task every hour in the cut-off window (UTC 18-23 = 23:30-04:30 IST) and at 06:00. */
    for (const h of [0, 1, 2, 3, 6, 18, 19, 20, 21, 22, 23]) {
      if (h >= hoursToday) continue;
      const t = at(d, h, 2);
      const task = r.hex(32);
      const key = tmp();
      add(t, service('ecs-tasks.amazonaws.com'), 'sts', 'AssumeRole', { ip: 'ecs-tasks.amazonaws.com', ua: 'ecs-tasks.amazonaws.com', req: { roleArn: `arn:aws:iam::${P}:role/${SETTLE}`, roleSessionName: task }, resp: assumeResp(SETTLE, task, t, key) });
      const who = role(SETTLE, task, () => key);
      add(t + 4000, who, 'secretsmanager', 'GetSecretValue', { ip: NAT, ua: UA.boto, req: { secretId: `arn:aws:secretsmanager:${R}:${P}:secret:prod/settlement/bank-sftp-Xk29Qa` } });
      add(t + 4400, who, 'kms', 'Decrypt', { ip: NAT, ua: UA.boto, req: { encryptionAlgorithm: 'SYMMETRIC_DEFAULT', encryptionContext: { SecretARN: `arn:aws:secretsmanager:${R}:${P}:secret:prod/settlement/bank-sftp-Xk29Qa` } } });
      if (r.chance(0.5)) add(t + 9000, who, 's3', 'GetBucketLocation', { ip: NAT, ua: UA.boto, req: { bucketName: 'dpa-settlement-files-prod', location: '' } });
    }

    /* Payments Lambda: secret + KMS on every cold start, through the day. */
    const cold = r.int(34, 48);
    for (let k = 0; k < cold; k += 1) {
      const t = at(d, Math.min(hoursToday - 1, r.int(0, 23)), r.int(0, 59));
      if (t > end || hoursToday <= 0) continue;
      const fn = r.pick(['upi-payment-processor', 'upi-callback-handler', 'refund-processor']);
      const key = tmp();
      add(t, service('lambda.amazonaws.com'), 'sts', 'AssumeRole', { ip: 'lambda.amazonaws.com', ua: 'lambda.amazonaws.com', req: { roleArn: `arn:aws:iam::${P}:role/${PAY}`, roleSessionName: fn }, resp: assumeResp(PAY, fn, t, key) });
      const who = role(PAY, fn, () => key);
      add(t + 1200, who, 'secretsmanager', 'GetSecretValue', { ip: '3.110.' + r.int(2, 250) + '.' + r.int(2, 250), ua: UA.node, req: { secretId: 'prod/payments/npci-api-key' } });
      if (r.chance(0.3)) add(t + 1500, who, 'kms', 'Decrypt', { ip: '3.110.' + r.int(2, 250) + '.' + r.int(2, 250), ua: UA.node, req: { encryptionAlgorithm: 'SYMMETRIC_DEFAULT' } });
    }
    for (let k = 0; k < r.int(10, 16); k += 1) {
      const t = at(d, Math.min(hoursToday - 1, r.int(2, 16)), r.int(0, 59));
      if (t > end || hoursToday <= 0) continue;
      const key = tmp();
      add(t, service('lambda.amazonaws.com'), 'sts', 'AssumeRole', { ip: 'lambda.amazonaws.com', ua: 'lambda.amazonaws.com', req: { roleArn: `arn:aws:iam::${P}:role/${NOTIFY}`, roleSessionName: 'notification-dispatcher' }, resp: assumeResp(NOTIFY, 'notification-dispatcher', t, key) });
      add(t + 900, role(NOTIFY, 'notification-dispatcher', () => key), 'secretsmanager', 'GetSecretValue', { ip: '3.110.' + r.int(2, 250) + '.' + r.int(2, 250), ua: UA.node, req: { secretId: 'prod/notify/msg91-auth-key' } });
    }

    /* Fraud scoring pods (IRSA): web identity → role, then DynamoDB table checks. */
    for (const h of [1, 7, 13, 19]) {
      if (h >= hoursToday) continue;
      const t = at(d, h, r.int(0, 10));
      const pod = `botocore-session-${Math.floor(t / 1000)}`;
      const key = tmp();
      add(t, () => ({ type: 'WebIdentityUser', principalId: `arn:aws:iam::${P}:oidc-provider/oidc.eks.${R}.amazonaws.com/id/7C3F1A9E2B5D4C6E8F0A1B2C3D4E5F60:sts.amazonaws.com:system:serviceaccount:fraud:fraud-scoring-api`, userName: 'system:serviceaccount:fraud:fraud-scoring-api', identityProvider: `arn:aws:iam::${P}:oidc-provider/oidc.eks.${R}.amazonaws.com/id/7C3F1A9E2B5D4C6E8F0A1B2C3D4E5F60` }), 'sts', 'AssumeRoleWithWebIdentity', { ip: NAT, ua: UA.boto, req: { roleArn: `arn:aws:iam::${P}:role/${FRAUD}`, roleSessionName: pod }, resp: assumeResp(FRAUD, pod, t, key) });
      const who = role(FRAUD, pod, () => key);
      for (const tbl of ['fraud-features', 'fraud-decisions']) add(t + r.int(800, 3000), who, 'dynamodb', 'DescribeTable', { ip: NAT, ua: UA.boto, req: { tableName: tbl } });
    }

    /* Datadog: hourly AssumeRole from Datadog's account, then the same crawl of read-only APIs. */
    for (let h = 0; h < hoursToday; h += 2) {
      const t = at(d, h, 11);
      const session = `datadog-${r.hex(8)}`;
      const key = tmp();
      add(t, account(DD), 'sts', 'AssumeRole', { ip: `3.233.${r.int(140, 159)}.${r.int(2, 250)}`, ua: UA.dd, req: { roleArn: `arn:aws:iam::${P}:role/${DDR}`, roleSessionName: session, externalId: ddExt, durationSeconds: 3600 }, resp: assumeResp(DDR, session, t, key) });
      if (h % 6 === 0) {
        const who = role(DDR, session, () => key);
        DD_SWEEP.forEach(([svc, name], k) => {
          const denied = svc === 'rds' && d > 24; // a permission removed from the integration role on day 25
          add(t + (k + 1) * 1700, who, svc, name, { ip: `3.233.${r.int(140, 159)}.${r.int(2, 250)}`, ua: UA.dd, req: svc === 'ec2' ? { maxResults: 1000 } : null, err: denied ? deny(`arn:aws:sts::${P}:assumed-role/${DDR}/${session}`, 'rds:DescribeDBInstances') : null });
        });
      }
    }

    /* Snowflake external stage: Snowflake's account assumes the role to read the export bucket. */
    for (const h of [3, 9, 15, 21]) {
      if (h >= hoursToday) continue;
      const t = at(d, h, 30);
      const key = tmp();
      add(t, account(SF), 'sts', 'AssumeRole', { ip: `52.66.${r.int(10, 200)}.${r.int(2, 250)}`, ua: UA.sf, req: { roleArn: `arn:aws:iam::${P}:role/${SFR}`, roleSessionName: 'snowflake', externalId: 'snowflake', durationSeconds: 3600 }, resp: assumeResp(SFR, 'snowflake', t, key) });
    }

    /* Reporting extract (Glue job): the same sweep at 02:30 UTC every day. */
    if (hoursToday > 2) {
      const t = at(d, 2, 30, 4);
      const key = tmp();
      add(t, service('glue.amazonaws.com'), 'sts', 'AssumeRole', { ip: 'glue.amazonaws.com', ua: 'glue.amazonaws.com', req: { roleArn: `arn:aws:iam::${P}:role/${REP}`, roleSessionName: 'GlueJobRunnerSession' }, resp: assumeResp(REP, 'GlueJobRunnerSession', t, key) });
      const who = role(REP, 'GlueJobRunnerSession', () => key);
      REP_SWEEP.forEach(([svc, name], k) => add(t + (k + 1) * 2100, who, svc, name, { ip: NAT, ua: UA.java, req: name === 'GetTables' ? { databaseName: 'reporting' } : null }));
    }

    /* Resource Explorer indexing (service-linked role). */
    for (let k = 0; k < r.int(20, 34); k += 1) {
      const t = at(d, Math.min(hoursToday - 1, r.int(0, 23)), r.int(0, 59));
      if (t > end || hoursToday <= 0) continue;
      const [svc, name] = r.pick([['ec2', 'DescribeVpcs'], ['ec2', 'DescribeSubnets'], ['elasticache', 'DescribeCacheSubnetGroups'], ['rds', 'DescribeDBSubnetGroups'], ['lambda', 'ListFunctions20150331'], ['iam', 'ListRoles']]);
      if (svc === 'iam') continue; // IAM is global: logged in us-east-1, not in this region's history
      add(t, role(EXPLORER, 'resource-explorer-2', () => tmp(), { path: 'aws-service-role/resource-explorer-2.amazonaws.com/' }), svc, name, { ip: UA.explorer, ua: UA.explorer });
    }

    /* Tally sync: long-lived key on the Tally EC2 box, business days. */
    if (weekday(d)) {
      for (let k = 0; k < r.int(14, 22); k += 1) {
        const t = at(d, Math.min(hoursToday - 1, r.int(4, 14)), r.int(0, 59));
        if (t > end || hoursToday <= 4) continue;
        const [svc, name, req] = r.pick([['secretsmanager', 'GetSecretValue', { secretId: 'prod/tally/odbc' }], ['kms', 'Decrypt', { encryptionAlgorithm: 'SYMMETRIC_DEFAULT' }], ['dynamodb', 'DescribeTable', { tableName: 'ledger-entries' }]]);
        add(t, user('svc-tally-sync', tallyKey), svc, name, { ip: TALLY_EIP, ua: UA.tally, req });
      }
    }
    /* svc-billing: key used by svc-billing-api through the NAT. */
    for (let k = 0; k < r.int(8, 14); k += 1) {
      const t = at(d, Math.min(hoursToday - 1, r.int(0, 23)), r.int(0, 59));
      if (t > end || hoursToday <= 0) continue;
      add(t, user('svc-billing', billingKey), r.pick(['secretsmanager', 'kms']), r.pick(['GetSecretValue', 'Decrypt']), { ip: NAT, ua: UA.java, req: null });
    }

    /* People: Identity Center sessions in the console on business days, 04:00-13:30 UTC (09:30-19:00 IST). */
    if (weekday(d) && hoursToday > 5) {
      for (const [ssoRole, person] of [[SSO_DEV, 'vamsi.krishna@deepalgorithms.ai'], [SSO_DATA, 'sashi.kumar@deepalgorithms.ai']]) {
        if (r.chance(0.25)) continue;
        const start = at(d, r.int(4, 7), r.int(0, 59));
        const who = role(ssoRole, person, keyFor(person, 8), { path: 'aws-reserved/sso.amazonaws.com/ap-south-1/' });
        const calls = ssoRole === SSO_DEV
          ? [['logs', 'FilterLogEvents'], ['lambda', 'ListFunctions20150331'], ['lambda', 'GetFunction'], ['cloudwatch', 'GetMetricData'], ['ecs', 'DescribeServices'], ['ecs', 'ListTasks']]
          : [['glue', 'GetJobRuns'], ['glue', 'GetTables'], ['athena', 'StartQueryExecution'], ['athena', 'GetQueryExecution'], ['s3', 'ListBuckets']];
        for (let k = 0; k < r.int(8, 22); k += 1) {
          const t = start + k * r.int(2, 14) * MIN + r.int(0, 59) * 1000;
          if (t > end) break;
          const [svc, name] = r.pick(calls);
          add(t, who, svc, name, { ip: OFFICE, ua: name === 'StartQueryExecution' ? UA.browser : UA.console, ro: name !== 'StartQueryExecution' });
        }
      }
    }

    /* raju-ops-automation: weekday EC2/SSM housekeeping from the ops box. */
    if (weekday(d) && hoursToday > 6) {
      for (let k = 0; k < r.int(6, 12); k += 1) {
        const t = at(d, r.int(5, 11), r.int(0, 59));
        if (t > end) break;
        const [svc, name] = r.pick([['ec2', 'DescribeInstances'], ['ec2', 'DescribeInstanceStatus'], ['ssm', 'DescribeInstanceInformation'], ['ssm', 'SendCommand']]);
        add(t, user('raju-ops-automation', rajuKey), svc, name, { ip: '10.20.4.12', ua: UA.boto.replace('exec-env/AWS_ECS_FARGATE ', ''), ro: name !== 'SendCommand', req: name === 'SendCommand' ? { documentName: 'AWS-RunPatchBaseline', instanceIds: ['i-0a7c1e4b9d2f60835'] } : null });
      }
    }
    if (d === 18) {
      /* an occasional throttle and a missing function - ordinary errors */
      add(at(d, 9, 14), role(SSO_DEV, 'vamsi.krishna@deepalgorithms.ai', keyFor('vamsi.krishna@deepalgorithms.ai', 8), { path: 'aws-reserved/sso.amazonaws.com/ap-south-1/' }), 'lambda', 'GetFunction', { ip: OFFICE, ua: UA.console, req: { functionName: 'upi-callback-handler-v1' }, err: { code: 'ResourceNotFoundException', msg: `Function not found: arn:aws:lambda:${R}:${P}:function:upi-callback-handler-v1` } });
    }
  }

  /* ── What needs a look ───────────────────────────────────────────────── */
  const ev = {};
  const keep = (name, rec) => ((ev[name] ??= []).push(rec), rec);

  /* raju opens SSH on the bastion's security group to the world, from the console (office). */
  {
    const d = 31;
    const t = at(d, 6, 42, 17);
    const who = user('raju-ops-automation', 'ASIA' + r.alnum(16, B32));
    keep('sg', add(t, who, 'ec2', 'AuthorizeSecurityGroupIngress', { ip: OFFICE, ua: UA.console, ro: false, req: { groupId: 'sg-0b1d7e4a9c2f63850', ipPermissions: { items: [{ ipProtocol: 'tcp', fromPort: 22, toPort: 22, ipRanges: { items: [{ cidrIp: '0.0.0.0/0', description: 'temp vendor access' }] } }] } }, resp: { requestId: r.uuid(), _return: true, securityGroupRuleSet: { items: [{ groupId: 'sg-0b1d7e4a9c2f63850', securityGroupRuleId: 'sgr-04e7c2a91b5d3f608', isEgress: false, ipProtocol: 'tcp', fromPort: 22, toPort: 22, cidrIpv4: '0.0.0.0/0' }] } }, extra: { sessionCredentialFromConsole: 'true' } }));
  }
  /* svc-tally-sync's 412-day-old key, from a home broadband address: identity check, then Bedrock. */
  {
    const d = 33;
    const t = at(d, 16, 51, 8); // 22:21 IST
    const who = user('svc-tally-sync', tallyKey);
    keep('odd', add(t, who, 'sts', 'GetCallerIdentity', { ip: ODD, ua: UA.cli.replace('cloudtrail.lookup-events', 'sts.get-caller-identity').replace('windows#10', 'linux#6.8.0-49-generic') }));
    keep('bedrock', add(t + 3 * MIN + 12000, who, 'bedrock', 'ListFoundationModels', { ip: ODD, ua: UA.cli.replace('cloudtrail.lookup-events', 'bedrock.list-foundation-models').replace('windows#10', 'linux#6.8.0-49-generic') }));
    keep('bedrockDenied', add(t + 4 * MIN + 41000, who, 'bedrock', 'GetUseCaseForModelAccess', { ip: ODD, ua: UA.cli.replace('cloudtrail.lookup-events', 'bedrock.get-use-case-for-model-access').replace('windows#10', 'linux#6.8.0-49-generic'), err: denyEx(`arn:aws:iam::${P}:user/svc-tally-sync`, 'bedrock:GetUseCaseForModelAccess') }));
  }
  /* The export itself: pranav.reddy paging through lookup-events on the last day. */
  {
    const t0 = end - 70 * MIN;
    for (let k = 0; k < 112; k += 1) add(t0 + k * r.int(700, 1300) + k * 400, user('pranav.reddy', pranavKey), 'cloudtrail', 'LookupEvents', { ip: OFFICE, ua: UA.cli, req: { startTime: iso(firstDay).replace(/\.\d+Z$/, 'Z'), maxResults: 50, nextToken: k ? r.alnum(24) : undefined } });
  }

  events.sort((a, b) => Date.parse(a.eventTime) - Date.parse(b.eventTime));
  for (const rec of events) {
    if (rec.userIdentity.type === 'AWSAccount') ev[rec.userIdentity.accountId === SF ? 'sf' : 'dd'] ??= [];
    if (rec.eventName === 'AssumeRole' && rec.userIdentity.accountId === SF) (ev.sf ??= []).push(rec);
    if (rec.eventName === 'AssumeRole' && rec.userIdentity.accountId === DD) (ev.dd ??= []).push(rec);
    if (rec.userIdentity.sessionContext?.sessionIssuer?.userName === DDR && rec.eventName !== 'AssumeRole') (ev.ddSweep ??= []).push(rec);
    if (rec.userIdentity.sessionContext?.sessionIssuer?.userName === REP && rec.eventName !== 'AssumeRole') (ev.repSweep ??= []).push(rec);
    if (rec.userIdentity.userName === 'svc-tally-sync') (ev.tally ??= []).push(rec);
  }
  const days = (list) => new Set(list.map((x) => x.eventTime.slice(0, 10))).size;
  const span = (list) => Math.round((Date.parse(list.at(-1).eventTime) - Date.parse(list[0].eventTime)) / DAY) + 1;

  const sgArn = `arn:aws:iam::${P}:user/raju-ops-automation`;
  const findings = [
    {
      id: 'QF-SG22',
      severity: 'medium',
      confidence: 'Probable',
      title: 'SSH opened to the whole internet',
      summary: 'raju-ops-automation added 0.0.0.0/0 on port 22 to sg-0b1d7e4a9c2f63850 (bastion-prod), labelled "temp vendor access". Still open at the end of the logs.',
      actor: `${P}:user/raju-ops-automation`,
      target: 'sg-0b1d7e4a9c2f63850 (bastion-prod)',
      tactic: 'Initial access',
      technique: 'T1133',
      description: 'A security group rule now lets any address on the internet reach port 22. Bastion hosts with SSH open to the world are scanned within minutes and brute-forced continuously. A "temporary" rule like this is one of the most common ways in.',
      remediation: 'Replace 0.0.0.0/0 with the vendor\'s address range, or remove the rule and give the vendor Session Manager access instead. Confirm with Raju Varma that the change was intended.',
      cli: 'aws ec2 revoke-security-group-ingress --region ap-south-1 --group-id sg-0b1d7e4a9c2f63850 --security-group-rule-ids sgr-04e7c2a91b5d3f608',
      evidence: ev.sg,
      details: { rule: 'sgr-04e7c2a91b5d3f608', port: 22, cidr: '0.0.0.0/0', description: 'temp vendor access', from_console: true, still_open: true },
      chain: [{ method: 'Console sign-in (not in these logs)', identity: sgArn, ip: OFFICE, time: ev.sg[0].eventTime, key: ev.sg[0].userIdentity.accessKeyId }],
    },
    {
      id: 'QF-EXTID',
      severity: 'medium',
      confidence: 'Probable',
      title: 'Cross-account role protected by a weak External ID',
      summary: `Account ${SF} took ${SFR} with External ID "snowflake" ${ev.sf.length} times.`,
      actor: `account:${SF}`,
      target: `${P}:role/${SFR}`,
      tactic: 'Initial access',
      technique: 'T1199',
      description: 'An External ID is the shared secret that stops another customer of the same vendor from assuming your role (the "confused deputy" problem). A guessable value such as the vendor\'s name gives almost no protection: anyone who learns the role ARN can use it through the vendor.',
      remediation: 'Generate the External ID the vendor gives you (Snowflake: DESC INTEGRATION → STORAGE_AWS_EXTERNAL_ID) and put that exact value in the role\'s trust policy. Then re-run the stage once to confirm it still works.',
      cli: `aws iam get-role --role-name ${SFR} --query Role.AssumeRolePolicyDocument`,
      evidence: ev.sf,
      details: { external_id: 'snowflake', external_account: SF, role: `arn:aws:iam::${P}:role/${SFR}` },
    },
    {
      id: 'QF-NEWNET',
      severity: 'medium',
      confidence: 'Possible',
      title: 'Access key used from a network it had never used',
      summary: `svc-tally-sync's key ${tallyKey.slice(0, 4)}…${tallyKey.slice(-4)} (412 days old) was used from ${ODD}, a home broadband address, at 22:21 IST. Every other call came from ${TALLY_EIP}.`,
      actor: `${P}:user/svc-tally-sync`,
      target: `${tallyKey}`,
      tactic: 'Initial access',
      technique: 'T1078.004',
      description: 'A long-lived access key that always works from one server suddenly called AWS from a residential address outside working hours. Either someone copied the key to their own machine, or the key has leaked. The first call was an identity check, which is how both admins and attackers test a key.',
      remediation: 'Ask the owner of svc-tally-sync whether they used the key from home. If nobody did, deactivate the key now, create a new one for the Tally server, and check where the old key is stored.',
      cli: `aws iam update-access-key --user-name svc-tally-sync --access-key-id ${tallyKey} --status Inactive`,
      evidence: ev.odd,
      details: { usual_ips: [TALLY_EIP], new_ip: ODD, key_age_days: 412, first_call: 'sts:GetCallerIdentity' },
      chain: [{ method: 'Long-term access key', identity: `arn:aws:iam::${P}:user/svc-tally-sync`, ip: ODD, time: ev.odd[0].eventTime, key: tallyKey }],
    },
    {
      id: 'QF-BEDROCK',
      severity: 'low',
      confidence: 'Possible',
      title: 'Bedrock reconnaissance',
      summary: `${P}:user/svc-tally-sync called ListFoundationModels from ${ODD}`,
      actor: `${P}:user/svc-tally-sync`,
      target: 'bedrock (ap-south-1)',
      tactic: 'Discovery',
      technique: 'T1526',
      description: 'Listing the foundation models available in an account is the first thing LLM-hijacking tools do with a new key. On its own it is harmless; from a key that has never used Bedrock, it is worth asking about.',
      remediation: 'Treat together with the new-network finding for this key. If the call was not made by the owner, deactivate the key.',
      evidence: ev.bedrock,
    },
    {
      id: 'QF-BEDROCK-DENIED',
      severity: 'low',
      confidence: 'Possible',
      attempted: true,
      title: 'Attempted: Bedrock reconnaissance',
      summary: `${P}:user/svc-tally-sync called GetUseCaseForModelAccess from ${ODD} (refused)`,
      actor: `${P}:user/svc-tally-sync`,
      target: 'bedrock (ap-south-1)',
      tactic: 'Discovery',
      technique: 'T1526',
      description: 'A check of whether model access has been requested for this account. It was refused: the key has no Bedrock permissions beyond listing.',
      remediation: 'No action on its own. Keep Bedrock permissions off service users that do not need them.',
      evidence: ev.bedrockDenied,
    },
    {
      id: 'QF-XACCT',
      severity: 'low',
      confidence: 'Possible',
      title: 'Role used by another AWS account',
      summary: `Account ${DD} took ${DDR} (${ev.dd.length} times)`,
      actor: `account:${DD}`,
      target: `${P}:role/${DDR}`,
      tactic: 'Initial access',
      technique: 'T1199',
      description: 'Another AWS account assumes a role in this account. That is how monitoring and data vendors work; confirm the account belongs to a vendor you use.',
      remediation: `Confirm ${DD} is Datadog's account (it is listed in Datadog's AWS integration docs) and that the External ID matches your Datadog organisation.`,
      evidence: ev.dd,
      details: { external_account: DD, external_id_set: true },
    },
    {
      id: 'QF-ENUM-DD',
      severity: 'low',
      confidence: 'Possible',
      title: 'Recurring enumeration (looks like a scheduled tool)',
      summary: `Same API sweep on ${days(ev.ddSweep)} different days over ${span(ev.ddSweep)} days (100% the same APIs). Confirm this tool is yours.`,
      actor: `${P}:role/${DDR}`,
      target: `${new Set(ev.ddSweep.map((x) => x.eventName)).size} read-only APIs`,
      tactic: 'Discovery',
      technique: 'T1580',
      description: 'An identity lists and describes the same set of resources on a fixed schedule. That is what monitoring, inventory and security tools do; it is also what an attacker\'s script does once it has a foothold.',
      remediation: 'Confirm the identity belongs to a tool you run (here: the Datadog integration). Since day 25 its rds:DescribeDBInstances calls are refused - check whether that permission was removed on purpose.',
      evidence: ev.ddSweep,
    },
    {
      id: 'QF-ENUM-REP',
      severity: 'low',
      confidence: 'Possible',
      title: 'Recurring enumeration (looks like a scheduled tool)',
      summary: `Same API sweep on ${days(ev.repSweep)} different days over ${span(ev.repSweep)} days (100% the same APIs). Confirm this tool is yours.`,
      actor: `${P}:role/${REP}`,
      target: `${new Set(ev.repSweep.map((x) => x.eventName)).size} read-only APIs`,
      tactic: 'Discovery',
      technique: 'T1580',
      description: 'An identity lists and describes the same set of resources on a fixed schedule. That is what monitoring, inventory and security tools do; it is also what an attacker\'s script does once it has a foothold.',
      remediation: 'Confirm this is the reporting-extract-job Glue job (owner: Meghana Rao).',
      evidence: ev.repSweep,
    },
    {
      id: 'QF-OLDKEY',
      severity: 'low',
      confidence: 'Probable',
      title: 'Access key older than a year still in use',
      summary: `svc-tally-sync's key ${tallyKey.slice(0, 4)}…${tallyKey.slice(-4)} is 412 days old and was used on ${days(ev.tally)} days in these logs.`,
      actor: `${P}:user/svc-tally-sync`,
      target: tallyKey,
      tactic: 'Persistence',
      technique: 'T1098.001',
      description: 'The older a key, the more copies of it exist (laptops, scripts, chat, old servers). Keys this old are the usual source of leaks.',
      remediation: 'Rotate the key: create a second key, deploy it to the Tally server, then deactivate and delete the old one.',
      cli: 'aws iam create-access-key --user-name svc-tally-sync',
      evidence: ev.tally.slice(0, 40),
      evidence_total: ev.tally.length,
    },
  ];

  const stories = [
    {
      id: 'QS-1',
      title: 'Credential misuse: user/svc-tally-sync',
      severity: 'medium',
      label: 'Possible',
      findings: ['QF-NEWNET', 'QF-BEDROCK', 'QF-BEDROCK-DENIED'],
    },
  ];

  return {
    id: 'case_prodcore',
    name: 'prod-core - Event history export',
    created_at: iso(end + 25 * MIN),
    ran_at: iso(end + 31 * MIN),
    seconds: 2.9,
    rules: 115,
    outdated: true,
    files: [
      {
        rel_path: 'eventhistory-ap-south-1.json',
        kind: 'export',
        format: 'lookup-events output',
        status: 'parsed',
        account: P,
        region: R,
        sha256: shaOf(r),
        records: events.length,
        new_events: events.length,
        size: events.length * 1460 + 3812,
      },
    ],
    events,
    findings,
    stories,
    coverage: {
      blind_spots: [
        'Only ap-south-1 was exported. Activity in any other region (including us-east-1, where IAM, STS global and console sign-ins are logged) is not in this case.',
        'Event history holds management events only: S3 object reads and writes, Lambda invocations and DynamoDB item access are not visible.',
        'No digest files, so nobody can prove these events were not changed or removed before upload.',
        'Event history keeps 90 days. Anything older is gone unless a trail was writing to S3.',
      ],
    },
  };
}

function shaOf(r) {
  return r.hex(64);
}
