import { describe, expect, it } from "vitest";
import { resolvePlanForDate } from "../datePlans";
import { resolveDayTargets } from "../planner";
import { createEmptyAppData, exportBackupJson, parseBackupJson } from "../storage";
import type { AppData } from "../../types";

function base(): AppData {
  const d = createEmptyAppData();
  d.workoutTemplates = [{ id: "legs", name: "Legs", exercises: [], updatedAt: "" }];
  d.weeklySchedule = { mon: "legs", tue: null, wed: null, thu: null, fri: null, sat: null, sun: null };
  d.settings.splitTrainingTargets = true;
  d.settings.trainingTargets = { kcal: 2500, protein: 170, carbs: 280, fat: 75 };
  d.settings.offDayTargets = { kcal: 2000, protein: 170, carbs: 165, fat: 70 };
  return d;
}

describe("v2.3 date plans", () => {
  it("date plan overrides the weekly schedule", () => {
    const d = base();
    // 2026-12-21 is a Monday (weekly = legs)
    expect(resolvePlanForDate("2026-12-21", d)).toEqual({ plan: [{ kind: "template", templateId: "legs" }], source: "weekly" });
    d.datePlans = { "2026-12-21": [{ kind: "off" }], "2026-12-22": [{ kind: "fight", activity: "sparring" }] };
    expect(resolvePlanForDate("2026-12-21", d).plan).toEqual([{ kind: "off" }]);
    expect(resolvePlanForDate("2026-12-22", d).source).toBe("date");
    expect(resolvePlanForDate("2026-12-23", d)).toEqual({ plan: [], source: "none" });
  });

  it("training / off-day targets follow date plans", () => {
    const d = base();
    d.datePlans = { "2026-12-21": [{ kind: "off" }], "2026-12-23": [{ kind: "cardio" }] };
    expect(resolveDayTargets("2026-12-21", d).mode).toBe("off");
    expect(resolveDayTargets("2026-12-23", d).mode).toBe("training");
    expect(resolveDayTargets("2026-12-23", d).targets.kcal).toBe(2500);
    expect(resolveDayTargets("2026-12-24", d).mode).toBe("off");
  });

  it("export/import keeps date plans and accepts old backups", () => {
    const d = base();
    d.datePlans = { "2026-12-21": [{ kind: "template", templateId: "legs" }], "2026-12-22": [{ kind: "cardio" }] };
    const back = parseBackupJson(exportBackupJson(d));
    expect(back.datePlans).toEqual(d.datePlans);

    const old = JSON.parse(exportBackupJson(d));
    delete old.datePlans;
    expect(parseBackupJson(JSON.stringify(old)).datePlans).toEqual({});

    old.datePlans = { "2026-12-21": { kind: "template", templateId: "gone" }, bad: { kind: "gym" }, "2026-12-25": { kind: "nope" } };
    expect(parseBackupJson(JSON.stringify(old)).datePlans).toEqual({});
  });
});
