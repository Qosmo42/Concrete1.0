'use client';

import React, { useState } from 'react';
import {
  calculateDots,
  calculateIpfGlPoints,
  calculatePlateLoad,
  estimate1RM,
  generateWarmupSets,
  getIpfWeightClass,
  kgToLb,
  planMeetAttempts,
  solveRpeReps,
  solveRpeValue,
  targetWeightForRpe,
  type AttemptStrategy,
  type Equipment,
  type EventType,
  type Gender,
  type WeightUnit,
} from '@hkbarbell/core';
import { DICTIONARY, type Locale } from '@hkbarbell/i18n';

interface Props {
  locale: Locale;
  unit: WeightUnit;
  syncedSbd?: { squat: number; bench: number; deadlift: number };
}

type ToolSubTab = 'scoring' | 'plates' | 'attempts' | 'rpe';

export default function CalculatorsModule({ locale, unit, syncedSbd }: Props) {
  const t = DICTIONARY[locale];
  const [subTab, setSubTab] = useState<ToolSubTab>('plates');

  // Scoring state
  const [gender, setGender] = useState<Gender>('male');
  const [equipment, setEquipment] = useState<Equipment>('classic');
  const [eventType, setEventType] = useState<EventType>('sbd');
  const [bodyweightKg, setBodyweightKg] = useState<number>(82.5);
  const [totalKg, setTotalKg] = useState<number>(620);

  // Plate loader state
  const [targetBarKg, setTargetBarKg] = useState<number>(220);
  const [barWeightKg, setBarWeightKg] = useState<number>(20);
  const [includeCollars, setIncludeCollars] = useState<boolean>(true);
  const [allowFractional, setAllowFractional] = useState<boolean>(false);

  // Attempt planner state
  const [sqMax, setSqMax] = useState<number>(215);
  const [bpMax, setBpMax] = useState<number>(140);
  const [dlMax, setDlMax] = useState<number>(255);
  const [strategy, setStrategy] = useState<AttemptStrategy>('standard');

  // RPE & Warmup state (4-way solver: e1rm | weight | reps | rpe)
  const [rpeSolveMode, setRpeSolveMode] = useState<'e1rm' | 'weight' | 'reps' | 'rpe'>('e1rm');
  const [rpeWeight, setRpeWeight] = useState<number>(180);
  const [rpeReps, setRpeReps] = useState<number>(5);
  const [rpeVal, setRpeVal] = useState<number>(7);
  const [rpe1rm, setRpe1rm] = useState<number>(230);
  const [warmupWorkingKg, setWarmupWorkingKg] = useState<number>(180);

  const fmt = (kg: number) =>
    unit === 'kg' ? `${Number(kg.toFixed(2))} kg` : `${Number(kgToLb(kg).toFixed(1))} lb`;

  const glPoints = calculateIpfGlPoints(bodyweightKg, totalKg, gender, equipment, eventType);
  const dotsScore = calculateDots(bodyweightKg, totalKg, gender);
  const weightClass = getIpfWeightClass(bodyweightKg, gender);

  const plateLoad = calculatePlateLoad(targetBarKg, {
    barWeightKg,
    includeCompetitionCollars: includeCollars,
    allowFractional,
  });

  const meetPlan = planMeetAttempts({
    squatMaxKg: sqMax,
    benchMaxKg: bpMax,
    deadliftMaxKg: dlMax,
    bodyweightKg,
    gender,
    equipment,
    strategy,
  });

  const calcE1rm = estimate1RM(rpeWeight, rpeReps, rpeVal);
  const warmupSets = generateWarmupSets(warmupWorkingKg, barWeightKg);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-white">{t.tools.title}</h1>
        <p className="mt-1 text-sm text-[#9aa3b2]">{t.tools.subtitle}</p>
      </div>

      {/* Sub-tab Pills */}
      <div className="flex flex-wrap gap-2">
        {(['plates', 'scoring', 'attempts', 'rpe'] as ToolSubTab[]).map((tab) => (
          <button
            key={tab}
            type="button"
            id={`tool-tab-${tab}`}
            onClick={() => setSubTab(tab)}
            className={`rounded-lg px-4 py-2 text-sm font-semibold transition ${
              subTab === tab
                ? 'bg-red-600 text-white'
                : 'bg-[#171b22] text-[#9aa3b2] hover:bg-[#232833] hover:text-white'
            }`}
          >
            {t.tools.tabs[tab]}
          </button>
        ))}
      </div>

      {/* TAB 1: IPF CALIBRATED PLATE LOADER */}
      {subTab === 'plates' && (
        <div className="surface-card space-y-6 rounded-xl p-5">
          <div className="grid gap-4 md:grid-cols-12">
            <div className="space-y-4 md:col-span-6">
              <label htmlFor="plate-target-input" className="block text-xs font-medium text-[#9aa3b2]">
                {t.tools.targetWeight} (KG)
              </label>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setTargetBarKg((w) => Math.max(barWeightKg, w - 10))}
                  className="btn-secondary font-mono-num rounded-lg px-3 py-2.5 text-xs font-bold"
                >
                  -10
                </button>
                <button
                  type="button"
                  onClick={() => setTargetBarKg((w) => Math.max(barWeightKg, w - 2.5))}
                  className="btn-secondary font-mono-num rounded-lg px-3 py-2.5 text-xs font-bold"
                >
                  -2.5
                </button>
                <input
                  id="plate-target-input"
                  type="number"
                  step="2.5"
                  min="20"
                  value={targetBarKg}
                  onChange={(e) => setTargetBarKg(Number(e.target.value))}
                  className="input-iron font-mono-num w-full rounded-lg px-3 py-2.5 text-center text-xl font-bold"
                />
                <button
                  type="button"
                  onClick={() => setTargetBarKg((w) => w + 2.5)}
                  className="btn-secondary font-mono-num rounded-lg px-3 py-2.5 text-xs font-bold"
                >
                  +2.5
                </button>
                <button
                  type="button"
                  onClick={() => setTargetBarKg((w) => w + 10)}
                  className="btn-secondary font-mono-num rounded-lg px-3 py-2.5 text-xs font-bold"
                >
                  +10
                </button>
              </div>
              <div className="font-mono-num text-xs text-[#9aa3b2]">
                ≈ {kgToLb(plateLoad.achievedWeightKg).toFixed(1)} lb
              </div>
            </div>

            <div className="flex flex-col justify-center gap-3 md:col-span-6">
              <div className="flex items-center gap-2">
                <span className="text-xs text-[#9aa3b2]">{t.tools.barWeight}:</span>
                {[20, 15].map((bw) => (
                  <button
                    key={bw}
                    type="button"
                    onClick={() => setBarWeightKg(bw)}
                    className={`font-mono-num rounded-md px-3 py-1.5 text-xs font-semibold ${
                      barWeightKg === bw ? 'bg-white text-black' : 'btn-secondary'
                    }`}
                  >
                    {bw} kg
                  </button>
                ))}
              </div>
              <label className="flex cursor-pointer items-center gap-2.5 text-sm text-[#d4dae4]">
                <input
                  type="checkbox"
                  checked={includeCollars}
                  onChange={(e) => setIncludeCollars(e.target.checked)}
                  className="h-4 w-4 accent-red-600"
                />
                {t.tools.collars}
              </label>
              <label className="flex cursor-pointer items-center gap-2.5 text-sm text-[#d4dae4]">
                <input
                  type="checkbox"
                  checked={allowFractional}
                  onChange={(e) => setAllowFractional(e.target.checked)}
                  className="h-4 w-4 accent-red-600"
                />
                {t.tools.fractional}
              </label>
            </div>
          </div>

          {/* Visual Barbell Diagram (Right Sleeve) */}
          <div className="surface-inset overflow-x-auto rounded-xl p-6">
            <div className="mb-3 flex items-center justify-between text-xs text-[#9aa3b2]">
              <span>{t.tools.perSide}</span>
              <span className="font-mono-num text-white">
                {t.tools.achieved}: <strong>{plateLoad.achievedWeightKg} kg</strong>
                {plateLoad.remainderKg !== 0 && (
                  <span className="ml-2 text-yellow-400">
                    ({plateLoad.remainderKg > 0 ? `+${plateLoad.remainderKg}` : plateLoad.remainderKg} kg)
                  </span>
                )}
              </span>
            </div>

            <div className="flex min-h-[168px] items-center justify-center">
              {/* Bar Shaft */}
              <div className="h-3.5 w-20 rounded-l bg-gradient-to-b from-zinc-400 to-zinc-600 sm:w-28" />
              {/* Inner Sleeve Collar */}
              <div className="h-10 w-3 rounded-sm bg-gradient-to-b from-zinc-300 to-zinc-500" />
              {/* Loaded Plates */}
              <div className="flex items-center gap-[3px] px-[2px]">
                {plateLoad.perSideFlat.map((plate, i) => {
                  const heightPx = Math.round(plate.diameterRatio * 144);
                  return (
                    <div
                      key={`${plate.weightKg}-${i}`}
                      style={{
                        backgroundColor: plate.colorHex,
                        color: plate.textColorHex,
                        height: `${heightPx}px`,
                        width: `${plate.thicknessPx}px`,
                      }}
                      className="font-mono-num flex items-center justify-center rounded-[3px] border border-black/30 text-[10px] font-bold shadow-md"
                      title={`${plate.weightKg} kg`}
                    >
                      <span className="-rotate-90 whitespace-nowrap">{plate.label}</span>
                    </div>
                  );
                })}
                {includeCollars && (
                  <div
                    className="font-mono-num flex h-12 w-5 items-center justify-center rounded-[3px] border border-zinc-400/50 bg-zinc-700 text-[9px] font-bold text-white"
                    title="2.5kg Competition Collar"
                  >
                    <span className="-rotate-90">2.5</span>
                  </div>
                )}
              </div>
              {/* Outer Bar Sleeve */}
              <div className="h-5 w-16 rounded-r bg-gradient-to-b from-zinc-400 to-zinc-600 sm:w-24" />
            </div>

            {/* Plate Summary Pills */}
            <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
              {plateLoad.perSide.length === 0 ? (
                <span className="text-xs text-[#6b7485]">
                  {locale === 'zh-HK' ? '空槓（未掛槓片）' : 'Empty bar (no plates)'}
                </span>
              ) : (
                plateLoad.perSide.map(({ plate, count }) => (
                  <span
                    key={plate.weightKg}
                    className="font-mono-num inline-flex items-center gap-1.5 rounded-md border border-white/10 bg-[#171b22] px-2.5 py-1 text-xs font-semibold text-white"
                  >
                    <span
                      className="h-2.5 w-2.5 rounded-full"
                      style={{ backgroundColor: plate.colorHex }}
                    />
                    {plate.label}kg × {count}
                  </span>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: IPF GL & DOTS */}
      {subTab === 'scoring' && (
        <div className="surface-card space-y-5 rounded-xl p-5">
          <div className="flex flex-wrap gap-2">
            {(['male', 'female'] as Gender[]).map((g) => (
              <button
                key={g}
                type="button"
                onClick={() => setGender(g)}
                className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold ${
                  gender === g ? 'bg-white text-black' : 'btn-secondary'
                }`}
              >
                {t.common[g]}
              </button>
            ))}
            {(['classic', 'equipped'] as Equipment[]).map((eq) => (
              <button
                key={eq}
                type="button"
                onClick={() => setEquipment(eq)}
                className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold ${
                  equipment === eq ? 'bg-white text-black' : 'btn-secondary'
                }`}
              >
                {t.common[eq]}
              </button>
            ))}
            {(['sbd', 'bench'] as EventType[]).map((ev) => (
              <button
                key={ev}
                type="button"
                onClick={() => setEventType(ev)}
                className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold ${
                  eventType === ev ? 'bg-white text-black' : 'btn-secondary'
                }`}
              >
                {ev === 'sbd' ? t.common.sbd : t.common.benchOnly}
              </button>
            ))}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="bw-input" className="mb-1.5 block text-xs font-medium text-[#9aa3b2]">
                {t.common.bodyweight} (KG)
              </label>
              <input
                id="bw-input"
                type="number"
                step="0.1"
                value={bodyweightKg}
                onChange={(e) => setBodyweightKg(Number(e.target.value))}
                className="input-iron font-mono-num w-full rounded-lg px-3 py-2.5 text-lg font-bold"
              />
            </div>
            <div>
              <label htmlFor="total-input" className="mb-1.5 block text-xs font-medium text-[#9aa3b2]">
                {eventType === 'sbd' ? t.common.total : t.common.bench} (KG)
              </label>
              <input
                id="total-input"
                type="number"
                step="2.5"
                value={totalKg}
                onChange={(e) => setTotalKg(Number(e.target.value))}
                className="input-iron font-mono-num w-full rounded-lg px-3 py-2.5 text-lg font-bold"
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div className="surface-inset rounded-xl p-4">
              <div className="text-xs text-[#9aa3b2]">{t.tools.glPoints}</div>
              <div className="font-mono-num mt-1 text-3xl font-bold text-red-500">{glPoints.toFixed(2)}</div>
            </div>
            <div className="surface-inset rounded-xl p-4">
              <div className="text-xs text-[#9aa3b2]">{t.tools.dotsScore}</div>
              <div className="font-mono-num mt-1 text-3xl font-bold text-blue-400">{dotsScore.toFixed(2)}</div>
            </div>
            <div className="surface-inset rounded-xl p-4">
              <div className="text-xs text-[#9aa3b2]">{t.tools.weightClass}</div>
              <div className="font-mono-num mt-1 text-3xl font-bold text-white">{weightClass} kg</div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: ATTEMPT SELECTION PLANNER */}
      {subTab === 'attempts' && (
        <div className="surface-card space-y-5 rounded-xl p-5">
          {syncedSbd && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-blue-500/20 bg-blue-500/10 px-3 py-2 text-xs">
              <span className="text-blue-200">
                {locale === 'zh-HK'
                  ? `訓練日誌最新最佳 e1RM：深蹲 ${syncedSbd.squat} / 臥推 ${syncedSbd.bench} / 硬舉 ${syncedSbd.deadlift} kg`
                  : `Training Log Best e1RM: SQ ${syncedSbd.squat} / BP ${syncedSbd.bench} / DL ${syncedSbd.deadlift} kg`}
              </span>
              <button
                type="button"
                onClick={() => {
                  setSqMax(syncedSbd.squat);
                  setBpMax(syncedSbd.bench);
                  setDlMax(syncedSbd.deadlift);
                }}
                className="rounded-md bg-blue-600 px-2.5 py-1 font-semibold text-white hover:bg-blue-500"
              >
                {locale === 'zh-HK' ? '一鍵同步' : 'Sync SBD'}
              </button>
            </div>
          )}
          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs text-[#9aa3b2]">{t.common.squat} Max (KG)</label>
              <input
                type="number"
                step="2.5"
                value={sqMax}
                onChange={(e) => setSqMax(Number(e.target.value))}
                className="input-iron font-mono-num w-full rounded-lg px-3 py-2 text-base font-bold"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-[#9aa3b2]">{t.common.bench} Max (KG)</label>
              <input
                type="number"
                step="2.5"
                value={bpMax}
                onChange={(e) => setBpMax(Number(e.target.value))}
                className="input-iron font-mono-num w-full rounded-lg px-3 py-2 text-base font-bold"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-[#9aa3b2]">{t.common.deadlift} Max (KG)</label>
              <input
                type="number"
                step="2.5"
                value={dlMax}
                onChange={(e) => setDlMax(Number(e.target.value))}
                className="input-iron font-mono-num w-full rounded-lg px-3 py-2 text-base font-bold"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-[#9aa3b2]">{t.tools.strategy}:</span>
            {(['conservative', 'standard', 'aggressive'] as AttemptStrategy[]).map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setStrategy(s)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                  strategy === s ? 'bg-white text-black' : 'btn-secondary'
                }`}
              >
                {t.tools[s]}
              </button>
            ))}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-white/10 text-xs text-[#9aa3b2]">
                  <th className="py-2.5 pr-4">{t.train.exercise}</th>
                  <th className="py-2.5 px-3">{t.tools.opener}</th>
                  <th className="py-2.5 px-3">{t.tools.second}</th>
                  <th className="py-2.5 pl-3 text-red-400">{t.tools.third}</th>
                </tr>
              </thead>
              <tbody className="font-mono-num divide-y divide-white/5">
                {[
                  { label: t.common.squat, data: meetPlan.squat },
                  { label: t.common.bench, data: meetPlan.bench },
                  { label: t.common.deadlift, data: meetPlan.deadlift },
                ].map((row) => (
                  <tr key={row.label}>
                    <td className="py-3 pr-4 font-sans font-semibold text-white">{row.label}</td>
                    <td className="py-3 px-3 text-[#d4dae4]">{fmt(row.data.openerKg)}</td>
                    <td className="py-3 px-3 text-white">{fmt(row.data.secondKg)}</td>
                    <td className="py-3 pl-3 font-bold text-red-400">{fmt(row.data.thirdKg)}</td>
                  </tr>
                ))}
                <tr className="bg-white/[0.02] font-bold">
                  <td className="py-3 pr-4 font-sans text-white">{t.common.total}</td>
                  <td className="py-3 px-3 text-[#d4dae4]">{fmt(meetPlan.openerTotalKg)}</td>
                  <td className="py-3 px-3 text-white">{fmt(meetPlan.secondTotalKg)}</td>
                  <td className="py-3 pl-3 text-red-500">{fmt(meetPlan.thirdTotalKg)}</td>
                </tr>
              </tbody>
            </table>
          </div>

          <div className="flex flex-wrap gap-4 text-xs text-[#9aa3b2]">
            <span>
              {t.tools.glPoints} ({bodyweightKg}kg):{' '}
              <strong className="font-mono-num text-white">{meetPlan.projectedGlPoints}</strong>
            </span>
            <span>
              {t.tools.dotsScore}: <strong className="font-mono-num text-white">{meetPlan.projectedDots}</strong>
            </span>
          </div>
        </div>
      )}

      {/* TAB 4: 4-WAY RPE SOLVER & WARM-UP GENERATOR */}
      {subTab === 'rpe' && (
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="surface-card space-y-4 rounded-xl p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-white">
                {locale === 'zh-HK' ? 'RPE 四向反推計算器' : '4-Way RPE Solver'}
              </h2>
              <span className="text-xs text-[#9aa3b2]">
                {locale === 'zh-HK' ? '選擇要計算的項目' : 'Solve for:'}
              </span>
            </div>

            {/* Mode Selector */}
            <div className="grid grid-cols-4 gap-1.5">
              {(
                [
                  { id: 'e1rm', zh: '求 1RM', en: '1RM' },
                  { id: 'weight', zh: '求重量', en: 'Weight' },
                  { id: 'reps', zh: '求次數', en: 'Reps' },
                  { id: 'rpe', zh: '求 RPE', en: 'RPE' },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setRpeSolveMode(m.id)}
                  className={`rounded-lg py-2 text-xs font-bold transition ${
                    rpeSolveMode === m.id ? 'bg-red-600 text-white' : 'btn-secondary'
                  }`}
                >
                  {locale === 'zh-HK' ? m.zh : m.en}
                </button>
              ))}
            </div>

            {/* Inputs for the 3 known variables */}
            <div className="grid grid-cols-3 gap-2.5">
              {rpeSolveMode !== 'weight' && (
                <div>
                  <label className="mb-1 block text-xs text-[#9aa3b2]">{t.common.weight} (KG)</label>
                  <input
                    type="number"
                    step="2.5"
                    value={rpeWeight}
                    onChange={(e) => setRpeWeight(Number(e.target.value))}
                    className="input-iron font-mono-num w-full rounded-lg px-2.5 py-2 text-center font-bold"
                  />
                </div>
              )}
              {rpeSolveMode !== 'reps' && (
                <div>
                  <label className="mb-1 block text-xs text-[#9aa3b2]">{t.common.reps}</label>
                  <input
                    type="number"
                    min="1"
                    max="15"
                    value={rpeReps}
                    onChange={(e) => setRpeReps(Number(e.target.value))}
                    className="input-iron font-mono-num w-full rounded-lg px-2.5 py-2 text-center font-bold"
                  />
                </div>
              )}
              {rpeSolveMode !== 'rpe' && (
                <div>
                  <label className="mb-1 block text-xs text-[#9aa3b2]">{t.common.rpe}</label>
                  <select
                    value={rpeVal}
                    onChange={(e) => setRpeVal(Number(e.target.value))}
                    className="input-iron font-mono-num w-full rounded-lg px-2.5 py-2 text-center font-bold"
                  >
                    {[6.5, 7, 7.5, 8, 8.5, 9, 9.5, 10].map((v) => (
                      <option key={v} value={v} className="bg-[#15181e]">
                        {v}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              {rpeSolveMode !== 'e1rm' && (
                <div>
                  <label className="mb-1 block text-xs text-[#9aa3b2]">1RM (KG)</label>
                  <input
                    type="number"
                    step="2.5"
                    value={rpe1rm}
                    onChange={(e) => setRpe1rm(Number(e.target.value))}
                    className="input-iron font-mono-num w-full rounded-lg px-2.5 py-2 text-center font-bold"
                  />
                </div>
              )}
            </div>

            {/* Solved Output Box */}
            {(() => {
              const solvedWeight = targetWeightForRpe(rpe1rm, rpeReps, rpeVal, 2.5);
              const solvedReps = solveRpeReps(rpeWeight, rpeVal, rpe1rm);
              const solvedRpe = solveRpeValue(rpeWeight, rpeReps, rpe1rm);
              const ref1rm = rpeSolveMode === 'e1rm' ? calcE1rm : rpe1rm;

              return (
                <div className="surface-inset rounded-xl p-4">
                  {rpeSolveMode === 'e1rm' && (
                    <>
                      <div className="text-xs text-[#9aa3b2]">{t.common.e1rm}</div>
                      <div className="font-mono-num mt-1 text-3xl font-bold text-red-500">{fmt(calcE1rm)}</div>
                    </>
                  )}
                  {rpeSolveMode === 'weight' && (
                    <>
                      <div className="text-xs text-[#9aa3b2]">
                        {locale === 'zh-HK'
                          ? `建議目標重量（${rpeReps} 次 @ RPE ${rpeVal}）`
                          : `Target Weight (${rpeReps} reps @ RPE ${rpeVal})`}
                      </div>
                      <div className="font-mono-num mt-1 text-3xl font-bold text-red-500">{fmt(solvedWeight)}</div>
                    </>
                  )}
                  {rpeSolveMode === 'reps' && (
                    <>
                      <div className="text-xs text-[#9aa3b2]">
                        {locale === 'zh-HK'
                          ? `預估可完成次數（${rpeWeight}kg / 1RM ${rpe1rm}kg = ${solvedReps.targetPct}%）`
                          : `Target Reps (${solvedReps.targetPct}% of 1RM)`}
                      </div>
                      <div className="font-mono-num mt-1 flex items-baseline gap-2">
                        <span className="text-3xl font-bold text-red-500">
                          {solvedReps.reps} {locale === 'zh-HK' ? '次' : 'reps'}
                        </span>
                        <span className="text-xs text-[#9aa3b2]">
                          ({locale === 'zh-HK' ? '精確值' : 'exact'} {solvedReps.exactReps})
                        </span>
                      </div>
                      {solvedReps.outOfRange === 'too_heavy' && (
                        <div className="mt-1 text-xs text-amber-400">
                          {locale === 'zh-HK' ? '重量已超過此 RPE 下 1 次上限' : 'Weight exceeds 1-rep cap at this RPE'}
                        </div>
                      )}
                    </>
                  )}
                  {rpeSolveMode === 'rpe' && (
                    <>
                      <div className="text-xs text-[#9aa3b2]">
                        {locale === 'zh-HK'
                          ? `預估體感強度（${rpeWeight}kg × ${rpeReps} = ${solvedRpe.targetPct}%）`
                          : `Expected RPE (${solvedRpe.targetPct}% of 1RM)`}
                      </div>
                      <div className="font-mono-num mt-1 text-3xl font-bold text-red-500">
                        {solvedRpe.outOfRange === 'too_light'
                          ? '< RPE 6.5'
                          : solvedRpe.outOfRange === 'too_heavy'
                            ? '> RPE 10'
                            : `RPE ${solvedRpe.rpe}`}
                      </div>
                    </>
                  )}

                  <div className="mt-3 grid grid-cols-3 gap-2 border-t border-white/10 pt-3 text-xs">
                    {[
                      { label: '1 @ RPE 8', kg: targetWeightForRpe(ref1rm, 1, 8) },
                      { label: '3 @ RPE 8', kg: targetWeightForRpe(ref1rm, 3, 8) },
                      { label: '5 @ RPE 8', kg: targetWeightForRpe(ref1rm, 5, 8) },
                    ].map((item) => (
                      <div key={item.label}>
                        <div className="text-[#9aa3b2]">{item.label}</div>
                        <div className="font-mono-num font-bold text-white">{fmt(item.kg)}</div>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })()}
          </div>

          <div className="surface-card space-y-4 rounded-xl p-5">
            <h2 className="text-base font-semibold text-white">{t.tools.warmupTitle}</h2>
            <div>
              <label className="mb-1 block text-xs text-[#9aa3b2]">{t.tools.workingWeight} (KG)</label>
              <input
                type="number"
                step="2.5"
                value={warmupWorkingKg}
                onChange={(e) => setWarmupWorkingKg(Number(e.target.value))}
                className="input-iron font-mono-num w-full rounded-lg px-3 py-2 text-base font-bold"
              />
            </div>
            <div className="divide-y divide-white/5 rounded-lg bg-[#0f1217] px-3">
              {warmupSets.map((ws) => (
                <div key={ws.label} className="flex items-center justify-between py-2.5 text-sm">
                  <span className="text-[#9aa3b2]">{ws.label}</span>
                  <div className="font-mono-num flex items-center gap-3">
                    <span className="font-bold text-white">{fmt(ws.weightKg)}</span>
                    <span className="text-xs text-[#9aa3b2]">× {ws.reps}</span>
                    <span className="w-10 text-right text-xs text-[#6b7485]">{ws.pctOfWorking}%</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
