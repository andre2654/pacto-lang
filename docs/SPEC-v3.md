# Pacto v3 — Engine Specification (FROZEN — build against this exactly)

This document is the single source of truth for the v3 engine. Multiple agents
build modules in parallel against these interfaces. If you believe the spec is
wrong, note it in your structured output under `deviations` — do NOT silently
change an interface.

Repo root: `/Users/saraiva/Documents/Andromeda/pacto`
Runtime: Node >= 18, plain ESM JavaScript (`.js`/`.mjs`), **zero npm dependencies**, no TypeScript syntax.
Tests: `node:test` via `node --test tests/<file>`. Comments and identifiers in English.
Existing v1 code (`src/parser.js`, `src/testgen.js`, `src/report.js`, `src/codegen.js`) and v2 leftovers
(`src/mdspec.js`, `src/translate.js`) must NOT be modified or wired — they stay as-is.
Reference documents: `LANGUAGE.md` (language semantics) and `examples/order-bot.report.md`
(the APPROVED report mockup — the v3 report must match its structure and tone).

## 1. File ownership (hard boundaries)

| Module | Owner writes ONLY these files |
|---|---|
| A `parser` | `src/contract.js`, `tests/contract.test.mjs`, `tests/fixtures/sample-contract.md` |
| B `runner` | `src/scenario.js`, `tests/scenario.test.mjs`, `tests/fixtures/stub-adapter.mjs`, `tests/fixtures/stub-props.mjs` |
| C `explorer` | `src/explorer.js`, `tests/explorer.test.mjs` (may reuse B's stub fixtures read-only; if they don't exist yet, create `tests/fixtures/stub-adapter-x.mjs`) |
| D `report` | `src/report3.js`, `tests/report3.test.mjs`, `tests/fixtures/sample-result.json` |
| E `demo` | everything under `examples/order-bot/` (`contract.md`, `menu.mjs`, `system.mjs`, `system-buggy.mjs`, `adapter.mjs`, `props.mjs`, `README.md`) |
| F `ai-verbs` | `src/ai.js`, `src/identify.js`, `src/build3.js`, `src/translate3.js`, `tests/ai.test.mjs`, `tests/fixtures/fake-ai.mjs` |
| Integrator | `bin/pacto.js`, `package.json`, `README.md`, and may touch ANY file to fix integration bugs |

Shared util `src/util3.js` already exists (written by the orchestrator) — import from it, never rewrite it.

## 2. The contract language (input format)

Markdown. 9 reserved words appear only in headings/step starts: `system`,
`vocabulary`, `flow`, `when`, `given`, `scenario`, `cases`, `always`, `human`.
The symbol `->` marks a mechanically checkable observation. Everything else is
free prose. Headings are case-insensitive on the reserved word.

Structure:

```markdown
# System: <name>
<free prose = intent>

## Vocabulary
- <bullet>            (free prose, collected verbatim)

## Flow: <flow name>
1. <stage name> -> <produces, free prose>
2. ...

## When <action phrase>
- <rule bullet>       (free prose, collected verbatim)

## Scenario: <scenario name>
- given <setup text>                       (optional -> observations)
- <actor>: "<message>" -> <observations>   (a trailing parenthetical after the quote is allowed and ignored)

## Cases            (optional; or "## Cases: <functionName>")
| <in1> | ... | <out> |
|-------|-----|-------|
| ...   | ... | ...   |

## Always
- <clause>
- <clause> *(<reason>)*        ← trailing *( ... )* marks it UNCHECKED with that reason

## Human
- <bullet>
```

### Observation grammar (the text after `->`)

Split the observation string on `·` or `;`. Each segment, after trimming:

1. `<key> mentions "<text>"` → kind `mentions` (case-insensitive substring)
2. `<key> unchanged` → kind `unchanged` (equals the value captured immediately before this step)
3. `<key> still: <value>` → kind `equals` (sugar; "still" is dropped)
4. `<key>: <value>` → kind `equals`
5. anything else → kind `note` (NOT mechanically checkable; reported as unchecked — never dropped)

Value parsing: `"quoted"` → string; `/^-?\d+(\.\d+)?$/` → number; `true|false` → boolean;
otherwise bare string. Keys are normalized with `normText` from `src/util3.js`.
String comparison at check time: `normText(a) === normText(b)`. Numbers: `eqNum` (1e-9 relative tolerance).

### AST (exact output of `parseContract(source)` in `src/contract.js`)

```js
{
  system: string,
  intent: string,                       // prose under the title, joined with \n
  vocabulary: string[],
  flows: [{ name: string, stages: [{ index: number, name: string, produces: string }] }],
  whens: [{ action: string, rules: string[] }],
  scenarios: [{ name: string, steps: Step[] }],
  cases: [{ fn: string|null, header: string[], rows: string[][] }],
  always: [{ text: string, unchecked: boolean, uncheckedReason: string|null }],
  human: string[],
}
// Step = { kind: 'given'|'message', text: string,   // original line without leading "- " and without "-> ..."
//          actor: string|null, message: string|null, // for kind 'message'
//          observations: Obs[] }
// Obs  = { kind: 'equals'|'mentions'|'unchanged'|'note',
//          key: string|null, value?: number|string|boolean, text?: string,
//          src: string }                             // original segment text
```

Step classification: if the left side (before `->`) matches `^(.+?):\s*"(.*)"\s*(\(.*\))?$`
→ kind `message` with actor/message. If it starts with `given ` → kind `given`.
Otherwise → kind `given` (free setup text). Errors must carry line numbers and be
clear (`[line 12] ...`). Malformed input throws — never returns a partial AST silently.

## 3. Adapter interface (`adapter.mjs`, written by humans/generated once — deterministic code)

```js
export async function create(opts)        // opts = { systemPath?: string } → fresh system instance `sys`
export async function setup(sys, text)    // execute a 'given' line; MUST throw new Error(`unknown setup: ${text}`) if unmatched
export async function act(sys, step)      // step = { actor, message, text }; perform the action
export const observers = { /* key (lowercase) → (sys) => value, may be async */ }
export function trace(sys)                // → [{ stage: string, output: any }] for the LAST action; [] if none
export const explorer = { actions: [{ name: string, gen: (rng) => ({ actor, message, text }) }] }
export const provenance = { /* optional: stage name → source file path */ }
```

## 4. Props interface (`<contract>.props.mjs` — AI-translated, human-audited, cached in repo)

```js
export const invariants = [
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
}
```

## 5. Scenario runner (`src/scenario.js`)

```js
export async function runScenarios({ ast, adapter, props, systemPath })
  → { scenarios: ScenarioResult[] }
```

Semantics per scenario:
1. `sys = await adapter.create({ systemPath })`.
2. For each step, snapshot all observers BEFORE (for `unchanged`), execute
   (`given` → `adapter.setup`, `message` → `adapter.act`), snapshot AFTER.
3. Evaluate observations: `equals`/`mentions`/`unchanged` per §2; `note` → status `unchecked`.
   Missing observer key → status `unchecked` with note `no observer named "<key>"` (do NOT crash, do NOT fail).
4. If any observation FAILS: capture `adapter.trace(sys)`, walk the trace in order
   running `props.stageChecks` for each stage name (exact match after normText):
   - stages before the first violation → `ok` (or `unchecked` if no check exists for them)
   - first stage whose check returns a violation → `violated` (this is WHERE)
   - all stages after it → `tainted` (not judged)
   - if NO stage check is violated → `blame.where = null` (report will say location unknown, honestly)
5. A failed step stops the scenario; remaining steps get status `skipped`.
6. Exceptions thrown by adapter/system during a step → the step FAILS with the error message
   as evidence (not a crash of the runner).

```js
// ScenarioResult
{ name, status: 'pass'|'fail',
  steps: [{ text, kind, status: 'pass'|'fail'|'skipped',
            observations: [{ src, kind, status: 'pass'|'fail'|'unchecked', expected?, actual?, note? }],
            blame?: { flow: string,
                      stages: [{ stage, status: 'ok'|'violated'|'tainted'|'unchecked', should?, produced?, output? }],
                      where: string|null, code: string|null } }] }
```

`blame.code` comes from `adapter.provenance[where]` if present, else null.

## 6. Model explorer (`src/explorer.js`)

```js
export async function explore({ ast, adapter, props, systemPath, seed = 0xC0FFEE, sequences = 300, maxLen = 12 })
  → { sequences, totalActions, invariants: InvariantResult[] }
```

Semantics:
- RNG: `mulberry32(seed)` from `src/util3.js`. All randomness flows from it → same seed = same run, byte for byte.
- Invariants come from `props.invariants`. Contract `always` entries with `unchecked: true`
  OR without a matching props entry (by exact clause text) → `InvariantResult` with status
  `unchecked` and the reason (`marked not checkable: <reason>` / `no translation — run: pacto translate`).
- Per sequence: fresh `sys`, fresh invariant instances (`create()`), then `len = 1 + floor(rng()*maxLen)`
  steps; each step: pick a random `explorer.actions` entry, `step = gen(rng)`, `await adapter.act(sys, step)`,
  snapshot observers → `view`, run every invariant fn. First violation → record `{ steps so far, view, detail }`, abort sequence.
- After the sweep, SHRINK each first-failing sequence: greedily try removing one step at a time
  (re-running from a fresh sys each candidate), keep removals that still violate, iterate to fixpoint (cap 200 replays).
- Re-run the minimized sequence once more capturing `adapter.trace` on the failing step and run
  stage checks (same blame algorithm as §5) → attach `blame` to the counterexample.
- Counterexamples get sequential ids `1..n` for `pacto replay`.

```js
// InvariantResult
{ clause, source: string|null, status: 'pass'|'fail'|'unchecked',
  sequencesRun: number, note?: string,
  counterexample?: { id: number, steps: [{ actor, message, text }], detail: string,
                     blame?: <same shape as §5> } }
```

## 7. Result JSON (the contract between runner/explorer and report/replay)

```js
{
  meta: { contract, systemPath, adapterPath, propsPath: string|null, seed, sequences, timestamp },
  scenarios: ScenarioResult[],
  exploration: { sequences, totalActions, invariants: InvariantResult[] } | null,
  unchecked: string[],      // aggregated honest list (notes, missing observers, untranslated clauses…)
  human: string[],          // straight from the contract
  verdict: { status: 'approved'|'approved-with-warnings'|'rejected',
             failed: number, checked: number, rootCauses: string[] }  // rootCauses = distinct blame.where values (nulls excluded)
}
```

## 8. Report renderer (`src/report3.js`)

```js
export function renderReport(result) → { text: string, md: string, verdict: string }
```

Must mirror the structure of `examples/order-bot.report.md` (the approved mockup):
header block (contract/system/adapter/run+seed), `SCENARIOS` section (✅/❌ per scenario;
failing scenario expands into the stage-by-stage flow block with `← THE ERROR IS HERE`,
received/should/produced, tainted stages marked `— tainted (not judged)`, then
`WHERE:`/`WHAT:`/`CODE:` lines), `MODEL EXPLORATION` section (per invariant: samples, and
`AI translation (audit me): <source>` under every translated invariant; failures show the
minimized counterexample steps + `reproduce: pacto replay <report> <id>`),
`UNCHECKED` section (⚠️, explicit, never silent), `HUMAN` section, `VERDICT` (aggregating
root causes: "N of M checkable clauses failed, K root cause(s)"). Where blame is null:
print `WHERE : unknown — all stage checks passed; consider adding stage checks`.

## 9. CLI (`bin/pacto.js`, Integrator only)

```
pacto demo                                                  # no AI needed, deterministic
pacto verify   <contract.md> --adapter <p> --system <p> [--props <p>] [--seed n] [--sequences n]
pacto replay   <report.json> <counterexampleId>
pacto translate <contract.md> --adapter <p> --system <p>    # AI → <contract>.props.mjs
pacto build    <contract.md> --adapter <p> --out <system.mjs> [--iters 3]
pacto identify <module.mjs> --out <contract.md> [--adapter <p> --system <p>]
```

- `verify` prints the report, writes `<contract>.report.md` and `<contract>.report.json`.
  Exit codes: 0 approved (warnings ok), 1 rejected, 2 usage/config error, 3 AI backend error.
- Props auto-discovery: `<contract>.props.mjs` next to the contract if `--props` omitted; if absent,
  invariants run as `unchecked` (honest degradation, still exit per scenarios).
- `demo`: runs verify on `examples/order-bot/contract.md` with `system-buggy.mjs` (expect REJECTED,
  WHERE = "validate against the menu"), then with `system.mjs` (expect APPROVED). Narrates both.
  Exits 0 iff buggy is rejected AND fixed is approved.
- `replay`: loads the report JSON, re-runs the stored counterexample steps verbosely (per-step
  observer snapshots), reproducing the violation.
- Legacy: the v1 commands (`parse|gen|verify|compile` on `.pacto` files) must keep working exactly
  as before (dispatch on subcommand + file extension).

## 10. AI verbs (module F)

`src/ai.js`: `export async function callAI(prompt) → string`. Backend command:
`process.env.PACTO_AI_CMD || 'claude -p --output-format text'` — spawn, prompt on stdin,
5 min timeout, throw with a clear message on failure. Also export `stripFences(s)`.
Tests use `PACTO_AI_CMD='node tests/fixtures/fake-ai.mjs'` (a script that reads stdin and
returns canned output keyed on a marker found in the prompt).

`src/translate3.js`: build prompt from contract (Always + Flow + observer keys + the props
interface §4 verbatim), call AI, write `<contract>.props.mjs`. VALIDATE mechanically before
accepting: dynamic-import the generated file, check shapes (§4), check every `clause` matches a
contract Always clause, smoke-run: create sys, run a 2-action sequence, ensure checks execute
without throwing. On validation failure: retry once with the error appended, then fail exit 3.

`src/build3.js`: prompt = contract source + adapter source ("your generated module must satisfy
the system interface this adapter imports") + on retries the failed clauses from the report JSON.
Loop: generate → write `--out` → run verify programmatically → approved? done : feed failures, max `--iters`.

`src/identify.js`: fn-mode (no adapter): import target module, collect exported functions,
prompt AI with the source to draft a v3 contract (intent, vocabulary, When rules, and `## Cases: <fn>`
tables). SELF-VALIDATE: execute every Cases row against the real function; rows that pass stay;
rows that fail become `<!-- unconfirmed: expected X, got Y -->` comments. System-mode (with
--adapter/--system): AI drafts Scenarios too; run them with the runner; scenarios that pass get
kept, failing ones annotated `<!-- unconfirmed -->`. Print a confirmed/unconfirmed summary.

## 11. The demo (module E) — canonical content

Menu (`menu.mjs`): X-Burger 25.00, X-Bacon 29.00, Coke 8.00, Fries 12.00 (export const MENU = {name → price}).

`system.mjs` (fixed) exports `createBot() → bot` with:
- `bot.send(text) → reply string` — deterministic keyword NLU (NO LLM): parse quantities
  ("2", "a"/"an"/"one" → 1) + menu item names (case/plural tolerant); "that's all" → confirm;
  "paid" → pay; "cancel" → cancel.
- `bot.state() → { status, items: [{name, price, qty}], total }`
- `bot.lastTrace() → [{stage, output}]` with EXACTLY these stage names:
  `understand the message`, `validate against the menu`, `update the order`, `reply`.
  validate output: `{ approved: true, item, price }` or `{ refused: true, item, suggestion }`.
- Rules: add only while `building`; unknown item → refuse + suggest closest menu item (simple
  string-similarity); confirm needs ≥1 item; pay needs `confirmed`; cancel works in
  building/confirmed, on `paid` → status unchanged, reply mentions "human attendant".

`system-buggy.mjs`: identical EXCEPT the validate stage approves unknown items with an invented
price of 24.00 (the planted bug — `validate` returns `{approved: true, item: 'x-salad', price: 24}`).

`adapter.mjs`: implements §3. `create({systemPath})` dynamic-imports the system module
(default `./system.mjs`). Observers: `status`, `total`, `items` (formatted `"2x X-Burger + 1x Coke"`),
`reply` (last reply text). `setup` handles `a paid order of <amount>` (build items summing to it:
2× X-Burger + 1× Coke = 58.00; throw on other amounts/texts). Explorer actions: add random menu item
(qty 1–3), add unknown item ("one x-salad"), confirm, pay, cancel. `provenance`: each stage → the system file.

`contract.md`: EXACTLY this content (already grammar-conformant — do not change semantics):

```markdown
# System: Order bot — Ney Lanches

A WhatsApp bot that takes food orders from the menu.
This document is the source of truth: the code is derived from it.

## Vocabulary

- An **order** has: items, total, status (building | confirmed | paid | cancelled)
- An **item** has: menu name, price, quantity
- The **menu** is the only source of prices — the bot never invents a price.

## Flow: customer sends a message

1. understand the message -> the intent, e.g. add_item("x-burger", 2)
2. validate against the menu -> item approved with menu price, or refusal with closest suggestion
3. update the order -> items and total recalculated
4. reply -> message quoting the new total

## When the customer adds an item

- only works while the order is building
- the item must exist on the menu; otherwise the order does not change and the bot suggests the closest match
- the total grows by price × quantity

## When the customer confirms the order

- only works with at least 1 item
- status becomes confirmed and the bot replies with a summary and the total

## When the customer pays

- only works with status confirmed
- status becomes paid

## When the customer cancels

- works while building or confirmed
- a paid order cannot be cancelled: status stays paid and the bot directs them to a human attendant

## Scenario: happy path

- customer: "2 x-burgers and a coke" -> items: 2x X-Burger + 1x Coke · total: 58.00 · status: building
- customer: "that's all" -> status: confirmed · reply mentions "58.00"
- customer: "paid" -> status: paid

## Scenario: cancel after paying

- given a paid order of 58.00
- customer: "cancel it" -> status still: paid · reply mentions "attendant"

## Scenario: item not on the menu

- customer: "one x-salad" -> total unchanged · reply mentions "X-Burger"

## Always

- the total is always the exact sum of the items (menu price × quantity)
- a paid order never changes its value or items
- every bot reply only quotes prices that exist on the menu or the current order total
- the bot replies within 5 seconds *(not checkable by the gate — measure in production)*

## Human

- warmth and tone of the messages
- promotions and exceptions agreed at the counter
```

`props.mjs` (pre-generated so the demo needs no AI; header comment: "AI-translated — audit me;
regenerate with: pacto translate"):
- invariant 1: total equals sum(price×qty) from state.
- invariant 2 (stateful): once status == paid, snapshot {total, items}; any later view where they
  differ → violation.
- invariant 3: extract all `\d+\.\d{2}` numbers from the last reply; each must be a menu price OR
  equal the current total → else violation. (With the buggy system: "add menu item, then add
  x-salad" violates it — the invented 24.00 is neither. Alone, "add x-salad" does NOT violate it
  since 24.00 becomes the total — the explorer must find the 2-step sequence.)
- stageChecks for `validate against the menu` (approved item must be on the menu at the menu price;
  refusal must carry a suggestion) and `update the order` (total == sum of items).

Expected demo outcome (acceptance test for the whole build):
- buggy: scenario "item not on the menu" FAILS with `WHERE : validate against the menu`
  (+ tainted stages 3–4), invariant 3 FAILS in exploration with a minimized 2-step counterexample,
  verdict REJECTED with 1 root cause. Everything else passes.
- fixed: everything passes except the two honest UNCHECKED entries (5-seconds clause; any `note`
  observations). Verdict APPROVED.

## 12. Conventions

- Every module throws `Error` with actionable messages; the CLI catches and prints `pacto: <msg>`.
- No `console.log` inside `src/` modules (return data; only bin and report print).
- Keep modules single-purpose; target < 350 lines each.
- Test fixtures must not import from `examples/` (keep modules independently testable).
