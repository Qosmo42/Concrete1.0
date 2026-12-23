import type { MacroTargets } from "../types";
import type { MealItem } from "./gemini";
import { calcMacrosForGrams, round1 } from "./macros";

export const BASIS_LABEL: Record<MealItem["basis"], string> = { raw: "raw", dry: "dry", cooked: "cooked", est: "est." };

export function mealItemLogName(item: Pick<MealItem, "name" | "basis">): string {
  return item.basis === "raw" || item.basis === "dry" ? `${item.name} (${item.basis})` : item.name;
}

export function mealTotals(items: Pick<MealItem, "grams" | "kcalPer100g" | "proteinPer100g" | "carbsPer100g" | "fatPer100g">[]): MacroTargets {
  let kcal = 0, protein = 0, carbs = 0, fat = 0;
  for (const it of items) {
    const m = calcMacrosForGrams(it, it.grams);
    kcal += m.kcal; protein += m.protein; carbs += m.carbs; fat += m.fat;
  }
  return { kcal: Math.round(kcal), protein: round1(protein), carbs: round1(carbs), fat: round1(fat) };
}

type KcalItem = Pick<MealItem, "grams" | "kcalPer100g">;

/** Sets an item's kcal directly: keeps grams and P/C/F, re-derives the kcal density so the exact kcal is logged. */
export function withItemKcal<T extends KcalItem>(item: T, kcal: number): T {
  if (!(item.grams > 0) || !Number.isFinite(kcal) || kcal < 0) return item;
  return { ...item, kcalPer100g: (kcal * 100) / item.grams };
}

/** Scales every item's kcal so the dish adds up to exactly `total` kcal (rounding remainder goes to the largest item). */
export function withTotalKcal<T extends KcalItem>(items: T[], total: number): T[] {
  const kcals = items.map((it) => (it.grams > 0 ? (Math.max(0, it.kcalPer100g) * it.grams) / 100 : 0));
  const sum = kcals.reduce((a, b) => a + b, 0);
  if (!(sum > 0) || !Number.isFinite(total) || total < 0) return items;
  const target = Math.round(total);
  const scaled = kcals.map((k) => Math.round((k * target) / sum));
  const diff = target - scaled.reduce((a, b) => a + b, 0);
  if (diff !== 0) {
    let big = 0;
    scaled.forEach((k, i) => { if (k > scaled[big]) big = i; });
    scaled[big] += diff;
  }
  return items.map((it, i) => (it.grams > 0 ? withItemKcal(it, scaled[i]) : it));
}
