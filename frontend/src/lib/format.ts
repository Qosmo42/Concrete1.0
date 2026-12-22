import type { Num } from "../types/dashboard";

const DASH = "–"; // shown for unavailable values: never 0

export const isNum = (x: Num | undefined): x is number => typeof x === "number" && Number.isFinite(x);

/** Value already in percent units (1 = 1%). */
export function pct(x: Num | undefined, digits = 2): string {
  return isNum(x) ? `${x.toFixed(digits)}%` : DASH;
}

/** Decimal fraction shown as percent (0.25 = 25%). */
export function frac(x: Num | undefined, digits = 1): string {
  return isNum(x) ? `${(x * 100).toFixed(digits)}%` : DASH;
}

export function num(x: Num | undefined, digits = 2): string {
  return isNum(x) ? x.toFixed(digits) : DASH;
}

export function pval(x: Num | undefined): string {
  if (!isNum(x)) return DASH;
  return x < 0.001 ? "<0.001" : x.toFixed(3);
}

export function signedFrac(x: Num | undefined, digits = 0): string {
  if (!isNum(x)) return DASH;
  const v = (x * 100).toFixed(digits);
  return x > 0 ? `+${v}%` : `${v}%`;
}

export const ticker = (t: string) => t.replace(/\.NS$/, "");
