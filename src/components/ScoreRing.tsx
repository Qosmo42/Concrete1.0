"use client";

import { AuditResult } from "@/lib/types";

interface ScoreRingProps {
  score: number;
  grade: AuditResult["grade"];
  label: string;
}

export function ScoreRing({ score, grade, label }: ScoreRingProps) {
  const radius = 52;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.max(0, Math.min(100, score));
  const strokeDashoffset = circumference - (clamped / 100) * circumference;

  const colorClass =
    clamped >= 80
      ? "text-emerald-400"
      : clamped >= 65
        ? "text-cyan-400"
        : clamped >= 45
          ? "text-amber-400"
          : "text-rose-400";

  const strokeColor =
    clamped >= 80
      ? "#34d399"
      : clamped >= 65
        ? "#22d3ee"
        : clamped >= 45
          ? "#fbbf24"
          : "#fb7185";

  return (
    <div className="flex items-center gap-5">
      <div className="relative h-32 w-32 shrink-0">
        <svg className="h-full w-full -rotate-90" viewBox="0 0 128 128">
          <circle
            cx="64"
            cy="64"
            r={radius}
            fill="none"
            stroke="#27272a"
            strokeWidth="10"
          />
          <circle
            cx="64"
            cy="64"
            r={radius}
            fill="none"
            stroke={strokeColor}
            strokeWidth="10"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={strokeDashoffset}
            className="transition-all duration-700 ease-out"
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className={`font-mono text-3xl font-bold tracking-tight ${colorClass}`}>
            {clamped}
          </span>
          <span className="text-[11px] uppercase tracking-wider text-zinc-500">
            / 100
          </span>
        </div>
      </div>

      <div className="space-y-1.5">
        <div className="inline-flex items-center gap-2 rounded-full border border-zinc-800 bg-zinc-900/90 px-2.5 py-0.5 text-xs font-medium text-zinc-300">
          <span>Grade</span>
          <span className={`font-mono font-bold ${colorClass}`}>{grade}</span>
        </div>
        <h3 className="text-lg font-semibold text-zinc-100">{label}</h3>
        <p className="text-xs text-zinc-400">
          Portfolio Readiness Score across Docs, Hygiene, Engineering, and Activity.
        </p>
      </div>
    </div>
  );
}
