// Pacto v3 — module F: `pacto identify` (SPEC §10).
// fn-mode (no adapter): import the target module, ask the AI to draft a v3
// contract with `## Cases: <fn>` tables, then SELF-VALIDATE every row against
// the real function. Rows that pass stay; rows that fail become
// `<!-- unconfirmed: expected X, got Y -->` comments.
// system-mode (--adapter/--system): the AI also drafts Scenarios; they are
// executed with the runner (injectable via {runScenarios}); failing scenarios
// get an `<!-- unconfirmed -->` annotation. Returns a confirmed/unconfirmed
// summary (the CLI prints it — src/ modules never print).

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { basename, dirname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { callAI, stripFences } from './ai.js';
import { eqNum, fmtVal, normText } from './util3.js';

export async function identifyModule({ modulePath, outPath, adapterPath = null, systemPath = null, runScenarios = null }) {
  if (!modulePath) throw usage('identifyModule requires modulePath (the module to reverse-engineer a contract from)');
  if (!outPath) throw usage('identifyModule requires outPath (where the drafted contract .md is written)');
  const absModule = resolve(modulePath);
  const source = await readText(absModule, 'module');
  const mod = await importModule(absModule, 'module');
  const fns = {};
  for (const [name, value] of Object.entries(mod)) {
    if (typeof value === 'function') fns[name] = value;
  }
  const systemMode = Boolean(adapterPath);
  if (!systemMode && !Object.keys(fns).length) {
    throw usage(`pacto identify: ${absModule} exports no functions — nothing to identify in fn-mode. ` +
      'Export functions, or pass --adapter/--system for system-mode.');
  }

  let adapterSource = null;
  let observerKeys = [];
  if (systemMode) {
    adapterSource = await readText(resolve(adapterPath), 'adapter');
    const adapterMod = await importModule(resolve(adapterPath), 'adapter');
    observerKeys = Object.keys(adapterMod.observers || {});
  }

  const prompt = systemMode
    ? systemModePrompt({ moduleLabel: basename(absModule), source, fnNames: Object.keys(fns), adapterSource, observerKeys })
    : fnModePrompt({ moduleLabel: basename(absModule), source, fnNames: Object.keys(fns) });
  const draft = stripFences(await callAI(prompt));
  if (!draft.trim()) throw aiFail('pacto identify: AI returned an empty contract draft');

  // Self-validate Cases tables against the real exported functions.
  const cases = await validateCases(draft, fns, basename(absModule));
  let text = cases.text;

  // System-mode: execute drafted Scenarios and annotate the failing ones.
  let scenariosConfirmed = 0;
  let scenariosUnconfirmed = 0;
  if (systemMode) {
    const r = await validateScenarios(text, { adapterPath, systemPath, runScenarios });
    text = r.text;
    scenariosConfirmed = r.confirmed;
    scenariosUnconfirmed = r.unconfirmed;
  }

  const absOut = resolve(outPath);
  await mkdir(dirname(absOut), { recursive: true });
  await writeFile(absOut, text.endsWith('\n') ? text : text + '\n');

  const summary = {
    casesConfirmed: cases.confirmed,
    casesUnconfirmed: cases.unconfirmed,
    scenariosConfirmed,
    scenariosUnconfirmed,
  };
  const summaryText =
    `identify: ${summary.casesConfirmed} case row(s) confirmed, ${summary.casesUnconfirmed} unconfirmed` +
    (systemMode ? `; ${scenariosConfirmed} scenario(s) confirmed, ${scenariosUnconfirmed} unconfirmed` : '') +
    ` → ${absOut}`;
  return { outPath: absOut, summary, summaryText, contract: text };
}

// ------------------------------------------------------------- Cases check

async function validateCases(draft, fns, moduleLabel) {
  const lines = draft.split(/\r?\n/);
  const out = [];
  let confirmed = 0;
  let unconfirmed = 0;
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    const h = line.trim().match(/^##\s*cases\s*(?::\s*(.+?))?\s*$/i);
    if (!h) { out.push(line); i++; continue; }
    const fnName = h[1] ? h[1].trim().replace(/[`*]/g, '') : null;
    out.push(line); i++;
    while (i < lines.length && lines[i].trim() === '') { out.push(lines[i]); i++; }
    const table = [];
    while (i < lines.length && lines[i].trim().startsWith('|')) { table.push(lines[i]); i++; }
    if (table.length < 2) { out.push(...table); continue; } // not a table — leave untouched
    const [headerLine, sepLine, ...rows] = table;
    out.push(headerLine, sepLine);
    const comments = [];
    const fn = fnName ? fns[fnName] : undefined;
    for (const row of rows) {
      const cells = splitRow(row);
      if (!cells.length) { out.push(row); continue; }
      if (!fnName) {
        comments.push(`<!-- unconfirmed: ${row.trim()} — Cases heading names no function; cannot verify -->`);
        unconfirmed++;
        continue;
      }
      if (typeof fn !== 'function') {
        comments.push(`<!-- unconfirmed: ${row.trim()} — function "${fnName}" is not exported by ${moduleLabel} -->`);
        unconfirmed++;
        continue;
      }
      let inputs = cells.slice(0, -1).map(parseCell);
      if (inputs.length < fn.length) {
        // AI drafts sometimes collapse arguments into one cell ("| 1, 2 |" for a
        // 2-arg function). Resplit on top-level commas — only when it makes the
        // argument count match the function's arity.
        const resplit = cells.slice(0, -1).flatMap(splitTopLevelCommas).map(parseCell);
        if (resplit.length === fn.length) inputs = resplit;
      }
      const expected = parseCell(cells[cells.length - 1]);
      let got;
      let threw = null;
      try {
        got = await fn(...inputs);
      } catch (e) {
        threw = e;
      }
      if (!threw && sameVal(expected, got)) {
        out.push(row);
        confirmed++;
      } else {
        const gotTxt = threw ? `threw: ${threw.message}` : fmtCell(got);
        comments.push(`<!-- unconfirmed: ${row.trim()} — expected ${fmtCell(expected)}, got ${gotTxt} -->`);
        unconfirmed++;
      }
    }
    out.push(...comments);
  }
  return { text: out.join('\n'), confirmed, unconfirmed };
}

function splitRow(row) {
  const t = row.trim();
  if (!t.startsWith('|')) return [];
  return t.replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim());
}

// Split a cell on commas outside strings/brackets: '1, "a,b", [1,2]' → ['1', '"a,b"', '[1,2]'].
function splitTopLevelCommas(raw) {
  const parts = [];
  let depth = 0, inStr = false, esc = false, cur = '';
  for (const ch of String(raw)) {
    if (inStr) {
      cur += ch;
      if (esc) esc = false;
      else if (ch === '\\') esc = true;
      else if (ch === '"') inStr = false;
      continue;
    }
    if (ch === '"') { inStr = true; cur += ch; continue; }
    if (ch === '[' || ch === '{' || ch === '(') depth++;
    else if (ch === ']' || ch === '}' || ch === ')') depth--;
    if (ch === ',' && depth === 0) { parts.push(cur); cur = ''; continue; }
    cur += ch;
  }
  parts.push(cur);
  return parts.map((p) => p.trim()).filter((p) => p !== '');
}

function parseCell(raw) {
  const s = String(raw).trim();
  if (s === '') return '';
  try {
    return JSON.parse(s); // numbers, "strings", true/false, arrays, objects
  } catch {
    // AI drafts sometimes leave a trailing comma in a cell ("1000000000,").
    // One retry without it: a valid row must not become unconfirmed over a comma.
    const t = s.replace(/,\s*$/, '');
    if (t !== s) {
      try { return JSON.parse(t); } catch { /* fall through */ }
    }
    return s; // bare word → string
  }
}

function sameVal(expected, got) {
  if (typeof expected === 'number' && typeof got === 'number') return eqNum(expected, got);
  if (typeof expected === 'string' && typeof got === 'string') return normText(expected) === normText(got);
  if (typeof expected !== typeof got) return normText(fmtCell(expected)) === normText(fmtCell(got));
  return JSON.stringify(expected) === JSON.stringify(got);
}

function fmtCell(v) {
  if (typeof v === 'string') return v;
  if (typeof v === 'number') return fmtVal(v);
  return JSON.stringify(v);
}

// -------------------------------------------------------- Scenarios check

async function validateScenarios(text, { adapterPath, systemPath, runScenarios }) {
  let parseContract;
  try {
    ({ parseContract } = await import(new URL('./contract.js', import.meta.url).href));
  } catch (e) {
    throw usage('pacto identify (system-mode): src/contract.js is required to execute drafted scenarios — ' +
      `it could not be imported: ${e.message}`);
  }
  let runner = runScenarios;
  if (typeof runner !== 'function') {
    try {
      ({ runScenarios: runner } = await import(new URL('./scenario.js', import.meta.url).href));
    } catch (e) {
      throw usage('pacto identify (system-mode): src/scenario.js is required to execute drafted scenarios — ' +
        `it could not be imported (${e.message}); alternatively inject { runScenarios }`);
    }
  }
  let ast;
  try {
    ast = parseContract(text);
  } catch (e) {
    throw aiFail(`pacto identify: the AI draft is not a parseable v3 contract: ${e.message}`);
  }
  if (!ast.scenarios.length) return { text, confirmed: 0, unconfirmed: 0 };
  const adapter = await importModule(resolve(adapterPath), 'adapter');
  const props = { invariants: [], stageChecks: {} };
  const { scenarios } = await runner({ ast, adapter, props, systemPath });

  const failing = new Map(); // normText(name) → evidence
  let confirmed = 0;
  for (const sc of scenarios) {
    if (sc.status === 'pass') confirmed++;
    else failing.set(normText(sc.name), failureEvidence(sc));
  }
  if (!failing.size) return { text, confirmed, unconfirmed: 0 };

  const lines = text.split(/\r?\n/);
  const out = [];
  for (const line of lines) {
    out.push(line);
    const m = line.trim().match(/^##\s*scenario\s*:\s*(.+?)\s*$/i);
    if (m && failing.has(normText(m[1]))) {
      out.push(`<!-- unconfirmed: failed when executed against the real system — ${failing.get(normText(m[1]))} -->`);
    }
  }
  return { text: out.join('\n'), confirmed, unconfirmed: failing.size };
}

function failureEvidence(sc) {
  for (const st of sc.steps || []) {
    if (st.status !== 'fail') continue;
    for (const ob of st.observations || []) {
      if (ob.status !== 'fail') continue;
      const exp = ob.expected !== undefined ? `expected ${fmtCell(ob.expected)}` : null;
      const act = ob.actual !== undefined ? `got ${fmtCell(ob.actual)}` : null;
      const bits = [exp, act].filter(Boolean).join(', ');
      return `step ${JSON.stringify(st.text)}: ${bits || ob.note || ob.src}`;
    }
    return `step ${JSON.stringify(st.text)} failed`;
  }
  return 'scenario failed when executed';
}

// ----------------------------------------------------------------- prompts

const CONTRACT_SHAPE = [
  '# System: <short name>',
  '<one or two sentences of intent>',
  '',
  '## Vocabulary',
  '- <entities and states, one per bullet>',
  '',
  '## When <action phrase>   (one section per observable behavior)',
  '- <rule in plain English>',
];

function fnModePrompt({ moduleLabel, source, fnNames }) {
  return [
    'You reverse-engineer a Pacto v3 contract from existing source code (identify mode).',
    'PACTO-MARK: IDENTIFY-REQUEST',
    '',
    `## Module source (${moduleLabel})`,
    source,
    '## Exported functions (write one "## Cases: <name>" table per function)',
    ...fnNames.map((n) => `- ${n}`),
    '',
    '## Required output — a Pacto v3 contract in Markdown with exactly this structure:',
    ...CONTRACT_SHAPE,
    '',
    '## Cases: <functionName>',
    '| <input 1> | <input 2> | <output> |',
    '|---|---|---|',
    '| ... | ... | ... |',
    '',
    '## Table rules',
    '- All columns except the last are the function arguments in order; the last column is the return value.',
    '- Cell values must be JSON: numbers, "quoted strings", true/false, arrays. No prose in cells.',
    '- One argument per column: a 2-argument call is written "| 2 | 3 | 5 |", NEVER "| 2, 3 | 5 |".',
    '- Each cell is exactly ONE JSON value — no trailing commas. NaN/Infinity are not JSON; behavior involving them goes in a When rule as prose, never in a table.',
    '- Only write a Cases table for functions whose inputs AND return value are JSON-representable. A function that returns a function, generator/iterator, Set/Map or class instance gets NO table — describe it under a When section instead.',
    '- 2 to 6 rows per function, covering normal and edge cases. Only claim behavior visible in the source.',
    '- Output ONLY the markdown contract — no commentary, no fences.',
  ].join('\n');
}

function systemModePrompt({ moduleLabel, source, fnNames, adapterSource, observerKeys }) {
  return [
    'You reverse-engineer a Pacto v3 contract from an existing system (identify mode, system-mode).',
    'PACTO-MARK: IDENTIFY-REQUEST',
    'PACTO-MARK: IDENTIFY-SYSTEM-MODE',
    '',
    `## System module source (${moduleLabel})`,
    source,
    '## Adapter source (how the gate drives and observes the system)',
    adapterSource,
    '## Observer keys usable after "->" in scenario observations',
    ...(observerKeys.length ? observerKeys.map((k) => `- ${k}`) : ['- (none)']),
    '',
    '## Required output — a Pacto v3 contract in Markdown with exactly this structure:',
    ...CONTRACT_SHAPE,
    '',
    '## Flow: <flow name>',
    '1. <stage name> -> <what it produces>',
    '',
    '## Scenario: <scenario name>',
    '- <actor>: "<message>" -> <key>: <value> · <key> mentions "<text>"',
    '',
    '## Always',
    '- <invariant in plain English>',
    '',
    '## Human',
    '- <what only a person can judge>',
    '',
    '## Rules',
    '- Scenario observations after "->" may only use the observer keys listed above.',
    ...(fnNames.length ? ['- You may also add "## Cases: <fn>" tables for exported pure functions (JSON cells, last column = return value).'] : []),
    '- 2 to 4 scenarios covering normal and edge behavior. Only claim behavior visible in the source.',
    '- Output ONLY the markdown contract — no commentary, no fences.',
  ].join('\n');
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
  try {
    return await import(pathToFileURL(resolve(p)).href);
  } catch (e) {
    throw usage(`could not import ${label} at ${resolve(p)}: ${e.message}`);
  }
}

function usage(msg) {
  const e = new Error(msg);
  e.exitCode = 2;
  return e;
}

function aiFail(msg) {
  const e = new Error(msg);
  e.exitCode = 3;
  return e;
}
