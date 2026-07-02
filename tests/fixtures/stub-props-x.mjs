// Stub props for explorer tests (module C) — mirrors the props interface
// from SPEC §4 (hand-written stand-in for an AI-translated props file).
// Pairs with tests/fixtures/stub-adapter-x.mjs.

export const invariants = [
  {
    // Violated ONLY by the 2-action combination poison → use.
    clause: 'the tool is never used while poisoned',
    source: 'state.contaminated stays false — the tool must never be used while poisoned',
    create: () => (view) =>
      view.state.contaminated
        ? { detail: `contaminated at step ${view.index + 1}: "${view.step.message}" ran against a poisoned tool` }
        : null,
  },
  {
    // Stateful translation: keeps per-sequence memory in the closure, so the
    // explorer MUST call create() once per sequence/replay (SPEC §4).
    clause: 'usage count stays within the safety budget',
    source: 'at most 2 uses per conversation (counted per sequence)',
    create: () => {
      let uses = 0;
      return (view) => {
        if (String(view.step.message || '').trim().split(/\s+/)[0] === 'use') uses += 1;
        return uses > 2 ? { detail: `uses = ${uses} exceeds the safety budget of 2` } : null;
      };
    },
  },
  {
    // Always holds — exercises the 'pass' path.
    clause: 'the counter never goes negative',
    source: 'state.uses >= 0 on every explored state',
    create: () => (view) =>
      view.state.uses < 0 ? { detail: `uses = ${view.state.uses}` } : null,
  },
];

export const stageChecks = {
  'parse the command': {
    source: 'the parsed action is one of the known verbs',
    check: (output) =>
      ['noise', 'poison', 'use', 'clean'].includes(output.action)
        ? null
        : { should: 'parse a known verb', produced: `unknown verb "${output.action}"` },
  },
  'inspect the tool': {
    source: 'a poisoned tool must never be approved for use',
    check: (output) =>
      output.action === 'use' && output.poisonedBefore
        ? { should: 'refuse to use a poisoned tool', produced: 'approved use of a poisoned tool' }
        : null,
  },
  'apply the action': {
    source: 'the usage counter never moves backwards',
    check: (output) =>
      output.uses >= 0
        ? null
        : { should: 'keep the usage counter >= 0', produced: `uses = ${output.uses}` },
  },
};
