import type {
  ExerciseTrackingType,
  MuscleGroup,
  WorkoutExercise,
  WorkoutSession,
  WorkoutSet,
  WorkoutTemplateExercise,
} from "../types";
import {
  getCardioInclineMeta,
  isCardioExercise,
  resolveExerciseTrackingType,
} from "./exercises";
import { round1 } from "./macros";

export const COMMON_EXERCISES = [
  "Bench Press",
  "Back Squat",
  "Goblet Squat",
  "Romanian Deadlift",
  "Overhead Press",
  "Barbell Row",
  "Lat Pulldown",
  "Incline DB Press",
  "Leg Press",
  "Pull-Ups",
  "Bulgarian Split Squat",
  "Kettlebell Swings",
];

export function estimate1RM(weightKg: number, reps: number): number {
  if (!Number.isFinite(weightKg) || !Number.isFinite(reps) || weightKg <= 0 || reps <= 0) {
    return 0;
  }
  if (reps === 1) return round1(weightKg);
  return round1(weightKg * (1 + reps / 30));
}

export function normalizeExerciseName(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, " ");
}

export function isValidCardioSet(s: WorkoutSet): boolean {
  return (
    (s.durationMin ?? 0) > 0 ||
    (s.speedKmh ?? 0) > 0 ||
    (s.incline ?? 0) > 0 ||
    (s.intensity ?? 0) > 0
  );
}

export function isValidTimedSet(s: WorkoutSet): boolean {
  return (s.durationSec ?? 0) > 0 || (s.durationMin ?? 0) > 0;
}

export function formatDurationCompact(sec: number): string {
  if (!Number.isFinite(sec) || sec <= 0) return "0s";
  if (sec >= 60 && sec % 60 === 0) return `${Math.round(sec / 60)}m`;
  if (sec >= 90) return `${round1(sec / 60)}m`;
  return `${Math.round(sec)}s`;
}

export function formatTimedSetSummary(set: WorkoutSet): string {
  const parts: string[] = [];
  const sec = set.durationSec ?? (set.durationMin ? Math.round(set.durationMin * 60) : 0);
  if (sec > 0) parts.push(formatDurationCompact(sec));
  if (set.weightKg > 0) parts.push(`${round1(set.weightKg)} kg`);
  if (set.intensity && set.intensity > 0) parts.push(`RPE ${Math.round(set.intensity)}`);
  return parts.join(" · ");
}

export function formatCardioSetSummary(set: WorkoutSet, exerciseName: string): string {
  const parts: string[] = [];
  if (set.durationMin && set.durationMin > 0) {
    parts.push(`${round1(set.durationMin)}m`);
  }
  if (set.speedKmh && set.speedKmh > 0) {
    parts.push(`${round1(set.speedKmh)} km/h`);
  }
  if (set.incline && set.incline > 0) {
    const meta = getCardioInclineMeta(exerciseName);
    if (meta.unit === "%") parts.push(`${round1(set.incline)}%`);
    else if (meta.unit === "lvl") parts.push(`lvl ${round1(set.incline)}`);
    else parts.push(`${round1(set.incline)}`);
  }
  if (set.intensity && set.intensity > 0) {
    parts.push(`RPE ${Math.round(set.intensity)}`);
  }
  return parts.join(" · ");
}

export function formatCardioTarget(ex: WorkoutTemplateExercise): string | null {
  const parts: string[] = [];
  if (ex.targetMinutes && ex.targetMinutes > 0) {
    parts.push(`${round1(ex.targetMinutes)} min`);
  }
  if (ex.targetSpeedKmh && ex.targetSpeedKmh > 0) {
    parts.push(`${round1(ex.targetSpeedKmh)} km/h`);
  }
  if (ex.targetIncline && ex.targetIncline > 0) {
    const meta = getCardioInclineMeta(ex.name);
    if (meta.unit === "%") parts.push(`${round1(ex.targetIncline)}%`);
    else if (meta.unit === "lvl") parts.push(`lvl ${round1(ex.targetIncline)}`);
    else parts.push(`${round1(ex.targetIncline)}`);
  }
  if (ex.targetIntensity && ex.targetIntensity > 0) {
    parts.push(`RPE ${Math.round(ex.targetIntensity)}`);
  }
  return parts.length > 0 ? parts.join(" · ") : null;
}

export function formatExerciseCompactSummary(
  ex: WorkoutExercise,
  customTypes?: Record<string, ExerciseTrackingType>
): string {
  const type = resolveExerciseTrackingType(ex, customTypes);

  if (type === "cardio") {
    const valid = ex.sets.filter(isValidCardioSet);
    if (valid.length === 0) return `${ex.sets.length} interval${ex.sets.length === 1 ? "" : "s"}`;
    if (valid.length === 1) return formatCardioSetSummary(valid[0], ex.name);
    const totalMin = round1(valid.reduce((acc, s) => acc + (s.durationMin ?? 0), 0));
    return totalMin > 0
      ? `${valid.length} intervals · ${totalMin}m`
      : `${valid.length} intervals`;
  }

  if (type === "timed") {
    const valid = ex.sets.filter(isValidTimedSet);
    if (valid.length === 0) return `${ex.sets.length} interval${ex.sets.length === 1 ? "" : "s"}`;
    const firstSec = valid[0].durationSec ?? Math.round((valid[0].durationMin ?? 0) * 60);
    const allSame = valid.every(
      (s) => (s.durationSec ?? Math.round((s.durationMin ?? 0) * 60)) === firstSec
    );
    const maxW = Math.max(0, ...valid.map((s) => s.weightKg));
    const timePart = allSame
      ? `${valid.length}×${formatDurationCompact(firstSec)}`
      : `${valid.length} intervals · ${formatDurationCompact(
          valid.reduce((acc, s) => acc + (s.durationSec ?? Math.round((s.durationMin ?? 0) * 60)), 0)
        )}`;
    return maxW > 0 ? `${timePart} · ${round1(maxW)} kg` : timePart;
  }

  if (type === "bodyweight") {
    const valid = ex.sets.filter((s) => s.reps > 0);
    if (valid.length === 0) return `${ex.sets.length} set${ex.sets.length === 1 ? "" : "s"} · Own wt`;
    const allSameReps = valid.every((s) => s.reps === valid[0].reps);
    const repsPart = allSameReps
      ? `${valid.length}×${valid[0].reps}`
      : `${valid.length} sets`;
    const maxW = Math.max(0, ...valid.map((s) => s.weightKg));
    return maxW > 0 ? `${repsPart} · +${round1(maxW)} kg` : `${repsPart} · Own wt`;
  }

  // weighted
  const valid = ex.sets.filter((s) => s.weightKg > 0 && s.reps > 0);
  if (valid.length === 0) return `${ex.sets.length} set${ex.sets.length === 1 ? "" : "s"}`;
  const allSameReps = valid.every((s) => s.reps === valid[0].reps);
  const maxW = Math.max(...valid.map((s) => s.weightKg));
  const repsPart = allSameReps ? `${valid.length}×${valid[0].reps}` : `${valid.length} sets`;
  return `${repsPart} · ${round1(maxW)} kg`;
}

export interface SessionSummary {
  exerciseCount: number;
  completedExerciseCount: number;
  totalSets: number;
  totalVolumeKg: number;
  cardioMinutes: number;
  intervalMinutes: number;
  totalTimedMinutes: number;
}

export function computeSessionSummary(
  session: WorkoutSession,
  customTypes?: Record<string, ExerciseTrackingType>
): SessionSummary {
  let completedExerciseCount = 0;
  let totalSets = 0;
  let totalVolumeKg = 0;
  let cardioMinutes = 0;
  let intervalSeconds = 0;

  for (const ex of session.exercises) {
    const type = resolveExerciseTrackingType(ex, customTypes);
    if (ex.completed || (ex.sets.length > 0 && ex.sets.every((s) => s.completed))) {
      completedExerciseCount += 1;
    }

    if (type === "cardio") {
      for (const s of ex.sets) {
        if (isValidCardioSet(s)) {
          totalSets += 1;
          if (s.durationMin && s.durationMin > 0) cardioMinutes += s.durationMin;
        }
      }
    } else if (type === "timed") {
      for (const s of ex.sets) {
        if (isValidTimedSet(s)) {
          totalSets += 1;
          intervalSeconds += s.durationSec ?? Math.round((s.durationMin ?? 0) * 60);
        }
      }
    } else if (type === "bodyweight") {
      for (const s of ex.sets) {
        if (s.reps > 0) {
          totalSets += 1;
          if (s.weightKg > 0) {
            totalVolumeKg += s.weightKg * s.reps;
          }
        }
      }
    } else {
      for (const s of ex.sets) {
        if (s.weightKg > 0 && s.reps > 0) {
          totalSets += 1;
          totalVolumeKg += s.weightKg * s.reps;
        }
      }
    }
  }

  const intervalMinutes = round1(intervalSeconds / 60);
  const roundedCardio = round1(cardioMinutes);

  return {
    exerciseCount: session.exercises.length,
    completedExerciseCount,
    totalSets,
    totalVolumeKg: Math.round(totalVolumeKg),
    cardioMinutes: roundedCardio,
    intervalMinutes,
    totalTimedMinutes: round1(roundedCardio + intervalMinutes),
  };
}

export interface PreviousExerciseRef {
  date: string;
  sets: WorkoutSet[];
}

export function getPreviousExerciseSession(
  workouts: WorkoutSession[],
  exerciseName: string,
  beforeDate: string,
  category?: MuscleGroup,
  trackingType?: ExerciseTrackingType
): PreviousExerciseRef | null {
  const target = normalizeExerciseName(exerciseName);
  if (!target) return null;

  const matching = workouts
    .filter((w) => w.date < beforeDate)
    .sort((a, b) => b.date.localeCompare(a.date));

  for (const session of matching) {
    const ex = session.exercises.find((e) => normalizeExerciseName(e.name) === target);
    if (ex) {
      const resolved = trackingType ?? resolveExerciseTrackingType({
        name: ex.name,
        category: category ?? ex.category,
        trackingType: ex.trackingType,
      });
      const validSets =
        resolved === "cardio"
          ? ex.sets.filter(isValidCardioSet)
          : resolved === "timed"
            ? ex.sets.filter(isValidTimedSet)
            : resolved === "bodyweight"
              ? ex.sets.filter((s) => s.reps > 0)
              : ex.sets.filter((s) => s.weightKg > 0 && s.reps > 0);
      if (validSets.length > 0) {
        return { date: session.date, sets: validSets };
      }
    }
  }
  return null;
}

export interface ExerciseHistoryPoint {
  date: string;
  maxWeight: number;
  best1RM: number;
  bestSetVolume: number;
  totalVolume: number;
  sets: WorkoutSet[];
}

export function getExerciseHistory(
  workouts: WorkoutSession[],
  exerciseName: string
): ExerciseHistoryPoint[] {
  const target = normalizeExerciseName(exerciseName);
  if (!target) return [];
  if (isCardioExercise(exerciseName)) return [];

  const points: ExerciseHistoryPoint[] = [];
  const sorted = [...workouts].sort((a, b) => a.date.localeCompare(b.date));

  for (const session of sorted) {
    const matchingExercises = session.exercises.filter((e) => {
      if (normalizeExerciseName(e.name) !== target) return false;
      const t = resolveExerciseTrackingType(e);
      return t !== "cardio" && t !== "timed";
    });
    const sets = matchingExercises.flatMap((e) =>
      e.sets.filter((s) => s.weightKg > 0 && s.reps > 0)
    );
    if (sets.length === 0) continue;

    let maxWeight = 0;
    let best1RM = 0;
    let bestSetVolume = 0;
    let totalVolume = 0;

    for (const s of sets) {
      if (s.weightKg > maxWeight) maxWeight = s.weightKg;
      const e1rm = estimate1RM(s.weightKg, s.reps);
      if (e1rm > best1RM) best1RM = e1rm;
      const vol = round1(s.weightKg * s.reps);
      if (vol > bestSetVolume) bestSetVolume = vol;
      totalVolume = round1(totalVolume + vol);
    }

    points.push({
      date: session.date,
      maxWeight: round1(maxWeight),
      best1RM: round1(best1RM),
      bestSetVolume: round1(bestSetVolume),
      totalVolume: round1(totalVolume),
      sets,
    });
  }

  return points;
}

export interface ExercisePRs {
  heaviestWeight: number;
  best1RM: number;
  bestSetVolume: number;
  totalSessions: number;
}

export function getExercisePRs(history: ExerciseHistoryPoint[]): ExercisePRs {
  let heaviestWeight = 0;
  let best1RM = 0;
  let bestSetVolume = 0;
  for (const pt of history) {
    if (pt.maxWeight > heaviestWeight) heaviestWeight = pt.maxWeight;
    if (pt.best1RM > best1RM) best1RM = pt.best1RM;
    if (pt.bestSetVolume > bestSetVolume) bestSetVolume = pt.bestSetVolume;
  }
  return {
    heaviestWeight: round1(heaviestWeight),
    best1RM: round1(best1RM),
    bestSetVolume: round1(bestSetVolume),
    totalSessions: history.length,
  };
}

export function getLoggedExerciseNames(workouts: WorkoutSession[]): string[] {
  const map = new Map<string, string>();
  const sorted = [...workouts].sort((a, b) => b.date.localeCompare(a.date));
  for (const w of sorted) {
    for (const ex of w.exercises) {
      const t = resolveExerciseTrackingType(ex);
      if (t === "cardio" || t === "timed") continue;
      // Only include exercises that have at least one weighted set (weightKg > 0 && reps > 0)
      if (!ex.sets.some((s) => s.weightKg > 0 && s.reps > 0)) continue;
      const key = normalizeExerciseName(ex.name);
      if (key && !map.has(key)) {
        map.set(key, ex.name.trim());
      }
    }
  }
  return Array.from(map.values());
}
