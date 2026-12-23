import { describe, expect, it } from "vitest";
import { WHOLE_FOODS, searchWholeFoods } from "../wholeFoods";
import { mealTotals, withItemKcal, withTotalKcal } from "../meal";
import { calcMacrosForGrams, parseNum } from "../macros";

describe("v3.3 whole-foods database", () => {
  it("has 280+ unique per-100g foods with sane macros", () => {
    expect(WHOLE_FOODS.length).toBeGreaterThanOrEqual(280);
    expect(new Set(WHOLE_FOODS.map((f) => f.id)).size).toBe(WHOLE_FOODS.length);
    for (const f of WHOLE_FOODS) {
      expect(f.kcalPer100g).toBeGreaterThan(0);
      const fromMacros = f.proteinPer100g * 4 + f.carbsPer100g * 4 + f.fatPer100g * 9;
      expect(Math.abs(fromMacros - f.kcalPer100g)).toBeLessThan(f.kcalPer100g * 0.3 + 25);
    }
  });

  it("ranks pork, pork leg and svineknoke cleanly", () => {
    const pork = searchWholeFoods("pork");
    expect(pork.length).toBe(15);
    expect(pork.every((f) => /pork|svin/i.test(f.name + f.aliases.join(" ")))).toBe(true);
    expect(searchWholeFoods("pork leg")[0].id).toBe("pork-leg-raw");
    expect(searchWholeFoods("pork leg").slice(0, 4).map((f) => f.id)).toContain("pork-knuckle-raw");
    expect(searchWholeFoods("svineknoke")[0].id).toBe("pork-knuckle-raw");
    expect(searchWholeFoods("150g pork tenderloin")[0].id).toBe("pork-tenderloin-raw");
  });

  it("finds beef, chicken and Norwegian staples", () => {
    expect(searchWholeFoods("5% beef")[0].id).toBe("beef-ground-5-raw");
    expect(searchWholeFoods("raw chicken")[0].id).toBe("chicken-breast-raw");
    expect(searchWholeFoods("makrell")[0].id).toMatch(/mackerel/);
    expect(searchWholeFoods("brunost")[0].id).toBe("brunost");
    expect(searchWholeFoods("kesam mager")[0].id).toBe("kesam-lean");
    expect(searchWholeFoods("entrecote").map((f) => f.id)).toContain("ribeye-raw");
    expect(searchWholeFoods("elg")[0].id).toMatch(/moose/);
  });
});

describe("v3.3 meal photo editing", () => {
  const chicken = { grams: 200, kcalPer100g: 120, proteinPer100g: 22.5, carbsPer100g: 0, fatPer100g: 2.6 };
  const rice = { grams: 80, kcalPer100g: 360, proteinPer100g: 6.7, carbsPer100g: 79, fatPer100g: 0.6 };

  it("scales item macros from grams (comma-safe)", () => {
    const m = calcMacrosForGrams(chicken, parseNum("125,5"));
    expect(m.kcal).toBe(151);
    expect(m.protein).toBe(28.2);
  });

  it("keeps a typed item kcal exactly, then scales from that density on grams change", () => {
    const edited = withItemKcal(chicken, 300);
    expect(calcMacrosForGrams(edited, edited.grams).kcal).toBe(300);
    expect(calcMacrosForGrams(edited, 200).protein).toBe(45);
    expect(calcMacrosForGrams(edited, 100).kcal).toBe(150);
  });

  it("total kcal override sums exactly and keeps the ratio", () => {
    const items = withTotalKcal([chicken, rice], 700);
    expect(mealTotals(items).kcal).toBe(700);
    const totalsBefore = mealTotals([chicken, rice]);
    expect(mealTotals(items).protein).toBe(totalsBefore.protein);
    expect(withTotalKcal([chicken], 333).map((i) => calcMacrosForGrams(i, i.grams).kcal)).toEqual([333]);
  });
});
