// AI-translated — audit me; regenerate with: pacto translate
//
// Mechanical translations of the contract's Always clauses (SPEC §4) plus
// stage checks for the Flow "a request hits the wallet". Written against the
// adapter observers: status, balance (number), ledger ("a1:+40.00 a3:-20.00"),
// reply. The 5th Always clause ("under 200 ms") is marked unchecked in the
// contract itself and therefore has no translation here.

import { eqNum } from '../../src/util3.js';

// Parse the ledger observer format back into [{ requestId, amount }].
function parseLedger(formatted) {
  if (!formatted) return [];
  return String(formatted)
    .split(' ')
    .map((part) => {
      const m = /^(.+):([+-]\d+(?:\.\d+)?)$/.exec(part.trim());
      return m ? { requestId: m[1], amount: Number(m[2]) } : null;
    })
    .filter(Boolean);
}

export const invariants = [
  {
    clause: 'the balance is never negative',
    source: 'state.balance >= 0 after every action',
    create: () => (view) => {
      const balance = Number(view.state.balance);
      if (balance >= 0 || eqNum(balance, 0)) return null;
      return { detail: `balance is ${balance.toFixed(2)} — an overdraft slipped through` };
    },
  },
  {
    clause: 'the balance is always the exact sum of the ledger entries',
    source: 'state.balance == sum(entry.amount) over state.ledger',
    create: () => (view) => {
      const entries = parseLedger(view.state.ledger);
      const sum = entries.reduce((acc, e) => acc + e.amount, 0);
      if (eqNum(sum, Number(view.state.balance))) return null;
      return {
        detail: `balance is ${Number(view.state.balance).toFixed(2)} but the ledger sums to ${sum.toFixed(2)} (ledger: ${view.state.ledger || 'empty'})`,
      };
    },
  },
  {
    clause: 'a request id is applied at most once, no matter how often it is replayed',
    source: 'no request id appears twice in state.ledger',
    create: () => (view) => {
      const seen = new Set();
      for (const e of parseLedger(view.state.ledger)) {
        if (seen.has(e.requestId)) {
          return {
            detail: `request id "${e.requestId}" was applied more than once (ledger: ${view.state.ledger})`,
          };
        }
        seen.add(e.requestId);
      }
      return null;
    },
  },
  {
    clause: 'once frozen, the balance never changes',
    source: 'status == frozen implies the balance is frozen for all later actions',
    create: () => {
      let frozen = null; // balance snapshot taken when status first becomes frozen
      return (view) => {
        if (frozen !== null) {
          if (!eqNum(Number(view.state.balance), frozen)) {
            return {
              detail: `frozen wallet changed balance: ${frozen.toFixed(2)} → ${Number(view.state.balance).toFixed(2)}`,
            };
          }
          return null;
        }
        if (view.state.status === 'frozen') frozen = Number(view.state.balance);
        return null;
      };
    },
  },
];

export const stageChecks = {
  'authorize': {
    source:
      'approved → the request id is not already in the ledger (idempotency), and an approved withdrawal cannot overdraw',
    check: (output, ctx) => {
      if (!output || typeof output !== 'object' || !output.approved) return null;
      if (!output.requestId) return null; // freeze carries no request id
      const state = (ctx && ctx.state) || {};
      const entries = parseLedger(state.ledger);
      const hits = entries.filter((e) => e.requestId === output.requestId).length;
      if (hits > 1) {
        return {
          should: `refuse request "${output.requestId}" as a duplicate — its id is already in the ledger`,
          produced: `approved "${output.requestId}" again: the same request was applied twice`,
        };
      }
      const balance = Number(state.balance);
      if (output.op === 'withdraw' && balance < 0 && !eqNum(balance, 0)) {
        return {
          should: 'refuse the withdrawal — insufficient funds',
          produced: `approved a withdrawal of ${Number(output.amount).toFixed(2)} that overdrew the balance to ${balance.toFixed(2)}`,
        };
      }
      return null;
    },
  },
  'append to the ledger': {
    source: 'output.balance == sum(entry.amount) over output.ledger',
    check: (output) => {
      if (!output || !Array.isArray(output.ledger)) return null;
      const sum = output.ledger.reduce((acc, e) => acc + Number(e.amount), 0);
      if (eqNum(sum, Number(output.balance))) return null;
      return {
        should: `balance recalculated to ${sum.toFixed(2)} (the exact sum of the ledger)`,
        produced: `balance ${Number(output.balance).toFixed(2)}, which does not match the ledger`,
      };
    },
  },
};
