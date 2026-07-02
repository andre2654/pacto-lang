// Code generation backend: the only AI-powered step in the pipeline.
// The AI writes the implementation; the gate decides whether it's correct — never the AI itself.

export function buildPrompt(specSource, spec, failuresJson) {
  const sigs = [];
  for (const f of spec.features) {
    for (const e of f.entries) {
      sigs.push(`- export function ${e.name}(${e.params.map((p) => `${p.name}: ${p.type}`).join(', ')}) -> ${e.ret}   [feature ${f.name}]`);
    }
  }

  let prompt = `You are the code generation backend of the Pacto compiler.
Your output will be saved DIRECTLY as a .mjs file — respond ONLY with valid ESM JavaScript code. No markdown, no code fences, no explanations.

Spec to implement:

${specSource}

Requirements:
${sigs.join('\n')}
- Export each function with "export function <name>".
- Pure code: no external dependencies, no I/O, no global state.
- Pay special attention to the edge cases in the examples (they are exact assertions).
- The code will be validated by a mechanical gate derived from the spec (exact examples + property sampling with a fixed seed). If it fails, you will receive the counterexamples.
`;

  if (failuresJson) {
    prompt += `
Your previous attempt FAILED the gate. Failing clauses, with counterexamples:
${failuresJson}
Fix the implementation.
`;
  }
  return prompt;
}

export function stripFences(s) {
  const m = /```(?:\w+)?\n([\s\S]*?)```/.exec(s);
  return (m ? m[1] : s).trim() + '\n';
}
