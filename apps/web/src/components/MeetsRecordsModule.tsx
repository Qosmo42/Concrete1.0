'use client';

import React, { useState } from 'react';
import { type Gender, type WeightUnit, kgToLb } from '@hkbarbell/core';
import { DICTIONARY, type Locale } from '@hkbarbell/i18n';
import { Calendar, Award, MapPin } from 'lucide-react';
import { HK_COMPETITIONS, HK_RECORDS } from '@/data/hkData';

interface Props {
  locale: Locale;
  unit: WeightUnit;
  syncedSbd?: { squat: number; bench: number; deadlift: number };
}

export default function MeetsRecordsModule({ locale, unit, syncedSbd }: Props) {
  const t = DICTIONARY[locale];
  const [gender, setGender] = useState<Gender>('male');
  const [selectedClass, setSelectedClass] = useState<string>('83');
  const [mySquat, setMySquat] = useState<number>(210);
  const [myBench, setMyBench] = useState<number>(135);
  const [myDeadlift, setMyDeadlift] = useState<number>(250);

  const recordsForGender = HK_RECORDS.filter((r) => r.gender === gender);
  const activeRecord =
    recordsForGender.find((r) => r.weightClass === selectedClass) ?? recordsForGender[0];

  const myTotal = mySquat + myBench + myDeadlift;

  const fmt = (kg: number) =>
    unit === 'kg' ? `${kg} kg` : `${Number(kgToLb(kg).toFixed(1))} lb`;

  const daysUntil = (dateStr: string) => {
    const target = new Date(`${dateStr}T00:00:00Z`).getTime();
    const now = new Date('2026-12-05T00:00:00Z').getTime();
    return Math.max(0, Math.ceil((target - now) / (1000 * 60 * 60 * 24)));
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-white">{t.meets.title}</h1>
        <p className="mt-1 text-sm text-[#9aa3b2]">{t.meets.subtitle}</p>
      </div>

      {/* Upcoming HK Competitions */}
      <div className="space-y-3">
        <div className="flex items-center gap-2 text-base font-semibold text-white">
          <Calendar className="h-4 w-4 text-red-500" />
          <h2>{t.meets.upcoming}</h2>
        </div>

        <div className="grid gap-3 md:grid-cols-2">
          {HK_COMPETITIONS.map((meet) => {
            const days = daysUntil(meet.date);
            return (
              <div key={meet.id} className="surface-card rounded-xl p-5">
                <div className="flex items-start justify-between gap-2">
                  <span
                    className={`rounded px-2 py-0.5 text-[11px] font-bold ${
                      meet.federation.includes('IPF')
                        ? 'bg-red-600/20 text-red-400'
                        : 'bg-blue-600/20 text-blue-400'
                    }`}
                  >
                    {meet.federation}
                  </span>
                  <span className="font-mono-num rounded-md bg-white/5 px-2 py-0.5 text-xs font-semibold text-white">
                    {days} {t.meets.daysLeft}
                  </span>
                </div>
                <h3 className="mt-2.5 text-base font-bold text-white">
                  {locale === 'zh-HK' ? meet.nameZh : meet.nameEn}
                </h3>
                <div className="mt-2 space-y-1 text-xs text-[#9aa3b2]">
                  <div className="font-mono-num">
                    {meet.date} · {t.meets.regDeadline}: <span className="text-white">{meet.regDeadline}</span>
                  </div>
                  <div className="flex items-center gap-1">
                    <MapPin className="h-3.5 w-3.5 text-[#6b7485]" />
                    <span>{locale === 'zh-HK' ? meet.venueZh : meet.venueEn}</span>
                  </div>
                  <div className="pt-1 text-[#c7cfdc]">
                    {locale === 'zh-HK' ? meet.divisionInfoZh : meet.divisionInfoEn}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Hong Kong Records & Personal Gap Explorer */}
      <div className="surface-card space-y-5 rounded-xl p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-base font-semibold text-white">
            <Award className="h-4 w-4 text-yellow-400" />
            <h2>{t.meets.records} (HKWPA / IPF Classic Open)</h2>
          </div>

          <div className="flex gap-2">
            {(['male', 'female'] as Gender[]).map((g) => (
              <button
                key={g}
                type="button"
                onClick={() => {
                  setGender(g);
                  setSelectedClass(g === 'male' ? '83' : '57');
                }}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                  gender === g ? 'bg-white text-black' : 'btn-secondary'
                }`}
              >
                {t.common[g]}
              </button>
            ))}
          </div>
        </div>

        {/* Weight class selector */}
        <div className="flex flex-wrap gap-1.5">
          {recordsForGender.map((r) => (
            <button
              key={r.weightClass}
              type="button"
              onClick={() => setSelectedClass(r.weightClass)}
              className={`font-mono-num rounded-md px-3 py-1.5 text-xs font-bold ${
                activeRecord?.weightClass === r.weightClass
                  ? 'bg-red-600 text-white'
                  : 'btn-secondary'
              }`}
            >
              -{r.weightClass} kg
            </button>
          ))}
        </div>

        {/* User Personal Best Input */}
        <div className="surface-inset rounded-xl p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[#9aa3b2]">{t.meets.yourBest} (KG)</span>
            {syncedSbd && (
              <button
                type="button"
                onClick={() => {
                  setMySquat(syncedSbd.squat);
                  setMyBench(syncedSbd.bench);
                  setMyDeadlift(syncedSbd.deadlift);
                }}
                className="rounded-md bg-blue-600/20 px-2.5 py-1 text-xs font-semibold text-blue-300 hover:bg-blue-600/30"
              >
                {locale === 'zh-HK' ? '由訓練日誌同步 SBD' : 'Sync from Training Log'}
              </button>
            )}
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="mb-1 block text-[11px] text-[#9aa3b2]">{t.common.squat}</label>
              <input
                type="number"
                step="2.5"
                value={mySquat}
                onChange={(e) => setMySquat(Number(e.target.value))}
                className="input-iron font-mono-num w-full rounded-lg px-2.5 py-2 text-center text-sm font-bold"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] text-[#9aa3b2]">{t.common.bench}</label>
              <input
                type="number"
                step="2.5"
                value={myBench}
                onChange={(e) => setMyBench(Number(e.target.value))}
                className="input-iron font-mono-num w-full rounded-lg px-2.5 py-2 text-center text-sm font-bold"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] text-[#9aa3b2]">{t.common.deadlift}</label>
              <input
                type="number"
                step="2.5"
                value={myDeadlift}
                onChange={(e) => setMyDeadlift(Number(e.target.value))}
                className="input-iron font-mono-num w-full rounded-lg px-2.5 py-2 text-center text-sm font-bold"
              />
            </div>
          </div>

          {activeRecord && (
            <div className="mt-4 space-y-3 border-t border-white/10 pt-4">
              {[
                { label: t.common.squat, mine: mySquat, rec: activeRecord.squatKg, color: 'bg-red-500' },
                { label: t.common.bench, mine: myBench, rec: activeRecord.benchKg, color: 'bg-blue-500' },
                { label: t.common.deadlift, mine: myDeadlift, rec: activeRecord.deadliftKg, color: 'bg-yellow-500' },
                { label: t.common.total, mine: myTotal, rec: activeRecord.totalKg, color: 'bg-emerald-500' },
              ].map((row) => {
                const pct = Math.min(100, Math.round((row.mine / row.rec) * 100));
                const gap = Number((row.rec - row.mine).toFixed(1));
                return (
                  <div key={row.label}>
                    <div className="mb-1 flex items-center justify-between text-xs">
                      <span className="font-semibold text-white">{row.label}</span>
                      <span className="font-mono-num text-[#9aa3b2]">
                        {fmt(row.mine)} / <strong className="text-white">{fmt(row.rec)}</strong> ·{' '}
                        {gap <= 0 ? (
                          <span className="font-semibold text-emerald-400">{t.meets.surpassed}</span>
                        ) : (
                          <span>
                            {t.meets.gapToRecord} -{fmt(gap)}
                          </span>
                        )}
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-white/10">
                      <div className={`h-full rounded-full ${row.color}`} style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
