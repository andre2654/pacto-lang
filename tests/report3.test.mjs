// tests/report3.test.mjs — module D tests (SPEC §8), run with: node --test tests/report3.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { renderReport } from '../src/report3.js';

const fixture = JSON.parse(
  readFileSync(new URL('./fixtures/sample-result.json', import.meta.url), 'utf8')
);
const clone = (o) => JSON.parse(JSON.stringify(o));
const count = (haystack, needle) => haystack.split(needle).length - 1;

// Small inline fixtures for the approved variants.
function makeApprovedResult() {
  return {
    meta: {
      contract: 'examples/order-bot/contract.md',
      systemPath: 'examples/order-bot/system.mjs',
      adapterPath: 'examples/order-bot/adapter.mjs',
      propsPath: 'examples/order-bot/props.mjs',
      seed: 12648430,
      sequences: 300,
      timestamp: '2026-07-01T15:00:00.000Z',
    },
    scenarios: [
      {
        name: 'happy path',
        status: 'pass',
        steps: [
          {
            text: 'customer: "paid"',
            kind: 'message',
            status: 'pass',
            observations: [
              { src: 'status: paid', kind: 'equals', status: 'pass', expected: 'paid', actual: 'paid' },
            ],
          },
        ],
      },
    ],
    exploration: {
      sequences: 300,
      totalActions: 1900,
      invariants: [
        {
          clause: 'the total is always the exact sum of the items (menu price × quantity)',
          source: 'total == sum(item.price * item.qty)',
          status: 'pass',
          sequencesRun: 300,
        },
      ],
    },
    unchecked: [],
    human: [],
    verdict: { status: 'approved', failed: 0, checked: 4, rootCauses: [] },
  };
}

function makeApprovedWithWarningsResult() {
  const r = makeApprovedResult();
  r.exploration = null;
  r.unchecked = [
    '"the bot replies within 5 seconds" — marked not checkable: measure in production',
  ];
  r.verdict = { status: 'approved-with-warnings', failed: 0, checked: 4, rootCauses: [] };
  return r;
}

test('returns text, md and verdict strings', () => {
  const r = renderReport(fixture);
  assert.equal(typeof r.text, 'string');
  assert.equal(typeof r.md, 'string');
  assert.equal(typeof r.verdict, 'string');
});

test('header block carries contract/system/adapter/run + seed', () => {
  const { md } = renderReport(fixture);
  assert.match(md, /^# PACTO REPORT — /m);
  assert.ok(md.includes('contract : examples/order-bot/contract.md'));
  assert.ok(md.includes('system   : examples/order-bot/system-buggy.mjs'));
  assert.ok(md.includes('adapter  : examples/order-bot/adapter.mjs'));
  assert.ok(md.includes('props    : examples/order-bot/props.mjs'));
  assert.ok(md.includes('seed 0xC0FFEE'));
  assert.ok(md.includes('reproducible'));
});

test('all sections of the approved mockup are present, in order', () => {
  const { md } = renderReport(fixture);
  const sections = [
    '## SCENARIOS — exact traces, executed against the real system',
    '## MODEL EXPLORATION',
    "## UNCHECKED — beyond the gate's reach (explicit, never silent)",
    '## HUMAN — what only you can judge',
    '## VERDICT',
  ];
  let last = -1;
  for (const s of sections) {
    const at = md.indexOf(s);
    assert.ok(at > last, `section "${s}" missing or out of order`);
    last = at;
  }
});

test('passing scenario renders as a one-liner with ✅', () => {
  const { md } = renderReport(fixture);
  assert.ok(md.includes('✅ **happy path** — 3 step(s), 6 observation(s) match'));
});

test('failing scenario expands into the stage-by-stage flow block', () => {
  const { md } = renderReport(fixture);
  assert.ok(md.includes('❌ **item not on the menu** — flow inspected stage by stage:'));
  assert.ok(md.includes('Flow: customer sends a message'));
  assert.ok(md.includes('✗  ← THE ERROR IS HERE'));
  assert.ok(md.includes('received:  {"approved":true,"item":"x-salad","price":24}'));
  assert.ok(md.includes('should:    refuse and suggest the closest match'));
  assert.ok(md.includes('produced:  approved "x-salad" at invented price 24.00'));
  // one ok stage, two tainted stages
  assert.ok(md.includes('1. understand the message'));
  assert.equal(count(md.split('## MODEL EXPLORATION')[0], '—  tainted (not judged)'), 2);
});

test('failing scenario emits WHERE / WHAT / CODE lines', () => {
  const { md } = renderReport(fixture);
  assert.ok(md.includes('WHERE : stage "validate against the menu"'));
  assert.ok(md.includes('WHAT  : should refuse and suggest the closest match — produced approved "x-salad" at invented price 24.00'));
  assert.ok(md.includes('CODE  : examples/order-bot/system-buggy.mjs (compilation provenance)'));
});

test('honest variant when blame.where is null', () => {
  const r = clone(fixture);
  const blame = r.scenarios[1].steps[0].blame;
  blame.where = null;
  blame.code = null;
  blame.stages = blame.stages.map((s) => ({ stage: s.stage, status: s.status === 'violated' ? 'ok' : 'unchecked' }));
  const { md } = renderReport(r);
  assert.ok(md.includes('WHERE : unknown — all stage checks passed; consider adding stage checks'));
  // WHAT falls back to the failing observation evidence
  assert.ok(md.includes('WHAT  : "total unchanged" — expected 0, got 24'));
  assert.ok(md.includes('CODE  : unknown — no provenance recorded'));
});

test('model exploration lists every invariant with its audit line', () => {
  const { md } = renderReport(fixture);
  assert.ok(md.includes('## MODEL EXPLORATION — 300 action sequences generated'));
  // passing invariant
  assert.ok(md.includes('✅ "the total is always the exact sum of the items (menu price × quantity)" · 300 sequences, 0 failures'));
  assert.ok(md.includes('AI translation (audit me): total == sum(item.price * item.qty)'));
  // "audit me" under EVERY translated invariant (pass + fail; the unchecked one has no translation)
  assert.equal(count(md, 'AI translation (audit me):'), 2);
  // failing invariant with the 2-step minimized counterexample
  assert.ok(md.includes('❌ "every bot reply only quotes prices that exist on the menu or the current order total"'));
  assert.ok(md.includes('minimized counterexample (2 step(s)):'));
  assert.ok(md.includes('1. customer: "one x-burger"'));
  assert.ok(md.includes('2. customer: "one x-salad"'));
  assert.ok(md.includes('detail: reply quotes 24.00 — not a menu price and not the current order total (49.00)'));
  assert.ok(md.includes('root cause: stage "validate against the menu"'));
  assert.ok(md.includes('reproduce: pacto replay examples/order-bot/contract.report.json 1'));
  // unchecked invariant, honest
  assert.ok(md.includes('⚠️ "the bot replies within 5 seconds" — unchecked: marked not checkable: not checkable by the gate — measure in production'));
});

test('UNCHECKED section lists every entry with a warning', () => {
  const { md } = renderReport(fixture);
  const section = md.split('## UNCHECKED')[1].split('## HUMAN')[0];
  assert.ok(section.includes('⚠️ "the bot replies within 5 seconds"'));
  assert.ok(section.includes('⚠️ scenario "happy path", step 2: no observer named "queue"'));
});

test('HUMAN section lists contract entries', () => {
  const { md } = renderReport(fixture);
  const section = md.split('## HUMAN')[1].split('## VERDICT')[0];
  assert.ok(section.includes('- warmth and tone of the messages'));
  assert.ok(section.includes('- promotions and exceptions agreed at the counter'));
});

test('rejected verdict aggregates root causes', () => {
  const { md, verdict } = renderReport(fixture);
  assert.equal(verdict, '❌ REJECTED — 2 of 7 checkable clauses failed, 1 root cause(s)');
  assert.ok(md.includes(`**${verdict}**`));
  assert.ok(md.includes('The failures localize to stage "validate against the menu"'));
});

test('approved verdict', () => {
  const { md, verdict } = renderReport(makeApprovedResult());
  assert.equal(verdict, '✅ APPROVED — 0 of 4 checkable clauses failed');
  assert.ok(md.includes(`**${verdict}**`));
});

test('approved-with-warnings verdict counts unchecked items', () => {
  const { md, verdict } = renderReport(makeApprovedWithWarningsResult());
  assert.equal(verdict, '⚠️ APPROVED WITH WARNINGS — 0 of 4 checkable clauses failed, 1 unchecked item(s)');
  assert.ok(md.includes(`**${verdict}**`));
  // exploration: null must render honestly, not crash
  assert.ok(md.includes('## MODEL EXPLORATION'));
  assert.ok(md.includes('(not run'));
});

test('text variant strips markdown decoration but keeps content', () => {
  const { text } = renderReport(fixture);
  assert.ok(!text.includes('```'));
  assert.ok(!text.includes('**'));
  assert.ok(!/^#{1,6}\s/m.test(text));
  assert.ok(text.includes('SCENARIOS — exact traces, executed against the real system'));
  assert.ok(text.includes('WHERE : stage "validate against the menu"'));
  assert.ok(text.includes('❌ REJECTED — 2 of 7 checkable clauses failed, 1 root cause(s)'));
});

test('malformed input throws actionable errors', () => {
  assert.throws(() => renderReport(null), /SPEC §7/);
  assert.throws(() => renderReport({ meta: {}, scenarios: [] }), /verdict is missing/);
  assert.throws(
    () => renderReport({ ...clone(fixture), verdict: { status: 'meh', failed: 0, checked: 0, rootCauses: [] } }),
    /unknown verdict.status/
  );
});
