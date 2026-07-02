// Translates "Always" clauses (natural language) into mechanically verifiable properties.
// The AI proposes; the parser validates mechanically; a human audits the translation in the report.

export function buildTranslatePrompt(f) {
  const entry = f.entries[0];
  const params = entry.params;

  return `You are the clause translator for the Pacto compiler.
Translate each natural-language clause below into ONE mechanically verifiable property.

Context (spec intent):
${f.intent}

Function under test: ${entry.name}(${params.map((p) => `${p.name}: ${p.type}`).join(', ')}) -> ${entry.ret}
The return value is named: result

Clauses to translate:
${f.always.map((s, i) => `${i + 1}. ${s}`).join('\n')}

Table cases (reference for the scale of the domains):
${f.examples.map((e) => `${entry.name}(${e.args.join(', ')}) -> ${e.expected}`).join('\n')}

Respond ONLY with JSON (an array, no markdown, no comments), one item per clause, in this format:
[{"nl": "<original clause, verbatim>", "forall": {"<param>": [min, max]}, "ensure": "<expression>", "given": "<optional expression>"}]

Expression grammar: operators == != <= >= < > + - * / % and or not, parentheses,
numbers with a decimal POINT, allowed identifiers: ${params.map((p) => p.name).join(', ')}, result.
Pick realistic domains (forall) from the table cases (e.g. 10x the largest value).
When comparing >= or <= against a product of floats, use a small tolerance (e.g. "- 0.000001").
Omit "given" when it is not needed.`;
}
