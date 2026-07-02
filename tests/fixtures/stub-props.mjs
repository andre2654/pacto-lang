// Stub props for the stub adapter (SPEC §4). Pairs with tests/fixtures/stub-adapter.mjs.
//
// - invariant "the total is always 10.00 per item": stateless; violated by the
//   "add-bug N" action (overcharges 5.00).
// - invariant "a closed order never changes...": keeps closure memory (the
//   frozen snapshot); violated by "sneak N" after a "close".
// - stageCheck "apply the change": violated whenever total != count × 10
//   (i.e. by "add-bug N"), so blame lands on that stage.

export const invariants = [
  {
    clause: 'the total is always 10.00 per item',
    source: 'state.total == state.count * 10',
    create: () => (view) => {
      const { total, count } = view.state;
      if (typeof total !== 'number' || typeof count !== 'number') {
        return { detail: `observers "total"/"count" must be numbers, got ${typeof total}/${typeof count}` };
      }
      const expected = count * 10;
      if (Math.abs(total - expected) > 1e-9) {
        return { detail: `total ${total.toFixed(2)} != count ${count} × 10.00 (${expected.toFixed(2)})` };
      }
      return null;
    },
  },
  {
    clause: 'a closed order never changes its total or item count',
    source: 'once status == closed, snapshot {count, total}; every later view must match it',
    create: () => {
      let frozen = null; // closure memory across the steps of one sequence/scenario
      return (view) => {
        const { status, count, total } = view.state;
        if (frozen && (count !== frozen.count || Math.abs(total - frozen.total) > 1e-9)) {
          return {
            detail:
              `closed order changed: was ${frozen.count} items / total ${frozen.total.toFixed(2)}, ` +
              `now ${count} items / total ${total.toFixed(2)}`,
          };
        }
        if (!frozen && status === 'closed') frozen = { count, total };
        return null;
      };
    },
  },
];

export const stageChecks = {
  'apply the change': {
    source: 'after applying, total must equal count × 10.00',
    check: (output) => {
      if (!output || typeof output !== 'object') {
        return { should: 'produce { count, total, status }', produced: JSON.stringify(output) };
      }
      const expected = output.count * 10;
      if (Math.abs(output.total - expected) > 1e-9) {
        return {
          should: `total = count × 10.00 = ${expected.toFixed(2)}`,
          produced: `total ${output.total.toFixed(2)} with count ${output.count}`,
        };
      }
      return null;
    },
  },
  'parse the message': {
    source: 'parsing must yield a named intent',
    check: (output) => {
      if (!output || typeof output.intent !== 'string' || output.intent.length === 0) {
        return { should: 'a named intent', produced: JSON.stringify(output) };
      }
      return null;
    },
  },
  // "compose the reply" intentionally has no check → status "unchecked" in blame.
};
