// REPORT rendering — the artifact that goes to the human.

const ICON = { pass: '✅', fail: '❌', unverified: '⚠️ ' };

function fmt(v) {
  if (typeof v === 'number') return String(Math.round(v * 1e6) / 1e6);
  return JSON.stringify(v);
}

export function renderReportV1({ specPath, implPath, gatePath, results }) {
  const lines = [];
  const put = (s = '') => lines.push(s);

  put('━━ PACTO · COMPILATION REPORT ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
  put(`spec: ${specPath}`);
  put(`impl: ${implPath}`);
  put(`gate: ${gatePath}  (mechanically generated, no AI)`);

  const groups = [
    ['example', 'EXAMPLES — exact assertions'],
    ['rule', 'RULES — property-based sampling (fixed seed, reproducible)'],
    ['invariant', 'INVARIANTS — global properties'],
  ];

  for (const [kind, title] of groups) {
    const items = results.filter((r) => r.kind === kind);
    if (!items.length) continue;
    put();
    put(title);
    for (const r of items) {
      let line = ` ${ICON[r.status]} ${r.name}`;
      if (kind !== 'example' && r.status === 'pass') line += `  ·  ${r.samples} samples, 0 failures`;
      put(line);
      if (r.translated) put(`      AI translation (audit it): ${r.translated}`);
      if (r.status === 'fail') {
        if (r.error) {
          put(`      error: ${r.error}`);
        } else if (kind === 'example') {
          put(`      expected: ${fmt(r.expected)}   got: ${fmt(r.actual)}`);
        } else if (r.counterexample) {
          const ce = r.counterexample;
          const args = Object.entries(ce.args || {}).map(([k, v]) => `${k}=${fmt(v)}`).join(', ');
          if (ce.error) put(`      counterexample: ${args} → error: ${ce.error}`);
          else put(`      counterexample: ${args} → result=${fmt(ce.result)}   (violated: ${ce.ensure})`);
        }
      }
      if (r.status === 'unverified' && r.note) put(`      NOT VERIFIED: ${r.note}`);
    }
  }

  const fails = results.filter((r) => r.status === 'fail').length;
  const unverified = results.filter((r) => r.status === 'unverified').length;
  const total = results.length;

  put();
  let verdict;
  if (fails) verdict = `❌ FAILED — ${fails} of ${total} clauses failed`;
  else if (unverified) verdict = `⚠️  PASSED WITH CAVEATS — ${unverified} clause(s) NOT VERIFIED out of ${total}`;
  else verdict = `✅ PASSED — ${total}/${total} clauses mechanically verified`;
  put(`VERDICT: ${verdict}`);
  put('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');

  return { text: lines.join('\n'), verdict, fails, unverified, total };
}
