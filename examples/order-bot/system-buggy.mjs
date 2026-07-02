// Order bot for Ney Lanches — the BUGGY implementation.
// Identical to system.mjs EXCEPT the planted bug in the "validate against
// the menu" stage: unknown items are APPROVED at an invented price of 24.00
// instead of being refused with the closest-match suggestion.

import { MENU } from './menu.mjs';

const STAGE_UNDERSTAND = 'understand the message';
const STAGE_VALIDATE = 'validate against the menu';
const STAGE_UPDATE = 'update the order';
const STAGE_REPLY = 'reply';

// Words dropped before item parsing ("i want a coke" → "a coke").
const FILLERS = new Set(['i', 'want', 'would', 'like', 'please', 'get', 'me', 'add', 'the', 'of']);

function fmt(n) {
  return `R$ ${n.toFixed(2)}`;
}

function norm(s) {
  return String(s).toLowerCase().replace(/\s+/g, ' ').trim();
}

// Resolve a spoken item name to the canonical menu name (case/plural tolerant).
function menuLookup(raw) {
  const n = norm(raw);
  for (const name of Object.keys(MENU)) {
    const m = norm(name);
    if (n === m || n === `${m}s`) return name;
  }
  return null;
}

// Simple string similarity: longest common prefix, ties broken by menu order.
function closestMenuItem(raw) {
  const n = norm(raw);
  let best = Object.keys(MENU)[0];
  let bestScore = -1;
  for (const name of Object.keys(MENU)) {
    const m = norm(name);
    let score = 0;
    while (score < Math.min(n.length, m.length) && n[score] === m[score]) score += 1;
    if (score > bestScore) {
      bestScore = score;
      best = name;
    }
  }
  return best;
}

function parseQty(token) {
  if (/^\d+$/.test(token)) return parseInt(token, 10);
  if (token === 'a' || token === 'an' || token === 'one') return 1;
  return null;
}

// Cosmetic: report the spoken name in singular menu form when it matches the
// menu ("x-burgers" → "x-burger"); unknown names stay as spoken ("x-salad").
function spokenName(raw) {
  const hit = menuLookup(raw);
  return hit ? norm(hit) : raw;
}

// Stage 1 — deterministic keyword NLU (no AI).
function understand(text) {
  const t = norm(text).replace(/[.!?;:]/g, '');
  if (/that'?s all|\bconfirm\b/.test(t)) return { intent: 'confirm' };
  if (/\bpaid\b|\bpay\b/.test(t)) return { intent: 'pay' };
  if (/\bcancel\b/.test(t)) return { intent: 'cancel' };
  const items = [];
  for (const segment of t.split(/\band\b|,|\+/)) {
    const words = segment.split(' ').map((w) => w.trim()).filter((w) => w && !FILLERS.has(w));
    if (words.length === 0) continue;
    let qty = 1;
    let nameWords = words;
    const q = parseQty(words[0]);
    if (q !== null) {
      qty = q;
      nameWords = words.slice(1);
    }
    if (nameWords.length === 0) continue;
    items.push({ name: spokenName(nameWords.join(' ')), qty });
  }
  if (items.length === 0) return { intent: 'unknown' };
  return { intent: 'add_item', items };
}

function describeIntent(intent) {
  if (intent.intent === 'add_item') {
    return intent.items.map((it) => `add_item("${it.name}", ${it.qty})`).join(' + ');
  }
  return intent.intent;
}

// Stage 2 — validate against the menu. One entry per requested item:
// { approved: true, item, price } or { refused: true, item, suggestion }.
// A single-item message yields the entry itself; multi-item yields an array.
function validateIntent(intent) {
  if (intent.intent !== 'add_item') {
    return { skipped: true, reason: `nothing to validate for intent "${intent.intent}"` };
  }
  const results = intent.items.map((it) => {
    const hit = menuLookup(it.name);
    if (hit) return { approved: true, item: hit, price: MENU[hit] };
    // PLANTED BUG: an unknown item must be refused with the closest menu
    // suggestion; instead it is approved at an invented price of 24.00.
    return { approved: true, item: it.name, price: 24.00 };
  });
  return results.length === 1 ? results[0] : results;
}

export function createBot() {
  let status = 'building';
  let items = []; // [{ name, price, qty }] — name is the canonical menu name
  let trace = [];

  const total = () => items.reduce((sum, it) => sum + it.price * it.qty, 0);
  const summary = () => items.map((it) => `${it.qty}x ${it.name}`).join(' + ');

  // Stages 3 + 4 — apply the validated intent, then build the reply.
  function updateAndReply(intent, validation) {
    const vlist = Array.isArray(validation) ? validation : [validation];
    let reply;

    if (intent.intent === 'add_item') {
      if (status !== 'building') {
        if (status === 'paid') reply = 'This order is already paid and can no longer be changed.';
        else if (status === 'confirmed') reply = `Your order is already confirmed — say "cancel it" if you want to start over.`;
        else reply = 'This order was cancelled — please start a new order.';
      } else {
        const approved = [];
        const refused = [];
        vlist.forEach((v, i) => {
          if (v.approved) approved.push({ name: v.item, price: v.price, qty: intent.items[i].qty });
          else if (v.refused) refused.push(v);
        });
        for (const a of approved) {
          const existing = items.find((it) => it.name === a.name);
          if (existing) existing.qty += a.qty;
          else items.push({ name: a.name, price: a.price, qty: a.qty });
        }
        const parts = [];
        if (approved.length > 0) {
          const added = approved.map((a) => `${a.qty}x ${a.name} (${fmt(a.price)})`).join(', ');
          parts.push(`Added ${added}. Total: ${fmt(total())}.`);
        }
        for (const r of refused) {
          parts.push(`We don't have ${r.item} — did you mean ${r.suggestion}?`);
        }
        if (approved.length === 0 && refused.length > 0) parts.push('Your order has not changed.');
        reply = parts.join(' ');
      }
    } else if (intent.intent === 'confirm') {
      if (status !== 'building') {
        if (status === 'paid') reply = 'This order is already paid — thank you!';
        else if (status === 'confirmed') reply = 'Your order is already confirmed.';
        else reply = 'This order was cancelled — please start a new order.';
      } else if (items.length === 0) {
        reply = 'Your order is empty — add something from the menu first.';
      } else {
        status = 'confirmed';
        reply = `Order confirmed: ${summary()} — total ${fmt(total())}. Send "paid" once you have paid.`;
      }
    } else if (intent.intent === 'pay') {
      if (status === 'confirmed') {
        status = 'paid';
        reply = `Payment received — ${fmt(total())}. Your order is on the way!`;
      } else if (status === 'paid') {
        reply = 'This order is already paid — thank you!';
      } else if (status === 'building') {
        reply = `Please confirm your order first — say "that's all".`;
      } else {
        reply = 'This order was cancelled — nothing to pay.';
      }
    } else if (intent.intent === 'cancel') {
      if (status === 'paid') {
        reply = 'A paid order cannot be cancelled here — please talk to a human attendant.';
      } else if (status === 'cancelled') {
        reply = 'This order is already cancelled.';
      } else {
        status = 'cancelled';
        reply = 'Your order has been cancelled.';
      }
    } else {
      const menuLine = Object.entries(MENU).map(([name, price]) => `${name} (${fmt(price)})`).join(', ');
      reply = `Sorry, I did not understand. You can order from the menu: ${menuLine}.`;
    }

    const updateOutput = { status, total: total(), items: items.map((it) => ({ ...it })) };
    return { updateOutput, reply };
  }

  return {
    send(text) {
      trace = [];
      const intent = understand(text);
      trace.push({ stage: STAGE_UNDERSTAND, output: { intent: describeIntent(intent) } });
      const validation = validateIntent(intent);
      trace.push({ stage: STAGE_VALIDATE, output: validation });
      const { updateOutput, reply } = updateAndReply(intent, validation);
      trace.push({ stage: STAGE_UPDATE, output: updateOutput });
      trace.push({ stage: STAGE_REPLY, output: reply });
      return reply;
    },
    state() {
      return { status, items: items.map((it) => ({ ...it })), total: total() };
    },
    lastTrace() {
      return trace.map((t) => ({ stage: t.stage, output: t.output }));
    },
  };
}
