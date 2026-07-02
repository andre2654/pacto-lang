# Contributing to Pacto

The most valuable contribution right now is not code.

## Write the contract for YOUR system

Pacto's contract language was shaped against one domain (a burger-shop order
bot) and then pointed at real modules of this repo. That is not enough. The
open question is whether 9 reserved words survive contact with *your* system —
your checkout flow, your billing rules, your API.

So: try to write a contract for something you actually maintain.

1. `npx pacto-lang init` in a fresh folder — you get a `contract.md` and a
   commented `adapter.mjs` that already pass the gate. Rewrite both for your
   system. (It refuses to overwrite existing files.)
2. Or point `npx pacto-lang identify src/your-module.mjs --out draft.contract.md`
   at existing code and read the draft that comes back — every claim in it was
   executed against your real code first.

Then **tell us where the language pinches.** Open an issue titled
`pinch: <one line>` with:

- the rule you tried to express in the contract,
- what the parser or the gate did with it (or refused to do),
- the workaround you settled for, if you found one.

The sentence you *couldn't* write is worth more to this project than a pull
request. Language design fails silently — pinch reports are how we hear it.

## Bug reports

The gate is deterministic (no AI, no network, fixed seed), so a good bug
report is small:

- the contract + adapter (or a minimal cut of them),
- the exact command you ran,
- the relevant report excerpt — the `run` header line already carries the seed.

If the demo itself misbehaves, the output of `node bin/pacto.js demo` plus
your Node version is enough.

## Code contributions

Ground rules — they keep the project small and honest:

- **Zero npm dependencies.** Plain ESM JavaScript, Node >= 18. A PR that adds
  a dependency will be declined no matter how good the library is.
- **The gate stays deterministic.** No AI, no network, no wall-clock
  dependence inside `verify`. The AI verbs (`translate`, `build`, `identify`)
  are the only places AI is allowed.
- **Frozen interfaces are additive-only.** `docs/SPEC-v3.md` freezes the
  contract grammar and the adapter interface — extend them, don't break them.
- **Green means green.** `npm test` (plain `node:test`, no framework) and
  `node bin/pacto.js demo` exiting 0 are both mandatory. A bug fix comes with
  the failing case that proves it.

Setup is clone + Node 18+; there is nothing to install.

```sh
npm test
node bin/pacto.js demo
```

Where to look:

- `docs/SPEC-v3.md` — grammar + adapter interface (the frozen parts).
- `src/` — parser, runner + blame, explorer + shrinking, report, AI verbs.
- `examples/order-bot/` — the canonical contract, adapter, and two systems
  (one with the planted bug the demo catches).
- `examples/identified/` — contracts drafted by `identify` from this repo's
  own code, unconfirmed annotations included.

Small PRs merge fast. If the change is big, open an issue first so we don't
waste your weekend.
