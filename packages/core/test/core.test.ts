import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateIpfGlPoints,
  calculateDots,
  calculatePlateLoad,
  estimate1RM,
  targetWeightForRpe,
  solveRpeReps,
  solveRpeValue,
  generateWarmupSets,
  planMeetAttempts,
  getIpfWeightClass,
  POWERLIFTING_PROGRAMS,
  generateProgramSchedule,
} from '../src/index.ts';

describe('IPF GL Points & DOTS', () => {
  it('calculates male classic SBD GL points accurately', () => {
    // 83kg lifter, 700kg total -> 96.90 GL points
    const gl = calculateIpfGlPoints(83, 700, 'male', 'classic', 'sbd');
    assert.ok(gl > 96.85 && gl < 96.95, `Expected ~96.90, got ${gl}`);
  });

  it('calculates female classic SBD GL points accurately', () => {
    // 57kg lifter, 420kg total -> ~99.26 GL points
    const gl = calculateIpfGlPoints(57, 420, 'female', 'classic', 'sbd');
    assert.ok(gl > 98.5 && gl < 100.5, `Expected ~99.3, got ${gl}`);
  });

  it('calculates DOTS accurately', () => {
    const dots = calculateDots(83, 700, 'male');
    assert.ok(dots > 470 && dots < 480, `Expected ~475, got ${dots}`);
  });

  it('assigns IPF weight class correctly', () => {
    assert.equal(getIpfWeightClass(73.8, 'male'), '74');
    assert.equal(getIpfWeightClass(125, 'male'), '120+');
    assert.equal(getIpfWeightClass(56.5, 'female'), '57');
  });
});

describe('IPF Calibrated Plate Loader', () => {
  it('loads 220kg with 20kg bar and no collars as 4x25kg per side', () => {
    const res = calculatePlateLoad(220, { barWeightKg: 20, includeCompetitionCollars: false });
    assert.equal(res.achievedWeightKg, 220);
    assert.equal(res.perSide.length, 1);
    assert.equal(res.perSide[0].plate.weightKg, 25);
    assert.equal(res.perSide[0].count, 4);
  });

  it('accounts for 5kg competition collars on 142.5kg', () => {
    // 142.5 - 20 (bar) - 5 (collars) = 117.5kg plates -> 58.75kg per side -> 2x25 + 5 + 2.5 + 1.25
    const res = calculatePlateLoad(142.5, { barWeightKg: 20, includeCompetitionCollars: true });
    assert.equal(res.achievedWeightKg, 142.5);
    assert.equal(res.remainderKg, 0);
    assert.deepEqual(
      res.perSide.map((p) => `${p.count}x${p.plate.weightKg}`),
      ['2x25', '1x5', '1x2.5', '1x1.25'],
    );
  });
});

describe('RPE, e1RM, Warm-ups & Attempt Planner', () => {
  it('estimates 1RM from 180kg x 5 @ RPE 8', () => {
    // 5 reps @ RPE 8 = 81.1% -> 180 / 0.811 = 221.9kg
    const e1rm = estimate1RM(180, 5, 8);
    assert.ok(e1rm > 221 && e1rm < 223, `Expected ~221.9, got ${e1rm}`);
  });

  it('solves reps given 180kg, RPE 7, and 230kg 1RM', () => {
    // 180 / 230 = 78.26% -> at RPE 7, 5 reps = 78.6%, 6 reps = 76.2% -> 5 reps
    const res = solveRpeReps(180, 7, 230);
    assert.equal(res.reps, 5);
    assert.ok(res.exactReps >= 5.0 && res.exactReps <= 5.3);
  });

  it('solves target weight given RPE 7, 8 reps, and 230kg 1RM', () => {
    // 8 reps @ RPE 7 = 70.7% -> 230 * 0.707 = 162.61 -> 162.5kg
    const w = targetWeightForRpe(230, 8, 7, 2.5);
    assert.equal(w, 162.5);
  });

  it('solves RPE given 180kg, 5 reps, and 230kg 1RM', () => {
    // 180 / 230 = 78.26% at 5 reps -> RPE 7
    const res = solveRpeValue(180, 5, 230);
    assert.equal(res.rpe, 7);
  });

  it('generates progressive warm-up sets', () => {
    const sets = generateWarmupSets(180, 20);
    assert.ok(sets.length >= 4);
    assert.equal(sets[0].weightKg, 20);
    assert.ok(sets[sets.length - 1].weightKg < 180);
  });

  it('plans meet attempts in strictly increasing 2.5kg increments', () => {
    const plan = planMeetAttempts({
      squatMaxKg: 220,
      benchMaxKg: 145,
      deadliftMaxKg: 255,
      bodyweightKg: 82.5,
      gender: 'male',
    });
    assert.ok(plan.squat.openerKg < plan.squat.secondKg && plan.squat.secondKg < plan.squat.thirdKg);
    assert.ok(plan.thirdTotalKg > plan.openerTotalKg);
    assert.ok(plan.projectedGlPoints > 80);
  });
});

describe('Classic Powerlifting Program Schedule Generator', () => {
  it('exposes 4 distinct classic powerlifting programs', () => {
    assert.equal(POWERLIFTING_PROGRAMS.length, 4);
  });

  it('generates Candito 6-week schedule with 24 sessions and progressive intensity', () => {
    const days = generateProgramSchedule({
      programId: 'candito-6w',
      squat1RmKg: 200,
      bench1RmKg: 120,
      deadlift1RmKg: 240,
      startDate: '2026-12-21',
      roundingKg: 2.5,
    });
    assert.equal(days.length, 24);
    assert.equal(days[0].date, '2026-12-21');
    const w1Sq = days[0].sets.find((s) => s.exerciseId === 'comp-squat')!.weightKg;
    const w5Sq = days.find((d) => d.week === 5 && d.dayIndex === 1)!.sets.find((s) => s.exerciseId === 'comp-squat')!.weightKg;
    assert.equal(w1Sq, 160);
    assert.equal(w5Sq, 195);
  });

  it('generates Wendler 5/3/1 4-week cycle using 90% TM', () => {
    const days = generateProgramSchedule({
      programId: 'wendler-531',
      squat1RmKg: 200,
      bench1RmKg: 120,
      deadlift1RmKg: 240,
      startDate: '2026-12-21',
      roundingKg: 2.5,
    });
    assert.equal(days.length, 16);
    // TM squat = 180kg, W1 top set 85% = 153 -> 152.5kg
    const w1Sets = days[0].sets.filter((s) => s.exerciseId === 'comp-squat');
    assert.equal(w1Sets[2].weightKg, 152.5);
  });

  it('generates Smolov Jr 3-week bench schedule with weekly +2.5kg progression', () => {
    const days = generateProgramSchedule({
      programId: 'smolov-jr-bench',
      squat1RmKg: 180,
      bench1RmKg: 100,
      deadlift1RmKg: 220,
      startDate: '2026-12-21',
      roundingKg: 2.5,
    });
    assert.equal(days.length, 12);
    const w1d1 = days[0].sets[0].weightKg; // 70kg
    const w3d1 = days[8].sets[0].weightKg; // 75kg
    assert.equal(w1d1, 70);
    assert.equal(w3d1, 75);
  });

  it('generates HKPA 4-week peaking schedule ending in meet day openers', () => {
    const days = generateProgramSchedule({
      programId: 'hkpa-peaking-4w',
      squat1RmKg: 200,
      bench1RmKg: 125,
      deadlift1RmKg: 250,
      startDate: '2026-12-21',
      roundingKg: 2.5,
    });
    assert.equal(days.length, 12);
    const meetDay = days[days.length - 1];
    assert.equal(meetDay.sets.length, 3);
    assert.equal(meetDay.sets[0].weightKg, 185);
  });
});

