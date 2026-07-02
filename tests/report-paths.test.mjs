// Tests for report path hygiene (BACKLOG idea, 2026-07-02): report artifacts
// store contract/system/adapter/props paths relative to the report's own
// directory when everything sits at or below it — narrow header lines,
// machine-agnostic checked-in reports, report.json portable across checkouts
// — and `pacto replay` resolves meta paths against the report's directory,
// so both relative and absolute (climb-out) reports reproduce from any cwd.
// The absolute-fallback replay path is exercised by tests/demo.test.mjs
// (demo run from a temp cwd → package files climb out → meta stays absolute).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const BIN = fileURLToPath(new URL('../bin/pacto.js', import.meta.url));
const WALLET = fileURLToPath(new URL('../examples/wallet', import.meta.url));
const UTIL3_URL = pathToFileURL(fileURLToPath(new URL('../src/util3.js', import.meta.url))).href;

const run = (args, cwd) => spawnSync(process.execPath, [BIN, ...args], { cwd, encoding: 'utf8' });

// Copy a wallet example file, repointing its repo-relative util3 import
// ('../../src/util3.js') so the copy also works from a temp directory.
async function copyWalletFile(f, dir) {
  const src = await readFile(path.join(WALLET, f), 'utf8');
  await writeFile(path.join(dir, f), src.replaceAll("'../../src/util3.js'", JSON.stringify(UTIL3_URL)));
}

test('CLI: verify stores meta paths relative to the report dir; replay resolves them from any cwd', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'pacto-paths-'));
  for (const f of ['contract.md', 'adapter.mjs', 'system-buggy.mjs', 'props.mjs', 'contract.props.mjs']) {
    await copyWalletFile(f, dir);
  }

  // Default sequences: same sweep as the checked-in reports → counterexample id 1.
  const res = run(['verify', 'contract.md', '--adapter', 'adapter.mjs', '--system', 'system-buggy.mjs'], dir);
  assert.equal(res.status, 1, res.stderr || res.stdout); // planted idempotency bug → rejected

  // meta paths: bare names relative to the report's directory, not /Users/…
  const meta = JSON.parse(await readFile(path.join(dir, 'contract.report.json'), 'utf8')).meta;
  assert.equal(meta.contract, 'contract.md');
  assert.equal(meta.systemPath, 'system-buggy.mjs');
  assert.equal(meta.adapterPath, 'adapter.mjs');
  assert.equal(meta.propsPath, 'contract.props.mjs');

  // …and the header prints the stored form — machine-agnostic report files.
  const md = await readFile(path.join(dir, 'contract.report.md'), 'utf8');
  assert.match(md, /^contract : contract\.md$/m);
  assert.match(md, /^system   : system-buggy\.mjs$/m);
  assert.ok(!md.includes(dir), 'report.md must not embed the machine-local directory');

  // Replay from an UNRELATED cwd: meta paths resolve against the report's
  // directory, so the counterexample reproduces wherever the report and the
  // files it names travel together.
  const elsewhere = await mkdtemp(path.join(os.tmpdir(), 'pacto-elsewhere-'));
  const replay = run(['replay', path.join(dir, 'contract.report.json'), '1'], elsewhere);
  assert.equal(replay.status, 0, replay.stderr || replay.stdout);
  assert.match(replay.stdout, /VIOLATION reproduced/);
});

test('CLI: meta paths that would climb out of the report dir stay absolute (self-contained)', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'pacto-climb-'));
  const proj = path.join(root, 'proj'); // contract + system + props live here
  const glue = path.join(root, 'glue'); // adapter lives in a SIBLING dir
  await mkdir(proj);
  await mkdir(glue);
  for (const f of ['contract.md', 'system.mjs', 'props.mjs', 'contract.props.mjs']) {
    await copyWalletFile(f, proj);
  }
  await copyWalletFile('adapter.mjs', glue);

  const res = run(
    ['verify', 'contract.md', '--adapter', '../glue/adapter.mjs', '--system', 'system.mjs', '--sequences', '60'],
    proj
  );
  assert.equal(res.status, 0, res.stderr || res.stdout); // fixed system → approved

  const meta = JSON.parse(await readFile(path.join(proj, 'contract.report.json'), 'utf8')).meta;
  assert.equal(meta.contract, 'contract.md'); // stays relative — no climbing needed
  assert.ok(
    path.isAbsolute(meta.adapterPath),
    `adapterPath should stay absolute when relative would climb out, got: ${meta.adapterPath}`
  );

  // The absolute fallback still replays — resolve() passes it through. No
  // counterexample in an approved report, so just re-verify via replay's
  // error path: asking for a missing id must cite the report, not crash.
  const replay = run(['replay', path.join(proj, 'contract.report.json'), '1'], root);
  assert.equal(replay.status, 2, replay.stderr || replay.stdout);
  assert.match(replay.stderr, /no counterexample with id 1/);
});
