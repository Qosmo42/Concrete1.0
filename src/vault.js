// Vault state machine. Pure functions with an injected clock; all times are in milliseconds.
// armed -> grace -> released, or armed/grace -> cancelled. Released and cancelled are final.
// Rule: never release because of our own outage. Only silence that we actually observed counts.

export const MAX_TIP_AGE = 10 * 60_000; // an older chain tip means the chain or our sync is stalled
export const MAX_GAP = 5 * 60_000; // a longer jump between scanned block times is an outage (ours or the chain's)

export const isActive = (v) => v.state === 'armed' || v.state === 'grace';
export const paymentId = (p) => `${p.txid}:${p.pool}:${p.outputIndex}`;

export function createVault({ id, intervalMs, missed, graceMs, now, ...rest }) {
  return {
    ...rest, id, intervalMs, missed, graceMs, state: 'armed', createdAt: now,
    deadline: now + intervalMs * missed, observedUntil: now,
    seen: [], lastCounter: 0, receivedZat: 0, shortfallZat: 0, aiCostUsd: 0, beats: [], cancel: null,
  };
}

// A valid memo was paid for: remember it once, count the money. Safety before billing:
// a low payment is accepted and only the shortfall is recorded.
export function recordPayment(vault, payment, counter) {
  return {
    ...vault,
    seen: [...vault.seen, paymentId(payment)],
    lastCounter: Math.max(vault.lastCounter, counter),
    receivedZat: vault.receivedZat + payment.value,
    shortfallZat: Math.max(0, (vault.priceZat ?? 0) - payment.value),
  };
}

// The deadline runs from the block time, so a rescan after a restart gives the same result.
// It never moves backwards.
export function applyCheckIn(vault, payment, counter = vault.lastCounter + 1) {
  if (vault.seen.includes(paymentId(payment)) || !isActive(vault)) return vault;
  const deadline = Math.max(vault.deadline, payment.paidAt + vault.intervalMs * vault.missed);
  return {
    ...recordPayment(vault, payment, counter), deadline, state: 'armed',
    beats: [...vault.beats, { at: payment.paidAt, txid: payment.txid, height: payment.height ?? null, value: payment.value, counter, size: null }],
  };
}

// Call only after the payments found by the same sync were applied.
// sync: { ok, tipTime } where tipTime is the time of the last scanned block.
export function tick(vault, { now, sync }) {
  if (!isActive(vault)) return vault;
  if (!sync.ok || now - sync.tipTime > MAX_TIP_AGE) return vault;
  // Measured in block time: it covers both a stopped server and a stalled chain.
  const gap = sync.tipTime - vault.observedUntil;
  const deadline = vault.deadline + (gap > MAX_GAP ? gap : 0);
  const next = { ...vault, deadline, observedUntil: Math.max(vault.observedUntil, sync.tipTime) };
  // A cancel that is still being checked freezes the vault: no release, no deletion.
  if (vault.cancel?.status === 'processing') return next;
  if (now < deadline) return { ...next, state: 'armed' };
  // The scanned chain itself must reach past the end of the grace period.
  if (Math.min(now, sync.tipTime) < deadline + vault.graceMs) return { ...next, state: 'grace' };
  return release(next, 'silence', now);
}

export const release = (vault, reason, now) => ({ ...vault, state: 'released', releasedBy: reason, closedAt: now });

// Deletes everything that could open the letter, plus the owner's phrase data.
export const cancelVault = (vault, now) => ({
  ...vault, state: 'cancelled', closedAt: now,
  ciphertext: null, halfB: null, recipientAuth: null, cancelPhrase: null, duressRule: null,
});
