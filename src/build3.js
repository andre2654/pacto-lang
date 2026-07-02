// Pacto v3 — module F: `pacto build` (SPEC §10).
// Loop: prompt AI with contract + adapter source → write the candidate to a
// unique attempt path (--out gets the latest) → run the injected verify
// pipeline → approved? done : feed the failed clauses back, up to `iters`
// attempts. `verify` is injected by the CLI so this module stays composable
// and testable: async ({ systemPath }) => result JSON (SPEC §7).

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { callAI, stripFences } from './ai.js';
import { fmtVal } from './util3.js';

export async function buildSystem({ contractPath, adapterPath, outPath, iters = 3, verify }) {
  if (!contractPath) throw usage('buildSystem requires contractPath (the contract .md file)');
  if (!adapterPath) throw usage('buildSystem requires adapterPath (its source tells the AI which system interface to satisfy)');
  if (!outPath) throw usage('buildSystem requires outPath (where the generated system module is written)');
  if (typeof verify !== 'function') {
    throw usage('buildSystem requires a verify function: async ({ systemPath }) => result JSON (SPEC §7) — the CLI injects the real pipeline');
  }
  const rounds = Number.isInteger(iters) && iters > 0 ? iters : 3;
  const contractSrc = await readText(contractPath, 'contract');
  const adapterSrc = await readText(adapterPath, 'adapter');
  const absOut = resolve(outPath);
  await mkdir(dirname(absOut), { recursive: true });

  let feedback = null;
  let prevCode = null;
  let result = null;
  for (let attempt = 1; attempt <= rounds; attempt++) {
    const prompt = attempt === 1
      ? firstPrompt(contractSrc, adapterSrc, absOut)
      : retryPrompt(contractSrc, adapterSrc, feedback, prevCode, absOut);
    const code = stripFences(await callAI(prompt));
    if (!code.trim()) {
      throw aiFail(`pacto build: AI returned empty output on attempt ${attempt} — nothing to write to ${absOut}`);
    }
    prevCode = code;
    // Each attempt goes to a UNIQUE sibling path (same dir, so relative
    // imports resolve identically). Reusing one path looks obvious but is
    // broken: Node's ESM cache keys on the file URL, so the adapter's dynamic
    // import would keep returning the FIRST candidate for every later round —
    // the gate re-judges stale code while the AI's fixes never run. Observed
    // on the first real-Claude run (docs/build-run-log.md). Attempt files are
    // kept on disk: they are the audit trail of what each iteration produced.
    const attemptPath = attemptPathFor(absOut, attempt);
    const src = code.endsWith('\n') ? code : code + '\n';
    await writeFile(attemptPath, src);
    result = await verify({ systemPath: attemptPath });
    const status = result && result.verdict && result.verdict.status;
    if (!status) {
      throw usage(`pacto build: verify() must return the result JSON of SPEC §7 (with verdict.status); got: ${JSON.stringify(result).slice(0, 200)}`);
    }
    if (status === 'approved' || status === 'approved-with-warnings') {
      await writeFile(absOut, src); // --out always holds the latest candidate
      return { approved: true, iterations: attempt, outPath: absOut, attemptPath, result };
    }
    feedback = summarizeFailures(result);
  }
  const lastSrc = prevCode.endsWith('\n') ? prevCode : prevCode + '\n';
  await writeFile(absOut, lastSrc); // --out always holds the latest candidate
  return { approved: false, iterations: rounds, outPath: absOut, attemptPath: attemptPathFor(absOut, rounds), result };
}

// system.mjs + attempt 2 → system.attempt-2.mjs (same dir — see the note in
// the loop). One buildSystem run per outPath per process: the CLI is always a
// fresh process, and tests use distinct temp dirs.
export function attemptPathFor(outPath, attempt) {
  const abs = resolve(outPath);
  const m = /^(.*)(\.[^./\\]+)$/.exec(abs);
  return m ? `${m[1]}.attempt-${attempt}${m[2]}` : `${abs}.attempt-${attempt}`;
}

// Turn a result JSON (SPEC §7) into feedback text: the failed clauses,
// their evidence, and the blamed stages.
export function summarizeFailures(result) {
  const lines = [];
  const v = result && result.verdict;
  if (v) {
    lines.push(`verdict: ${v.status} — ${v.failed} of ${v.checked} checkable clauses failed` +
      (Array.isArray(v.rootCauses) && v.rootCauses.length ? `; root cause(s): ${v.rootCauses.join(', ')}` : ''));
  }
  for (const sc of (result && result.scenarios) || []) {
    if (sc.status !== 'fail') continue;
    lines.push(`scenario "${sc.name}" FAILED:`);
    for (const st of sc.steps || []) {
      if (st.status !== 'fail') continue;
      lines.push(`  step: ${st.text}`);
      for (const ob of st.observations || []) {
        if (ob.status !== 'fail') continue;
        const exp = ob.expected !== undefined ? `expected ${fmt(ob.expected)}` : null;
        const act = ob.actual !== undefined ? `got ${fmt(ob.actual)}` : null;
        const detail = [exp, act].filter(Boolean).join(', ');
        lines.push(`    ${detail || 'failed'}${ob.note ? ` — ${ob.note}` : ''} [${ob.src}]`);
      }
      if (st.blame && st.blame.where) lines.push(`    blamed stage: "${st.blame.where}"`);
    }
  }
  const exploration = result && result.exploration;
  for (const inv of (exploration && exploration.invariants) || []) {
    if (inv.status !== 'fail') continue;
    lines.push(`always clause FAILED: "${inv.clause}"`);
    const ce = inv.counterexample;
    if (ce) {
      lines.push(`  minimized counterexample: ${ce.steps.map((s) => `${s.actor}: "${s.message}"`).join(' → ')}`);
      lines.push(`  detail: ${ce.detail}`);
      if (ce.blame && ce.blame.where) lines.push(`  blamed stage: "${ce.blame.where}"`);
    }
  }
  return lines.join('\n');
}

const RULES = [
  '## Rules',
  '- Plain ESM JavaScript for Node >= 18, zero npm dependencies, no TypeScript syntax.',
  '- Deterministic code only — no AI/LLM calls inside the generated system.',
  '- Every Flow stage in the contract must be observable in the trace with exactly the stage name written in the contract.',
  '- Each trace entry must be shaped exactly { stage, output }: `stage` is the stage name verbatim, `output` is the value that stage produced — it is the evidence the gate quotes when it blames a stage. Ad-hoc keys instead of `output` silently disable stage-level blame.',
  '- Output ONLY the module source code — no prose, no markdown fences.',
];

function firstPrompt(contractSrc, adapterSrc, absOut) {
  return [
    'You are the Pacto compiler. Generate the system module described by the contract below.',
    'PACTO-MARK: BUILD-REQUEST',
    '',
    '## Contract (the source of truth)',
    contractSrc,
    '## Adapter (your generated module must satisfy the system interface this adapter imports)',
    adapterSrc,
    ...outputLocation(absOut),
    ...RULES,
  ].join('\n');
}

function retryPrompt(contractSrc, adapterSrc, failures, prevCode, absOut) {
  return [
    'You are the Pacto compiler. Your previous system module was REJECTED by the verification gate. Fix it.',
    'PACTO-MARK: BUILD-RETRY',
    '',
    '## Contract (the source of truth)',
    contractSrc,
    '## Adapter (your generated module must satisfy the system interface this adapter imports)',
    adapterSrc,
    '## Failed clauses from the verification report (fix ALL of them)',
    failures || '(the gate rejected the module but produced no detail)',
    '',
    '## Your previous attempt',
    prevCode || '(empty)',
    '',
    ...outputLocation(absOut),
    ...RULES,
  ].join('\n');
}

// The AI cannot know where --out points; without this, relative imports of
// sibling files (e.g. a menu.mjs the adapter also imports) are a guess.
function outputLocation(absOut) {
  return [
    '## Output location',
    `Your module will be written to ${absOut} — relative imports resolve from there.`,
    '',
  ];
}

function fmt(v) {
  return typeof v === 'string' ? JSON.stringify(v) : fmtVal(v);
}

async function readText(p, label) {
  try {
    return await readFile(resolve(p), 'utf8');
  } catch (e) {
    throw usage(`could not read ${label} at ${resolve(p)}: ${e.message}`);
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
