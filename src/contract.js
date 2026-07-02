// Pacto v3 — contract parser (module A).
// parseContract(source) -> AST exactly as specified in docs/SPEC-v3.md §2.
// Malformed input throws Error with "[line N] ..." messages — never a partial AST.

import { normText } from './util3.js';

// Left side of a step: `<actor>: "<message>"` with an optional trailing
// parenthetical after the quote (allowed and ignored). Regex per SPEC §2.
const MESSAGE_RE = /^(.+?):\s*"(.*)"\s*(\(.*\))?$/;
const SEP_CELL_RE = /^:?-+:?$/; // a Markdown table separator cell, e.g. --- or :---:

function fail(lineNo, msg) {
  throw new Error(`[line ${lineNo}] ${msg}`);
}

// Split `s` at the first `->` that is NOT inside double quotes and NOT inside
// a parenthetical (a trailing "(...)" is allowed and ignored per SPEC §2, so
// an arrow inside it is prose, not the observation arrow).
// Returns [left, right]; right is null when there is no arrow.
function splitArrow(s) {
  let inQuotes = false;
  let depth = 0;
  for (let i = 0; i < s.length - 1; i++) {
    const ch = s[i];
    if (ch === '"') inQuotes = !inQuotes;
    else if (!inQuotes && ch === '(') depth += 1;
    else if (!inQuotes && ch === ')') depth = Math.max(0, depth - 1);
    else if (!inQuotes && depth === 0 && ch === '-' && s[i + 1] === '>') return [s.slice(0, i), s.slice(i + 2)];
  }
  return [s, null];
}

// Split an observation string on '·' or ';' (outside double quotes), trimmed,
// empty segments dropped.
function splitSegments(s) {
  const parts = [];
  let cur = '';
  let inQuotes = false;
  for (const ch of s) {
    if (ch === '"') { inQuotes = !inQuotes; cur += ch; }
    else if (!inQuotes && (ch === '·' || ch === ';')) { parts.push(cur); cur = ''; }
    else cur += ch;
  }
  parts.push(cur);
  return parts.map((p) => p.trim()).filter((p) => p !== '');
}

// Value parsing per SPEC §2: "quoted" → string; number pattern → number;
// true|false → boolean; otherwise bare string.
function parseValue(raw) {
  const s = raw.trim();
  const quoted = s.match(/^"(.*)"$/);
  if (quoted) return quoted[1];
  if (/^-?\d+(\.\d+)?$/.test(s)) return Number(s);
  if (s === 'true') return true;
  if (s === 'false') return false;
  return s;
}

// Observation grammar (SPEC §2). Order matters: mentions, unchanged, "still:"
// sugar, plain equals, then the note fallback (never dropped).
function parseObservations(text, lineNo) {
  const segments = splitSegments(text);
  if (segments.length === 0) {
    fail(lineNo, 'empty observation after "->" — write an observation or drop the arrow');
  }
  return segments.map((src) => {
    let m;
    if ((m = src.match(/^(.+?)\s+mentions\s+"(.*)"$/))) {
      return { kind: 'mentions', key: normText(m[1]), text: m[2], src };
    }
    if ((m = src.match(/^(.+?)\s+unchanged$/))) {
      return { kind: 'unchanged', key: normText(m[1]), src };
    }
    if ((m = src.match(/^(.+?)\s+still:\s*(.+)$/))) {
      return { kind: 'equals', key: normText(m[1]), value: parseValue(m[2]), src };
    }
    if ((m = src.match(/^([^:]+):\s*(.+)$/))) {
      return { kind: 'equals', key: normText(m[1]), value: parseValue(m[2]), src };
    }
    return { kind: 'note', key: null, text: src, src };
  });
}

// One scenario bullet (body = the line without the leading "- ").
function parseStep(body, lineNo) {
  const [left, right] = splitArrow(body);
  const text = left.trim();
  if (text === '') fail(lineNo, 'scenario step has no content before "->"');
  const observations = right === null ? [] : parseObservations(right, lineNo);
  const m = text.match(MESSAGE_RE);
  if (m) {
    return { kind: 'message', text, actor: m[1].trim(), message: m[2], observations };
  }
  // Explicit "given ..." and free setup text both classify as 'given'.
  return { kind: 'given', text, actor: null, message: null, observations };
}

function splitTableRow(line) {
  let s = line.trim();
  if (s.startsWith('|')) s = s.slice(1);
  if (s.endsWith('|')) s = s.slice(0, -1);
  return s.split('|').map((c) => c.trim());
}

// Section headings (level >= 2). Reserved word is case-insensitive.
function openSection(head, lineNo, ast) {
  let m;
  if (/^vocabulary$/i.test(head)) return { type: 'vocabulary' };
  if ((m = head.match(/^flow\s*:\s*(.+)$/i))) {
    const flow = { name: m[1].trim(), stages: [] };
    ast.flows.push(flow);
    return { type: 'flow', flow };
  }
  if (/^flow\b/i.test(head)) {
    fail(lineNo, `a Flow heading needs a name — write "## Flow: <flow name>" (got "## ${head}")`);
  }
  if ((m = head.match(/^when\s+(.+)$/i))) {
    const when = { action: m[1].trim(), rules: [] };
    ast.whens.push(when);
    return { type: 'when', when };
  }
  if (/^when\b/i.test(head)) {
    fail(lineNo, `a When heading needs an action phrase — write "## When <action>" (got "## ${head}")`);
  }
  if ((m = head.match(/^scenario\s*:\s*(.+)$/i))) {
    const scenario = { name: m[1].trim(), steps: [] };
    ast.scenarios.push(scenario);
    return { type: 'scenario', scenario };
  }
  if (/^scenario\b/i.test(head)) {
    fail(lineNo, `a Scenario heading needs a name — write "## Scenario: <name>" (got "## ${head}")`);
  }
  if ((m = head.match(/^cases(?:\s*:\s*(.+))?$/i))) {
    const cases = { fn: m[1] ? m[1].trim() : null, header: [], rows: [] };
    ast.cases.push(cases);
    return { type: 'cases', cases, stage: 'header', headingLine: lineNo };
  }
  if (/^cases\b/i.test(head)) {
    fail(lineNo, `a Cases heading is "## Cases" or "## Cases: <functionName>" (got "## ${head}")`);
  }
  if (/^always$/i.test(head)) return { type: 'always' };
  if (/^human$/i.test(head)) return { type: 'human' };
  fail(
    lineNo,
    `unknown section heading "## ${head}" — expected Vocabulary, Flow: <name>, ` +
      `When <action>, Scenario: <name>, Cases[: <functionName>], Always or Human`
  );
}

// A Cases section must have reached its data-row stage (header + separator seen).
function closeSection(sec) {
  if (sec && sec.type === 'cases' && sec.stage !== 'rows') {
    fail(sec.headingLine, 'the Cases section must contain a Markdown table (header row + "|---|" separator row)');
  }
}

function bulletBody(trimmed, lineNo, sectionName) {
  if (!trimmed.startsWith('- ')) {
    fail(lineNo, `expected a bullet ("- ...") in the ${sectionName} section, got: "${trimmed}"`);
  }
  return trimmed.slice(2).trim();
}

export function parseContract(source) {
  if (typeof source !== 'string') {
    throw new Error('parseContract expects a string (the contract Markdown source)');
  }
  const lines = source.replace(/^\uFEFF/, '').split(/\r?\n/);
  const ast = {
    system: null,
    intent: '',
    vocabulary: [],
    flows: [],
    whens: [],
    scenarios: [],
    cases: [],
    always: [],
    human: [],
  };
  const intentLines = [];
  let sec = { type: 'none' };
  let inComment = false;

  for (let i = 0; i < lines.length; i++) {
    const lineNo = i + 1;
    let line = lines[i];

    // HTML comments (e.g. "<!-- unconfirmed ... -->" written by pacto identify)
    // are invisible to the grammar.
    if (inComment) {
      const end = line.indexOf('-->');
      if (end === -1) continue;
      line = line.slice(end + 3);
      inComment = false;
    }
    line = line.replace(/<!--[\s\S]*?-->/g, '');
    const open = line.indexOf('<!--');
    if (open !== -1) {
      line = line.slice(0, open);
      inComment = true;
    }

    const trimmed = line.trim();

    // Headings.
    const h = trimmed.match(/^(#{1,6})\s+(.*)$/);
    if (h) {
      const head = h[2].trim();
      if (h[1] === '#') {
        if (ast.system !== null) fail(lineNo, 'duplicate "# System: <name>" title — a contract has exactly one');
        const sm = head.match(/^system\s*:\s*(.+)$/i);
        if (!sm) fail(lineNo, `the title must be "# System: <name>" (got "# ${head}")`);
        ast.system = sm[1].trim();
        sec = { type: 'intent' };
        continue;
      }
      if (ast.system === null) {
        fail(lineNo, `the contract must start with "# System: <name>" before any section (found "## ${head}")`);
      }
      closeSection(sec);
      sec = openSection(head, lineNo, ast);
      continue;
    }

    if (trimmed === '') {
      if (sec.type === 'intent') intentLines.push('');
      continue;
    }

    switch (sec.type) {
      case 'none':
        fail(lineNo, `unexpected content before the "# System: <name>" title: "${trimmed}"`);
        break;
      case 'intent':
        intentLines.push(trimmed);
        break;
      case 'vocabulary':
        ast.vocabulary.push(bulletBody(trimmed, lineNo, '## Vocabulary'));
        break;
      case 'when':
        sec.when.rules.push(bulletBody(trimmed, lineNo, '## When'));
        break;
      case 'human':
        ast.human.push(bulletBody(trimmed, lineNo, '## Human'));
        break;
      case 'always': {
        const body = bulletBody(trimmed, lineNo, '## Always');
        // A trailing *( ... )* marks the clause UNCHECKED with that reason.
        const um = body.match(/^(.*?)\s*\*\((.*)\)\*$/);
        if (um) ast.always.push({ text: um[1].trim(), unchecked: true, uncheckedReason: um[2].trim() });
        else ast.always.push({ text: body, unchecked: false, uncheckedReason: null });
        break;
      }
      case 'scenario':
        sec.scenario.steps.push(parseStep(bulletBody(trimmed, lineNo, '## Scenario'), lineNo));
        break;
      case 'flow': {
        const fm = trimmed.match(/^(\d+)[.)]\s+(.+)$/);
        if (!fm) {
          fail(lineNo, `expected a numbered stage ("1. <stage name> -> <produces>") in the ## Flow section, got: "${trimmed}"`);
        }
        const [left, right] = splitArrow(fm[2]);
        if (right === null) fail(lineNo, 'flow stage is missing "->" — every stage is "<stage name> -> <produces>"');
        const name = left.trim();
        const produces = right.trim();
        if (name === '') fail(lineNo, 'flow stage has an empty name before "->"');
        if (produces === '') fail(lineNo, 'flow stage has an empty "produces" after "->"');
        sec.flow.stages.push({ index: Number(fm[1]), name, produces });
        break;
      }
      case 'cases': {
        if (!trimmed.startsWith('|')) {
          fail(lineNo, `expected a Markdown table row ("| ... |") in the ## Cases section, got: "${trimmed}"`);
        }
        const cells = splitTableRow(trimmed);
        if (sec.stage === 'header') {
          sec.cases.header = cells;
          sec.stage = 'sep';
        } else if (sec.stage === 'sep') {
          if (!cells.every((c) => SEP_CELL_RE.test(c))) {
            fail(lineNo, 'expected the table separator row (e.g. "|---|---|") right after the Cases header row');
          }
          if (cells.length !== sec.cases.header.length) {
            fail(lineNo, `table separator has ${cells.length} column(s) but the header has ${sec.cases.header.length}`);
          }
          sec.stage = 'rows';
        } else {
          if (cells.length !== sec.cases.header.length) {
            fail(lineNo, `table row has ${cells.length} cell(s) but the header has ${sec.cases.header.length}`);
          }
          sec.cases.rows.push(cells);
        }
        break;
      }
      default:
        fail(lineNo, `internal parser error: unknown section state "${sec.type}"`);
    }
  }

  closeSection(sec);
  if (ast.system === null) {
    fail(1, 'missing "# System: <name>" title — a Pacto contract must start with it');
  }

  // Intent = prose under the title, joined with \n (edge blank lines trimmed).
  let start = 0;
  let end = intentLines.length;
  while (start < end && intentLines[start] === '') start++;
  while (end > start && intentLines[end - 1] === '') end--;
  ast.intent = intentLines.slice(start, end).join('\n');

  return ast;
}
