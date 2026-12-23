import { EXERCISE_LIBRARY, getMuscleGroupForExercise, MUSCLE_GROUPS } from "../exercises";
import { describe, expect, it } from "vitest";
import {
  createEmptyWeeklySchedule,
  formatFightSessionSummary,
  getWeekDates,
  getWeekdayKey,
  resolveDayTargets,
  swapScheduleDays,
} from "../planner";
import { computeMonthlySummary } from "../monthly";
import { createEmptyAppData, exportBackupJson, parseBackupJson } from "../storage";
import { buildCoachPrompt } from "../gemini";

describe("weekly calendar planner & day-target resolution", () => {
  it("computes Mon-Sun week dates and swaps days cleanly", () => {
    // 2026-12-20 is a Sunday
    expect(getWeekdayKey("2026-12-20")).toBe("sun");
    const week = getWeekDates("2026-12-20");
    expect(week).toHaveLength(7);
    expect(week[0].key).toBe("mon");
    expect(week[0].date).toBe("2026-12-14");
    expect(week[6].key).toBe("sun");
    expect(week[6].date).toBe("2026-12-20");

    const sched = { ...createEmptyWeeklySchedule(), mon: "tpl_legs", wed: null };
    const swapped = swapScheduleDays(sched, "mon", "wed");
    expect(swapped.mon).toBeNull();
    expect(swapped.wed).toBe("tpl_legs");
  });

  it("resolves Training vs Off Day targets from schedule, logged sessions, and overrides", () => {
    const data = createEmptyAppData();
    data.settings.splitTrainingTargets = true;
    data.settings.trainingTargets = { kcal: 2500, protein: 170, carbs: 280, fat: 75 };
    data.settings.offDayTargets = { kcal: 2000, protein: 170, carbs: 165, fat: 72 };
    data.weeklySchedule.mon = "tpl_1"; // 2026-12-14 is Mon (scheduled training)
    // 2026-12-15 is Tue (scheduled off)

    const mon = resolveDayTargets("2026-12-14", data);
    expect(mon.mode).toBe("training");
    expect(mon.source).toBe("schedule");
    expect(mon.targets.kcal).toBe(2500);

    const tueOff = resolveDayTargets("2026-12-15", data);
    expect(tueOff.mode).toBe("off");
    expect(tueOff.targets.kcal).toBe(2000);

    // Logging a fight session on Tuesday auto-switches it to Training Day
    data.fightSessions.push({
      id: "f1",
      date: "2026-12-15",
      activity: "sparring",
      durationMin: 45,
      rounds: "6 × 3m",
      rpe: 8,
      loggedAt: "2026-12-15T18:00:00Z",
    });
    const tueLogged = resolveDayTargets("2026-12-15", data);
    expect(tueLogged.mode).toBe("training");
    expect(tueLogged.source).toBe("logged");
    expect(tueLogged.targets.kcal).toBe(2500);

    // Explicit 1-tap override beats everything
    data.settings.dayModeOverrides = { "2026-12-15": "off" };
    const tueOverride = resolveDayTargets("2026-12-15", data);
    expect(tueOverride.mode).toBe("off");
    expect(tueOverride.source).toBe("override");
    expect(tueOverride.targets.kcal).toBe(2000);
  });
});

describe("v2 storage round-trip & v1 backward compatibility", () => {
  it("imports legacy v1 backups cleanly with empty v2 defaults", () => {
    const legacyV1 = JSON.stringify({
      version: 1,
      settings: { targets: { kcal: 2100, protein: 140, carbs: 210, fat: 70 }, geminiApiKey: "" },
      foods: [],
      foodLogs: [],
      workouts: [],
    });
    const parsed = parseBackupJson(legacyV1);
    expect(parsed.workoutTemplates).toEqual([]);
    expect(parsed.weeklySchedule.mon).toBeNull();
    expect(parsed.fightSessions).toEqual([]);
    expect(parsed.savedMeals).toEqual([]);
  });

  it("round-trips templates, schedule, fight sessions, saved meals, and split targets", () => {
    const data = createEmptyAppData();
    data.settings.splitTrainingTargets = true;
    data.settings.trainingTargets = { kcal: 2400, protein: 165, carbs: 250, fat: 75 };
    data.settings.offDayTargets = { kcal: 1950, protein: 165, carbs: 150, fat: 70 };
    data.workoutTemplates.push({
      id: "tpl_legs",
      name: "Legs / Abs / Cardio",
      exercises: [{ id: "te1", name: "Back Squat", targetSets: 4, targetReps: "6-8" }],
      updatedAt: "2026-12-20T10:00:00Z",
    });
    data.weeklySchedule.mon = "tpl_legs";
    data.fightSessions.push({
      id: "f1",
      date: "2026-12-20",
      activity: "bag_work",
      durationMin: 35,
      rounds: "8 × 3m",
      rpe: 8,
      notes: "Sharp combos",
      loggedAt: "2026-12-20T17:00:00Z",
    });
    data.savedMeals.push({
      id: "m1",
      name: "Morning Oats",
      items: [
        {
          id: "i1",
          name: "Rolled Oats",
          grams: 80,
          kcalPer100g: 375,
          proteinPer100g: 13,
          carbsPer100g: 60,
          fatPer100g: 7,
        },
      ],
      updatedAt: "2026-12-20T08:00:00Z",
    });

    const roundTripped = parseBackupJson(exportBackupJson(data));
    expect(roundTripped).toEqual(data);
  });
});

describe("AI coach prompt with fight/conditioning context", () => {
  it("includes day mode and today's fight sessions in the coach prompt", () => {
    const summary = formatFightSessionSummary({
      id: "f1",
      date: "2026-12-20",
      activity: "sparring",
      durationMin: 50,
      rounds: "6 × 3m",
      rpe: 9,
      loggedAt: "2026-12-20T18:00:00Z",
    });
    const prompt = buildCoachPrompt({
      remaining: { kcal: 520, protein: 42, carbs: 60, fat: 12 },
      targets: { kcal: 2500, protein: 170, carbs: 280, fat: 75 },
      consumed: { kcal: 1980, protein: 128, carbs: 220, fat: 63 },
      localTime: "19:30",
      timeOfDay: "Evening",
      dayMode: "training",
      fightSessions: [summary],
      loggedFoods: ["Chicken breast"],
    });
    expect(prompt).toContain("Day type: Training Day.");
    expect(prompt).toContain("Sparring (50m, 6 × 3m, RPE 9/10)");
  });
});

describe("monthly overview aggregation", () => {
  it("aggregates gym sessions, fight breakdown, new PRs in month, and nutrition averages/on-target %", () => {
    const data = createEmptyAppData();
    data.settings.targets = { kcal: 2000, protein: 150, carbs: 200, fat: 70 };
    // Prior month lift (Nov)
    data.workouts.push({
      id: "w_nov",
      date: "2026-11-28",
      updatedAt: "2026-11-28T18:00:00Z",
      exercises: [
        { id: "e0", name: "Bench Press", sets: [{ id: "s0", weightKg: 80, reps: 6 }] }, // 1RM 96
      ],
    });
    // Dec lifts (beats Nov PR!)
    data.workouts.push({
      id: "w_dec1",
      date: "2026-12-10",
      updatedAt: "2026-12-10T18:00:00Z",
      exercises: [
        {
          id: "e1",
          name: "Bench Press",
          sets: [
            { id: "s1", weightKg: 85, reps: 6 }, // 1RM 102, vol 510
            { id: "s2", weightKg: 85, reps: 6 }, // vol 510
          ],
        },
      ],
    });
    data.fightSessions.push(
      {
        id: "f1",
        date: "2026-12-11",
        activity: "sparring",
        durationMin: 45,
        rpe: 8,
        loggedAt: "2026-12-11T19:00:00Z",
      },
      {
        id: "f2",
        date: "2026-12-14",
        activity: "bag_work",
        durationMin: 30,
        rpe: 7,
        loggedAt: "2026-12-14T19:00:00Z",
      }
    );
    // 2 nutrition days: Dec 10 = 1980 kcal (on target ±10%), Dec 11 = 2350 kcal (over >110%)
    data.foodLogs.push(
      {
        id: "l1",
        date: "2026-12-10",
        name: "Meals",
        grams: 1000,
        kcal: 1980,
        protein: 155,
        carbs: 190,
        fat: 66,
        loggedAt: "2026-12-10T18:00:00Z",
      },
      {
        id: "l2",
        date: "2026-12-11",
        name: "Meals",
        grams: 1100,
        kcal: 2350,
        protein: 165,
        carbs: 250,
        fat: 78,
        loggedAt: "2026-12-11T18:00:00Z",
      }
    );

    const m = computeMonthlySummary(data, 2026, 12);
    expect(m.label).toBe("December 2026");
    expect(m.days).toHaveLength(31);
    expect(m.training.gymSessions).toBe(1);
    expect(m.training.totalSets).toBe(2);
    expect(m.training.totalVolumeKg).toBe(1020);
    expect(m.training.fightSessions).toBe(2);
    expect(m.training.fightMinutes).toBe(75);
    expect(m.training.fightByActivity).toHaveLength(2);
    expect(m.training.newPRs).toHaveLength(1);
    expect(m.training.newPRs[0]).toMatchObject({ exercise: "Bench Press", weightKg: 85, best1RM: 102 });

    expect(m.nutrition.daysLogged).toBe(2);
    expect(m.nutrition.avgKcal).toBe(2165);
    expect(m.nutrition.onTargetDays).toBe(1);
    expect(m.nutrition.overDays).toBe(1);
    expect(m.nutrition.onTargetPct).toBe(50);
  });
});

describe("exercise library & muscle group lookup", () => {
  it("contains 70+ exercises across all 9 muscle groups and infers custom exercises", () => {
    expect(MUSCLE_GROUPS).toHaveLength(10);
    expect(EXERCISE_LIBRARY.length).toBeGreaterThanOrEqual(70);
    expect(getMuscleGroupForExercise("Back Squat")).toBe("legs");
    expect(getMuscleGroupForExercise("Barbell Hip Thrust")).toBe("glutes");
    expect(getMuscleGroupForExercise("Hammer Curl")).toBe("biceps");
    expect(getMuscleGroupForExercise("Hanging Leg Raises")).toBe("abs");
    expect(getMuscleGroupForExercise("Kettlebell Swings")).toBe("fight");
    // Keyword fallback for custom exercise names
    expect(getMuscleGroupForExercise("Cable Bicep Curl")).toBe("biceps");
    expect(getMuscleGroupForExercise("Weighted Plank Hold")).toBe("abs");
  });

  it("persists completedPlanExercises per date in JSON backup round-trip", () => {
    const data = createEmptyAppData();
    data.completedPlanExercises = { "2026-12-20": ["Back Squat", "Romanian Deadlift"] };
    const rt = parseBackupJson(exportBackupJson(data));
    expect(rt.completedPlanExercises).toEqual({
      "2026-12-20": ["Back Squat", "Romanian Deadlift"],
    });
  });
});
