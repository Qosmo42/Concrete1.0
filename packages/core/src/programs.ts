import { roundToNearest } from './scoring.ts';

export type PowerliftingProgramId =
  | 'candito-6w'
  | 'wendler-531'
  | 'smolov-jr-bench'
  | 'hkpa-peaking-4w';

export interface ProgramMeta {
  id: PowerliftingProgramId;
  nameZh: string;
  nameEn: string;
  badgeZh: string;
  badgeEn: string;
  weeks: number;
  daysPerWeek: number;
  focusZh: string;
  focusEn: string;
  descZh: string;
  descEn: string;
}

export const POWERLIFTING_PROGRAMS: ProgramMeta[] = [
  {
    id: 'candito-6w',
    nameZh: 'Candito 6 週三項力量週期',
    nameEn: 'Candito 6-Week Strength',
    badgeZh: '6 週 · 經典三項',
    badgeEn: '6 Wks · Classic SBD',
    weeks: 6,
    daysPerWeek: 4,
    focusZh: 'SBD 全面突破',
    focusEn: 'Full SBD Peak',
    descZh: '前 2 週肌肥大與容量累積，第 3–4 週高強度遞增，第 5 週 97.5% 測試，第 6 週減量重整。',
    descEn: 'Hypertrophy & volume in W1–2, heavy intensity in W3–4, 97.5% test in W5, deload in W6.',
  },
  {
    id: 'wendler-531',
    nameZh: '5/3/1 漸進力量週期（4 週）',
    nameEn: 'Wendler 5/3/1 (4-Week Cycle)',
    badgeZh: '4 週 · 新手/中階首選',
    badgeEn: '4 Wks · Progressive',
    weeks: 4,
    daysPerWeek: 4,
    focusZh: '穩定加磅＋AMRAP',
    focusEn: 'Steady TM Progression',
    descZh: '以 90% Training Max 計算：W1 5+、W2 3+、W3 5/3/1+ 頂組衝刺、W4 減量恢復，適合香港放工 1 小時操完。',
    descEn: 'Based on 90% Training Max: 5+ / 3+ / 5-3-1+ AMRAP top sets with a structured W4 deload.',
  },
  {
    id: 'smolov-jr-bench',
    nameZh: 'Smolov Jr. 3 週臥推突破',
    nameEn: 'Smolov Jr. 3-Week Bench',
    badgeZh: '3 週 · 臥推專項',
    badgeEn: '3 Wks · Bench Focus',
    weeks: 3,
    daysPerWeek: 4,
    focusZh: '高頻臥推突破平台',
    focusEn: 'High-Frequency Bench',
    descZh: '每週 4 日高頻臥推（6×6@70%、7×5@75%、8×4@80%、10×3@85%），每週遞增 +2.5kg，專治臥推卡關。',
    descEn: '4x/week high-frequency benching (6x6, 7x5, 8x4, 10x3) adding +2.5kg each week.',
  },
  {
    id: 'hkpa-peaking-4w',
    nameZh: '香港賽前 4 週 Peaking 減量衝刺',
    nameEn: 'HK Meet 4-Week Peaking',
    badgeZh: '4 週 · 賽前專用',
    badgeEn: '4 Wks · Meet Prep',
    weeks: 4,
    daysPerWeek: 3,
    focusZh: '開把模擬＋減量上台',
    focusEn: 'Opener Prep & Taper',
    descZh: '專為 HKWPA／本地賽前 4 週設計：W1 重三下、W2 重二下、W3 比賽開把模擬、W4 減量保持神經張力。',
    descEn: 'Meet prep taper: W1 heavy triples, W2 doubles, W3 opener singles, W4 crisp taper.',
  },
];

export interface GeneratedProgramSet {
  exerciseId: string;
  weightKg: number;
  reps: number;
  rpe: number;
  isWarmup: boolean;
  gear: string[];
  noteZh: string;
  noteEn: string;
}

export interface GeneratedProgramDay {
  date: string; // YYYY-MM-DD
  week: number;
  dayIndex: number;
  dayTitleZh: string;
  dayTitleEn: string;
  sets: GeneratedProgramSet[];
}

export interface GenerateProgramInput {
  programId: PowerliftingProgramId;
  squat1RmKg: number;
  bench1RmKg: number;
  deadlift1RmKg: number;
  startDate: string; // YYYY-MM-DD
  roundingKg?: number;
}

function addDaysToIsoDate(isoDate: string, deltaDays: number): string {
  const parts = isoDate.split('-').map(Number);
  const y = parts[0] || 2026;
  const m = (parts[1] || 1) - 1;
  const d = parts[2] || 1;
  const dt = new Date(Date.UTC(y, m, d + deltaDays));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

function calcLoad(maxKg: number, pct: number, roundingKg: number): number {
  const raw = Math.max(20, maxKg * pct);
  return Math.max(20, roundToNearest(raw, roundingKg));
}

function repeatSets(
  count: number,
  factory: (setIdx: number) => GeneratedProgramSet,
): GeneratedProgramSet[] {
  const out: GeneratedProgramSet[] = [];
  for (let i = 0; i < count; i++) out.push(factory(i));
  return out;
}

/**
 * Generates a full multi-week powerlifting schedule with concrete weights and dates,
 * ready to be inserted directly into the HKBarbell Training Calendar.
 */
export function generateProgramSchedule(input: GenerateProgramInput): GeneratedProgramDay[] {
  const {
    programId,
    squat1RmKg,
    bench1RmKg,
    deadlift1RmKg,
    startDate,
    roundingKg = 2.5,
  } = input;

  const sq = Math.max(40, squat1RmKg);
  const bp = Math.max(30, bench1RmKg);
  const dl = Math.max(50, deadlift1RmKg);

  const days: GeneratedProgramDay[] = [];

  if (programId === 'wendler-531') {
    const tmSq = sq * 0.9;
    const tmBp = bp * 0.9;
    const tmDl = dl * 0.9;

    const weekConfigs = [
      {
        week: 1,
        labelZh: '5+ 週',
        labelEn: '5+ Week',
        scheme: [
          { pct: 0.65, reps: 5, rpe: 6.5, amrap: false },
          { pct: 0.75, reps: 5, rpe: 7.5, amrap: false },
          { pct: 0.85, reps: 5, rpe: 8.5, amrap: true },
        ],
      },
      {
        week: 2,
        labelZh: '3+ 週',
        labelEn: '3+ Week',
        scheme: [
          { pct: 0.7, reps: 3, rpe: 7, amrap: false },
          { pct: 0.8, reps: 3, rpe: 8, amrap: false },
          { pct: 0.9, reps: 3, rpe: 9, amrap: true },
        ],
      },
      {
        week: 3,
        labelZh: '5/3/1+ 頂峰週',
        labelEn: '5/3/1+ Peak',
        scheme: [
          { pct: 0.75, reps: 5, rpe: 7.5, amrap: false },
          { pct: 0.85, reps: 3, rpe: 8.5, amrap: false },
          { pct: 0.95, reps: 1, rpe: 9.5, amrap: true },
        ],
      },
      {
        week: 4,
        labelZh: '減量恢復週',
        labelEn: 'Deload Week',
        scheme: [
          { pct: 0.4, reps: 5, rpe: 5.5, amrap: false },
          { pct: 0.5, reps: 5, rpe: 6, amrap: false },
          { pct: 0.6, reps: 5, rpe: 6.5, amrap: false },
        ],
      },
    ];

    for (const wc of weekConfigs) {
      const baseDay = (wc.week - 1) * 7;
      // Day 1 (Offset 0): Squat + RDL
      days.push({
        date: addDaysToIsoDate(startDate, baseDay + 0),
        week: wc.week,
        dayIndex: 1,
        dayTitleZh: `5/3/1 W${wc.week} 深蹲日（${wc.labelZh}）`,
        dayTitleEn: `5/3/1 W${wc.week} Squat (${wc.labelEn})`,
        sets: [
          ...wc.scheme.map((s) => ({
            exerciseId: 'comp-squat',
            weightKg: calcLoad(tmSq, s.pct, roundingKg),
            reps: s.reps,
            rpe: s.rpe,
            isWarmup: false,
            gear: ['belt', 'sleeves'],
            noteZh: `[課表 5/3/1 W${wc.week}] ${Math.round(s.pct * 100)}% TM${s.amrap ? ' (AMRAP 盡力多做)' : ''}`,
            noteEn: `[5/3/1 W${wc.week}] ${Math.round(s.pct * 100)}% TM${s.amrap ? ' (AMRAP+)' : ''}`,
          })),
          ...repeatSets(wc.week === 4 ? 2 : 3, () => ({
            exerciseId: 'comp-squat',
            weightKg: calcLoad(tmSq, wc.scheme[0].pct, roundingKg),
            reps: 5,
            rpe: 7,
            isWarmup: false,
            gear: ['belt'],
            noteZh: `[課表 5/3/1 W${wc.week}] FSL Back-off 補量`,
            noteEn: `[5/3/1 W${wc.week}] FSL Back-off`,
          })),
        ],
      });

      // Day 2 (Offset 1): Bench + Larsen
      days.push({
        date: addDaysToIsoDate(startDate, baseDay + 1),
        week: wc.week,
        dayIndex: 2,
        dayTitleZh: `5/3/1 W${wc.week} 臥推日（${wc.labelZh}）`,
        dayTitleEn: `5/3/1 W${wc.week} Bench (${wc.labelEn})`,
        sets: [
          ...wc.scheme.map((s) => ({
            exerciseId: 'comp-bench',
            weightKg: calcLoad(tmBp, s.pct, roundingKg),
            reps: s.reps,
            rpe: s.rpe,
            isWarmup: false,
            gear: ['pause'],
            noteZh: `[課表 5/3/1 W${wc.week}] ${Math.round(s.pct * 100)}% TM${s.amrap ? ' (AMRAP 盡力多做)' : ''}`,
            noteEn: `[5/3/1 W${wc.week}] ${Math.round(s.pct * 100)}% TM${s.amrap ? ' (AMRAP+)' : ''}`,
          })),
          ...repeatSets(wc.week === 4 ? 2 : 3, () => ({
            exerciseId: 'larsen-press',
            weightKg: calcLoad(tmBp, 0.65, roundingKg),
            reps: 6,
            rpe: 7.5,
            isWarmup: false,
            gear: [],
            noteZh: `[課表 5/3/1 W${wc.week}] 輔助穩定度`,
            noteEn: `[5/3/1 W${wc.week}] Bench accessory`,
          })),
        ],
      });

      // Day 3 (Offset 3): Deadlift + Pause Squat
      days.push({
        date: addDaysToIsoDate(startDate, baseDay + 3),
        week: wc.week,
        dayIndex: 3,
        dayTitleZh: `5/3/1 W${wc.week} 硬舉日（${wc.labelZh}）`,
        dayTitleEn: `5/3/1 W${wc.week} Deadlift (${wc.labelEn})`,
        sets: [
          ...wc.scheme.map((s) => ({
            exerciseId: 'comp-deadlift',
            weightKg: calcLoad(tmDl, s.pct, roundingKg),
            reps: s.reps,
            rpe: s.rpe,
            isWarmup: false,
            gear: ['belt'],
            noteZh: `[課表 5/3/1 W${wc.week}] ${Math.round(s.pct * 100)}% TM${s.amrap ? ' (AMRAP 盡力多做)' : ''}`,
            noteEn: `[5/3/1 W${wc.week}] ${Math.round(s.pct * 100)}% TM${s.amrap ? ' (AMRAP+)' : ''}`,
          })),
          ...repeatSets(wc.week === 4 ? 2 : 3, () => ({
            exerciseId: 'pause-squat',
            weightKg: calcLoad(tmSq, 0.65, roundingKg),
            reps: 4,
            rpe: 7,
            isWarmup: false,
            gear: ['sleeves'],
            noteZh: `[課表 5/3/1 W${wc.week}] 下肢技術補量`,
            noteEn: `[5/3/1 W${wc.week}] Technique volume`,
          })),
        ],
      });

      // Day 4 (Offset 4): Volume Bench + RDL
      days.push({
        date: addDaysToIsoDate(startDate, baseDay + 4),
        week: wc.week,
        dayIndex: 4,
        dayTitleZh: `5/3/1 W${wc.week} 臥推技術＋後鏈`,
        dayTitleEn: `5/3/1 W${wc.week} Bench Tech & Posterior`,
        sets: [
          ...repeatSets(wc.week === 4 ? 2 : 4, () => ({
            exerciseId: 'comp-bench',
            weightKg: calcLoad(tmBp, 0.72, roundingKg),
            reps: 5,
            rpe: 7.5,
            isWarmup: false,
            gear: ['pause'],
            noteZh: `[課表 5/3/1 W${wc.week}] 比賽停頓技術組`,
            noteEn: `[5/3/1 W${wc.week}] Comp pause technique`,
          })),
          ...repeatSets(wc.week === 4 ? 2 : 3, () => ({
            exerciseId: 'rdl',
            weightKg: calcLoad(tmDl, 0.58, roundingKg),
            reps: 8,
            rpe: 7.5,
            isWarmup: false,
            gear: ['straps'],
            noteZh: `[課表 5/3/1 W${wc.week}] 後鏈肌肥大`,
            noteEn: `[5/3/1 W${wc.week}] Posterior chain`,
          })),
        ],
      });
    }
    return days;
  }

  if (programId === 'smolov-jr-bench') {
    const dayTemplates = [
      { offset: 0, sets: 6, reps: 6, pct: 0.7, rpe: 7.5, labelZh: '6×6 容量日', labelEn: '6x6 Volume' },
      { offset: 2, sets: 7, reps: 5, pct: 0.75, rpe: 8, labelZh: '7×5 強度日', labelEn: '7x5 Moderate' },
      { offset: 4, sets: 8, reps: 4, pct: 0.8, rpe: 8.5, labelZh: '8×4 高強日', labelEn: '8x4 Heavy' },
      { offset: 5, sets: 10, reps: 3, pct: 0.85, rpe: 9, labelZh: '10×3 魔鬼日', labelEn: '10x3 Peak' },
    ];

    for (let week = 1; week <= 3; week++) {
      const addKg = (week - 1) * 2.5;
      const baseDay = (week - 1) * 7;
      dayTemplates.forEach((dt, idx) => {
        const w = Math.max(20, roundToNearest(bp * dt.pct + addKg, roundingKg));
        const daySets: GeneratedProgramSet[] = repeatSets(dt.sets, (setIdx) => ({
          exerciseId: 'comp-bench',
          weightKg: w,
          reps: dt.reps,
          rpe: Math.min(9.5, dt.rpe + (week - 1) * 0.25),
          isWarmup: false,
          gear: ['pause'],
          noteZh: `[課表 Smolov Jr W${week}] 第 ${setIdx + 1}/${dt.sets} 組 (${Math.round(dt.pct * 100)}%${addKg > 0 ? ` +${addKg}kg` : ''})`,
          noteEn: `[Smolov Jr W${week}] Set ${setIdx + 1}/${dt.sets} (${Math.round(dt.pct * 100)}%${addKg > 0 ? ` +${addKg}kg` : ''})`,
        }));

        // Pair light lower-body maintenance on Day 1 and Day 3 so S/D stay fresh
        if (idx === 0) {
          daySets.push(
            ...repeatSets(2, () => ({
              exerciseId: 'comp-squat',
              weightKg: calcLoad(sq, 0.72, roundingKg),
              reps: 5,
              rpe: 6.5,
              isWarmup: false,
              gear: ['belt'],
              noteZh: `[課表 Smolov Jr W${week}] 深蹲維持組（唔好操爆）`,
              noteEn: `[Smolov Jr W${week}] Squat maintenance`,
            })),
          );
        } else if (idx === 2) {
          daySets.push(
            ...repeatSets(2, () => ({
              exerciseId: 'comp-deadlift',
              weightKg: calcLoad(dl, 0.72, roundingKg),
              reps: 3,
              rpe: 6.5,
              isWarmup: false,
              gear: ['belt'],
              noteZh: `[課表 Smolov Jr W${week}] 硬舉維持組`,
              noteEn: `[Smolov Jr W${week}] Deadlift maintenance`,
            })),
          );
        }

        days.push({
          date: addDaysToIsoDate(startDate, baseDay + dt.offset),
          week,
          dayIndex: idx + 1,
          dayTitleZh: `Smolov Jr W${week} 臥推 ${dt.labelZh}`,
          dayTitleEn: `Smolov Jr W${week} Bench ${dt.labelEn}`,
          sets: daySets,
        });
      });
    }
    return days;
  }

  if (programId === 'hkpa-peaking-4w') {
    const weeks = [
      {
        week: 1,
        nameZh: 'W1 高強度重三下',
        nameEn: 'W1 Heavy Triples',
        sqPct: 0.85,
        sqReps: 3,
        sqSets: 3,
        bpPct: 0.85,
        bpReps: 3,
        bpSets: 4,
        dlPct: 0.85,
        dlReps: 3,
        dlSets: 2,
        rpe: 8,
      },
      {
        week: 2,
        nameZh: 'W2 衝刺重二下',
        nameEn: 'W2 Heavy Doubles',
        sqPct: 0.9,
        sqReps: 2,
        sqSets: 3,
        bpPct: 0.9,
        bpReps: 2,
        bpSets: 3,
        dlPct: 0.9,
        dlReps: 2,
        dlSets: 2,
        rpe: 8.5,
      },
      {
        week: 3,
        nameZh: 'W3 比賽開把模擬',
        nameEn: 'W3 Opener Singles',
        sqPct: 0.925,
        sqReps: 1,
        sqSets: 2,
        bpPct: 0.925,
        bpReps: 1,
        bpSets: 2,
        dlPct: 0.925,
        dlReps: 1,
        dlSets: 1,
        rpe: 8,
      },
      {
        week: 4,
        nameZh: 'W4 賽前減量 Taper',
        nameEn: 'W4 Meet Week Taper',
        sqPct: 0.8,
        sqReps: 2,
        sqSets: 2,
        bpPct: 0.82,
        bpReps: 2,
        bpSets: 2,
        dlPct: 0.78,
        dlReps: 1,
        dlSets: 2,
        rpe: 6.5,
      },
    ];

    for (const w of weeks) {
      const baseDay = (w.week - 1) * 7;
      // Mon: Squat + Comp Bench
      days.push({
        date: addDaysToIsoDate(startDate, baseDay + 0),
        week: w.week,
        dayIndex: 1,
        dayTitleZh: `賽前 Peaking ${w.nameZh} · 蹲推`,
        dayTitleEn: `Peaking ${w.nameEn} · Squat & Bench`,
        sets: [
          ...repeatSets(w.sqSets, () => ({
            exerciseId: 'comp-squat',
            weightKg: calcLoad(sq, w.sqPct, roundingKg),
            reps: w.sqReps,
            rpe: w.rpe,
            isWarmup: false,
            gear: ['belt', 'sleeves'],
            noteZh: `[課表 Peaking W${w.week}] 比賽口令深度 (${Math.round(w.sqPct * 100)}%)`,
            noteEn: `[Peaking W${w.week}] Comp depth (${Math.round(w.sqPct * 100)}%)`,
          })),
          ...repeatSets(w.bpSets, () => ({
            exerciseId: 'comp-bench',
            weightKg: calcLoad(bp, w.bpPct, roundingKg),
            reps: w.bpReps,
            rpe: w.rpe,
            isWarmup: false,
            gear: ['pause'],
            noteZh: `[課表 Peaking W${w.week}] 全程比賽停頓 (${Math.round(w.bpPct * 100)}%)`,
            noteEn: `[Peaking W${w.week}] Full comp pause (${Math.round(w.bpPct * 100)}%)`,
          })),
        ],
      });

      // Wed: Deadlift + Pause Bench
      days.push({
        date: addDaysToIsoDate(startDate, baseDay + 2),
        week: w.week,
        dayIndex: 2,
        dayTitleZh: `賽前 Peaking ${w.nameZh} · 硬舉`,
        dayTitleEn: `Peaking ${w.nameEn} · Deadlift`,
        sets: [
          ...repeatSets(w.dlSets, () => ({
            exerciseId: 'comp-deadlift',
            weightKg: calcLoad(dl, w.dlPct, roundingKg),
            reps: w.dlReps,
            rpe: w.rpe,
            isWarmup: false,
            gear: ['belt'],
            noteZh: `[課表 Peaking W${w.week}] 鎖定聽口令 (${Math.round(w.dlPct * 100)}%)`,
            noteEn: `[Peaking W${w.week}] Hold lockout (${Math.round(w.dlPct * 100)}%)`,
          })),
          ...repeatSets(2, () => ({
            exerciseId: 'comp-bench',
            weightKg: calcLoad(bp, Math.max(0.7, w.bpPct - 0.1), roundingKg),
            reps: 3,
            rpe: 6.5,
            isWarmup: false,
            gear: ['pause'],
            noteZh: `[課表 Peaking W${w.week}] 輕量速度組`,
            noteEn: `[Peaking W${w.week}] Speed pause bench`,
          })),
        ],
      });

      // Fri: SBD Tune-up (or Meet Simulation on W4 Sat)
      days.push({
        date: addDaysToIsoDate(startDate, baseDay + (w.week === 4 ? 5 : 4)),
        week: w.week,
        dayIndex: 3,
        dayTitleZh:
          w.week === 4 ? '🏆 比賽日（預祝九把全白燈！）' : `賽前 Peaking ${w.nameZh} · SBD 節奏`,
        dayTitleEn: w.week === 4 ? '🏆 Meet Day (9/9 White Lights!)' : `Peaking ${w.nameEn} · SBD Rhythm`,
        sets:
          w.week === 4
            ? [
                {
                  exerciseId: 'comp-squat',
                  weightKg: calcLoad(sq, 0.92, roundingKg),
                  reps: 1,
                  rpe: 8,
                  isWarmup: false,
                  gear: ['belt', 'sleeves'],
                  noteZh: '[課表 比賽日] 建議深蹲開把 (92%)',
                  noteEn: '[Meet Day] Suggested Squat Opener (92%)',
                },
                {
                  exerciseId: 'comp-bench',
                  weightKg: calcLoad(bp, 0.92, roundingKg),
                  reps: 1,
                  rpe: 8,
                  isWarmup: false,
                  gear: ['pause'],
                  noteZh: '[課表 比賽日] 建議臥推開把 (92%)',
                  noteEn: '[Meet Day] Suggested Bench Opener (92%)',
                },
                {
                  exerciseId: 'comp-deadlift',
                  weightKg: calcLoad(dl, 0.92, roundingKg),
                  reps: 1,
                  rpe: 8,
                  isWarmup: false,
                  gear: ['belt'],
                  noteZh: '[課表 比賽日] 建議硬舉開把 (92%)',
                  noteEn: '[Meet Day] Suggested Deadlift Opener (92%)',
                },
              ]
            : [
                ...repeatSets(2, () => ({
                  exerciseId: 'comp-squat',
                  weightKg: calcLoad(sq, Math.max(0.75, w.sqPct - 0.08), roundingKg),
                  reps: 2,
                  rpe: 7,
                  isWarmup: false,
                  gear: ['belt', 'sleeves'],
                  noteZh: `[課表 Peaking W${w.week}] 爆發力技術組`,
                  noteEn: `[Peaking W${w.week}] Crisp technique`,
                })),
                ...repeatSets(2, () => ({
                  exerciseId: 'comp-bench',
                  weightKg: calcLoad(bp, Math.max(0.78, w.bpPct - 0.05), roundingKg),
                  reps: 2,
                  rpe: 7.5,
                  isWarmup: false,
                  gear: ['pause'],
                  noteZh: `[課表 Peaking W${w.week}] 比賽停頓節奏`,
                  noteEn: `[Peaking W${w.week}] Pause tempo`,
                })),
              ],
      });
    }
    return days;
  }

  // Default: Candito 6-Week Strength Program
  const canditoWeeks = [
    {
      week: 1,
      titleZh: 'W1 肌肥大適應',
      titleEn: 'W1 Muscular Conditioning',
      sq: { sets: 4, reps: 6, pct: 0.8, rpe: 8 },
      dl: { sets: 2, reps: 6, pct: 0.8, rpe: 8 },
      bp: { sets: 3, reps: 8, pct: 0.725, rpe: 7.5 },
      bpHeavy: { sets: 3, reps: 6, pct: 0.775, rpe: 8 },
    },
    {
      week: 2,
      titleZh: 'W2 肌肥大＋高容量',
      titleEn: 'W2 Hypertrophy Volume',
      sq: { sets: 4, reps: 6, pct: 0.825, rpe: 8.5 },
      dl: { sets: 3, reps: 5, pct: 0.825, rpe: 8 },
      bp: { sets: 3, reps: 6, pct: 0.775, rpe: 8 },
      bpHeavy: { sets: 3, reps: 5, pct: 0.825, rpe: 8.5 },
    },
    {
      week: 3,
      titleZh: 'W3 線性力量衝刺',
      titleEn: 'W3 Linear Max OT',
      sq: { sets: 3, reps: 5, pct: 0.86, rpe: 8.5 },
      dl: { sets: 2, reps: 4, pct: 0.875, rpe: 8.5 },
      bp: { sets: 3, reps: 5, pct: 0.85, rpe: 8.5 },
      bpHeavy: { sets: 3, reps: 4, pct: 0.875, rpe: 8.5 },
    },
    {
      week: 4,
      titleZh: 'W4 高重量適應',
      titleEn: 'W4 Heavy Acclimation',
      sq: { sets: 3, reps: 3, pct: 0.9, rpe: 8.5 },
      dl: { sets: 2, reps: 2, pct: 0.925, rpe: 9 },
      bp: { sets: 3, reps: 3, pct: 0.9, rpe: 8.5 },
      bpHeavy: { sets: 2, reps: 2, pct: 0.925, rpe: 9 },
    },
    {
      week: 5,
      titleZh: 'W5 高強度測試週',
      titleEn: 'W5 High-Intensity Test',
      sq: { sets: 1, reps: 2, pct: 0.975, rpe: 9.5 },
      dl: { sets: 1, reps: 2, pct: 0.975, rpe: 9.5 },
      bp: { sets: 1, reps: 2, pct: 0.975, rpe: 9.5 },
      bpHeavy: { sets: 2, reps: 3, pct: 0.85, rpe: 8 },
    },
    {
      week: 6,
      titleZh: 'W6 減量恢復 / 準備新週期',
      titleEn: 'W6 Deload & Reset',
      sq: { sets: 3, reps: 4, pct: 0.7, rpe: 6 },
      dl: { sets: 2, reps: 3, pct: 0.7, rpe: 6 },
      bp: { sets: 3, reps: 4, pct: 0.7, rpe: 6 },
      bpHeavy: { sets: 2, reps: 4, pct: 0.7, rpe: 6 },
    },
  ];

  for (const cw of canditoWeeks) {
    const baseDay = (cw.week - 1) * 7;
    // Mon: Lower Heavy (Squat + Deadlift)
    days.push({
      date: addDaysToIsoDate(startDate, baseDay + 0),
      week: cw.week,
      dayIndex: 1,
      dayTitleZh: `Candito ${cw.titleZh} · 下肢主日`,
      dayTitleEn: `Candito ${cw.titleEn} · Lower A`,
      sets: [
        ...repeatSets(cw.sq.sets, () => ({
          exerciseId: 'comp-squat',
          weightKg: calcLoad(sq, cw.sq.pct, roundingKg),
          reps: cw.sq.reps,
          rpe: cw.sq.rpe,
          isWarmup: false,
          gear: ['belt', 'sleeves'],
          noteZh: `[課表 Candito W${cw.week}] ${Math.round(cw.sq.pct * 100)}% 1RM`,
          noteEn: `[Candito W${cw.week}] ${Math.round(cw.sq.pct * 100)}% 1RM`,
        })),
        ...repeatSets(cw.dl.sets, () => ({
          exerciseId: 'comp-deadlift',
          weightKg: calcLoad(dl, cw.dl.pct, roundingKg),
          reps: cw.dl.reps,
          rpe: cw.dl.rpe,
          isWarmup: false,
          gear: ['belt'],
          noteZh: `[課表 Candito W${cw.week}] ${Math.round(cw.dl.pct * 100)}% 1RM`,
          noteEn: `[Candito W${cw.week}] ${Math.round(cw.dl.pct * 100)}% 1RM`,
        })),
      ],
    });

    // Tue: Upper A (Bench)
    days.push({
      date: addDaysToIsoDate(startDate, baseDay + 1),
      week: cw.week,
      dayIndex: 2,
      dayTitleZh: `Candito ${cw.titleZh} · 上肢臥推 A`,
      dayTitleEn: `Candito ${cw.titleEn} · Upper A`,
      sets: [
        ...repeatSets(cw.bp.sets, () => ({
          exerciseId: 'comp-bench',
          weightKg: calcLoad(bp, cw.bp.pct, roundingKg),
          reps: cw.bp.reps,
          rpe: cw.bp.rpe,
          isWarmup: false,
          gear: ['pause'],
          noteZh: `[課表 Candito W${cw.week}] ${Math.round(cw.bp.pct * 100)}% 1RM`,
          noteEn: `[Candito W${cw.week}] ${Math.round(cw.bp.pct * 100)}% 1RM`,
        })),
        ...repeatSets(cw.week >= 5 ? 2 : 3, () => ({
          exerciseId: 'larsen-press',
          weightKg: calcLoad(bp, 0.68, roundingKg),
          reps: 6,
          rpe: 7.5,
          isWarmup: false,
          gear: [],
          noteZh: `[課表 Candito W${cw.week}] 臥推輔助`,
          noteEn: `[Candito W${cw.week}] Bench accessory`,
        })),
      ],
    });

    // Thu: Lower B (Pause Squat + Deficit DL / RDL)
    days.push({
      date: addDaysToIsoDate(startDate, baseDay + 3),
      week: cw.week,
      dayIndex: 3,
      dayTitleZh: `Candito ${cw.titleZh} · 下肢變式 B`,
      dayTitleEn: `Candito ${cw.titleEn} · Lower B`,
      sets: [
        ...repeatSets(cw.week >= 5 ? 2 : 3, () => ({
          exerciseId: 'pause-squat',
          weightKg: calcLoad(sq, Math.min(0.84, cw.sq.pct - 0.06), roundingKg),
          reps: cw.week >= 4 ? 3 : 4,
          rpe: 7.5,
          isWarmup: false,
          gear: ['belt', 'sleeves'],
          noteZh: `[課表 Candito W${cw.week}] 底部控制停頓蹲`,
          noteEn: `[Candito W${cw.week}] Pause squat control`,
        })),
        ...repeatSets(cw.week >= 5 ? 2 : 3, () => ({
          exerciseId: cw.week <= 2 ? 'rdl' : 'deficit-deadlift',
          weightKg: calcLoad(dl, cw.week <= 2 ? 0.65 : 0.78, roundingKg),
          reps: cw.week <= 2 ? 8 : 4,
          rpe: 7.5,
          isWarmup: false,
          gear: ['belt'],
          noteZh: `[課表 Candito W${cw.week}] 硬舉弱點強化`,
          noteEn: `[Candito W${cw.week}] Deadlift variation`,
        })),
      ],
    });

    // Fri: Upper B (Heavy Comp Bench)
    days.push({
      date: addDaysToIsoDate(startDate, baseDay + 4),
      week: cw.week,
      dayIndex: 4,
      dayTitleZh: `Candito ${cw.titleZh} · 上肢主推 B`,
      dayTitleEn: `Candito ${cw.titleEn} · Upper B`,
      sets: repeatSets(cw.bpHeavy.sets, () => ({
        exerciseId: 'comp-bench',
        weightKg: calcLoad(bp, cw.bpHeavy.pct, roundingKg),
        reps: cw.bpHeavy.reps,
        rpe: cw.bpHeavy.rpe,
        isWarmup: false,
        gear: ['pause'],
        noteZh: `[課表 Candito W${cw.week}] 比賽停頓主組 (${Math.round(cw.bpHeavy.pct * 100)}%)`,
        noteEn: `[Candito W${cw.week}] Heavy comp pause (${Math.round(cw.bpHeavy.pct * 100)}%)`,
      })),
    });
  }

  return days;
}
