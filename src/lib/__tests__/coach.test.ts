import { describe, expect, it } from "vitest";
import { getMealSlot } from "../date";
import { buildCoachPrompt } from "../gemini";

describe("meal slot", () => {
  it("maps times to slots at the boundaries", () => {
    expect(getMealSlot(8, 0)).toBe("Morning");
    expect(getMealSlot(5, 59)).toBe("Late night");
    expect(getMealSlot(11, 0)).toBe("Midday/Lunch");
    expect(getMealSlot(15, 0)).toBe("Afternoon/Dinner");
    expect(getMealSlot(19, 0)).toBe("Evening");
    expect(getMealSlot(21, 29)).toBe("Evening");
    expect(getMealSlot(21, 30)).toBe("Late night");
    expect(getMealSlot(22, 15)).toBe("Late night");
    expect(getMealSlot(2, 0)).toBe("Late night");
  });
});

describe("coach prompt", () => {
  it("includes time, slot rules, logged foods and lagging macro", () => {
    const p = buildCoachPrompt({
      remaining: { kcal: 180, protein: 25, carbs: 10, fat: 3 },
      targets: { kcal: 2200, protein: 150, carbs: 220, fat: 75 },
      consumed: { kcal: 2020, protein: 125, carbs: 210, fat: 72 },
      localTime: "22:15",
      timeOfDay: "Late night",
      loggedFoods: ["Chicken breast (raw)", "White rice (dry)"],
    });
    expect(p).toContain("Local time: 22:15. Meal slot: Late night.");
    expect(p).toContain("NEVER heavy meals");
    expect(p).toContain("caffeine");
    expect(p).toContain("Chicken breast (raw); White rice (dry)");
    expect(p).toContain("furthest behind target: protein");
    expect(p).toContain("at most 180 kcal");
  });
});
