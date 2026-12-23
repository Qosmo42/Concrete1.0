export interface MacroTargets {
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
}

export type FoodSource = "manual" | "barcode" | "ai-label" | "ai-coach";

export interface FoodItem {
  id: string;
  name: string;
  brand?: string;
  barcode?: string;
  kcalPer100g: number;
  proteinPer100g: number;
  carbsPer100g: number;
  fatPer100g: number;
  defaultGrams: number;
  source: FoodSource;
  updatedAt: string;
}

export interface FoodLogEntry {
  id: string;
  date: string; // YYYY-MM-DD
  name: string;
  grams: number;
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  foodId?: string;
  kcalPer100g?: number;
  proteinPer100g?: number;
  carbsPer100g?: number;
  fatPer100g?: number;
  loggedAt: string;
}

export type MuscleGroup =
  | "legs"
  | "glutes"
  | "chest"
  | "back"
  | "shoulders"
  | "biceps"
  | "triceps"
  | "abs"
  | "fight"
  | "cardio";

export type ExerciseTrackingType = "weighted" | "bodyweight" | "timed" | "cardio";

export interface WorkoutSet {
  id: string;
  weightKg: number;
  reps: number;
  completed?: boolean;
  /** Timed / interval duration in seconds (for timed/kettlebell interval exercises) */
  durationSec?: number;
  /** Cardio-native fields (used when exercise is Cardio; backward-compatible) */
  durationMin?: number;
  speedKmh?: number;
  incline?: number;
  intensity?: number; // RPE 1..10
}

export interface WorkoutExercise {
  id: string;
  name: string;
  category?: MuscleGroup;
  trackingType?: ExerciseTrackingType;
  completed?: boolean;
  /** Optional +kg toggle for bodyweight exercises (weight belt / vest) */
  addedWeight?: boolean;
  /** Display unit for timed/interval exercises (stored in durationSec) */
  durationUnit?: "sec" | "min";
  sets: WorkoutSet[];
}

export interface WorkoutSession {
  id: string;
  date: string; // YYYY-MM-DD
  notes?: string;
  exercises: WorkoutExercise[];
  completed?: boolean;
  completedAt?: string;
  updatedAt: string;
}

export type WeekdayKey = "mon" | "tue" | "wed" | "thu" | "fri" | "sat" | "sun";

export interface WorkoutTemplateExercise {
  id: string;
  name: string;
  category?: MuscleGroup;
  trackingType?: ExerciseTrackingType;
  targetSets?: number;
  targetReps?: string;
  /** Timed / interval template target in seconds */
  targetDurationSec?: number;
  /** Cardio-native template targets */
  targetMinutes?: number;
  targetSpeedKmh?: number;
  targetIncline?: number;
  targetIntensity?: number; // RPE 1..10
}

export interface WorkoutTemplate {
  id: string;
  name: string;
  exercises: WorkoutTemplateExercise[];
  updatedAt: string;
}

export type WeeklySchedule = Record<WeekdayKey, string | null>;

export type FightActivityType =
  | "sparring"
  | "bag_work"
  | "grappling"
  | "conditioning"
  | "cardio";

export interface FightSession {
  id: string;
  date: string; // YYYY-MM-DD
  activity: FightActivityType;
  durationMin: number;
  rounds?: string;
  rpe: number; // 1..10
  notes?: string;
  loggedAt: string;
}

export interface SavedMealItem {
  id: string;
  name: string;
  grams: number;
  kcalPer100g: number;
  proteinPer100g: number;
  carbsPer100g: number;
  fatPer100g: number;
}

export interface SavedMeal {
  id: string;
  name: string;
  items: SavedMealItem[];
  updatedAt: string;
}

export type DatePlan =
  | { kind: "template"; templateId: string }
  | { kind: "gym" }
  | { kind: "fight"; activity?: FightActivityType }
  | { kind: "cardio" }
  | { kind: "off" };

export type TrackingMode = "macros" | "calories_only";

export type DayMode = "training" | "off";

export type NutritionGoal = "cut" | "maintain" | "bulk" | "custom";
export interface BodyProfile {
  weightKg?: number;
  heightCm?: number;
  age?: number;
  sex?: "male" | "female";
  activity?: "light" | "moderate" | "active" | "very_active";
}

export interface AppSettings {
  nutritionGoal?: NutritionGoal;
  body?: BodyProfile;
  targets: MacroTargets;
  splitTrainingTargets?: boolean;
  trainingTargets?: MacroTargets;
  offDayTargets?: MacroTargets;
  dayModeOverrides?: Record<string, DayMode>;
  geminiApiKey: string;
  /** "calories_only" hides protein/carb/fat goals. Default "macros". */
  trackingMode?: TrackingMode;
}

export interface AppData {
  version: 1;
  settings: AppSettings;
  foods: FoodItem[];
  foodLogs: FoodLogEntry[];
  workouts: WorkoutSession[];
  workoutTemplates: WorkoutTemplate[];
  weeklySchedule: WeeklySchedule;
  fightSessions: FightSession[];
  savedMeals: SavedMeal[];
  completedPlanExercises?: Record<string, string[]>;
  /** Per-date plans from the Month planner; override the weekly schedule. */
  datePlans?: Record<string, DatePlan[]>;
  /** Persisted tracking types for custom exercises (keyed by normalized name). */
  customExerciseTypes?: Record<string, ExerciseTrackingType>;
}

export interface LabelScanResult {
  productName: string;
  kcalPer100g: number;
  proteinPer100g: number;
  carbsPer100g: number;
  fatPer100g: number;
  servingGrams: number;
}

export interface CoachSuggestion {
  name: string;
  portion: string;
  grams: number;
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  reason: string;
}

export type ActiveTab = "food" | "gym" | "month" | "settings";
