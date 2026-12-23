import type { AppSettings, BodyProfile, MacroTargets, NutritionGoal } from "../types";

export const GOAL_SPLITS: Record<Exclude<NutritionGoal, "custom">, { p: number; c: number; f: number }> = {
  cut: { p: 0.35, c: 0.4, f: 0.25 },
  maintain: { p: 0.3, c: 0.45, f: 0.25 },
  bulk: { p: 0.25, c: 0.5, f: 0.25 },
};

export const GOAL_LABELS: Record<NutritionGoal, string> = {
  cut: "Cut",
  maintain: "Maintain",
  bulk: "Bulk",
  custom: "Custom",
};

export function isNutritionGoal(v: unknown): v is NutritionGoal {
  return v === "cut" || v === "maintain" || v === "bulk" || v === "custom";
}

export function macrosFromSplit(kcal: number, goal: Exclude<NutritionGoal, "custom">): MacroTargets {
  const s = GOAL_SPLITS[goal];
  const k = Math.max(0, Math.round(kcal));
  return {
    kcal: k,
    protein: Math.round((k * s.p) / 4),
    carbs: Math.round((k * s.c) / 4),
    fat: Math.round((k * s.f) / 9),
  };
}

/** Split as whole percentages, e.g. "30% P · 45% C · 25% F". */
export function splitLabel(t: MacroTargets): string {
  const p = t.protein * 4, c = t.carbs * 4, f = t.fat * 9;
  const sum = p + c + f;
  if (sum <= 0) return "";
  return `${Math.round((p / sum) * 100)}% P · ${Math.round((c / sum) * 100)}% C · ${Math.round((f / sum) * 100)}% F`;
}

/** New kcal: goal split for Cut/Maintain/Bulk, proportional scale for Custom. */
export function applyKcal(t: MacroTargets, kcal: number, goal: NutritionGoal): MacroTargets {
  const k = Math.max(0, Math.round(kcal));
  if (goal !== "custom") return macrosFromSplit(k, goal);
  const sum = t.protein * 4 + t.carbs * 4 + t.fat * 9;
  if (sum <= 0) return macrosFromSplit(k, "maintain");
  const r = k / sum;
  return { kcal: k, protein: Math.round(t.protein * r), carbs: Math.round(t.carbs * r), fat: Math.round(t.fat * r) };
}

export type TargetGroup = "targets" | "trainingTargets" | "offDayTargets";

export function settingsKcalChange(s: AppSettings, group: TargetGroup, kcal: number): AppSettings {
  const goal = s.nutritionGoal ?? "custom";
  const cur = s[group] ?? s.targets;
  return { ...s, [group]: applyKcal(cur, kcal, goal) };
}

/** Manual P/C/F edit: keep the exact number, switch goal to Custom. */
export function settingsMacroEdit(s: AppSettings, group: TargetGroup, key: "protein" | "carbs" | "fat", val: number): AppSettings {
  const cur = s[group] ?? s.targets;
  return { ...s, nutritionGoal: "custom", [group]: { ...cur, [key]: Math.max(0, val) } };
}

export function settingsGoalChange(s: AppSettings, goal: NutritionGoal): AppSettings {
  const next: AppSettings = { ...s, nutritionGoal: goal };
  if (goal === "custom") return next;
  next.targets = macrosFromSplit(s.targets.kcal, goal);
  if (s.trainingTargets) next.trainingTargets = macrosFromSplit(s.trainingTargets.kcal, goal);
  if (s.offDayTargets) next.offDayTargets = macrosFromSplit(s.offDayTargets.kcal, goal);
  return next;
}

export const ACTIVITY_FACTORS = { light: 1.375, moderate: 1.55, active: 1.725, very_active: 1.9 } as const;

/** Mifflin-St Jeor TDEE. Null without weight + height. Age defaults to 30, sex to male, activity to moderate. */
export function calcTdee(b: BodyProfile | undefined): number | null {
  if (!b || !b.weightKg || !b.heightCm) return null;
  const age = b.age && b.age > 0 ? b.age : 30;
  const bmr = 10 * b.weightKg + 6.25 * b.heightCm - 5 * age + ((b.sex ?? "male") === "female" ? -161 : 5);
  return Math.round(bmr * ACTIVITY_FACTORS[b.activity ?? "moderate"]);
}

export function goalKcal(tdee: number, goal: NutritionGoal): number {
  if (goal === "cut") return Math.max(1200, tdee - 500);
  if (goal === "bulk") return tdee + 300;
  return tdee;
}

/** Fill kcal + P/C/F from body profile and goal. Custom uses TDEE with the Maintain split. Off Day = 200 kcal lower. */
export function settingsCalculate(s: AppSettings): AppSettings {
  const tdee = calcTdee(s.body);
  if (tdee == null) return s;
  const goal = s.nutritionGoal ?? "maintain";
  const split = goal === "custom" ? "maintain" : goal;
  const kcal = goalKcal(tdee, goal);
  const next: AppSettings = { ...s, targets: macrosFromSplit(kcal, split) };
  if (s.splitTrainingTargets || s.trainingTargets) {
    next.trainingTargets = macrosFromSplit(kcal, split);
    next.offDayTargets = macrosFromSplit(Math.max(1200, kcal - 200), split);
  }
  return next;
}
