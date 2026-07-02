// Stub adapter for explorer tests (module C) — implements the adapter
// interface from SPEC §3. Self-contained: does NOT import from examples/.
//
// The stub system is a "tool" the operator commands with four verbs:
//   noise  — does nothing relevant
//   poison — marks the tool as poisoned
//   use    — increments the usage counter; using a POISONED tool
//            contaminates it permanently (the planted bug surface)
//   clean  — removes the poison
//
// The invariant "the tool is never used while poisoned" is violated ONLY by
// the 2-action combination poison → use (with no clean in between), so
// shrinking must reduce any longer failing sequence to exactly those 2 steps.

function firstWord(text) {
  return String(text || '').trim().split(/\s+/)[0].toLowerCase();
}

export async function create() {
  return { poisoned: false, contaminated: false, uses: 0, reply: '', lastTrace: [] };
}

export async function setup(sys, text) {
  const t = String(text || '').trim().toLowerCase();
  if (t === 'a poisoned tool') { sys.poisoned = true; return; }
  throw new Error(`unknown setup: ${text}`);
}

export async function act(sys, step) {
  const action = firstWord(step.message);
  const poisonedBefore = sys.poisoned;
  const trace = [
    { stage: 'parse the command', output: { action } },
    { stage: 'inspect the tool', output: { action, poisonedBefore } },
  ];
  switch (action) {
    case 'poison':
      sys.poisoned = true;
      sys.reply = 'the tool is now poisoned';
      break;
    case 'clean':
      sys.poisoned = false;
      sys.reply = 'the tool is clean again';
      break;
    case 'use':
      sys.uses += 1;
      if (poisonedBefore) sys.contaminated = true;
      sys.reply = `used the tool (${sys.uses} uses so far)`;
      break;
    default:
      sys.reply = `noted: ${action}`;
      break;
  }
  trace.push({ stage: 'apply the action', output: { uses: sys.uses, contaminated: sys.contaminated } });
  trace.push({ stage: 'reply', output: { message: sys.reply } });
  sys.lastTrace = trace;
}

export const observers = {
  poisoned: (sys) => sys.poisoned,
  contaminated: (sys) => sys.contaminated,
  uses: (sys) => sys.uses,
  reply: (sys) => sys.reply,
};

export function trace(sys) {
  return sys.lastTrace;
}

export const explorer = {
  actions: [
    { name: 'noise', gen: (rng) => ({ actor: 'operator', message: `noise ${1 + Math.floor(rng() * 3)}`, text: 'operator: "noise"' }) },
    { name: 'poison', gen: () => ({ actor: 'operator', message: 'poison', text: 'operator: "poison"' }) },
    { name: 'use', gen: () => ({ actor: 'operator', message: 'use', text: 'operator: "use"' }) },
    { name: 'clean', gen: () => ({ actor: 'operator', message: 'clean', text: 'operator: "clean"' }) },
  ],
};

export const provenance = {
  'parse the command': 'tests/fixtures/stub-adapter-x.mjs#parse',
  'inspect the tool': 'tests/fixtures/stub-adapter-x.mjs#inspect',
};
