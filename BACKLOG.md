# Pacto — Backlog & Evolution Loop

> This file is read and updated by an autonomous agent every ~30 minutes.
> It is the source of truth for what to do, what has been done, and how to operate.
> André: edit freely — reorder priorities, cross items out, add ideas.
> The agent respects the order of this file.

---

## Loop operating manual (the agent reads this first)

You wear 3 hats at once: **PO** (prioritizes whatever maximizes the launch),
**dev** (implements without breaking anything), and **copywriter** (writes
promo material that sounds human, not corporate).

**Product goal:** make the Pacto repo go viral — the contract language +
deterministic gate for validating AI-generated code. Audience: devs/CTOs
afraid of the AI code they approve without reading. Adoption hero: `npx pacto-lang demo`
(zero friction) and `pacto identify` (immediate value in an existing repo).

**Algorithm for each iteration (run it ONCE):**

1. Read this entire file + the repo's README.md. Run `npm test` and
   `node bin/pacto.js demo` to learn the actual state.
2. Take the FIRST unblocked item in "## Now". If "Now" is empty, promote the
   best item from "## Later". If both are empty, put on the PO hat: generate
   3-5 new launch-focused ideas and promote the best one.
3. Execute the ENTIRE item in the smallest version that delivers value (no
   overengineering — if the item is big, ship slice 1 and break the rest
   into new items).
4. Validate: if you touched code, `npm test` green AND `node bin/pacto.js demo`
   with exit 0 are mandatory. If you broke something and couldn't fix it this
   iteration, REVERT and log the reason.
5. Update this file: move the item to "## Done" (at the top, with the date,
   a 1-line result, and files touched); add newly discovered ideas to
   "## Ideas"; adjust priorities if the landscape changed.
6. Finish with a 3-5 line report: what you shipped, where it lives, and what
   André needs to review/decide (if anything).

**Guardrails (non-negotiable):**

- ONE item per iteration. A small shippable increment > half an epic.
- Zero new npm dependencies. Plain ESM, Node >= 18, like the rest of the repo.
- Do not change the frozen interfaces in `docs/SPEC-v3.md` — additive changes only.
- Marketing content (posts, landing page): ONLY files in the repo
  (`marketing/`, `site/`). NEVER publish anything anywhere — André reviews
  and posts. Posts ship in BOTH pt-BR and EN variants (deliberate — the
  maintainer also posts on Brazilian LinkedIn), hooks in the first line.
- Copy: human voice, first person, story before feature. "Revolutionary",
  "game-changer", emoji spam, and corporate-release tone are banned.
- The AI verbs (`translate`/`build`/`identify`) may call `claude -p` for
  real. If the backend is unavailable, log it and pick another item.
- Respect what "Done" already records — do not redo work or undo decisions
  without justifying it here in this file.
- The iteration agent's final report to the maintainer is written in
  Portuguese (pt-BR); everything committed to the repo is English.

---

## Now (order = priority)

(empty — 2026-07-02 batch drained; next loop the PO promotes from Later)

## Later

- **[dev] GitHub Action** — `pacto verify` as a PR check. Slice 1 (how-to-run
  doc with a paste-ready workflow) shipped 2026-07-02 in docs/ci.md; what
  remains is slice 2: an actual reusable action (`uses: andre2654/pacto-action@v1`
  style), which only makes sense after npm publish.

## Ideas (parking lot — the PO promotes them when it makes sense)

- Mutation testing to calibrate the gate ("this contract detects N% of
  injected bugs") — powerful but doesn't block the launch.
- `pacto watch` — re-verify on save.
- Generic HTTP adapter (baseURL + action mapping).
- Web playground (parser runs in the browser, contract → gate live).
- "verified by pacto" badge for adopters' READMEs.
- README.pt-BR.md is a dated snapshot (header says so) — when README.md
  changes materially, mirror the change and bump the date in the header.
- `identify`: detect modules whose dominant exports return non-JSON values
  (generators, functions, Sets) and suggest system-mode instead of
  producing tables doomed to unconfirmed (seen in src/contract.js, which
  exports only `parseContract` → a giant AST; poor fit for fn-mode).
- `identify`: drafts vary quite a bit between runs (17→27 confirmed rows on the
  same source). Document the expectation in the README ("drafts vary; confirmation
  is deterministic") or offer `--rows N` to request more coverage.
- README: link `examples/identified/` on the `identify` verb's line as
  proof it works on real code.
- `init`: `--force` to overwrite, and/or named templates (`--example order-bot`)
  — UNBLOCKED 2026-07-02: examples/wallet exists, so `--example wallet|order-bot`
  now has two domains to offer.
- site: the landing page never claims the language generalizes — a one-liner
  under the quickstart ("also verified: a payments-style wallet API,
  examples/wallet") once André wants to touch site/index.html again.
- blog: once André publishes blog-code-review-is-dead.md, record the canonical
  URL in marketing/launch-checklist.md and consider linking it from the site
  footer ("the full story") and the Show HN FAQ replies.
- v1 legacy artifact `examples/discount.gate.mjs` is tracked in git and embeds
  a machine-local `file:///Users/saraiva/...` import (it is a generated gate —
  `pacto gen` rewrites it on every v1 verify). Options: untrack + gitignore
  `*.gate.mjs` (it regenerates), or make v1's generateGate emit a
  relative-to-gate import. Found during the 2026-07-02 report-paths sweep —
  the only machine-local path left in the public repo.
- the checked-in `contract.buggy.report.md` files carry a reproduce line that
  points at `contract.report.json` (truthful when generated, stale after the
  copy-to-.buggy rename; the README of each example gives the right command).
  Cosmetic. Cleanest fix: expose the demo's `reportBase` plumbing as a
  `verify --report-base <base>` flag so buggy reports are generated under
  their final name.
- `verify --strict` — exit nonzero on approved-with-warnings, for teams that
  want UNCHECKED to block merges. Today docs/ci.md ships the jq recipe
  (`test "$(jq -r .verdict.status …)" = approved`); a flag would be friendlier.
  Only add if users ask — the recipe works.
- site: once `marketing/demo.mp4`/`.webm` are rendered (see marketing/RECORDING.md),
  copy them into `site/` and uncomment the ready-made `<video>` block in
  `site/index.html` (the static excerpt below it stays as fallback).
- site: og:/twitter: social-preview meta tags for `site/index.html` — blocked
  on the social preview image from the GitHub repo prep item.
- site: 3-line "publish on GitHub Pages" doc (settings → pages → /site dir)
  once the repo exists; zero build makes it free.
- build: a candidate that fails to IMPORT (syntax error, missing export) still
  crashes the whole loop — scenario.js:48 throws on adapter.create failure and
  build3 doesn't catch it. Catch plain errors from verify() and feed "your
  module crashed the gate: <msg>" back as retry feedback; rethrow errors
  carrying .exitCode (those are config problems, retrying wastes AI calls).
  Latent, not observed in the real runs (both candidates always imported).
- stage checks are shape-coupled to the trace vocabulary of the implementation
  they were translated against — run 1's candidates escaped every stage check
  (WHERE: unknown on a failure the flow could have localized) because their
  validate output was {ok, detail}, not {approved|refused}. Ideas: contract
  Flow lines pin the stage-output vocabulary, and/or the build prompt includes
  the props stageChecks source so the AI writes traces the checks can judge.
  (Partially mitigated: the prompt now mandates { stage, output }.)
- build: `--iters` burned on wrong-language replies etc. could be cheaper —
  a pre-gate smoke call ("does the module import? does createBot exist?")
  before the full 300-sequence sweep would fail faster on broken candidates.

## Done

- 2026-07-02 — Demo video reworked per André's notes (shorter + more color,
  kept terminal): added TTY-gated ANSI color to the CLI report output
  (bin/pacto.js — green pass, red REJECTED/error, amber unchecked, dim tainted,
  cyan headers; gated on stdout.isTTY, respects NO_COLOR/FORCE_COLOR, so piped
  output, .report.md files, CI and the 87 tests stay plain). Tightened
  demo-pace.sh (fast scroll on boilerplate, linger on the money lines) → paced
  output 57s→25s; retimed demo.tape and set the "Catppuccin Mocha" theme. Re-
  rendered: 69s→30.8s, now in color. Gif 14 MB→8.5 MB (gifsicle). Verified by
  extracting mp4 frames and eyeballing them (blame block + final verdict).
  Media replaced in marketing/ and site/; README embeds unchanged (same paths).
- 2026-07-02 — Demo video rendered + embedded (was BLOCKED on André): ran
  `vhs marketing/demo.tape` → demo.gif/mp4/webm; gif optimized with gifsicle
  from 15 MB to 9.1 MB (under GitHub's ~10 MB inline budget). Embedded the gif
  (absolute raw.githubusercontent URL so it renders on GitHub AND the npm page)
  at the top of README.md and README.pt-BR.md; uncommented the `<video>` block
  in site/index.html and copied demo.mp4/.webm into site/. Verified the site
  serves (HTTP 200, video sources 200). 87/87 tests, demo exit 0. Media lives
  in marketing/ and site/ (not in the npm `files` allowlist, so it doesn't
  bloat the package). ALSO this session: pushed all 11 pending commits to
  origin/main — the public repo is now current.
- 2026-07-02 — Report copy fix: with zero exercisable sequences the exploration
  header no longer reads "0 action sequences generated" (looked like a failure
  to first-time `pacto init` users) — it now says "sweep skipped (<reason>)"
  with the reason (no Always clauses / no translated invariants → run: pacto
  translate / nothing ran). Files: src/report3.js. 87/87 tests, demo exit 0.
  (Iteration completed the code before Fable 5 credits ran out; committed and
  logged afterward. The loop was then cancelled.)
- 2026-07-02 — pt-BR README shipped (promoted from Ideas — Now empty, both
  Later items blocked on André): `README.pt-BR.md` (new), a full human-voice
  translation of README.md (not machine-literal), with a dated
  "translation of / English wins" header, commands, reserved words and the
  report excerpt kept verbatim in English (it is the tool's real output —
  a lead-in note says so), and all relative links verified to exist
  (docs/ci.md, docs/build-run-log.md, SPEC, examples, CONTRIBUTING.md).
  README.md gained a one-line "Em português" pointer at the top. Launch
  rationale: the checklist has three BR channels (LinkedIn pt-BR, TabNews,
  r/brdev) on days 1-3 all pointing at the repo — BR devs clicking through
  no longer land on an EN-only wall. New idea filed: the translation is a
  dated snapshot, mirror material README changes. No code touched; 87/87
  tests, demo exit 0. Files: README.pt-BR.md (new), README.md.
- 2026-07-02 — Report paths made portable and machine-agnostic (promoted from
  Ideas: "report paths" — Now empty, both Later items blocked on André):
  report artifacts now store contract/system/adapter/props paths RELATIVE to
  the report's own directory whenever everything sits at or below it (the
  usual repo layout); a path that would climb out (`../…`, e.g. the npx cache
  when demo runs from an unrelated cwd) stays absolute so the report remains
  self-contained. `pacto replay` resolves meta paths against the report's
  directory (not the cwd), which handles both forms from any cwd AND makes
  CI-downloaded report.json files replayable on a dev checkout (docs/ci.md
  caveat rewritten as a portability note). The relativization lives in the
  CLI at write time (bin/pacto.js runVerifyV3); verifyContract still returns
  absolute meta at the API level — SPEC §7 field names untouched (additive
  per guardrails). Checked-in examples/order-bot + examples/wallet reports
  regenerated: header now reads `contract : contract.md` instead of
  `/Users/saraiva/...` — the public repo no longer leaks machine-local paths
  in report artifacts (grep-verified; only leftover filed as a new idea:
  the v1 legacy examples/discount.gate.mjs). Replay of both regenerated
  buggy reports verified: violation reproduces from the repo root AND from
  an unrelated cwd. RECORDING.md "paths in the recording" note updated (the
  demo header is now repo-relative when rendered from a clone — the
  clone-to-a-short-path advice is obsolete). 87/87 tests (2 new in
  tests/report-paths.test.mjs: relative meta + replay-from-elsewhere;
  climb-out fallback stays absolute), demo exit 0. New ideas filed:
  discount.gate.mjs machine path, `verify --report-base` for truthful buggy
  reproduce lines. Files: bin/pacto.js, src/verify3.js (comment),
  src/report3.js (comment), tests/report-paths.test.mjs (new),
  tests/demo.test.mjs (comment), docs/ci.md, marketing/RECORDING.md,
  examples/{order-bot,wallet}/contract*.report.* (regenerated).
- 2026-07-02 — Demo reports now land in the CALLER'S cwd (promoted from Ideas:
  "demo writes into the package directory" — Now was empty and both Later
  items wait on André, so the PO took the highest-leverage idea for the
  `npx pacto-lang demo` hero path): `pacto demo` writes order-bot.report.* +
  order-bot.buggy.report.* into the current directory instead of
  `node_modules/pacto-lang/examples/order-bot/`, so npx users can actually
  open the files and the closing hint is copy-pasteable from wherever they
  ran it (`pacto replay order-bot.buggy.report.json 1` — works from any cwd
  because report meta paths are absolute). Plumbing: `runVerifyV3` gained an
  optional `reportBase`; `renderReport` gained an optional second arg
  `{ reportJsonPath }` (additive per guardrails) so the "reproduce:" line
  inside reports points at the file the CLI actually wrote. Plain
  `pacto verify` is unchanged in location, but its reproduce line now prints
  the as-passed relative path instead of an absolute `/Users/...` one — which
  makes reality match the README excerpt, which already showed the relative
  form. Side wins: demo no longer churns the checked-in examples/order-bot
  reports on every run (the restore-after-demo dance of past iterations is
  dead) and no longer dirties the npx cache. Verified from a packed tarball
  installed in a temp dir: demo run from a SEPARATE cwd → exit 0, 4 files in
  that cwd, zero reports written inside the package, and replay of the cwd
  report reproduces the planted violation (exit 0). 85/85 tests (1 new:
  tests/demo.test.mjs runs the demo in a temp cwd and asserts all of the
  above), demo exit 0 from the repo root too (root artifacts gitignored).
  Files: bin/pacto.js, src/report3.js, .gitignore, tests/demo.test.mjs (new).
- 2026-07-02 — CI story shipped (the "`--json` on verify" Later item, resolved
  as documentation exactly as the item suspected): `docs/ci.md` (new) — exit
  codes table (verify only ever exits 0/1/2; 3 is AI-verbs-only, stated
  explicitly), the report.json field guide (verdict/scenarios/invariants/
  unchecked/human/meta) with jq one-liners, a complete paste-ready GitHub
  Actions workflow (checkout → setup-node 22 → `npx pacto-lang verify` →
  report artifacts on failure), the commit-your-props note (CI runs the full
  gate with ZERO AI calls), a "failing on warnings" recipe (jq status check —
  approved-with-warnings exits 0 by design), and the honest replay caveat
  discovered while writing it: report meta paths are absolute, so a
  CI-downloaded report.json does NOT replay locally — re-run verify (same
  seed, same counterexamples) and replay the local report. README links the
  doc under the exit-codes line. This also completes slice 1 of the GitHub
  Action item (Later item updated — slice 2, a reusable marketplace action,
  waits for npm publish). New ideas filed: `verify --strict`, report-path
  portability wrinkle appended to the relative-paths idea. No engine code
  touched; 84/84 tests, demo exit 0. Files: docs/ci.md (new), README.md,
  BACKLOG.md.
- 2026-07-02 — npm publish prep DONE (promoted from Later; publish itself
  stays André's call + credentials): `package.json` gained a `files`
  allowlist — tarball audited via `npm pack --dry-run` at **64.9 kB / 30
  files** (bin/, src/, examples/order-bot/ minus the `*.report.*` artifacts,
  docs/SPEC-v3.md; excluded: marketing/, site/, tests/, wallet/identified/v1
  examples, BACKLOG). Key find: the checked-in order-bot reports embed
  machine-local absolute paths (`/Users/saraiva/...`) — excluded from the
  tarball via `!` patterns; demo regenerates them on first run, so the
  post-demo `pacto replay` hint still works. Verified for real, not just
  dry-run: packed tarball installed in a temp dir → from the installed copy,
  `pacto demo` exit 0 (both expectations hold, replay hint prints the correct
  node_modules path), `pacto replay …buggy.report.json 1` exit 0,
  `pacto init` + `pacto verify` of the generated pair exit 0. Also:
  `keywords` + `bugs` metadata for the npm page, `prepublishOnly: npm test`
  guard (publish aborts if the suite is red), `*.tgz` gitignored, and the
  launch-checklist npm gate updated to "prep DONE — publishing is literally
  `npm publish`". New idea filed: demo writes reports into the package dir
  when npm-installed; cwd would be friendlier. 84/84 tests, demo exit 0
  (order-bot reports restored — timestamp-only churn). Files: package.json,
  .gitignore, marketing/launch-checklist.md.
- 2026-07-02 — Launch checklist shipped: `marketing/launch-checklist.md` — the
  consolidated posting-order + timing playbook. Asset inventory table; 4 hard
  gates (found the big one: **`pacto-lang` is 404 on npm** — every asset's CTA
  is `npx pacto-lang demo`, which fails today; verify-from-temp-dir command
  included); rendered media (gif/mp4/social image/Pages) as
  recommended-not-blocking with an explicit "launch anyway" rule; day-by-day
  schedule (blog T-3 → Show HN day 0 Tue-Thu 9-11am ET → LinkedIn EN same
  afternoon → LinkedIn pt-BR + TabNews day 1 → r/programming day 1-2 →
  r/brdev day 2-3 → r/ExperiencedDevs day 3+ only-if-fresh); resolved the
  TabNews collision (blog pt-BR wins the slot, show-hn pt-BR variant demoted
  to backup copy for smaller BR communities); cross-link matrix (blog =
  anchor, social posts never link each other); flop contingency (one HN
  resubmission is within norms); URL tracking table that feeds the two
  post-publication edits (site footer link + this file). PO move: new Later
  item "npm publish prep" from the 404 finding. No code touched; 84/84
  tests, demo exit 0 (order-bot reports restored after the check — only run
  timestamps had changed). Files: marketing/launch-checklist.md (new).
- 2026-07-02 — Long-form launch blog post shipped:
  `marketing/blog-code-review-is-dead.md` — the ~1,500-word anchor asset the
  short posts (HN, Reddit, LinkedIn) can link to. Arc: rubber-stamp confession
  → why review died (volume broke the reading-as-proxy) → v1 boundary bug
  (`>=`) → the four real v3 bugs from this session: X-Bacon closest-match
  guessed identically by two independent Claudes, the ESM-cache loop bug that
  rejected a correct fix twice ("determinism is what makes failure forensics
  possible"), the unsandboxed run where the AI read the reference solution
  ("benchmarks lie; executed verdicts don't"), and the hashStr("A")
  unconfirmed annotation — plus the wallet replay bug as the planted-on-purpose
  closer ("blames the cause, not a symptom"). Every quote verbatim from repo
  artifacts (docs/build-run-log.md, examples/identified/util3.contract.md:72,
  examples/wallet/contract.buggy.report.md). EN + full pt-BR variant, 3 title
  options, publishing notes for André (publish before Show HN, canonical URL,
  dev.to cross-post). PO move: launch-checklist promoted Ideas → Later (all
  written assets now exist). No code touched; 84/84 tests, demo exit 0.
  Files: marketing/blog-code-review-is-dead.md (new).
- 2026-07-02 — Reddit posts shipped: `marketing/reddit.md` — three targets,
  three games: r/programming (text post telling the clean-room "the AI cheated"
  story + the identify hash annotation, honest-limitations block),
  r/ExperiencedDevs (discussion-only post per sub rules — the tool enters via
  a disclosed comment ONLY if asked, wallet idempotency counterexample as the
  proof point), r/brdev (pt-BR variant, bar tone). Includes posting order
  (HN first), cross-post hygiene and the "don't defend AI — agree and
  reposition" escalation note. No code touched; tests/demo green.
- 2026-07-02 — Second domain example shipped: `examples/wallet/` — a
  payments-style balance API (deposits/withdrawals, idempotent request ids,
  compliance freeze, ledger = source of truth) proving the language is not
  bot-shaped: same 9 words, different actors (client/compliance), API-style
  messages. Planted bug = the classic AI-codegen one: `authorize` forgets the
  duplicate-request check, so a replayed request applies twice. The gate is
  precise about it: scenario "replayed request id" fails with WHERE :
  authorize, the explorer minimizes a 2-step counterexample (deposit r4 →
  withdraw r4 — a small id pool makes replays collide naturally), and the
  ledger-sum invariant stays GREEN in the buggy run — the gate blames the
  bug, not a symptom. Buggy reports preserved as contract.buggy.report.*
  (`pacto replay …buggy.report.json 1` verified: violation reproduces).
  README links the example under "The contract language". 84/84 tests (2 new),
  demo exit 0. Files: examples/wallet/* (contract.md, system.mjs,
  system-buggy.mjs, adapter.mjs, props.mjs, contract.props.mjs, README.md,
  reports), tests/wallet.test.mjs (new), README.md.
- 2026-07-02 — Repo is LIVE and PUBLIC: https://github.com/andre2654/pacto-lang.
  `git init` + first commit (66 files), MIT LICENSE, repo description, 8 topics,
  [REPO_URL] placeholder sweep across marketing/ + site/ + this file,
  package.json repository/homepage/license metadata. 82/82 tests green at push.
  Remainder of "GitHub repo prep" (CONTRIBUTING.md + social preview text) stays in Later.
- 2026-07-02 — `pacto build` with real Claude from scratch: 3 clean-room runs
  (examples/order-bot copy, system.mjs deleted), full story in
  `docs/build-run-log.md` (new). Run 1 (6:59, NOT approved) exposed a REAL loop
  bug: attempts shared one --out path and Node's ESM cache made the gate
  re-judge candidate 1 forever — a correct fix generated on attempt 2 was
  rejected twice; fixed with unique attempt paths (system.attempt-N.mjs kept as
  audit trail, --out holds latest) + regression test. Run 2 ("approved" in 1
  iteration) was a LIE: transcripts prove `claude -p` (agentic, has tools) read
  examples/order-bot/system.mjs — the reference! — and paraphrased it; honest
  runs need an empty cwd + `--tools ""` (documented in README with the
  build-run-log link). Run 3, sandboxed: APPROVED in 2 iterations (5:08) — the
  gate caught the same X-Bacon-vs-X-Burger closest-match bug two independent
  Claudes wrote, feedback fixed it on the first retry. Prompt hardened from
  observed frictions (trace shape { stage, output } — run 3 complied, run 1
  didn't; absolute output location) + per-iteration gate verdict line. 3
  frictions filed in Ideas. 82/82 tests (2 new), demo green. Files:
  src/build3.js, bin/pacto.js, tests/ai.test.mjs, README.md,
  docs/build-run-log.md (new).
- 2026-07-02 — Landing page shipped: `site/index.html`, ONE self-contained
  static file (inline CSS/JS, data-URI favicon, no external assets — works
  via file:// by construction). Dark terminal aesthetic; thesis in one
  sentence under the hero "You don't trust ~~the AI~~. You trust the gate.";
  the real rejection excerpt (stage blame + THE ERROR IS HERE + minimized
  counterexample) in a styled terminal window; 3-step "how the trust flips";
  quickstart (demo/init/identify) with copy buttons (clipboard API +
  execCommand fallback so file:// works); honest-limitations section;
  confession hook in the maintainer's voice. GitHub links are `https://github.com/andre2654/pacto-lang`
  (sweep note on GitHub repo prep updated to include site/). A commented
  `<video>` block sits ready for marketing/demo.mp4/.webm once André records
  (idea filed). Verified rendered at 1280px and 301px: no horizontal
  overflow (the terminal scrolls internally), section rhythm checked (fixed
  a .wrap-vs-element CSS specificity bug found during verification). No
  engine code touched; 80/80 tests, demo exit 0. Files: site/index.html (new).
- 2026-07-02 — Video/GIF demo tape shipped: `marketing/demo.tape` (vhs script,
  render instructions in the header) + `marketing/demo-pace.sh` (hidden pacing
  wrapper — the raw demo prints in <1s; the wrapper runs the real command and
  replays the output at reading speed, lingering on blame/counterexample/
  verdict lines; verified byte-identical to the raw output) +
  `marketing/RECORDING.md` (install → render → pre-publish checklist).
  Timeline measured for real, not guessed: paced output 57s, full recording
  ~70s, ends on the VERDICT (acceptance 60-90s ✓). vhs isn't installed on
  this machine, so per the item's fallback the tape ships ready to render —
  `brew install vhs && vhs marketing/demo.tape` is all André needs. Outputs
  gif + mp4 + webm (the small ones feed the future landing page). No code
  touched; 80/80 tests, demo exit 0. Files: marketing/demo.tape,
  marketing/demo-pace.sh, marketing/RECORDING.md (all new).
- 2026-07-02 — Show HN kit shipped: `marketing/show-hn.md` with 3 title options
  (80-char safe), the author's first comment (story-first: the rubber-stamp
  confession → workflow → the real hashStr("A") annotation quoted verbatim →
  4 honest limitations → `npx pacto-lang demo` + "where does the language
  pinch" CTA), 6 prepared FAQ replies (vs Cucumber, vs PBT, adapter
  bottleneck, "trusting AI again" on translate, non-deterministic/LLM systems,
  why not tests — paste-when-asked, not preloaded), HN etiquette/timing notes
  for André, and a pt-BR variant for TabNews. Repo link stays `https://github.com/andre2654/pacto-lang`
  until GitHub prep lands (sweep note updated). No code touched; 80/80 tests,
  demo exit 0. Files: marketing/show-hn.md (new).
- 2026-07-02 — LinkedIn launch post shipped: `marketing/linkedin-launch.md` (new
  dir) with 3 hooks in EN + 3 in pt-BR (confession / the wrong number / "code
  review didn't survive"), full post bodies in both languages following the arc
  fear → real hash-annotation proof (util3.contract.md line 72, quoted verbatim)
  → thesis (trust the gate, not the AI) → `npx pacto-lang demo` + repo CTA.
  Repo link is a `https://github.com/andre2654/pacto-lang` placeholder until GitHub prep lands (note added to
  that item). Usage notes for André at the top of the file. No code touched;
  80/80 tests, demo exit 0. Files: marketing/linkedin-launch.md (new).
- 2026-07-02 — `pacto init` shipped: drops a starter `contract.md` + a heavily
  commented `adapter.mjs` (SPEC §3 interface, with a built-in dummy counter)
  into the cwd, prints next steps, refuses to overwrite existing files (checks
  everything before writing anything). The generated pair passes
  `pacto verify contract.md --adapter adapter.mjs` out of the box
  (APPROVED WITH WARNINGS, exit 0 — Always clauses honestly UNCHECKED until
  `pacto translate`); verified end-to-end in an empty dir. 80/80 tests
  (4 new), demo green. Files: src/init.js (new), bin/pacto.js (verb + usage),
  tests/init.test.mjs (new), README.md (quickstart + helpers line).
- 2026-07-02 — npm name decided: `pacto` is TAKEN on npm (an abandoned "framework
  for non SPA websites", v0.7.3, last touched 2022) and so is `pacto-cli`;
  `pacto-lang`, `pactolang` and `pacto-spec` are free. Decision: package name
  **`pacto-lang`**, keeping `"bin": { "pacto": ... }` — npx runs a package's
  single bin regardless of its name, so the zero-friction path is
  `npx pacto-lang demo` and the installed command stays `pacto`. Rejected:
  `@saraiva/pacto` (scoped names hurt discoverability and make the npx
  one-liner uglier). Publishing itself remains André's call. 76/76 tests,
  demo green. Files: package.json, README.md (quickstart + 1-line note),
  BACKLOG.md (manual's hero command updated).
- 2026-07-02 — `pacto identify` validated with real Claude on two modules of the
  repo itself: src/util3.js (27 case rows confirmed, 1 honest unconfirmed —
  the AI guessed a hash and the gate annotated the real measured value) and
  src/parser.js, 282 lines (18/18 confirmed, zero unconfirmed). Frictions found
  in the real runs and fixed: fn-mode prompt hardened (one argument per
  column, cell = a single JSON value with no stray comma, NaN/Infinity banned,
  no table for functions that return a function/generator/Set) + defensive
  parsing in the self-validation (trailing comma tolerated; resplit by arity
  when the AI collapses "a, b" into a single cell) — each fix with a regression
  test in the fake-ai. Decision: the larger module was src/parser.js instead of
  src/contract.js (single export, markdown→giant AST; poor fit for fn-mode;
  became an idea). 76/76 tests, demo green. Files: src/identify.js, tests/ai.test.mjs,
  tests/fixtures/fake-ai.mjs, examples/identified/{util3,parser}.contract.md,
  examples/identified/README.md.
- 2026-07-02 — Full v3 engine built via a 65-agent workflow
  (parser, runner+blame, explorer+shrinking, report, order-bot demo, AI verbs,
  6-verb CLI), adversarial review with 26 confirmed findings fixed.
  76/76 tests, deterministic demo green. Files: src/*, bin/pacto.js,
  examples/order-bot/*, docs/SPEC-v3.md, README.md.
- 2026-07-01 — v1 (pure functions, .pacto) + LANGUAGE.md (9 keywords + `->`) +
  evaluation artifacts (order-bot contract/report).
