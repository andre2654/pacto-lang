// Pacto v3 — module F: bridge to the AI backend (SPEC §10).
// callAI(prompt): spawns `PACTO_AI_CMD || 'claude -p --output-format text'`,
// writes the prompt on stdin, resolves with stdout. 5-minute timeout
// (override with PACTO_AI_TIMEOUT_MS, used by tests).

import { spawn } from 'node:child_process';

const DEFAULT_TIMEOUT_MS = 5 * 60 * 1000;

function timeoutMs() {
  const n = Number(process.env.PACTO_AI_TIMEOUT_MS);
  return Number.isFinite(n) && n > 0 ? n : DEFAULT_TIMEOUT_MS;
}

function aiError(msg) {
  const e = new Error(msg);
  e.exitCode = 3; // hint for the CLI: AI backend error
  return e;
}

export function callAI(prompt) {
  const cmd = process.env.PACTO_AI_CMD || 'claude -p --output-format text';
  const limit = timeoutMs();
  return new Promise((resolve, reject) => {
    let child;
    try {
      child = spawn(cmd, { shell: true, stdio: ['pipe', 'pipe', 'pipe'] });
    } catch (e) {
      reject(aiError(`AI backend could not be spawned (command: ${cmd}): ${e.message}. Set PACTO_AI_CMD to a working command.`));
      return;
    }
    let out = '';
    let errOut = '';
    let settled = false;
    const finish = (fn, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      fn(value);
    };
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      finish(reject, aiError(
        `AI backend timed out after ${Math.round(limit / 1000)}s (command: ${cmd}). ` +
        `Increase PACTO_AI_TIMEOUT_MS or point PACTO_AI_CMD at a faster backend.`));
    }, limit);
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', (d) => { out += d; });
    child.stderr.on('data', (d) => { errOut += d; });
    child.on('error', (e) => finish(reject, aiError(
      `AI backend failed to start (command: ${cmd}): ${e.message}. Set PACTO_AI_CMD to a working command.`)));
    child.on('close', (code, signal) => {
      if (code === 0) finish(resolve, out);
      else finish(reject, aiError(
        `AI backend exited with ${code === null ? `signal ${signal}` : `code ${code}`} (command: ${cmd})` +
        `${errOut.trim() ? `: ${errOut.trim().slice(0, 500)}` : ''}`));
    });
    child.stdin.on('error', () => {}); // backend may exit without reading stdin — not our failure mode
    child.stdin.end(String(prompt));
  });
}

// Strip a wrapping Markdown code fence (``` or ```lang) from an AI reply.
// Returns the trimmed input unchanged when it is not fully fence-wrapped.
export function stripFences(s) {
  const str = String(s ?? '').trim();
  const m = str.match(/^```[\w-]*[^\S\n]*\n([\s\S]*?)\n?```$/);
  return m ? m[1] : str;
}
