import { describe, expect, it } from "vitest";
import { calcDailyMacroSummary, calcMacrosForGrams, parseNum, sumDailyMacros } from "../macros";
import { parseOffProduct } from "../openFoodFacts";
import { parseLabelScanResponse } from "../gemini";

describe("decimal comma handling", () => {
  it("parses comma and dot decimals, rejects junk", () => {
    expect(parseNum("150,5")).toBe(150.5);
    expect(parseNum(" 12.4 ")).toBe(12.4);
    expect(parseNum("")).toBeNaN();
    expect(parseNum("abc")).toBeNaN();
  });

  it("barcode result with string/comma/missing nutrients -> grams -> log updates remaining", () => {
    const p = parseOffProduct({
      code: "7038010069307",
      product_name: "Lettmelk",
      brands: "Tine",
      nutriments: { "energy-kcal_100g": "46", proteins_100g: "3,5", carbohydrates_100g: 4.5, fat_100g: "1,2" },
    });
    expect(p).not.toBeNull();
    expect(p!.fatPer100g).toBe(1.2);
    expect(p!.proteinPer100g).toBe(3.5);
    expect(p!.defaultGrams).toBe(100);
    const entry = calcMacrosForGrams(p!, parseNum("250,0"));
    expect(entry).toEqual({ kcal: 115, protein: 8.8, carbs: 11.3, fat: 3 });
    const s = calcDailyMacroSummary(sumDailyMacros([entry]), { kcal: 2200, protein: 150, carbs: 220, fat: 75 });
    expect(s.remaining.kcal).toBe(2085);
    expect(s.remaining.fat).toBe(72);
  });

  it("Norwegian label JSON with comma strings parses", () => {
    const r = parseLabelScanResponse('{"productName":"Oats","kcalPer100g":346,"proteinPer100g":"12,4","carbsPer100g":58,"fatPer100g":"6,5","servingGrams":null}');
    expect(r).toMatchObject({ kcalPer100g: 346, proteinPer100g: 12.4, fatPer100g: 6.5, servingGrams: 100 });
  });
});
