/**
 * Gold inventory hedged with a short futures position — the arithmetic behind the simulator.
 * Pure functions, no DOM, so the numbers can be tested on their own (see test/calc.test.mjs).
 *
 * Deliberately simple, and said so on screen: the futures price is assumed to move exactly with
 * the gold price (no basis risk); transaction costs, margin and selling margins are left out.
 * Every result is a mark-to-market change in value, not a realised profit or loss.
 */

export const LIMITS = {
  movePct: { min: -20, max: 20, step: 0.5 },
  hedgePct: { min: 0, max: 100, step: 1 },
  quantityKg: { min: 0.001, max: 1_000_000 },
  pricePerGram: { min: 0.01, max: 10_000_000 },
};

export const DEFAULTS = { quantityKg: 10, pricePerGram: 13000, hedgePct: 70, movePct: 10 };

/** To the paisa, the smallest unit of a rupee amount. Never returns −0. */
const paise = (x) => Math.round(x * 100) / 100 + 0;
const clean = (x) => +x.toFixed(6) + 0;

/**
 * @param {{ quantityKg: number, pricePerGram: number, hedgePct: number, movePct: number }} input
 */
export function goldHedge({ quantityKg, pricePerGram, hedgePct, movePct }) {
  const grams = quantityKg * 1000;
  const move = movePct / 100;
  const hedged = hedgePct / 100;
  const newPricePerGram = pricePerGram * (1 + move);

  const originalValue = grams * pricePerGram;
  const updatedValue = grams * newPricePerGram;
  const inventoryChange = originalValue * move;
  // Short futures on `hedged` of the gold: gains when the price falls, loses when it rises.
  const hedgeChange = -inventoryChange * hedged;

  return {
    grams: clean(grams),
    hedgedGrams: clean(grams * hedged),
    unhedgedGrams: clean(grams * (1 - hedged)),
    newPricePerGram: paise(newPricePerGram),
    originalValue: paise(originalValue),
    updatedValue: paise(updatedValue),
    inventoryChange: paise(inventoryChange),
    hedgeChange: paise(hedgeChange),
    netChange: paise(inventoryChange + hedgeChange),
    unhedgedValue: paise(updatedValue * (1 - hedged)),
  };
}

/* ───────────── Indian number formatting ───────────── */

/** Decimal places a number really has: 24.6 → 1, 1250 → 0. Used so nothing is rounded on screen. */
function decimalsOf(v) {
  const [m, e] = String(Math.abs(v)).split("e");
  return Math.min(20, Math.max(0, (m.split(".")[1] ?? "").length - Number(e ?? 0)));
}

const groupIN = (v) => new Intl.NumberFormat("en-IN", { maximumFractionDigits: decimalsOf(v) }).format(Math.abs(v));

/** 130000000 → "₹13,00,00,000"; signed → "+₹1,30,00,000" / "−₹91,00,000". */
export function inr(v, { signed = false } = {}) {
  const sign = v < 0 ? "−" : signed && v > 0 ? "+" : "";
  return `${sign}₹${groupIN(v)}`;
}

export function pct(v, { signed = false } = {}) {
  const sign = v < 0 ? "−" : signed && v > 0 ? "+" : "";
  return `${sign}${groupIN(v)}%`;
}

/** 10000 g → "10 kg", 500 g → "500 g". */
export function qty(grams) {
  return grams >= 1000 || grams === 0 ? `${groupIN(grams / 1000)} kg` : `${groupIN(grams)} g`;
}

/** "13,000" / "₹13,000.50" / " 10 " → number; anything else → NaN. */
export function parseAmount(raw) {
  const s = String(raw).replace(/[₹,\s]/g, "");
  return /^\d*\.?\d+$/.test(s) ? Number(s) : Number.NaN;
}

/** Starting values from the page address, e.g. ?kg=10&price=13000&hedge=70&move=10. Bad values fall back to defaults. */
export function readParams(search) {
  const q = new URLSearchParams(search);
  const pick = (key, name) => {
    const v = parseAmount(q.get(key)?.replace(/^-/, "") ?? "") * (q.get(key)?.trim().startsWith("-") ? -1 : 1);
    const { min, max } = LIMITS[name];
    return Number.isFinite(v) && v >= min && v <= max ? v : DEFAULTS[name];
  };
  return {
    quantityKg: pick("kg", "quantityKg"),
    pricePerGram: pick("price", "pricePerGram"),
    hedgePct: pick("hedge", "hedgePct"),
    movePct: pick("move", "movePct"),
    title: (q.get("title") ?? "").slice(0, 140),
    theme: ["light", "dark"].includes(q.get("theme")) ? q.get("theme") : "auto",
  };
}
