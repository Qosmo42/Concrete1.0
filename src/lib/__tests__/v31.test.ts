import { describe, expect, it } from "vitest";
import {
  getCardioInclineMeta,
  getMuscleGroupForExercise,
  isCardioExercise,
} from "../exercises";
import {
  formatCardioSetSummary,
  formatCardioTarget,
  getExerciseHistory,
  getLoggedExerciseNames,
  getPreviousExerciseSession,
} from "../gym";
import { computeMonthlySummary } from "../monthly";
import {
  createEmptyAppData,
  exportBackupJson,
  parseBackupJson,
} from "../storage";
import type { WorkoutSession, WorkoutTemplate } from "../../types";

describe("v3.1 cardio-native support", () => {
  it("detects cardio exercises accurately without misclassifying Walking Lunges", () => {
    expect(isCardioExercise("Treadmill Run")).toBe(true);
    expect(isCardioExercise("Incline Treadmill Walk")).toBe(true);
    expect(isCardioExercise("StairMaster")).toBe(true);
    expect(isCardioExercise("Rowing Machine")).toBe(true);
    expect(isCardioExercise("Air / Assault Bike")).toBe(true);
    expect(isCardioExercise("Stair Steps")).toBe(true);
    expect(isCardioExercise("Incline Walk")).toBe(true);
    expect(isCardioExercise("Zone 2 Custom", "cardio")).toBe(true);

    expect(getMuscleGroupForExercise("Walking Lunges")).toBe("legs");
    expect(isCardioExercise("Walking Lunges")).toBe(false);
    expect(isCardioExercise("Bench Press")).toBe(false);
    expect(isCardioExercise("Barbell Row")).toBe(false);
  });

  it("picks the right incline/level label per cardio machine", () => {
    expect(getCardioInclineMeta("Incline Treadmill Walk").label).toBe("Incline (%)");
    expect(getCardioInclineMeta("Treadmill Run").unit).toBe("%");
    expect(getCardioInclineMeta("StairMaster").label).toBe("Level");
    expect(getCardioInclineMeta("Rowing Machine").unit).toBe("lvl");
    expect(getCardioInclineMeta("Jump Rope").label).toBe("Incline / Level");
  });

  it("formats cardio sets, template targets, and retrieves previous cardio sessions", () => {
    const workouts: WorkoutSession[] = [
      {
        id: "wk1",
        date: "2026-12-18",
        updatedAt: "2026-12-18T10:00:00Z",
        exercises: [
          {
            id: "ex1",
            name: "Incline Treadmill Walk",
            category: "cardio",
            sets: [
              {
                id: "s1",
                weightKg: 0,
                reps: 0,
                durationMin: 25,
                speedKmh: 5.5,
                incline: 12,
                intensity: 7,
                completed: true,
              },
            ],
          },
        ],
      },
    ];

    const prev = getPreviousExerciseSession(
      workouts,
      "Incline Treadmill Walk",
      "2026-12-20"
    );
    expect(prev).not.toBeNull();
    expect(prev!.sets).toHaveLength(1);
    expect(formatCardioSetSummary(prev!.sets[0], "Incline Treadmill Walk")).toBe(
      "25m · 5.5 km/h · 12% · RPE 7"
    );

    expect(
      formatCardioTarget({
        id: "tex1",
        name: "StairMaster",
        category: "cardio",
        targetMinutes: 15,
        targetIncline: 8,
        targetIntensity: 8,
      })
    ).toBe("15 min · lvl 8 · RPE 8");
  });

  it("excludes cardio from lifting PRs, history, sets, and volume while counting monthly cardio minutes", () => {
    const data = createEmptyAppData();
    data.workouts = [
      {
        id: "wk1",
        date: "2026-12-20",
        updatedAt: "2026-12-20T10:00:00Z",
        exercises: [
          {
            id: "ex1",
            name: "Bench Press",
            sets: [
              { id: "s1", weightKg: 100, reps: 5, completed: true },
              { id: "s2", weightKg: 100, reps: 5, completed: true },
            ],
          },
          {
            id: "ex2",
            name: "Incline Treadmill Walk",
            category: "cardio",
            sets: [
              {
                id: "s3",
                weightKg: 0,
                reps: 0,
                durationMin: 25,
                speedKmh: 5.5,
                incline: 12,
                intensity: 7,
                completed: true,
              },
              {
                id: "s4",
                weightKg: 0,
                reps: 0,
                durationMin: 10,
                speedKmh: 8,
                incline: 2,
                intensity: 8,
              },
            ],
          },
        ],
      },
    ];
    data.fightSessions = [
      {
        id: "f1",
        date: "2026-12-19",
        activity: "cardio",
        durationMin: 30,
        rpe: 7,
        loggedAt: "2026-12-19T12:00:00Z",
      },
    ];

    expect(getLoggedExerciseNames(data.workouts)).toEqual(["Bench Press"]);
    expect(getExerciseHistory(data.workouts, "Incline Treadmill Walk")).toEqual([]);

    const summary = computeMonthlySummary(data, 2026, 12);
    expect(summary.training.gymSessions).toBe(1);
    expect(summary.training.totalSets).toBe(2);
    expect(summary.training.totalVolumeKg).toBe(1000);
    expect(summary.training.gymCardioMinutes).toBe(35);
    expect(summary.training.totalCardioMinutes).toBe(65);
    expect(summary.training.newPRs.map((p) => p.exercise)).toEqual(["Bench Press"]);
  });

  it("round-trips cardio sets/templates via JSON backup and preserves legacy imports", () => {
    const data = createEmptyAppData();
    const tpl: WorkoutTemplate = {
      id: "tpl1",
      name: "Legs + Cardio",
      updatedAt: "2026-12-20T10:00:00Z",
      exercises: [
        { id: "te1", name: "Back Squat", targetSets: 4, targetReps: "6-8" },
        {
          id: "te2",
          name: "Incline Treadmill Walk",
          category: "cardio",
          targetMinutes: 20,
          targetSpeedKmh: 5.5,
          targetIncline: 12,
          targetIntensity: 7,
        },
      ],
    };
    data.workoutTemplates = [tpl];
    data.workouts = [
      {
        id: "wk1",
        date: "2026-12-20",
        updatedAt: "2026-12-20T10:00:00Z",
        exercises: [
          {
            id: "ex1",
            name: "Zone 2 Custom",
            category: "cardio",
            sets: [
              {
                id: "s1",
                weightKg: 0,
                reps: 0,
                durationMin: 30.5,
                speedKmh: 6.2,
                incline: 10,
                intensity: 6,
                completed: true,
              },
            ],
          },
        ],
      },
    ];

    const restored = parseBackupJson(exportBackupJson(data));
    expect(restored.workoutTemplates[0].exercises[1]).toMatchObject({
      name: "Incline Treadmill Walk",
      category: "cardio",
      targetMinutes: 20,
      targetSpeedKmh: 5.5,
      targetIncline: 12,
      targetIntensity: 7,
    });
    expect(restored.workouts[0].exercises[0]).toMatchObject({
      name: "Zone 2 Custom",
      category: "cardio",
    });
    expect(restored.workouts[0].exercises[0].sets[0]).toMatchObject({
      durationMin: 30.5,
      speedKmh: 6.2,
      incline: 10,
      intensity: 6,
      completed: true,
    });

    // Legacy backup without any cardio fields still loads cleanly
    const legacy = parseBackupJson(
      JSON.stringify({
        version: 1,
        settings: { targets: { kcal: 2200, protein: 150, carbs: 220, fat: 75 }, geminiApiKey: "" },
        foods: [],
        foodLogs: [],
        workouts: [
          {
            id: "wk_old",
            date: "2026-12-01",
            exercises: [
              { id: "e1", name: "Bench Press", sets: [{ id: "s1", weightKg: 80, reps: 8 }] },
            ],
          },
        ],
      })
    );
    expect(legacy.workouts[0].exercises[0].sets[0]).toEqual({
      id: "s1",
      weightKg: 80,
      reps: 8,
    });
  });
});
