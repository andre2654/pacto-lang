# Wiring the gate into CI

`pacto verify` was built to be a CI check: deterministic (fixed seed — same
contract, same code, same verdict every run), no AI, no network, zero npm
dependencies. The exit code is the verdict and every run writes a
machine-readable report next to the contract. A PR check is one YAML block.

## Exit codes

| code | meaning |
|---|---|
| 0 | approved — including approved-with-warnings (UNCHECKED items exist; see ["Failing on warnings"](#failing-on-warnings)) |
| 1 | rejected — at least one checkable clause failed |
| 2 | usage error — bad flags, unreadable contract, adapter/props import failure |

The AI verbs (`translate`, `build`, `identify`) can also exit 3 (AI backend
error), but `verify` never calls AI — a CI job that only runs `verify` will
only ever see 0, 1 or 2.

## The machine-readable report

Every run writes two files next to the contract — on rejections too, since
the report *is* the evidence:

- `<contract>.report.md` — the human-readable report (same content the CLI prints)
- `<contract>.report.json` — the full result as JSON (SPEC §7)

Fields you would script against:

| field | contents |
|---|---|
| `verdict.status` | `"approved"` \| `"approved-with-warnings"` \| `"rejected"` |
| `verdict.failed` / `verdict.checked` | failed vs. checkable clause counts |
| `verdict.rootCauses` | stage names the blame engine identified (`[]` when none) |
| `scenarios[]` | per-scenario `name`, `status` (`pass`/`fail`), steps with traces and stage-level `blame` |
| `exploration.invariants[]` | per-Always-clause `clause`, `status` (`pass`/`fail`/`unchecked`), and on failure a minimized `counterexample` with `steps` and an `id` for `pacto replay` |
| `unchecked[]` | everything the gate could not check, spelled out |
| `human[]` | clauses the contract explicitly delegates to humans |
| `meta` | `seed`, `sequences`, `timestamp`, and the contract/system/adapter/props paths — stored relative to the report's directory when everything sits at or below it (the usual repo layout), absolute otherwise; `pacto replay` resolves them against the report's directory either way |

Some `jq` one-liners:

```sh
jq -r .verdict.status contract.report.json
jq -r '.verdict.rootCauses[]' contract.report.json
jq '.exploration.invariants[] | select(.status == "fail") | .counterexample' contract.report.json
```

## GitHub Actions

A complete workflow for a repo laid out like `pacto init` leaves it
(`contract.md` + `adapter.mjs` at the root, your system under `src/`):

```yaml
name: pacto gate
on: [pull_request]

jobs:
  verify:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 22
      - name: pacto verify
        run: npx pacto-lang verify contract.md --adapter adapter.mjs --system src/system.mjs
      - name: upload report
        uses: actions/upload-artifact@v4
        if: failure()
        with:
          name: pacto-report
          path: |
            contract.report.md
            contract.report.json
```

Notes:

- **Commit `<contract>.props.mjs`.** That file is the audited AI translation
  of your Always clauses; `verify` auto-discovers it next to the contract.
  With it committed, CI runs the full gate with zero AI calls and no
  `PACTO_AI_CMD` configured. Without it, Always clauses are honestly reported
  UNCHECKED (a warning, not a failure).
- **Pin the version** for reproducible builds: `npm i -D pacto-lang`, then the
  workflow step becomes `npx pacto verify …` (the locally installed bin).
- The default seed and sequence count are fixed, so PR checks are fast and
  never flaky. For a deeper sweep, run a nightly job with `--sequences 3000`
  (or any number) — same contract, more random walks.

## Failing on warnings

By default UNCHECKED is a warning, not a failure: the gate is honest about
what it could not check and refuses to pretend otherwise, so
`approved-with-warnings` exits 0. If your team wants warnings to block the
merge, check the status field instead of the exit code:

```sh
pacto verify contract.md --adapter adapter.mjs --system src/system.mjs
test "$(jq -r .verdict.status contract.report.json)" = approved
```

## Reproducing a red check locally

Re-run the same `verify` command on the same commit — the seed is fixed, so
you get the same verdict, the same minimized counterexamples and the same
report on your machine. Then step through a counterexample verbosely:

```sh
pacto replay contract.report.json 1   # id from the report
```

Portability note: `replay` rebuilds the system from the paths in the
report's `meta`, resolved **against the report's own directory**. When CI
runs `verify` with the contract, system, adapter and props at or below the
report's directory (the workflow above qualifies), those paths are stored
relative — so a `report.json` downloaded from the runner replays on your
laptop: drop it where verify would have written it (next to the contract,
same commit) and run `pacto replay` on it. A path that had to stay absolute
(a file outside the report's directory tree) points at the runner's
filesystem and will not resolve locally — re-run `verify` on the same commit
(same seed, same counterexamples) and replay the local report instead.
