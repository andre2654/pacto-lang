# Show HN post

> **How to use this file (André):**
> 1. On HN, a Show HN submits the repo URL with the title — the text field is
>    ignored when a URL is present. Post the **first comment** (below) yourself,
>    immediately after submitting. That comment is where the story lives.
> 2. Replace `https://github.com/andre2654/pacto-lang` with the real GitHub URL once the repo is published
>    (the "GitHub repo prep" item in BACKLOG.md → Later). Do not post before that.
> 3. The FAQ answers are NOT part of the first comment. They are prepared
>    replies — paste each one only when someone actually asks. Adapt the first
>    sentence to quote the commenter if it flows better.
> 4. Timing: Tuesday–Thursday, 9–11am US Eastern is the usual window. Stay
>    online for the first two hours and answer fast — early replies decide the
>    thread. Never ask anyone to upvote (HN detects and buries that).
> 5. The `<!-- unconfirmed -->` block is real output from
>    `examples/identified/util3.contract.md`, line 72. Don't paraphrase it.
> 6. The pt-BR variant at the bottom is for TabNews (tabnews.com.br) or other
>    Brazilian communities — separate post, same honesty, not for HN.

---

## Title (pick one — HN limit is 80 chars)

**Primary**
> Show HN: Pacto – An executable spec language for AI-generated code

**Alt A (workflow angle)**
> Show HN: Pacto – Approve the contract, not the AI's code

**Alt B (gate angle)**
> Show HN: Pacto – A deterministic gate that decides if AI code honors the spec

URL: `https://github.com/andre2654/pacto-lang`

---

## First comment (post right after submitting)

Hi HN — I built Pacto because I caught myself approving AI-generated code I
hadn't read. Not skimmed — hadn't read. The volume turned "review" into a
rubber stamp, and I was supposedly the quality bar.

Pacto flips where the trust goes:

1. I write a contract in Markdown — prose plus tables, 9 reserved words. This
   is the only artifact a human has to read and approve.
2. AI compiles the contract into code (`pacto build`).
3. A deterministic gate — no AI, no network, fixed seed — verifies the code
   against the contract (`pacto verify`). It executes every scenario as an
   exact trace, generates hundreds of seeded action sequences to attack the
   `always` invariants, shrinks failures to minimized counterexamples, and
   assigns blame to a stage of the flow — the report literally prints
   "THE ERROR IS HERE", plus the source location via compilation provenance.

Anything the gate cannot check is reported as UNCHECKED — explicit, never
silent. Timing, tone, production behavior land in a HUMAN section, because
pretending a tool verifies those would be lying.

The moment that convinced me this works: I pointed `pacto identify` (it
reverse-engineers a draft contract from existing code) at a hashing module in
my own repo. The AI produced a clean table of inputs and outputs, and one row
confidently claimed hashStr("A") returns 3251966856 — sitting right next to
four rows that were correct. Every claimed row is executed against the real
code before the draft is written, and that one didn't survive. It got
annotated in place:

    <!-- unconfirmed: | "A" | 3251966856 | — expected 3251966856, got 3289118412 -->

The AI guessed. The gate measured. That annotation is the whole product in
one line.

Honest limitations, so you don't have to dig for them:

- The adapter is hand-written glue (create/setup/act plus observers), one per
  system. No adapter, no gate. It's the part I most want to shrink.
- `always` clauses are prose, so an AI translates them into mechanical
  predicates. The translation is validated mechanically (shape, clause
  matching, smoke run) and cached in your repo, but its meaning still needs a
  human audit — the report prints every translation under "AI translation
  (audit me)".
- Exploration samples (300 seeded sequences by default). It finds bugs; it
  does not prove their absence. No mutation testing yet to calibrate how much
  the gate actually catches.
- JavaScript/ESM only today. Zero dependencies, Node >= 18.

Try it without installing anything: `npx pacto-lang demo`. It verifies one
contract — a WhatsApp order bot for a burger shop — against a buggy
implementation and a fixed one. You watch the gate reject the first, localize
the planted bug to the exact stage, minimize a 2-step counterexample, and
approve the second. Same seed, same verdict, every time.

If you try one thing beyond the demo: write a contract for YOUR system and
tell me where the language pinches. That's the feedback I need most.

---

## FAQ — prepared replies (paste when asked, not before)

**Q1. How is this different from Cucumber/Gherkin?**

In Cucumber the .feature file is thin and the truth lives in the step
definitions — code someone still has to write and review. In Pacto the
contract is the substantive artifact: `->` observations are compared
mechanically against the adapter's observers, no step definitions. And the
gate does things Gherkin runners don't: seeded model exploration of
invariants, shrinking counterexamples, stage-level blame, and an explicit
UNCHECKED class. Scenarios check the cases you thought of; the explorer hunts
for the ones you didn't.

**Q2. Isn't this just property-based testing with extra steps?**

The exploration engine is PBT-flavored on purpose — seeded random action
sequences plus shrinking. Three differences: the properties come from prose
`always` clauses in a human-approved contract (an AI translates them, you
audit a few lines of predicate instead of writing generators); failures come
back with stage-level blame tied to the flow, not just a counterexample; and
PBT is one layer of three (exact scenario traces, exploration, and honest
UNCHECKED/HUMAN accounting), not the product.

**Q3. Isn't the hand-written adapter the bottleneck?**

Yes. One adapter per system, written by a human. Two things keep it tolerable:
it's small (the order-bot adapter is 84 lines — create/setup/act plus
observers), and it's exactly the part I WANT a human to write, because it's
the trusted computing base — if the adapter lies, the gate lies. A generic
HTTP adapter (baseURL + action mapping) is on the roadmap, but I won't
pretend the problem is gone.

**Q4. "Trust the gate, not the AI" — but an AI translates the invariants.
Isn't that trusting AI again?**

The trust moves; it doesn't vanish. It moves from "a generated implementation
I'll never fully read" to "a handful of predicate functions, cached in the
repo, validated mechanically, printed in every report with 'audit me' on
them". Auditing ten lines of predicate is a job a human can actually do on a
Tuesday. Auditing the whole generated codebase is the job that already failed
— that's why I built this.

**Q5. What if my system is non-deterministic, or calls an LLM at runtime?**

The gate is deterministic (fixed seed); the system under test only needs to
be observable through the adapter, not pure. If your system calls an LLM at
runtime, you gate the deterministic scaffolding around it — state, totals,
transitions — and the generative part lands in UNCHECKED/HUMAN. I'd argue
that's the honest answer, not a limitation of the framing.

**Q6. Why not just write tests?**

Two reasons. The contract does double duty: it's the input to compilation
(`pacto build` iterates the AI against the gate until approved), so spec and
verification share one source — a test suite can't compile itself into the
system. And a contract is readable by people who don't write code: the
product owner can approve "a paid order never changes its value", and that
sentence IS the artifact being enforced, not a comment above a test that may
have drifted.

---

## pt-BR variant — TabNews / Brazilian communities (NOT for HN)

**Título:**
> Pacto: uma linguagem de spec executável para código gerado por IA — você aprova o contrato, não o código

**Corpo:**

Eu me peguei aprovando código gerado por IA que eu não tinha lido. Não é "li
por cima" — eu não li. O volume transformou "revisar" em carimbar, e eu que
deveria ser a barreira de qualidade.

O Pacto inverte onde mora a confiança:

1. Eu escrevo um contrato em Markdown — prosa e tabelas, 9 palavras
   reservadas. É o único artefato que um humano precisa ler e aprovar.
2. A IA compila o contrato em código (`pacto build`).
3. Um gate determinístico — sem IA, sem rede, seed fixa — verifica o código
   contra o contrato (`pacto verify`): executa cada cenário como trace exato,
   gera centenas de sequências de ações com seed para atacar os invariantes,
   minimiza contraexemplos e aponta a culpa na etapa exata do flow — o
   relatório imprime literalmente "THE ERROR IS HERE".

O que o gate não consegue checar, ele reporta como UNCHECKED — explícito,
nunca silencioso.

O momento que me convenceu: apontei o `pacto identify` (engenharia reversa de
contrato a partir de código existente) para um módulo de hash do meu próprio
repo. A IA produziu uma tabela limpa, e uma linha afirmava com confiança que
hashStr("A") retorna 3251966856. Toda linha é executada contra o código real
antes do draft ser gravado — essa não sobreviveu e foi anotada no arquivo:

    <!-- unconfirmed: | "A" | 3251966856 | — expected 3251966856, got 3289118412 -->

A IA chutou. O gate mediu.

Limitações honestas: o adapter é cola escrita à mão (um por sistema); a
tradução dos invariantes pela IA precisa de auditoria humana (o relatório
imprime cada tradução com "audit me"); a exploração acha bugs, não prova a
ausência deles; só JavaScript/ESM por enquanto.

Teste sem instalar nada: `npx pacto-lang demo` — o gate rejeita uma
implementação com bug plantado, localiza a etapa exata e aprova a corrigida.
Mesma seed, mesmo veredito, sempre.

Se for testar uma coisa só: escreva um contrato pro SEU sistema e me conta
onde a linguagem aperta. Repo: `https://github.com/andre2654/pacto-lang`
