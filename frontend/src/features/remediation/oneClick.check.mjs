// Run: node src/features/remediation/oneClick.check.mjs
/* oxlint-disable no-console */
import assert from 'node:assert/strict';
import { accountOf, ago, groupErrors, pool, asksOf, buildPolicy, defaultKeep, evidence, journey, policyRows, principalsOf, suggestions, usageOf } from './oneClick.js';

const asks = asksOf({
  prechecks: [
    { name: 'role readable', result: 'PASS', detail: 'ok' },
    { name: 'OIDC subject', result: 'BLOCK', detail: 'send oidc_sub (and oidc_aud): the subject…' },
    { name: 'bucket', result: 'BLOCK', detail: 'the finding names no bucket: send params.bucket' },
    { name: 'rotation', result: 'BLOCK', detail: 'rotation is already enabled' },
  ],
});
assert.deepEqual(asks.map((a) => [a.kind, a.param]), [['oidc', undefined], ['field', 'bucket'], ['none', undefined]]);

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
assert.equal(keep['0|s3:GetObject'], true); // a read from the wildcard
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

assert.deepEqual(journey({ status: 'PENDING_APPROVAL', requiredApprovals: 1 }), { stages: ['Plan', 'Review', 'Approval', 'Run in AWS', 'Verified', 'Finding closed'], at: 2 });
assert.equal(journey({ status: 'VERIFIED', requiredApprovals: 0 }).at, 3);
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
assert.equal(uKeep['0|ec2:DescribeInstances'], false); // granted, service unused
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
