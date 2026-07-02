// Lexer + parser for the Pacto language.
// This is the DETERMINISTIC half of the compiler: no AI involved.

const KEYWORDS = new Set([
  'feature', 'entry', 'rule', 'given', 'ensure', 'example', 'invariant',
  'forall', 'in', 'and', 'or', 'not', 'true', 'false', 'result',
]);

function err(line, msg) {
  return new Error(`[line ${line}] ${msg}`);
}

export function lex(src) {
  const toks = [];
  let i = 0, line = 1;
  const push = (type, value) => toks.push({ type, value, line });
  while (i < src.length) {
    const c = src[i];
    if (c === '\n') { line++; i++; continue; }
    if (c === ' ' || c === '\t' || c === '\r') { i++; continue; }
    if (c === '#') { while (i < src.length && src[i] !== '\n') i++; continue; }
    if (c === '"') {
      let j = i + 1, s = '';
      while (j < src.length && src[j] !== '"') { s += src[j]; j++; }
      if (j >= src.length) throw err(line, 'unterminated string');
      push('string', s); i = j + 1; continue;
    }
    const num = /^[0-9]+(\.[0-9]+)?/.exec(src.slice(i));
    if (num) { push('number', parseFloat(num[0])); i += num[0].length; continue; }
    const id = /^[A-Za-z_][A-Za-z0-9_]*/.exec(src.slice(i));
    if (id) { push(KEYWORDS.has(id[0]) ? id[0] : 'ident', id[0]); i += id[0].length; continue; }
    const two = src.slice(i, i + 2);
    if (['->', '..', '==', '!=', '<=', '>=', '&&', '||'].includes(two)) { push(two, two); i += 2; continue; }
    if ('{}(),:<>+-*/%!'.includes(c)) { push(c, c); i++; continue; }
    throw err(line, `unexpected character: ${JSON.stringify(c)}`);
  }
  push('eof', null);
  return toks;
}

class P {
  constructor(toks) { this.toks = toks; this.pos = 0; }
  peek() { return this.toks[this.pos]; }
  next() { return this.toks[this.pos++]; }
  at(type) { return this.peek().type === type; }
  expect(type, what) {
    const t = this.next();
    if (t.type !== type) throw err(t.line, `expected ${what || `'${type}'`}, got '${t.value ?? t.type}'`);
    return t;
  }
}

export function parse(src) {
  const p = new P(lex(src));
  const features = [];
  while (!p.at('eof')) features.push(parseFeature(p));
  if (!features.length) throw new Error('empty spec: no feature declared');
  for (const f of features) resolve(f);
  return { features };
}

function parseFeature(p) {
  const kw = p.expect('feature');
  const name = p.expect('ident', 'feature name').value;
  p.expect('{');
  const f = { name, line: kw.line, entries: [], checks: [], examples: [] };
  while (!p.at('}')) {
    const t = p.peek();
    if (t.type === 'entry') parseEntry(p, f);
    else if (t.type === 'rule' || t.type === 'invariant') f.checks.push(parseCheck(p, t.type));
    else if (t.type === 'example') f.examples.push(parseExample(p));
    else throw err(t.line, `unexpected item inside feature: '${t.value ?? t.type}'`);
  }
  p.expect('}');
  return f;
}

function parseEntry(p, f) {
  p.expect('entry');
  const name = p.expect('ident', 'function name').value;
  p.expect('(');
  const params = [];
  if (!p.at(')')) {
    while (true) {
      const pn = p.expect('ident', 'parameter name');
      p.expect(':');
      const pt = p.expect('ident', 'type');
      if (!['number', 'string', 'boolean'].includes(pt.value)) {
        throw err(pt.line, `unknown type: '${pt.value}' (use number, string or boolean)`);
      }
      params.push({ name: pn.value, type: pt.value });
      if (p.at(',')) { p.next(); continue; }
      break;
    }
  }
  p.expect(')');
  p.expect('->');
  const ret = p.expect('ident', 'return type').value;
  f.entries.push({ name, params, ret });
}

function parseCheck(p, kind) {
  p.expect(kind);
  const nameTok = p.expect('string', `${kind} name in quotes`);
  p.expect('{');
  const foralls = [], givens = [], ensures = [];
  while (!p.at('}')) {
    const t = p.peek();
    if (t.type === 'forall') {
      p.next();
      const v = p.expect('ident', 'forall variable').value;
      p.expect('in');
      const lo = parseSignedNumber(p);
      p.expect('..');
      const hi = parseSignedNumber(p);
      foralls.push({ name: v, lo, hi });
    } else if (t.type === 'given') {
      p.next(); givens.push(parseExpr(p));
    } else if (t.type === 'ensure') {
      p.next(); ensures.push(parseExpr(p));
    } else {
      throw err(t.line, `expected forall/given/ensure, got '${t.value ?? t.type}'`);
    }
  }
  p.expect('}');
  if (!ensures.length) throw err(nameTok.line, `${kind} "${nameTok.value}" needs at least one 'ensure'`);
  return { kind, name: nameTok.value, line: nameTok.line, foralls, givens, ensures };
}

function parseExample(p) {
  const kw = p.expect('example');
  const entry = p.expect('ident', 'function name').value;
  p.expect('(');
  const args = [];
  if (!p.at(')')) {
    while (true) {
      args.push(parseLiteral(p));
      if (p.at(',')) { p.next(); continue; }
      break;
    }
  }
  p.expect(')');
  p.expect('->');
  const expected = parseLiteral(p);
  return { entry, args, expected, line: kw.line };
}

function parseLiteral(p) {
  const t = p.peek();
  if (t.type === 'number') { p.next(); return t.value; }
  if (t.type === '-') { p.next(); return -p.expect('number', 'number').value; }
  if (t.type === 'string') { p.next(); return t.value; }
  if (t.type === 'true') { p.next(); return true; }
  if (t.type === 'false') { p.next(); return false; }
  throw err(t.line, `invalid literal: '${t.value ?? t.type}'`);
}

function parseSignedNumber(p) {
  let neg = false;
  if (p.at('-')) { p.next(); neg = true; }
  const t = p.expect('number', 'number');
  return neg ? -t.value : t.value;
}

// ---- expressions (precedence: or < and < comparison < additive < multiplicative < unary) ----

function parseExpr(p) { return parseOr(p); }
function parseOr(p) {
  let l = parseAnd(p);
  while (p.at('or') || p.at('||')) { p.next(); l = { t: 'bin', op: 'or', l, r: parseAnd(p) }; }
  return l;
}
function parseAnd(p) {
  let l = parseCmp(p);
  while (p.at('and') || p.at('&&')) { p.next(); l = { t: 'bin', op: 'and', l, r: parseCmp(p) }; }
  return l;
}
function parseCmp(p) {
  let l = parseAdd(p);
  const ops = ['==', '!=', '<=', '>=', '<', '>'];
  if (ops.includes(p.peek().type)) {
    const op = p.next().type;
    l = { t: 'bin', op, l, r: parseAdd(p) };
  }
  return l;
}
function parseAdd(p) {
  let l = parseMul(p);
  while (p.at('+') || p.at('-')) { const op = p.next().type; l = { t: 'bin', op, l, r: parseMul(p) }; }
  return l;
}
function parseMul(p) {
  let l = parseUnary(p);
  while (p.at('*') || p.at('/') || p.at('%')) { const op = p.next().type; l = { t: 'bin', op, l, r: parseUnary(p) }; }
  return l;
}
function parseUnary(p) {
  if (p.at('not') || p.at('!')) { p.next(); return { t: 'un', op: 'not', e: parseUnary(p) }; }
  if (p.at('-')) { p.next(); return { t: 'un', op: '-', e: parseUnary(p) }; }
  return parsePrimary(p);
}
function parsePrimary(p) {
  const t = p.peek();
  if (t.type === 'number') { p.next(); return { t: 'num', v: t.value }; }
  if (t.type === 'string') { p.next(); return { t: 'str', v: t.value }; }
  if (t.type === 'true' || t.type === 'false') { p.next(); return { t: 'bool', v: t.type === 'true' }; }
  if (t.type === 'result') { p.next(); return { t: 'ident', name: 'result' }; }
  if (t.type === 'ident') { p.next(); return { t: 'ident', name: t.value }; }
  if (t.type === '(') { p.next(); const e = parseExpr(p); p.expect(')'); return e; }
  throw err(t.line, `invalid expression near '${t.value ?? t.type}'`);
}

// Parses a standalone expression (used to validate translations proposed by the AI).
export function parseExprString(s) {
  const p = new P(lex(s));
  const e = parseExpr(p);
  if (!p.at('eof')) throw new Error(`invalid expression: leftover '${p.peek().value ?? p.peek().type}' in "${s}"`);
  return e;
}

// ---- resolution: validates the spec against itself ----

export function* identsOf(n) {
  yield* idents(n);
}

function* idents(n) {
  if (!n) return;
  if (n.t === 'ident') yield n.name;
  if (n.t === 'bin') { yield* idents(n.l); yield* idents(n.r); }
  if (n.t === 'un') yield* idents(n.e);
}

function resolve(f) {
  if (!f.entries.length) throw new Error(`feature ${f.name}: must declare an 'entry'`);
  if (f.entries.length > 1) throw new Error(`feature ${f.name}: the MVP supports only one entry per feature`);
  const entry = f.entries[0];
  const paramNames = new Set(entry.params.map((p) => p.name));

  for (const ex of f.examples) {
    if (ex.entry !== entry.name) throw err(ex.line, `example calls '${ex.entry}', but the feature's entry is '${entry.name}'`);
    if (ex.args.length !== entry.params.length) throw err(ex.line, `${entry.name} expects ${entry.params.length} argument(s), example passed ${ex.args.length}`);
    ex.args.forEach((a, i) => {
      const want = entry.params[i].type;
      if (typeof a !== want) throw err(ex.line, `argument ${i + 1} of ${entry.name} should be ${want}, got ${typeof a}`);
    });
    if (typeof ex.expected !== entry.ret) throw err(ex.line, `expected result should be ${entry.ret}, got ${typeof ex.expected}`);
  }

  for (const c of f.checks) {
    for (const fa of c.foralls) {
      const pp = entry.params.find((p) => p.name === fa.name);
      if (!pp) throw err(c.line, `forall '${fa.name}' is not a parameter of entry ${entry.name}`);
      if (pp.type !== 'number') throw err(c.line, `forall only supports number parameters ('${fa.name}' is ${pp.type})`);
      if (fa.lo >= fa.hi) throw err(c.line, `forall '${fa.name}': lower bound must be less than the upper bound`);
    }
    for (const g of c.givens) {
      for (const id of idents(g)) {
        if (id === 'result') throw err(c.line, `'result' cannot appear in given (only in ensure)`);
        if (!paramNames.has(id)) throw err(c.line, `unknown identifier in given: '${id}'`);
      }
    }
    for (const e of c.ensures) {
      for (const id of idents(e)) {
        if (id !== 'result' && !paramNames.has(id)) throw err(c.line, `unknown identifier in ensure: '${id}'`);
      }
    }
  }
}

// ---- expression pretty-printing (for the report) ----

export function exprToStr(n) {
  switch (n.t) {
    case 'num': return String(n.v);
    case 'str': return JSON.stringify(n.v);
    case 'bool': return String(n.v);
    case 'ident': return n.name;
    case 'un': return n.op === 'not' ? `not ${exprToStr(n.e)}` : `-${exprToStr(n.e)}`;
    case 'bin': return `${exprToStr(n.l)} ${n.op} ${exprToStr(n.r)}`;
  }
}
