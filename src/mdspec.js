// Pacto's Markdown front-end (v2): the spec is natural-language text plus a table of cases.
// The table is the source of exactness — parsed mechanically, no AI.

import { parseExprString, identsOf } from './parser.js';

function norm(s) { return s.normalize('NFD').replace(/[̀-ͯ]/g, ''); }

function toIdent(s) {
  const id = norm(s.trim()).toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
  if (!id || /^[0-9]/.test(id)) throw new Error(`invalid column name: "${s}"`);
  return id;
}

function toCamel(s) {
  const parts = norm(s.trim()).toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  if (!parts.length) throw new Error(`invalid feature title: "${s}"`);
  return parts.map((p, i) => (i ? p[0].toUpperCase() + p.slice(1) : p)).join('');
}

// Accepts: 90,90 · 90.90 · $101.00 · yes/no · "quoted text" · bare text
export function parseVal(raw) {
  const s = raw.trim().replace(/^\$\s*/, '');
  const q = /^"(.*)"$/.exec(s);
  if (q) return q[1];
  const low = norm(s).toLowerCase();
  if (['yes', 'true'].includes(low)) return true;
  if (['no', 'false'].includes(low)) return false;
  if (/^-?\d+(?:[.,]\d+)?$/.test(s)) return parseFloat(s.replace(',', '.'));
  return s;
}

const SEC_CASES = /^(cases|examples)\b/i;
const SEC_ALWAYS = /^(always|invariants)\b/i;

export function parseMd(src) {
  const raw = [];
  let f = null, section = 'intent';

  for (const fullLine of src.split('\n')) {
    const line = fullLine.trimEnd();
    const h2 = /^##\s+(.+)/.exec(line);
    const h1 = h2 ? null : /^#\s+(.+)/.exec(line);

    if (h1) {
      f = { title: h1[1].trim(), intent: [], header: null, rows: [], always: [] };
      raw.push(f);
      section = 'intent';
      continue;
    }
    if (h2) {
      const t = norm(h2[1].trim());
      section = SEC_CASES.test(t) ? 'cases' : SEC_ALWAYS.test(t) ? 'always' : 'intent';
      continue;
    }
    if (!f) {
      if (line.trim()) throw new Error('the spec must start with "# <feature name>"');
      continue;
    }
    if (section === 'cases' && line.trim().startsWith('|')) {
      const cells = line.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim());
      if (cells.every((c) => /^:?-{2,}:?$/.test(c))) continue; // separator row
      if (!f.header) f.header = cells;
      else f.rows.push(cells);
      continue;
    }
    const bullet = /^[-*]\s+(.+)/.exec(line.trim());
    if (section === 'always' && bullet) { f.always.push(bullet[1].trim()); continue; }
    if (section === 'intent' && line.trim()) f.intent.push(line.trim());
  }

  if (!raw.length) throw new Error('no feature found (use "# <name>")');
  return { features: raw.map(build) };
}

function build(f) {
  if (!f.header || !f.rows.length) {
    throw new Error(`feature "${f.title}": needs a "## Cases" section with a table (input columns + result)`);
  }
  if (f.header.length < 2) {
    throw new Error(`feature "${f.title}": the table needs at least 1 input column and 1 result column`);
  }
  const colIds = f.header.map(toIdent);
  const nIn = colIds.length - 1;

  const rows = f.rows.map((cells, ri) => {
    if (cells.length !== colIds.length) {
      throw new Error(`feature "${f.title}": table row ${ri + 1} has ${cells.length} columns, expected ${colIds.length}`);
    }
    return cells.map(parseVal);
  });

  const colTypes = colIds.map((_, ci) => typeof rows[0][ci]);
  rows.forEach((row, ri) => row.forEach((v, ci) => {
    if (typeof v !== colTypes[ci]) {
      throw new Error(`feature "${f.title}": row ${ri + 1}, column "${f.header[ci]}": expected ${colTypes[ci]}, got ${typeof v} (${JSON.stringify(v)})`);
    }
  }));

  const entryName = toCamel(f.title);
  const entry = {
    name: entryName,
    params: colIds.slice(0, nIn).map((name, i) => ({ name, type: colTypes[i] })),
    ret: colTypes[nIn],
  };

  return {
    name: f.title,
    intent: f.intent.join('\n'),
    entries: [entry],
    examples: rows.map((row) => ({ entry: entryName, args: row.slice(0, nIn), expected: row[nIn] })),
    always: f.always,
    // Without an approved translation, "Always" clauses show up as NOT VERIFIED — they never silently disappear.
    checks: f.always.map((nl) => ({
      kind: 'invariant',
      name: nl,
      unsupported: 'natural-language clause with no approved translation — run: pacto translate <spec.md>',
    })),
  };
}

// Attaches the translations from props.json. Every expression the AI proposes is
// validated MECHANICALLY here (syntax + scope) before it enters the gate.
export function attachProps(spec, props) {
  if (!Array.isArray(props)) throw new Error('invalid props.json: expected an array');
  const f = spec.features[0];
  const entry = f.entries[0];
  const paramNames = new Set(entry.params.map((p) => p.name));
  const checks = [];

  for (const item of props) {
    if (!item || typeof item.nl !== 'string' || typeof item.ensure !== 'string') {
      throw new Error('invalid props.json: every item needs "nl" and "ensure"');
    }
    const ast = parseExprString(item.ensure);
    for (const id of identsOf(ast)) {
      if (id !== 'result' && !paramNames.has(id)) throw new Error(`translation of "${item.nl}": unknown identifier '${id}'`);
    }
    const foralls = Object.entries(item.forall || {}).map(([name, range]) => {
      if (!paramNames.has(name)) throw new Error(`translation of "${item.nl}": forall '${name}' is not a table parameter`);
      if (!Array.isArray(range) || range.length !== 2 || !(range[0] < range[1])) {
        throw new Error(`translation of "${item.nl}": forall '${name}' needs [min, max] with min < max`);
      }
      return { name, lo: range[0], hi: range[1] };
    });
    const givens = [];
    if (item.given) {
      const g = parseExprString(item.given);
      for (const id of identsOf(g)) {
        if (id === 'result' || !paramNames.has(id)) throw new Error(`translation of "${item.nl}": invalid given ('${id}')`);
      }
      givens.push(g);
    }
    checks.push({ kind: 'invariant', name: item.nl, foralls, givens, ensures: [ast], translated: true });
  }
  f.checks = checks;
}
