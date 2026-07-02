#!/usr/bin/env node
// Pacto CLI.
//
// v3 verbs (Markdown contracts, SPEC-v3 §9):
//   pacto demo                                                 deterministic, no AI
//   pacto init                                                 starter contract.md + adapter.mjs in the cwd
//   pacto verify   <contract.md> --adapter <p> --system <p> [--props <p>] [--seed n] [--sequences n]
//   pacto replay   <report.json> <counterexampleId>
//   pacto translate <contract.md> --adapter <p> [--system <p>]  AI → <contract>.props.mjs
//   pacto build    <contract.md> --adapter <p> --out <system.mjs> [--iters 3]
//   pacto identify <module.mjs> --out <contract.md> [--adapter <p> --system <p>]
//
// Legacy v1 commands (.pacto specs — preserved exactly):
//   pacto parse   <spec.pacto>
//   pacto gen     <spec.pacto> --impl <file>
//   pacto verify  <spec.pacto> --impl <file>
//   pacto compile <spec.pacto> [--out <file>] [--iters N]
//
// Dispatch: subcommand + file extension (`verify` routes .pacto to v1).
// Exit codes (v3): 0 approved (warnings ok), 1 rejected, 2 usage/config, 3 AI backend.

import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { normText } from '../src/util3.js';
import { parse, exprToStr } from '../src/parser.js';
import { generateGate, exampleName } from '../src/testgen.js';
import { renderReportV1 } from '../src/report.js';
import { buildPrompt, stripFences } from '../src/codegen.js';
import { verifyContract, discoverPropsPath, DEFAULT_SEED, DEFAULT_SEQUENCES } from '../src/verify3.js';
import { renderReport } from '../src/report3.js';
import { translateContract } from '../src/translate3.js';
import { buildSystem } from '../src/build3.js';
import { identifyModule } from '../src/identify.js';
import { initProject } from '../src/init.js';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function die(msg, code = 2) { console.error(`pacto: ${msg}`); process.exit(code); }

function usageError(msg) { const e = new Error(msg); e.exitCode = 2; return e; }

// ---- terminal color (TTY-gated) ------------------------------------------------
// ANSI 256-color, applied ONLY when stdout is a TTY (respects NO_COLOR, honors
// FORCE_COLOR). Piped output, CI logs and the written .report.md files stay
// plain text, so nothing downstream — tests, report.json, replay — is affected.
const COLOR = (!!process.stdout.isTTY && !process.env.NO_COLOR) || !!process.env.FORCE_COLOR;
const wrap = (open, s) => (COLOR ? `\x1b[${open}m${s}\x1b[0m` : s);
const c = {
  red: (s) => wrap('38;5;203', s), green: (s) => wrap('38;5;42', s),
  amber: (s) => wrap('38;5;214', s), cyan: (s) => wrap('1;38;5;44', s),
  violet: (s) => wrap('38;5;141', s), dim: (s) => wrap('2', s), bold: (s) => wrap('1', s),
};

// Colorize a rendered report (SPEC §8) line by line for terminal display.
function colorizeReport(text) {
  if (!COLOR) return text;
  return text.split('\n').map((line) => {
    if (/←\s*THE ERROR IS HERE/.test(line)) return c.bold(c.red(line));
    if (/tainted \(not judged\)/.test(line)) return c.dim(line);
    if (/(❌|✗)/.test(line)) return /REJECTED|FAILED/.test(line) ? c.bold(c.red(line)) : c.red(line);
    if (/✅/.test(line)) return /APPROVED/.test(line) ? c.bold(c.green(line)) : c.green(line);
    if (/⚠/.test(line)) return c.amber(line);
    if (/^## /.test(line)) return c.cyan(line);
    if (/^\s*(WHERE|WHAT)\s*:/.test(line)) return c.red(line);
    if (/^\s*CODE\s*:/.test(line)) return c.dim(line);
    if (/^\s*(reproduce:|AI translation)/.test(line)) return c.dim(line);
    if (/minimized counterexample/.test(line)) return c.amber(line);
    return line;
  }).join('\n');
}

// JSON.stringify that survives whatever the adapter put in trace outputs
// (cycles, BigInts): the report JSON must ALWAYS be written after a verify run
// (SPEC §9) — a weird trace value must not turn a rejection into exit 2.
function safeStringify(value, indent = 2) {
  const ancestors = [];
  return JSON.stringify(value, function replacer(key, v) {
    if (typeof v === 'bigint') return v.toString();
    if (v !== null && typeof v === 'object') {
      // `this` is the holder — pop until the holder is on top of the stack.
      while (ancestors.length > 0 && ancestors[ancestors.length - 1] !== this) ancestors.pop();
      if (ancestors.includes(v)) return '[Circular]';
      ancestors.push(v);
    }
    return v;
  }, indent);
}

// Deep-copy an observer value so a replay snapshot cannot alias mutable
// system state (same rule as the runner and the explorer).
function cloneSnapshotValue(v) {
  try { return structuredClone(v); } catch { return v; }
}

function parseArgs(argv) {
  const flags = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) flags[a.slice(2)] = argv[++i];
    else flags._.push(a);
  }
  return flags;
}

// ============================================================== v1 (legacy)

function loadSpec(specPath) {
  if (!specPath) die('provide the .pacto spec file');
  let src;
  try { src = fs.readFileSync(specPath, 'utf8'); }
  catch { die(`could not read ${specPath}`); }
  try { return { src, spec: parse(src) }; }
  catch (e) { die(`spec compilation error — ${e.message}`); }
}

function runVerifyV1(specPath, implPath) {
  const { spec } = loadSpec(specPath);
  if (!implPath) die('provide the implementation with --impl <file.mjs>');
  if (!fs.existsSync(implPath)) die(`implementation not found: ${implPath}`);

  const base = specPath.replace(/\.pacto$/, '');
  const gatePath = `${base}.gate.mjs`;
  fs.writeFileSync(gatePath, generateGate(spec, path.resolve(implPath)));

  const res = spawnSync(process.execPath, [gatePath], { encoding: 'utf8' });
  let data;
  try { data = JSON.parse(res.stdout); }
  catch { die(`gate failed to run:\n${res.stderr || res.stdout}`); }

  const report = renderReportV1({ specPath, implPath, gatePath, results: data.results });
  const reportPath = `${base}.report.md`;
  fs.writeFileSync(reportPath, `# Pacto report — ${new Date().toISOString()}\n\n\`\`\`\n${report.text}\n\`\`\`\n`);
  return { report, reportPath, results: data.results };
}

function cmdParseV1(specPath) {
  const { spec } = loadSpec(specPath);
  for (const f of spec.features) {
    const e = f.entries[0];
    console.log(`feature ${f.name}`);
    console.log(`  entry      ${e.name}(${e.params.map((p) => `${p.name}: ${p.type}`).join(', ')}) -> ${e.ret}`);
    console.log(`  clauses    ${f.examples.length} examples · ${f.checks.filter((c) => c.kind === 'rule').length} rules · ${f.checks.filter((c) => c.kind === 'invariant').length} invariants`);
    for (const ex of f.examples) console.log(`    example    ${exampleName(ex)}`);
    for (const c of f.checks) console.log(`    ${c.kind.padEnd(10)} "${c.name}"  →  ${c.ensures.map(exprToStr).join(' ; ')}`);
  }
  console.log('\nspec valid ✅ (deterministic parser, no AI)');
}

function cmdGenV1(specPath, flags) {
  const { spec } = loadSpec(specPath);
  if (!flags.impl) die('provide --impl <file.mjs>');
  const out = flags.out || specPath.replace(/\.pacto$/, '.gate.mjs');
  fs.writeFileSync(out, generateGate(spec, path.resolve(flags.impl)));
  console.log(`gate generated: ${out} (mechanical, no AI)`);
}

function cmdVerifyV1(specPath, flags) {
  const { report, reportPath } = runVerifyV1(specPath, flags.impl);
  console.log(report.text);
  console.log(`\nreport saved to: ${reportPath}`);
  process.exit(report.fails ? 1 : 0);
}

function cmdCompileV1(specPath, flags) {
  const { src, spec } = loadSpec(specPath);
  const implPath = flags.out || specPath.replace(/\.pacto$/, '.impl.mjs');
  const iters = Number(flags.iters || 3);
  let failuresJson = null;

  for (let i = 1; i <= iters; i++) {
    console.log(`\n── attempt ${i}/${iters}: generating implementation via AI…`);
    const prompt = buildPrompt(src, spec, failuresJson);
    const res = spawnSync('claude', ['-p', '--output-format', 'text'], {
      input: prompt, encoding: 'utf8', timeout: 300_000, maxBuffer: 16 * 1024 * 1024,
    });
    if (res.error) die(`backend 'claude' unavailable: ${res.error.message}`, 3);
    if (res.status !== 0) die(`backend 'claude' failed: ${res.stderr || res.stdout}`, 3);

    fs.writeFileSync(implPath, stripFences(res.stdout));
    console.log(`   implementation written to ${implPath} — running the gate…\n`);

    const { report, reportPath, results } = runVerifyV1(specPath, implPath);
    console.log(report.text);
    console.log(`\nreport saved to: ${reportPath}`);

    if (!report.fails) process.exit(0);
    failuresJson = JSON.stringify(results.filter((r) => r.status === 'fail'), null, 2);
    console.log('\n   rejected — feeding the counterexamples back to the AI…');
  }
  die(`did not compile within ${iters} attempts — the report shows what still fails`, 1);
}

// ==================================================================== v3

// Run the full verify pipeline, print the report, write <contract>.report.md
// and <contract>.report.json (SPEC §9). Returns the result JSON.
// `reportBase` (optional) redirects the report files to `<reportBase>.report.*`
// — the demo uses it to write into the user's cwd instead of the package dir.
async function runVerifyV3(contractPath, { adapter, system, props, seed, sequences, reportBase }) {
  if (!contractPath) {
    throw usageError('usage: pacto verify <contract.md> --adapter <p> --system <p> [--props <p>] [--seed n] [--sequences n]');
  }
  if (!adapter) throw usageError('pacto verify: --adapter <adapter.mjs> is required (SPEC §3 adapter)');
  const propsPath = props !== undefined ? props : discoverPropsPath(contractPath);
  const result = await verifyContract({
    contractPath,
    adapterPath: adapter,
    systemPath: system ?? null,
    propsPath,
    seed: seed ?? DEFAULT_SEED,
    sequences: sequences ?? DEFAULT_SEQUENCES,
  });
  const base = reportBase ?? contractPath.replace(/\.md$/i, '');
  const mdPath = `${base}.report.md`;
  const jsonPath = `${base}.report.json`;
  // Report artifacts store contract/system/adapter/props paths relative to the
  // report's own directory when everything sits at or below it (the common
  // repo layout): header lines stay narrow, checked-in reports carry no
  // machine-local prefixes, and a report.json travels across checkouts —
  // `pacto replay` resolves meta paths against the report's directory. A path
  // that would climb out (`../…`, e.g. the npx cache when `demo` runs from an
  // unrelated cwd) stays absolute so the report remains self-contained.
  const reportDir = path.dirname(path.resolve(jsonPath));
  for (const key of ['contract', 'systemPath', 'adapterPath', 'propsPath']) {
    const p = result.meta[key];
    if (p == null) continue;
    const rel = path.relative(reportDir, p);
    if (rel && !rel.startsWith('..') && !path.isAbsolute(rel)) result.meta[key] = rel;
  }
  const report = renderReport(result, { reportJsonPath: jsonPath });
  console.log(colorizeReport(report.text));
  fs.writeFileSync(mdPath, report.md);
  fs.writeFileSync(jsonPath, safeStringify(result) + '\n');
  console.log(c.dim(`report : ${mdPath}`));
  console.log(c.dim(`report : ${jsonPath}`));
  return result;
}

async function cmdVerifyV3(contractPath, flags) {
  const result = await runVerifyV3(contractPath, flags);
  process.exit(result.verdict.status === 'rejected' ? 1 : 0);
}

// pacto demo — SPEC §9 + §11: verify the order bot with the planted bug
// (expect REJECTED, WHERE = "validate against the menu"), then the fixed one
// (expect APPROVED). Exit 0 iff both expectations hold. No AI, deterministic.
async function cmdDemo() {
  const rel = (p) => path.relative(process.cwd(), path.join(REPO_ROOT, p)) || '.';
  const contract = rel('examples/order-bot/contract.md');
  const adapter = rel('examples/order-bot/adapter.mjs');
  const buggySystem = rel('examples/order-bot/system-buggy.mjs');
  const fixedSystem = rel('examples/order-bot/system.mjs');
  // Reports land in the user's CURRENT directory, not next to the contract:
  // under npx the contract lives in a cache dir nobody ever cds into, so
  // cwd-written reports are the only ones the user can open — and the replay
  // hint below becomes copy-pasteable from wherever the demo was run.
  const reportBase = 'order-bot';
  const WHERE = 'validate against the menu';

  console.log(c.bold('PACTO DEMO — one contract, two implementations, the gate decides.'));
  console.log('');
  console.log(c.dim(`contract : ${contract}`));
  console.log('The bot below ships a planted bug: the "validate against the menu" stage');
  console.log('approves unknown items at an invented price of 24.00. Watch the gate find it,');
  console.log('localize it to the exact stage, and minimize a counterexample — no AI involved.');
  console.log('');
  console.log(c.cyan(`━━━ RUN 1/2 — the buggy system (${buggySystem}) — expect REJECTED ━━━`));
  console.log('');
  const buggy = await runVerifyV3(contract, { adapter, system: buggySystem, reportBase });
  // Preserve run 1's artifacts before run 2 overwrites them, so the buggy
  // run's counterexamples stay reproducible after the demo ends.
  const buggyReportPath = `${reportBase}.buggy.report.json`;
  fs.copyFileSync(`${reportBase}.report.md`, `${reportBase}.buggy.report.md`);
  fs.copyFileSync(`${reportBase}.report.json`, buggyReportPath);
  const buggyRejected = buggy.verdict.status === 'rejected';
  const buggyWhere = buggy.verdict.rootCauses.includes(WHERE);
  const tick = (b) => (b ? c.green('✓') : c.red('✗'));
  console.log('');
  console.log(`expectation — verdict REJECTED            : ${buggyRejected ? tick(true) : c.red(`✗ (got ${buggy.verdict.status})`)}`);
  console.log(`expectation — WHERE = "${WHERE}" : ${buggyWhere ? tick(true) : c.red(`✗ (root causes: ${buggy.verdict.rootCauses.join(', ') || 'none'})`)}`);
  console.log('');
  console.log(c.cyan(`━━━ RUN 2/2 — the fixed system (${fixedSystem}) — expect APPROVED ━━━`));
  console.log('');
  const fixed = await runVerifyV3(contract, { adapter, system: fixedSystem, reportBase });
  const fixedApproved = fixed.verdict.status === 'approved' || fixed.verdict.status === 'approved-with-warnings';
  console.log('');
  console.log(`expectation — verdict APPROVED (warnings ok): ${fixedApproved ? tick(true) : c.red(`✗ (got ${fixed.verdict.status})`)}`);
  console.log('');
  const ok = buggyRejected && buggyWhere && fixedApproved;
  if (ok) {
    console.log(c.bold(c.green('demo: both expectations hold ✓ — same bug, same seed, same verdict, every time.')));
    console.log('note: the report files above now reflect the LAST run (the fixed system);');
    console.log(`      run 1's rejection was preserved — reproduce the planted bug with:`);
    console.log(`      pacto replay ${buggyReportPath} 1`);
  } else {
    console.log('demo: EXPECTATIONS NOT MET ✗ — the engine is not behaving per SPEC §11.');
  }
  process.exit(ok ? 0 : 1);
}

// pacto init — adoption scaffolding: starter contract.md + adapter.mjs in the
// current directory. The pair is self-contained (the adapter embeds a dummy
// counter), so `pacto verify` passes before the user edits anything.
function cmdInit() {
  const { written } = initProject({ dir: process.cwd() });
  for (const p of written) console.log(`written: ${path.relative(process.cwd(), p)}`);
  console.log('');
  console.log('contract.md  the contract — the human-approved source of truth. Edit this first.');
  console.log('adapter.mjs  deterministic glue between the gate and YOUR system');
  console.log('             (for now it drives a dummy counter, so the gate passes out of the box).');
  console.log('');
  console.log('next steps:');
  console.log('  1. pacto verify contract.md --adapter adapter.mjs    # passes right now');
  console.log('  2. rewrite contract.md to describe YOUR system');
  console.log('  3. point adapter.mjs at your real code (delete the dummy counter)');
  console.log('  4. pacto translate contract.md --adapter adapter.mjs # AI turns Always clauses into checks');
  process.exit(0);
}

// pacto replay <report.json> <id> — re-run a stored counterexample verbosely
// (per-step observer snapshots), reproducing the violation.
async function cmdReplay(reportPath, idArg) {
  if (!reportPath || idArg === undefined) throw usageError('usage: pacto replay <report.json> <counterexampleId>');
  let data;
  try { data = JSON.parse(fs.readFileSync(reportPath, 'utf8')); }
  catch (e) { throw usageError(`could not read report JSON at ${reportPath}: ${e.message}`); }
  const id = Number(idArg);
  if (!Number.isInteger(id) || id < 1) throw usageError(`counterexampleId must be a positive integer, got ${JSON.stringify(idArg)}`);

  const invariants = (data.exploration && data.exploration.invariants) || [];
  const inv = invariants.find((i) => i.counterexample && i.counterexample.id === id);
  if (!inv) {
    const known = invariants.filter((i) => i.counterexample).map((i) => i.counterexample.id);
    throw usageError(`no counterexample with id ${id} in ${reportPath}` +
      (known.length ? ` — known ids: ${known.join(', ')}` : ' — this report has no counterexamples'));
  }
  const cx = inv.counterexample;
  const meta = data.meta || {};
  if (!meta.adapterPath) throw usageError(`report ${reportPath} has no meta.adapterPath — cannot rebuild the system`);

  // Meta paths are stored relative to the report's directory when the layout
  // allows (portable reports), absolute otherwise (self-contained fallback).
  // Resolving against the report's directory handles both, from any cwd.
  const reportDir = path.dirname(path.resolve(reportPath));
  const resolveMeta = (p) => path.resolve(reportDir, p);

  const adapter = await import(pathToFileURL(resolveMeta(meta.adapterPath)).href);
  let checker = null;
  if (meta.propsPath) {
    try {
      const props = await import(pathToFileURL(resolveMeta(meta.propsPath)).href);
      const translation = (props.invariants || []).find((p) => p.clause === inv.clause);
      if (translation) checker = translation.create({ adapter });
    } catch (e) {
      console.log(`(props at ${meta.propsPath} could not be loaded — replaying without re-checking: ${e.message})`);
    }
  }

  console.log(`replaying counterexample ${id} of ${reportPath}`);
  console.log(`clause : "${inv.clause}"`);
  console.log(`system : ${meta.systemPath || '(adapter default)'}`);
  console.log(`detail : ${cx.detail}`);
  console.log('');

  const sys = await adapter.create({ systemPath: meta.systemPath ? resolveMeta(meta.systemPath) : null });
  let reproduced = false;
  for (let i = 0; i < cx.steps.length; i++) {
    const step = cx.steps[i];
    console.log(`step ${i + 1}/${cx.steps.length}: ${step.text || `${step.actor}: "${step.message}"`}`);
    try {
      await adapter.act(sys, step);
    } catch (err) {
      console.log('');
      console.log(`✗ the system crashed at step ${i + 1}: ${err instanceof Error ? err.message : String(err)}`);
      console.log(`  (stored violation was: ${cx.detail})`);
      process.exit(0);
    }
    // Same snapshot rules as the explorer: keys normalized, values deep-copied
    // so the re-run checker sees exactly the state space the sweep saw.
    const state = {};
    for (const [key, fn] of Object.entries(adapter.observers || {})) state[normText(key)] = cloneSnapshotValue(await fn(sys));
    for (const [key, value] of Object.entries(state)) {
      console.log(`    ${key.padEnd(8)} = ${typeof value === 'string' ? JSON.stringify(value) : JSON.stringify(value)}`);
    }
    if (checker) {
      const v = await checker({ state, step, index: i });
      if (v) {
        console.log('');
        console.log(`✗ VIOLATION reproduced at step ${i + 1}: ${v.detail}`);
        reproduced = true;
        break;
      }
    }
  }
  if (!checker) {
    console.log('');
    console.log('(no props translation available — replayed the steps and snapshots only;');
    console.log(` the stored violation was: ${cx.detail})`);
    process.exit(0);
  }
  if (!reproduced) {
    console.log('');
    console.log('✓ the invariant held on replay — the violation did NOT reproduce (did the system change?)');
    process.exit(1);
  }
  process.exit(0);
}

async function cmdTranslate(contractPath, flags) {
  if (!contractPath) throw usageError('usage: pacto translate <contract.md> --adapter <p> [--system <p>]');
  if (!flags.adapter) throw usageError('pacto translate: --adapter <adapter.mjs> is required (its observers define the state the checks read)');
  console.log(`translating Always clauses of ${contractPath} via AI…`);
  const res = await translateContract({
    contractPath,
    adapterPath: flags.adapter,
    systemPath: flags.system ?? null,
  });
  console.log(`props written: ${res.propsPath}`);
  console.log(`  ${res.invariants} invariant(s), ${res.stageChecks} stage check(s), ${res.attempts} AI attempt(s) — mechanically validated`);
  console.log('  AI-translated — AUDIT the file before trusting the gate with it.');
  process.exit(0);
}

async function cmdBuild(contractPath, flags) {
  if (!contractPath) throw usageError('usage: pacto build <contract.md> --adapter <p> --out <system.mjs> [--iters 3]');
  if (!flags.adapter) throw usageError('pacto build: --adapter <adapter.mjs> is required');
  if (!flags.out) throw usageError('pacto build: --out <system.mjs> is required (where the generated system is written)');
  const iters = flags.iters === undefined ? 3 : Number(flags.iters);
  if (!Number.isInteger(iters) || iters < 1) throw usageError(`--iters must be a positive integer, got ${JSON.stringify(flags.iters)}`);
  const propsPath = flags.props !== undefined ? flags.props : discoverPropsPath(contractPath);
  if (!propsPath) {
    console.log('note: no props module found — invariants will run unchecked during the build gate.');
    console.log(`      run "pacto translate ${contractPath} --adapter ${flags.adapter}" first for a stronger gate.`);
  }
  let round = 0;
  const verify = async ({ systemPath }) => {
    round += 1;
    const rel = path.relative(process.cwd(), systemPath);
    const shown = rel.startsWith('..') ? systemPath : rel; // an unrelated cwd would render ../../../…
    console.log(`── iteration ${round}/${iters}: candidate written to ${shown} — running the gate…`);
    const result = await verifyContract({
      contractPath,
      adapterPath: flags.adapter,
      systemPath,
      propsPath,
      seed: flags.seed ?? DEFAULT_SEED,
      sequences: flags.sequences ?? DEFAULT_SEQUENCES,
    });
    const v = result.verdict;
    const rejected = v.status !== 'approved' && v.status !== 'approved-with-warnings';
    console.log(`   gate: ${v.status.toUpperCase()} — ${v.failed} of ${v.checked} checkable clauses failed` +
      (rejected && round < iters ? ' (feeding failures back to the AI…)' : ''));
    return result;
  };
  const res = await buildSystem({ contractPath, adapterPath: flags.adapter, outPath: flags.out, iters, verify });
  const report = renderReport(res.result);
  console.log('');
  console.log(report.text);
  if (res.approved) {
    console.log(`build: APPROVED in ${res.iterations} iteration(s) → ${res.outPath}`);
    process.exit(0);
  }
  console.log(`build: NOT approved after ${res.iterations} iteration(s) — the report above shows what still fails.`);
  process.exit(1);
}

async function cmdIdentify(modulePath, flags) {
  if (!modulePath) throw usageError('usage: pacto identify <module.mjs> --out <contract.md> [--adapter <p> --system <p>]');
  if (!flags.out) throw usageError('pacto identify: --out <contract.md> is required (where the drafted contract is written)');
  const res = await identifyModule({
    modulePath,
    outPath: flags.out,
    adapterPath: flags.adapter ?? null,
    systemPath: flags.system ?? null,
  });
  console.log(res.summaryText);
  console.log('(unconfirmed rows/scenarios are annotated with <!-- unconfirmed --> comments in the draft)');
  process.exit(0);
}

// ================================================================ dispatch

const USAGE = `usage:
  pacto demo
  pacto init
  pacto verify    <contract.md> --adapter <p> --system <p> [--props <p>] [--seed n] [--sequences n]
  pacto replay    <report.json> <counterexampleId>
  pacto translate <contract.md> --adapter <p> [--system <p>]
  pacto build     <contract.md> --adapter <p> --out <system.mjs> [--iters 3]
  pacto identify  <module.mjs> --out <contract.md> [--adapter <p> --system <p>]

legacy (.pacto specs):
  pacto <parse|gen|verify|compile> <spec.pacto> [--impl x.mjs] [--out y.mjs] [--iters N]`;

async function main() {
  const flags = parseArgs(process.argv.slice(2));
  const [cmd, target, extra] = flags._;
  const isPacto = typeof target === 'string' && target.endsWith('.pacto');

  switch (cmd) {
    case 'parse': return cmdParseV1(target);
    case 'gen': return cmdGenV1(target, flags);
    case 'compile': return cmdCompileV1(target, flags);
    case 'verify':
      if (isPacto) return cmdVerifyV1(target, flags);
      return cmdVerifyV3(target, flags);
    case 'demo': return cmdDemo();
    case 'init': return cmdInit();
    case 'replay': return cmdReplay(target, extra);
    case 'translate': return cmdTranslate(target, flags);
    case 'build': return cmdBuild(target, flags);
    case 'identify': return cmdIdentify(target, flags);
    default:
      console.log(USAGE);
      process.exit(cmd ? 2 : 0);
  }
}

main().catch((e) => {
  die(e instanceof Error ? e.message : String(e), (e && e.exitCode) || 2);
});
