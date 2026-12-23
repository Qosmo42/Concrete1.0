import type { FoodLogEntry, MacroTargets } from "../types";

export interface Per100gMacros {
  kcalPer100g: number;
  proteinPer100g: number;
  carbsPer100g: number;
  fatPer100g: number;
}

export interface MacroProgressItem {
  consumed: number;
  target: number;
  remaining: number; // negative when over target
  percent: number; // 0..100 for bar width
  isOver: boolean;
}

export interface DailyMacroSummary {
  consumed: MacroTargets;
  remaining: MacroTargets;
  progress: {
    kcal: MacroProgressItem;
    protein: MacroProgressItem;
    carbs: MacroProgressItem;
    fat: MacroProgressItem;
  };
}

export function round1(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.round(n * 10) / 10;
}

export function calcMacrosForGrams(per100g: Per100gMacros, grams: number): MacroTargets {
  const safeGrams = Math.max(0, Number.isFinite(grams) ? grams : 0);
  const factor = safeGrams / 100;
  return {
    kcal: Math.round(Math.max(0, per100g.kcalPer100g) * factor),
    protein: round1(Math.max(0, per100g.proteinPer100g) * factor),
    carbs: round1(Math.max(0, per100g.carbsPer100g) * factor),
    fat: round1(Math.max(0, per100g.fatPer100g) * factor),
  };
}

export function sumDailyMacros(entries: Pick<FoodLogEntry, "kcal" | "protein" | "carbs" | "fat">[]): MacroTargets {
  let kcal = 0;
  let protein = 0;
  let carbs = 0;
  let fat = 0;
  for (const e of entries) {
    kcal += Number.isFinite(e.kcal) ? e.kcal : 0;
    protein += Number.isFinite(e.protein) ? e.protein : 0;
    carbs += Number.isFinite(e.carbs) ? e.carbs : 0;
    fat += Number.isFinite(e.fat) ? e.fat : 0;
  }
  return {
    kcal: Math.round(kcal),
    protein: round1(protein),
    carbs: round1(carbs),
    fat: round1(fat),
  };
}

function buildProgress(consumed: number, target: number, roundInt: boolean): MacroProgressItem {
  const safeTarget = Math.max(0, Number.isFinite(target) ? target : 0);
  const diff = safeTarget - consumed;
  const remaining = roundInt ? Math.round(diff) : round1(diff);
  const percent = safeTarget > 0 ? Math.min(100, Math.max(0, (consumed / safeTarget) * 100)) : consumed > 0 ? 100 : 0;
  return {
    consumed: roundInt ? Math.round(consumed) : round1(consumed),
    target: roundInt ? Math.round(safeTarget) : round1(safeTarget),
    remaining,
    percent,
    isOver: remaining < 0,
  };
}

export function calcDailyMacroSummary(consumed: MacroTargets, targets: MacroTargets): DailyMacroSummary {
  const kcal = buildProgress(consumed.kcal, targets.kcal, true);
  const protein = buildProgress(consumed.protein, targets.protein, false);
  const carbs = buildProgress(consumed.carbs, targets.carbs, false);
  const fat = buildProgress(consumed.fat, targets.fat, false);

  return {
    consumed,
    remaining: {
      kcal: kcal.remaining,
      protein: protein.remaining,
      carbs: carbs.remaining,
      fat: fat.remaining,
    },
    progress: { kcal, protein, carbs, fat },
  };
}

/** Parses user/API numbers, accepting decimal comma ("12,4") as used on Norwegian iPhones and labels. */
export function parseNum(v: unknown): number {
  if (typeof v === "number") return Number.isFinite(v) ? v : NaN;
  if (typeof v !== "string") return NaN;
  const s = v.trim().replace(/\s+/g, "").replace(",", ".");
  if (!s) return NaN;
  const n = Number(s);
  return Number.isFinite(n) ? n : NaN;
}
