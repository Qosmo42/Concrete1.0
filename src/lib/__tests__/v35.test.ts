import { describe, expect, it } from "vitest";
import {
  applyKcal, calcTdee, macrosFromSplit, settingsCalculate, settingsGoalChange,
  settingsKcalChange, settingsMacroEdit, splitLabel,
} from "../nutrition";
import { createEmptyAppData, exportBackupJson, parseBackupJson } from "../storage";
import { buildCoachPrompt } from "../gemini";
import type { AppSettings } from "../../types";
import { parseNum } from "../macros";

const base = (): AppSettings => ({ targets: { kcal: 2400, protein: 150, carbs: 250, fat: 80 }, geminiApiKey: "", nutritionGoal: "custom" });

describe("v3.5 goal splits", () => {
  it("cut / maintain / bulk math", () => {
    expect(macrosFromSplit(2000, "cut")).toEqual({ kcal: 2000, protein: 175, carbs: 200, fat: 56 });
    expect(macrosFromSplit(2000, "maintain")).toEqual({ kcal: 2000, protein: 150, carbs: 225, fat: 56 });
    expect(macrosFromSplit(2000, "bulk")).toEqual({ kcal: 2000, protein: 125, carbs: 250, fat: 56 });
    expect(splitLabel(macrosFromSplit(2000, "cut"))).toBe("35% P · 40% C · 25% F");
  });
  it("goal change recalculates all target groups", () => {
    const s = settingsGoalChange({ ...base(), splitTrainingTargets: true, trainingTargets: { kcal: 2600, protein: 1, carbs: 1, fat: 1 }, offDayTargets: { kcal: 2200, protein: 1, carbs: 1, fat: 1 } }, "bulk");
    expect(s.nutritionGoal).toBe("bulk");
    expect(s.targets).toEqual(macrosFromSplit(2400, "bulk"));
    expect(s.offDayTargets).toEqual(macrosFromSplit(2200, "bulk"));
    expect(s.trainingTargets).toEqual(macrosFromSplit(2600, "bulk"));
  });
  it("kcal change on a preset goal uses split; off day too", () => {
    const s = settingsKcalChange({ ...base(), nutritionGoal: "cut", offDayTargets: { kcal: 2000, protein: 0, carbs: 0, fat: 0 } }, "offDayTargets", parseNum("1800,4"));
    expect(s.offDayTargets).toEqual(macrosFromSplit(1800, "cut"));
  });
  it("custom kcal change scales proportionally, zero falls back to maintain", () => {
    const t = applyKcal({ kcal: 2000, protein: 100, carbs: 200, fat: 88.8889 }, 3000, "custom");
    expect(t.protein).toBe(150); expect(t.carbs).toBe(300); expect(t.fat).toBe(133);
    expect(applyKcal({ kcal: 0, protein: 0, carbs: 0, fat: 0 }, 2000, "custom")).toEqual(macrosFromSplit(2000, "maintain"));
  });
  it("manual macro edit keeps value and switches to custom", () => {
    const s = settingsMacroEdit({ ...base(), nutritionGoal: "cut" }, "targets", "protein", 210);
    expect(s.nutritionGoal).toBe("custom"); expect(s.targets.protein).toBe(210); expect(s.targets.kcal).toBe(2400);
  });
  it("calories-only still updates underlying macros", () => {
    const s = settingsKcalChange({ ...base(), trackingMode: "calories_only", nutritionGoal: "maintain" }, "targets", 2000);
    expect(s.targets).toEqual(macrosFromSplit(2000, "maintain")); expect(s.trackingMode).toBe("calories_only");
  });
});

describe("v3.5 body profile", () => {
  it("Mifflin-St Jeor with defaults", () => {
    // 10*80 + 6.25*180 - 5*30 + 5 = 1780 * 1.55
    expect(calcTdee({ weightKg: 80, heightCm: 180 })).toBe(2759);
    expect(calcTdee({ weightKg: 60, heightCm: 165, age: 35, sex: "female", activity: "light" })).toBe(Math.round((600 + 1031.25 - 175 - 161) * 1.375));
    expect(calcTdee({ weightKg: 80 })).toBeNull();
  });
  it("calculate targets per goal, off day 200 lower", () => {
    const b = { ...base(), body: { weightKg: 80, heightCm: 180 } };
    expect(settingsCalculate({ ...b, nutritionGoal: "cut" }).targets).toEqual(macrosFromSplit(2259, "cut"));
    expect(settingsCalculate({ ...b, nutritionGoal: "bulk" }).targets.kcal).toBe(3059);
    const c = settingsCalculate({ ...b, nutritionGoal: "custom", splitTrainingTargets: true });
    expect(c.targets).toEqual(macrosFromSplit(2759, "maintain"));
    expect(c.offDayTargets?.kcal).toBe(2559);
    expect(settingsCalculate({ ...b, body: { weightKg: 40, heightCm: 140, sex: "female", age: 80, activity: "light" }, nutritionGoal: "cut" }).targets.kcal).toBe(1200);
  });
});

describe("v3.5 storage + coach", () => {
  it("fresh = maintain; old backups = custom with numbers kept; body round-trips", () => {
    expect(createEmptyAppData().settings.nutritionGoal).toBe("maintain");
    const d = createEmptyAppData();
    const old = JSON.parse(exportBackupJson(d));
    delete old.settings.nutritionGoal; old.settings.targets.protein = 199;
    const r = parseBackupJson(JSON.stringify(old));
    expect(r.settings.nutritionGoal).toBe("custom"); expect(r.settings.targets.protein).toBe(199);
    d.settings.nutritionGoal = "bulk"; d.settings.body = { weightKg: 82.5, heightCm: 181, activity: "active" };
    const r2 = parseBackupJson(exportBackupJson(d));
    expect(r2.settings.nutritionGoal).toBe("bulk"); expect(r2.settings.body).toEqual({ weightKg: 82.5, heightCm: 181, activity: "active" });
  });
  it("coach prompt includes goal and body", () => {
    const z = { kcal: 0, protein: 0, carbs: 0, fat: 0 };
    const p = buildCoachPrompt({ remaining: { kcal: 800, protein: 50, carbs: 80, fat: 20 }, targets: { kcal: 2200, protein: 190, carbs: 220, fat: 61 }, consumed: z, localTime: "12:00", timeOfDay: "Midday/Lunch", nutritionGoal: "cut", weightKg: 82.5, heightCm: 181 });
    expect(p).toContain("Goal: Cut"); expect(p).toContain("82.5 kg, 181 cm");
    expect(buildCoachPrompt({ remaining: z, targets: z, consumed: z, localTime: "1", timeOfDay: "Evening" })).not.toContain("Goal:");
  });
});
