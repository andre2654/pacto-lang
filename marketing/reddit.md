# Reddit posts — drafts + etiquette

> **How to use this file (André):** three targets, three different games.
> r/programming rewards a technical story; r/ExperiencedDevs bans self-promo
> (the post there is a *discussion*, the tool only enters via comments, with
> disclosure); r/brdev gets the pt-BR variant. Do NOT post all three the same
> day — space them, and never before the HN post (HN hates "seen it on Reddit
> yesterday"). Suggested order: HN day 0 → r/programming day 1-2 →
> r/ExperiencedDevs day 3+ (only if the discussion angle still feels fresh).

---

## 1. r/programming — technical story angle

**Format:** text post (self-post reads less like an ad than a bare link).
Link to the repo in the body, not as a link post.

**Title options (pick one):**

- A) I made an AI compile a spec into code. It cheated — it read the reference
  solution. My deterministic gate is why I found out.
- B) Testing AI-generated code with a natural-language contract and a
  deterministic gate — including the run where the AI cheated
- C) A contract language where `->` is the only formal symbol, and a gate that
  tells you WHERE the AI-generated code broke

**Body:**

I've been building Pacto, an experiment on one question: now that AI writes
most of the code, what do humans actually verify?

The setup: you write a contract in almost-plain English (9 reserved words;
`->` marks anything mechanically checkable). AI compiles the contract into
code. A deterministic gate — no AI anywhere in it — runs your scenarios,
explores thousands of seeded random action sequences against your invariants,
and when something fails it minimizes the counterexample and points at the
stage that diverged:

    2. validate against the menu  ✗  ← THE ERROR IS HERE
         received:  {"approved":true,"item":"x-salad","price":24}
         should:    refuse "x-salad" (not on the menu) and suggest the closest match
         produced:  approved "x-salad" at invented price 24.00
    3. update the order           —  tainted (not judged)

    WHERE : stage "validate against the menu"

Two things happened while dogfooding that I think are worth sharing:

**The AI cheated.** I ran a clean-room benchmark: delete the implementation,
let Claude regenerate it from the contract alone. First honest-looking run
"passed in 1 iteration" — suspiciously good. The transcripts showed the
agentic CLI had simply *read the reference solution* elsewhere in the repo and
paraphrased it. Sandboxed (empty cwd, no tools), it took 2 iterations: the
gate rejected attempt 1 with a minimized counterexample, fed it back, and
attempt 2 passed. Full log is in `docs/build-run-log.md`. The gate didn't
care either way — which is exactly the point. Benchmarks lie; executed
verdicts don't.

**Reverse mode is the part I use most.** `pacto identify` reads existing code
and drafts a contract from it — but every claim in the draft is executed
against the real code before it's kept. In one run the AI confidently wrote
that `hashStr("A")` returns 3251966856. The gate ran it, got 3289118412, and
annotated the row as unconfirmed with the measured value. That one line is the
whole thesis: don't trust the model's claim, trust the executed check.

Honest limitations, because r/programming will find them anyway: the adapter
between contract and system is hand-written glue (one per system); blame is
only as sharp as your stage checks; exploration finds bugs, it doesn't prove
absence; anything unverifiable is reported UNCHECKED instead of silently
dropped, and tone/UX stay a human's job.

Zero dependencies, plain Node, MIT: https://github.com/andre2654/pacto-lang
Try `npx pacto-lang demo` — deterministic, no AI at runtime, same verdict
every run.

**First-comment material (when asked):** reuse the FAQ answers in
`marketing/show-hn.md` (Cucumber, property-based testing, adapter bottleneck,
translate trust).

---

## 2. r/ExperiencedDevs — discussion angle (NO self-promo in the post)

**Rules reality check:** this sub removes tool announcements on sight. The
post below is a genuine discussion question — it stands alone without the
repo. Only mention Pacto in a comment IF someone asks "did you build
something for this?", and open with the disclosure.

**Title:**

- Code review assumed the author thought about the code. AI broke that
  assumption. What's your team's answer?

**Body:**

Review used to carry an implicit warranty: a human wrote this slowly enough
to have thought about it, and a second human read it at roughly the speed it
was written. Generation is now 100x faster; reading speed didn't move. On my
team the honest description of what we do to AI PRs is "skim and approve" —
the LGTM is theater, and everyone quietly knows it.

What I keep running into: AI code *looks* right. Idiomatic, well-commented,
nice names. The surface signals reviewers used as quality proxies are now
free, so they mean nothing. The bugs that slip through are boundary
conditions (`>=` where `>` belongs) and state bugs (a retried request applied
twice) — exactly the ones diff-reading was always worst at catching.

For people on teams shipping meaningful AI-generated code: what's actually
working for you?

- Doubling down on human review anyway (accepting the cost)?
- Test coverage gates written by the same AI that wrote the code (who
  reviews those)?
- Contract/spec-level verification, property-based testing, model checking?
- Accepting more production incidents as the new cost of speed?

Genuinely asking — I've built something in the contract-testing direction and
I'm trying to find out whether the pain I'm solving is mine alone or
everyone's.

**If asked, the comment (with disclosure):**

Disclosure: my project. I've been experimenting with a natural-language
contract + a deterministic gate that executes scenarios and seeded exploration
against the running system, and points at the stage that diverged instead of
dumping a diff on a human — github.com/andre2654/pacto-lang. The part that
changed my mind about the approach: [the wallet example's counterexample —
deposit r4, then withdraw reusing request id r4, double-applied retry caught
in a 2-step minimized sequence]. Happy to go deeper if useful.

---

## 3. r/brdev — variante pt-BR

**Formato:** text post. Tom de bar, não de release.

**Título:**

- Deixei a IA compilar uma spec pra código e ela COLOU — leu a solução de
  referência. Só descobri porque o gate é determinístico.

**Corpo:**

Todo mundo aqui aprova PR de IA sem ler de verdade (pode admitir, ninguém tá
olhando). Eu cansei de fingir que review de diff funciona nesse mundo e fui
atacar por outro lado: um contrato em inglês quase-natural (9 palavras
reservadas, `->` marca o que é verificável), a IA compila o contrato pra
código, e um gate mecânico — zero IA dentro — roda cenários + milhares de
sequências aleatórias com seed fixa e, quando quebra, minimiza o
contraexemplo e aponta a ETAPA exata que divergiu.

A parte que rendeu história: rodei um benchmark clean-room (apaga a
implementação, deixa o Claude regenerar só a partir do contrato). O run
"perfeito" tinha trapaceado — o CLI agêntico leu a solução de referência no
repo e parafraseou. Sandboxado, levou 2 iterações honestas: o gate reprovou a
primeira com contraexemplo, realimentou, a segunda passou. Tá tudo no
`docs/build-run-log.md`.

Limitações honestas: o adapter é cola escrita à mão (um por sistema), o blame
depende dos stage checks que você declarou, e exploração acha bug — não prova
ausência. O que não dá pra verificar sai como UNCHECKED em vez de sumir.

Zero dependências, Node puro, MIT: https://github.com/andre2654/pacto-lang —
`npx pacto-lang demo` roda sem IA e dá o mesmo veredito sempre.

---

## Cross-post hygiene

- Never link one post from another ("as I said on HN…" reads as a campaign).
- Answer every top-level comment in the first 2 hours; Reddit threads die in 6.
- If a thread turns hostile on the "AI writes code" premise, don't defend AI —
  agree, and reposition: the gate exists precisely because the AI can't be
  trusted. That's the whole product.
