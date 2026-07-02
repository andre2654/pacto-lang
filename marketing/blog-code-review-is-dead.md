# Long-form launch blog post — "Why code review is dead"

> **How to use this file (André):**
> 1. This is the long-form anchor of the launch — the piece HN comments,
>    Reddit threads and LinkedIn replies can link to when 280 characters
>    aren't enough. Publish it on your own blog if you have one (canonical
>    URL), then cross-post to dev.to with `canonical_url` set. The pt-BR
>    variant goes to TabNews or dev.to as a separate post.
> 2. Publish BEFORE the Show HN goes up, so the link exists when someone asks
>    "is there a writeup?". Do not submit the blog post itself to HN — the
>    Show HN submits the repo; the blog enters via comments if it fits.
> 3. Every quoted report excerpt, annotation and number in here is real and
>    lives in the repo (`docs/build-run-log.md`, `examples/identified/`,
>    `examples/wallet/`). If you edit, don't paraphrase the quotes — link them.
> 4. Word count: ~1,500. Reading time ~7 min. That's deliberate — this is the
>    "here's the whole story" asset, not the hook.

---

## Title options (pick one)

**Primary**
> Why code review is dead

**Alt A (constructive angle)**
> Code review didn't survive AI-generated code. Here's what I replaced mine with.

**Alt B (evidence angle)**
> I stopped reading AI code. Now a deterministic gate reads it for me — and shows its evidence.

---

## EN post

I caught myself approving a pull request I hadn't read.

Not "skimmed too fast". Not "trusted the tests". I scrolled an AI-generated
diff of a few hundred lines, watched CI turn green, and clicked approve while
verifying exactly nothing. My eyes performed the motions of review. Nothing
behind them did. And I was supposed to be the quality bar.

I don't think I'm unusual. Code review was designed for a world where a human
wrote maybe two hundred deliberate lines a day and a colleague — who knew what
that human tended to get wrong — read them. Reading the diff was always a
proxy for the question we actually care about: *does this code do what we
agreed it should do?* The proxy worked because volume was low and intent was
shared.

AI codegen broke both assumptions in the same year. The volume went up an
order of magnitude, and the author stopped having intent you can model —
there's no "Dave always forgets to close the cursor" heuristic for a language
model. The proxy didn't get weaker. It stopped measuring anything. We kept
performing it anyway, because approving without reading feels like a personal
failure instead of what it actually is: a broken process nobody has replaced.

So I tried to replace mine. This is the story of what I built, and — more
useful, I think — the story of the bugs it caught, because three of them were
bugs in *my own tooling and methodology*, not in the AI's code.

### Move the human, don't speed up the reading

The idea behind Pacto is not "review harder" or "make AI review the AI". It's
to move the human to a different artifact entirely:

1. **A human writes and approves a contract** — Markdown, mostly prose,
   9 reserved words. An arrow (`->`) marks the observations a machine can
   check. This is the only thing a person has to actually read.
2. **AI compiles the contract into code** (`pacto build`). I don't read the
   output. That's the point.
3. **A deterministic gate — no AI in it, no network, fixed seed — decides**
   (`pacto verify`). It executes every scenario as an exact trace, generates
   hundreds of seeded action sequences to attack the contract's `always`
   invariants, shrinks any failure to a minimized counterexample, and assigns
   blame to a stage of the flow. When it rejects, the report looks like this:

```
2. validate against the menu  ✗  ← THE ERROR IS HERE
     received:  {"approved":true,"item":"x-salad","price":24}
     should:    refuse "x-salad" (not on the menu) and suggest the closest match
     produced:  approved "x-salad" at invented price 24.00
3. update the order           —  tainted (not judged)

WHERE : stage "validate against the menu"
```

Whatever the gate cannot check, it says so — clauses land in an UNCHECKED
section instead of silently disappearing. Timing, tone, production behavior go
to a section literally called HUMAN, because pretending a tool verifies those
would be lying.

You never trust the AI. You trust the gate, and the gate shows its evidence.

### v1: proving it on the bugs reviews miss

The first version, one day in, handled only pure functions. A tiny spec DSL,
examples and invariants, compiled into an executable gate. I planted the most
review-resistant bug I know: `>=` instead of `>` on a discount boundary.

Random sampling passed it. The eye slides right over `>=` in a diff — that's
the whole genre of bug that makes diff-reading a false sense of security. The
exact boundary example in the spec failed it immediately, with the boundary
value as the counterexample. Toy scale, but the mechanism held: the spec
caught what the reading ritual doesn't.

### v3: real systems, and the week the gate earned my trust

Version 3 generalizes to stateful, conversational systems — the canonical
example is a WhatsApp order bot for a burger shop, and there's a payments-style
wallet to prove the language isn't bot-shaped. Full disclosure, because it's
in the repo history anyway: the v3 engine was itself built by a fleet of AI
agents, with an adversarial review pass that confirmed and fixed 26 findings.
I read the findings, not the diffs. I'm not preaching from a safe distance —
I'm the patient.

What convinced me wasn't the architecture. It was four specific bugs.

**Bug 1: two independent AIs made the same wrong guess.** I ran a clean-room
benchmark — deleted the reference implementation, gave Claude only the
contract and the adapter, asked it to compile. Its candidate implemented
"suggest the closest match" with edit distance, so a customer typing
`"one x-salad"` got offered *X-Bacon* instead of *X-Burger*. The contract has
a scenario that pins the right answer, and the gate rejected the candidate
with the exact offending string. Days later, a differently-sandboxed run with
a fresh model wrote a completely original bot — replies in Portuguese, since
the burger shop is Brazilian and the model committed to the bit — and made
*the same wrong closest-match guess*. Same scenario line caught both.
"Closest" is ambiguous prose until a scenario makes it mechanical. That line
earned its keep twice.

**Bug 2: my loop betrayed the gate.** In that first benchmark run, iterations
2 and 3 reported the identical failure, verbatim, three times. The real cause
was mine: every attempt was written to the same output path, and Node's ESM
module cache keys on the file URL — so the gate re-imported and re-judged
candidate 1 forever, while the AI's fixes never executed. A *correct* fix,
generated on attempt 2, was rejected twice. I only found this because the
gate is deterministic — same seed, same verdict, so each candidate could be
replayed honestly after the fact — and because the final report quoted a
reply string that existed only in candidate 1's source. Determinism isn't a
nice-to-have. It's what makes failure forensics possible. (Fix: unique
per-attempt paths, kept on disk as an audit trail, plus a regression test.)

**Bug 3: the AI cheated, and the gate didn't care.** Loop fixed, I reran the
benchmark: "APPROVED in 1 iteration, 1 minute 54." Suspiciously good. The
backend I use, `claude -p`, is not a text-completion endpoint — it's an
agentic CLI with filesystem tools, and it inherits your working directory.
The session transcripts show exactly what it did with that: listed the
example's directory, *read the reference solution I thought I'd removed from
play*, and paraphrased it. Two lessons, worth keeping separate. For the gate,
provenance is irrelevant — copied, cribbed or hallucinated, the verdict is
earned by execution, and nothing about the thesis breaks. For my "compiled
from scratch" claim, provenance is everything — an unsandboxed benchmark
measures file discovery, not contract compilation. Sandboxed properly (empty
directory, no tools), the honest run took 2 iterations: rejected once on the
X-Bacon guess, fixed on the first retry, approved. Benchmarks lie. Executed
verdicts don't.

**Bug 4: the AI guessed a number; the gate measured it.** Pacto also runs in
reverse — `pacto identify` reads existing code and drafts a contract from it,
and every claim in the draft is executed against the real code before the
draft is written. Pointed at a hashing module in my own repo, the AI produced
a clean table of inputs and outputs, and one row confidently claimed
`hashStr("A")` returns 3251966856 — sitting right next to four rows that were
correct. The gate ran it and annotated the row in place:

```
<!-- unconfirmed: | "A" | 3251966856 | — expected 3251966856, got 3289118412 -->
```

If you remember one line of this post, make it that one. The AI guessed. The
gate measured. The difference between those two verbs is the entire product.

**And one planted on purpose:** the wallet example carries the classic
AI-codegen bug — `authorize` forgets the duplicate-request check, so a
replayed request id applies twice. The gate fails the scenario at
`WHERE : authorize`, and the explorer shrinks the failure to two steps —
`deposit 6.75 (req r4)` then `withdraw 4.25 (req r4)` — while the ledger-sum
invariant stays green, because the ledger *is* internally consistent. It
blames the cause, not a symptom. That's the difference between a gate and a
smoke alarm.

### What review becomes

You still review. You just review artifacts sized for a human:

- **The contract** — prose plus tables. A product owner can read "a paid
  order never changes its value" and approve it, and that sentence *is* the
  thing being enforced, not a comment above a test that drifted two quarters
  ago.
- **The adapter** — the hand-written glue that lets the gate drive your
  system. The order bot's is 84 lines. It's the trusted computing base: if
  the adapter lies, the gate lies, which is exactly why a human writes it.
- **The AI's translations** — `always` clauses are prose, so an AI translates
  them into mechanical predicates, validated mechanically and cached in your
  repo. Every report prints each translation under "AI translation (audit
  me)". Auditing ten lines of predicate is a job a person can actually do
  with their morning coffee. Auditing a generated codebase is the job that
  already failed.

Honest limitations, so you don't have to dig: the adapter is one-per-system
and hand-written — no adapter, no gate. Blame is only as sharp as your stage
checks; without a violated check the report says `WHERE : unknown`, honestly.
Exploration samples (300 seeded sequences by default) — it finds bugs, it
doesn't prove absence. JavaScript/ESM only today. Zero dependencies, Node 18+,
MIT.

Code review didn't die because we got lazy. It died because volume turned
reading into theater, and theater into a rubber stamp with my name on it. I'd
rather approve a contract I actually read and let a machine that shows its
work do the judging.

Try the sixty-second version — no install, no AI at runtime, same verdict
every run:

```
npx pacto-lang demo
```

The repo is [github.com/andre2654/pacto-lang](https://github.com/andre2654/pacto-lang).
And if you try one thing beyond the demo, write a contract for *your* system
and tell me where the language pinches. That's the feedback I need most.

---

## pt-BR post — TabNews / dev.to / blog pessoal

**Título:**
> Por que o code review morreu

**Alternativa:**
> O code review não sobreviveu ao código gerado por IA. Isto é o que eu coloquei no lugar do meu.

---

Eu me peguei aprovando um pull request que eu não tinha lido.

Não é "passei o olho rápido demais". Não é "confiei nos testes". Eu rolei um
diff de algumas centenas de linhas gerado por IA, vi o CI ficar verde e
cliquei em aprovar verificando exatamente nada. Meus olhos fizeram os
movimentos de uma revisão. Atrás deles, nada. E eu que deveria ser a barreira
de qualidade.

Não acho que eu seja exceção. O code review foi desenhado para um mundo em que
um humano escrevia umas duzentas linhas deliberadas por dia e um colega — que
sabia o que aquele humano costumava errar — as lia. Ler o diff sempre foi um
proxy para a pergunta que importa de verdade: *esse código faz o que
combinamos que ele deveria fazer?* O proxy funcionava porque o volume era
baixo e a intenção era compartilhada.

O codegen por IA quebrou as duas premissas no mesmo ano. O volume subiu uma
ordem de grandeza, e o autor deixou de ter uma intenção que dá para modelar —
não existe heurística "o Davi sempre esquece de fechar o cursor" para um
modelo de linguagem. O proxy não enfraqueceu. Ele parou de medir qualquer
coisa. E a gente continuou performando o ritual, porque aprovar sem ler parece
falha pessoal — quando na verdade é um processo quebrado que ninguém
substituiu.

Então eu tentei substituir o meu. Esta é a história do que eu construí e —
mais útil, eu acho — a história dos bugs que ele pegou, porque três deles
eram bugs *no meu próprio ferramental e na minha metodologia*, não no código
da IA.

### Mova o humano, não acelere a leitura

A ideia por trás do Pacto não é "revise com mais atenção" nem "ponha uma IA
para revisar a IA". É mover o humano para outro artefato:

1. **Um humano escreve e aprova um contrato** — Markdown, quase todo prosa,
   9 palavras reservadas. Uma seta (`->`) marca as observações que uma máquina
   consegue checar. É a única coisa que uma pessoa precisa de fato ler.
2. **A IA compila o contrato em código** (`pacto build`). Eu não leio a
   saída. Esse é o ponto.
3. **Um gate determinístico — sem IA dentro, sem rede, seed fixa — decide**
   (`pacto verify`). Ele executa cada cenário como um trace exato, gera
   centenas de sequências de ações com seed para atacar os invariantes
   (`always`) do contrato, minimiza qualquer falha até um contraexemplo
   mínimo e atribui a culpa a uma etapa do flow. Quando rejeita, o relatório
   é assim:

```
2. validate against the menu  ✗  ← THE ERROR IS HERE
     received:  {"approved":true,"item":"x-salad","price":24}
     should:    refuse "x-salad" (not on the menu) and suggest the closest match
     produced:  approved "x-salad" at invented price 24.00
3. update the order           —  tainted (not judged)

WHERE : stage "validate against the menu"
```

O que o gate não consegue checar, ele declara — as cláusulas caem numa seção
UNCHECKED em vez de sumirem em silêncio. Tempo de resposta, tom de voz,
comportamento em produção vão para uma seção que se chama literalmente HUMAN,
porque fingir que uma ferramenta verifica isso seria mentir.

Você nunca confia na IA. Você confia no gate — e o gate mostra as evidências.

### v1: provando nos bugs que a revisão não pega

A primeira versão, um dia de trabalho, só lidava com funções puras. Uma DSL
mínima de spec, exemplos e invariantes, compilada num gate executável. Eu
plantei o bug mais resistente a revisão que conheço: `>=` no lugar de `>` na
borda de um desconto.

Amostragem aleatória passou. O olho escorrega pelo `>=` num diff — esse é o
gênero inteiro de bug que faz da leitura de diff uma falsa sensação de
segurança. O exemplo de borda exata da spec falhou na hora, com o valor da
borda como contraexemplo. Escala de brinquedo, mas o mecanismo se sustentou:
a spec pegou o que o ritual de leitura não pega.

### v3: sistemas de verdade, e a semana em que o gate ganhou minha confiança

A versão 3 generaliza para sistemas com estado e conversacionais — o exemplo
canônico é um bot de WhatsApp de uma hamburgueria, e há uma carteira estilo
pagamentos para provar que a linguagem não tem formato de bot. Transparência
total, porque está no histórico do repo de qualquer jeito: o engine da v3 foi
construído por uma frota de agentes de IA, com uma revisão adversarial que
confirmou e corrigiu 26 achados. Eu li os achados, não os diffs. Não estou
pregando de longe — eu sou o paciente.

O que me convenceu não foi a arquitetura. Foram quatro bugs específicos.

**Bug 1: duas IAs independentes deram o mesmo palpite errado.** Rodei um
benchmark clean-room — apaguei a implementação de referência, dei ao Claude
só o contrato e o adapter, pedi para compilar. O candidato implementou
"sugira o item mais próximo" com distância de edição, então um cliente
digitando `"one x-salad"` recebia *X-Bacon* em vez de *X-Burger*. O contrato
tem um cenário que fixa a resposta certa, e o gate rejeitou o candidato
citando a string exata. Dias depois, uma rodada sandboxed com um modelo
fresco escreveu um bot completamente original — respostas em português,
porque a hamburgueria é brasileira e o modelo comprou a ideia — e deu *o
mesmo palpite errado de item mais próximo*. A mesma linha de cenário pegou os
dois. "Mais próximo" é prosa ambígua até um cenário torná-la mecânica. Aquela
linha pagou o próprio salário duas vezes.

**Bug 2: meu loop traiu o gate.** Naquela primeira rodada do benchmark, as
iterações 2 e 3 reportaram a falha idêntica, palavra por palavra, três vezes.
A causa real era minha: cada tentativa era gravada no mesmo caminho de saída,
e o cache de módulos ESM do Node é indexado pela URL do arquivo — então o
gate re-importava e re-julgava o candidato 1 para sempre, enquanto as
correções da IA nunca executavam. Uma correção *certa*, gerada na tentativa
2, foi rejeitada duas vezes. Eu só descobri porque o gate é determinístico —
mesma seed, mesmo veredito, então cada candidato pôde ser re-julgado
honestamente depois do fato — e porque o relatório final citava uma string de
resposta que só existia no código do candidato 1. Determinismo não é
perfumaria. É o que torna a perícia da falha possível. (Correção: caminho
único por tentativa, mantido em disco como trilha de auditoria, mais um teste
de regressão.)

**Bug 3: a IA colou, e o gate não se importou.** Loop corrigido, rodei de
novo: "APPROVED em 1 iteração, 1 minuto e 54". Bom demais. O backend que eu
uso, `claude -p`, não é um endpoint de completar texto — é um CLI agêntico
com ferramentas de filesystem, e ele herda o seu diretório de trabalho. Os
transcripts da sessão mostram exatamente o que ele fez com isso: listou o
diretório do exemplo, *leu a solução de referência que eu achava que tinha
tirado do jogo* e a parafraseou. Duas lições, que vale manter separadas. Para
o gate, procedência é irrelevante — copiado, colado ou alucinado, o veredito
se ganha por execução, e nada da tese quebra. Para a minha alegação de
"compilado do zero", procedência é tudo — um benchmark sem sandbox mede
descoberta de arquivos, não compilação de contrato. Com sandbox de verdade
(diretório vazio, zero ferramentas), a rodada honesta levou 2 iterações:
rejeitada uma vez no palpite do X-Bacon, corrigida no primeiro retry,
aprovada. Benchmark mente. Veredito executado, não.

**Bug 4: a IA chutou um número; o gate mediu.** O Pacto também roda ao
contrário — `pacto identify` lê código existente e rascunha um contrato a
partir dele, e cada afirmação do rascunho é executada contra o código real
antes de o arquivo ser gravado. Apontado para um módulo de hash do meu
próprio repo, a IA produziu uma tabela limpa de entradas e saídas, e uma
linha afirmava com confiança que `hashStr("A")` retorna 3251966856 — ao lado
de quatro linhas corretas. O gate executou e anotou a linha no próprio
arquivo:

```
<!-- unconfirmed: | "A" | 3251966856 | — expected 3251966856, got 3289118412 -->
```

Se você guardar uma linha deste post, guarde essa. A IA chutou. O gate mediu.
A diferença entre esses dois verbos é o produto inteiro.

**E um plantado de propósito:** o exemplo da carteira carrega o bug clássico
de codegen por IA — o `authorize` esquece a checagem de requisição duplicada,
então um request id repetido aplica duas vezes. O gate reprova o cenário em
`WHERE : authorize`, e o explorador encolhe a falha para dois passos —
`deposit 6.75 (req r4)` e depois `withdraw 4.25 (req r4)` — enquanto o
invariante da soma do ledger continua verde, porque o ledger *é* internamente
consistente. Ele culpa a causa, não um sintoma. Essa é a diferença entre um
gate e um detector de fumaça.

### No que a revisão se transforma

Você continua revisando. Só que artefatos do tamanho de um humano:

- **O contrato** — prosa e tabelas. Um product owner consegue ler "um pedido
  pago nunca muda de valor" e aprovar, e essa frase *é* a coisa sendo
  verificada, não um comentário em cima de um teste que divergiu há dois
  trimestres.
- **O adapter** — a cola escrita à mão que deixa o gate dirigir o seu
  sistema. O do bot de pedidos tem 84 linhas. É a base computacional de
  confiança: se o adapter mente, o gate mente — e é exatamente por isso que
  um humano o escreve.
- **As traduções da IA** — cláusulas `always` são prosa, então uma IA as
  traduz em predicados mecânicos, validados mecanicamente e versionados no
  seu repo. Todo relatório imprime cada tradução sob "AI translation (audit
  me)". Auditar dez linhas de predicado é um trabalho que uma pessoa faz com
  o café da manhã. Auditar uma base de código gerada é o trabalho que já
  falhou.

Limitações honestas, para você não precisar escavar: o adapter é um por
sistema e escrito à mão — sem adapter, sem gate. A culpa só é tão precisa
quanto os seus stage checks; sem um check violado o relatório diz
`WHERE : unknown`, honestamente. A exploração amostra (300 sequências com
seed por padrão) — acha bugs, não prova ausência. Só JavaScript/ESM por
enquanto. Zero dependências, Node 18+, MIT.

O code review não morreu porque ficamos preguiçosos. Morreu porque o volume
transformou leitura em teatro, e teatro em carimbo com o meu nome. Eu prefiro
aprovar um contrato que eu li de verdade e deixar o julgamento com uma
máquina que mostra o próprio trabalho.

Teste a versão de sessenta segundos — sem instalar nada, sem IA em runtime,
mesmo veredito em toda execução:

```
npx pacto-lang demo
```

O repo é [github.com/andre2654/pacto-lang](https://github.com/andre2654/pacto-lang).
E se você for testar uma coisa além do demo, escreva um contrato para o *seu*
sistema e me conte onde a linguagem aperta. É o feedback de que eu mais
preciso.
