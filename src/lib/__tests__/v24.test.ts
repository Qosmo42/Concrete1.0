import { describe, expect, it } from "vitest";
import { buildCoachPrompt } from "../gemini";
import { createEmptyAppData, exportBackupJson, parseBackupJson } from "../storage";
import { goalStatus } from "../../components/FoodTab";

describe("v2.4 calories-only mode", () => {
  it("round-trips trackingMode and defaults old backups to macros", () => {
    const d = createEmptyAppData();
    d.settings.trackingMode = "calories_only";
    expect(parseBackupJson(exportBackupJson(d)).settings.trackingMode).toBe("calories_only");
    const old = JSON.parse(exportBackupJson(createEmptyAppData()));
    delete old.settings.trackingMode;
    expect(parseBackupJson(JSON.stringify(old)).settings.trackingMode ?? "macros").toBe("macros");
    old.settings.trackingMode = "weird";
    expect(parseBackupJson(JSON.stringify(old)).settings.trackingMode).toBeUndefined();
  });

  it("coach prompt drops macro targets in calories-only mode", () => {
    const base = {
      remaining: { kcal: 600, protein: 40, carbs: 60, fat: 20 },
      targets: { kcal: 2200, protein: 150, carbs: 220, fat: 75 },
      consumed: { kcal: 1600, protein: 110, carbs: 160, fat: 55 },
      localTime: "13:00",
      timeOfDay: "Midday/Lunch",
    };
    const cal = buildCoachPrompt({ ...base, caloriesOnly: true });
    expect(cal).toContain("Remaining today: 600 kcal (target 2200 kcal)");
    expect(cal).toContain("calories only");
    expect(cal).not.toContain("Macro furthest behind");
    expect(cal).not.toContain("150P");
    const mac = buildCoachPrompt(base);
    expect(mac).toContain("Macro furthest behind target");
  });

  it("goal status: left / on target / over", () => {
    expect(goalStatus(2000, 2200, "kcal")).toEqual({ tone: "left", text: "200 kcal left" });
    expect(goalStatus(2180, 2200, "kcal").tone).toBe("hit");
    expect(goalStatus(2320, 2200, "kcal")).toEqual({ tone: "over", text: "120 kcal over" });
    expect(goalStatus(150, 160, "g").tone).toBe("left");
    expect(goalStatus(158, 160, "g")).toEqual({ tone: "hit", text: "Hit" });
  });
});
