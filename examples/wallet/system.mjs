// Wallet API — the FIXED implementation (second-domain example).
// A payments-style prepaid balance: deposits, withdrawals, idempotent request
// ids, a compliance freeze. Deterministic parsing — NO AI at runtime. Every
// request() produces a 4-stage trace matching the contract Flow
// "a request hits the wallet".

const STAGE_PARSE = 'parse the request';
const STAGE_AUTHORIZE = 'authorize';
const STAGE_APPEND = 'append to the ledger';
const STAGE_RESPOND = 'respond';

const fmt = (n) => n.toFixed(2);

function norm(s) {
  return String(s).toLowerCase().replace(/\s+/g, ' ').trim();
}

// Stage 1 — deterministic request parsing (no AI): three commands,
// everything else is unknown.
function parseRequest(text) {
  const t = norm(text).replace(/[.!?]+$/, '');
  const m = /^(deposit|withdraw) (\d+(?:\.\d+)?) \(req ([a-z0-9_-]+)\)$/.exec(t);
  if (m) return { op: m[1], amount: Number(m[2]), requestId: m[3] };
  if (t === 'freeze the wallet') return { op: 'freeze' };
  return { op: 'unknown', raw: String(text) };
}

function describeCommand(cmd) {
  if (cmd.op === 'deposit' || cmd.op === 'withdraw') {
    return `${cmd.op}(${fmt(cmd.amount)}, req "${cmd.requestId}")`;
  }
  if (cmd.op === 'freeze') return 'freeze()';
  return `unknown(${JSON.stringify(cmd.raw)})`;
}

// Stage 2 — authorize. Output: { approved: true, op, amount?, requestId? }
// or { refused: true, op?, requestId?, reason }.
function authorize(cmd, wallet) {
  if (cmd.op === 'unknown') {
    return { refused: true, reason: 'unrecognized request' };
  }
  if (cmd.op === 'freeze') {
    return { approved: true, op: 'freeze' };
  }
  if (wallet.status === 'frozen') {
    return { refused: true, op: cmd.op, requestId: cmd.requestId, reason: 'the wallet is frozen' };
  }
  if (!(cmd.amount > 0)) {
    return { refused: true, op: cmd.op, requestId: cmd.requestId, reason: 'the amount must be positive' };
  }
  // Idempotency: a request id already applied to the ledger is a duplicate.
  if (wallet.ledger.some((e) => e.requestId === cmd.requestId)) {
    return {
      refused: true,
      op: cmd.op,
      requestId: cmd.requestId,
      reason: `duplicate request "${cmd.requestId}" — already applied`,
    };
  }
  if (cmd.op === 'withdraw' && cmd.amount > wallet.balance() + 1e-9) {
    return {
      refused: true,
      op: cmd.op,
      requestId: cmd.requestId,
      reason: `insufficient funds — the balance is ${fmt(wallet.balance())}`,
    };
  }
  return { approved: true, op: cmd.op, amount: cmd.amount, requestId: cmd.requestId };
}

export function createWallet() {
  let status = 'active';
  const ledger = []; // [{ requestId, amount }] — signed: + deposit, − withdrawal
  let trace = [];

  const balance = () => ledger.reduce((sum, e) => sum + e.amount, 0);

  // Stage 3 — apply the authorized command; the balance is derived from the ledger.
  function applyToLedger(auth) {
    let appended = null;
    if (auth.approved && auth.op === 'freeze') {
      status = 'frozen';
    } else if (auth.approved) {
      appended = { requestId: auth.requestId, amount: auth.op === 'deposit' ? auth.amount : -auth.amount };
      ledger.push(appended);
    }
    return { balance: balance(), ledger: ledger.map((e) => ({ ...e })), appended };
  }

  // Stage 4 — the receipt. Always quotes the current balance.
  function respond(cmd, auth) {
    if (auth.refused) {
      const usage = cmd.op === 'unknown'
        ? ' Try "deposit 10.00 (req a1)", "withdraw 5.00 (req a2)" or "freeze the wallet".'
        : '';
      return `Refused: ${auth.reason}.${usage} Balance: ${fmt(balance())}.`;
    }
    if (auth.op === 'freeze') return `Wallet frozen by compliance. Balance: ${fmt(balance())}.`;
    const verb = auth.op === 'deposit' ? 'Deposited' : 'Withdrew';
    return `${verb} ${fmt(auth.amount)} (req ${auth.requestId}). Balance: ${fmt(balance())}.`;
  }

  return {
    request(text) {
      trace = [];
      const cmd = parseRequest(text);
      trace.push({ stage: STAGE_PARSE, output: { command: describeCommand(cmd) } });
      const auth = authorize(cmd, { status, ledger, balance });
      trace.push({ stage: STAGE_AUTHORIZE, output: auth });
      const applied = applyToLedger(auth);
      trace.push({ stage: STAGE_APPEND, output: applied });
      const reply = respond(cmd, auth);
      trace.push({ stage: STAGE_RESPOND, output: reply });
      return reply;
    },
    state() {
      return { status, balance: balance(), ledger: ledger.map((e) => ({ ...e })) };
    },
    lastTrace() {
      return trace.map((t) => ({ stage: t.stage, output: t.output }));
    },
  };
}
