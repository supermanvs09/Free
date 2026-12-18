// Run: node src/features/remediation/oneClick.check.mjs
/* oxlint-disable no-console */
import assert from 'node:assert/strict';
import { accountOf, addActions, planErrorOf, ago, arnTemplate, buildPolicy, checkParamsJson, classify, defaultKeep, evidence, fillArn, flaggedActions, generateExternalId, groupErrors, journey, limitResources, lostActions, mergeParams, policyChecks, policyRows, policyTask, pool, principalsOf, redActions, suggestions, switchTo, usageOf } from './oneClick.js';

// §5: the BLOCK check's name decides the screen
const draft = (name, detail = '', actionType = 'scope_policy') => ({ actionType, prechecks: [{ name: 'role readable', result: 'PASS' }, { name, result: 'BLOCK', detail }] });
const pick = (p, fixes, up) => {
  const c = classify(p, fixes, up);
  return [c.group, c.form ?? c.kind ?? c.switchTo, c.step ?? c.key ?? ''];
};
assert.deepEqual(pick(draft('policy found', 'no policy with wildcard permissions found')), ['A', 'policy', 'which']); // example C round 1
assert.deepEqual(pick(draft('change needed', 'the new document equals the current one: nothing to change')), ['A', 'policy', 'edit']); // example C round 2
assert.deepEqual(pick(draft('customer-owned policy', 'AWS managed policies are never edited; use replace_managed_policy for arn:aws:iam::aws:policy/X'), ['scope_policy', 'replace_managed_policy']), ['B', 'replace_managed_policy', '']); // example D
assert.deepEqual(pick(draft('customer-owned policy', '… use replace_managed_policy …'), ['scope_policy']), ['C', 'unknown', '']); // not one of the finding's fixes
assert.deepEqual(pick(draft('key is active', 'the key is already inactive', 'deactivate_key')), ['C', 'already', '']);
assert.deepEqual(pick(draft('key is active', 'only an active key needs rotation', 'rotate_access_key')), ['C', 'first', '']);
assert.deepEqual(pick(draft('change needed', 'IMDSv2 is already required with this hop limit', 'enforce_imds')), ['C', 'already', '']);
assert.deepEqual(pick(draft('change needed', 'nothing to change: send keep_principals …', 'rewrite_trust')), ['A', 'trust', '']); // example B
assert.deepEqual(pick(draft('change needed', 'send remove_principals and/or add_conditions', 'update_key_policy')), ['A', 'key-policy', '']);
assert.deepEqual(pick(draft('change needed', 'no public or matching principal found in the policy', 'update_secret_policy')), ['A', 'secret-policy', '']);
assert.deepEqual(pick(draft('change needed', 'send params.remove_principals or remove_all_accounts=true', 'unshare_snapshot')), ['A', 'unshare', '']);
assert.deepEqual(pick(draft('OIDC subject', 'send oidc_sub', 'rewrite_trust')), ['A', 'oidc', '']);
assert.deepEqual(pick(draft('valid hop limit', 'hop_limit must be 1-64', 'enforce_imds')), ['A', 'field', 'hop_limit']);
assert.equal(classify(draft('valid hop limit', '', 'enforce_imds')).type, 'number');
assert.deepEqual(pick(draft('AMI named', 'the finding names no AMI id: send params.image_id', 'unshare_ami')), ['A', 'field', 'image_id']);
assert.deepEqual(pick(draft('bucket policy exists', 'the bucket has no resource policy', 'update_bucket_policy')), ['C', 'already', '']);
assert.deepEqual(pick(draft('role readable', 'AccessDenied')), ['C', 'read', '']);
assert.deepEqual(pick(draft('policy readable', 'NoSuchEntity')), ['C', 'read', '']);
assert.deepEqual(pick(draft('policy readable', 'NoSuchEntity'), [], { policy_name: 'typo' }), ['A', 'policy', 'which']); // * in §5.3
assert.deepEqual(pick(draft('not empty', 'the new policy has no statements', 'replace_managed_policy')), ['A', 'policy', 'edit']);
assert.equal(classify(draft('not empty', '', 'replace_managed_policy')).task, 'write');
assert.deepEqual(pick(draft('brand new check', 'the finding names no thing: send params.thing_id')), ['A', 'field', 'thing_id']); // §5.4
assert.deepEqual(pick(draft('brand new check', 'AWS refuses')), ['C', 'unknown', '']);
assert.equal(classify({ prechecks: [] }).group, 'none');
assert.deepEqual(classify(draft('used permissions stay allowed', 'would remove access that was used in the last 90 days: s3:GetObject, s3:ListBucket')).addBack, ['s3:GetObject', 's3:ListBucket']);
assert.deepEqual(lostActions('the new policy would remove used access: kms:Decrypt'), ['kms:Decrypt']);
assert.equal(switchTo('use replace_managed_policy for x', ['replace_managed_policy']), 'replace_managed_policy');

// Fact 3: the user's values add up; the backend's own keys never go back
assert.deepEqual(mergeParams({ policy_name: 'test-escalation', rule_id: 'IAM-07' }, { proposed_document: { a: 1 }, policy_hint: 'x' }), { policy_name: 'test-escalation', proposed_document: { a: 1 } });
const ext = generateExternalId();
assert.match(ext, /^[0-9a-f]{32}$/);
assert.notEqual(ext, generateExternalId());

// §4: errors from POST /plans
assert.deepEqual(planErrorOf({ status: 400, message: 'the target could not be derived from the finding: send params.target_arn' }), { kind: 'target' });
assert.deepEqual(planErrorOf({ status: 409, message: 'some of these findings already have a plan waiting for approval or about to run (plan 7c0e-11): send only…' }), { kind: 'exists', planId: '7c0e-11' });
assert.deepEqual(planErrorOf({ status: 409, message: 'One-click is not possible: the role cannot be assumed' }), { kind: 'setup' });
assert.deepEqual(planErrorOf({ status: 400, message: 'action "x" does not fix rule IAM-01' }), { kind: 'wrong-fix' });
assert.deepEqual(planErrorOf({ status: 422, message: 'no automatic fix is defined for rule X' }), { kind: 'guided' });
assert.deepEqual(planErrorOf({ status: 502, message: 'cannot read the live state: x' }), { kind: 'retry' });
assert.deepEqual(planErrorOf({ status: 400, message: 'finding_ids is required' }), { kind: 'other' });
// §5.0: admin JSON
const j1 = checkParamsJson('{"hop_limit":"2","orgid":"o-1","rule_id":"x"}', 'enforce_imds');
assert.deepEqual(j1.errors, ['"hop_limit" must be a number.']);
assert.equal(j1.warnings.length, 1);
assert.ok(!('rule_id' in j1.params));
assert.deepEqual(checkParamsJson('{"orgid":"o-1"}', 'rewrite_trust').warnings, ['"orgid" is not used by this fix. Did you mean "org_id"?']);
assert.deepEqual(checkParamsJson('[1]', 'rewrite_trust').errors, ['The JSON must be an object: { … }']);
assert.ok(checkParamsJson('{bad', 'rewrite_trust').errors[0].startsWith('The JSON cannot be read'));
assert.deepEqual(checkParamsJson('{"target_arn":"arn:b"}', 'quarantine_role', 'arn:a').warnings, ['This plan will change a different resource than the finding.']);

const wildDoc = () => ({ Statement: [{ Effect: 'Allow', Action: 's3:*', Resource: '*' }] });
// §5.5 / example C (IAM-07): only the red action moves to its own statement
const esc = { Version: '2012-10-17', Statement: [{ Effect: 'Allow', Action: ['iam:CreatePolicyVersion', 'iam:PassRole', 'lambda:CreateFunction', 'lambda:InvokeFunction'], Resource: '*' }] };
const flagged = flaggedActions('Write/modify actions on every resource of the account: [lambda:InvokeFunction].');
assert.deepEqual(flagged, ['lambda:InvokeFunction']);
assert.equal(policyTask(esc, 'IAM-07', flagged), 'limit');
assert.deepEqual([...redActions(esc, 'limit', flagged)], ['0|lambda:InvokeFunction']);
const tpl = arnTemplate('lambda:InvokeFunction', '884264984984', 'ap-south-1');
const fnArn = fillArn(tpl, 'ispm-test-fn');
assert.equal(fnArn, 'arn:aws:lambda:ap-south-1:884264984984:function:ispm-test-fn');
const scoped = limitResources(esc, { '0|lambda:InvokeFunction': [fnArn] });
assert.deepEqual(scoped, {
  Version: '2012-10-17',
  Statement: [
    { Effect: 'Allow', Action: ['iam:CreatePolicyVersion', 'iam:PassRole', 'lambda:CreateFunction'], Resource: '*' },
    { Effect: 'Allow', Action: 'lambda:InvokeFunction', Resource: 'arn:aws:lambda:ap-south-1:884264984984:function:ispm-test-fn' },
  ],
});
const ok = policyChecks(esc, scoped, { task: 'limit', flagged, ruleId: 'IAM-07' });
assert.deepEqual([ok.errors, ok.warnings, ok.fixed], [[], [], true]);
assert.deepEqual(policyChecks(esc, limitResources(esc, { '0|lambda:InvokeFunction': ['ispm-test-fn'] }), { task: 'limit', flagged }).errors, ['ispm-test-fn is not an ARN: use the template.']);
assert.deepEqual(policyChecks(esc, esc, { task: 'limit', flagged, ruleId: 'IAM-07' }).warnings, ["This change doesn't fix IAM-07 yet: lambda:InvokeFunction is still on every resource."]);
const gone = { ...scoped, Statement: [scoped.Statement[1]] }; // the admin deleted statement 1 in the JSON
assert.deepEqual(policyChecks(esc, gone, { task: 'limit', flagged }).warnings, ["Statement 1 of today's policy loses iam:CreatePolicyVersion, iam:PassRole, lambda:CreateFunction: the role can no longer use them."]);
assert.deepEqual(policyChecks(esc, { Statement: [{ Effect: 'Allow', Action: 'a:B', Resource: '*' }] }).warnings.slice(-1), ["Statement 1 of today's policy is gone: the role loses those permissions."]);
assert.deepEqual(policyChecks(wildDoc(), { Statement: [{ Effect: 'Allow', Action: 's3:GetObject', Resource: '*' }] }, { task: 'keep' }).warnings, []); // s3:* narrowed: not lost
assert.deepEqual(policyChecks({ Statement: [{ Effect: 'Allow', Action: 's3:*', Resource: '*' }] }, { Statement: [{ Effect: 'Allow', Action: ['s3:GetObject', 'ec2:RunInstances'], Resource: '*' }] }, { task: 'keep' }).warnings, ["You added ec2:RunInstances, which the role doesn't have today."]);
assert.equal(policyChecks(esc, { Statement: [] }).errors[0], "The policy can't be empty: keep at least one action, or do it by hand.");
assert.ok(policyChecks(esc, { Statement: [{ Effect: 'Allow', Action: 'a:B' }] }).errors.includes('Statement 1 has no Resource.'));
assert.ok(policyChecks(esc, { Statement: [{ Effect: 'Allow', Action: 'a:B', Resource: 'x'.repeat(7000) }] }, { kind: 'managed' }).errors.some((e) => e.startsWith('The policy is too big')));
assert.deepEqual(arnTemplate('s3:GetObject', '1', 'r'), { before: 'arn:aws:s3:::', after: '/*', name: 'bucket' });
assert.equal(arnTemplate('glue:GetTable', '1', 'r'), null);
assert.equal(fillArn(tpl, 'arn:aws:lambda:us-east-1:1:function:f'), 'arn:aws:lambda:us-east-1:1:function:f');
assert.equal(arnTemplate('lambda:InvokeFunction', '1', '').before, 'arn:aws:lambda:*:1:function:');
// "Add these back": the action returns with today's Resource and Condition
const today2 = { Statement: [{ Effect: 'Allow', Action: 's3:*', Resource: 'arn:aws:s3:::b/*' }, { Effect: 'Allow', Action: 'kms:*', Resource: '*', Condition: { Bool: { x: 'true' } } }] };
const back = addActions({ Statement: [{ Effect: 'Allow', Action: 's3:GetObject', Resource: 'arn:aws:s3:::b/*' }] }, ['s3:PutObject', 'kms:Decrypt'], today2);
assert.deepEqual(back.Statement, [
  { Effect: 'Allow', Action: ['s3:GetObject', 's3:PutObject'], Resource: 'arn:aws:s3:::b/*' },
  { Effect: 'Allow', Action: 'kms:Decrypt', Resource: '*', Condition: { Bool: { x: 'true' } } },
]);
assert.deepEqual(policyChecks(null, { Statement: [{ Effect: 'Allow', Action: 'iam:GetRole', Resource: '*' }] }, { kind: 'managed' }), { errors: [], warnings: [], fixed: false, added: false });
// example A (IAM-06): a wildcard is the problem
const wild = { Statement: [{ Effect: 'Allow', Action: 's3:*', Resource: '*' }] };
assert.equal(policyTask(wild, 'IAM-06', []), 'keep');
assert.deepEqual([...redActions(wild, 'keep')], ['0|s3:*']);

const trust = { Statement: [{ Effect: 'Allow', Principal: { AWS: ['arn:aws:iam::111111111111:root', '*'] } }, { Effect: 'Deny', Principal: '*' }] };
assert.deepEqual(principalsOf(trust).map((p) => p.kind), ['AWS', 'Anyone']);
assert.equal(accountOf('arn:aws:iam::111111111111:role/x'), '111111111111');
assert.equal(accountOf('*'), '');

const doc = {
  Version: '2012-10-17',
  Statement: [
    { Effect: 'Allow', Action: ['s3:*', 'ec2:DescribeInstances'], Resource: '*' },
    { Effect: 'Deny', Action: 's3:DeleteBucket', Resource: '*' },
  ],
};
const rows = policyRows(doc);
assert.deepEqual(rows.map((r) => r.service), ['s3', 'ec2']);
const keep = defaultKeep(rows);
assert.equal(keep['0|s3:GetObject'], false); // no usage data: nothing from the wildcard is ticked
assert.equal(keep['0|s3:PutObject'], false); // a write from the wildcard
assert.equal(keep['0|ec2:DescribeInstances'], true); // granted by name
const out = buildPolicy(doc, rows, keep);
assert.ok(!out.Statement[0].Action.includes('s3:*'));
assert.ok(out.Statement[0].Action.includes('ec2:DescribeInstances'));
assert.deepEqual(out.Statement[1], doc.Statement[1]); // Deny untouched
const none = buildPolicy(doc, rows, {});
assert.equal(none.Statement.length, 1); // the emptied Allow statement is dropped
const added = buildPolicy(doc, rows, { '0|s3:PutObjectAcl': true }, { '0|s3': ['s3:PutObjectAcl'] });
assert.equal(added.Statement[0].Action, 's3:PutObjectAcl');

assert.deepEqual(journey({ status: 'PENDING_APPROVAL', requiredApprovals: 1 }), { stages: ['Plan', 'Review', 'Approval', 'Run in AWS', 'Verified and finding closed'], at: 2 });
assert.equal(journey({ status: 'EXECUTING', requiredApprovals: 1 }).at, 3);
assert.equal(journey({ status: 'EXECUTED', requiredApprovals: 1 }).at, 4); // being verified: the 5th step is current
assert.equal(journey({ status: 'VERIFIED', requiredApprovals: 1 }).at, 4); // checked in AWS: still waiting for the sync
assert.equal(journey({ status: 'RESOLVED', requiredApprovals: 1 }).at, 5); // the sync closed the finding: all 5 done, no 6th
assert.equal(journey({ status: 'EXECUTING', requiredApprovals: 0 }).at, 2);
assert.equal(journey({ status: 'RESOLVED', requiredApprovals: 0 }).at, 4);
assert.equal(journey({ status: 'FAILED' }).at, -1);
// Access Advisor: s3 used per action, ec2 not used at all
const usage = usageOf({
  usage_basis: { source: 'access_advisor', available: true, window_days: 90, granularity: 'action', services: [{ namespace: 's3', actions: ['s3:GetObject', 's3:PutObject'] }], used_patterns: ['s3:GetObject', 's3:PutObject'] },
});
assert.equal(usageOf({ usage_basis: { source: 'access_advisor', available: false } }), null);
const uRows = policyRows(doc, usage);
assert.deepEqual(uRows.map((r) => r.used), [true, false]);
const uKeep = defaultKeep(uRows, usage);
assert.equal(uKeep['0|s3:PutObject'], true); // a write, but it was used
assert.equal(uKeep['0|s3:ListBucket'], false); // a read nobody used
assert.equal(uKeep['0|ec2:DescribeInstances'], true); // granted by name: not what the finding is about
assert.equal(suggestions('s3', usage)[0], 's3:GetObject');
assert.ok(suggestions('*').includes('sqs:SendMessage'));

const now = Date.parse('2026-12-14T00:00:00Z');
assert.equal(ago(null, now), 'never');
assert.equal(ago('2026-12-11T00:00:00Z', now), '3 days ago');
assert.equal(ago('bad', now), '');
const ev = evidence({ actionType: 'deactivate_key', diff: [{ change: 'changed' }], usage_basis: { source: 'iam:GetAccessKeyLastUsed', last_used: '2026-12-10T00:00:00Z', last_used_in: 's3/us-east-1' } }, now);
assert.equal(ev.counts, '1 changed');
assert.ok(ev.impact.startsWith('Turns the access key off'));
assert.deepEqual(ev.facts[0], { text: 'The key was last used 4 days ago by s3 in us-east-1.', tone: 'medium' });
assert.equal(evidence({ usage_basis: { source: 'iam:GetAccessKeyLastUsed', last_used: null } }, now).facts[0].tone, 'low');
assert.deepEqual(evidence({}).facts, []);

// pool: every item once, never more than n at a time, failures kept
let live = 0;
let peak = 0;
const seen = [];
await pool([1, 2, 3, 4, 5], 2, async (x) => {
  live++;
  peak = Math.max(peak, live);
  await new Promise((r) => setTimeout(r, 5));
  live--;
  if (x === 3) throw new Error('no');
  return x * 10;
}, (i, r) => seen.push([i, r.ok ?? r.error.message]));
assert.equal(peak, 2);
assert.deepEqual(seen.sort((a, b) => a[0] - b[0]), [[0, 10], [1, 20], [2, 'no'], [3, 40], [4, 50]]);
let calls = 0;
await pool([1, 2, 3], 1, async () => calls++, () => {}, () => calls >= 1);
assert.equal(calls, 1);
assert.deepEqual(groupErrors(['a', 'b', 'a']), [{ message: 'a', count: 2 }, { message: 'b', count: 1 }]);

console.log('oneClick ok');
