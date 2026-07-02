// Tests for `pacto demo` (bin/pacto.js cmdDemo) — the adoption hero.
// Acceptance (BACKLOG idea, 2026-07-02): the demo writes its four report
// files into the CALLER'S cwd (npx runs it from a cache dir nobody cds
// into), the printed replay hint is copy-pasteable from that cwd, and the
// checked-in example reports stop churning on every demo run.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, access } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const BIN = fileURLToPath(new URL('../bin/pacto.js', import.meta.url));
const REPO = fileURLToPath(new URL('..', import.meta.url));

test('CLI: pacto demo writes reports to the cwd and the replay hint works from there', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'pacto-demo-'));
  const checkedIn = path.join(REPO, 'examples', 'order-bot', 'contract.report.json');
  const before = await readFile(checkedIn, 'utf8');

  const res = spawnSync(process.execPath, [BIN, 'demo'], { cwd: dir, encoding: 'utf8' });
  assert.equal(res.status, 0, res.stderr || res.stdout);

  // All four artifacts land in the cwd the demo was run from.
  for (const f of [
    'order-bot.report.md',
    'order-bot.report.json',
    'order-bot.buggy.report.md',
    'order-bot.buggy.report.json',
  ]) {
    await access(path.join(dir, f)); // throws if the demo did not write it
  }

  // The printed paths are cwd-relative — copy-pasteable, no package internals.
  assert.match(res.stdout, /report : order-bot\.report\.md/);
  assert.match(res.stdout, /pacto replay order-bot\.buggy\.report\.json 1/);

  // The reproduce line INSIDE the buggy report points at the cwd artifact,
  // not into the package directory.
  const buggyMd = await readFile(path.join(dir, 'order-bot.buggy.report.md'), 'utf8');
  assert.match(buggyMd, /reproduce: pacto replay order-bot\.report\.json 1/);

  // Checked-in example reports stay byte-identical (no demo-run churn).
  assert.equal(
    await readFile(checkedIn, 'utf8'),
    before,
    'demo must not rewrite examples/order-bot/contract.report.json'
  );

  // The hint is honest: replaying the preserved buggy report from the same
  // cwd reproduces the planted violation. The package files climb out of
  // this temp cwd, so meta paths stay ABSOLUTE (the self-contained fallback)
  // and the adapter/system resolve even though the report lives in a temp
  // dir — this is the fallback half of tests/report-paths.test.mjs.
  const replay = spawnSync(
    process.execPath,
    [BIN, 'replay', 'order-bot.buggy.report.json', '1'],
    { cwd: dir, encoding: 'utf8' }
  );
  assert.equal(replay.status, 0, replay.stderr || replay.stdout);
  assert.match(replay.stdout, /VIOLATION reproduced/);
});
