# System: Pacto Parser
Deterministic lexer, parser, and validator for the Pacto specification language, producing an AST of features with entries, checks, and examples.

## Vocabulary
- Feature: named block containing entries, checks (rule/invariant), and examples
- Entry: typed function signature with params (number/string/boolean) and return type
- Check: a `rule` or `invariant` with optional `forall` ranges, `given` preconditions, and required `ensure` postconditions
- Example: a concrete call of an entry with literal args and expected return
- Token: `{type, value, line}` produced by the lexer
- Expression node: `num`, `str`, `bool`, `ident`, `un` (unary), or `bin` (binary)
- Keywords: feature, entry, rule, given, ensure, example, invariant, forall, in, and, or, not, true, false, result
- `result`: identifier legal only inside `ensure`, never in `given`

## When lexing source
- Whitespace (space, tab, `\r`) is skipped; newlines advance the line counter
- `#` starts a comment that runs to end of line
- Strings are double-quoted; an unterminated string throws `[line N] unterminated string`
- Numbers match `[0-9]+(\.[0-9]+)?` and become JS floats
- Identifiers match `[A-Za-z_][A-Za-z0-9_]*`; if in the keyword set, the token type is the keyword itself, else `ident`
- Two-char operators recognized: `->`, `..`, `==`, `!=`, `<=`, `>=`, `&&`, `||`
- Single-char punctuation recognized: `{}(),:<>+-*/%!`
- Any other character throws `[line N] unexpected character: <JSON char>`
- Stream always terminates with an `eof` token

## When parsing a spec
- Empty spec (no features) throws `empty spec: no feature declared`
- Each feature has exactly one entry; zero throws `feature <name>: must declare an 'entry'`, more than one throws `the MVP supports only one entry per feature`
- Entry param types must be `number`, `string`, or `boolean`; other types throw `unknown type`
- Checks require at least one `ensure` or throw `<kind> "<name>" needs at least one 'ensure'`
- `forall` variables must be entry params of type `number` with `lo < hi`
- Identifiers in `given` must be entry params; `result` is forbidden there
- Identifiers in `ensure` must be entry params or `result`
- Examples must call the feature's entry name with matching arity and JS-typeof-matching argument and return types
- Expression precedence (low→high): or, and, comparison, additive, multiplicative, unary; parentheses supported

## When pretty-printing expressions
- `num`/`bool` render via `String(v)`; `str` renders via `JSON.stringify(v)`
- `ident` renders as its name
- Unary `not` renders as `not <e>`; unary `-` renders as `-<e>` (no space)
- Binary renders as `<l> <op> <r>` using the raw op token

## When iterating identifiers
- `identsOf(node)` yields every `ident` name found by recursing through `bin` (left then right) and `un` (operand); non-ident leaves yield nothing; `null`/`undefined` yields nothing

## When parsing an isolated expression string
- `parseExprString(s)` lexes and parses one expression; leftover tokens throw `invalid expression: leftover '<tok>' in "<s>"`

## Cases: exprToStr
| node | output |
|---|---|
| {"t":"num","v":42} | "42" |
| {"t":"str","v":"hi"} | "\"hi\"" |
| {"t":"bool","v":true} | "true" |
| {"t":"ident","name":"x"} | "x" |
| {"t":"un","op":"not","e":{"t":"ident","name":"a"}} | "not a" |
| {"t":"bin","op":"+","l":{"t":"num","v":1},"r":{"t":"num","v":2}} | "1 + 2" |

## Cases: identsOf
Returns a generator; not JSON-representable. See "When iterating identifiers" — yields every `ident` name in traversal order, recursing into `bin` (left before right) and `un` operands.

## Cases: lex
| src | tokens |
|---|---|
| "" | [{"type":"eof","value":null,"line":1}] |
| "  \n\t" | [{"type":"eof","value":null,"line":2}] |
| "# comment\n42" | [{"type":"number","value":42,"line":2},{"type":"eof","value":null,"line":2}] |
| "\"hi\"" | [{"type":"string","value":"hi","line":1},{"type":"eof","value":null,"line":1}] |
| "feature foo" | [{"type":"feature","value":"feature","line":1},{"type":"ident","value":"foo","line":1},{"type":"eof","value":null,"line":1}] |
| "a->b" | [{"type":"ident","value":"a","line":1},{"type":"->","value":"->","line":1},{"type":"ident","value":"b","line":1},{"type":"eof","value":null,"line":1}] |

## Cases: parse
Returns a nested AST `{features: [...]}` with line numbers; too large to enumerate as JSON rows. See the "When parsing a spec" rules — the function lexes the source, builds features containing `entries`, `checks`, and `examples`, then runs `resolve` on each feature to validate arity, types, and identifier scoping.

## Cases: parseExprString
| s | output |
|---|---|
| "1" | {"t":"num","v":1} |
| "true" | {"t":"bool","v":true} |
| "result" | {"t":"ident","name":"result"} |
| "not x" | {"t":"un","op":"not","e":{"t":"ident","name":"x"}} |
| "1 + 2" | {"t":"bin","op":"+","l":{"t":"num","v":1},"r":{"t":"num","v":2}} |
| "a == b and c" | {"t":"bin","op":"and","l":{"t":"bin","op":"==","l":{"t":"ident","name":"a"},"r":{"t":"ident","name":"b"}},"r":{"t":"ident","name":"c"}} |
