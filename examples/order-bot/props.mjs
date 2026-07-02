// AI-translated — audit me; regenerate with: pacto translate
//
// Mechanical translations of the contract's Always clauses (SPEC §4) plus
// stage checks for the Flow "customer sends a message". Written against the
// adapter observers: status, total, items ("2x X-Burger + 1x Coke"), reply.
// The 4th Always clause ("replies within 5 seconds") is marked unchecked in
// the contract itself and therefore has no translation here.

import { normText, eqNum } from '../../src/util3.js';
import { MENU } from './menu.mjs';

const MENU_PRICES = Object.values(MENU);

function menuPrice(name) {
  for (const [menuName, price] of Object.entries(MENU)) {
    if (normText(menuName) === normText(name)) return price;
  }
  return null;
}

// Parse the items observer format back into [{ qty, name }].
function parseItems(formatted) {
  if (!formatted) return [];
  return String(formatted)
    .split(' + ')
    .map((part) => {
      const m = /^(\d+)x (.+)$/.exec(part.trim());
      return m ? { qty: Number(m[1]), name: m[2] } : null;
    })
    .filter(Boolean);
}

export const invariants = [
  {
    clause: 'the total is always the exact sum of the items (menu price × quantity)',
    source:
      'total == sum(menuPrice(item) × qty) over state.items; skipped when an item has no menu price (sum undefined)',
    create: () => (view) => {
      const items = parseItems(view.state.items);
      let sum = 0;
      for (const it of items) {
        const price = menuPrice(it.name);
        if (price === null) return null; // no menu price → the sum is undefined; cannot judge
        sum += price * it.qty;
      }
      if (eqNum(sum, Number(view.state.total))) return null;
      return {
        detail: `total is ${Number(view.state.total).toFixed(2)} but the items sum to ${sum.toFixed(2)} (items: ${view.state.items || 'none'})`,
      };
    },
  },
  {
    clause: 'a paid order never changes its value or items',
    source: 'status == paid implies items and total frozen for all later actions',
    create: () => {
      let frozen = null; // { total, items } snapshot taken when status first becomes paid
      return (view) => {
        if (frozen) {
          const sameTotal = eqNum(Number(view.state.total), frozen.total);
          const sameItems = normText(view.state.items) === normText(frozen.items);
          if (!sameTotal || !sameItems) {
            return {
              detail: `paid order changed: total ${frozen.total.toFixed(2)} → ${Number(view.state.total).toFixed(2)}, items "${frozen.items}" → "${view.state.items}"`,
            };
          }
          return null;
        }
        if (view.state.status === 'paid') {
          frozen = { total: Number(view.state.total), items: String(view.state.items) };
        }
        return null;
      };
    },
  },
  {
    clause: 'every bot reply only quotes prices that exist on the menu or the current order total',
    source: 'every \\d+.\\d{2} number in the last reply is a menu price or equals the current total',
    create: () => (view) => {
      const reply = String(view.state.reply ?? '');
      const quoted = reply.match(/\d+\.\d{2}/g) || [];
      for (const q of quoted) {
        const n = Number(q);
        const onMenu = MENU_PRICES.some((p) => eqNum(p, n));
        const isTotal = eqNum(n, Number(view.state.total));
        if (!onMenu && !isTotal) {
          return {
            detail: `reply quotes ${q}, which is not a menu price and not the current total (${Number(view.state.total).toFixed(2)}): "${reply}"`,
          };
        }
      }
      return null;
    },
  },
];

export const stageChecks = {
  'validate against the menu': {
    source:
      'approved → the item is on the menu at the exact menu price; refused → a closest-match suggestion is present',
    check: (output) => {
      const entries = Array.isArray(output) ? output : [output];
      for (const v of entries) {
        if (!v || typeof v !== 'object') continue;
        if (v.approved) {
          const price = menuPrice(v.item);
          if (price === null) {
            return {
              should: `refuse "${v.item}" (not on the menu) and suggest the closest match`,
              produced: `approved "${v.item}" at invented price ${Number(v.price).toFixed(2)}`,
            };
          }
          if (!eqNum(price, Number(v.price))) {
            return {
              should: `approve "${v.item}" at the menu price ${price.toFixed(2)}`,
              produced: `approved "${v.item}" at price ${Number(v.price).toFixed(2)}`,
            };
          }
        } else if (v.refused && !v.suggestion) {
          return {
            should: `refuse "${v.item}" WITH the closest menu suggestion`,
            produced: `refused "${v.item}" without a suggestion`,
          };
        }
      }
      return null;
    },
  },
  'update the order': {
    source: 'output.total == sum(item.price × item.qty) over output.items',
    check: (output) => {
      if (!output || !Array.isArray(output.items)) return null;
      const sum = output.items.reduce((acc, it) => acc + Number(it.price) * Number(it.qty), 0);
      if (eqNum(sum, Number(output.total))) return null;
      return {
        should: `total recalculated to ${sum.toFixed(2)} (the exact sum of the items)`,
        produced: `total ${Number(output.total).toFixed(2)}, which does not match the items`,
      };
    },
  },
};
