import { describe, expect, it } from "vitest";
import { calcDailyMacroSummary, calcMacrosForGrams, sumDailyMacros } from "../macros";
import {
  createEmptyAppData,
  exportBackupJson,
  LocalStorageAdapter,
  parseBackupJson,
} from "../storage";
import { parseOffProduct } from "../openFoodFacts";
import { parseCoachResponse, parseLabelScanResponse } from "../gemini";
import {
  estimate1RM,
  getExerciseHistory,
  getExercisePRs,
  getPreviousExerciseSession,
} from "../gym";
import type { WorkoutSession } from "../../types";

describe("macros", () => {
  it("calculates macros proportionally for gram portions", () => {
    const res = calcMacrosForGrams(
      { kcalPer100g: 165, proteinPer100g: 31, carbsPer100g: 0, fatPer100g: 3.6 },
      180
    );
    expect(res).toEqual({ kcal: 297, protein: 55.8, carbs: 0, fat: 6.5 });
  });

  it("sums daily entries and computes remaining and over-target states", () => {
    const consumed = sumDailyMacros([
      { kcal: 620, protein: 48, carbs: 64, fat: 18 },
      { kcal: 1700, protein: 112.5, carbs: 140, fat: 65 },
    ]);
    expect(consumed).toEqual({ kcal: 2320, protein: 160.5, carbs: 204, fat: 83 });

    const summary = calcDailyMacroSummary(consumed, {
      kcal: 2200,
      protein: 150,
      carbs: 220,
      fat: 75,
    });
    expect(summary.progress.kcal.remaining).toBe(-120);
    expect(summary.progress.kcal.isOver).toBe(true);
    expect(summary.progress.kcal.percent).toBe(100);
    expect(summary.progress.carbs.remaining).toBe(16);
    expect(summary.progress.carbs.isOver).toBe(false);
  });
});

describe("storage and backup validation", () => {
  it("round-trips AppData via LocalStorageAdapter and JSON backup", () => {
    const mem = new Map<string, string>();
    const fakeStore = {
      getItem: (k: string) => mem.get(k) ?? null,
      setItem: (k: string, v: string) => {
        mem.set(k, v);
      },
      removeItem: (k: string) => {
        mem.delete(k);
      },
    };

    const adapter = new LocalStorageAdapter("test_key", fakeStore);
    const data = createEmptyAppData();
    data.settings.targets = { kcal: 1900, protein: 135, carbs: 180, fat: 65 };
    data.foodLogs.push({
      id: "log_1",
      date: "2026-12-20",
      name: "Tine Skyr",
      grams: 160,
      kcal: 102,
      protein: 17.6,
      carbs: 6.4,
      fat: 0.3,
      loggedAt: "2026-12-20T08:30:00.000Z",
    });

    adapter.save(data);
    const loaded = adapter.load();
    expect(loaded.settings.targets.kcal).toBe(1900);
    expect(loaded.foodLogs).toHaveLength(1);

    const exported = exportBackupJson(loaded);
    const imported = parseBackupJson(exported);
    expect(imported).toEqual(loaded);
  });

  it("rejects invalid JSON and unsupported versions", () => {
    expect(() => parseBackupJson("{bad json")).toThrow("Invalid JSON");
    expect(() => parseBackupJson(JSON.stringify({ version: 99 }))).toThrow("Unsupported backup version");
    expect(() =>
      parseBackupJson(JSON.stringify({ version: 1, settings: {}, foods: "nope" }))
    ).toThrow("missing foods");
  });
});

describe("Open Food Facts parser", () => {
  it("parses kcal directly and falls back to kJ conversion", () => {
    const direct = parseOffProduct({
      code: "7038010012345",
      product_name_no: "Skyr Vanilje",
      brands: "Q-Meieriene, Q",
      serving_quantity: 160,
      nutriments: {
        "energy-kcal_100g": 64,
        proteins_100g: 11,
        carbohydrates_100g: 4.2,
        fat_100g: 0.2,
      },
    });
    expect(direct).toEqual({
      name: "Skyr Vanilje",
      brand: "Q-Meieriene",
      barcode: "7038010012345",
      kcalPer100g: 64,
      proteinPer100g: 11,
      carbsPer100g: 4.2,
      fatPer100g: 0.2,
      defaultGrams: 160,
    });

    const fromKj = parseOffProduct({
      product_name: "Havregryn",
      nutriments: {
        "energy-kj_100g": 1548,
        proteins_100g: 13,
        carbohydrates_100g: 60,
        fat_100g: 7,
      },
    });
    expect(fromKj?.kcalPer100g).toBe(370);
    expect(fromKj?.defaultGrams).toBe(100);
  });
});

describe("Gemini response parsers", () => {
  it("parses fenced JSON label scan output", () => {
    const raw = `\`\`\`json
    {
      "productName": "Cottage Cheese Mager",
      "kcalPer100g": 79,
      "proteinPer100g": 13.0,
      "carbsPer100g": 2.1,
      "fatPer100g": 2.0,
      "servingGrams": 200
    }
    \`\`\``;
    expect(parseLabelScanResponse(raw)).toEqual({
      productName: "Cottage Cheese Mager",
      kcalPer100g: 79,
      proteinPer100g: 13,
      carbsPer100g: 2.1,
      fatPer100g: 2,
      servingGrams: 200,
    });
  });

  it("parses AI food coach suggestions", () => {
    const raw = JSON.stringify({
      suggestions: [
        {
          name: "Skyr + Berries",
          portion: "160g tub + 80g blueberries",
          grams: 240,
          kcal: 148,
          protein: 18,
          carbs: 17,
          fat: 0.5,
          reason: "High protein evening snack that fits your remaining budget.",
        },
      ],
    });
    const list = parseCoachResponse(raw);
    expect(list).toHaveLength(1);
    expect(list[0].kcal).toBe(148);
    expect(list[0].protein).toBe(18);
  });
});

describe("gym calculations", () => {
  const workouts: WorkoutSession[] = [
    {
      id: "w1",
      date: "2026-12-10",
      updatedAt: "2026-12-10T18:00:00Z",
      exercises: [
        {
          id: "e1",
          name: "Bench Press",
          sets: [
            { id: "s1", weightKg: 75, reps: 8 },
            { id: "s2", weightKg: 77.5, reps: 6 },
          ],
        },
      ],
    },
    {
      id: "w2",
      date: "2026-12-16",
      updatedAt: "2026-12-16T18:00:00Z",
      exercises: [
        {
          id: "e2",
          name: "  bench press ",
          sets: [
            { id: "s3", weightKg: 80, reps: 8 },
            { id: "s4", weightKg: 82.5, reps: 6 },
          ],
        },
      ],
    },
    {
      id: "w3",
      date: "2026-12-20",
      updatedAt: "2026-12-20T18:00:00Z",
      exercises: [
        {
          id: "e3",
          name: "Bench Press",
          sets: [{ id: "s5", weightKg: 85, reps: 5 }],
        },
      ],
    },
  ];

  it("computes Epley 1RM accurately", () => {
    expect(estimate1RM(100, 1)).toBe(100);
    expect(estimate1RM(80, 8)).toBe(101.3);
    expect(estimate1RM(0, 8)).toBe(0);
  });

  it("finds previous session before a given date case-insensitively", () => {
    const prev = getPreviousExerciseSession(workouts, "Bench Press", "2026-12-20");
    expect(prev?.date).toBe("2026-12-16");
    expect(prev?.sets).toHaveLength(2);
    expect(prev?.sets[1].weightKg).toBe(82.5);
  });

  it("builds exercise history and calculates PRs", () => {
    const history = getExerciseHistory(workouts, "Bench Press");
    expect(history).toHaveLength(3);
    expect(history[2].maxWeight).toBe(85);
    const prs = getExercisePRs(history);
    expect(prs.heaviestWeight).toBe(85);
    expect(prs.best1RM).toBe(101.3);
    expect(prs.bestSetVolume).toBe(640);
    expect(prs.totalSessions).toBe(3);
  });
});
