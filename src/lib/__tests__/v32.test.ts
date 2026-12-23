import { describe, expect, it } from "vitest";
import {
  EXERCISE_LIBRARY,
  inferTrackingType,
  resolveExerciseTrackingType,
  supportsRepsTimeToggle,
} from "../exercises";
import {
  computeSessionSummary,
  formatExerciseCompactSummary,
  formatTimedSetSummary,
  getExerciseHistory,
  getLoggedExerciseNames,
} from "../gym";
import { computeMonthlySummary } from "../monthly";
import {
  createEmptyAppData,
  exportBackupJson,
  parseBackupJson,
} from "../storage";
import type { WorkoutSession } from "../../types";

describe("DAYZERO v3.2 — Exercise library, tracking modes, Done & Finish Training", () => {
  it("expands the exercise library to 130+ real exercises including OG lifting, bodyweight & kettlebell", () => {
    expect(EXERCISE_LIBRARY.length).toBeGreaterThanOrEqual(130);
    const names = new Set(EXERCISE_LIBRARY.map((e) => e.name));
    expect(names.has("Goblet Squat")).toBe(true);
    expect(names.has("Kettlebell Swings")).toBe(true);
    expect(names.has("Kettlebell Clean & Press")).toBe(true);
    expect(names.has("Turkish Get-Up")).toBe(true);
    expect(names.has("Ramp / Hill Jumps")).toBe(true);
    expect(names.has("Pendlay Row")).toBe(true);
    expect(names.has("Zottman Curl")).toBe(true);
    expect(names.has("Diamond Push-Ups")).toBe(true);
    expect(names.has("Bicycle Crunch")).toBe(true);
    expect(names.has("Nordic Hamstring Curl")).toBe(true);
    expect(names.has("Dead Hang")).toBe(true);
  });

  it("infers trackingType accurately for library and custom exercises", () => {
    expect(inferTrackingType("Goblet Squat")).toBe("weighted");
    expect(inferTrackingType("Hanging Leg Raises")).toBe("bodyweight");
    expect(inferTrackingType("Push-Ups")).toBe("bodyweight");
    expect(inferTrackingType("Plank")).toBe("timed");
    expect(inferTrackingType("Hollow Body Hold")).toBe("timed");
    expect(inferTrackingType("Incline Treadmill Walk")).toBe("cardio");

    // Smart custom name inference
    expect(inferTrackingType("Fast jumps on ramp")).toBe("bodyweight");
    expect(inferTrackingType("Weighted burpee challenge")).toBe("bodyweight");
    expect(inferTrackingType("Kettlebell halo intervals")).toBe("timed");
    expect(inferTrackingType("Dead hang hold")).toBe("timed");
    expect(inferTrackingType("Outdoor hill sprint")).toBe("cardio");

    // Persisted custom exercise override wins
    expect(
      inferTrackingType("Fast jumps on ramp", undefined, {
        "fast jumps on ramp": "timed",
      })
    ).toBe("timed");
  });

  it("supports Reps | Time toggle for Kettlebell and interval exercises", () => {
    expect(supportsRepsTimeToggle("Kettlebell Swings", "weighted")).toBe(true);
    expect(supportsRepsTimeToggle("Kettlebell Clean & Press", "weighted")).toBe(true);
    expect(supportsRepsTimeToggle("Turkish Get-Up", "weighted")).toBe(true);
    expect(supportsRepsTimeToggle("Battle Ropes", "timed")).toBe(true);
    expect(supportsRepsTimeToggle("Back Squat", "weighted")).toBe(false);
    expect(supportsRepsTimeToggle("Treadmill Run", "cardio")).toBe(false);

    expect(
      formatTimedSetSummary({ id: "s1", weightKg: 20, reps: 0, durationSec: 45, intensity: 8 })
    ).toBe("45s · 20 kg · RPE 8");
  });

  it("formats compact summaries and computes session summary without bogus 0kg volume/PRs", () => {
    const session: WorkoutSession = {
      id: "wk1",
      date: "2026-12-20",
      completed: true,
      completedAt: "2026-12-20T18:00:00.000Z",
      updatedAt: "2026-12-20T18:00:00.000Z",
      exercises: [
        {
          id: "e1",
          name: "Goblet Squat",
          trackingType: "weighted",
          completed: true,
          sets: [
            { id: "s1", weightKg: 32, reps: 12, completed: true },
            { id: "s2", weightKg: 32, reps: 12, completed: true },
          ],
        },
        {
          id: "e2",
          name: "Hanging Leg Raises",
          trackingType: "bodyweight",
          completed: true,
          sets: [
            { id: "s3", weightKg: 0, reps: 15, completed: true },
            { id: "s4", weightKg: 0, reps: 15, completed: true },
          ],
        },
        {
          id: "e3",
          name: "Kettlebell Swings",
          trackingType: "timed",
          durationUnit: "sec",
          completed: true,
          sets: [
            { id: "s5", weightKg: 20, reps: 0, durationSec: 45, intensity: 8, completed: true },
            { id: "s6", weightKg: 20, reps: 0, durationSec: 45, intensity: 8, completed: true },
          ],
        },
        {
          id: "e4",
          name: "Incline Treadmill Walk",
          category: "cardio",
          trackingType: "cardio",
          completed: true,
          sets: [{ id: "s7", weightKg: 0, reps: 0, durationMin: 15, incline: 16, completed: true }],
        },
      ],
    };

    expect(formatExerciseCompactSummary(session.exercises[0])).toBe("2×12 · 32 kg");
    expect(formatExerciseCompactSummary(session.exercises[1])).toBe("2×15 · Own wt");
    expect(formatExerciseCompactSummary(session.exercises[2])).toBe("2×45s · 20 kg");
    expect(formatExerciseCompactSummary(session.exercises[3])).toBe("15m · 16%");

    const summary = computeSessionSummary(session);
    expect(summary.exerciseCount).toBe(4);
    expect(summary.completedExerciseCount).toBe(4);
    expect(summary.totalSets).toBe(7);
    expect(summary.totalVolumeKg).toBe(32 * 12 * 2); // Only weighted lift contributes volume
    expect(summary.cardioMinutes).toBe(15);
    expect(summary.intervalMinutes).toBe(1.5);
    expect(summary.totalTimedMinutes).toBe(16.5);

    // PRs / history exclude pure bodyweight, timed, and cardio
    expect(getLoggedExerciseNames([session])).toEqual(["Goblet Squat"]);
    expect(getExerciseHistory([session], "Hanging Leg Raises")).toEqual([]);
    expect(getExerciseHistory([session], "Kettlebell Swings")).toEqual([]);

    // Monthly totals include timed + cardio minutes and exclude bogus 0kg PRs
    const data = createEmptyAppData();
    data.workouts = [session];
    const month = computeMonthlySummary(data, 2026, 12);
    expect(month.training.totalVolumeKg).toBe(32 * 12 * 2);
    expect(month.training.gymCardioMinutes).toBe(17); // Math.round(15 + 1.5)
    expect(month.training.newPRs.map((p) => p.exercise)).toEqual(["Goblet Squat"]);
  });

  it("persists v3.2 fields and imports legacy backups cleanly", () => {
    const data = createEmptyAppData();
    data.customExerciseTypes = { "fast jumps on ramp": "bodyweight" };
    data.workouts = [
      {
        id: "wk1",
        date: "2026-12-20",
        completed: true,
        completedAt: "2026-12-20T18:00:00.000Z",
        updatedAt: "2026-12-20T18:00:00.000Z",
        exercises: [
          {
            id: "ex1",
            name: "Fast jumps on ramp",
            trackingType: "bodyweight",
            completed: true,
            addedWeight: false,
            sets: [{ id: "s1", weightKg: 0, reps: 12, completed: true }],
          },
          {
            id: "ex2",
            name: "Kettlebell Swings",
            trackingType: "timed",
            durationUnit: "sec",
            sets: [{ id: "s2", weightKg: 20, reps: 0, durationSec: 45, intensity: 8 }],
          },
        ],
      },
    ];

    const roundTrip = parseBackupJson(exportBackupJson(data));
    expect(roundTrip.customExerciseTypes?.["fast jumps on ramp"]).toBe("bodyweight");
    expect(roundTrip.workouts[0].completed).toBe(true);
    expect(roundTrip.workouts[0].exercises[0].completed).toBe(true);
    expect(roundTrip.workouts[0].exercises[0].trackingType).toBe("bodyweight");
    expect(roundTrip.workouts[0].exercises[1].sets[0].durationSec).toBe(45);
    expect(resolveExerciseTrackingType(roundTrip.workouts[0].exercises[0], roundTrip.customExerciseTypes)).toBe("bodyweight");

    // Legacy v1 backup without any v3.2 fields still parses cleanly
    const legacyJson = JSON.stringify({
      version: 1,
      settings: { targets: { kcal: 2200, protein: 150, carbs: 220, fat: 75 }, geminiApiKey: "" },
      foods: [],
      foodLogs: [],
      workouts: [
        {
          id: "wk-old",
          date: "2026-11-10",
          updatedAt: "2026-11-10T12:00:00.000Z",
          exercises: [
            {
              id: "ex-old",
              name: "Bench Press",
              sets: [{ id: "s-old", weightKg: 80, reps: 8 }],
            },
          ],
        },
      ],
    });
    const parsedLegacy = parseBackupJson(legacyJson);
    expect(parsedLegacy.workouts[0].exercises[0].name).toBe("Bench Press");
    expect(parsedLegacy.customExerciseTypes).toEqual({});
  });
});
