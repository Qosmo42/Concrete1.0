import { isTrainingPlan, resolvePlanForDate, type PlanSource } from "./datePlans";
import type { DatePlan } from "../types";
import type {
  AppData,
  FightActivityType,
  FightSession,
  FoodLogEntry,
  MacroTargets,
  WorkoutSession,
} from "../types";
import { toDateKey } from "./date";
import { resolveExerciseTrackingType } from "./exercises";
import { estimate1RM, normalizeExerciseName } from "./gym";
import { round1, sumDailyMacros } from "./macros";
import { FIGHT_ACTIVITIES, resolveDayTargets } from "./planner";

export type NutritionStatus = "none" | "on_target" | "under" | "over";

export interface MonthDayCell {
  date: string; // YYYY-MM-DD
  dayNum: number;
  hasGym: boolean;
  hasFight: boolean;
  isOffDay: boolean;
  nutritionStatus: NutritionStatus;
  consumed: MacroTargets;
  target: MacroTargets;
  gymExercises: string[];
  fightSessions: FightSession[];
  foodEntriesCount: number;
  plan: DatePlan[];
  planSource: PlanSource;
}

export interface MonthPR {
  exercise: string;
  date: string;
  weightKg: number;
  best1RM: number;
}

export interface MonthlySummary {
  year: number;
  month: number; // 1..12
  monthKey: string; // YYYY-MM
  label: string; // e.g. "December 2026"
  leadingEmptyCells: number; // 0..6 (Mon=0..Sun=6)
  days: MonthDayCell[];
  training: {
    gymSessions: number;
    totalSets: number;
    totalVolumeKg: number;
    gymCardioMinutes: number;
    totalCardioMinutes: number;
    fightSessions: number;
    fightMinutes: number;
    fightByActivity: Array<{
      id: FightActivityType;
      label: string;
      sessions: number;
      minutes: number;
    }>;
    newPRs: MonthPR[];
  };
  nutrition: {
    daysLogged: number;
    avgKcal: number;
    avgProtein: number;
    avgCarbs: number;
    avgFat: number;
    onTargetDays: number;
    overDays: number;
    underDays: number;
    onTargetPct: number;
  };
}

export function getMonthKey(year: number, month: number): string {
  return `${year}-${String(month).padStart(2, "0")}`;
}

export function shiftMonth(year: number, month: number, delta: number): { year: number; month: number } {
  const dt = new Date(year, month - 1 + delta, 1);
  return { year: dt.getFullYear(), month: dt.getMonth() + 1 };
}

export function computeMonthlySummary(
  data: AppData,
  year: number,
  month: number
): MonthlySummary {
  const monthKey = getMonthKey(year, month);
  const firstDay = new Date(year, month - 1, 1);
  const daysInMonth = new Date(year, month, 0).getDate();
  const leadingEmptyCells = (firstDay.getDay() + 6) % 7; // Mon=0..Sun=6
  const label = firstDay.toLocaleDateString("en-US", { month: "long", year: "numeric" });

  // Index logs by date for the month
  const foodByDate = new Map<string, FoodLogEntry[]>();
  for (const e of data.foodLogs) {
    if (!e.date.startsWith(monthKey)) continue;
    const arr = foodByDate.get(e.date) ?? [];
    arr.push(e);
    foodByDate.set(e.date, arr);
  }

  const workoutByDate = new Map<string, WorkoutSession>();
  for (const w of data.workouts) {
    if (w.date.startsWith(monthKey) && w.exercises.length > 0) {
      workoutByDate.set(w.date, w);
    }
  }

  const fightByDate = new Map<string, FightSession[]>();
  for (const f of data.fightSessions) {
    if (!f.date.startsWith(monthKey)) continue;
    const arr = fightByDate.get(f.date) ?? [];
    arr.push(f);
    fightByDate.set(f.date, arr);
  }

  const days: MonthDayCell[] = [];
  let gymSessions = 0;
  let totalSets = 0;
  let totalVolumeKg = 0;
  let gymCardioMinutes = 0;
  let fightSessionsCount = 0;
  let fightMinutes = 0;

  const fightCounts = new Map<FightActivityType, { sessions: number; minutes: number }>();
  for (const a of FIGHT_ACTIVITIES) {
    fightCounts.set(a.id, { sessions: 0, minutes: 0 });
  }

  let daysLogged = 0;
  let sumKcal = 0;
  let sumP = 0;
  let sumC = 0;
  let sumF = 0;
  let onTargetDays = 0;
  let overDays = 0;
  let underDays = 0;

  for (let d = 1; d <= daysInMonth; d++) {
    const date = toDateKey(new Date(year, month - 1, d));
    const wk = workoutByDate.get(date);
    const fights = fightByDate.get(date) ?? [];
    const entries = foodByDate.get(date) ?? [];

    const hasGym = Boolean(wk && wk.exercises.length > 0);
    const hasFight = fights.length > 0;

    if (wk) {
      gymSessions += 1;
      for (const ex of wk.exercises) {
        const type = resolveExerciseTrackingType(ex, data.customExerciseTypes);
        if (type === "cardio") {
          for (const s of ex.sets) {
            if (s.durationMin && s.durationMin > 0) {
              gymCardioMinutes += s.durationMin;
            }
          }
          continue;
        }
        if (type === "timed") {
          for (const s of ex.sets) {
            const sec = s.durationSec ?? Math.round((s.durationMin ?? 0) * 60);
            if (sec > 0) {
              totalSets += 1;
              gymCardioMinutes += sec / 60;
            }
          }
          continue;
        }
        if (type === "bodyweight") {
          for (const s of ex.sets) {
            if (s.reps > 0) {
              totalSets += 1;
              if (s.weightKg > 0) {
                totalVolumeKg += s.weightKg * s.reps;
              }
            }
          }
          continue;
        }
        for (const s of ex.sets) {
          if (s.weightKg > 0 && s.reps > 0) {
            totalSets += 1;
            totalVolumeKg += s.weightKg * s.reps;
          }
        }
      }
    }

    for (const f of fights) {
      fightSessionsCount += 1;
      fightMinutes += f.durationMin;
      const bucket = fightCounts.get(f.activity);
      if (bucket) {
        bucket.sessions += 1;
        bucket.minutes += f.durationMin;
      }
    }

    const resolved = resolveDayTargets(date, data);
    const resolvedPlan = resolvePlanForDate(date, data);
    const isOffDay = !hasGym && !hasFight && !isTrainingPlan(resolvedPlan.plan);

    const consumed = sumDailyMacros(entries);
    let nutritionStatus: NutritionStatus = "none";
    if (entries.length > 0) {
      daysLogged += 1;
      sumKcal += consumed.kcal;
      sumP += consumed.protein;
      sumC += consumed.carbs;
      sumF += consumed.fat;

      const t = resolved.targets.kcal;
      if (t > 0) {
        const ratio = consumed.kcal / t;
        if (ratio >= 0.9 && ratio <= 1.1) {
          nutritionStatus = "on_target";
          onTargetDays += 1;
        } else if (ratio > 1.1) {
          nutritionStatus = "over";
          overDays += 1;
        } else {
          nutritionStatus = "under";
          underDays += 1;
        }
      }
    }

    days.push({
      date,
      dayNum: d,
      hasGym,
      hasFight,
      isOffDay,
      nutritionStatus,
      consumed,
      target: resolved.targets,
      gymExercises: wk ? wk.exercises.map((e) => e.name) : [],
      fightSessions: fights,
      foodEntriesCount: entries.length,
      plan: resolvedPlan.plan,
      planSource: resolvedPlan.source,
    });
  }

  // Compute new PRs set during this month (best 1RM strictly higher than prior months, or first time logged in this month)
  const monthStart = `${monthKey}-01`;
  const priorBest = new Map<string, number>();
  const monthBest = new Map<string, { displayName: string; date: string; weightKg: number; best1RM: number }>();

  const sortedWorkouts = [...data.workouts].sort((a, b) => a.date.localeCompare(b.date));
  for (const w of sortedWorkouts) {
    if (w.date > `${monthKey}-31`) continue;
    for (const ex of w.exercises) {
      const t = resolveExerciseTrackingType(ex, data.customExerciseTypes);
      if (t === "cardio" || t === "timed") continue;
      const key = normalizeExerciseName(ex.name);
      if (!key) continue;
      let maxW = 0;
      let max1RM = 0;
      for (const s of ex.sets) {
        if (s.weightKg > 0 && s.reps > 0) {
          if (s.weightKg > maxW) maxW = s.weightKg;
          const e1 = estimate1RM(s.weightKg, s.reps);
          if (e1 > max1RM) max1RM = e1;
        }
      }
      if (max1RM <= 0) continue;

      if (w.date < monthStart) {
        if (max1RM > (priorBest.get(key) ?? 0)) {
          priorBest.set(key, max1RM);
        }
      } else if (w.date.startsWith(monthKey)) {
        const cur = monthBest.get(key);
        if (!cur || max1RM > cur.best1RM) {
          monthBest.set(key, {
            displayName: ex.name.trim(),
            date: w.date,
            weightKg: round1(maxW),
            best1RM: round1(max1RM),
          });
        }
      }
    }
  }

  const newPRs: MonthPR[] = [];
  for (const [key, best] of monthBest.entries()) {
    const prev = priorBest.get(key) ?? 0;
    if (best.best1RM > prev) {
      newPRs.push({
        exercise: best.displayName,
        date: best.date,
        weightKg: best.weightKg,
        best1RM: best.best1RM,
      });
    }
  }
  newPRs.sort((a, b) => b.best1RM - a.best1RM);

  return {
    year,
    month,
    monthKey,
    label,
    leadingEmptyCells,
    days,
    training: {
      gymSessions,
      totalSets,
      totalVolumeKg: Math.round(totalVolumeKg),
      gymCardioMinutes: Math.round(gymCardioMinutes),
      totalCardioMinutes: Math.round(gymCardioMinutes + (fightCounts.get("cardio")?.minutes ?? 0)),
      fightSessions: fightSessionsCount,
      fightMinutes: Math.round(fightMinutes),
      fightByActivity: FIGHT_ACTIVITIES.map((a) => ({
        id: a.id,
        label: a.label,
        sessions: fightCounts.get(a.id)?.sessions ?? 0,
        minutes: Math.round(fightCounts.get(a.id)?.minutes ?? 0),
      })).filter((x) => x.sessions > 0),
      newPRs,
    },
    nutrition: {
      daysLogged,
      avgKcal: daysLogged > 0 ? Math.round(sumKcal / daysLogged) : 0,
      avgProtein: daysLogged > 0 ? round1(sumP / daysLogged) : 0,
      avgCarbs: daysLogged > 0 ? round1(sumC / daysLogged) : 0,
      avgFat: daysLogged > 0 ? round1(sumF / daysLogged) : 0,
      onTargetDays,
      overDays,
      underDays,
      onTargetPct: daysLogged > 0 ? Math.round((onTargetDays / daysLogged) * 100) : 0,
    },
  };
}
