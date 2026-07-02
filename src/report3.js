// src/report3.js — Pacto v3 report renderer (module D, SPEC §8).
//
//   renderReport(result[, { reportJsonPath }]) -> { text, md, verdict }
//
// `result` is the Result JSON produced by the runner/explorer (SPEC §7).
// `reportJsonPath` (optional, additive) is where the caller actually writes
// the machine-readable report — the "reproduce: pacto replay …" line uses it
// so the printed command is copy-pasteable from the caller's cwd. Without it
// the path is derived from meta.contract (as stored in the result), which
// still works but may read worse.
// `md` mirrors the approved mockup examples/order-bot.report.md — same
// sections, same voice. `text` is the same content with markdown decoration
// stripped (for terminals). `verdict` is the one-line aggregate.

import { fmtVal } from './util3.js';

export function renderReport(result, opts = {}) {
  if (!result || typeof result !== 'object' || Array.isArray(result)) {
    throw new Error(
      `renderReport: expected the result object from the runner (SPEC §7), got ${result === null ? 'null' : Array.isArray(result) ? 'an array' : typeof result}`
    );
  }
  const meta = result.meta || {};
  const scenarios = Array.isArray(result.scenarios) ? result.scenarios : [];
  const exploration = result.exploration || null;
  const unchecked = Array.isArray(result.unchecked) ? result.unchecked : [];
  const human = Array.isArray(result.human) ? result.human : [];
  const verdict = result.verdict;
  if (!verdict || typeof verdict !== 'object') {
    throw new Error('renderReport: result.verdict is missing — aggregate a verdict before rendering (SPEC §7)');
  }
  const verdictLine = renderVerdictLine(verdict, unchecked);

  const L = [];

  // ---- header block ---------------------------------------------------------
  L.push(`# PACTO REPORT — ${meta.contract || '(unknown contract)'}`, '');
  L.push('```');
  L.push(`contract : ${meta.contract || '(unknown)'}`);
  L.push(`system   : ${meta.systemPath || '(unknown)'}`);
  L.push(`adapter  : ${meta.adapterPath || '(unknown)'}`);
  L.push(`props    : ${meta.propsPath || '(none — invariants reported unchecked)'}`);
  L.push(`run      : ${meta.timestamp || '(no timestamp)'} · seed ${fmtSeed(meta.seed)} · ${meta.sequences ?? 0} sequences · reproducible`);
  L.push('```', '');

  // ---- scenarios --------------------------------------------------------------
  L.push('## SCENARIOS — exact traces, executed against the real system', '');
  if (scenarios.length === 0) L.push('(no scenarios in the contract)', '');
  for (const sc of scenarios) {
    const steps = Array.isArray(sc.steps) ? sc.steps : [];
    if (sc.status === 'pass') {
      const passObs = countObs(steps, 'pass');
      const uncObs = countObs(steps, 'unchecked');
      L.push(`✅ **${sc.name}** — ${steps.length} step(s), ${passObs} observation(s) match${uncObs ? ` (+${uncObs} unchecked)` : ''}`);
    } else {
      const failStep = steps.find((s) => s.status === 'fail');
      const skipped = steps.filter((s) => s.status === 'skipped').length;
      if (failStep && failStep.blame) {
        L.push(`❌ **${sc.name}** — flow inspected stage by stage:`, '');
        L.push(...renderBlameBlock(failStep.blame, failStep));
      } else {
        L.push(`❌ **${sc.name}** — failed:`, '');
        L.push('```');
        for (const o of failingObs(failStep)) L.push(`✗ ${describeObsFailure(o)}`);
        L.push('WHERE : unknown — no flow trace captured; consider adding stage checks');
        L.push('```');
      }
      if (skipped) L.push('', `(${skipped} later step(s) skipped after the failure)`);
      L.push('');
    }
  }
  if (scenarios.length && scenarios[scenarios.length - 1].status === 'pass') L.push('');

  // ---- model exploration -------------------------------------------------------
  if (exploration) {
    const invariants = Array.isArray(exploration.invariants) ? exploration.invariants : [];
    if ((exploration.sequences ?? 0) > 0) {
      L.push(`## MODEL EXPLORATION — ${exploration.sequences} action sequences generated (${exploration.totalActions ?? 0} actions, no AI, fixed seed)`, '');
    } else {
      // The sweep is skipped by design when nothing is exercisable — say so,
      // instead of "0 action sequences generated", which reads like a failure
      // to a first-time `pacto init` user.
      const skipReason = invariants.length === 0
        ? 'no Always clauses to explore'
        : invariants.some((inv) => inv.source)
          ? 'nothing ran — see the invariant notes below'
          : 'no translated invariants — run: pacto translate';
      L.push(`## MODEL EXPLORATION — sweep skipped (${skipReason})`, '');
    }
    if (invariants.length === 0) L.push('(no Always clauses to explore)', '');
    for (const inv of invariants) {
      if (inv.status === 'pass') {
        L.push(`✅ "${inv.clause}" · ${inv.sequencesRun} sequences, 0 failures`);
        if (inv.source) L.push(`      AI translation (audit me): ${inv.source}`);
      } else if (inv.status === 'fail') {
        // failedAtSequence = the sequence where the violation was found;
        // older results without it fall back to the sweep total.
        L.push(`❌ "${inv.clause}" · failed at sequence ${inv.failedAtSequence ?? inv.sequencesRun}`);
        if (inv.source) L.push(`      AI translation (audit me): ${inv.source}`);
        const cx = inv.counterexample;
        if (cx) {
          const cxSteps = Array.isArray(cx.steps) ? cx.steps : [];
          L.push(`      minimized counterexample (${cxSteps.length} step(s)):`);
          cxSteps.forEach((st, i) => L.push(`        ${i + 1}. ${st.text || `${st.actor}: "${st.message}"`}`));
          if (cx.detail) L.push(`      detail: ${cx.detail}`);
          if (cx.blame && cx.blame.where) L.push(`      root cause: stage "${cx.blame.where}"`);
          else if (cx.blame) L.push('      root cause: unknown — all stage checks passed; consider adding stage checks');
          L.push(`      reproduce: pacto replay ${opts.reportJsonPath || reportJsonPath(meta)} ${cx.id}`);
        }
      } else {
        L.push(`⚠️ "${inv.clause}" — unchecked: ${inv.note || 'no translation — run: pacto translate'}`);
      }
      L.push('');
    }
  } else {
    L.push('## MODEL EXPLORATION', '');
    L.push('(not run — no exploration in this result; run pacto verify with an adapter that exports explorer actions)', '');
  }

  // ---- unchecked ------------------------------------------------------------------
  L.push("## UNCHECKED — beyond the gate's reach (explicit, never silent)", '');
  if (unchecked.length === 0) L.push('(nothing — every clause was mechanically checkable)');
  else for (const u of unchecked) L.push(`⚠️ ${u}`);
  L.push('');

  // ---- human ---------------------------------------------------------------------
  L.push('## HUMAN — what only you can judge', '');
  if (human.length === 0) L.push('(nothing listed in the contract)');
  else for (const h of human) L.push(`- ${h}`);
  L.push('');

  // ---- verdict --------------------------------------------------------------------
  L.push('## VERDICT', '');
  L.push(`**${verdictLine}**`, '');
  L.push(...renderVerdictProse(verdict, unchecked));

  const md = L.join('\n') + '\n';
  return { text: mdToText(md), md, verdict: verdictLine };
}

// ---- helpers -----------------------------------------------------------------------

function renderVerdictLine(verdict, unchecked) {
  const failed = verdict.failed ?? 0;
  const checked = verdict.checked ?? 0;
  const causes = Array.isArray(verdict.rootCauses) ? verdict.rootCauses : [];
  switch (verdict.status) {
    case 'rejected':
      return `❌ REJECTED — ${failed} of ${checked} checkable clauses failed, ${causes.length} root cause(s)`;
    case 'approved-with-warnings':
      return `⚠️ APPROVED WITH WARNINGS — ${failed} of ${checked} checkable clauses failed, ${unchecked.length} unchecked item(s)`;
    case 'approved':
      return `✅ APPROVED — ${failed} of ${checked} checkable clauses failed`;
    default:
      throw new Error(`renderReport: unknown verdict.status "${verdict.status}" — expected approved | approved-with-warnings | rejected (SPEC §7)`);
  }
}

function renderVerdictProse(verdict, unchecked) {
  const causes = Array.isArray(verdict.rootCauses) ? verdict.rootCauses : [];
  if (verdict.status === 'rejected') {
    if (causes.length > 0) {
      const list = causes.map((c) => `"${c}"`).join(', ');
      return [
        `The failures localize to stage${causes.length > 1 ? 's' : ''} ${list}. Fix ${causes.length > 1 ? 'those stages' : 'that stage'} and recompile —`,
        'the same report, same seed, decides. Not an opinion.',
      ];
    }
    return ['No stage check localized the failures — consider adding stage checks. Same seed reproduces this run.'];
  }
  if (verdict.status === 'approved-with-warnings') {
    return [`Every checkable clause holds, but ${unchecked.length} item(s) stay beyond the gate's reach — see UNCHECKED above.`];
  }
  return ['Every checkable clause holds. Same contract, same seed — this verdict reproduces byte for byte.'];
}

// The stage-by-stage flow block for a failing step (fenced in the md output).
function renderBlameBlock(blame, failStep) {
  const out = ['```'];
  if (blame.flow) out.push(`Flow: ${blame.flow}`, '');
  const stages = Array.isArray(blame.stages) ? blame.stages : [];
  const width = stages.reduce((w, s) => Math.max(w, String(s.stage).length), 0);
  stages.forEach((st, i) => {
    const head = `${i + 1}. ${String(st.stage).padEnd(width + 2)}`;
    if (st.status === 'ok') {
      const o = fmtOutput(st.output);
      out.push(`${head}✓${o === null ? '' : '  ' + o}`);
    } else if (st.status === 'violated') {
      out.push(`${head}✗  ← THE ERROR IS HERE`);
      const recv = fmtOutput(st.output);
      if (recv !== null) out.push(`     received:  ${recv}`);
      if (st.should !== undefined) out.push(`     should:    ${st.should}`);
      if (st.produced !== undefined) out.push(`     produced:  ${st.produced}`);
    } else if (st.status === 'tainted') {
      out.push(`${head}—  tainted (not judged)`);
    } else {
      out.push(`${head}·  (no stage check)`);
    }
  });
  out.push('');
  const violated = stages.find((s) => s.status === 'violated');
  if (blame.where) {
    out.push(`WHERE : stage "${blame.where}"`);
  } else {
    out.push('WHERE : unknown — all stage checks passed; consider adding stage checks');
  }
  if (violated) {
    out.push(`WHAT  : should ${violated.should ?? '(unspecified)'} — produced ${violated.produced ?? '(unspecified)'}`);
  } else {
    const obs = failingObs(failStep)[0];
    out.push(`WHAT  : ${obs ? describeObsFailure(obs) : 'a mechanical observation failed (no further evidence captured)'}`);
  }
  out.push(`CODE  : ${blame.code ? `${blame.code} (compilation provenance)` : 'unknown — no provenance recorded'}`);
  out.push('```');
  return out;
}

function failingObs(step) {
  if (!step || !Array.isArray(step.observations)) return [];
  return step.observations.filter((o) => o.status === 'fail');
}

function describeObsFailure(o) {
  if (o.note) return `"${o.src}" — ${o.note}`;
  const exp = o.expected !== undefined ? fmtVal(o.expected) : '(unspecified)';
  const act = o.actual !== undefined ? fmtVal(o.actual) : '(nothing)';
  return `"${o.src}" — expected ${exp}, got ${act}`;
}

function countObs(steps, status) {
  return steps.reduce(
    (n, s) => n + (Array.isArray(s.observations) ? s.observations.filter((o) => o.status === status).length : 0),
    0
  );
}

function fmtSeed(seed) {
  if (typeof seed === 'number' && Number.isFinite(seed)) return '0x' + (seed >>> 0).toString(16).toUpperCase();
  return seed === undefined || seed === null ? '(none)' : String(seed);
}

function fmtOutput(v) {
  if (v === undefined || v === null) return null;
  if (typeof v === 'string') return v;
  if (typeof v === 'number' || typeof v === 'boolean') return fmtVal(v);
  try {
    return JSON.stringify(v);
  } catch {
    return String(v);
  }
}

// Where `pacto verify` writes the machine-readable twin of this report (SPEC §9).
function reportJsonPath(meta) {
  const contract = String(meta.contract || 'report');
  return contract.replace(/\.md$/i, '') + '.report.json';
}

// Plain-text render: same lines, markdown decoration stripped.
function mdToText(md) {
  return md
    .split('\n')
    .filter((line) => line.trim() !== '```')
    .map((line) => line.replace(/^#{1,6}\s+/, '').replace(/\*\*/g, ''))
    .join('\n');
}
