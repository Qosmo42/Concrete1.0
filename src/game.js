/**
 * "Hedge the vault": the game's rules, with no DOM so they can be tested (see test/game.test.mjs).
 *
 * You run the treasury of a jewellery business that holds gold. Today is Budget day: gold could
 * move sharply, and the board sets the maximum loss it allows. You hedge by selling MCX gold
 * futures (GOLD: 1 kg a lot, GOLD Mini: 100 g a lot). The day trades, and at the close MCX
 * settles the futures in cash once (mark-to-market, MTM): a short position pays MCX if gold
 * closed higher and receives from MCX if it closed lower.
 *
 * - Net loss beyond the board's maximum: 0 points out of 100.
 * - Within it: 50 points, plus up to 50 more for the gold you left unhedged.
 *
 * Simplified: futures settle at the same price as the gold (no basis), prices are worked out in
 * whole rupees per 10 g (MCX's tick) and shown per gram, no costs, and initial margin isn't
 * modelled. Points are a score, not money.
 */

const paise = (x) => Math.round(x * 100) / 100 + 0;

/** MCX gold futures used in the game. Prices are quoted in ₹ per 10 g. */
export const CONTRACTS = {
  GOLD: { name: "GOLD", grams: 1000 },
  GOLDM: { name: "GOLD Mini", grams: 100 },
};
/** Price points through the trading day, from the open (0) to the close. */
export const STEPS = 24;

/** The one day the game plays. */
export const DAY = {
  name: "Budget day",
  brief: "The Union Budget is announced today. It may change the import duty on gold, so the price could jump or fall.",
  range: 4,
  limitPct: 1.5,
};

export const MAX_POINTS = 100;

/** Small seeded random generator (mulberry32), so a game can be replayed from its seed. */
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A move anywhere from −range% to +range%, in 0.5% steps. Never −0. */
export function drawMove(random, range) {
  const steps = range * 2; // half-percent steps on each side
  return (Math.floor(random() * (steps * 2 + 1)) - steps) / 2 + 0;
}

/** The maximum loss the board allows today, in rupees: a share of what the gold is worth at the open. */
export function limitFor(value, limitPct) {
  return paise((value * limitPct) / 100);
}

/** Rupee value of `grams` at a price quoted per 10 g. */
export const valueOf = (grams, price10) => paise((grams * price10) / 10);

/** Grams sold short for a number of GOLD and GOLD Mini lots. */
export const lotsToGrams = (gold, mini) => gold * CONTRACTS.GOLD.grams + mini * CONTRACTS.GOLDM.grams;

/** The same grams as GOLD + GOLD Mini lots, using as many 1 kg lots as possible. */
export function gramsToLots(grams) {
  const gold = Math.floor(grams / CONTRACTS.GOLD.grams);
  return { gold, mini: Math.round((grams - gold * CONTRACTS.GOLD.grams) / CONTRACTS.GOLDM.grams) };
}

/** If gold falls the full range, the net loss with this many grams hedged (a positive number of rupees). */
export function worstLoss(grams, price10, range, hedgedGrams) {
  return paise(valueOf(grams - hedgedGrams, price10) * (range / 100));
}

/** The fewest grams (whole 100 g lots) to hedge so that a full fall stays within the limit. */
export function safeGrams(grams, price10, range, limit) {
  const max = Math.floor(grams / CONTRACTS.GOLDM.grams) * CONTRACTS.GOLDM.grams;
  for (let h = 0; h <= max; h += CONTRACTS.GOLDM.grams) if (worstLoss(grams, price10, range, h) <= limit) return h;
  return max;
}

export function pointsFor(hedgePct, breached) {
  return breached ? 0 : 50 + Math.round((100 - hedgePct) / 2);
}

/**
 * The day's prices from the open to the close (₹ per 10 g, whole rupees): STEPS + 1 numbers, starting at `open10`.
 * The day's overall move is drawn first (within ±range, 0.5% steps); the price wanders around a straight
 * line to it (a "Brownian bridge"), so it doesn't move in one direction all day.
 */
export function pricePath(random, open10, range, steps = STEPS) {
  const move = drawMove(random, range);
  const swing = range / 100 / Math.sqrt(steps); // a step's typical swing, as a share of price
  const walk = [0];
  for (let k = 1; k <= steps; k++) walk.push(walk[k - 1] + (random() + random() + random() - 1.5) * swing);
  const path = [open10];
  for (let k = 1; k <= steps; k++) {
    const t = k / steps;
    const x = walk[k] - t * walk[steps] + t * (move / 100);
    path.push(Math.max(1, Math.round(open10 * (1 + x))));
  }
  return path;
}

/** If the futures were settled at `price10`: −(grams sold) × (price − open) ÷ 10. Negative means you pay MCX. */
export const mtmAt = (hedgedGrams, open10, price10) => paise((-hedgedGrams * (price10 - open10)) / 10);

/**
 * Plays the day. MCX settles the futures once, at the closing price.
 * @param {{ grams: number, path: number[], hedgedGrams: number, day: typeof DAY }} d
 */
export function playDay({ grams, path, hedgedGrams, day }) {
  const open = path[0];
  const close = path[path.length - 1];
  const value = valueOf(grams, open);
  const mtm = mtmAt(hedgedGrams, open, close);
  const inventoryChange = paise(valueOf(grams, close) - value);
  const netChange = paise(inventoryChange + mtm);
  const limit = limitFor(value, day.limitPct);
  const breached = netChange < -limit;
  const hedgePct = grams > 0 ? (hedgedGrams / grams) * 100 : 0;
  return {
    open, close, value, path,
    movePct: ((close - open) / open) * 100,
    hedgedGrams, hedgePct,
    inventoryChange, mtm, netChange,
    limit, breached,
    points: pointsFor(hedgePct, breached),
    safeGrams: safeGrams(grams, open, day.range, limit),
  };
}
