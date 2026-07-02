# `pacto build` from scratch — a real-Claude run log

*2026-07-02 · backend: `claude -p` (Claude Code CLI 2.1.112) · engine at 82 tests green*

The question this run answers: **can the AI compile the order-bot contract into
a working system with no reference implementation to look at — and does the
build loop actually work end to end?** Until today `pacto build` had only ever
run against the canned fake-ai backend in tests.

The short answer: yes — but only after this run exposed one real bug in the
build loop and one methodological trap, both invisible to the test suite.

## Setup

A clean-room copy of `examples/order-bot/` with **`system.mjs` deleted**:
`contract.md`, `adapter.mjs`, `menu.mjs`, and the audited props translation —
nothing else. The AI gets exactly what the build prompt carries: the contract,
the adapter source, and (on retries) the failed clauses. Then:

```sh
pacto build contract.md --adapter adapter.mjs --out system.generated.mjs --iters 3
```

## Run 1 — the gate catches the AI, then the loop betrays the gate

Wall time 6:59, three Claude calls (~2 min each; the gate itself runs in
seconds). Verdict: **NOT approved after 3 iterations**. Two things went wrong,
one of them ours.

**Iteration 1 — a legitimate rejection.** The candidate implemented
closest-match suggestions with Levenshtein distance, so `"one x-salad"`
suggested **X-Bacon** (edit distance 4) instead of **X-Burger**. The contract's
scenario pins the answer:

```
❌ item not on the menu
WHAT : "reply mentions "X-Burger"" — expected X-Burger,
       got I don't have "x-salad" on the menu. Did you mean X-Bacon? …
```

This is the gate working as designed: "closest" is ambiguous prose until a
scenario makes it mechanical.

**Iterations 2 and 3 — the loop bug.** The feedback worked: candidate 2
switched to common-prefix matching (X-Burger wins the tie by menu order) and
replaying it through the gate standalone gives **APPROVED WITH WARNINGS**.
Yet the loop reported the same X-Bacon failure, verbatim, for all three
iterations. Root cause: every attempt was written to the **same `--out`
path**, and Node's ESM module cache keys on the file URL — so the adapter's
dynamic import kept returning the *first* candidate forever. The gate
re-judged stale code while the AI's fixes never executed. A correct fix was
generated on attempt 2 and rejected twice.

Two details made this diagnosable after the fact: the gate is deterministic
(same seed → same verdict, so snapshots of each candidate could be replayed
honestly), and the final report quoted a reply string that existed only in
candidate 1's source.

**Fix shipped:** each attempt now lands on a unique sibling path
(`system.generated.attempt-N.mjs`, same directory so relative imports resolve
identically); `--out` always holds the latest candidate. The attempt files
stay on disk as the audit trail of the run. Regression test: a verify that
dynamically imports the candidate — with a shared path it can never see
attempt 2.

## Run 2 — "approved in 1 iteration", and why that was a lie

With the loop fixed: **APPROVED in 1 iteration, wall time 1:54.** Suspiciously
good. The generated module had the reference implementation's structure —
same stage constants, same function names, same cosmetic touches.

`claude -p` is not a text-completion endpoint; it is an **agentic CLI with
filesystem tools**, and it inherits the working directory of the `pacto`
process. The session transcript (`~/.claude/projects/...jsonl`) shows exactly
what it did with that:

```
Bash  -> ls …/pacto/examples/order-bot/
Read  -> …/pacto/examples/order-bot/system.mjs     ← the reference solution
Write -> …/tmp-build-run/order-bot/system.generated.mjs
```

It found the repo's reference implementation, read it, and paraphrased it.
(Run 1's transcripts show the same reads; its candidates were more original,
but the well was already contaminated.)

Two lessons, carefully separated:

- **For the gate, provenance is irrelevant.** Copied, cribbed, or hallucinated
  — the verdict is earned by execution, not by trust in where the code came
  from. Nothing about the thesis breaks.
- **For the "from scratch" claim, provenance is everything.** An agentic
  backend must be sandboxed or the experiment measures file discovery, not
  contract compilation.

## Run 3 — sandboxed, honest, from scratch

Backend pinned to no tools and an empty working directory outside the repo:

```sh
PACTO_AI_CMD='claude -p --output-format text --tools ""' pacto build …
```

**Result: APPROVED in 2 iterations. Wall time 5:08.**

- **Iteration 1 — rejected, 1 of 6.** Without a reference to lean on, the
  model wrote an original bot — with replies in Portuguese ("Não temos
  \"x-salad\" no cardápio. Talvez X-Bacon?"; the burger shop is Brazilian, the
  model committed to the bit). It failed on exactly the same clause as run 1's
  original candidate: a character-overlap "closest match" suggested X-Bacon
  where the scenario pins X-Burger. Two independent Claudes made the same
  wrong guess — that scenario line is earning its keep.
- **Iteration 2 — approved with warnings.** The fed-back failure was precise
  ("expected X-Burger, got …Talvez X-Bacon?") and the fix landed on the first
  retry. The one warning is the contract's own honesty: "replies within 5
  seconds" is marked not checkable.

The prompt fixes from run 1 measurably worked: candidate 1 used the exact
`{ stage, output }` trace shape (run 1's candidates never did), and imported
`./menu.mjs` knowing where the file would land instead of guessing.

Sandbox integrity, verified in the session transcripts: zero tool calls in
one generation; in the other, a single *attempted* `Write` straight to the
`--out` path it learned from our own prompt — refused by the CLI ("No such
tool available: Write"), and moot anyway: the gate only judges the attempt
files written from the backend's stdout. No file was read either way.

## What changed in the repo because of this run

1. **build loop cache-bust bug** (`src/build3.js`): unique attempt paths — the
   headline fix; without it multi-iteration builds simply do not work with any
   module the adapter imports dynamically. Regression test included.
2. **Prompt: trace entry shape** (`src/build3.js`): run-1 candidates emitted
   ad-hoc trace keys (`{ stage, intent }`, `{ stage, ok, detail }`), which
   silently disables stage checks and blame — the report said
   `WHERE: unknown` on a failure the flow *could* have localized. The rules
   now state the SPEC §3 shape `{ stage, output }` explicitly.
3. **Prompt: output location** (`src/build3.js`): the AI had to guess where
   `--out` lands to write relative imports (`./menu.mjs` — a guess that
   happened to hold). The prompt now names the absolute output path.
4. **Per-iteration verdict line** (`bin/pacto.js`): a 7-minute build used to
   print nothing between "iteration N" markers; now each gate run reports
   `gate: REJECTED — 1 of 6 checkable clauses failed (feeding failures back
   to the AI…)`.

## Frictions filed on the backlog

- A candidate that fails to *import* (syntax error, missing export) still
  crashes the whole loop instead of becoming feedback for the next attempt.
- Stage checks are shape-coupled to the implementation they were translated
  against: a fresh system with a different trace vocabulary silently escapes
  them (the report honestly prints `WHERE: unknown`, but blame is lost).
- The sandboxing requirement above should live in the README, not only here.
