import { describe, expect, it } from "vitest";
import { planLabel, plannedTileStyle, togglePlanItem } from "../datePlans";
import { resolveDayTargets } from "../planner";
import { createEmptyAppData, exportBackupJson, parseBackupJson } from "../storage";
import type { DatePlan } from "../../types";

const legs: DatePlan = { kind: "template", templateId: "legs" };
const spar: DatePlan = { kind: "fight", activity: "sparring" };
const cardio: DatePlan = { kind: "cardio" };

describe("v2.5 multi-activity date plans", () => {
  it("toggles items on and off and combines them", () => {
    let p = togglePlanItem([], legs);
    p = togglePlanItem(p, cardio);
    p = togglePlanItem(p, spar);
    expect(p).toEqual([legs, cardio, spar]);
    p = togglePlanItem(p, cardio);
    expect(p).toEqual([legs, spar]);
    expect(planLabel([legs, cardio, spar], [{ id: "legs", name: "Legs / Abs / Cardio", exercises: [], updatedAt: "" }])).toBe(
      "Legs / Abs / Cardio · Cardio · Sparring"
    );
  });

  it("Off Day is exclusive both ways", () => {
    expect(togglePlanItem([legs, spar], { kind: "off" })).toEqual([{ kind: "off" }]);
    expect(togglePlanItem([{ kind: "off" }], cardio)).toEqual([cardio]);
  });

  it("migrates legacy single-object plans and cleans arrays", () => {
    const d = createEmptyAppData();
    d.workoutTemplates = [{ id: "legs", name: "Legs", exercises: [], updatedAt: "" }];
    const raw = JSON.parse(exportBackupJson(d));
    raw.datePlans = {
      "2026-12-21": { kind: "cardio" },
      "2026-12-22": [legs, spar, legs, { kind: "off" }, { kind: "bogus" }],
      "2026-12-23": [],
    };
    const back = parseBackupJson(JSON.stringify(raw));
    expect(back.datePlans).toEqual({ "2026-12-21": [cardio], "2026-12-22": [legs, spar] });
    expect(parseBackupJson(exportBackupJson(back)).datePlans).toEqual(back.datePlans);
  });

  it("any training item makes a training day; only off makes an off day", () => {
    const d = createEmptyAppData();
    d.settings.splitTrainingTargets = true;
    d.settings.trainingTargets = { kcal: 2500, protein: 170, carbs: 280, fat: 75 };
    d.settings.offDayTargets = { kcal: 2000, protein: 170, carbs: 165, fat: 70 };
    d.datePlans = { "2026-12-22": [cardio, spar], "2026-12-23": [{ kind: "off" }] };
    expect(resolveDayTargets("2026-12-22", d).mode).toBe("training");
    expect(resolveDayTargets("2026-12-23", d).mode).toBe("off");
  });

  it("mixed plans get a diagonal split tile", () => {
    expect(plannedTileStyle([legs, cardio])?.background).toContain("linear-gradient(135deg");
    expect(plannedTileStyle([legs])?.background).toBe("#88AB6233");
    expect(plannedTileStyle([{ kind: "off" }])).toBeNull();
  });
});
