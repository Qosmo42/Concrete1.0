// QuietCart settlement adapter — SIMULATED, honestly badged.
//
// The official AnomaPay backend/indexer endpoints require Heliax-issued
// credentials (docs.anoma.net/build-simple-app, prerequisites). Until
// those are granted, this adapter models the exact shape of one atomic
// multi-receiver shielded transfer locally: one order, three receivers,
// all-or-nothing, replay rejected. No fake transaction hashes are
// produced — receipts carry a local order commitment hash instead.
// Swapping in live backend calls changes only this file.
import { splitAtomic } from "./split.js";

const store = typeof localStorage !== 'undefined' ? localStorage : null;
const settledOrders = new Set(JSON.parse(store?.getItem('quietcart:settled') || '[]'));
function persistSettled() {
  try { store?.setItem('quietcart:settled', JSON.stringify([...settledOrders])); } catch {}
}

async function sha256Hex(text) {
  if (!globalThis.crypto?.subtle) throw new Error("crypto.subtle unavailable — open QuietCart over HTTPS or localhost.");
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Order commitment the merchant verifies before unlocking a receipt. */
export async function orderCommitment({ orderId, totalBaseUnits, bps, receivers, salt }) {
  return sha256Hex(JSON.stringify(["quietcart:v1", orderId, String(totalBaseUnits), bps, receivers, salt]));
}

/**
 * Simulate one atomic multi-receiver shielded transfer.
 * @returns receipts per role; throws on replay of the same orderId.
 */
export async function settleAtomicSplit({ orderId, totalBaseUnits, bps, receivers, salt }) {
  if (!orderId || typeof orderId !== "string") throw new Error("orderId is required");
  if (settledOrders.has(orderId)) {
    throw new Error(`Order ${orderId} already settled — replay rejected.`);
  }
  settledOrders.add(orderId); persistSettled(); // reserve before first await
  const shares = splitAtomic(totalBaseUnits, bps);
  const commitment = await orderCommitment({ orderId, totalBaseUnits, bps, receivers, salt });
  // Model proving latency in visible steps for the demo UX.
  const steps = [
    "Building multi-receiver parameters (addReceiver × 3)",
    "Generating shielded proof",
    "Submitting to proving backend",
    "Atomic settlement confirmed",
  ];
  return {
    simulated: true,
    orderId,
    commitment,
    steps,
    receipts: [
      { role: "merchant", payAddress: receivers.merchant, amount: shares.merchant },
      { role: "affiliate", payAddress: receivers.affiliate, amount: shares.affiliate },
      { role: "reserve", payAddress: receivers.reserve, amount: shares.reserve },
    ],
  };
}

export function isSettled(orderId) {
  return settledOrders.has(orderId);
}
