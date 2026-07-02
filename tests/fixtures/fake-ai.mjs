#!/usr/bin/env node
// Canned AI backend for Pacto tests (module F fixture).
// Reads the whole prompt on stdin, keys on PACTO-MARK markers, prints a canned
// reply. Set FAKE_AI_LOG to a file path to record which reply was chosen
// (one tag per line, appended) — tests use it to count AI calls.

import { appendFileSync } from 'node:fs';

const chunks = [];
for await (const chunk of process.stdin) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
const prompt = Buffer.concat(chunks).toString('utf8');
const has = (marker) => prompt.includes(marker);

function reply(tag, text) {
  if (process.env.FAKE_AI_LOG) appendFileSync(process.env.FAKE_AI_LOG, tag + '\n');
  process.stdout.write(text);
  process.exit(0);
}

const F = '```';

// A props module that passes mechanical validation for the tiny counter
// contract used in tests (Always: "the counter is never negative"; Flow stage "bump").
const VALID_PROPS = [
  F + 'js',
  '// canned by fake-ai',
  'export const invariants = [',
  '  {',
  "    clause: 'the counter is never negative',",
  "    source: 'state.counter >= 0',",
  '    create: (ctx) => (view) =>',
  "      view.state.counter >= 0 ? null : { detail: 'counter is ' + view.state.counter }",
  '  }',
  '];',
  'export const stageChecks = {',
  "  'bump': {",
  "    source: 'stage output n equals the observed counter',",
  '    check: (output, ctx) =>',
  '      output && output.n === ctx.state.counter',
  '        ? null',
  "        : { should: 'output.n equals state.counter', produced: JSON.stringify(output) }",
  '  }',
  '};',
  F,
].join('\n');

// Fails validation: the clause matches no Always entry of the contract.
const INVALID_PROPS = [
  F + 'js',
  'export const invariants = [',
  '  {',
  "    clause: 'a clause that does not exist in the contract',",
  "    source: 'nonsense',",
  '    create: (ctx) => (view) => null',
  '  }',
  '];',
  'export const stageChecks = {};',
  F,
].join('\n');

const buildSrc = (version) => [
  F + 'js',
  `// canned build attempt ${version}`,
  `export const VERSION = ${version};`,
  `export function createSystem() { return { version: ${version} }; }`,
  F,
].join('\n');

// Contract draft for identify fn-mode: one correct row (add(2,3)=5), one
// wrong row (add(2,2) is 4, not 5 — must become unconfirmed), one row with
// a trailing comma in a cell ("4," — real Claude does this; must still confirm)
// and one row with both arguments collapsed into a single cell ("6, 3" — real
// Claude does this too; arity-aware resplit must confirm it).
const IDENTIFY_DRAFT = [
  F + 'markdown',
  '# System: TinyMath',
  '',
  'Adds two numbers.',
  '',
  '## Vocabulary',
  '',
  '- a **sum** is the result of adding two numbers',
  '',
  '## When the user adds two numbers',
  '',
  '- returns the arithmetic sum of both arguments',
  '',
  '## Cases: add',
  '',
  '| a | b | result |',
  '|---|---|--------|',
  '| 2 | 3 | 5 |',
  '| 2 | 2 | 5 |',
  '| 4, | 1 | 5 |',
  '| 6, 3 | 9 |',
  F,
].join('\n');

if (has('PACTO-MARK: PROPS-RETRY')) reply('PROPS-RETRY', VALID_PROPS);
if (has('PACTO-MARK: PROPS-REQUEST') && has('PropsRetry')) reply('PROPS-BAD', INVALID_PROPS);
if (has('PACTO-MARK: PROPS-REQUEST')) reply('PROPS-OK', VALID_PROPS);
if (has('PACTO-MARK: BUILD-RETRY')) reply('BUILD-RETRY', buildSrc(2));
if (has('PACTO-MARK: BUILD-REQUEST')) reply('BUILD-1', buildSrc(1));
if (has('PACTO-MARK: IDENTIFY-REQUEST')) reply('IDENTIFY', IDENTIFY_DRAFT);
if (has('PACTO-MARK: ECHO-TEST')) reply('ECHO', F + 'txt\nhello from fake\n' + F);

process.stderr.write('fake-ai: no known PACTO-MARK marker in the prompt\n');
process.exit(1);
