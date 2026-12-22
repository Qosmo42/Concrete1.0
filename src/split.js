// QuietCart atomic split engine.
//
// Splits a cart total (integer base units, e.g. USDC 6-decimals) across
// merchant / affiliate / reserve by basis points. Pure integer math:
// every share is floored, and the deterministic remainder goes to the
// merchant, so shares ALWAYS sum exactly to the cart total. This mirrors
// what one AnomaPay multi-receiver shielded transfer settles atomically.

export const BPS_TOTAL = 10000;

export function validateSplitBps(bps) {
  if (!bps || typeof bps !== 'object') throw new Error('split bps must be an object');
  const { merchantBps, affiliateBps, reserveBps } = bps;
  for (const [name, v] of Object.entries({ merchantBps, affiliateBps, reserveBps })) {
    if (!Number.isInteger(v) || v < 0 || v > BPS_TOTAL) {
      throw new Error(`${name} must be an integer between 0 and ${BPS_TOTAL}, got ${v}`);
    }
  }
  const sum = merchantBps + affiliateBps + reserveBps;
  if (sum !== BPS_TOTAL) {
    throw new Error(`split basis points must sum to ${BPS_TOTAL}, got ${sum}`);
  }
  if (merchantBps === 0) {
    throw new Error("merchantBps must be greater than 0");
  }
}

/**
 * @param {bigint} totalBaseUnits cart total in integer base units (> 0)
 * @param {{merchantBps:number, affiliateBps:number, reserveBps:number}} bps
 * @returns {{merchant: bigint, affiliate: bigint, reserve: bigint}}
 */
export function splitAtomic(totalBaseUnits, bps) {
  if (typeof totalBaseUnits !== "bigint") {
    throw new Error("totalBaseUnits must be a bigint");
  }
  if (totalBaseUnits <= 0n) {
    throw new Error("totalBaseUnits must be positive");
  }
  validateSplitBps(bps);
  const affiliate = (totalBaseUnits * BigInt(bps.affiliateBps)) / BigInt(BPS_TOTAL);
  const reserve = (totalBaseUnits * BigInt(bps.reserveBps)) / BigInt(BPS_TOTAL);
  // Merchant absorbs the deterministic rounding remainder: sum is exact.
  const merchant = totalBaseUnits - affiliate - reserve;
  return { merchant, affiliate, reserve };
}

/** Parse a decimal string like "49.99" into base units (default 6 decimals). */
export function parseUnits(decimalString, decimals = 6) {
  const s = String(decimalString).trim();
  if (!/^\d+(\.\d+)?$/.test(s)) throw new Error(`invalid amount: ${decimalString}`);
  const [whole, frac = ""] = s.split(".");
  if (frac.length > decimals) throw new Error(`too many decimal places (max ${decimals})`);
  return BigInt(whole) * 10n ** BigInt(decimals) + BigInt(frac.padEnd(decimals, "0") || "0");
}

/** Format base units back to a trimmed decimal string. */
export function formatUnits(baseUnits, decimals = 6) {
  const neg = baseUnits < 0n;
  const abs = neg ? -baseUnits : baseUnits;
  const scale = 10n ** BigInt(decimals);
  const whole = abs / scale;
  const frac = (abs % scale).toString().padStart(decimals, "0").replace(/0+$/, "");
  return `${neg ? "-" : ""}${whole}${frac ? "." + frac : ""}`;
}
