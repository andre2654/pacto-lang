// Shared utilities for the Pacto v3 engine. Owned by the orchestrator — do not rewrite.

// Deterministic PRNG (fixed seed => identical run, byte for byte).
export function mulberry32(seed) {
  return function () {
    seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashStr(s) {
  let h = 2166136261;
  for (const ch of String(s)) { h ^= ch.codePointAt(0); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

// Numeric equality with relative tolerance (floating point).
export function eqNum(a, b) {
  if (Number.isNaN(a) || Number.isNaN(b)) return false;
  const tol = 1e-9 * Math.max(1, Math.abs(a), Math.abs(b));
  return Math.abs(a - b) <= tol;
}

// Text normalization used for observer keys, stage names and string comparison.
export function normText(s) {
  return String(s).toLowerCase().replace(/\s+/g, ' ').trim();
}

// Observation value equality: numbers by tolerance, strings normalized, rest strict.
export function eqVal(a, b) {
  if (typeof a === 'number' && typeof b === 'number') return eqNum(a, b);
  if (typeof a === 'string' && typeof b === 'string') return normText(a) === normText(b);
  return a === b;
}

export function fmtVal(v) {
  if (typeof v === 'number') return String(Math.round(v * 1e6) / 1e6);
  return typeof v === 'string' ? v : JSON.stringify(v);
}
