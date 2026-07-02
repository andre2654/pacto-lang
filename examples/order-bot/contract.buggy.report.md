# PACTO REPORT — /Users/saraiva/Documents/Andromeda/pacto/examples/order-bot/contract.md

```
contract : /Users/saraiva/Documents/Andromeda/pacto/examples/order-bot/contract.md
system   : /Users/saraiva/Documents/Andromeda/pacto/examples/order-bot/system-buggy.mjs
adapter  : /Users/saraiva/Documents/Andromeda/pacto/examples/order-bot/adapter.mjs
props    : /Users/saraiva/Documents/Andromeda/pacto/examples/order-bot/contract.props.mjs
run      : 2026-07-02T14:13:00.179Z · seed 0xC0FFEE · 300 sequences · reproducible
```

## SCENARIOS — exact traces, executed against the real system

✅ **happy path** — 3 step(s), 6 observation(s) match
✅ **cancel after paying** — 2 step(s), 2 observation(s) match
❌ **item not on the menu** — flow inspected stage by stage:

```
Flow: customer sends a message

1. understand the message     ·  (no stage check)
2. validate against the menu  ✗  ← THE ERROR IS HERE
     received:  {"approved":true,"item":"x-salad","price":24}
     should:    refuse "x-salad" (not on the menu) and suggest the closest match
     produced:  approved "x-salad" at invented price 24.00
3. update the order           —  tainted (not judged)
4. reply                      —  tainted (not judged)

WHERE : stage "validate against the menu"
WHAT  : should refuse "x-salad" (not on the menu) and suggest the closest match — produced approved "x-salad" at invented price 24.00
CODE  : examples/order-bot/system.mjs#validateIntent (compilation provenance)
```

## MODEL EXPLORATION — 300 action sequences generated (1729 actions, no AI, fixed seed)

✅ "the total is always the exact sum of the items (menu price × quantity)" · 300 sequences, 0 failures
      AI translation (audit me): total == sum(menuPrice(item) × qty) over state.items; skipped when an item has no menu price (sum undefined)

✅ "a paid order never changes its value or items" · 300 sequences, 0 failures
      AI translation (audit me): status == paid implies items and total frozen for all later actions

❌ "every bot reply only quotes prices that exist on the menu or the current order total" · failed at sequence 2
      AI translation (audit me): every \d+.\d{2} number in the last reply is a menu price or equals the current total
      minimized counterexample (2 step(s)):
        1. customer: "1 coke"
        2. customer: "one x-salad"
      detail: reply quotes 24.00, which is not a menu price and not the current total (32.00): "Added 1x x-salad (R$ 24.00). Total: R$ 32.00."
      root cause: stage "validate against the menu"
      reproduce: pacto replay /Users/saraiva/Documents/Andromeda/pacto/examples/order-bot/contract.report.json 1

⚠️ "the bot replies within 5 seconds" — unchecked: marked not checkable: not checkable by the gate — measure in production

## UNCHECKED — beyond the gate's reach (explicit, never silent)

⚠️ "the bot replies within 5 seconds" — marked not checkable: not checkable by the gate — measure in production

## HUMAN — what only you can judge

- warmth and tone of the messages
- promotions and exceptions agreed at the counter

## VERDICT

**❌ REJECTED — 2 of 6 checkable clauses failed, 1 root cause(s)**

The failures localize to stage "validate against the menu". Fix that stage and recompile —
the same report, same seed, decides. Not an opinion.
