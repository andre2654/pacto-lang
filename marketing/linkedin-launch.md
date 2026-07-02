# LinkedIn launch post

> **How to use this file (André):**
> 1. Pick ONE hook — it becomes the first line of the post, body follows right after.
> 2. Replace `https://github.com/andre2654/pacto-lang` with the real GitHub URL once the repo is published
>    (the "GitHub repo prep" item in BACKLOG.md → Later).
> 3. The code block with the `<!-- unconfirmed -->` annotation is real output —
>    it lives in `examples/identified/util3.contract.md`, line 72. Don't paraphrase it.
> 4. PT-BR and EN are separate posts, not translations of each other — post PT-BR
>    on Brazilian LinkedIn, EN on the global feed. A day apart is fine.
> 5. Hashtags are optional; if used, max 3, at the very end.

---

## Hooks — EN (pick one)

**H1 — confession**
> I approve code I haven't read. Not skimmed — haven't read.

**H2 — the number**
> An AI told me my hash function returns 3251966856. It was confident, well-formatted, and wrong.

**H3 — the quiet death**
> Code review didn't survive AI codegen. We just haven't said it out loud yet.

## Hooks — PT-BR (pick one)

**H1 — confissão**
> Eu aprovo código que eu não li. Não é "li por cima" — eu não li.

**H2 — o número**
> Uma IA me disse que minha função de hash retorna 3251966856. Com confiança, bem formatado, e errado.

**H3 — a morte silenciosa**
> O code review não sobreviveu à IA gerando código. A gente só ainda não falou isso em voz alta.

---

## Post body — EN

[HOOK — first line]

The volume of AI-generated code crossing my screen turned "review" into "skim and approve". And I'm supposedly the quality bar.

So I built the thing I actually needed: a gate that accepts nothing on trust.

Real example from my own repo. I asked the AI to reverse-engineer a spec from a hashing module. It produced a clean table of inputs and outputs. One row claimed hashStr("A") returns 3251966856. Plausible. Confident. Sitting right next to four rows that were correct.

The gate executed the real code. Answer: 3289118412.

It didn't fix the row silently. It annotated it, in the file, with both numbers:

```
<!-- unconfirmed: | "A" | 3251966856 | — expected 3251966856, got 3289118412 -->
```

The AI guessed. The gate measured.

That's the whole idea behind Pacto, an executable spec language I've been building for the AI-codegen era. It flips where the trust goes:

- I write and approve a Markdown contract — prose plus tables, 9 reserved words.
- The AI compiles the contract into code.
- A deterministic gate (no AI, no network, fixed seed) runs the contract against the code: every scenario, hundreds of seeded action sequences, minimized counterexamples, and stage-level blame that literally prints THE ERROR IS HERE.

Whatever the gate can't check, it reports as UNCHECKED. Explicit, never silent. You don't trust the AI. You trust the gate — and the gate shows its evidence.

Watch it catch a planted bug in 30 seconds, no install:

npx pacto-lang demo

It's an MVP with honest limitations — the adapter is hand-written glue, and exploration finds bugs, it doesn't prove their absence. Repo: https://github.com/andre2654/pacto-lang

If you try one thing: write a contract for YOUR system and tell me where the language pinches. That's the feedback I need most.

---

## Post body — PT-BR

[HOOK — primeira linha]

O volume de código gerado por IA passando na minha tela transformou "revisar" em "passar o olho e aprovar". E eu que deveria ser a barreira de qualidade.

Então construí o que eu precisava de verdade: um gate que não aceita nada na confiança.

Exemplo real, do meu próprio repo. Pedi pra IA fazer engenharia reversa de uma spec a partir de um módulo de hash. Ela produziu uma tabela limpa de entradas e saídas. Uma linha afirmava que hashStr("A") retorna 3251966856. Plausível. Confiante. Do lado de quatro linhas que estavam certas.

O gate executou o código real. Resposta: 3289118412.

Ele não corrigiu a linha em silêncio. Anotou no arquivo, com os dois números:

```
<!-- unconfirmed: | "A" | 3251966856 | — expected 3251966856, got 3289118412 -->
```

A IA chutou. O gate mediu.

Essa é a ideia toda do Pacto, uma linguagem de spec executável que venho construindo para a era do código gerado por IA. Ela inverte onde mora a confiança:

- Eu escrevo e aprovo um contrato em Markdown — prosa e tabelas, 9 palavras reservadas.
- A IA compila o contrato em código.
- Um gate determinístico (sem IA, sem rede, seed fixa) roda o contrato contra o código: todos os cenários, centenas de sequências de ações com seed, contraexemplos minimizados e culpa por etapa — ele imprime literalmente THE ERROR IS HERE.

O que o gate não consegue checar, ele reporta como UNCHECKED. Explícito, nunca silencioso. Você não confia na IA. Você confia no gate — e o gate mostra as evidências.

Veja ele pegar um bug plantado em 30 segundos, sem instalar nada:

npx pacto-lang demo

É um MVP com limitações honestas — o adapter é cola escrita à mão, e a exploração acha bugs, não prova a ausência deles. Repo: https://github.com/andre2654/pacto-lang

Se for testar uma coisa só: escreva um contrato pro SEU sistema e me conta onde a linguagem aperta. Esse é o feedback que eu mais preciso.

---

## Optional hashtag lines

- EN: `#ai #softwareengineering #codereview`
- PT-BR: `#ia #engenhariadesoftware #codereview`
