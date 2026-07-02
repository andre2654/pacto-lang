# PACTO REPORT — Order bot, Ney Lanches

> Illustrative example of the v3 engine output (scenarios + model exploration).
> v1/v2 in this repo already emit real reports for pure functions.

```
contract : order-bot.contract.md (approved by André, 2026-07-01)
system   : ney-lanches-bot @ commit a3f81c2
adapter  : whatsapp-sim v0.3 (simulated messages, mocked pix)
run      : 2026-07-01 14:32 · seed 0xC0FFEE · reproducible
```

## SCENARIOS — exact traces, executed against the real system

✅ **happy path** — 3 steps, 3 observations match
✅ **cancel after paying** — status stayed paid; reply directed to attendant
❌ **item not on the menu** — flow inspected stage by stage:

```
Flow: customer sends a message

1. understand the message      ✓  intent: add_item("x-salad", 1)
2. validate against the menu   ✗  ← THE ERROR IS HERE
     received:  "x-salad" (not on the menu)
     should:    refuse and suggest the closest match
     produced:  approved at price 24.00  ← invented price, also violates
                "every bot reply only quotes prices that exist on the menu"
3. update the order            —  tainted by stage 2 (not judged)
4. reply                       —  tainted (not judged)

WHERE : stage "validate against the menu"
WHAT  : approved a non-existent item and invented a price
CODE  : src/order/validate.ts (compilation provenance)
```

## MODEL EXPLORATION — 2,000 action sequences generated (no AI, fixed seed)

✅ "the total is always the exact sum of the items" · 2,000 sequences, 0 failures
      AI translation (audit me): total == sum(item.price * item.qty)

✅ "a paid order never changes its value or items" · 2,000 sequences, 0 failures
      AI translation (audit me): status == paid implies items and total frozen for all later actions

❌ "every bot reply only quotes prices that exist on the menu" · failed, sequence 312
      minimized counterexample (1 step): add "x-salad" → reply quotes 24.00, not on menu
      same root cause as scenario failure above — stage "validate against the menu"
      reproduce: pacto replay report#312

## UNCHECKED — beyond the gate's reach (explicit, never silent)

⚠️ "the bot replies within 5 seconds" — production property; suggested: latency alert
⚠️ pix is **mocked** in the adapter — the real payment path was not exercised

## HUMAN — what only you can judge

- Tone: 5 sampled conversations in `report-samples/` (~3 min read)
- Is suggesting "X-Burger" for "x-salad" the desired commercial behavior?

## VERDICT

**❌ REJECTED — 2 of 7 checkable clauses failed, 1 root cause**

Both failures localize to stage "validate against the menu": it approves items
that don't exist and invents prices. Fix that stage and recompile — the same
report, same seed, decides. Not an opinion.
