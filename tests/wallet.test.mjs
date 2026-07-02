// Tests for the second-domain example (examples/wallet): the contract
// language must generalize beyond the order bot. The planted idempotency bug
// must be REJECTED with WHERE = "authorize"; the fixed system must be
// APPROVED. Keeps the committed example from rotting.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { verifyContract } from '../src/verify3.js';

const DIR = path.dirname(fileURLToPath(new URL('../examples/wallet/contract.md', import.meta.url)));
const p = (f) => path.join(DIR, f);

const run = (system) =>
  verifyContract({
    contractPath: p('contract.md'),
    adapterPath: p('adapter.mjs'),
    systemPath: p(system),
    propsPath: p('props.mjs'),
    sequences: 60, // enough for the pooled request ids to collide, fast for CI
  });

test('wallet example: planted idempotency bug → REJECTED, WHERE = authorize', async () => {
  const result = await run('system-buggy.mjs');
  assert.equal(result.verdict.status, 'rejected');
  assert.ok(
    result.verdict.rootCauses.includes('authorize'),
    `root causes were: ${result.verdict.rootCauses.join(', ') || '(none)'}`
  );
  const replayed = result.scenarios.find((s) => s.name === 'replayed request id');
  assert.ok(replayed, 'scenario "replayed request id" exists');
  assert.equal(replayed.status, 'fail', 'the replayed request must double-apply in the buggy system');
});

test('wallet example: fixed system → APPROVED, every scenario passes', async () => {
  const result = await run('system.mjs');
  assert.ok(
    ['approved', 'approved-with-warnings'].includes(result.verdict.status),
    `verdict was ${result.verdict.status}`
  );
  assert.equal(result.verdict.failed, 0);
  for (const sc of result.scenarios) assert.equal(sc.status, 'pass', `scenario "${sc.name}"`);
});
