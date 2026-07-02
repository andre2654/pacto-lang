# PACTO REPORT — /Users/saraiva/Documents/Andromeda/pacto/examples/wallet/contract.md

```
contract : /Users/saraiva/Documents/Andromeda/pacto/examples/wallet/contract.md
system   : /Users/saraiva/Documents/Andromeda/pacto/examples/wallet/system.mjs
adapter  : /Users/saraiva/Documents/Andromeda/pacto/examples/wallet/adapter.mjs
props    : /Users/saraiva/Documents/Andromeda/pacto/examples/wallet/contract.props.mjs
run      : 2026-07-02T15:32:13.943Z · seed 0xC0FFEE · 300 sequences · reproducible
```

## SCENARIOS — exact traces, executed against the real system

✅ **deposits, then a withdrawal** — 3 step(s), 5 observation(s) match
✅ **overdraft refused** — 2 step(s), 2 observation(s) match
✅ **replayed request id** — 2 step(s), 3 observation(s) match
✅ **frozen wallet** — 3 step(s), 3 observation(s) match

## MODEL EXPLORATION — 300 action sequences generated (1985 actions, no AI, fixed seed)

✅ "the balance is never negative" · 300 sequences, 0 failures
      AI translation (audit me): state.balance >= 0 after every action

✅ "the balance is always the exact sum of the ledger entries" · 300 sequences, 0 failures
      AI translation (audit me): state.balance == sum(entry.amount) over state.ledger

✅ "a request id is applied at most once, no matter how often it is replayed" · 300 sequences, 0 failures
      AI translation (audit me): no request id appears twice in state.ledger

✅ "once frozen, the balance never changes" · 300 sequences, 0 failures
      AI translation (audit me): status == frozen implies the balance is frozen for all later actions

⚠️ "a request is authorized in under 200 ms" — unchecked: marked not checkable: not checkable by the gate — measure in production

## UNCHECKED — beyond the gate's reach (explicit, never silent)

⚠️ "a request is authorized in under 200 ms" — marked not checkable: not checkable by the gate — measure in production

## HUMAN — what only you can judge

- which compliance events justify a freeze
- fees, limits, and currency handling beyond this MVP

## VERDICT

**⚠️ APPROVED WITH WARNINGS — 0 of 8 checkable clauses failed, 1 unchecked item(s)**

Every checkable clause holds, but 1 item(s) stay beyond the gate's reach — see UNCHECKED above.
