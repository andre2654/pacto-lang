# PACTO REPORT — /Users/saraiva/Documents/Andromeda/pacto/examples/wallet/contract.md

```
contract : /Users/saraiva/Documents/Andromeda/pacto/examples/wallet/contract.md
system   : /Users/saraiva/Documents/Andromeda/pacto/examples/wallet/system-buggy.mjs
adapter  : /Users/saraiva/Documents/Andromeda/pacto/examples/wallet/adapter.mjs
props    : /Users/saraiva/Documents/Andromeda/pacto/examples/wallet/contract.props.mjs
run      : 2026-07-02T15:31:58.962Z · seed 0xC0FFEE · 300 sequences · reproducible
```

## SCENARIOS — exact traces, executed against the real system

✅ **deposits, then a withdrawal** — 3 step(s), 5 observation(s) match
✅ **overdraft refused** — 2 step(s), 2 observation(s) match
❌ **replayed request id** — flow inspected stage by stage:

```
Flow: a request hits the wallet

1. parse the request     ·  (no stage check)
2. authorize             ✗  ← THE ERROR IS HERE
     received:  {"approved":true,"op":"deposit","amount":40,"requestId":"a1"}
     should:    refuse request "a1" as a duplicate — its id is already in the ledger
     produced:  approved "a1" again: the same request was applied twice
3. append to the ledger  —  tainted (not judged)
4. respond               —  tainted (not judged)

WHERE : stage "authorize"
WHAT  : should refuse request "a1" as a duplicate — its id is already in the ledger — produced approved "a1" again: the same request was applied twice
CODE  : examples/wallet/system.mjs#authorize (compilation provenance)
```

✅ **frozen wallet** — 3 step(s), 3 observation(s) match

## MODEL EXPLORATION — 300 action sequences generated (1980 actions, no AI, fixed seed)

✅ "the balance is never negative" · 300 sequences, 0 failures
      AI translation (audit me): state.balance >= 0 after every action

✅ "the balance is always the exact sum of the ledger entries" · 300 sequences, 0 failures
      AI translation (audit me): state.balance == sum(entry.amount) over state.ledger

❌ "a request id is applied at most once, no matter how often it is replayed" · failed at sequence 4
      AI translation (audit me): no request id appears twice in state.ledger
      minimized counterexample (2 step(s)):
        1. client: "deposit 6.75 (req r4)"
        2. client: "withdraw 4.25 (req r4)"
      detail: request id "r4" was applied more than once (ledger: r4:+6.75 r4:-4.25)
      root cause: stage "authorize"
      reproduce: pacto replay /Users/saraiva/Documents/Andromeda/pacto/examples/wallet/contract.report.json 1

✅ "once frozen, the balance never changes" · 300 sequences, 0 failures
      AI translation (audit me): status == frozen implies the balance is frozen for all later actions

⚠️ "a request is authorized in under 200 ms" — unchecked: marked not checkable: not checkable by the gate — measure in production

## UNCHECKED — beyond the gate's reach (explicit, never silent)

⚠️ "a request is authorized in under 200 ms" — marked not checkable: not checkable by the gate — measure in production

## HUMAN — what only you can judge

- which compliance events justify a freeze
- fees, limits, and currency handling beyond this MVP

## VERDICT

**❌ REJECTED — 2 of 8 checkable clauses failed, 1 root cause(s)**

The failures localize to stage "authorize". Fix that stage and recompile —
the same report, same seed, decides. Not an opinion.
