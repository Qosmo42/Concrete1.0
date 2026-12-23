import { describe, expect, it } from "vitest";
import { WHOLE_FOODS, defaultsToPieces, parseFoodQueryWithUnits, pluralizeUnit, searchWholeFoods, unitsToGrams } from "../wholeFoods";
import { calcMacrosForGrams } from "../macros";

describe("v3.6 unit / piece logging", () => {
  it("countable foods carry unit metadata", () => {
    const counted = WHOLE_FOODS.filter((f) => f.unitLabel);
    expect(counted.length).toBeGreaterThanOrEqual(70);
    for (const f of counted) {
      expect(f.gramsPerUnit).toBeGreaterThan(0);
      expect(f.defaultUnits).toBeGreaterThan(0);
    }
    const egg = WHOLE_FOODS.find((f) => f.id === "egg-boiled")!;
    expect(egg).toMatchObject({ unitLabel: "egg", gramsPerUnit: 55, defaultUnits: 2 });
    expect(WHOLE_FOODS.find((f) => f.id === "banana")!.gramsPerUnit).toBe(118);
    expect(WHOLE_FOODS.find((f) => f.id === "pork-tenderloin-raw")!.unitLabel).toBeUndefined();
  });
  it("tbsp foods open in grams, eggs in pieces", () => {
    expect(defaultsToPieces(WHOLE_FOODS.find((f) => f.id === "eggs-whole")!)).toBe(true);
    expect(defaultsToPieces(WHOLE_FOODS.find((f) => f.id === "olive-oil")!)).toBe(false);
  });
  it("g <-> pcs math and plurals", () => {
    expect(unitsToGrams(3, 55)).toBe(165);
    expect(unitsToGrams("2,5", "55")).toBe(137.5);
    expect(unitsToGrams("1.5", 118)).toBe(177);
    expect(unitsToGrams(0, 55)).toBe(0);
    expect(pluralizeUnit("egg", 1)).toBe("egg");
    expect(pluralizeUnit("egg", 3)).toBe("eggs");
    expect(pluralizeUnit("patty", 2)).toBe("patties");
    expect(pluralizeUnit("peach", 2)).toBe("peaches");
    expect(pluralizeUnit("tbsp", 2)).toBe("tbsp");
  });
  it("3 boiled eggs = 165g with scaled macros", () => {
    const egg = WHOLE_FOODS.find((f) => f.id === "egg-boiled")!;
    const m = calcMacrosForGrams(egg, unitsToGrams(3, egg.gramsPerUnit!));
    expect(m.kcal).toBe(Math.round(egg.kcalPer100g * 1.65));
  });
  it("custom g / pc scaling", () => {
    expect(unitsToGrams("2", "42,5")).toBe(85);
  });
  it("parses leading piece counts without touching grams", () => {
    expect(parseFoodQueryWithUnits("3 eggs")).toEqual({ query: "eggs", units: 3 });
    expect(parseFoodQueryWithUnits("2,5 bananas")).toEqual({ query: "bananas", units: 2.5 });
    expect(parseFoodQueryWithUnits("150,5g oats").units).toBeNull();
    expect(parseFoodQueryWithUnits("100 g rice").units).toBeNull();
    expect(searchWholeFoods("3 eggs", 3)[0].unitLabel).toBe("egg");
    expect(searchWholeFoods("2 bananas", 3)[0].id).toBe("banana");
  });
});
