# PACTO REPORT — /Users/saraiva/Documents/Andromeda/pacto/examples/order-bot/contract.md

```
contract : /Users/saraiva/Documents/Andromeda/pacto/examples/order-bot/contract.md
system   : /Users/saraiva/Documents/Andromeda/pacto/examples/order-bot/system.mjs
adapter  : /Users/saraiva/Documents/Andromeda/pacto/examples/order-bot/adapter.mjs
props    : /Users/saraiva/Documents/Andromeda/pacto/examples/order-bot/contract.props.mjs
run      : 2026-07-02T15:22:40.075Z · seed 0xC0FFEE · 300 sequences · reproducible
```

## SCENARIOS — exact traces, executed against the real system

✅ **happy path** — 3 step(s), 6 observation(s) match
✅ **cancel after paying** — 2 step(s), 2 observation(s) match
✅ **item not on the menu** — 1 step(s), 2 observation(s) match

## MODEL EXPLORATION — 300 action sequences generated (1888 actions, no AI, fixed seed)

✅ "the total is always the exact sum of the items (menu price × quantity)" · 300 sequences, 0 failures
      AI translation (audit me): total == sum(menuPrice(item) × qty) over state.items; skipped when an item has no menu price (sum undefined)

✅ "a paid order never changes its value or items" · 300 sequences, 0 failures
      AI translation (audit me): status == paid implies items and total frozen for all later actions

✅ "every bot reply only quotes prices that exist on the menu or the current order total" · 300 sequences, 0 failures
      AI translation (audit me): every \d+.\d{2} number in the last reply is a menu price or equals the current total

⚠️ "the bot replies within 5 seconds" — unchecked: marked not checkable: not checkable by the gate — measure in production

## UNCHECKED — beyond the gate's reach (explicit, never silent)

⚠️ "the bot replies within 5 seconds" — marked not checkable: not checkable by the gate — measure in production

## HUMAN — what only you can judge

- warmth and tone of the messages
- promotions and exceptions agreed at the counter

## VERDICT

**⚠️ APPROVED WITH WARNINGS — 0 of 6 checkable clauses failed, 1 unchecked item(s)**

Every checkable clause holds, but 1 item(s) stay beyond the gate's reach — see UNCHECKED above.
