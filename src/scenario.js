// Pacto v3 — scenario runner (module B, SPEC §5).
//
// Executes each contract scenario literally against the real system through
// the adapter, checks every `->` observation mechanically, and when a step
// fails walks the flow trace stage by stage to compute blame: the first stage
// whose stage check is violated is WHERE the error is; every stage after it is
// tainted (not judged). If no stage check is violated, blame.where is null —
// an honest unknown, never a guess.

import { normText, eqNum, eqVal } from './util3.js';

const NUM_RE = /^-?\d+(\.\d+)?$/;

/**
 * Run every scenario of a parsed contract against the real system.
 * @param {object} args
 * @param {object} args.ast       parsed contract (SPEC §2 AST)
 * @param {object} args.adapter   adapter module (SPEC §3)
 * @param {object|null} args.props props module (SPEC §4); only stageChecks are used here
 * @param {string|null} args.systemPath forwarded to adapter.create
 * @returns {Promise<{scenarios: object[]}>} ScenarioResult[] (SPEC §5)
 */
export async function runScenarios({ ast, adapter, props = null, systemPath = null } = {}) {
  if (!ast || !Array.isArray(ast.scenarios)) {
    throw new Error(
      'runScenarios: "ast" must be a parsed contract object with a scenarios array — run parseContract() on the contract source first',
    );
  }
  for (const fn of ['create', 'setup', 'act', 'trace']) {
    if (typeof (adapter && adapter[fn]) !== 'function') {
      throw new Error(`runScenarios: adapter is missing required function "${fn}" — see SPEC §3 (adapter interface)`);
    }
  }
  if (!adapter.observers || typeof adapter.observers !== 'object') {
    throw new Error('runScenarios: adapter must export an "observers" object (key → (sys) => value) — see SPEC §3');
  }
  const scenarios = [];
  for (const scenario of ast.scenarios) {
    scenarios.push(await runScenario(scenario, { ast, adapter, props, systemPath }));
  }
  return { scenarios };
}

async function runScenario(scenario, ctx) {
  const { adapter, systemPath } = ctx;
  let sys;
  try {
    sys = await adapter.create({ systemPath });
  } catch (err) {
    throw new Error(`runScenarios: adapter.create failed for scenario "${scenario.name}": ${errMsg(err)}`);
  }
  const steps = [];
  let failed = false;
  for (const step of scenario.steps || []) {
    if (failed) {
      steps.push(skipStep(step));
      continue;
    }
    const result = await runStep(sys, step, ctx);
    steps.push(result);
    if (result.status === 'fail') failed = true;
  }
  return { name: scenario.name, status: failed ? 'fail' : 'pass', steps };
}

async function runStep(sys, step, ctx) {
  const { adapter } = ctx;
  const result = { text: step.text, kind: step.kind, status: 'pass', observations: [] };
  let after;
  try {
    const before = await snapshot(adapter, sys);
    if (step.kind === 'given') {
      await adapter.setup(sys, stripGiven(step.text));
    } else if (step.kind === 'message') {
      await adapter.act(sys, { actor: step.actor, message: step.message, text: step.text });
    } else {
      throw new Error(`unknown step kind "${step.kind}" — expected "given" or "message" (step: ${step.text})`);
    }
    after = await snapshot(adapter, sys);
    result.observations = (step.observations || []).map((obs) => checkObservation(obs, before, after));
  } catch (err) {
    // Exceptions from the adapter/system fail the step (with the error message
    // as evidence) — they never crash the runner. No trace-based blame here:
    // adapter.trace(sys) returns the trace of the LAST action (SPEC §3), which
    // is stale when the failing step never completed an action — walking it
    // would blame stages from the previous, passing step. Honest unknown wins.
    result.status = 'fail';
    result.error = errMsg(err);
    result.observations = [
      { src: '(step execution)', kind: 'note', status: 'fail', note: result.error },
      ...(step.observations || []).map((obs) => ({
        src: obs.src,
        kind: obs.kind,
        status: 'unchecked',
        note: 'not evaluated — the step threw before observations could be checked',
      })),
    ];
    return result;
  }
  if (result.observations.some((o) => o.status === 'fail')) {
    result.status = 'fail';
    result.blame = await computeBlame(sys, step, ctx, after);
  }
  return result;
}

// ---------------------------------------------------------------- observations

function checkObservation(obs, before, after) {
  const base = { src: obs.src, kind: obs.kind };
  if (obs.kind === 'note') {
    return { ...base, status: 'unchecked', note: 'prose observation — not mechanically checkable' };
  }
  const key = normText(obs.key == null ? '' : obs.key);
  if (!(key in after)) {
    return { ...base, status: 'unchecked', note: `no observer named "${obs.key}"` };
  }
  if (obs.kind === 'equals') {
    const actual = after[key];
    return { ...base, status: looseEq(obs.value, actual) ? 'pass' : 'fail', expected: obs.value, actual };
  }
  if (obs.kind === 'mentions') {
    const actual = after[key];
    const pass = normText(stringify(actual)).includes(normText(obs.text));
    return { ...base, status: pass ? 'pass' : 'fail', expected: obs.text, actual };
  }
  if (obs.kind === 'unchanged') {
    const prev = before[key];
    const curr = after[key];
    return { ...base, status: looseEq(prev, curr) ? 'pass' : 'fail', expected: prev, actual: curr };
  }
  return { ...base, status: 'unchecked', note: `unknown observation kind "${obs.kind}"` };
}

// Value equality per SPEC §2: numbers via eqNum, strings via normText; plus
// number-vs-numeric-string leniency (observers may format values) and deep
// compare for plain data (needed by "unchanged" over object snapshots).
function looseEq(a, b) {
  if (typeof a === 'number' && typeof b === 'string' && NUM_RE.test(b.trim())) return eqNum(a, Number(b));
  if (typeof b === 'number' && typeof a === 'string' && NUM_RE.test(a.trim())) return eqNum(Number(a), b);
  if (a !== null && b !== null && typeof a === 'object' && typeof b === 'object') {
    try {
      return JSON.stringify(a) === JSON.stringify(b);
    } catch {
      return a === b;
    }
  }
  return eqVal(a, b);
}

function stringify(v) {
  if (typeof v === 'string') return v;
  if (v === undefined) return 'undefined';
  try {
    return JSON.stringify(v);
  } catch {
    return String(v);
  }
}

// ---------------------------------------------------------------------- blame

// Walk the flow trace in order running the props stage checks: stages before
// the first violation are ok (or unchecked when no check exists), the first
// violated stage is WHERE, everything after it is tainted (not judged).
async function computeBlame(sys, step, ctx, state) {
  const { ast, adapter, props } = ctx;
  const trace = safeTrace(adapter, sys);
  const checks = (props && props.stageChecks) || {};
  const byName = new Map(Object.keys(checks).map((k) => [normText(k), checks[k]]));
  const stages = [];
  let where = null;
  for (const entry of trace) {
    const stage = entry && entry.stage != null ? entry.stage : '(unnamed stage)';
    const output = entry ? entry.output : undefined;
    if (where !== null) {
      stages.push({ stage, status: 'tainted', output });
      continue;
    }
    const check = byName.get(normText(stage));
    if (!check || typeof check.check !== 'function') {
      stages.push({ stage, status: 'unchecked', output });
      continue;
    }
    let violation = null;
    try {
      // Await: async checks are legal (§4) — an un-awaited Promise is always
      // truthy and would mark a passing stage as violated.
      violation = await check.check(output, { state, step });
    } catch (err) {
      violation = {
        should: check.source || 'stage check evaluates without throwing',
        produced: `stage check threw: ${errMsg(err)}`,
      };
    }
    if (violation) {
      where = stage;
      stages.push({ stage, status: 'violated', should: violation.should, produced: violation.produced, output });
    } else {
      stages.push({ stage, status: 'ok', output });
    }
  }
  return { flow: pickFlow(ast, trace), stages, where, code: where === null ? null : provenanceFor(adapter, where) };
}

// The flow this trace belongs to: first contract flow sharing a stage name
// with the trace, else the first flow (most contracts have exactly one).
function pickFlow(ast, trace) {
  const flows = (ast && ast.flows) || [];
  const names = trace.map((t) => normText(t && t.stage != null ? t.stage : ''));
  for (const flow of flows) {
    if ((flow.stages || []).some((s) => names.includes(normText(s.name)))) return flow.name;
  }
  return flows.length > 0 ? flows[0].name : null;
}

function provenanceFor(adapter, where) {
  const prov = adapter.provenance || {};
  if (where in prov) return prov[where];
  const target = normText(where);
  for (const key of Object.keys(prov)) {
    if (normText(key) === target) return prov[key];
  }
  return null;
}

function safeTrace(adapter, sys) {
  try {
    const t = adapter.trace(sys);
    return Array.isArray(t) ? t : [];
  } catch {
    return []; // a broken trace never masks the original failure
  }
}

// ------------------------------------------------------------------ snapshots

// Snapshot every observer (keys normalized). Values are deep-copied so a
// "before" snapshot cannot alias mutable state inside the system.
async function snapshot(adapter, sys) {
  const state = {};
  for (const key of Object.keys(adapter.observers)) {
    let value;
    try {
      value = await adapter.observers[key](sys);
    } catch (err) {
      throw new Error(`observer "${key}" threw: ${errMsg(err)}`);
    }
    state[normText(key)] = cloneVal(value);
  }
  return state;
}

function cloneVal(v) {
  try {
    return structuredClone(v);
  } catch {
    return v;
  }
}

// -------------------------------------------------------------------- helpers

function skipStep(step) {
  return {
    text: step.text,
    kind: step.kind,
    status: 'skipped',
    observations: (step.observations || []).map((obs) => ({
      src: obs.src,
      kind: obs.kind,
      status: 'unchecked',
      note: 'step skipped — an earlier step failed',
    })),
  };
}

// The parser keeps the leading "given " in step.text; adapters receive the
// setup text without it (SPEC §11: setup handles "a paid order of <amount>").
function stripGiven(text) {
  return String(text).replace(/^\s*given\s+/i, '').trim();
}

function errMsg(err) {
  return err instanceof Error ? err.message : String(err);
}
