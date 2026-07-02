// Pacto v3 — module F: `pacto translate` (SPEC §10).
// Builds a translation prompt from the contract (Always + Flow + observer keys +
// the props interface §4 verbatim), calls the AI, and MECHANICALLY validates the
// candidate (import, shape check, clause matching, smoke-run) before writing
// `<contract>.props.mjs`. On validation failure: one retry with the error fed
// back to the AI, then fail (exitCode 3 hint for the CLI).

import { readFile, writeFile } from 'node:fs/promises';
import { basename, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { callAI, stripFences } from './ai.js';
import { mulberry32, normText } from './util3.js';

// SPEC §4, verbatim — included in the prompt so the AI targets the exact interface.
const PROPS_INTERFACE = `export const invariants = [
  { clause: string,   // MUST exactly equal an Always clause text from the contract
    source: string,   // the human-readable translation shown in the report ("audit me")
    create: (ctx) => (view) => null | { detail: string } }
  // ctx  = { adapter }  (rarely needed)
  // view = { state: object /* snapshot: observer key → value */, step, index: number }
  // create() is called once per scenario/sequence → the returned fn may keep memory in closure
]
export const stageChecks = {
  '<stage name exactly as in the contract Flow>': {
    source: string,
    check: (output, ctx) => null | { should: string, produced: string }
    // ctx = { state: object /* observer snapshot AFTER the action */, step }
  }
}`;

export function propsPathFor(contractPath) {
  return resolve(contractPath).replace(/\.md$/i, '') + '.props.mjs';
}

export async function translateContract({ contractPath, adapterPath, systemPath = null }) {
  if (!contractPath) throw usage('translateContract requires contractPath (the contract .md file)');
  if (!adapterPath) throw usage('translateContract requires adapterPath (the adapter defines the observer keys the checks read)');
  const source = await readText(contractPath, 'contract');
  const ast = await parseAlwaysAndFlows(source);
  const adapter = await importModule(adapterPath, 'adapter');
  const observerKeys = Object.keys(adapter.observers || {});

  let lastError = null;
  let prevSource = null;
  for (let attempt = 1; attempt <= 2; attempt++) {
    const prompt = buildPrompt({
      contractPath, ast, observerKeys,
      retry: attempt === 2 ? { source: prevSource, error: lastError.message } : null,
    });
    const candidate = stripFences(await callAI(prompt));
    prevSource = candidate;
    if (!candidate.trim()) { lastError = new Error('AI returned empty output'); continue; }
    try {
      const props = await validatePropsSource(candidate, { ast, adapter, systemPath });
      const propsPath = propsPathFor(contractPath);
      const header = `// AI-translated — audit me; regenerate with: pacto translate ${basename(resolve(contractPath))}\n\n`;
      await writeFile(propsPath, header + candidate + (candidate.endsWith('\n') ? '' : '\n'));
      return {
        propsPath,
        attempts: attempt,
        invariants: props.invariants.length,
        stageChecks: Object.keys(props.stageChecks).length,
      };
    } catch (e) {
      lastError = e;
    }
  }
  const err = new Error(
    `pacto translate: AI output failed mechanical validation twice for ${contractPath}.\n` +
    `Last validation error:\n${lastError.message}\n` +
    `Fix the contract/adapter, or write ${propsPathFor(contractPath)} by hand (interface: SPEC §4).`);
  err.exitCode = 3;
  throw err;
}

// ---------------------------------------------------------------- validation

export async function validatePropsSource(sourceCode, { ast, adapter, systemPath = null }) {
  let mod;
  try {
    mod = await import('data:text/javascript;base64,' + Buffer.from(sourceCode, 'utf8').toString('base64'));
  } catch (e) {
    throw new Error(`generated module does not import cleanly: ${e.message}`);
  }
  const problems = [];
  const invariants = mod.invariants;
  const stageChecks = mod.stageChecks;
  if (!Array.isArray(invariants)) {
    problems.push('missing/invalid export: `invariants` must be an array');
  }
  if (!stageChecks || typeof stageChecks !== 'object' || Array.isArray(stageChecks)) {
    problems.push('missing/invalid export: `stageChecks` must be an object (may be empty: {})');
  }
  // Exact match, character for character (SPEC §4): the explorer pairs
  // invariants to Always clauses by exact string, so trim-tolerance here would
  // accept a translation the explorer can never pair (phantom duplicate).
  const alwaysTexts = (ast.always || []).map((a) => a.text);
  if (Array.isArray(invariants)) {
    invariants.forEach((inv, i) => {
      if (!inv || typeof inv !== 'object') { problems.push(`invariants[${i}] must be an object`); return; }
      if (typeof inv.clause !== 'string') problems.push(`invariants[${i}].clause must be a string`);
      if (typeof inv.source !== 'string') problems.push(`invariants[${i}].source must be a string (human-readable translation, shown in the report)`);
      if (typeof inv.create !== 'function') problems.push(`invariants[${i}].create must be a function: (ctx) => (view) => null | { detail }`);
      if (typeof inv.clause === 'string' && !alwaysTexts.includes(inv.clause)) {
        problems.push(
          `invariants[${i}].clause ${JSON.stringify(inv.clause)} does not match any Always clause of the contract (the match is exact, character for character). ` +
          `Valid clause texts:\n${alwaysTexts.map((t) => `  - ${t}`).join('\n') || '  (none)'}`);
      }
    });
  }
  const stageNames = (ast.flows || []).flatMap((f) => f.stages.map((s) => s.name));
  const stageSet = new Set(stageNames.map(normText));
  if (stageChecks && typeof stageChecks === 'object' && !Array.isArray(stageChecks)) {
    for (const [key, sc] of Object.entries(stageChecks)) {
      if (!sc || typeof sc !== 'object') { problems.push(`stageChecks[${JSON.stringify(key)}] must be an object`); continue; }
      if (typeof sc.source !== 'string') problems.push(`stageChecks[${JSON.stringify(key)}].source must be a string`);
      if (typeof sc.check !== 'function') problems.push(`stageChecks[${JSON.stringify(key)}].check must be a function: (output, ctx) => null | { should, produced }`);
      if (!stageSet.has(normText(key))) {
        problems.push(
          `stageChecks key ${JSON.stringify(key)} does not match any Flow stage of the contract. ` +
          `${stageNames.length ? `Valid stage names: ${stageNames.join(', ')}` : 'The contract defines no Flow stages — export an empty stageChecks: {}'}`);
      }
    }
  }
  if (problems.length) throw new Error(problems.join('\n'));
  await smokeRun(mod, { adapter, systemPath });
  return mod;
}

async function smokeRun(props, { adapter, systemPath }) {
  if (typeof adapter.create !== 'function') {
    throw new Error('adapter has no create() export — cannot smoke-run the generated checks (adapter interface: SPEC §3)');
  }
  const sys = await adapter.create({ systemPath });
  const fns = props.invariants.map((inv, i) => {
    const fn = inv.create({ adapter });
    if (typeof fn !== 'function') throw new Error(`invariants[${i}].create(ctx) must return a check function, got ${typeof fn}`);
    return fn;
  });
  const actions = adapter.explorer && Array.isArray(adapter.explorer.actions) ? adapter.explorer.actions : [];
  const rng = mulberry32(0xC0FFEE);
  const total = actions.length ? 2 : 0; // 2-action smoke sequence when the adapter can generate actions
  for (let index = 0; index < total; index++) {
    const action = actions[index % actions.length];
    const step = action.gen(rng);
    await adapter.act(sys, step);
    const state = await snapshot(adapter, sys);
    const view = { state, step, index };
    for (let i = 0; i < fns.length; i++) {
      let res;
      try {
        res = await fns[i](view);
      } catch (e) {
        throw new Error(
          `invariants[${i}] (${JSON.stringify(props.invariants[i].clause)}) threw during the smoke run: ${e.message}. ` +
          `Checks must return null or { detail }, never throw. Available state keys: ${Object.keys(state).join(', ') || '(none)'}`);
      }
      if (res != null && (typeof res !== 'object' || typeof res.detail !== 'string')) {
        throw new Error(`invariants[${i}] returned a malformed violation — must be null or { detail: string }, got ${JSON.stringify(res)}`);
      }
    }
    const trace = typeof adapter.trace === 'function' ? (adapter.trace(sys) || []) : [];
    for (const entry of trace) {
      const sc = stageCheckFor(props.stageChecks, entry.stage);
      if (!sc) continue;
      let res;
      try {
        res = await sc.check(entry.output, { state, step });
      } catch (e) {
        throw new Error(
          `stageChecks for stage ${JSON.stringify(entry.stage)} threw during the smoke run: ${e.message}. ` +
          `Checks must return null or { should, produced }, never throw.`);
      }
      if (res != null && (typeof res !== 'object' || typeof res.should !== 'string' || typeof res.produced !== 'string')) {
        throw new Error(
          `stageChecks for stage ${JSON.stringify(entry.stage)} returned a malformed violation — ` +
          `must be null or { should: string, produced: string }, got ${JSON.stringify(res)}`);
      }
    }
  }
}

function stageCheckFor(stageChecks, stageName) {
  const want = normText(stageName);
  for (const [key, sc] of Object.entries(stageChecks || {})) {
    if (normText(key) === want) return sc;
  }
  return null;
}

async function snapshot(adapter, sys) {
  const state = {};
  for (const [key, fn] of Object.entries(adapter.observers || {})) {
    state[normText(key)] = await fn(sys);
  }
  return state;
}

// ------------------------------------------------------------------- prompt

function buildPrompt({ contractPath, ast, observerKeys, retry }) {
  const checkable = ast.always.filter((a) => !a.unchecked);
  const excluded = ast.always.filter((a) => a.unchecked);
  const lines = [];
  lines.push('You translate natural-language contract invariants into mechanical JavaScript checks for the Pacto gate.');
  lines.push(retry ? 'PACTO-MARK: PROPS-RETRY' : 'PACTO-MARK: PROPS-REQUEST');
  lines.push('');
  lines.push(`Contract: ${resolve(contractPath)}`);
  lines.push('');
  lines.push('Always clauses to translate (each `clause` string in your output MUST equal one of these texts, character for character):');
  for (const a of checkable) lines.push(`- ${a.text}`);
  if (!checkable.length) lines.push('- (none — export an empty invariants array)');
  if (excluded.length) {
    lines.push('');
    lines.push('Marked NOT mechanically checkable — do not translate these:');
    for (const a of excluded) lines.push(`- ${a.text} (${a.uncheckedReason || 'no reason given'})`);
  }
  lines.push('');
  lines.push('Flow stages (the only valid stageChecks keys, exactly as written):');
  for (const f of ast.flows) {
    lines.push(`Flow "${f.name}":`);
    for (const s of f.stages) lines.push(`  ${s.index}. ${s.name} -> ${s.produces}`);
  }
  if (!ast.flows.length) lines.push('(no flows — export an empty stageChecks object)');
  lines.push('');
  lines.push('Observer keys available on view.state / ctx.state (snapshotted after each action):');
  for (const k of observerKeys) lines.push(`- ${k}`);
  if (!observerKeys.length) lines.push('- (the adapter exposes no observers)');
  lines.push('');
  lines.push('Output a plain ESM JavaScript module following EXACTLY this interface:');
  lines.push(PROPS_INTERFACE);
  lines.push('');
  lines.push('Rules: zero imports, zero dependencies, no TypeScript syntax. `source` is a short');
  lines.push('human-readable translation for the human to audit. Use stateful closures inside create()');
  lines.push('for temporal clauses ("once X, never Y"). Checks return violations, they never throw.');
  lines.push('Output ONLY the module source code — no prose, no markdown fences.');
  if (retry) {
    lines.push('');
    lines.push('Your previous attempt FAILED mechanical validation with this error:');
    lines.push(retry.error);
    lines.push('');
    lines.push('Your previous attempt was:');
    lines.push(retry.source || '(empty output)');
    lines.push('');
    lines.push('Fix the problem and output ONLY the corrected module source code.');
  }
  return lines.join('\n');
}

// ----------------------------------------------- contract parsing (Always/Flow)

// Prefer the real parser (module A). While it does not exist (parallel build),
// fall back to a minimal extractor for the two sections translate needs.
async function parseAlwaysAndFlows(source) {
  try {
    const mod = await import(new URL('./contract.js', import.meta.url).href);
    if (typeof mod.parseContract === 'function') return mod.parseContract(source);
  } catch {
    // contract.js missing or broken mid-build — the fallback below keeps translate working.
  }
  return fallbackParse(source);
}

function fallbackParse(source) {
  const lines = String(source).split(/\r?\n/);
  const always = [];
  const flows = [];
  let section = null;
  let curFlow = null;
  for (const raw of lines) {
    const line = raw.trim();
    const h = line.match(/^#{1,6}\s*(.+?)\s*$/);
    if (h) {
      const head = h[1];
      const flowM = head.match(/^flow\s*:\s*(.+)$/i);
      if (flowM) { curFlow = { name: flowM[1].trim(), stages: [] }; flows.push(curFlow); section = 'flow'; continue; }
      section = /^always\b/i.test(head) ? 'always' : null;
      curFlow = null;
      continue;
    }
    if (section === 'flow' && curFlow) {
      const st = line.match(/^(\d+)[.)]\s*(.+)$/);
      if (st) {
        const [left, ...rest] = st[2].split('->');
        curFlow.stages.push({ index: Number(st[1]), name: left.trim(), produces: rest.join('->').trim() });
      }
    } else if (section === 'always') {
      const b = line.match(/^-\s+(.+)$/);
      if (b) {
        let text = b[1].trim();
        let unchecked = false;
        let uncheckedReason = null;
        const um = text.match(/^(.*?)\s*\*\(\s*(.*?)\s*\)\*$/);
        if (um) { text = um[1].trim(); unchecked = true; uncheckedReason = um[2]; }
        always.push({ text, unchecked, uncheckedReason });
      }
    }
  }
  return { always, flows };
}

// -------------------------------------------------------------------- misc

async function readText(p, label) {
  try {
    return await readFile(resolve(p), 'utf8');
  } catch (e) {
    throw usage(`could not read ${label} at ${resolve(p)}: ${e.message}`);
  }
}

async function importModule(p, label) {
  const abs = resolve(p);
  try {
    return await import(pathToFileURL(abs).href);
  } catch (e) {
    throw usage(`could not import ${label} at ${abs}: ${e.message}`);
  }
}

function usage(msg) {
  const e = new Error(msg);
  e.exitCode = 2;
  return e;
}
