# Wallet API example — the second domain

Proof that the contract language is not bot-shaped. Same 9 reserved words,
same 4-stage flow discipline, same gate — but the system under contract is a
payments-style **balance API**: deposits, withdrawals, **idempotent request
ids**, a compliance freeze, and a ledger as the single source of truth.

The planted bug here is the classic one AI-generated backends get wrong:
`authorize` forgets to check whether a request id was already applied, so a
replayed request (a client retry, a double-submitted webhook) is applied
twice. Everything else in the buggy system is correct — the ledger still sums
to the balance — so only the idempotency clause catches it, and the blame
points at the exact stage.

## Files

| File | What it is |
|---|---|
| `contract.md` | The contract (source of truth) — flow, scenarios, Always invariants |
| `system.mjs` | The FIXED wallet: `createWallet()` with `request/state/lastTrace` |
| `system-buggy.mjs` | Identical, except the planted bug: `authorize` never checks for duplicate request ids |
| `adapter.mjs` | SPEC §3 adapter: create/setup/act, observers (`status`, `balance`, `ledger`, `reply`), trace, explorer actions, provenance |
| `props.mjs` | Pre-generated AI translation of the Always clauses + stage checks (audit it; regenerate with `pacto translate`) |

## Run it

```sh
pacto verify examples/wallet/contract.md \
  --adapter examples/wallet/adapter.mjs \
  --system  examples/wallet/system-buggy.mjs   # expect REJECTED
pacto verify examples/wallet/contract.md \
  --adapter examples/wallet/adapter.mjs \
  --system  examples/wallet/system.mjs         # expect APPROVED
```

Expected outcome:

- **buggy** — scenario "replayed request id" fails (`balance unchanged` is
  violated: the second `deposit 40.00 (req a1)` doubles the balance) with
  `WHERE : authorize`, stages 3–4 tainted. In exploration the small request-id
  pool makes replays collide naturally, so the idempotency invariant fails
  with a minimized counterexample. Note what stays green: "the balance is the
  exact sum of the ledger" passes even in the buggy system — the double-applied
  entry is *in* the ledger. The gate blames the actual bug, not a symptom.
- **fixed** — everything passes; only the honest UNCHECKED entry remains
  (the 200 ms authorization budget is explicitly beyond the gate).

Note: `adapter.provenance` is a static map (SPEC §3), so stage paths point at
`system.mjs`; `system-buggy.mjs` mirrors it function by function.
