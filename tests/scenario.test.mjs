// Tests for src/scenario.js (module B, SPEC §5) against the deterministic stub
// adapter/props fixtures. Run: node --test tests/scenario.test.mjs

import test from 'node:test';
import assert from 'node:assert/strict';
import { runScenarios } from '../src/scenario.js';
import * as adapter from './fixtures/stub-adapter.mjs';
import * as props from './fixtures/stub-props.mjs';

// ---- tiny AST builders (SPEC §2 shapes; no dependency on module A) ----------

const eq = (key, value) => ({ kind: 'equals', key, value, src: `${key}: ${value}` });
const mentions = (key, text) => ({ kind: 'mentions', key, text, src: `${key} mentions "${text}"` });
const unchanged = (key) => ({ kind: 'unchanged', key, src: `${key} unchanged` });
const note = (text) => ({ kind: 'note', key: null, text, src: text });

const msg = (message, observations = []) => ({
  kind: 'message', actor: 'user', message, text: `user: "${message}"`, observations,
});
const given = (text, observations = []) => ({
  kind: 'given', actor: null, message: null, text, observations,
});

function makeAst(scenarios) {
  return {
    system: 'stub order',
    intent: 'a deterministic mini order for tests',
    vocabulary: [],
    flows: [{
      name: 'user sends a message',
      stages: [
        { index: 1, name: 'parse the message', produces: 'the intent' },
        { index: 2, name: 'apply the change', produces: 'count and total recalculated' },
        { index: 3, name: 'compose the reply', produces: 'reply text' },
      ],
    }],
    whens: [],
    scenarios,
    cases: [],
    always: [],
    human: [],
  };
}

async function run(scenarios, opts = {}) {
  return runScenarios({ ast: makeAst(scenarios), adapter, props, ...opts });
}

// ------------------------------------------------------------------- tests

test('passing scenario → status pass, all observations pass', async () => {
  const { scenarios } = await run([
    {
      name: 'happy path',
      steps: [
        msg('add 2', [eq('total', 20), eq('count', 2), eq('status', 'open'), mentions('reply', '20.00')]),
        msg('close', [eq('status', 'closed'), mentions('reply', 'closed at 20.00')]),
      ],
    },
    { // second scenario proves each scenario gets a fresh system instance
      name: 'fresh instance',
      steps: [msg('add 1', [eq('total', 10), eq('count', 1)])],
    },
  ]);

  assert.equal(scenarios.length, 2);
  for (const s of scenarios) {
    assert.equal(s.status, 'pass');
    for (const step of s.steps) {
      assert.equal(step.status, 'pass');
      assert.equal(step.blame, undefined, 'no blame on passing steps');
      for (const o of step.observations) assert.equal(o.status, 'pass');
    }
  }
});

test('given step runs through adapter.setup (leading "given" stripped)', async () => {
  const { scenarios } = await run([
    {
      name: 'add to a closed order',
      steps: [
        given('given a closed order of 30'),
        msg('add 1', [eq('total', 30), eq('status', 'closed'), mentions('reply', 'closed')]),
      ],
    },
  ]);
  assert.equal(scenarios[0].status, 'pass');
  assert.equal(scenarios[0].steps[0].status, 'pass');
  assert.equal(scenarios[0].steps[1].status, 'pass');
});

test('failing equals → step fail, blame: ok before, violated = where, tainted after, code from provenance', async () => {
  const { scenarios } = await run([
    {
      name: 'wrong price',
      steps: [msg('add-bug 2', [eq('total', 20)])], // system produces 25.00
    },
  ]);

  const [scenario] = scenarios;
  assert.equal(scenario.status, 'fail');
  const [step] = scenario.steps;
  assert.equal(step.status, 'fail');

  const obs = step.observations[0];
  assert.equal(obs.status, 'fail');
  assert.equal(obs.expected, 20);
  assert.equal(obs.actual, 25);

  const { blame } = step;
  assert.ok(blame, 'failing step must carry blame');
  assert.equal(blame.flow, 'user sends a message');
  assert.equal(blame.stages.length, 3);

  const [parse, apply, reply] = blame.stages;
  assert.equal(parse.stage, 'parse the message');
  assert.equal(parse.status, 'ok', 'stage before the violation is ok');
  assert.equal(apply.stage, 'apply the change');
  assert.equal(apply.status, 'violated');
  assert.match(apply.should, /count × 10/);
  assert.match(apply.produced, /25\.00/);
  assert.equal(reply.stage, 'compose the reply');
  assert.equal(reply.status, 'tainted', 'stages after the violation are tainted, not judged');

  assert.equal(blame.where, 'apply the change');
  assert.equal(blame.code, 'tests/fixtures/stub-adapter.mjs', 'blame.code comes from adapter.provenance');
});

test('no stage check violated → blame.where null (honest unknown)', async () => {
  const { scenarios } = await run([
    {
      name: 'mumble',
      steps: [msg('mumble', [mentions('reply', 'hello')])], // reply is "???" → observation fails
    },
  ]);

  const [step] = scenarios[0].steps;
  assert.equal(step.status, 'fail');
  const { blame } = step;
  assert.ok(blame);
  assert.equal(blame.where, null);
  assert.equal(blame.code, null);
  const statuses = blame.stages.map((s) => s.status);
  assert.ok(!statuses.includes('violated') && !statuses.includes('tainted'));
  assert.deepEqual(statuses, ['ok', 'ok', 'unchecked']); // no check exists for the reply stage
});

test('missing observer key → observation unchecked (not fail, not crash)', async () => {
  const { scenarios } = await run([
    {
      name: 'unknown observer',
      steps: [msg('add 1', [eq('flavor', 42), eq('total', 10)])],
    },
  ]);

  const [step] = scenarios[0].steps;
  const [missing, total] = step.observations;
  assert.equal(missing.status, 'unchecked');
  assert.equal(missing.note, 'no observer named "flavor"');
  assert.equal(total.status, 'pass');
  assert.equal(step.status, 'pass', 'unchecked never fails a step');
  assert.equal(scenarios[0].status, 'pass');
});

test('unchanged observation compares before/after snapshots', async () => {
  const { scenarios } = await run([
    {
      name: 'unchanged holds',
      steps: [
        msg('add 2'),
        msg('mumble', [unchanged('total'), unchanged('count'), unchanged('status')]),
      ],
    },
    {
      name: 'unchanged violated',
      steps: [msg('add 1', [unchanged('total')])], // total moves 0 → 10
    },
  ]);

  const holds = scenarios[0];
  assert.equal(holds.status, 'pass');
  for (const o of holds.steps[1].observations) assert.equal(o.status, 'pass');

  const violated = scenarios[1];
  assert.equal(violated.status, 'fail');
  const obs = violated.steps[0].observations[0];
  assert.equal(obs.status, 'fail');
  assert.equal(obs.expected, 0, 'expected = value captured immediately before the step');
  assert.equal(obs.actual, 10);
});

test('adapter.act throwing → step fails with the error message, remaining steps skipped', async () => {
  const { scenarios } = await run([
    {
      name: 'crash mid-scenario',
      steps: [
        msg('boom', [eq('total', 0)]),
        msg('add 1', [eq('total', 10)]),
        msg('close'),
      ],
    },
  ]);

  const [scenario] = scenarios;
  assert.equal(scenario.status, 'fail');

  const [crashed, next, last] = scenario.steps;
  assert.equal(crashed.status, 'fail');
  assert.match(crashed.error, /boom: the stub system exploded on purpose/);
  const evidence = crashed.observations.find((o) => o.status === 'fail');
  assert.ok(evidence, 'the error message is carried as evidence');
  assert.match(evidence.note, /boom/);
  const declared = crashed.observations.find((o) => o.src === 'total: 0');
  assert.equal(declared.status, 'unchecked', 'declared observations were not evaluated');

  assert.equal(next.status, 'skipped');
  assert.equal(last.status, 'skipped');
  for (const o of next.observations) assert.equal(o.status, 'unchecked');
});

test('adapter.setup throwing on unknown setup → step fails, rest skipped', async () => {
  const { scenarios } = await run([
    {
      name: 'bad setup',
      steps: [given('given something impossible'), msg('add 1', [eq('total', 10)])],
    },
  ]);
  const [scenario] = scenarios;
  assert.equal(scenario.status, 'fail');
  assert.equal(scenario.steps[0].status, 'fail');
  // proves the leading "given " was stripped before reaching the adapter
  assert.equal(scenario.steps[0].error, 'unknown setup: something impossible');
  assert.equal(scenario.steps[1].status, 'skipped');
});

test('note observations → unchecked, never dropped', async () => {
  const { scenarios } = await run([
    {
      name: 'prose observation',
      steps: [msg('add 1', [note('the tone stays friendly'), eq('total', 10)])],
    },
  ]);
  const [step] = scenarios[0].steps;
  assert.equal(step.observations.length, 2);
  const [prose, total] = step.observations;
  assert.equal(prose.status, 'unchecked');
  assert.equal(prose.src, 'the tone stays friendly');
  assert.equal(total.status, 'pass');
  assert.equal(step.status, 'pass');
});

test('props omitted → failure still reported, blame honest (all stages unchecked, where null)', async () => {
  const { scenarios } = await run(
    [{ name: 'no props', steps: [msg('add-bug 1', [eq('total', 10)])] }],
    { props: null },
  );
  const [step] = scenarios[0].steps;
  assert.equal(step.status, 'fail');
  assert.ok(step.blame);
  assert.equal(step.blame.where, null);
  assert.equal(step.blame.code, null);
  for (const s of step.blame.stages) assert.equal(s.status, 'unchecked');
});

test('actionable errors on bad inputs', async () => {
  await assert.rejects(() => runScenarios({ ast: null, adapter }), /scenarios array/);
  await assert.rejects(
    () => runScenarios({ ast: makeAst([]), adapter: { create: adapter.create } }),
    /missing required function/,
  );
});
