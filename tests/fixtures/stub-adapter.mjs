// Deterministic stub system + adapter for engine tests (SPEC §3).
//
// A mini order: items cost a fixed 10.00 each. Status: open → closed.
// Flow stages (exactly these names): "parse the message", "apply the change",
// "compose the reply".
//
// Messages understood by act():
//   "add N"     add N items at 10.00 each (only while open)
//   "add-bug N" PLANTED BUG: adds N items but overcharges the total by 5.00
//   "sneak N"   PLANTED BUG: adds N items even when the order is closed
//   "close"     close the order (freezes it)
//   "mumble"    changes nothing, replies "???"
//   "boom"      throws (simulated system crash)
//
// No I/O, no randomness of its own (explorer randomness flows through gen(rng)),
// so every run is reproducible byte for byte.

const UNIT_PRICE = 10;

export async function create(opts = {}) {
  return {
    systemPath: opts.systemPath ?? null, // accepted per SPEC §3; unused by the stub
    status: 'open',
    count: 0,
    total: 0,
    reply: '',
    trace: [],
  };
}

export async function setup(sys, text) {
  const clean = String(text).trim();
  let m = /^a closed order of (\d+(?:\.\d+)?)$/i.exec(clean);
  if (m) {
    const total = Number(m[1]);
    if (total % UNIT_PRICE !== 0) {
      throw new Error(`unknown setup: ${text}`); // only totals buildable at 10.00/item
    }
    sys.count = total / UNIT_PRICE;
    sys.total = total;
    sys.status = 'closed';
    sys.reply = `closed at ${total.toFixed(2)}`;
    sys.trace = [];
    return;
  }
  m = /^an open order with (\d+) items?$/i.exec(clean);
  if (m) {
    sys.count = Number(m[1]);
    sys.total = sys.count * UNIT_PRICE;
    sys.status = 'open';
    sys.reply = '';
    sys.trace = [];
    return;
  }
  throw new Error(`unknown setup: ${text}`);
}

export async function act(sys, step) {
  const msg = String(step?.message ?? '').trim().toLowerCase();
  if (msg === 'boom') {
    throw new Error('boom: the stub system exploded on purpose');
  }

  const intent = parseIntent(msg);
  const trace = [{ stage: 'parse the message', output: { intent: intent.name, qty: intent.qty ?? null } }];

  switch (intent.name) {
    case 'add':
      if (sys.status === 'open') {
        sys.count += intent.qty;
        sys.total += intent.qty * UNIT_PRICE;
        sys.reply = `added ${intent.qty}, total ${sys.total.toFixed(2)}`;
      } else {
        sys.reply = 'order is closed';
      }
      break;
    case 'add-bug': // planted bug: overcharges 5.00 on top of the real price
      if (sys.status === 'open') {
        sys.count += intent.qty;
        sys.total += intent.qty * UNIT_PRICE + 5;
        sys.reply = `added ${intent.qty}, total ${sys.total.toFixed(2)}`;
      } else {
        sys.reply = 'order is closed';
      }
      break;
    case 'sneak': // planted bug: ignores the closed guard
      sys.count += intent.qty;
      sys.total += intent.qty * UNIT_PRICE;
      sys.reply = `added ${intent.qty}, total ${sys.total.toFixed(2)}`;
      break;
    case 'close':
      if (sys.status === 'open') {
        sys.status = 'closed';
        sys.reply = `closed at ${sys.total.toFixed(2)}`;
      } else {
        sys.reply = 'already closed';
      }
      break;
    case 'mumble':
      sys.reply = '???';
      break;
    default:
      sys.reply = `unknown command: ${msg}`;
      break;
  }

  trace.push({ stage: 'apply the change', output: { count: sys.count, total: sys.total, status: sys.status } });
  trace.push({ stage: 'compose the reply', output: sys.reply });
  sys.trace = trace;
  return sys.reply;
}

function parseIntent(msg) {
  let m;
  if ((m = /^add (\d+)$/.exec(msg))) return { name: 'add', qty: Number(m[1]) };
  if ((m = /^add-bug (\d+)$/.exec(msg))) return { name: 'add-bug', qty: Number(m[1]) };
  if ((m = /^sneak (\d+)$/.exec(msg))) return { name: 'sneak', qty: Number(m[1]) };
  if (msg === 'close') return { name: 'close' };
  if (msg === 'mumble') return { name: 'mumble' };
  return { name: 'unknown' };
}

export const observers = {
  status: (sys) => sys.status,
  count: (sys) => sys.count,
  total: (sys) => sys.total,
  reply: async (sys) => sys.reply, // async on purpose: observers may be async (SPEC §3)
};

export function trace(sys) {
  return sys.trace;
}

export const explorer = {
  actions: [
    {
      name: 'add item',
      gen: (rng) => {
        const qty = 1 + Math.floor(rng() * 3);
        return { actor: 'user', message: `add ${qty}`, text: `user: "add ${qty}"` };
      },
    },
    {
      name: 'add item at a wrong price (planted bug)',
      gen: () => ({ actor: 'user', message: 'add-bug 1', text: 'user: "add-bug 1"' }),
    },
    {
      name: 'sneak an item into a closed order (planted bug)',
      gen: () => ({ actor: 'user', message: 'sneak 1', text: 'user: "sneak 1"' }),
    },
    {
      name: 'close the order',
      gen: () => ({ actor: 'user', message: 'close', text: 'user: "close"' }),
    },
    {
      name: 'mumble',
      gen: () => ({ actor: 'user', message: 'mumble', text: 'user: "mumble"' }),
    },
  ],
};

export const provenance = {
  'parse the message': 'tests/fixtures/stub-adapter.mjs',
  'apply the change': 'tests/fixtures/stub-adapter.mjs',
  // "compose the reply" intentionally has no provenance (code → null there).
};
