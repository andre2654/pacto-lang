# Pacto report — 2026-07-02T12:22:10.112Z

```
━━ PACTO · COMPILATION REPORT ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
spec: examples/discount.pacto
impl: examples/impl_bug.mjs
gate: examples/discount.gate.mjs  (mechanically generated, no AI)

EXAMPLES — exact assertions
 ✅ applyDiscount(101) -> 90.9
 ❌ applyDiscount(100) -> 100
      expected: 100   got: 90
 ✅ applyDiscount(250) -> 225
 ✅ applyDiscount(0) -> 0

RULES — property-based sampling (fixed seed, reproducible)
 ✅ 10% discount above 100  ·  300 samples, 0 failures
 ✅ no discount up to 100 (inclusive)  ·  300 samples, 0 failures

INVARIANTS — global properties
 ✅ result never exceeds the total  ·  300 samples, 0 failures
 ✅ discount never exceeds 10%  ·  300 samples, 0 failures

VERDICT: ❌ FAILED — 1 of 8 clauses failed
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
```
