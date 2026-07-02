// Tests for `pacto init` (src/init.js): adoption scaffolding.
// Acceptance (BACKLOG): init works in an empty dir and the result runs
// `pacto verify` (with the dummy scenario) successfully.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import { initProject } from '../src/init.js';
import { verifyContract } from '../src/verify3.js';

const BIN = fileURLToPath(new URL('../bin/pacto.js', import.meta.url));
const tmpdir = () => mkdtemp(path.join(os.tmpdir(), 'pacto-init-'));

test('init writes contract.md + adapter.mjs and the dummy passes the gate', async () => {
  const dir = await tmpdir();
  const res = initProject({ dir });
  assert.deepEqual(
    res.written.map((p) => path.basename(p)).sort(),
    ['adapter.mjs', 'contract.md']
  );

  const result = await verifyContract({
    contractPath: path.join(dir, 'contract.md'),
    adapterPath: path.join(dir, 'adapter.mjs'),
    sequences: 25, // enough to exercise the exploration path, fast for CI
  });
  assert.equal(result.verdict.failed, 0);
  // No props translation yet → Always clauses are honest UNCHECKED warnings.
  assert.ok(
    ['approved', 'approved-with-warnings'].includes(result.verdict.status),
    `verdict was ${result.verdict.status}`
  );
  assert.ok(result.scenarios.length >= 2, 'starter contract ships at least 2 scenarios');
  for (const sc of result.scenarios) assert.equal(sc.status, 'pass', `scenario "${sc.name}"`);
});

test('init refuses to overwrite and never half-writes', async () => {
  const dir = await tmpdir();
  initProject({ dir });
  const before = await readFile(path.join(dir, 'contract.md'), 'utf8');

  assert.throws(() => initProject({ dir }), /refusing to overwrite/);
  assert.equal(
    await readFile(path.join(dir, 'contract.md'), 'utf8'),
    before,
    'existing files must be untouched after a refused init'
  );
});

test('CLI: pacto init in an empty dir exits 0 and prints the next steps', async () => {
  const dir = await tmpdir();
  const res = spawnSync(process.execPath, [BIN, 'init'], { cwd: dir, encoding: 'utf8' });
  assert.equal(res.status, 0, res.stderr);
  assert.match(res.stdout, /contract\.md/);
  assert.match(res.stdout, /adapter\.mjs/);
  assert.match(res.stdout, /next steps/);
  assert.match(res.stdout, /pacto verify contract\.md --adapter adapter\.mjs/);
});

test('CLI: pacto init on a non-empty dir exits 2 with a clear refusal', async () => {
  const dir = await tmpdir();
  initProject({ dir });
  const res = spawnSync(process.execPath, [BIN, 'init'], { cwd: dir, encoding: 'utf8' });
  assert.equal(res.status, 2);
  assert.match(res.stderr, /refusing to overwrite/);
});
