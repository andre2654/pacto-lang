// Model explorer for the Pacto v3 engine — SPEC §6 (`explore`).
//
// Drives the system through deterministic random action sequences (all
// randomness flows from mulberry32(seed), so same seed = same run, byte for
// byte), evaluates every translated `Always` invariant on every reached
// state, greedily shrinks the first failing sequence per invariant to a
// minimal counterexample, and attaches stage-level blame using the same
// algorithm as the scenario runner (SPEC §5).

import { mulberry32, normText } from './util3.js';

// Greedy shrinking is capped per counterexample so a slow system cannot make
// the explorer replay forever (SPEC §6: "cap 200 replays").
const SHRINK_REPLAY_CAP = 200;

export async function explore({
  ast,
  adapter,
  props = null,
  systemPath,
  seed = 0xC0FFEE,
  sequences = 300,
  maxLen = 12,
} = {}) {
  if (!ast || !Array.isArray(ast.always)) {
    throw new Error('explore: "ast" must be a parsed contract with an "always" array — pass the result of parseContract() from src/contract.js');
  }
  if (!adapter || typeof adapter.create !== 'function' || typeof adapter.act !== 'function') {
    throw new Error('explore: "adapter" must export create() and act() — see the adapter interface in SPEC §3');
  }
  if (!Number.isFinite(Number(sequences)) || Math.floor(Number(sequences)) < 0) {
    throw new Error(`explore: "sequences" must be a non-negative number, got ${JSON.stringify(sequences)}`);
  }
  if (!Number.isFinite(Number(maxLen)) || Math.floor(Number(maxLen)) < 1) {
    throw new Error(`explore: "maxLen" must be a number >= 1, got ${JSON.stringify(maxLen)}`);
  }
  const requested = Math.floor(Number(sequences));
  const lenCap = Math.floor(Number(maxLen));

  const propInvariants = Array.isArray(props && props.invariants) ? props.invariants : [];
  propInvariants.forEach((inv, i) => {
    if (!inv || typeof inv.clause !== 'string' || typeof inv.create !== 'function') {
      throw new Error(`explore: props.invariants[${i}] must be { clause: string, source: string, create: function } — see SPEC §4`);
    }
  });
  const stageChecks = (props && props.stageChecks && typeof props.stageChecks === 'object') ? props.stageChecks : {};

  // Pair contract Always clauses with their props translation (by exact
  // clause text), preserving contract order. Clauses marked unchecked or
  // lacking a translation are reported honestly, never dropped (SPEC §6).
  const byClause = new Map();
  for (const inv of propInvariants) {
    if (!byClause.has(inv.clause)) byClause.set(inv.clause, inv);
  }
  const consumed = new Set();
  const slots = []; // { kind: 'unchecked', result } | { kind: 'check', entry: { inv, failure } }
  for (const entry of ast.always) {
    consumed.add(entry.text);
    if (entry.unchecked) {
      const note = entry.uncheckedReason == null
        ? 'marked not checkable'
        : `marked not checkable: ${entry.uncheckedReason}`;
      slots.push({ kind: 'unchecked', result: uncheckedResult(entry.text, note) });
    } else if (!byClause.has(entry.text)) {
      slots.push({ kind: 'unchecked', result: uncheckedResult(entry.text, 'no translation — run: pacto translate') });
    } else {
      slots.push({ kind: 'check', entry: { inv: byClause.get(entry.text), failure: null } });
    }
  }
  // Translated invariants with no matching contract clause (typo/case drift in
  // the props file) are NOT run as phantom contract clauses: they are reported
  // honestly as unchecked so the verdict never counts a clause that is not in
  // the contract.
  for (const inv of propInvariants) {
    if (!consumed.has(inv.clause)) {
      consumed.add(inv.clause);
      slots.push({
        kind: 'unchecked',
        result: {
          clause: inv.clause,
          source: typeof inv.source === 'string' ? inv.source : null,
          status: 'unchecked',
          sequencesRun: 0,
          note: 'translation clause does not match any contract Always clause — fix the clause text or re-run: pacto translate',
        },
      });
    }
  }
  const checkable = slots.filter((s) => s.kind === 'check').map((s) => s.entry);

  // ---- The sweep: `requested` random sequences, abort each at its first violation.
  const rng = mulberry32(seed);
  let sequencesRun = 0;
  let totalActions = 0; // sweep actions only; shrink/blame replays are not counted
  let crash = null; // first system crash observed during the sweep (evidence, not a config error)

  if (checkable.length > 0 && requested > 0) {
    const actions = (adapter.explorer && Array.isArray(adapter.explorer.actions)) ? adapter.explorer.actions : [];
    if (actions.length === 0) {
      throw new Error('explore: adapter.explorer.actions is empty — the adapter must export at least one action generator { name, gen } (SPEC §3)');
    }
    for (let s = 0; s < requested; s++) {
      sequencesRun += 1;
      const sys = await adapter.create({ systemPath });
      // Fresh invariant instances per sequence — translations may keep
      // per-sequence memory in their closure (SPEC §4).
      const instances = checkable.map((entry) => ({ entry, fn: entry.inv.create({ adapter }) }));
      const len = 1 + Math.floor(rng() * lenCap);
      const steps = [];
      let violated = false;
      for (let i = 0; i < len && !violated; i++) {
        const action = actions[Math.floor(rng() * actions.length)];
        const step = action.gen(rng);
        try {
          await adapter.act(sys, step);
        } catch (err) {
          // A crashing system under test is a defect to report with evidence
          // (same spirit as SPEC §5.6 for scenario steps), never a crash of
          // the explorer itself. Record the first one and keep sweeping.
          steps.push(step);
          if (!crash) {
            crash = {
              steps: steps.slice(),
              sequence: s + 1,
              detail: `the system crashed (adapter.act threw) at step ${i + 1} of sequence ${s + 1} (seed ${seed}) — step ${JSON.stringify(describeStep(step))}: ${errMsg(err)}`,
            };
          }
          violated = true;
          break;
        }
        totalActions += 1;
        steps.push(step);
        const state = await snapshotObservers(adapter, sys);
        const view = { state, step, index: i };
        for (const { entry, fn } of instances) {
          const v = await runInvariant(fn, view);
          if (v) {
            // First violation: record it (only the FIRST failing sequence per
            // invariant is kept) and abort the sequence (SPEC §6).
            if (!entry.failure) entry.failure = { steps: steps.slice(), sequence: s + 1, detail: detailOf(v) };
            violated = true;
            break;
          }
        }
      }
    }
  }

  // ---- Assemble results in contract order; shrink + blame each counterexample.
  const invariants = [];
  let nextId = 1; // counterexample ids are sequential 1..n for `pacto replay`
  for (const slot of slots) {
    if (slot.kind === 'unchecked') {
      invariants.push(slot.result);
      continue;
    }
    const { inv, failure } = slot.entry;
    const result = {
      clause: inv.clause,
      source: typeof inv.source === 'string' ? inv.source : null,
      // An invariant that ran zero sequences was never exercised — reporting
      // 'pass' would be dishonest; degrade to 'unchecked' explicitly.
      status: failure ? 'fail' : (sequencesRun > 0 ? 'pass' : 'unchecked'),
      sequencesRun,
    };
    if (!failure && sequencesRun === 0) {
      result.note = 'not exercised — 0 sequences run';
    }
    if (failure) {
      result.failedAtSequence = failure.sequence;
      result.counterexample = await minimizeAndBlame({
        ast, adapter, systemPath, stageChecks, inv, failure, id: nextId,
      });
      nextId += 1;
    }
    invariants.push(result);
  }
  if (crash) {
    invariants.push({
      clause: CRASH_CLAUSE,
      source: null,
      status: 'fail',
      sequencesRun,
      failedAtSequence: crash.sequence,
      counterexample: await minimizeCrash({ adapter, systemPath, crash, id: nextId }),
    });
    nextId += 1;
  }

  return { sequences: sequencesRun, totalActions, invariants };
}

// Implicit clause reported when the system under test throws during the sweep.
export const CRASH_CLAUSE = '(implicit) the system never crashes on a valid action';

// ---------------------------------------------------------------------------

function uncheckedResult(clause, note) {
  return { clause, source: null, status: 'unchecked', sequencesRun: 0, note };
}

function detailOf(violation) {
  return typeof violation.detail === 'string'
    ? violation.detail
    : String(violation.detail == null ? 'invariant violated' : violation.detail);
}

function describeStep(step) {
  return (step && (step.text || step.message)) || '<step>';
}

function errMsg(err) {
  return err && err.message ? err.message : String(err);
}

// Run one invariant fn defensively: a throwing translation is evidence to
// report (mirrors the scenario runner's stage-check handling), never a crash
// of the explorer that would discard an already-found counterexample.
async function runInvariant(fn, view) {
  try {
    const v = await fn(view);
    return v || null;
  } catch (err) {
    return { detail: `invariant check threw: ${errMsg(err)}` };
  }
}

// Snapshot every observer. Keys are normalized with normText (same key space
// the scenario runner and translate3 expose) and values are deep-copied so a
// stateful invariant's snapshot can never alias mutable system state.
async function snapshotObservers(adapter, sys) {
  const state = {};
  const observers = (adapter.observers && typeof adapter.observers === 'object') ? adapter.observers : {};
  for (const [key, fn] of Object.entries(observers)) state[normText(key)] = cloneValue(await fn(sys));
  return state;
}

function cloneValue(v) {
  try {
    return structuredClone(v);
  } catch {
    return v; // non-cloneable values (functions, etc.) pass through as-is
  }
}

// Replay `steps` on a fresh system with a fresh invariant instance. Returns
// null when the invariant holds, otherwise the violation together with the
// live sys/state/step so the caller can pull the trace for blame.
async function replaySequence({ adapter, systemPath, inv, steps }) {
  const sys = await adapter.create({ systemPath });
  const fn = inv.create({ adapter });
  for (let i = 0; i < steps.length; i++) {
    try {
      await adapter.act(sys, steps[i]);
    } catch {
      // The system crashed during this replay — that is no evidence for THIS
      // invariant; treat the candidate as "does not violate".
      return null;
    }
    const state = await snapshotObservers(adapter, sys);
    const v = await runInvariant(fn, { state, step: steps[i], index: i });
    if (v) return { failIndex: i, detail: detailOf(v), sys, state, step: steps[i] };
  }
  return null;
}

// Replay `steps` checking only whether the system still crashes.
async function replayCrash({ adapter, systemPath, steps }) {
  const sys = await adapter.create({ systemPath });
  for (let i = 0; i < steps.length; i++) {
    try {
      await adapter.act(sys, steps[i]);
    } catch (err) {
      return {
        failIndex: i,
        detail: `the system crashed (adapter.act threw) on step ${JSON.stringify(describeStep(steps[i]))}: ${errMsg(err)}`,
      };
    }
  }
  return null;
}

// Greedy shrink for a crashing sequence (same algorithm as minimizeAndBlame,
// with "still crashes" as the predicate). No blame: the trace after a crash
// belongs to the last successful action, so walking it would be a guess.
async function minimizeCrash({ adapter, systemPath, crash, id }) {
  let steps = crash.steps;
  let detail = crash.detail;
  let replays = 0;
  let improved = true;
  while (improved && steps.length > 1 && replays < SHRINK_REPLAY_CAP) {
    improved = false;
    for (let i = 0; i < steps.length && replays < SHRINK_REPLAY_CAP; i++) {
      const candidate = steps.slice(0, i).concat(steps.slice(i + 1));
      replays += 1;
      const res = await replayCrash({ adapter, systemPath, steps: candidate });
      if (res) {
        steps = candidate.slice(0, res.failIndex + 1);
        detail = res.detail;
        improved = true;
        break;
      }
    }
  }
  return {
    id,
    steps: steps.map((s) => ({
      actor: s.actor == null ? null : s.actor,
      message: s.message == null ? null : s.message,
      text: s.text == null ? null : s.text,
    })),
    detail,
  };
}

async function minimizeAndBlame({ ast, adapter, systemPath, stageChecks, inv, failure, id }) {
  let steps = failure.steps; // already ends at the step that violated
  let detail = failure.detail;
  let replays = 0;

  // Greedy shrink: try removing one step at a time (fresh sys per candidate),
  // keep removals that still violate, iterate to fixpoint (SPEC §6).
  let improved = true;
  while (improved && steps.length > 1 && replays < SHRINK_REPLAY_CAP) {
    improved = false;
    for (let i = 0; i < steps.length && replays < SHRINK_REPLAY_CAP; i++) {
      const candidate = steps.slice(0, i).concat(steps.slice(i + 1));
      replays += 1;
      const res = await replaySequence({ adapter, systemPath, inv, steps: candidate });
      if (res) {
        steps = candidate.slice(0, res.failIndex + 1); // truncate to the failing step
        detail = res.detail;
        improved = true;
        break; // restart the scan on the shorter sequence
      }
    }
  }

  const counterexample = {
    id,
    steps: steps.map((s) => ({
      actor: s.actor == null ? null : s.actor,
      message: s.message == null ? null : s.message,
      text: s.text == null ? null : s.text,
    })),
    detail,
  };

  // Re-run the minimized sequence once more, capturing adapter.trace on the
  // failing step, and run the stage checks (same blame algorithm as §5).
  const final = await replaySequence({ adapter, systemPath, inv, steps });
  if (final) {
    counterexample.detail = final.detail;
    counterexample.steps = counterexample.steps.slice(0, final.failIndex + 1);
    const trace = typeof adapter.trace === 'function' ? (adapter.trace(final.sys) || []) : [];
    counterexample.blame = await buildBlame({
      ast, adapter, stageChecks, trace, state: final.state, step: final.step,
    });
  }
  return counterexample;
}

// Blame algorithm shared with the scenario runner (SPEC §5): walk the trace
// in order; stages before the first violated check are ok (or unchecked when
// no check exists), the first violated check is WHERE, and every stage after
// it is tainted (not judged). If no stage check is violated, where is null —
// the report will say the location is unknown, honestly.
async function buildBlame({ ast, adapter, stageChecks, trace, state, step }) {
  const checks = new Map();
  for (const [name, entry] of Object.entries(stageChecks)) checks.set(normText(name), entry);

  const stages = [];
  let where = null;
  for (const t of trace) {
    if (where !== null) {
      stages.push({ stage: t.stage, status: 'tainted' });
      continue;
    }
    const check = checks.get(normText(t.stage));
    if (!check || typeof check.check !== 'function') {
      stages.push({ stage: t.stage, status: 'unchecked', output: t.output });
      continue;
    }
    let v;
    try {
      v = await check.check(t.output, { state, step });
    } catch (err) {
      // A throwing stage check is a violation to report, never a crash that
      // discards the counterexample (same handling as the scenario runner).
      v = {
        should: typeof check.source === 'string' && check.source ? check.source : 'stage check evaluates without throwing',
        produced: `stage check threw: ${errMsg(err)}`,
      };
    }
    if (v) {
      where = t.stage;
      stages.push({ stage: t.stage, status: 'violated', should: v.should, produced: v.produced, output: t.output });
    } else {
      stages.push({ stage: t.stage, status: 'ok', output: t.output });
    }
  }

  return {
    flow: pickFlow(ast, trace),
    stages,
    where,
    code: where === null ? null : provenanceOf(adapter.provenance, where),
  };
}

// The flow whose stages contain the first traced stage; falls back to the
// contract's first flow (or null when the contract declares none).
function pickFlow(ast, trace) {
  const flows = Array.isArray(ast.flows) ? ast.flows : [];
  if (flows.length === 0) return null;
  if (trace.length > 0) {
    const first = normText(trace[0].stage);
    for (const f of flows) {
      if ((f.stages || []).some((st) => normText(st.name) === first)) return f.name;
    }
  }
  return flows[0].name;
}

function provenanceOf(provenance, where) {
  if (!provenance || typeof provenance !== 'object') return null;
  if (Object.prototype.hasOwnProperty.call(provenance, where)) return provenance[where];
  const target = normText(where);
  for (const [key, value] of Object.entries(provenance)) {
    if (normText(key) === target) return value;
  }
  return null;
}
