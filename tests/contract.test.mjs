// Tests for src/contract.js (Pacto v3 module A — the contract parser).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

import { parseContract } from '../src/contract.js';

const here = dirname(fileURLToPath(import.meta.url));
const fixtureSource = readFileSync(join(here, 'fixtures', 'sample-contract.md'), 'utf8');

// Wrap a raw observation string in a minimal contract and return the parsed
// observations of its single step.
function obsOf(obsText) {
  const src = `# System: T\n\n## Scenario: s\n\n- a: "m" -> ${obsText}\n`;
  return parseContract(src).scenarios[0].steps[0].observations;
}

// ---------------------------------------------------------------------------
// Full parse of the canonical fixture
// ---------------------------------------------------------------------------

test('fixture: system name and intent', () => {
  const ast = parseContract(fixtureSource);
  assert.equal(ast.system, 'Order bot — Ney Lanches');
  assert.equal(
    ast.intent,
    'A WhatsApp bot that takes food orders from the menu.\n' +
      'This document is the source of truth: the code is derived from it.'
  );
});

test('fixture: vocabulary collected verbatim', () => {
  const ast = parseContract(fixtureSource);
  assert.equal(ast.vocabulary.length, 3);
  assert.equal(
    ast.vocabulary[0],
    'An **order** has: items, total, status (building | confirmed | paid | cancelled)'
  );
  assert.equal(ast.vocabulary[2], 'The **menu** is the only source of prices — the bot never invents a price.');
});

test('fixture: flow stages with names and produces', () => {
  const ast = parseContract(fixtureSource);
  assert.equal(ast.flows.length, 1);
  const flow = ast.flows[0];
  assert.equal(flow.name, 'customer sends a message');
  assert.deepEqual(
    flow.stages.map((s) => [s.index, s.name]),
    [
      [1, 'understand the message'],
      [2, 'validate against the menu'],
      [3, 'update the order'],
      [4, 'reply'],
    ]
  );
  assert.equal(flow.stages[0].produces, 'the intent, e.g. add_item("x-burger", 2)');
  assert.equal(flow.stages[1].produces, 'item approved with menu price, or refusal with closest suggestion');
  assert.equal(flow.stages[2].produces, 'items and total recalculated');
  assert.equal(flow.stages[3].produces, 'message quoting the new total');
});

test('fixture: whens with actions and rules', () => {
  const ast = parseContract(fixtureSource);
  assert.deepEqual(
    ast.whens.map((w) => w.action),
    [
      'the customer adds an item',
      'the customer confirms the order',
      'the customer pays',
      'the customer cancels',
    ]
  );
  assert.equal(ast.whens[0].rules.length, 3);
  assert.equal(ast.whens[0].rules[2], 'the total grows by price × quantity');
  assert.equal(ast.whens[3].rules.length, 2);
});

test('fixture: scenario "happy path" steps', () => {
  const ast = parseContract(fixtureSource);
  assert.equal(ast.scenarios.length, 3);
  const s = ast.scenarios[0];
  assert.equal(s.name, 'happy path');
  assert.equal(s.steps.length, 3);
  for (const step of s.steps) {
    assert.equal(step.kind, 'message');
    assert.equal(step.actor, 'customer');
  }
  assert.deepEqual(
    s.steps.map((st) => st.message),
    ['2 x-burgers and a coke', "that's all", 'paid']
  );
  // step 1: three equals observations, split on '·'
  assert.deepEqual(s.steps[0].observations, [
    { kind: 'equals', key: 'items', value: '2x X-Burger + 1x Coke', src: 'items: 2x X-Burger + 1x Coke' },
    { kind: 'equals', key: 'total', value: 58, src: 'total: 58.00' },
    { kind: 'equals', key: 'status', value: 'building', src: 'status: building' },
  ]);
  // step 2: equals + mentions
  assert.deepEqual(s.steps[1].observations, [
    { kind: 'equals', key: 'status', value: 'confirmed', src: 'status: confirmed' },
    { kind: 'mentions', key: 'reply', text: '58.00', src: 'reply mentions "58.00"' },
  ]);
  // step 3: single equals
  assert.deepEqual(s.steps[2].observations, [{ kind: 'equals', key: 'status', value: 'paid', src: 'status: paid' }]);
});

test('fixture: scenario "cancel after paying" — given step and still: sugar', () => {
  const ast = parseContract(fixtureSource);
  const s = ast.scenarios[1];
  assert.equal(s.name, 'cancel after paying');
  assert.equal(s.steps.length, 2);

  const given = s.steps[0];
  assert.equal(given.kind, 'given');
  assert.equal(given.text, 'given a paid order of 58.00');
  assert.equal(given.actor, null);
  assert.equal(given.message, null);
  assert.deepEqual(given.observations, []);

  const msg = s.steps[1];
  assert.equal(msg.kind, 'message');
  assert.equal(msg.actor, 'customer');
  assert.equal(msg.message, 'cancel it');
  assert.deepEqual(msg.observations, [
    { kind: 'equals', key: 'status', value: 'paid', src: 'status still: paid' },
    { kind: 'mentions', key: 'reply', text: 'attendant', src: 'reply mentions "attendant"' },
  ]);
});

test('fixture: scenario "item not on the menu" — unchanged + mentions', () => {
  const ast = parseContract(fixtureSource);
  const s = ast.scenarios[2];
  assert.equal(s.name, 'item not on the menu');
  assert.equal(s.steps.length, 1);
  const step = s.steps[0];
  assert.equal(step.kind, 'message');
  assert.equal(step.actor, 'customer');
  assert.equal(step.message, 'one x-salad');
  assert.deepEqual(step.observations, [
    { kind: 'unchanged', key: 'total', src: 'total unchanged' },
    { kind: 'mentions', key: 'reply', text: 'X-Burger', src: 'reply mentions "X-Burger"' },
  ]);
});

test('fixture: always entries, including the *(...)* unchecked one', () => {
  const ast = parseContract(fixtureSource);
  assert.equal(ast.always.length, 4);
  assert.deepEqual(ast.always[0], {
    text: 'the total is always the exact sum of the items (menu price × quantity)',
    unchecked: false,
    uncheckedReason: null,
  });
  assert.equal(ast.always[1].unchecked, false);
  assert.equal(ast.always[2].unchecked, false);
  assert.deepEqual(ast.always[3], {
    text: 'the bot replies within 5 seconds',
    unchecked: true,
    uncheckedReason: 'not checkable by the gate — measure in production',
  });
});

test('fixture: human bullets and no cases', () => {
  const ast = parseContract(fixtureSource);
  assert.deepEqual(ast.human, [
    'warmth and tone of the messages',
    'promotions and exceptions agreed at the counter',
  ]);
  assert.deepEqual(ast.cases, []);
});

// ---------------------------------------------------------------------------
// Observation grammar
// ---------------------------------------------------------------------------

test('observations: equals with number, quoted string, bare string, booleans', () => {
  assert.deepEqual(obsOf('total: 58.00'), [{ kind: 'equals', key: 'total', value: 58, src: 'total: 58.00' }]);
  assert.deepEqual(obsOf('delta: -3.5'), [{ kind: 'equals', key: 'delta', value: -3.5, src: 'delta: -3.5' }]);
  assert.deepEqual(obsOf('reply: "all good: really"'), [
    { kind: 'equals', key: 'reply', value: 'all good: really', src: 'reply: "all good: really"' },
  ]);
  assert.deepEqual(obsOf('status: building'), [
    { kind: 'equals', key: 'status', value: 'building', src: 'status: building' },
  ]);
  assert.deepEqual(obsOf('done: true'), [{ kind: 'equals', key: 'done', value: true, src: 'done: true' }]);
  assert.deepEqual(obsOf('done: false'), [{ kind: 'equals', key: 'done', value: false, src: 'done: false' }]);
});

test('observations: "still:" sugar becomes plain equals', () => {
  assert.deepEqual(obsOf('status still: paid'), [
    { kind: 'equals', key: 'status', value: 'paid', src: 'status still: paid' },
  ]);
  assert.deepEqual(obsOf('total still: 58.00'), [
    { kind: 'equals', key: 'total', value: 58, src: 'total still: 58.00' },
  ]);
});

test('observations: mentions (key normalized, quoted text kept verbatim)', () => {
  assert.deepEqual(obsOf('Reply mentions "X-Burger"'), [
    { kind: 'mentions', key: 'reply', text: 'X-Burger', src: 'Reply mentions "X-Burger"' },
  ]);
});

test('observations: unchanged', () => {
  assert.deepEqual(obsOf('Total   Price unchanged'), [
    { kind: 'unchanged', key: 'total price', src: 'Total   Price unchanged' },
  ]);
});

test('observations: note fallback for free prose — never dropped', () => {
  assert.deepEqual(obsOf('the bot sounds polite'), [
    { kind: 'note', key: null, text: 'the bot sounds polite', src: 'the bot sounds polite' },
  ]);
});

test('observations: splits on both "·" and ";"', () => {
  const obs = obsOf('a: 1 · b: 2; c unchanged');
  assert.deepEqual(
    obs.map((o) => [o.kind, o.key]),
    [
      ['equals', 'a'],
      ['equals', 'b'],
      ['unchanged', 'c'],
    ]
  );
  assert.equal(obs[0].value, 1);
  assert.equal(obs[1].value, 2);
});

test('observations: separators inside quotes do not split', () => {
  assert.deepEqual(obsOf('reply mentions "a; b · c"'), [
    { kind: 'mentions', key: 'reply', text: 'a; b · c', src: 'reply mentions "a; b · c"' },
  ]);
});

// ---------------------------------------------------------------------------
// Step parsing details
// ---------------------------------------------------------------------------

test('steps: trailing parenthetical after the quoted message is ignored', () => {
  const src = '# System: T\n\n## Scenario: s\n\n- customer: "hi there" (typed slowly) -> status: ok\n';
  const step = parseContract(src).scenarios[0].steps[0];
  assert.equal(step.kind, 'message');
  assert.equal(step.actor, 'customer');
  assert.equal(step.message, 'hi there');
  assert.deepEqual(step.observations, [{ kind: 'equals', key: 'status', value: 'ok', src: 'status: ok' }]);
});

test('steps: "->" inside the quoted message does not start the observations', () => {
  const src = '# System: T\n\n## Scenario: s\n\n- customer: "go -> left" -> status: ok\n';
  const step = parseContract(src).scenarios[0].steps[0];
  assert.equal(step.kind, 'message');
  assert.equal(step.message, 'go -> left');
  assert.equal(step.observations.length, 1);
});

test('steps: free setup text (no "given" word) is kind given; given may carry observations', () => {
  const src =
    '# System: T\n\n## Scenario: s\n\n- an empty cart\n- given a fresh session -> total: 0\n';
  const [free, given] = parseContract(src).scenarios[0].steps;
  assert.equal(free.kind, 'given');
  assert.equal(free.text, 'an empty cart');
  assert.equal(free.actor, null);
  assert.equal(free.message, null);
  assert.deepEqual(free.observations, []);
  assert.equal(given.kind, 'given');
  assert.equal(given.text, 'given a fresh session');
  assert.deepEqual(given.observations, [{ kind: 'equals', key: 'total', value: 0, src: 'total: 0' }]);
});

// ---------------------------------------------------------------------------
// Cases tables
// ---------------------------------------------------------------------------

const CASES_FIXTURE = `# System: Calc

Pure addition, contract-first.

## Cases: add

| a | b | out |
|---|---|-----|
| 1 | 2 | 3 |
| -1.5 | 1 | -0.5 |
| 0 | 0 | 0 |
`;

test('cases: "## Cases: fnName" table parsing', () => {
  const ast = parseContract(CASES_FIXTURE);
  assert.equal(ast.system, 'Calc');
  assert.equal(ast.cases.length, 1);
  const c = ast.cases[0];
  assert.equal(c.fn, 'add');
  assert.deepEqual(c.header, ['a', 'b', 'out']);
  assert.deepEqual(c.rows, [
    ['1', '2', '3'],
    ['-1.5', '1', '-0.5'],
    ['0', '0', '0'],
  ]);
});

test('cases: plain "## Cases" has fn null', () => {
  const src = '# System: T\n\n## Cases\n\n| in | out |\n|----|-----|\n| a | b |\n';
  const c = parseContract(src).cases[0];
  assert.equal(c.fn, null);
  assert.deepEqual(c.header, ['in', 'out']);
  assert.deepEqual(c.rows, [['a', 'b']]);
});

// ---------------------------------------------------------------------------
// Heading tolerance
// ---------------------------------------------------------------------------

test('headings: reserved words are case-insensitive', () => {
  const src =
    '# SYSTEM: T\n\nIntent line.\n\n## VOCABULARY\n\n- a noun\n\n## flow: f\n\n1. step -> out\n\n## ALWAYS\n\n- an invariant\n';
  const ast = parseContract(src);
  assert.equal(ast.system, 'T');
  assert.deepEqual(ast.vocabulary, ['a noun']);
  assert.equal(ast.flows[0].name, 'f');
  assert.equal(ast.always[0].text, 'an invariant');
});

// ---------------------------------------------------------------------------
// Malformed contracts throw with a line number
// ---------------------------------------------------------------------------

function assertThrowsAtLine(fn, lineNo, msgRe) {
  assert.throws(fn, (err) => {
    assert.ok(err instanceof Error);
    assert.match(err.message, /^\[line \d+\]/, `error must carry a line number: ${err.message}`);
    assert.match(err.message, new RegExp(`^\\[line ${lineNo}\\]`), `expected line ${lineNo}: ${err.message}`);
    if (msgRe) assert.match(err.message, msgRe);
    return true;
  });
}

test('malformed: section before the "# System:" title', () => {
  assertThrowsAtLine(() => parseContract('## Always\n- x\n'), 1, /must start with "# System:/);
});

test('malformed: missing title entirely', () => {
  assert.throws(() => parseContract('\n\n'), /\[line 1\] missing "# System:/);
});

test('malformed: unknown section heading', () => {
  const src = '# System: T\n\n## Wibble\n\n- x\n';
  assertThrowsAtLine(() => parseContract(src), 3, /unknown section heading/);
});

test('malformed: flow stage without "->"', () => {
  const src = '# System: T\n\n## Flow: f\n\n1. do stuff\n';
  assertThrowsAtLine(() => parseContract(src), 5, /missing "->"/);
});

test('malformed: non-bullet prose inside a bullet section', () => {
  const src = '# System: T\n\n## Always\n\nnot a bullet\n';
  assertThrowsAtLine(() => parseContract(src), 5, /expected a bullet/);
});

test('malformed: Cases section without a table', () => {
  const src = '# System: T\n\n## Cases: f\n';
  assertThrowsAtLine(() => parseContract(src), 3, /must contain a Markdown table/);
});

test('malformed: Cases row with wrong cell count', () => {
  const src = '# System: T\n\n## Cases\n\n| a | b | out |\n|---|---|-----|\n| 1 | 2 |\n';
  assertThrowsAtLine(() => parseContract(src), 7, /2 cell\(s\) but the header has 3/);
});

test('malformed: empty observations after "->"', () => {
  const src = '# System: T\n\n## Scenario: s\n\n- a: "m" ->\n';
  assertThrowsAtLine(() => parseContract(src), 5, /empty observation/);
});

test('malformed: Flow heading without a name', () => {
  const src = '# System: T\n\n## Flow\n\n1. a -> b\n';
  assertThrowsAtLine(() => parseContract(src), 3, /needs a name/);
});
