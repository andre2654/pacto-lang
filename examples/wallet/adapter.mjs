// Adapter: connects the Pacto v3 runner/explorer to the wallet API (SPEC §3).
// Deterministic code — written once by a human, not AI-generated.

import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { eqNum, normText } from '../../src/util3.js';

export async function create(opts = {}) {
  const url = opts.systemPath
    ? pathToFileURL(resolve(String(opts.systemPath))).href
    : new URL('./system.mjs', import.meta.url).href;
  const mod = await import(url);
  if (typeof mod.createWallet !== 'function') {
    throw new Error(
      `system module ${url} does not export createWallet() — point --system at examples/wallet/system.mjs or system-buggy.mjs`
    );
  }
  return { wallet: mod.createWallet(), lastReply: '', setups: 0 };
}

export async function setup(sys, text) {
  const m = /^a balance of (\d+(?:\.\d+)?)$/.exec(normText(text));
  if (!m) throw new Error(`unknown setup: ${text}`);
  const amount = Number(m[1]);
  sys.setups += 1; // reserved ids, so setups never collide with scenario request ids
  sys.lastReply = sys.wallet.request(`deposit ${amount.toFixed(2)} (req setup-${sys.setups})`);
  const st = sys.wallet.state();
  if (!eqNum(st.balance, amount)) {
    throw new Error(`setup "${text}" failed: got balance=${st.balance}`);
  }
}

export async function act(sys, step) {
  sys.lastReply = sys.wallet.request(step.message);
}

export const observers = {
  status: (sys) => sys.wallet.state().status,
  balance: (sys) => sys.wallet.state().balance,
  // Formatted as "a1:+40.00 a3:-20.00" — signed entries in ledger order.
  ledger: (sys) =>
    sys.wallet
      .state()
      .ledger.map((e) => `${e.requestId}:${e.amount < 0 ? '-' : '+'}${Math.abs(e.amount).toFixed(2)}`)
      .join(' '),
  reply: (sys) => sys.lastReply,
};

export function trace(sys) {
  return sys.wallet.lastTrace();
}

const clientSends = (message) => ({ actor: 'client', message, text: `client: "${message}"` });

// A deliberately small id pool: random requests collide often, so the sweep
// exercises the idempotency rule (replaying an applied id must be refused).
const ID_POOL = ['r1', 'r2', 'r3', 'r4', 'r5', 'r6'];
const pick = (rng, arr) => arr[Math.floor(rng() * arr.length)];
// Amounts are multiples of 0.25 — exactly representable as binary floats, so
// ledger sums stay exact no matter how many entries the explorer piles up.
const amount = (rng) => (1 + Math.floor(rng() * 40)) * 0.25;

export const explorer = {
  actions: [
    {
      name: 'deposit (pooled id)',
      gen: (rng) => clientSends(`deposit ${amount(rng).toFixed(2)} (req ${pick(rng, ID_POOL)})`),
    },
    {
      name: 'withdraw (pooled id)',
      gen: (rng) => clientSends(`withdraw ${amount(rng).toFixed(2)} (req ${pick(rng, ID_POOL)})`),
    },
    {
      name: 'overdraft attempt',
      gen: (rng) => clientSends(`withdraw 999.00 (req ${pick(rng, ID_POOL)})`),
    },
    {
      name: 'unrecognized request',
      gen: (rng) => clientSends(`transfer ${amount(rng).toFixed(2)} to bob`),
    },
    {
      name: 'freeze',
      gen: () => ({ actor: 'compliance', message: 'freeze the wallet', text: 'compliance: "freeze the wallet"' }),
    },
  ],
};

// Compilation provenance: stage name → where that stage is implemented.
// system-buggy.mjs mirrors system.mjs function by function, so the same map
// locates the code in whichever system file the run used.
export const provenance = {
  'parse the request': 'examples/wallet/system.mjs#parseRequest',
  'authorize': 'examples/wallet/system.mjs#authorize',
  'append to the ledger': 'examples/wallet/system.mjs#applyToLedger',
  'respond': 'examples/wallet/system.mjs#respond',
};
