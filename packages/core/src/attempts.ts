import { calculateDots, calculateIpfGlPoints, type Equipment, type Gender, roundToNearest } from './scoring.ts';

export type AttemptStrategy = 'conservative' | 'standard' | 'aggressive';

export interface LiftAttempts {
  openerKg: number;
  secondKg: number;
  thirdKg: number;
}

export interface MeetAttemptPlan {
  squat: LiftAttempts;
  bench: LiftAttempts;
  deadlift: LiftAttempts;
  openerTotalKg: number;
  secondTotalKg: number;
  thirdTotalKg: number;
  projectedGlPoints: number;
  projectedDots: number;
}

const STRATEGY_RATIOS: Record<AttemptStrategy, [number, number, number]> = {
  conservative: [0.9, 0.955, 1.0],
  standard: [0.915, 0.965, 1.015],
  aggressive: [0.925, 0.98, 1.035],
};

export function planLiftAttempts(estimatedMaxKg: number, strategy: AttemptStrategy = 'standard'): LiftAttempts {
  if (estimatedMaxKg <= 20) {
    return { openerKg: 20, secondKg: 22.5, thirdKg: 25 };
  }
  const [r1, r2, r3] = STRATEGY_RATIOS[strategy];
  const openerKg = Math.max(20, roundToNearest(estimatedMaxKg * r1, 2.5));
  const secondKg = Math.max(openerKg + 2.5, roundToNearest(estimatedMaxKg * r2, 2.5));
  const thirdKg = Math.max(secondKg + 2.5, roundToNearest(estimatedMaxKg * r3, 2.5));
  return { openerKg, secondKg, thirdKg };
}

export function planMeetAttempts(params: {
  squatMaxKg: number;
  benchMaxKg: number;
  deadliftMaxKg: number;
  bodyweightKg: number;
  gender: Gender;
  equipment?: Equipment;
  strategy?: AttemptStrategy;
}): MeetAttemptPlan {
  const strategy = params.strategy ?? 'standard';
  const squat = planLiftAttempts(params.squatMaxKg, strategy);
  const bench = planLiftAttempts(params.benchMaxKg, strategy);
  const deadlift = planLiftAttempts(params.deadliftMaxKg, strategy);

  const openerTotalKg = squat.openerKg + bench.openerKg + deadlift.openerKg;
  const secondTotalKg = squat.secondKg + bench.secondKg + deadlift.secondKg;
  const thirdTotalKg = squat.thirdKg + bench.thirdKg + deadlift.thirdKg;

  const projectedGlPoints = calculateIpfGlPoints(
    params.bodyweightKg,
    thirdTotalKg,
    params.gender,
    params.equipment ?? 'classic',
    'sbd',
  );
  const projectedDots = calculateDots(params.bodyweightKg, thirdTotalKg, params.gender);

  return {
    squat,
    bench,
    deadlift,
    openerTotalKg,
    secondTotalKg,
    thirdTotalKg,
    projectedGlPoints,
    projectedDots,
  };
}
