'use client';

import React, { useMemo, useState } from 'react';
import {
  POWERLIFTING_PROGRAMS,
  generateProgramSchedule,
  kgToLb,
  lbToKg,
  type GeneratedProgramDay,
  type PowerliftingProgramId,
  type WeightUnit,
} from '@hkbarbell/core';
import { type Locale } from '@hkbarbell/i18n';
import { CalendarDays, Check, Sparkles, X } from 'lucide-react';
import { EXERCISES } from '@/data/hkData';

interface Props {
  locale: Locale;
  unit: WeightUnit;
  defaultStartDate: string;
  defaultSbdKg: { squat: number; bench: number; deadlift: number };
  onClose: () => void;
  onApplySchedule: (
    days: GeneratedProgramDay[],
    meta: { programNameZh: string; programNameEn: string; mode: 'merge' | 'replace' },
  ) => void;
}

export default function ProgramGeneratorModal({
  locale,
  unit,
  defaultStartDate,
  defaultSbdKg,
  onClose,
  onApplySchedule,
}: Props) {
  const isZh = locale === 'zh-HK';
  const [programId, setProgramId] = useState<PowerliftingProgramId>('candito-6w');
  const [squatInput, setSquatInput] = useState<string>(() =>
    String(unit === 'kg' ? defaultSbdKg.squat : Math.round(kgToLb(defaultSbdKg.squat))),
  );
  const [benchInput, setBenchInput] = useState<string>(() =>
    String(unit === 'kg' ? defaultSbdKg.bench : Math.round(kgToLb(defaultSbdKg.bench))),
  );
  const [deadliftInput, setDeadliftInput] = useState<string>(() =>
    String(unit === 'kg' ? defaultSbdKg.deadlift : Math.round(kgToLb(defaultSbdKg.deadlift))),
  );
  const [startDate, setStartDate] = useState<string>(defaultStartDate);
  const [roundingKg, setRoundingKg] = useState<number>(2.5);
  const [applyMode, setApplyMode] = useState<'merge' | 'replace'>('merge');

  const toKg = (raw: string, fallbackKg: number) => {
    const n = Number(raw);
    if (!Number.isFinite(n) || n <= 0) return fallbackKg;
    return unit === 'kg' ? n : lbToKg(n);
  };

  const selectedMeta = useMemo(
    () => POWERLIFTING_PROGRAMS.find((p) => p.id === programId) ?? POWERLIFTING_PROGRAMS[0],
    [programId],
  );

  const schedule = useMemo(() => {
    return generateProgramSchedule({
      programId,
      squat1RmKg: toKg(squatInput, defaultSbdKg.squat),
      bench1RmKg: toKg(benchInput, defaultSbdKg.bench),
      deadlift1RmKg: toKg(deadliftInput, defaultSbdKg.deadlift),
      startDate,
      roundingKg,
    });
  }, [programId, squatInput, benchInput, deadliftInput, startDate, roundingKg, unit, defaultSbdKg]);

  const totalSets = useMemo(() => schedule.reduce((sum, d) => sum + d.sets.length, 0), [schedule]);
  const week1Days = useMemo(() => schedule.filter((d) => d.week === 1), [schedule]);

  const formatW = (kg: number) =>
    unit === 'kg' ? `${Number(kg.toFixed(1))}kg` : `${Number(kgToLb(kg).toFixed(1))}lb`;

  const getExShortName = (id: string) => {
    const ex = EXERCISES.find((e) => e.id === id);
    if (!ex) return id;
    return isZh ? ex.nameZh.split(' ')[0] : ex.nameEn;
  };

  const summarizeDay = (day: GeneratedProgramDay) => {
    const groups: Array<{ exId: string; weightKg: number; reps: number; count: number }> = [];
    for (const s of day.sets) {
      const prev = groups[groups.length - 1];
      if (prev && prev.exId === s.exerciseId && prev.weightKg === s.weightKg && prev.reps === s.reps) {
        prev.count += 1;
      } else {
        groups.push({ exId: s.exerciseId, weightKg: s.weightKg, reps: s.reps, count: 1 });
      }
    }
    return groups;
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 backdrop-blur-sm sm:p-4">
      <div className="surface-card flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-white/15">
        {/* Modal Header */}
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
          <div className="flex items-center gap-2">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-red-600/20 text-red-400">
              <Sparkles className="h-4 w-4" />
            </span>
            <div>
              <h2 className="text-base font-bold text-white">
                {isZh ? '一鍵生成經典健力課表 · 自動填滿日曆' : 'Classic Powerlifting Program Generator'}
              </h2>
              <p className="text-[11px] text-[#9aa3b2]">
                {isZh
                  ? '輸入 S/B/D 1RM 即刻計算未來 3–6 週每日重量與組數，一鍵寫入訓練日誌'
                  : 'Enter your S/B/D 1RMs to auto-calculate & populate 3–6 weeks into your training calendar'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-[#9aa3b2] hover:bg-white/5 hover:text-white"
            aria-label="Close"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="flex-1 space-y-5 overflow-y-auto p-5">
          {/* Step 1: Select Program */}
          <div>
            <div className="mb-2 text-xs font-bold uppercase tracking-wider text-[#9aa3b2]">
              {isZh ? '1. 選擇經典課表' : '1. Choose a Classic Program'}
            </div>
            <div className="grid gap-2.5 sm:grid-cols-2">
              {POWERLIFTING_PROGRAMS.map((p) => {
                const active = p.id === programId;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setProgramId(p.id)}
                    className={`rounded-xl border p-3.5 text-left transition ${
                      active
                        ? 'border-red-500/70 bg-red-600/15 ring-1 ring-red-500/40'
                        : 'border-white/10 bg-[#0f1217] hover:border-white/25'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="rounded bg-white/10 px-2 py-0.5 text-[10px] font-bold text-red-300">
                        {isZh ? p.badgeZh : p.badgeEn}
                      </span>
                      {active && <Check className="h-4 w-4 text-red-400" />}
                    </div>
                    <div className="mt-1.5 text-sm font-bold text-white">
                      {isZh ? p.nameZh : p.nameEn}
                    </div>
                    <p className="mt-1 text-[11px] leading-relaxed text-[#9aa3b2]">
                      {isZh ? p.descZh : p.descEn}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Step 2: SBD 1RM & Schedule Options */}
          <div className="space-y-3 rounded-xl border border-white/10 bg-[#0f1217] p-4">
            <div className="text-xs font-bold uppercase tracking-wider text-[#9aa3b2]">
              {isZh ? `2. 輸入目前 1RM（單位：${unit.toUpperCase()}）與開始日期` : `2. Enter 1RMs (${unit.toUpperCase()}) & Start Date`}
            </div>
            <div className="grid grid-cols-3 gap-2.5">
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-red-400">
                  {isZh ? '深蹲 Squat 1RM' : 'Squat 1RM'}
                </label>
                <input
                  type="number"
                  inputMode="decimal"
                  min={20}
                  max={500}
                  step="2.5"
                  value={squatInput}
                  onChange={(e) => setSquatInput(e.target.value)}
                  className="input-iron font-mono-num w-full rounded-lg px-3 py-2 text-sm font-bold"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-blue-400">
                  {isZh ? '臥推 Bench 1RM' : 'Bench 1RM'}
                </label>
                <input
                  type="number"
                  inputMode="decimal"
                  min={20}
                  max={400}
                  step="2.5"
                  value={benchInput}
                  onChange={(e) => setBenchInput(e.target.value)}
                  className="input-iron font-mono-num w-full rounded-lg px-3 py-2 text-sm font-bold"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-yellow-400">
                  {isZh ? '硬舉 Deadlift 1RM' : 'Deadlift 1RM'}
                </label>
                <input
                  type="number"
                  inputMode="decimal"
                  min={20}
                  max={550}
                  step="2.5"
                  value={deadliftInput}
                  onChange={(e) => setDeadliftInput(e.target.value)}
                  className="input-iron font-mono-num w-full rounded-lg px-3 py-2 text-sm font-bold"
                />
              </div>
            </div>

            <div className="grid gap-2.5 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-[11px] text-[#9aa3b2]">
                  {isZh ? '課表第一日（建議星期一）' : 'Start Date (Mon recommended)'}
                </label>
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="input-iron font-mono-num w-full rounded-lg px-3 py-2 text-xs font-semibold"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] text-[#9aa3b2]">
                  {isZh ? '槓片進位單位' : 'Plate Rounding'}
                </label>
                <select
                  value={roundingKg}
                  onChange={(e) => setRoundingKg(Number(e.target.value))}
                  className="input-iron w-full rounded-lg px-3 py-2 text-xs font-semibold"
                >
                  <option value={2.5} className="bg-[#15181e]">
                    2.5 kg ({isZh ? '標準商業場' : 'Standard'})
                  </option>
                  <option value={1.25} className="bg-[#15181e]">
                    1.25 kg ({isZh ? '精細微調' : 'Micro'})
                  </option>
                  <option value={5} className="bg-[#15181e]">
                    5 kg ({isZh ? '粗略進位' : 'Coarse'})
                  </option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[11px] text-[#9aa3b2]">
                  {isZh ? '寫入方式' : 'Calendar Mode'}
                </label>
                <select
                  value={applyMode}
                  onChange={(e) => setApplyMode(e.target.value as 'merge' | 'replace')}
                  className="input-iron w-full rounded-lg px-3 py-2 text-xs font-semibold"
                >
                  <option value="merge" className="bg-[#15181e]">
                    {isZh ? '保留舊紀錄並合併' : 'Merge with existing'}
                  </option>
                  <option value="replace" className="bg-[#15181e]">
                    {isZh ? '覆蓋該段課表日期' : 'Replace dates in range'}
                  </option>
                </select>
              </div>
            </div>
          </div>

          {/* Step 3: Live Week 1 Preview */}
          <div>
            <div className="mb-2 flex items-center justify-between text-xs">
              <span className="font-bold uppercase tracking-wider text-[#9aa3b2]">
                {isZh ? '3. 第 1 週自動計算預覽' : '3. Week 1 Calculated Preview'}
              </span>
              <span className="font-mono-num text-[11px] text-emerald-400">
                {isZh
                  ? `全週期共 ${selectedMeta.weeks} 週 · ${schedule.length} 個訓練日 · ${totalSets} 組`
                  : `${selectedMeta.weeks} wks · ${schedule.length} days · ${totalSets} sets`}
              </span>
            </div>
            <div className="space-y-2">
              {week1Days.map((day) => (
                <div
                  key={day.date}
                  className="rounded-xl border border-white/8 bg-[#12161f] px-3.5 py-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-1 text-xs">
                    <span className="font-bold text-white">
                      {isZh ? day.dayTitleZh : day.dayTitleEn}
                    </span>
                    <span className="font-mono-num inline-flex items-center gap-1 rounded bg-white/5 px-2 py-0.5 text-[10px] text-[#9aa3b2]">
                      <CalendarDays className="h-3 w-3" />
                      {day.date}
                    </span>
                  </div>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {summarizeDay(day).map((g, idx) => (
                      <span
                        key={`${day.date}-${idx}`}
                        className="font-mono-num rounded-md border border-white/8 bg-[#0d1016] px-2 py-1 text-[11px] text-[#d4dae4]"
                      >
                        <strong className="text-white">{getExShortName(g.exId)}</strong>{' '}
                        {formatW(g.weightKg)} × {g.reps}
                        {g.count > 1 ? ` (${g.count}組)` : ''}
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Modal Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 bg-[#101319] px-5 py-3.5">
          <div className="text-[11px] text-[#9aa3b2]">
            {isZh
              ? '寫入後可隨時點擊日曆任何一日微調重量、組數或刪除。'
              : 'You can edit or delete any generated day directly on the calendar.'}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="btn-secondary rounded-lg px-4 py-2 text-xs font-semibold"
            >
              {isZh ? '取消' : 'Cancel'}
            </button>
            <button
              type="button"
              id="btn-confirm-generate-program"
              onClick={() =>
                onApplySchedule(schedule, {
                  programNameZh: selectedMeta.nameZh,
                  programNameEn: selectedMeta.nameEn,
                  mode: applyMode,
                })
              }
              className="btn-primary inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-bold"
            >
              <Sparkles className="h-3.5 w-3.5" />
              {isZh
                ? `一鍵填滿日曆（${schedule.length} 日）`
                : `Fill Calendar (${schedule.length} Days)`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
