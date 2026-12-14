// Run: node src/features/remediation/oneClick.check.mjs
/* oxlint-disable no-console */
import assert from 'node:assert/strict';
import { accountOf, asksOf, buildPolicy, defaultKeep, journey, policyRows, principalsOf } from './oneClick.js';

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
console.log('oneClick ok');
