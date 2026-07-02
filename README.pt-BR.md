# Pacto

> Tradução do [README.md](README.md) (2026-07-02). Se algo divergir, vale o inglês.
> A saída da ferramenta (reports, veredito) é em inglês.

**Uma linguagem de especificação executável para a era do código gerado por
IA.** O humano escreve e aprova um contrato em Markdown; a IA compila o
contrato em código; um gate mecânico (sem IA) decide se o código honra o
contrato. Você nunca confia na IA — você confia no gate, e o gate mostra as
evidências: traces exatos de cada cenário, exploração de modelo com seed
fixa, contraexemplos minimizados e culpa por etapa ("THE ERROR IS HERE").
Tudo que o gate não consegue checar é reportado como UNCHECKED — explícito,
nunca silencioso.

![Pacto verificando um bot de pedidos feito por IA: o gate reprova a versão bugada com culpa por etapa e um contraexemplo minimizado, depois aprova a correção — mesma seed, mesmo veredito, sempre.](https://raw.githubusercontent.com/andre2654/pacto-lang/main/marketing/demo.gif)

```
CONTRATO (.md, aprovado por humano)
   │                    ┌──────────────────────────────────┐
   ├── pacto build ────►│  IA compila contrato → sistema   │
   ├── pacto translate ►│  IA traduz Always → props        │──┐ (audite)
   │                    └──────────────────────────────────┘  │
   └── pacto verify ──► GATE (determinístico, SEM IA) ◄───────┘
                          cenários + exploração de modelo + culpa
                          veredito: APPROVED / REJECTED / marcado UNCHECKED
```

## Começando

```sh
npx pacto-lang demo   # veja o gate pegar um bug plantado — ou, de um clone: node bin/pacto.js demo
npx pacto-lang init   # comece o seu: um contract.md + adapter.mjs que já passam no gate
```

(O pacote npm é `pacto-lang` — `pacto` puro já estava ocupado. O comando
instalado continua sendo `pacto`.)

Sem IA, sem rede, seed fixa. O demo verifica um contrato — um bot de pedidos
de WhatsApp para uma hamburgueria — contra duas implementações: uma com um
bug plantado (a etapa "validate against the menu" aprova itens desconhecidos
a um preço inventado) e a corrigida. O gate rejeita a primeira, localiza o
bug na etapa e na linha exatas, minimiza um contraexemplo de 2 passos e
aprova a segunda. Mesma seed, mesmo veredito, sempre.

## Os 4 verbos

| Verbo | O que faz | IA? |
|---|---|---|
| `pacto verify <contract.md> --adapter a.mjs --system s.mjs` | Roda o gate: executa cada Scenario, explora os invariantes Always com sequências aleatórias de ações, imprime + salva o report | não |
| `pacto translate <contract.md> --adapter a.mjs` | Traduz as cláusulas Always do contrato em checagens mecânicas (`<contract>.props.mjs`) — validadas mecanicamente, cacheadas no repo, **audite** | sim |
| `pacto build <contract.md> --adapter a.mjs --out s.mjs` | Compila o contrato num módulo de sistema, iterando contra o gate até ser aprovado | sim |
| `pacto identify <module.mjs> --out <contract.md>` | Faz engenharia reversa de um rascunho de contrato a partir de código existente; cada afirmação é executada contra o código real e as não verificadas são anotadas `<!-- unconfirmed -->` | sim |

Mais três auxiliares: `pacto init` (deixa um `contract.md` inicial + um
`adapter.mjs` comentado no diretório atual — o par passa no gate de primeira,
depois você reescreve os dois para o seu sistema), `pacto demo` (acima) e
`pacto replay <report.json> <id>` — reexecuta um contraexemplo minimizado
salvo, em modo verboso, com snapshots dos observers a cada passo.

`verify` escreve `<contract>.report.md` e `<contract>.report.json`.
Códigos de saída: 0 aprovado (warnings ok) · 1 rejeitado · 2 erro de uso ·
3 erro no backend de IA. O código de saída mais o report em JSON fazem do
`verify` um check de PR de um bloco de YAML — [docs/ci.md](docs/ci.md) traz
o workflow de GitHub Actions, os campos do report e a receita para times que
querem que warnings bloqueiem o merge.
O backend de IA é `claude -p` por padrão; sobrescreva com `PACTO_AI_CMD`.
Atenção: `claude -p` é agêntico — tem ferramentas de filesystem e vai ler o
seu repo em busca de contexto sem cerimônia. Em geral isso ajuda; para um
`build` honesto do zero, coloque em sandbox
(`PACTO_AI_CMD='claude -p --output-format text --tools ""'`) ou ele pode
achar uma implementação de referência e parafraseá-la — foi o que aconteceu
na primeira vez que rodamos: veja
[docs/build-run-log.md](docs/build-run-log.md).

## Como é um report

Trecho de `pacto verify` no sistema bugado do demo (saída original, em
inglês):

```
❌ item not on the menu — flow inspected stage by stage:

1. understand the message     ·  (no stage check)
2. validate against the menu  ✗  ← THE ERROR IS HERE
     received:  {"approved":true,"item":"x-salad","price":24}
     should:    refuse "x-salad" (not on the menu) and suggest the closest match
     produced:  approved "x-salad" at invented price 24.00
3. update the order           —  tainted (not judged)
4. reply                      —  tainted (not judged)

WHERE : stage "validate against the menu"
CODE  : examples/order-bot/system.mjs#validateIntent (compilation provenance)

❌ "every bot reply only quotes prices that exist on the menu…" · failed
      minimized counterexample (2 step(s)):
        1. customer: "1 coke"
        2. customer: "one x-salad"
      reproduce: pacto replay examples/order-bot/contract.report.json 1

⚠️ "the bot replies within 5 seconds" — marked not checkable: measure in production

❌ REJECTED — 2 of 6 checkable clauses failed, 1 root cause(s)
```

## A linguagem de contrato

Markdown com 9 palavras reservadas (`system`, `vocabulary`, `flow`, `when`,
`given`, `scenario`, `cases`, `always`, `human`); `->` marca uma observação
checável mecanicamente; todo o resto é prosa livre. Veja `docs/SPEC-v3.md`
para a gramática e `examples/order-bot/contract.md` para o exemplo canônico.
O sistema é dirigido por um adapter pequeno escrito à mão
(`create/setup/act`, observers, trace, ações do explorador — SPEC §3).

A linguagem não tem formato de bot: [`examples/wallet/`](examples/wallet/)
aplica as mesmas 9 palavras a uma API de saldo estilo pagamentos — request
ids idempotentes, congelamento por compliance, o ledger como fonte da
verdade — e o gate pega o clássico bug do retry aplicado duas vezes com um
contraexemplo minimizado de 2 passos.

## Limitações honestas do MVP

- O adapter é cola escrita à mão — um por sistema. Sem adapter, sem gate.
- A culpa só é tão precisa quanto os seus stage checks: nenhum stage check
  violado significa `WHERE : unknown`, honestamente.
- A tradução por IA das cláusulas Always (`props.mjs`) é validada
  mecanicamente (formato, casamento de cláusulas, smoke run), mas o
  *significado* ainda precisa de auditoria humana — por isso o report imprime
  cada tradução sob "AI translation (audit me)".
- A exploração de modelo amostra (300 sequências com seed, por padrão);
  ela encontra bugs, não prova a ausência deles. Ainda não há mutation
  testing para calibrar o gate.
- Timing, tom, UI, comportamento em produção: fora do gate — reportados como
  UNCHECKED e listados sob HUMAN.

## Desenvolvimento

```sh
npm test              # suítes node:test para parser, runner, explorer, report, verbos de IA
```

Zero dependências npm; JavaScript ESM puro, Node >= 18.

Quer ajudar? A contribuição mais útil é escrever um contrato para o *seu*
sistema e contar onde a linguagem aperta — veja
[CONTRIBUTING.md](CONTRIBUTING.md).

## Legado: Pacto v1 (specs `.pacto` para funções puras)

O protótipo original — uma DSL pequena (`feature/entry/example/rule/invariant`)
para funções numéricas puras, compilada num gate executável — ainda funciona,
sem alterações, despachado pela extensão do arquivo:

```sh
node bin/pacto.js parse   examples/discount.pacto                          # valida a spec
node bin/pacto.js verify  examples/discount.pacto --impl discount.impl.mjs # gate + report
node bin/pacto.js compile examples/discount.pacto                          # a IA escreve a impl,
                                                                           # iterando contra o gate
```

Experimente `--impl examples/impl_bug.mjs` (`>=` no lugar de `>` em
`applyDiscount`): a amostragem passa, mas o exemplo de fronteira exata falha
com um contraexemplo preciso — a classe de bug que um code review humano de
diff não pega. O v3 generaliza essa ideia de funções puras para sistemas
conversacionais com estado.
