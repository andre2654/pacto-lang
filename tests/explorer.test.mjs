// Tests for src/explorer.js (module C) — SPEC §6.
//
// Uses self-owned stub fixtures (stub-adapter-x.mjs / stub-props-x.mjs)
// because module B's fixtures did not exist when this module was built.
// The stub violates "the tool is never used while poisoned" ONLY via the
// 2-action combination poison → use, so shrinking is meaningfully tested.

import test from 'node:test';
import assert from 'node:assert/strict';

import { explore } from '../src/explorer.js';
import * as adapter from './fixtures/stub-adapter-x.mjs';
import * as props from './fixtures/stub-props-x.mjs';

const POISON_CLAUSE = 'the tool is never used while poisoned';
const BUDGET_CLAUSE = 'usage count stays within the safety budget';
const COUNTER_CLAUSE = 'the counter never goes negative';
const HUMAN_CLAUSE = 'the tool replies politely';
const RUST_CLAUSE = 'the tool never rusts';

function freshAst() {
  return {
    system: 'Stub tool',
    intent: 'A stub system used to test the model explorer.',
    vocabulary: [],
    flows: [
      {
        name: 'operator sends a command',
        stages: [
          { index: 1, name: 'parse the command', produces: 'the action verb' },
          { index: 2, name: 'inspect the tool', produces: 'approval or refusal to act' },
          { index: 3, name: 'apply the action', produces: 'updated counters' },
          { index: 4, name: 'reply', produces: 'a message for the operator' },
        ],
      },
    ],
    whens: [],
    scenarios: [],
    cases: [],
    always: [
      { text: POISON_CLAUSE, unchecked: false, uncheckedReason: null },
      { text: BUDGET_CLAUSE, unchecked: false, uncheckedReason: null },
      { text: COUNTER_CLAUSE, unchecked: false, uncheckedReason: null },
      { text: HUMAN_CLAUSE, unchecked: true, uncheckedReason: 'judged by humans, not the gate' },
      { text: RUST_CLAUSE, unchecked: false, uncheckedReason: null },
    ],
    human: [],
  };
}

const SEQUENCES = 200;
const MAX_LEN = 8;

function run(overrides = {}) {
  return explore({
    ast: freshAst(),
    adapter,
    props,
    systemPath: null,
    seed: 0xC0FFEE,
    sequences: SEQUENCES,
    maxLen: MAX_LEN,
    ...overrides,
  });
}

test('determinism: two runs with the same seed are deeply equal', async () => {
  const a = await run();
  const b = await run();
  assert.deepStrictEqual(a, b);
});

test('a different seed may differ (and for these seeds it does)', async () => {
  const a = await run();
  const c = await run({ seed: 0x5EED42 });
  // "may differ" — for this pair of seeds the runs are known to diverge.
  assert.notDeepStrictEqual(a, c);
});

test('a violated invariant is found and minimized to the minimal 2 steps', async () => {
  const r = await run();
  const inv = r.invariants.find((i) => i.clause === POISON_CLAUSE);
  assert.ok(inv, 'poison invariant result missing');
  assert.equal(inv.status, 'fail');
  assert.equal(inv.source, 'state.contaminated stays false — the tool must never be used while poisoned');
  const ce = inv.counterexample;
  assert.ok(ce, 'counterexample missing');
  assert.equal(ce.steps.length, 2, 'minimized counterexample must be exactly poison → use');
  assert.deepStrictEqual(ce.steps.map((s) => s.message), ['poison', 'use']);
  assert.ok(typeof ce.detail === 'string' && ce.detail.length > 0);
  // steps carry exactly { actor, message, text } for `pacto replay`
  for (const s of ce.steps) {
    assert.deepStrictEqual(Object.keys(s).sort(), ['actor', 'message', 'text']);
    assert.equal(s.actor, 'operator');
  }
});

test('counterexample ids are sequential from 1, in result order', async () => {
  const r = await run();
  const ids = r.invariants.filter((i) => i.counterexample).map((i) => i.counterexample.id);
  assert.deepStrictEqual(ids, [1, 2]);
});

test('blame is attached after re-running the minimized sequence', async () => {
  const r = await run();

  // Poison invariant: the "inspect the tool" stage check catches it.
  const poison = r.invariants.find((i) => i.clause === POISON_CLAUSE);
  const blame = poison.counterexample.blame;
  assert.ok(blame, 'blame missing on poison counterexample');
  assert.equal(blame.flow, 'operator sends a command');
  assert.equal(blame.where, 'inspect the tool');
  assert.equal(blame.code, 'tests/fixtures/stub-adapter-x.mjs#inspect');
  assert.deepStrictEqual(
    blame.stages.map((s) => [s.stage, s.status]),
    [
      ['parse the command', 'ok'],
      ['inspect the tool', 'violated'],
      ['apply the action', 'tainted'],
      ['reply', 'tainted'],
    ],
  );
  assert.equal(blame.stages[1].should, 'refuse to use a poisoned tool');
  assert.equal(blame.stages[1].produced, 'approved use of a poisoned tool');

  // Budget invariant: minimal 3 uses; no stage check catches it → where null.
  const budget = r.invariants.find((i) => i.clause === BUDGET_CLAUSE);
  assert.equal(budget.status, 'fail');
  assert.deepStrictEqual(budget.counterexample.steps.map((s) => s.message), ['use', 'use', 'use']);
  const b2 = budget.counterexample.blame;
  assert.ok(b2, 'blame missing on budget counterexample');
  assert.equal(b2.where, null, 'no stage check is violated → where must be null (honest unknown)');
  assert.equal(b2.code, null);
  assert.deepStrictEqual(
    b2.stages.map((s) => [s.stage, s.status]),
    [
      ['parse the command', 'ok'],
      ['inspect the tool', 'ok'],
      ['apply the action', 'ok'],
      ['reply', 'unchecked'],
    ],
  );
});

test('unchecked always entries carry the exact SPEC §6 notes', async () => {
  const r = await run();
  const marked = r.invariants.find((i) => i.clause === HUMAN_CLAUSE);
  assert.deepStrictEqual(marked, {
    clause: HUMAN_CLAUSE,
    source: null,
    status: 'unchecked',
    sequencesRun: 0,
    note: 'marked not checkable: judged by humans, not the gate',
  });
  const untranslated = r.invariants.find((i) => i.clause === RUST_CLAUSE);
  assert.deepStrictEqual(untranslated, {
    clause: RUST_CLAUSE,
    source: null,
    status: 'unchecked',
    sequencesRun: 0,
    note: 'no translation — run: pacto translate',
  });
});

test('no props at all → every clause honestly unchecked, nothing explored', async () => {
  const r = await run({ props: null });
  assert.equal(r.sequences, 0);
  assert.equal(r.totalActions, 0);
  assert.equal(r.invariants.length, 5);
  for (const inv of r.invariants) assert.equal(inv.status, 'unchecked');
  assert.equal(r.invariants[0].note, 'no translation — run: pacto translate');
  assert.equal(r.invariants[3].note, 'marked not checkable: judged by humans, not the gate');
});

test('sequencesRun and totalActions are reported', async () => {
  const r = await run();
  assert.equal(r.sequences, SEQUENCES);
  assert.ok(Number.isInteger(r.totalActions));
  assert.ok(
    r.totalActions >= SEQUENCES && r.totalActions <= SEQUENCES * MAX_LEN,
    `totalActions ${r.totalActions} out of range [${SEQUENCES}, ${SEQUENCES * MAX_LEN}]`,
  );
  const passing = r.invariants.find((i) => i.clause === COUNTER_CLAUSE);
  assert.equal(passing.status, 'pass');
  assert.equal(passing.sequencesRun, SEQUENCES);
  assert.equal(passing.source, 'state.uses >= 0 on every explored state');
  for (const inv of r.invariants) {
    if (inv.status !== 'unchecked') assert.equal(inv.sequencesRun, SEQUENCES);
  }
});

test('invariant results follow the contract Always order', async () => {
  const r = await run();
  assert.deepStrictEqual(
    r.invariants.map((i) => i.clause),
    [POISON_CLAUSE, BUDGET_CLAUSE, COUNTER_CLAUSE, HUMAN_CLAUSE, RUST_CLAUSE],
  );
});
