import { roundToNearest } from './scoring.ts';

/**
 * Mike Tuchscherer / RTS RPE percentage chart (% of 1RM)
 * Keys: reps (1..10), inner keys: RPE (10 down to 6.5 in 0.5 increments)
 */
export const RPE_TABLE: Record<number, Record<number, number>> = {
  1: { 10: 1.0, 9.5: 0.978, 9: 0.955, 8.5: 0.939, 8: 0.922, 7.5: 0.907, 7: 0.892, 6.5: 0.878 },
  2: { 10: 0.955, 9.5: 0.939, 9: 0.922, 8.5: 0.907, 8: 0.892, 7.5: 0.878, 7: 0.863, 6.5: 0.85 },
  3: { 10: 0.922, 9.5: 0.907, 9: 0.892, 8.5: 0.878, 8: 0.863, 7.5: 0.85, 7: 0.837, 6.5: 0.824 },
  4: { 10: 0.892, 9.5: 0.878, 9: 0.863, 8.5: 0.85, 8: 0.837, 7.5: 0.824, 7: 0.811, 6.5: 0.799 },
  5: { 10: 0.863, 9.5: 0.85, 9: 0.837, 8.5: 0.824, 8: 0.811, 7.5: 0.799, 7: 0.786, 6.5: 0.774 },
  6: { 10: 0.837, 9.5: 0.824, 9: 0.811, 8.5: 0.799, 8: 0.786, 7.5: 0.774, 7: 0.762, 6.5: 0.751 },
  7: { 10: 0.811, 9.5: 0.799, 9: 0.786, 8.5: 0.774, 8: 0.762, 7.5: 0.751, 7: 0.739, 6.5: 0.723 },
  8: { 10: 0.786, 9.5: 0.774, 9: 0.762, 8.5: 0.751, 8: 0.739, 7.5: 0.723, 7: 0.707, 6.5: 0.694 },
  9: { 10: 0.762, 9.5: 0.751, 9: 0.739, 8.5: 0.723, 8: 0.707, 7.5: 0.694, 7: 0.68, 6.5: 0.667 },
  10: { 10: 0.739, 9.5: 0.723, 9: 0.707, 8.5: 0.694, 8: 0.68, 7.5: 0.667, 7: 0.653, 6.5: 0.64 },
};

export function getRpePercentage(reps: number, rpe: number): number {
  const clampedReps = Math.min(Math.max(Math.round(reps), 1), 10);
  const clampedRpe = Math.min(Math.max(Math.round(rpe * 2) / 2, 6.5), 10);
  return RPE_TABLE[clampedReps][clampedRpe];
}

/**
 * Estimates 1RM using the RTS RPE chart for 1-10 reps, or Epley fallback for >10 reps.
 */
export function estimate1RM(weightKg: number, reps: number, rpe = 10): number {
  if (weightKg <= 0 || reps <= 0 || !Number.isFinite(weightKg) || !Number.isFinite(reps)) {
    return 0;
  }
  if (reps === 1 && rpe >= 10) return Number(weightKg.toFixed(1));
  if (reps <= 10 && rpe >= 6.5 && rpe <= 10) {
    const pct = getRpePercentage(reps, rpe);
    return Number((weightKg / pct).toFixed(1));
  }
  // Epley formula adjusted by RIR (10 - rpe)
  const effectiveReps = reps + Math.max(0, 10 - rpe);
  return Number((weightKg * (1 + effectiveReps / 30)).toFixed(1));
}

export function targetWeightForRpe(e1rmKg: number, reps: number, rpe: number, incrementKg = 2.5): number {
  if (e1rmKg <= 0) return 0;
  const pct = getRpePercentage(reps, rpe);
  return Number(roundToNearest(e1rmKg * pct, incrementKg).toFixed(2));
}

export interface SolveRepsResult {
  reps: number;
  exactReps: number;
  targetPct: number;
  outOfRange?: 'too_heavy' | 'too_light';
}

/**
 * Given Weight, RPE, and 1RM, solves for the target number of reps.
 */
export function solveRpeReps(weightKg: number, rpe: number, e1rmKg: number): SolveRepsResult {
  if (weightKg <= 0 || e1rmKg <= 0) {
    return { reps: 0, exactReps: 0, targetPct: 0 };
  }
  const targetPct = weightKg / e1rmKg;
  const clampedRpe = Math.min(Math.max(Math.round(rpe * 2) / 2, 6.5), 10);

  const pctAt1 = RPE_TABLE[1][clampedRpe];
  const pctAt10 = RPE_TABLE[10][clampedRpe];

  if (targetPct > pctAt1) {
    return { reps: 1, exactReps: 1, targetPct: Number((targetPct * 100).toFixed(1)), outOfRange: 'too_heavy' };
  }
  if (targetPct < pctAt10) {
    // Epley fallback for > 10 reps: targetPct = 1 / (1 + (reps + rir)/30)
    const rir = Math.max(0, 10 - clampedRpe);
    const estReps = Math.max(11, (1 / targetPct - 1) * 30 - rir);
    return {
      reps: Math.round(estReps),
      exactReps: Number(estReps.toFixed(1)),
      targetPct: Number((targetPct * 100).toFixed(1)),
      outOfRange: 'too_light',
    };
  }

  let bestReps = 1;
  let minDiff = Infinity;
  let exactReps = 1;

  for (let r = 1; r <= 10; r++) {
    const pct = RPE_TABLE[r][clampedRpe];
    const diff = Math.abs(pct - targetPct);
    if (diff < minDiff) {
      minDiff = diff;
      bestReps = r;
    }
    if (r < 10) {
      const nextPct = RPE_TABLE[r + 1][clampedRpe];
      if (targetPct <= pct && targetPct >= nextPct) {
        const ratio = (pct - targetPct) / (pct - nextPct);
        exactReps = r + ratio;
      }
    }
  }

  return {
    reps: bestReps,
    exactReps: Number(exactReps.toFixed(1)),
    targetPct: Number((targetPct * 100).toFixed(1)),
  };
}

export interface SolveRpeResult {
  rpe: number;
  targetPct: number;
  outOfRange?: 'too_heavy' | 'too_light';
}

/**
 * Given Weight, Reps, and 1RM, solves for the expected RPE (6.5 to 10.0 in 0.5 steps).
 */
export function solveRpeValue(weightKg: number, reps: number, e1rmKg: number): SolveRpeResult {
  if (weightKg <= 0 || reps <= 0 || e1rmKg <= 0) {
    return { rpe: 0, targetPct: 0 };
  }
  const targetPct = weightKg / e1rmKg;
  const clampedReps = Math.min(Math.max(Math.round(reps), 1), 10);
  const row = RPE_TABLE[clampedReps];

  if (targetPct > row[10]) {
    return { rpe: 10, targetPct: Number((targetPct * 100).toFixed(1)), outOfRange: 'too_heavy' };
  }
  if (targetPct < row[6.5]) {
    return { rpe: 6, targetPct: Number((targetPct * 100).toFixed(1)), outOfRange: 'too_light' };
  }

  const rpeSteps = [6.5, 7, 7.5, 8, 8.5, 9, 9.5, 10];
  let bestRpe = 8;
  let minDiff = Infinity;
  for (const rpe of rpeSteps) {
    const diff = Math.abs(row[rpe] - targetPct);
    if (diff < minDiff) {
      minDiff = diff;
      bestRpe = rpe;
    }
  }

  return {
    rpe: bestRpe,
    targetPct: Number((targetPct * 100).toFixed(1)),
  };
}

export interface WarmupSet {
  label: string;
  weightKg: number;
  reps: number;
  pctOfWorking: number;
}

export function generateWarmupSets(workingWeightKg: number, barWeightKg = 20): WarmupSet[] {
  if (workingWeightKg <= barWeightKg) {
    return [{ label: 'Empty Bar', weightKg: barWeightKg, reps: 8, pctOfWorking: 100 }];
  }

  const steps: Array<{ pct: number; reps: number; label: string }> = [
    { pct: 0, reps: 8, label: 'Empty Bar' },
    { pct: 0.45, reps: 5, label: 'Warm-up 1' },
    { pct: 0.65, reps: 3, label: 'Warm-up 2' },
    { pct: 0.8, reps: 2, label: 'Warm-up 3' },
    { pct: 0.9, reps: 1, label: 'Primer' },
  ];

  const results: WarmupSet[] = [];
  let lastWeight = 0;

  for (const step of steps) {
    const rawWeight = step.pct === 0 ? barWeightKg : roundToNearest(workingWeightKg * step.pct, 2.5);
    const weightKg = Math.max(barWeightKg, Math.min(rawWeight, workingWeightKg - 2.5));
    if (weightKg > lastWeight && weightKg < workingWeightKg) {
      results.push({
        label: step.label,
        weightKg,
        reps: step.reps,
        pctOfWorking: Math.round((weightKg / workingWeightKg) * 100),
      });
      lastWeight = weightKg;
    }
  }

  return results;
}
