// Implementation with a subtle boundary bug — the kind of mistake AI makes
// and that slips past a human diff review.
export function applyDiscount(total) {
  if (total >= 100) return total * 0.9; // bug: '>=' instead of '>'
  return total;
}
