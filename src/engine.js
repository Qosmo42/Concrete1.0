// Applies chain payments to vaults, resolves cancels and moves deadlines.
import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { checkInCode, randomHex } from '../public/crypto.js';
import { classifyPhrase } from './duress.js';
import { parseMemo } from './memo.js';
import { applyCheckIn, cancelVault, createVault, isActive, paymentId, recordPayment, release, tick } from './vault.js';

export const PRICE_ZAT = 100_000; // 0.001 TAZ per check-in
export const MIN_INTERVAL_MS = 5 * 60_000;
export const CANCEL_MIN_MS = 30_000; // every cancel shows "processing" for at least this long
export const AI_RETRY_MS = 20_000;

const normal = (phrase) => phrase.normalize('NFC').trim();
export function hashPhrase(phrase, salt = randomBytes(16).toString('hex')) {
  return { salt, hash: scryptSync(normal(phrase), salt, 32).toString('hex') };
}
export function safeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  return timingSafeEqual(Buffer.from(a), Buffer.from(b));
}

const HEX64 = /^[0-9a-f]{64}$/;
export function newVault(input, { address, now, minIntervalMs = MIN_INTERVAL_MS }) {
  const bad = (field) => { throw Object.assign(new Error(`Invalid ${field}`), { status: 400 }); };
  const int = (field, min, max) => (Number.isInteger(input[field]) && input[field] >= min && input[field] <= max ? input[field] : bad(field));
  const text = (field, maxBytes) => (typeof input[field] === 'string' && input[field].trim() && Buffer.byteLength(input[field]) <= maxBytes ? input[field] : bad(field));
  for (const f of ['halfB', 'recipientAuth', 'ownerSecret']) if (!HEX64.test(input[f])) bad(f);
  if (!/^[A-Za-z0-9+/]+=*$/.test(text('ciphertext', 100_000))) bad('ciphertext');
  return createVault({
    id: randomHex(8), address, now, priceZat: PRICE_ZAT,
    intervalMs: int('intervalMs', minIntervalMs, 366 * 86_400_000),
    missed: int('missed', 1, 100),
    graceMs: int('graceMs', 60_000, 366 * 86_400_000),
    ciphertext: input.ciphertext, halfB: input.halfB, recipientAuth: input.recipientAuth, ownerSecret: input.ownerSecret,
    cancelPhrase: hashPhrase(text('cancelPhrase', 200)),
    duressRule: text('duressRule', 1000),
  });
}

async function handlePayment(store, payment, { now, classify, aiUp }) {
  const memo = parseMemo(payment.memo);
  const vault = memo && store.get(memo.vaultId);
  if (!vault || !isActive(vault)) return;
  const id = paymentId(payment);
  if (vault.seen.includes(id)) return;
  const resuming = vault.cancel?.status === 'processing' && vault.cancel.id === id;
  if (!resuming && memo.counter <= vault.lastCounter) return; // reused code
  const code = await checkInCode({ ownerSecret: vault.ownerSecret, vaultId: vault.id, action: memo.action, counter: memo.counter });
  if (!safeEqual(code, memo.code)) return;

  if (memo.action === 'OK') {
    store.put(applyCheckIn(vault, { ...payment, paidAt: Math.min(payment.paidAt, now()) }, memo.counter));
    return;
  }

  // CANCEL. The phrase is never stored: until it is resolved the payment stays unseen,
  // so the phrase is read again from the chain on the next pass or after a restart.
  if (resuming && now() < vault.cancel.retryAt) return;
  const cancel = resuming ? vault.cancel : { id, status: 'processing', receivedAt: now(), retryAt: 0 };
  const pending = { ...vault, lastCounter: Math.max(vault.lastCounter, memo.counter), cancel };
  store.put(pending);
  const done = (status) => ({ ...recordPayment(pending, payment, memo.counter), cancel: { ...cancel, status } });

  if (safeEqual(hashPhrase(memo.phrase, vault.cancelPhrase.salt).hash, vault.cancelPhrase.hash)) {
    // While the AI is down a duress cancel waits, so an exact cancel must look the same.
    const closed = cancelVault(done('closed'), now());
    store.put(aiUp ? closed : { ...closed, cancel: { ...closed.cancel, masked: true } });
    return;
  }
  const answer = await classify({ rule: vault.duressRule, phrase: normal(memo.phrase) });
  if (!answer.ok) {
    store.put({ ...pending, cancel: { ...cancel, retryAt: now() + AI_RETRY_MS, aiUnavailable: true } });
    return;
  }
  const resolved = { ...done(answer.label === 'DURESS' ? 'closed' : 'unrecognised'), aiCostUsd: vault.aiCostUsd + answer.costUsd };
  if (answer.label === 'DURESS') store.put(release(resolved, 'duress', now()));
  else store.put({ ...resolved, deadline: vault.deadline + (now() - cancel.receivedAt) });
}

// One pass. sync: { ok, tipTime }. payments must come from the same sync.
export async function processPass(store, { payments, sync, now = Date.now, classify = classifyPhrase, aiUp = true }) {
  if (sync.ok) for (const p of payments) await handlePayment(store, p, { now, classify, aiUp });
  for (const v of store.all()) {
    if (aiUp && v.cancel?.masked) { store.put({ ...v, cancel: { ...v.cancel, masked: false } }); continue; }
    const next = tick(v, { now: now(), sync });
    if (next !== v) store.put(next);
  }
}

// Adds the public size to new check-ins, for the "what the world sees" panel.
export async function addPublicSizes(store, sizeOf) {
  for (const { id, beats } of store.all()) {
    for (const beat of beats.filter((b) => b.txid && b.size === null)) {
      const size = await sizeOf(beat.txid).catch(() => null);
      if (size === null) continue;
      const v = store.get(id);
      store.put({ ...v, beats: v.beats.map((b) => (b.txid === beat.txid ? { ...b, size } : b)) });
    }
  }
}

// What the owner page may see. A cancel and a duress release must give identical output,
// because someone may be watching the owner.
export function ownerView(v, now) {
  const c = v.cancel;
  if (c && (c.status === 'processing' || c.masked || now < c.receivedAt + CANCEL_MIN_MS)) return { id: v.id, state: 'processing' };
  if (c?.status === 'closed') return { id: v.id, state: 'cancelled' };
  return {
    id: v.id, state: v.state, address: v.address, createdAt: v.createdAt, closedAt: v.closedAt ?? null, deadline: v.deadline, graceMs: v.graceMs, intervalMs: v.intervalMs,
    missed: v.missed, nextCounter: v.lastCounter + 1, priceZat: v.priceZat, receivedZat: v.receivedZat,
    shortfallZat: v.shortfallZat, aiCostUsd: v.aiCostUsd, beats: v.beats,
    notice: c?.status === 'unrecognised' ? 'phrase_not_recognised' : null,
  };
}
