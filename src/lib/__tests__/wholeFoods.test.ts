import { describe, expect, it } from "vitest";
import { parseFoodQueryWithGrams, searchWholeFoods } from "../wholeFoods";
import { calcMacrosForGrams } from "../macros";

describe("wholeFoods lookup & gram parsing", () => {
  it("parses leading and trailing grams with dot or Norwegian comma", () => {
    expect(parseFoodQueryWithGrams("100g raw chicken breast")).toEqual({
      query: "raw chicken breast",
      grams: 100,
    });
    expect(parseFoodQueryWithGrams("150,5 g oats")).toEqual({
      query: "oats",
      grams: 150.5,
    });
    expect(parseFoodQueryWithGrams("raw chicken breast 200g")).toEqual({
      query: "raw chicken breast",
      grams: 200,
    });
    expect(parseFoodQueryWithGrams("salmon")).toEqual({
      query: "salmon",
      grams: null,
    });
  });

  it("finds raw chicken breast and scales macros cleanly for any gram amount", () => {
    const matches = searchWholeFoods("100g raw chicken breast");
    expect(matches.length).toBeGreaterThan(0);
    expect(matches[0].id).toBe("chicken-breast-raw");

    const scaled = calcMacrosForGrams(matches[0], 150);
    expect(scaled.kcal).toBe(180);
    expect(scaled.protein).toBe(33.8);
    expect(scaled.carbs).toBe(0);
    expect(scaled.fat).toBe(3.9);
  });

  it("matches Norwegian whole-food aliases", () => {
    expect(searchWholeFoods("kyllingfilet")[0]?.id).toBe("chicken-breast-raw");
    expect(searchWholeFoods("havregryn")[0]?.id).toBe("oats-rolled");
    expect(searchWholeFoods("karbonadedeig")[0]?.id).toBe("ground-beef-lean");
  });
});
