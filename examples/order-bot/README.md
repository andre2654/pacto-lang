# Order bot demo — Ney Lanches

The canonical Pacto v3 demo (SPEC §11). A WhatsApp-style order bot with a
deterministic keyword NLU — **no AI at runtime** — verified against
`contract.md` through the adapter. Two implementations ship side by side so
`pacto demo` can show the gate rejecting a real bug and approving the fix.

## Files

| File | What it is |
|---|---|
| `contract.md` | The contract (source of truth) — flow, scenarios, Always invariants |
| `menu.mjs` | The menu: the only source of prices |
| `system.mjs` | The FIXED bot: `createBot()` with `send/state/lastTrace` |
| `system-buggy.mjs` | Identical, except the planted bug: the "validate against the menu" stage approves unknown items at an invented price of 24.00 |
| `adapter.mjs` | SPEC §3 adapter: create/setup/act, observers (`status`, `total`, `items`, `reply`), trace, explorer actions, provenance |
| `props.mjs` | Pre-generated AI translation of the Always clauses + stage checks (audit it; regenerate with `pacto translate`) |

## Run it

```sh
pacto demo
# or, by hand:
pacto verify examples/order-bot/contract.md \
  --adapter examples/order-bot/adapter.mjs \
  --system  examples/order-bot/system-buggy.mjs   # expect REJECTED
pacto verify examples/order-bot/contract.md \
  --adapter examples/order-bot/adapter.mjs \
  --system  examples/order-bot/system.mjs         # expect APPROVED
```

Expected outcome (SPEC §11):

- **buggy** — scenario "item not on the menu" fails with
  `WHERE : validate against the menu` (stages 3–4 tainted), and the explorer
  finds a minimized 2-step counterexample for the price-quoting invariant
  (add a menu item, then "one x-salad": the reply quotes the invented 24.00,
  which is neither a menu price nor the total). Verdict REJECTED, 1 root cause.
- **fixed** — everything passes; only the honest UNCHECKED entries remain
  (the 5-seconds clause is explicitly beyond the gate).

Note: `adapter.provenance` is a static map (SPEC §3), so stage paths point at
`system.mjs`; `system-buggy.mjs` mirrors it function by function.
