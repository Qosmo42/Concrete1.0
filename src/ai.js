// The only door to Overpay. Retries across models, never throws, never invents output.
// On failure the caller gets { ok: false } and must keep the vault armed.
import { appendFileSync, existsSync, writeFileSync } from 'node:fs';
import { infer } from './overpay.js';

// Models that answer without a hidden reasoning phase, so tiny token limits work.
export const MODELS = ['anthropic/claude-haiku-4.5', 'deepseek/deepseek-chat', 'mistralai/mistral-large-2512', 'meta-llama/llama-3.3-70b-instruct'];
const PROOF = new URL('../docs/OVERPAY_PROOF.md', import.meta.url);

// Set only by the periodic probe, never by a vault's own call: otherwise the status line
// on the owner page would reveal that a cancel phrase was sent to the AI.
export const aiStatus = { state: 'unknown' };
export async function probeAi(call = aiCall) {
  const r = await call({ purpose: 'availability probe', maxTokens: 16, messages: [{ role: 'user', content: 'Answer one word: READY' }] });
  aiStatus.state = r.ok ? 'available' : 'unavailable';
  return r.ok;
}

// Order ids, model and cost only: never prompts, phrases or answers.
export function recordProof({ purpose, orderId, model, costUsd, ms }, file = PROOF) {
  if (!existsSync(file)) {
    writeFileSync(file, `# Overpay proof

Written by src/ai.js after each successful real call. Order ids can be checked in the Overpay account. No prompts or answers are stored.

| Time (UTC) | Purpose | Order id | Model | Cost, USD | ms |
|---|---|---|---|---|---|
`);
  }
  appendFileSync(file, `| ${new Date().toISOString()} | ${purpose} | ${orderId} | ${model} | ${costUsd} | ${ms} |\n`);
}

export async function aiCall({
  purpose, messages, maxTokens, parse = (t) => t, models = MODELS,
  inferImpl = infer, onSuccess = recordProof, pauseMs = 500,
}) {
  let reason = 'unavailable';
  for (const [i, model] of models.entries()) {
    if (i) await new Promise((r) => setTimeout(r, pauseMs));
    try {
      const a = await inferImpl({ messages, model, maxTokens, authorizationCents: 10, timeoutMs: 25_000 });
      onSuccess({ purpose, ...a });
      const value = parse(a.text);
      return { ok: true, value, costUsd: a.costUsd, model: a.model, orderId: a.orderId };
    } catch (error) {
      reason = error.message;
    }
  }
  return { ok: false, reason };
}
