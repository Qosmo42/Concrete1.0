// Minimal Overpay inference client (REST). Never logs prompts, answers or the token.
import { randomUUID } from 'node:crypto';

const BASE = 'https://overpay.com/api/v1';
const LISTING = '7d695e95-6c9c-5a26-a685-57fec7f8bfad';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function call(path, { token, fetchImpl, ...init }) {
  const res = await fetchImpl(BASE + path, {
    ...init,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...init.headers },
    signal: AbortSignal.timeout(20_000),
  });
  const body = await res.json().catch(() => null);
  if (!res.ok) throw new Error(`Overpay HTTP ${res.status} ${body?.error?.code ?? body?.code ?? ''}`.trim());
  return body.data;
}

// Returns { text, model, costUsd, orderId, ms }. Throws on any failure.
export async function infer({
  messages, model = 'openai/gpt-5-mini', maxTokens = 1500, authorizationCents = 5,
  token = process.env.OVERPAY_TOKEN, timeoutMs = 60_000, fetchImpl = fetch,
}) {
  if (!token) throw new Error('OVERPAY_TOKEN is missing');
  const started = Date.now();
  const placed = await call('/orders', {
    token, fetchImpl, method: 'POST',
    headers: { 'Idempotency-Key': randomUUID() },
    body: JSON.stringify({
      listing_id: LISTING,
      buyer_note: JSON.stringify({ model, messages, max_tokens: maxTokens }),
      authorization_cents: authorizationCents,
      pay: 'merchant_credits',
    }),
  });
  const orderId = placed.order?.id ?? placed.id;
  for (;;) {
    const data = await call(`/orders/${orderId}`, { token, fetchImpl });
    const order = data.order ?? data;
    if (order.fulfillment_status === 'delivered') {
      const result = JSON.parse(order.delivered_content);
      if (result.error) throw new Error(`Overpay generation failed: ${result.reason_code ?? 'unknown'}`);
      return {
        text: result.description, model: result.model, orderId, ms: Date.now() - started,
        costUsd: Number(result.usage?.cost ?? result.charged_cents / 100),
      };
    }
    if (['failed', 'cancelled', 'rejected'].includes(order.fulfillment_status)) {
      throw new Error(`Overpay order ${order.fulfillment_status}: ${order.rejection?.reason_code ?? 'unknown'}`);
    }
    if (Date.now() - started > timeoutMs) throw new Error('Overpay timeout');
    await sleep(700);
  }
}
