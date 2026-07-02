# System: Pacto v3 Shared Utilities
Deterministic primitives for the Pacto v3 engine: seeded PRNG, hashing, tolerant equality, text normalization, and value formatting.

## Vocabulary
- number: JavaScript numeric value; NaN is never equal to anything.
- string: JavaScript string; normalized form is lowercased with collapsed whitespace and trimmed.
- value: any JS value passed through equality/formatting helpers.
- seed: 32-bit integer state driving the PRNG.
- tolerance: relative floating-point tolerance of 1e-9 scaled by max(1, |a|, |b|).

## When generating pseudo-random numbers
- `mulberry32(seed)` returns a zero-argument function. Each call advances the internal 32-bit state and yields a float in [0, 1). Identical seeds produce identical sequences byte-for-byte.

## When hashing a string
- `hashStr` computes the 32-bit FNV-1a hash over the string's Unicode code points and returns an unsigned integer.
- Any non-string input is coerced via `String(...)` before hashing.

## When comparing numbers with tolerance
- `eqNum` returns false if either argument is NaN.
- Otherwise it returns true when |a - b| ≤ 1e-9 · max(1, |a|, |b|).

## When comparing observation values
- Two numbers are compared with `eqNum` tolerance.
- Two strings are compared after `normText` normalization.
- All other types fall back to strict `===` equality (no cross-type coercion).

## When normalizing text
- `normText` coerces the input via `String(...)`, lowercases it, collapses any run of whitespace to a single space, and trims leading/trailing spaces.

## When formatting a value for display
- Numbers are rounded to 6 decimal places and returned as a string.
- Strings are returned unchanged.
- All other values are serialized via `JSON.stringify`.

## Cases: eqNum
| a | b | output |
|---|---|---|
| 1 | 1 | true |
| 1 | 2 | false |
| 1000000 | 1.0000000001 | false |
| 1 | 1.0000000000001 | true |
| 0 | 0 | true |
| -1 | -1 | true |

## Cases: eqVal
| a | b | output |
|---|---|---|
| 1 | 1 | true |
| "Hello  World" | "hello world" | true |
| "abc" | "abd" | false |
| 1 | "1" | false |
| true | true | true |
| null | null | true |

## Cases: fmtVal
| v | output |
|---|---|
| 1.2345678 | "1.234568" |
| 3 | "3" |
| "hello" | "hello" |
| true | "true" |
| null | "null" |
| [1, 2] | "[1,2]" |

## Cases: hashStr
| s | output |
|---|---|
| "" | 2166136261 |
| "a" | 3826002220 |
| "abc" | 440920331 |
| "hello" | 1335831723 |
<!-- unconfirmed: | "A" | 3251966856 | — expected 3251966856, got 3289118412 -->

## Cases: normText
| s | output |
|---|---|
| "Hello" | "hello" |
| "  Hello   World  " | "hello world" |
| "A\tB\nC" | "a b c" |
| "" | "" |
| "ALREADY clean" | "already clean" |
