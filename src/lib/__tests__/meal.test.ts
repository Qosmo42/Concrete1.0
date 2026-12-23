import { describe, expect, it } from "vitest";
import { parseMealResponse } from "../gemini";
import { mealItemLogName, mealTotals } from "../meal";

describe("meal photo", () => {
  it("parses items, normalises basis, drops junk, fills missing kcal", () => {
    const r = parseMealResponse(JSON.stringify({
      mealTitle: "Chicken, rice & broccoli",
      items: [
        { name: "Chicken breast", grams: 200, basis: "raw", kcalPer100g: 120, proteinPer100g: 22.5, carbsPer100g: 0, fatPer100g: 2.6 },
        { name: "White rice", grams: "80", basis: "DRY", kcalPer100g: 360, proteinPer100g: "6,7", carbsPer100g: 79, fatPer100g: 0.6 },
        { name: "Broccoli", grams: 100, basis: "est.", proteinPer100g: 2.8, carbsPer100g: 7, fatPer100g: 0.4 },
        { name: "", grams: 50 },
        { name: "Nothing", grams: 0 },
      ],
    }));
    expect(r.items).toHaveLength(3);
    expect(r.items[1]).toMatchObject({ basis: "dry", grams: 80, proteinPer100g: 6.7 });
    expect(r.items[2]).toMatchObject({ basis: "est", kcalPer100g: 43 });
    expect(mealItemLogName(r.items[0])).toBe("Chicken breast (raw)");
    expect(mealItemLogName(r.items[2])).toBe("Broccoli");
    expect(mealTotals(r.items)).toEqual({ kcal: 571, protein: 53.2, carbs: 70.2, fat: 6.1 });
  });

  it("throws when no items", () => {
    expect(() => parseMealResponse('{"items":[]}')).toThrow("no food items");
    expect(() => parseMealResponse("nope")).toThrow("Could not parse");
  });
});
