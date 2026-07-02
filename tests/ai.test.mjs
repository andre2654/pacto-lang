// Tests for module F (ai-verbs): src/ai.js, src/translate3.js, src/build3.js, src/identify.js.
// All AI calls go through tests/fixtures/fake-ai.mjs (canned replies keyed on PACTO-MARK markers).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { callAI, stripFences } from '../src/ai.js';
import { translateContract, propsPathFor } from '../src/translate3.js';
import { buildSystem, summarizeFailures } from '../src/build3.js';
import { identifyModule } from '../src/identify.js';

const FAKE_AI = fileURLToPath(new URL('./fixtures/fake-ai.mjs', import.meta.url));
process.env.PACTO_AI_CMD = `node "${FAKE_AI}"`;

const tmpdir = () => mkdtemp(path.join(os.tmpdir(), 'pacto-ai-'));

// Tiny counter adapter (SPEC §3) used by the translate3 smoke-run and build3.
const COUNTER_ADAPTER = `export async function create(opts) { return { n: 0, last: null }; }
export async function setup(sys, text) { throw new Error('unknown setup: ' + text); }
export async function act(sys, step) { sys.n += 1; sys.last = { stage: 'bump', output: { n: sys.n } }; }
export const observers = { counter: (sys) => sys.n };
export function trace(sys) { return sys.last ? [sys.last] : []; }
export const explorer = { actions: [{ name: 'tick', gen: (rng) => ({ actor: 'user', message: 'tick', text: 'user: "tick"' }) }] };
`;

const counterContract = (name) => `# System: ${name}

A tiny counter that only goes up.

## Vocabulary

- the **counter** is a non-negative number

## Flow: user ticks

1. bump -> counter increased

## Always

- the counter is never negative
- ticks feel snappy *(not checkable by the gate)*

## Human

- naming taste
`;

async function readLog(logPath) {
  return (await readFile(logPath, 'utf8')).trim().split('\n');
}

// ------------------------------------------------------------------ ai.js

test('stripFences: unwraps fenced blocks, leaves plain text alone', () => {
  assert.equal(stripFences('```js\nconst a = 1;\n```'), 'const a = 1;');
  assert.equal(stripFences('```\nx\ny\n```'), 'x\ny');
  assert.equal(stripFences('  ```markdown\n# hi\n```  '), '# hi');
  assert.equal(stripFences('  plain text  '), 'plain text');
  assert.equal(stripFences('has ``` inside but not wrapped'), 'has ``` inside but not wrapped');
});

test('callAI: roundtrip through the fake backend, then stripFences', async () => {
  const raw = await callAI('anything\nPACTO-MARK: ECHO-TEST\n');
  assert.match(raw, /```/);
  assert.equal(stripFences(raw), 'hello from fake');
});

test('callAI: failing backend rejects with actionable errors', async () => {
  const saved = process.env.PACTO_AI_CMD;
  try {
    process.env.PACTO_AI_CMD = 'exit 7';
    await assert.rejects(() => callAI('x'), /exited with code 7/);
    process.env.PACTO_AI_CMD = 'sleep 5';
    process.env.PACTO_AI_TIMEOUT_MS = '150';
    await assert.rejects(() => callAI('x'), /timed out/);
  } finally {
    process.env.PACTO_AI_CMD = saved;
    delete process.env.PACTO_AI_TIMEOUT_MS;
  }
});

// ------------------------------------------------------------ translate3.js

test('translate3: happy path writes a mechanically validated props module', async () => {
  const dir = await tmpdir();
  const contractPath = path.join(dir, 'PropsHappy.contract.md');
  const adapterPath = path.join(dir, 'adapter.mjs');
  await writeFile(contractPath, counterContract('PropsHappy'));
  await writeFile(adapterPath, COUNTER_ADAPTER);
  const log = path.join(dir, 'ai.log');
  process.env.FAKE_AI_LOG = log;
  try {
    const res = await translateContract({ contractPath, adapterPath });
    assert.equal(res.attempts, 1);
    assert.equal(res.invariants, 1);
    assert.equal(res.stageChecks, 1);
    assert.equal(res.propsPath, propsPathFor(contractPath));
    assert.ok(res.propsPath.endsWith('PropsHappy.contract.props.mjs'));
    const content = await readFile(res.propsPath, 'utf8');
    assert.match(content, /AI-translated — audit me; regenerate with: pacto translate/);
    assert.doesNotMatch(content, /```/); // fences stripped before writing
    const mod = await import(pathToFileURL(res.propsPath).href);
    assert.equal(mod.invariants[0].clause, 'the counter is never negative');
    assert.equal(typeof mod.invariants[0].create, 'function');
    assert.equal(typeof mod.stageChecks['bump'].check, 'function');
    assert.deepEqual(await readLog(log), ['PROPS-OK']); // exactly one AI call
  } finally {
    delete process.env.FAKE_AI_LOG;
  }
});

test('translate3: retry path — first candidate fails validation, retry succeeds', async () => {
  const dir = await tmpdir();
  const contractPath = path.join(dir, 'PropsRetry.contract.md'); // "PropsRetry" in the path keys the fake to answer garbage first
  const adapterPath = path.join(dir, 'adapter.mjs');
  await writeFile(contractPath, counterContract('PropsRetry'));
  await writeFile(adapterPath, COUNTER_ADAPTER);
  const log = path.join(dir, 'ai.log');
  process.env.FAKE_AI_LOG = log;
  try {
    const res = await translateContract({ contractPath, adapterPath });
    assert.equal(res.attempts, 2);
    assert.deepEqual(await readLog(log), ['PROPS-BAD', 'PROPS-RETRY']); // two AI calls, retry keyed on the marker
    const mod = await import(pathToFileURL(res.propsPath).href);
    assert.equal(mod.invariants[0].clause, 'the counter is never negative');
  } finally {
    delete process.env.FAKE_AI_LOG;
  }
});

// --------------------------------------------------------------- build3.js

test('build3: loop feeds failures back once, stops when verify approves', async () => {
  const dir = await tmpdir();
  const contractPath = path.join(dir, 'contract.md');
  const adapterPath = path.join(dir, 'adapter.mjs');
  const outPath = path.join(dir, 'system.mjs');
  await writeFile(contractPath, counterContract('BuildMe'));
  await writeFile(adapterPath, COUNTER_ADAPTER);
  const log = path.join(dir, 'ai.log');
  process.env.FAKE_AI_LOG = log;
  try {
    let calls = 0;
    const verify = async ({ systemPath }) => {
      calls++;
      const code = await readFile(systemPath, 'utf8');
      if (calls === 1) {
        assert.match(code, /VERSION = 1/); // first generation was written before verify ran
        return {
          meta: {}, unchecked: [], human: [],
          scenarios: [{
            name: 'happy', status: 'fail',
            steps: [{
              text: 'user: "tick"', kind: 'message', status: 'fail',
              observations: [{ src: 'counter: 1', kind: 'equals', status: 'fail', expected: 1, actual: 2 }],
              blame: { flow: 'user ticks', stages: [], where: 'bump', code: null },
            }],
          }],
          exploration: {
            sequences: 10, totalActions: 40,
            invariants: [{
              clause: 'the counter is never negative', source: 'state.counter >= 0', status: 'fail', sequencesRun: 10,
              counterexample: { id: 1, steps: [{ actor: 'user', message: 'tick', text: 'user: "tick"' }], detail: 'counter is -1', blame: { flow: 'user ticks', stages: [], where: 'bump', code: null } },
            }],
          },
          verdict: { status: 'rejected', failed: 2, checked: 2, rootCauses: ['bump'] },
        };
      }
      assert.match(code, /VERSION = 2/); // retry generation replaced the file
      return {
        meta: {}, scenarios: [], exploration: null, unchecked: [], human: [],
        verdict: { status: 'approved', failed: 0, checked: 2, rootCauses: [] },
      };
    };
    const res = await buildSystem({ contractPath, adapterPath, outPath, iters: 3, verify });
    assert.equal(res.approved, true);
    assert.equal(res.iterations, 2);
    assert.equal(calls, 2);
    assert.match(await readFile(outPath, 'utf8'), /VERSION = 2/);
    assert.deepEqual(await readLog(log), ['BUILD-1', 'BUILD-RETRY']); // exactly two AI calls
  } finally {
    delete process.env.FAKE_AI_LOG;
  }
});

test('build3: summarizeFailures reports scenario and invariant failures with blame', () => {
  const text = summarizeFailures({
    verdict: { status: 'rejected', failed: 1, checked: 3, rootCauses: ['validate against the menu'] },
    scenarios: [{
      name: 'item not on the menu', status: 'fail',
      steps: [{
        text: 'customer: "one x-salad"', kind: 'message', status: 'fail',
        observations: [{ src: 'total unchanged', kind: 'unchanged', status: 'fail', expected: 0, actual: 24 }],
        blame: { flow: 'customer sends a message', stages: [], where: 'validate against the menu', code: null },
      }],
    }],
    exploration: {
      invariants: [{
        clause: 'every bot reply only quotes prices that exist on the menu or the current order total',
        status: 'fail', sequencesRun: 300,
        counterexample: { id: 1, steps: [{ actor: 'customer', message: 'one x-salad', text: 'x' }], detail: 'reply quotes 24.00', blame: { where: 'validate against the menu' } },
      }],
    },
    unchecked: [], human: [],
  });
  assert.match(text, /rejected — 1 of 3 checkable clauses failed/);
  assert.match(text, /scenario "item not on the menu" FAILED/);
  assert.match(text, /expected 0, got 24/);
  assert.match(text, /blamed stage: "validate against the menu"/);
  assert.match(text, /always clause FAILED: "every bot reply/);
  assert.match(text, /minimized counterexample: customer: "one x-salad"/);
});

test('build3: attempts land on unique paths so a dynamic-import verify sees every new candidate', async () => {
  // Reproduces the bug of the first real-Claude run (docs/build-run-log.md):
  // all attempts written to ONE path meant Node's ESM cache returned the
  // first candidate forever — the gate re-judged stale code while the AI's
  // fixes never executed, and a passing 2nd candidate was reported rejected.
  const dir = await tmpdir();
  const contractPath = path.join(dir, 'contract.md');
  const adapterPath = path.join(dir, 'adapter.mjs');
  const outPath = path.join(dir, 'system.mjs');
  await writeFile(contractPath, counterContract('CacheBust'));
  await writeFile(adapterPath, COUNTER_ADAPTER);
  const rejected = {
    meta: {}, scenarios: [], exploration: null, unchecked: [], human: [],
    verdict: { status: 'rejected', failed: 1, checked: 1, rootCauses: [] },
  };
  const approved = {
    meta: {}, scenarios: [], exploration: null, unchecked: [], human: [],
    verdict: { status: 'approved', failed: 0, checked: 1, rootCauses: [] },
  };
  // Like a real adapter, judge the candidate by dynamically importing it.
  const verify = async ({ systemPath }) => {
    const mod = await import(pathToFileURL(systemPath).href);
    return mod.VERSION === 2 ? approved : rejected;
  };
  const res = await buildSystem({ contractPath, adapterPath, outPath, iters: 3, verify });
  assert.equal(res.approved, true); // with a shared path the cache made this false
  assert.equal(res.iterations, 2);
  assert.match(res.attemptPath, /system\.attempt-2\.mjs$/);
  assert.match(await readFile(res.attemptPath, 'utf8'), /VERSION = 2/); // audit trail kept
  assert.match(await readFile(outPath, 'utf8'), /VERSION = 2/); // --out holds the approved module
});

test('build3: prompt states the trace entry shape and where the module is written', async () => {
  // Both learned from the first real-Claude build run (docs/build-run-log.md):
  // the candidate used ad-hoc trace keys (silently disabling stage blame) and
  // had to guess where --out lands to write its relative imports.
  const dir = await tmpdir();
  const contractPath = path.join(dir, 'contract.md');
  const adapterPath = path.join(dir, 'adapter.mjs');
  const outPath = path.join(dir, 'system.mjs');
  await writeFile(contractPath, counterContract('PromptShape'));
  await writeFile(adapterPath, COUNTER_ADAPTER);
  const promptFile = path.join(dir, 'prompt.txt');
  const saved = process.env.PACTO_AI_CMD;
  process.env.PACTO_AI_CMD = `cat > "${promptFile}" && echo 'export const ok = 1;'`;
  try {
    const approve = {
      meta: {}, scenarios: [], exploration: null, unchecked: [], human: [],
      verdict: { status: 'approved', failed: 0, checked: 1, rootCauses: [] },
    };
    const res = await buildSystem({ contractPath, adapterPath, outPath, iters: 1, verify: async () => approve });
    assert.equal(res.approved, true);
    const prompt = await readFile(promptFile, 'utf8');
    assert.match(prompt, /\{ stage, output \}/);
    assert.match(prompt, /## Output location/);
    assert.ok(prompt.includes(res.outPath), 'prompt must name the absolute path the module is written to');
  } finally {
    process.env.PACTO_AI_CMD = saved;
  }
});

test('build3: not approved after iters exhausted returns approved: false', async () => {
  const dir = await tmpdir();
  const contractPath = path.join(dir, 'contract.md');
  const adapterPath = path.join(dir, 'adapter.mjs');
  const outPath = path.join(dir, 'system.mjs');
  await writeFile(contractPath, counterContract('NeverApproved'));
  await writeFile(adapterPath, COUNTER_ADAPTER);
  let calls = 0;
  const rejected = {
    meta: {}, scenarios: [], exploration: null, unchecked: [], human: [],
    verdict: { status: 'rejected', failed: 1, checked: 1, rootCauses: [] },
  };
  const verify = async () => { calls++; return rejected; };
  const res = await buildSystem({ contractPath, adapterPath, outPath, iters: 2, verify });
  assert.equal(res.approved, false);
  assert.equal(res.iterations, 2);
  assert.equal(calls, 2);
  assert.equal(res.result.verdict.status, 'rejected');
});

// ------------------------------------------------------------- identify.js

test('identify: fn-mode keeps confirmed Cases rows, annotates wrong ones as unconfirmed', async () => {
  const dir = await tmpdir();
  const modulePath = path.join(dir, 'math.mjs');
  const outPath = path.join(dir, 'math.contract.md');
  await writeFile(modulePath, 'export function add(a, b) { return a + b; }\n');
  const res = await identifyModule({ modulePath, outPath });
  const text = await readFile(outPath, 'utf8');
  assert.match(text, /^# System: TinyMath/m);
  assert.match(text, /^\|\s*2\s*\|\s*3\s*\|\s*5\s*\|/m); // correct row stays in the table
  assert.doesNotMatch(text, /^\|\s*2\s*\|\s*2\s*\|\s*5\s*\|/m); // wrong row removed from the table…
  assert.match(text, /<!-- unconfirmed: \| 2 \| 2 \| 5 \| — expected 5, got 4 -->/); // …and annotated
  assert.match(text, /^\|\s*4,\s*\|\s*1\s*\|\s*5\s*\|/m); // trailing comma tolerated → row confirmed
  assert.match(text, /^\|\s*6, 3\s*\|\s*9\s*\|/m); // collapsed args resplit by arity → row confirmed
  assert.equal(res.summary.casesConfirmed, 3);
  assert.equal(res.summary.casesUnconfirmed, 1);
  assert.match(res.summaryText, /3 case row\(s\) confirmed, 1 unconfirmed/);
});

test('identify: fn-mode refuses a module with no exported functions', async () => {
  const dir = await tmpdir();
  const modulePath = path.join(dir, 'data.mjs');
  await writeFile(modulePath, 'export const MENU = { coke: 8 };\n');
  await assert.rejects(
    () => identifyModule({ modulePath, outPath: path.join(dir, 'out.md') }),
    /exports no functions/);
});
