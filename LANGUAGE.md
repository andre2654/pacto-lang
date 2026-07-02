# The Pacto Language (v3 draft)

A contract language for AI-built systems. Written in natural English.
Humans read and approve the contract; AI compiles it into code; a deterministic
gate validates the code against it and reports failures with their location.

## Design rules

1. **Natural language everywhere.** If it looks like programming, it's wrong.
2. **Few reserved words.** Structure comes from Markdown headings; only 9 words
   and 1 symbol have special meaning. Everything else is free prose.
3. **The arrow `->` is the exactness marker.** Whatever follows `->` is a
   verifiable observation — the gate will check it mechanically. Prose without
   an arrow is intent (compiled by AI, audited via translation).

## Reserved words

| Word | Where | Meaning |
|---|---|---|
| `system` | `# System: <name>` | names the system under contract |
| `vocabulary` | `## Vocabulary` | the entities and states that exist |
| `flow` | `## Flow: <name>` | the system's anatomy: named, observable stages |
| `when` | `## When <action>` | rules for one action at the boundary |
| `given` | scenario first lines | setup state for a scenario |
| `scenario` | `## Scenario: <name>` | an exact, executable trace |
| `cases` | `## Cases` | input/output table (exact assertions) |
| `always` | `## Always` | invariants checked on every explored state |
| `human` | `## Human` | explicitly outside the gate — human judgment |

Plus the symbol `->` : "produces / must be observed as".

## Semantics of each section

- **Vocabulary** — nouns, their fields, their possible states. Free prose,
  one entity per bullet. Defines the words everything else may use.
- **Flow** — numbered stages, each `stage description -> observable output`.
  The AI compiler MUST build the system with these seams observable
  (like debug symbols). When something fails, the first stage whose output
  diverges is WHERE the error is. Blame is assigned mechanically.
- **When** — bullets describing what one action does and when it's allowed.
  These rules feed the model explorer, which generates thousands of random
  action sequences and checks them.
- **Scenario** — each line is `actor does something -> expected observation`.
  Executed literally against the real system through an adapter. Exact.
- **Cases** — a Markdown table; all columns but the last are inputs, the last
  is the expected output. The degenerate one-step scenario. Exact.
- **Always** — invariants in natural language. AI proposes a mechanical
  translation; the translation is validated by parser and shown in the
  report for the human to audit. Untranslatable ones are reported as
  UNCHECKED — never silently dropped.
- **Human** — what the gate cannot judge (tone, taste, business exceptions).
  The report collects samples and hands them to a person.

## The report (what comes back)

For every contract clause: ✅ PASS / ❌ FAIL / ⚠️ UNCHECKED, with raw evidence
attached (transcripts, counterexamples minimized to the shortest failing
sequence, seed for reproduction). Failures include WHERE: the flow stage that
first diverged, the violated clause, and the code region that implements it
(compilation provenance). Downstream stages are marked "tainted", not failed.
