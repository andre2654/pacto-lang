// Pacto v3 — verification pipeline composer (Integrator, SPEC §7 + §9).
//
//   verifyContract({ contractPath, adapterPath, systemPath, propsPath, seed, sequences })
//     → result JSON exactly per SPEC §7
//
// Composes the deterministic pipeline: parse the contract (src/contract.js),
// import the adapter and the (optional) props translation, run every scenario
// (src/scenario.js) and the model exploration (src/explorer.js), then assemble
// meta, the honest UNCHECKED aggregation, the HUMAN list and the verdict.
// No printing here — the CLI and the report renderer do that.

import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseContract } from './contract.js';
import { runScenarios } from './scenario.js';
import { explore } from './explorer.js';

export const DEFAULT_SEED = 0xC0FFEE;
export const DEFAULT_SEQUENCES = 300;

// Props auto-discovery (SPEC §9): `<contract>.props.mjs` next to the contract.
// Returns the path when the file exists, else null (honest degradation).
export function discoverPropsPath(contractPath) {
  const p = String(contractPath).replace(/\.md$/i, '') + '.props.mjs';
  return existsSync(resolve(p)) ? p : null;
}

export async function verifyContract({
  contractPath,
  adapterPath,
  systemPath = null,
  propsPath = null,
  seed = DEFAULT_SEED,
  sequences = DEFAULT_SEQUENCES,
} = {}) {
  if (!contractPath) throw usage('verifyContract requires contractPath (the contract .md file)');
  if (!adapterPath) throw usage('verifyContract requires adapterPath (--adapter <adapter.mjs>)');
  seed = toInt(seed, 'seed', DEFAULT_SEED);
  sequences = toInt(sequences, 'sequences', DEFAULT_SEQUENCES);

  let source;
  try {
    source = await readFile(resolve(contractPath), 'utf8');
  } catch (e) {
    throw usage(`could not read contract at ${resolve(contractPath)}: ${e.message}`);
  }
  const ast = parseContract(source);
  const adapter = await importModule(adapterPath, 'adapter');
  const props = propsPath === null ? null : await importModule(propsPath, 'props');
  const sysAbs = systemPath == null ? null : resolve(systemPath);

  // ---- scenarios (SPEC §5) --------------------------------------------------
  const { scenarios } = await runScenarios({ ast, adapter, props, systemPath: sysAbs });

  // ---- model exploration (SPEC §6) ------------------------------------------
  // If the adapter exports no explorer actions the exploration cannot run at
  // all — report `exploration: null` and say so under UNCHECKED (adapter gap).
  const actions = adapter.explorer && Array.isArray(adapter.explorer.actions) ? adapter.explorer.actions : [];
  let exploration = null;
  if (actions.length > 0) {
    exploration = await explore({ ast, adapter, props, systemPath: sysAbs, seed, sequences });
  }

  // ---- UNCHECKED aggregation (explicit, never silent) ------------------------
  const unchecked = [];
  const seen = new Set();
  const add = (msg) => { if (!seen.has(msg)) { seen.add(msg); unchecked.push(msg); } };

  // Note observations and missing observers surfaced by the runner. Entries
  // that are mere consequences of an earlier failure (skipped steps, blocked
  // evaluations) are not contract gaps and stay out of this list.
  for (const sc of scenarios) {
    for (const st of sc.steps || []) {
      if (st.status === 'skipped') continue;
      for (const ob of st.observations || []) {
        if (ob.status !== 'unchecked' || !ob.note) continue;
        if (/^not evaluated/.test(ob.note)) continue;
        add(`scenario "${sc.name}": "${ob.src}" — ${ob.note}`);
      }
    }
  }
  // Cases tables are exact assertions executed by `pacto identify` at drafting
  // time; the verify pipeline has no function-level access to run them, so they
  // are declared here honestly — never silently dropped.
  for (const c of ast.cases || []) {
    const label = c.fn ? `Cases: ${c.fn}` : 'Cases';
    add(`${label} table (${(c.rows || []).length} row(s)) — exact assertions not executed by this gate; validated by pacto identify at drafting time`);
  }
  // Always clauses that could not be checked: marked-unchecked in the contract,
  // untranslated (no props entry), or unexplored (adapter gap).
  if (exploration) {
    for (const inv of exploration.invariants) {
      if (inv.status === 'unchecked') add(`"${inv.clause}" — ${inv.note || 'not checked'}`);
    }
  } else {
    add('model exploration did not run — the adapter exports no explorer.actions (adapter gap)');
    for (const a of ast.always) {
      const why = a.unchecked
        ? `marked not checkable${a.uncheckedReason ? `: ${a.uncheckedReason}` : ''}`
        : 'not explored — the adapter exports no explorer actions';
      add(`"${a.text}" — ${why}`);
    }
  }

  // ---- verdict (SPEC §7) ------------------------------------------------------
  const invariants = exploration ? exploration.invariants : [];
  const translated = invariants.filter((i) => i.status !== 'unchecked');
  const failedScenarios = scenarios.filter((s) => s.status === 'fail').length;
  const failedInvariants = translated.filter((i) => i.status === 'fail').length;
  const checked = scenarios.length + translated.length;
  const failed = failedScenarios + failedInvariants;

  const rootCauses = [];
  const cause = (where) => { if (where != null && !rootCauses.includes(where)) rootCauses.push(where); };
  for (const sc of scenarios) {
    for (const st of sc.steps || []) if (st.blame) cause(st.blame.where);
  }
  for (const inv of invariants) {
    if (inv.counterexample && inv.counterexample.blame) cause(inv.counterexample.blame.where);
  }

  const status = failed > 0
    ? 'rejected'
    : unchecked.length > 0
      ? 'approved-with-warnings'
      : 'approved';

  return {
    meta: {
      // Absolute paths at the API level — this function cannot know where a
      // report might be written. The CLI relativizes these to the report's
      // directory at write time when the layout allows (see runVerifyV3), and
      // `pacto replay` resolves meta paths against the report's directory —
      // so either form reproduces from any working directory (SPEC §9).
      contract: resolve(String(contractPath)),
      systemPath: systemPath == null ? null : resolve(String(systemPath)),
      adapterPath: resolve(String(adapterPath)),
      propsPath: propsPath == null ? null : resolve(String(propsPath)),
      seed,
      sequences,
      timestamp: new Date().toISOString(),
    },
    scenarios,
    exploration,
    unchecked,
    human: ast.human.slice(),
    verdict: { status, failed, checked, rootCauses },
  };
}

// ------------------------------------------------------------------- helpers

async function importModule(p, label) {
  const abs = resolve(p);
  try {
    return await import(pathToFileURL(abs).href);
  } catch (e) {
    throw usage(`could not import ${label} at ${abs}: ${e.message}`);
  }
}

function toInt(v, name, fallback) {
  if (v === undefined || v === null || v === '') return fallback;
  const n = Number(v);
  if (!Number.isFinite(n) || Math.floor(n) !== n || n < 0) {
    throw usage(`"${name}" must be a non-negative integer, got ${JSON.stringify(v)}`);
  }
  return n;
}

function usage(msg) {
  const e = new Error(msg);
  e.exitCode = 2;
  return e;
}
