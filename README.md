# Pacto

> Em português: [README.pt-BR.md](README.pt-BR.md)

**An executable spec language for the AI-codegen era.** The human writes and
approves a Markdown contract; AI compiles the contract into code; a mechanical
gate (no AI) decides whether the code honors the contract. You never trust the
AI — you trust the gate, and the gate shows its evidence: exact scenario
traces, seeded model exploration, minimized counterexamples, and stage-level
blame ("THE ERROR IS HERE"). Whatever the gate cannot check is reported as
UNCHECKED — explicit, never silent.

![Pacto verifying an AI-built order bot: the gate rejects the buggy version with stage-level blame and a minimized counterexample, then approves the fix — same seed, same verdict, every time.](https://raw.githubusercontent.com/andre2654/pacto-lang/main/marketing/demo.gif)

```
CONTRACT (.md, human-approved)
   │                    ┌────────────────────────────────┐
   ├── pacto build ────►│  AI compiles contract → system │
   ├── pacto translate ►│  AI translates Always → props  │──┐ (audit me)
   │                    └────────────────────────────────┘  │
   └── pacto verify ──► GATE (deterministic, NO AI) ◄───────┘
                          scenarios + model exploration + blame
                          verdict: APPROVED / REJECTED / UNCHECKED-marked
```

## Quickstart

```sh
npx pacto-lang demo   # watch the gate catch a planted bug — or, from a clone: node bin/pacto.js demo
npx pacto-lang init   # start your own: a contract.md + adapter.mjs that already pass the gate
```

(The npm package is `pacto-lang` — plain `pacto` was already taken. The
installed command is still `pacto`.)

No AI, no network, fixed seed. The demo verifies one contract — a WhatsApp
order bot for a burger shop — against two implementations: one with a planted
bug (the "validate against the menu" stage approves unknown items at an
invented price) and the fixed one. The gate rejects the first, localizes the
bug to the exact stage and source location, minimizes a 2-step counterexample,
and approves the second. Same seed, same verdict, every time.

## The 4 verbs

| Verb | What it does | AI? |
|---|---|---|
| `pacto verify <contract.md> --adapter a.mjs --system s.mjs` | Run the gate: execute every Scenario, explore Always invariants with random action sequences, print + save the report | no |
| `pacto translate <contract.md> --adapter a.mjs` | Translate the contract's Always clauses into mechanical checks (`<contract>.props.mjs`) — validated mechanically, cached in the repo, **audit it** | yes |
| `pacto build <contract.md> --adapter a.mjs --out s.mjs` | Compile the contract into a system module, iterating against the gate until approved | yes |
| `pacto identify <module.mjs> --out <contract.md>` | Reverse-engineer a draft contract from existing code; every claim is executed against the real code and unverified claims are annotated `<!-- unconfirmed -->` | yes |

Plus three helpers: `pacto init` (drops a starter `contract.md` +
commented `adapter.mjs` into the current directory — the pair passes the gate
out of the box, then you rewrite both for your system), `pacto demo` (above),
and `pacto replay <report.json> <id>` — re-runs a stored minimized
counterexample verbosely, with per-step observer snapshots.

`verify` writes `<contract>.report.md` and `<contract>.report.json`.
Exit codes: 0 approved (warnings ok) · 1 rejected · 2 usage error · 3 AI backend error.
The exit code plus the JSON report make `verify` a one-YAML-block PR check —
[docs/ci.md](docs/ci.md) has the GitHub Actions workflow, the report fields,
and the recipe for teams that want warnings to block the merge.
The AI backend is `claude -p` by default; override with `PACTO_AI_CMD`.
Note that `claude -p` is agentic — it has filesystem tools and will happily
read your repo for context. Usually that helps; for an honest from-scratch
`build`, sandbox it (`PACTO_AI_CMD='claude -p --output-format text --tools ""'`)
or it may find a reference implementation and paraphrase it — it did, the
first time we ran it: see [docs/build-run-log.md](docs/build-run-log.md).

## What a report looks like

Excerpt from `pacto verify` on the buggy demo system:

```
❌ item not on the menu — flow inspected stage by stage:

1. understand the message     ·  (no stage check)
2. validate against the menu  ✗  ← THE ERROR IS HERE
     received:  {"approved":true,"item":"x-salad","price":24}
     should:    refuse "x-salad" (not on the menu) and suggest the closest match
     produced:  approved "x-salad" at invented price 24.00
3. update the order           —  tainted (not judged)
4. reply                      —  tainted (not judged)

WHERE : stage "validate against the menu"
CODE  : examples/order-bot/system.mjs#validateIntent (compilation provenance)

❌ "every bot reply only quotes prices that exist on the menu…" · failed
      minimized counterexample (2 step(s)):
        1. customer: "1 coke"
        2. customer: "one x-salad"
      reproduce: pacto replay examples/order-bot/contract.report.json 1

⚠️ "the bot replies within 5 seconds" — marked not checkable: measure in production

❌ REJECTED — 2 of 6 checkable clauses failed, 1 root cause(s)
```

## The contract language

Markdown with 9 reserved words (`system`, `vocabulary`, `flow`, `when`,
`given`, `scenario`, `cases`, `always`, `human`); `->` marks a mechanically
checkable observation; everything else is free prose. See
`docs/SPEC-v3.md` for the grammar and `examples/order-bot/contract.md` for the
canonical example. The system is driven through a small hand-written adapter
(`create/setup/act`, observers, trace, explorer actions — SPEC §3).

The language is not bot-shaped: [`examples/wallet/`](examples/wallet/) puts
the same 9 words on a payments-style balance API — idempotent request ids, a
compliance freeze, the ledger as the source of truth — and the gate catches
the classic double-applied-retry bug with a minimized 2-step counterexample.

## Honest MVP limitations

- The adapter is hand-written glue — one per system. No adapter, no gate.
- Blame is only as sharp as your stage checks: no violated stage check means
  `WHERE : unknown`, honestly.
- The AI translation of Always clauses (`props.mjs`) is validated mechanically
  (shape, clause matching, smoke run) but its *meaning* still needs a human
  audit — that is why the report prints every translation under
  "AI translation (audit me)".
- Model exploration samples (default 300 seeded sequences); it finds bugs, it
  does not prove their absence. No mutation testing yet to calibrate the gate.
- Timing, tone, UI, production behavior: beyond the gate — reported UNCHECKED
  and listed under HUMAN.

## Development

```sh
npm test              # node:test suites for parser, runner, explorer, report, AI verbs
```

Zero npm dependencies; plain ESM JavaScript, Node >= 18.

Want to help? The most useful contribution is writing a contract for *your*
system and telling us where the language pinches — see
[CONTRIBUTING.md](CONTRIBUTING.md).

## Legacy: Pacto v1 (`.pacto` specs for pure functions)

The original prototype — a small DSL (`feature/entry/example/rule/invariant`)
for pure numeric functions, compiled to an executable gate — still works,
unchanged, dispatched by file extension:

```sh
node bin/pacto.js parse   examples/discount.pacto                          # validate the spec
node bin/pacto.js verify  examples/discount.pacto --impl discount.impl.mjs # gate + report
node bin/pacto.js compile examples/discount.pacto                          # AI writes the impl,
                                                                           # iterates against the gate
```

Try `--impl examples/impl_bug.mjs` (`>=` instead of `>` in `applyDiscount`):
sampling passes, but the exact-boundary example fails with a precise
counterexample — the class of bug a human diff review misses. v3 generalizes
this idea from pure functions to stateful, conversational systems.
