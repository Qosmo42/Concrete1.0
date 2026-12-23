import { isNutritionGoal } from "./nutrition";
import type { BodyProfile } from "../types";
import { parseDatePlan } from "./datePlans";
import type { DatePlan } from "../types";
import type {
  AppData,
  DayMode,
  ExerciseTrackingType,
  FightActivityType,
  FightSession,
  FoodItem,
  FoodLogEntry,
  FoodSource,
  MacroTargets,
  MuscleGroup,
  SavedMeal,
  SavedMealItem,
  WeeklySchedule,
  WorkoutSession,
  WorkoutTemplate,
  WorkoutTemplateExercise,
} from "../types";
import { createEmptyWeeklySchedule, WEEKDAYS } from "./planner";

export const STORAGE_KEY = "kcal_lift_data_v1";

export const DEFAULT_TARGETS: MacroTargets = {
  kcal: 2200,
  protein: 150,
  carbs: 220,
  fat: 75,
};

export function createEmptyAppData(): AppData {
  return {
    version: 1,
    settings: {
      targets: { ...DEFAULT_TARGETS },
      geminiApiKey: "",
      nutritionGoal: "maintain",
    },
    foods: [],
    foodLogs: [],
    workouts: [],
    workoutTemplates: [],
    weeklySchedule: createEmptyWeeklySchedule(),
    fightSessions: [],
    savedMeals: [],
    completedPlanExercises: {},
    datePlans: {},
    customExerciseTypes: {},
  };
}

export interface StorageAdapter {
  load(): AppData;
  save(data: AppData): void;
  clear(): void;
}

function asNonNegNumber(val: unknown, fallback = 0): number {
  const n = typeof val === "number" ? val : Number(val);
  if (!Number.isFinite(n) || n < 0) return fallback;
  return n;
}

function asString(val: unknown, fallback = ""): string {
  return typeof val === "string" ? val : fallback;
}

function parseMacroTargets(raw: unknown, fallback: MacroTargets): MacroTargets {
  if (!raw || typeof raw !== "object") return { ...fallback };
  const t = raw as Record<string, unknown>;
  return {
    kcal: Math.round(asNonNegNumber(t.kcal, fallback.kcal)),
    protein: asNonNegNumber(t.protein, fallback.protein),
    carbs: asNonNegNumber(t.carbs, fallback.carbs),
    fat: asNonNegNumber(t.fat, fallback.fat),
  };
}

const VALID_MUSCLE_GROUPS = new Set<MuscleGroup>([
  "legs",
  "glutes",
  "chest",
  "back",
  "shoulders",
  "biceps",
  "triceps",
  "abs",
  "fight",
  "cardio",
]);

const VALID_TRACKING_TYPES = new Set<ExerciseTrackingType>([
  "weighted",
  "bodyweight",
  "timed",
  "cardio",
]);

function asOptionalTrackingType(val: unknown): ExerciseTrackingType | undefined {
  return typeof val === "string" && VALID_TRACKING_TYPES.has(val as ExerciseTrackingType)
    ? (val as ExerciseTrackingType)
    : undefined;
}

function asOptionalCategory(val: unknown): MuscleGroup | undefined {
  return typeof val === "string" && VALID_MUSCLE_GROUPS.has(val as MuscleGroup)
    ? (val as MuscleGroup)
    : undefined;
}

function asOptionalPosNumber(val: unknown): number | undefined {
  if (val === undefined || val === null || val === "") return undefined;
  const n = typeof val === "number" ? val : Number(val);
  return Number.isFinite(n) && n > 0 ? n : undefined;
}

function asOptionalRpe(val: unknown): number | undefined {
  const n = asOptionalPosNumber(val);
  if (n === undefined) return undefined;
  return Math.min(10, Math.max(1, Math.round(n)));
}

const VALID_FIGHT_ACTIVITIES = new Set<FightActivityType>([
  "sparring",
  "bag_work",
  "grappling",
  "conditioning",
  "cardio",
]);

const DATE_RE = new RegExp("^\\d{4}-\\d{2}-\\d{2}$");

export function validateAppData(raw: unknown): AppData {
  if (!raw || typeof raw !== "object") {
    throw new Error("Backup file must be a JSON object.");
  }
  const obj = raw as Record<string, unknown>;
  if (obj.version !== 1) {
    throw new Error("Unsupported backup version. Expected version 1.");
  }

  const rawSettings = (obj.settings && typeof obj.settings === "object"
    ? obj.settings
    : {}) as Record<string, unknown>;

  const targets = parseMacroTargets(rawSettings.targets, DEFAULT_TARGETS);

  if (!Array.isArray(obj.foods) || !Array.isArray(obj.foodLogs) || !Array.isArray(obj.workouts)) {
    throw new Error("Backup file is missing foods, foodLogs, or workouts arrays.");
  }

  const foods: FoodItem[] = obj.foods
    .filter((f): f is Record<string, unknown> => Boolean(f && typeof f === "object"))
    .map((f) => ({
      id: asString(f.id),
      name: asString(f.name).trim(),
      brand: f.brand ? asString(f.brand).trim() : undefined,
      barcode: f.barcode ? asString(f.barcode).trim() : undefined,
      kcalPer100g: asNonNegNumber(f.kcalPer100g),
      proteinPer100g: asNonNegNumber(f.proteinPer100g),
      carbsPer100g: asNonNegNumber(f.carbsPer100g),
      fatPer100g: asNonNegNumber(f.fatPer100g),
      defaultGrams: asNonNegNumber(f.defaultGrams, 100) || 100,
      source:
        f.source === "barcode" || f.source === "ai-label" || f.source === "ai-coach"
          ? (f.source as FoodSource)
          : ("manual" as FoodSource),
      updatedAt: asString(f.updatedAt, new Date().toISOString()),
    }))
    .filter((f) => f.id.length > 0 && f.name.length > 0);

  const foodLogs: FoodLogEntry[] = obj.foodLogs
    .filter((e): e is Record<string, unknown> => Boolean(e && typeof e === "object"))
    .map((e) => ({
      id: asString(e.id),
      date: asString(e.date),
      name: asString(e.name).trim(),
      grams: asNonNegNumber(e.grams),
      kcal: Math.round(asNonNegNumber(e.kcal)),
      protein: asNonNegNumber(e.protein),
      carbs: asNonNegNumber(e.carbs),
      fat: asNonNegNumber(e.fat),
      foodId: e.foodId ? asString(e.foodId) : undefined,
      kcalPer100g: e.kcalPer100g !== undefined ? asNonNegNumber(e.kcalPer100g) : undefined,
      proteinPer100g: e.proteinPer100g !== undefined ? asNonNegNumber(e.proteinPer100g) : undefined,
      carbsPer100g: e.carbsPer100g !== undefined ? asNonNegNumber(e.carbsPer100g) : undefined,
      fatPer100g: e.fatPer100g !== undefined ? asNonNegNumber(e.fatPer100g) : undefined,
      loggedAt: asString(e.loggedAt, new Date().toISOString()),
    }))
    .filter((e) => e.id.length > 0 && DATE_RE.test(e.date) && e.name.length > 0);

  const workouts: WorkoutSession[] = obj.workouts
    .filter((w): w is Record<string, unknown> => Boolean(w && typeof w === "object"))
    .map((w) => {
      const exercises = Array.isArray(w.exercises)
        ? w.exercises
            .filter((ex): ex is Record<string, unknown> => Boolean(ex && typeof ex === "object"))
            .map((ex) => {
              const category = asOptionalCategory(ex.category);
              const trackingType = asOptionalTrackingType(ex.trackingType);
              const durationUnit: "sec" | "min" | undefined = ex.durationUnit === "min" ? "min" : ex.durationUnit === "sec" ? "sec" : undefined;
              return {
                id: asString(ex.id),
                name: asString(ex.name).trim(),
                ...(category ? { category } : {}),
                ...(trackingType ? { trackingType } : {}),
                ...(ex.completed === true ? { completed: true } : {}),
                ...(ex.addedWeight === true ? { addedWeight: true } : {}),
                ...(durationUnit ? { durationUnit } : {}),
                sets: Array.isArray(ex.sets)
                  ? ex.sets
                      .filter((s): s is Record<string, unknown> => Boolean(s && typeof s === "object"))
                      .map((s) => {
                        const durationSec = asOptionalPosNumber(s.durationSec);
                        const durationMin = asOptionalPosNumber(s.durationMin);
                        const speedKmh = asOptionalPosNumber(s.speedKmh);
                        const incline = asOptionalPosNumber(s.incline);
                        const intensity = asOptionalRpe(s.intensity);
                        return {
                          id: asString(s.id),
                          weightKg: asNonNegNumber(s.weightKg),
                          reps: Math.round(asNonNegNumber(s.reps)),
                          ...(s.completed === true ? { completed: true } : {}),
                          ...(durationSec !== undefined ? { durationSec } : {}),
                          ...(durationMin !== undefined ? { durationMin } : {}),
                          ...(speedKmh !== undefined ? { speedKmh } : {}),
                          ...(incline !== undefined ? { incline } : {}),
                          ...(intensity !== undefined ? { intensity } : {}),
                        };
                      })
                      .filter((s) => s.id.length > 0)
                  : [],
              };
            })
            .filter((ex) => ex.id.length > 0 && ex.name.length > 0)
        : [];
      return {
        id: asString(w.id),
        date: asString(w.date),
        notes: w.notes ? asString(w.notes) : undefined,
        exercises,
        ...(w.completed === true ? { completed: true } : {}),
        ...(typeof w.completedAt === "string" && w.completedAt ? { completedAt: w.completedAt } : {}),
        updatedAt: asString(w.updatedAt, new Date().toISOString()),
      };
    })
    .filter((w) => w.id.length > 0 && DATE_RE.test(w.date));

  // v2 fields — all optional in v1 backups for seamless backward compatibility
  const workoutTemplates: WorkoutTemplate[] = Array.isArray(obj.workoutTemplates)
    ? obj.workoutTemplates
        .filter((t): t is Record<string, unknown> => Boolean(t && typeof t === "object"))
        .map((t) => {
          const exercises: WorkoutTemplateExercise[] = Array.isArray(t.exercises)
            ? t.exercises
                .filter((ex): ex is Record<string, unknown> => Boolean(ex && typeof ex === "object"))
                .map((ex) => {
                  const category = asOptionalCategory(ex.category);
                  const trackingType = asOptionalTrackingType(ex.trackingType);
                  const targetDurationSec = asOptionalPosNumber(ex.targetDurationSec);
                  const targetMinutes = asOptionalPosNumber(ex.targetMinutes);
                  const targetSpeedKmh = asOptionalPosNumber(ex.targetSpeedKmh);
                  const targetIncline = asOptionalPosNumber(ex.targetIncline);
                  const targetIntensity = asOptionalRpe(ex.targetIntensity);
                  return {
                    id: asString(ex.id),
                    name: asString(ex.name).trim(),
                    ...(category ? { category } : {}),
                    ...(trackingType ? { trackingType } : {}),
                    targetSets:
                      ex.targetSets !== undefined && asNonNegNumber(ex.targetSets) > 0
                        ? Math.round(asNonNegNumber(ex.targetSets))
                        : undefined,
                    targetReps:
                      typeof ex.targetReps === "string" && ex.targetReps.trim()
                        ? ex.targetReps.trim()
                        : undefined,
                    ...(targetDurationSec !== undefined ? { targetDurationSec } : {}),
                    ...(targetMinutes !== undefined ? { targetMinutes } : {}),
                    ...(targetSpeedKmh !== undefined ? { targetSpeedKmh } : {}),
                    ...(targetIncline !== undefined ? { targetIncline } : {}),
                    ...(targetIntensity !== undefined ? { targetIntensity } : {}),
                  };
                })
                .filter((ex) => ex.id.length > 0 && ex.name.length > 0)
            : [];
          return {
            id: asString(t.id),
            name: asString(t.name).trim(),
            exercises,
            updatedAt: asString(t.updatedAt, new Date().toISOString()),
          };
        })
        .filter((t) => t.id.length > 0 && t.name.length > 0)
    : [];

  const templateIdSet = new Set(workoutTemplates.map((t) => t.id));
  const weeklySchedule: WeeklySchedule = createEmptyWeeklySchedule();
  if (obj.weeklySchedule && typeof obj.weeklySchedule === "object") {
    const rawSched = obj.weeklySchedule as Record<string, unknown>;
    for (const wd of WEEKDAYS) {
      const val = rawSched[wd.key];
      weeklySchedule[wd.key] =
        typeof val === "string" && templateIdSet.has(val) ? val : null;
    }
  }

  const fightSessions: FightSession[] = Array.isArray(obj.fightSessions)
    ? obj.fightSessions
        .filter((f): f is Record<string, unknown> => Boolean(f && typeof f === "object"))
        .map((f) => {
          const act = asString(f.activity) as FightActivityType;
          const rpeRaw = Math.round(asNonNegNumber(f.rpe, 7));
          const rpe = Math.min(10, Math.max(1, rpeRaw || 7));
          return {
            id: asString(f.id),
            date: asString(f.date),
            activity: VALID_FIGHT_ACTIVITIES.has(act) ? act : "conditioning",
            durationMin: asNonNegNumber(f.durationMin),
            rounds:
              typeof f.rounds === "string" && f.rounds.trim() ? f.rounds.trim() : undefined,
            rpe,
            notes: typeof f.notes === "string" && f.notes.trim() ? f.notes.trim() : undefined,
            loggedAt: asString(f.loggedAt, new Date().toISOString()),
          };
        })
        .filter((f) => f.id.length > 0 && DATE_RE.test(f.date) && f.durationMin > 0)
    : [];

  const savedMeals: SavedMeal[] = Array.isArray(obj.savedMeals)
    ? obj.savedMeals
        .filter((m): m is Record<string, unknown> => Boolean(m && typeof m === "object"))
        .map((m) => {
          const items: SavedMealItem[] = Array.isArray(m.items)
            ? m.items
                .filter((it): it is Record<string, unknown> => Boolean(it && typeof it === "object"))
                .map((it) => ({
                  id: asString(it.id),
                  name: asString(it.name).trim(),
                  grams: asNonNegNumber(it.grams),
                  kcalPer100g: asNonNegNumber(it.kcalPer100g),
                  proteinPer100g: asNonNegNumber(it.proteinPer100g),
                  carbsPer100g: asNonNegNumber(it.carbsPer100g),
                  fatPer100g: asNonNegNumber(it.fatPer100g),
                }))
                .filter((it) => it.id.length > 0 && it.name.length > 0 && it.grams > 0)
            : [];
          return {
            id: asString(m.id),
            name: asString(m.name).trim(),
            items,
            updatedAt: asString(m.updatedAt, new Date().toISOString()),
          };
        })
        .filter((m) => m.id.length > 0 && m.name.length > 0 && m.items.length > 0)
    : [];

  const splitTrainingTargets = rawSettings.splitTrainingTargets === true;
  const settings: AppData["settings"] = {
    targets,
    geminiApiKey: asString(rawSettings.geminiApiKey).trim(),
  };
  // Older data had no goal: treat its numbers as Custom so nothing is overwritten.
  settings.nutritionGoal = isNutritionGoal(rawSettings.nutritionGoal) ? rawSettings.nutritionGoal : "custom";
  if (rawSettings.body && typeof rawSettings.body === "object") {
    const rb = rawSettings.body as Record<string, unknown>;
    const n = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v > 0 ? v : undefined);
    const body: BodyProfile = {};
    if (n(rb.weightKg)) body.weightKg = n(rb.weightKg);
    if (n(rb.heightCm)) body.heightCm = n(rb.heightCm);
    if (n(rb.age)) body.age = n(rb.age);
    if (rb.sex === "male" || rb.sex === "female") body.sex = rb.sex;
    if (rb.activity === "light" || rb.activity === "moderate" || rb.activity === "active" || rb.activity === "very_active") body.activity = rb.activity;
    settings.body = body;
  }
  if (splitTrainingTargets) {
    settings.splitTrainingTargets = true;
  }
  if (rawSettings.trackingMode === "calories_only") {
    settings.trackingMode = "calories_only";
  }
  if (rawSettings.trainingTargets && typeof rawSettings.trainingTargets === "object") {
    settings.trainingTargets = parseMacroTargets(rawSettings.trainingTargets, targets);
  }
  if (rawSettings.offDayTargets && typeof rawSettings.offDayTargets === "object") {
    settings.offDayTargets = parseMacroTargets(rawSettings.offDayTargets, targets);
  }
  if (rawSettings.dayModeOverrides && typeof rawSettings.dayModeOverrides === "object") {
    const overrides: Record<string, DayMode> = {};
    for (const [k, v] of Object.entries(rawSettings.dayModeOverrides as Record<string, unknown>)) {
      if (DATE_RE.test(k) && (v === "training" || v === "off")) {
        overrides[k] = v;
      }
    }
    if (Object.keys(overrides).length > 0) {
      settings.dayModeOverrides = overrides;
    }
  }

  const completedPlanExercises: Record<string, string[]> = {};
  if (obj.completedPlanExercises && typeof obj.completedPlanExercises === "object") {
    for (const [dateKey, list] of Object.entries(obj.completedPlanExercises as Record<string, unknown>)) {
      if (DATE_RE.test(dateKey) && Array.isArray(list)) {
        const clean = list
          .filter((x): x is string => typeof x === "string" && x.trim().length > 0)
          .map((x) => x.trim());
        if (clean.length > 0) completedPlanExercises[dateKey] = Array.from(new Set(clean));
      }
    }
  }

  const datePlans: Record<string, DatePlan[]> = {};
  if (obj.datePlans && typeof obj.datePlans === "object") {
    const ids = new Set(workoutTemplates.map((t) => t.id));
    for (const [dateKey, rawPlan] of Object.entries(obj.datePlans as Record<string, unknown>)) {
      if (!DATE_RE.test(dateKey)) continue;
      const plan = parseDatePlan(rawPlan, ids);
      if (plan.length > 0) datePlans[dateKey] = plan;
    }
  }

  const customExerciseTypes: Record<string, ExerciseTrackingType> = {};
  if (obj.customExerciseTypes && typeof obj.customExerciseTypes === "object") {
    for (const [k, v] of Object.entries(obj.customExerciseTypes as Record<string, unknown>)) {
      const cleanKey = k.trim().toLowerCase().replace(/\s+/g, " ");
      const tt = asOptionalTrackingType(v);
      if (cleanKey && tt) customExerciseTypes[cleanKey] = tt;
    }
  }

  return {
    version: 1,
    settings,
    foods,
    foodLogs,
    workouts,
    workoutTemplates,
    weeklySchedule,
    fightSessions,
    savedMeals,
    completedPlanExercises,
    datePlans,
    customExerciseTypes,
  };
}

export function exportBackupJson(data: AppData): string {
  return JSON.stringify(data, null, 2);
}

export function parseBackupJson(rawText: string): AppData {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error("Invalid JSON file.");
  }
  return validateAppData(parsed);
}

export class LocalStorageAdapter implements StorageAdapter {
  private readonly key: string;
  private readonly store: Pick<Storage, "getItem" | "setItem" | "removeItem"> | null;

  constructor(
    key: string = STORAGE_KEY,
    store: Pick<Storage, "getItem" | "setItem" | "removeItem"> | null =
      typeof window !== "undefined" ? window.localStorage : null
  ) {
    this.key = key;
    this.store = store;
  }

  load(): AppData {
    if (!this.store) return createEmptyAppData();
    try {
      const raw = this.store.getItem(this.key);
      if (!raw) return createEmptyAppData();
      return parseBackupJson(raw);
    } catch {
      return createEmptyAppData();
    }
  }

  save(data: AppData): void {
    if (!this.store) return;
    this.store.setItem(this.key, JSON.stringify(data));
  }

  clear(): void {
    if (!this.store) return;
    this.store.removeItem(this.key);
  }
}

export const defaultStorage: StorageAdapter = new LocalStorageAdapter();
