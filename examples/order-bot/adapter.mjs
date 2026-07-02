// Adapter: connects the Pacto v3 runner/explorer to the order bot (SPEC §3).
// Deterministic code — written once by a human, not AI-generated.

import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { normText, eqNum } from '../../src/util3.js';
import { MENU } from './menu.mjs';

export async function create(opts = {}) {
  const url = opts.systemPath
    ? pathToFileURL(resolve(String(opts.systemPath))).href
    : new URL('./system.mjs', import.meta.url).href;
  const mod = await import(url);
  if (typeof mod.createBot !== 'function') {
    throw new Error(
      `system module ${url} does not export createBot() — point --system at examples/order-bot/system.mjs or system-buggy.mjs`
    );
  }
  return { bot: mod.createBot(), lastReply: '' };
}

export async function setup(sys, text) {
  const m = /^a paid order of (\d+(?:\.\d+)?)$/.exec(normText(text));
  if (!m) throw new Error(`unknown setup: ${text}`);
  const amount = Number(m[1]);
  if (!eqNum(amount, 58)) {
    throw new Error(
      `unknown setup: ${text} — this adapter only knows how to build "a paid order of 58.00" (2x X-Burger + 1x Coke)`
    );
  }
  for (const message of ['2 x-burgers and a coke', "that's all", 'paid']) {
    sys.lastReply = sys.bot.send(message);
  }
  const st = sys.bot.state();
  if (st.status !== 'paid' || !eqNum(st.total, 58)) {
    throw new Error(`setup "a paid order of 58.00" failed: got status=${st.status}, total=${st.total}`);
  }
}

export async function act(sys, step) {
  sys.lastReply = sys.bot.send(step.message);
}

export const observers = {
  status: (sys) => sys.bot.state().status,
  total: (sys) => sys.bot.state().total,
  // Formatted exactly as the contract quotes it: "2x X-Burger + 1x Coke".
  items: (sys) => sys.bot.state().items.map((it) => `${it.qty}x ${it.name}`).join(' + '),
  reply: (sys) => sys.lastReply,
};

export function trace(sys) {
  return sys.bot.lastTrace();
}

const customerSays = (message) => ({ actor: 'customer', message, text: `customer: "${message}"` });

export const explorer = {
  actions: [
    {
      name: 'add menu item',
      gen: (rng) => {
        const names = Object.keys(MENU);
        const name = names[Math.floor(rng() * names.length)];
        const qty = 1 + Math.floor(rng() * 3);
        return customerSays(`${qty} ${name.toLowerCase()}`);
      },
    },
    { name: 'add unknown item', gen: () => customerSays('one x-salad') },
    { name: 'confirm', gen: () => customerSays("that's all") },
    { name: 'pay', gen: () => customerSays('paid') },
    { name: 'cancel', gen: () => customerSays('cancel it') },
  ],
};

// Compilation provenance: stage name → where that stage is implemented.
// system-buggy.mjs mirrors system.mjs function by function, so the same map
// locates the code in whichever system file the run used.
export const provenance = {
  'understand the message': 'examples/order-bot/system.mjs#understand',
  'validate against the menu': 'examples/order-bot/system.mjs#validateIntent',
  'update the order': 'examples/order-bot/system.mjs#updateAndReply',
  'reply': 'examples/order-bot/system.mjs#updateAndReply',
};
