"use client";

import { AlertTriangle, Construction, PlusCircle, UserMinus, Wrench } from "lucide-react";
import type { DisruptionResponse } from "@/lib/types";

export function DisruptionPanel({
  busy,
  active,
  onTrigger,
  onClear,
}: {
  busy: boolean;
  active: DisruptionResponse["disruption"] | null;
  onTrigger: (kind: "rider_absent" | "breakdown" | "order_surge" | "road_blockage") => void;
  onClear: () => void;
}) {
  const buttons = [
    {
      kind: "rider_absent" as const,
      label: "2 Riders Absent",
      sub: "Re-assign fleet",
      icon: UserMinus,
      cls: "bg-rose-50 hover:bg-rose-100 border-rose-300 text-rose-900 dark:bg-rose-500/15 dark:border-rose-500/40 dark:text-rose-200",
    },
    {
      kind: "breakdown" as const,
      label: "Vehicle Breakdown",
      sub: "Drop RDR-01",
      icon: Wrench,
      cls: "bg-amber-50 hover:bg-amber-100 border-amber-300 text-amber-900 dark:bg-amber-500/15 dark:border-amber-500/40 dark:text-amber-200",
    },
    {
      kind: "order_surge" as const,
      label: "+120 Order Surge",
      sub: "Inject express",
      icon: PlusCircle,
      cls: "bg-blue-50 hover:bg-blue-100 border-blue-300 text-[#0B3D91] dark:bg-sky-500/15 dark:border-sky-500/40 dark:text-sky-200",
    },
    {
      kind: "road_blockage" as const,
      label: "Road Blockage",
      sub: "Ejipura 560047",
      icon: Construction,
      cls: "bg-violet-50 hover:bg-violet-100 border-violet-300 text-violet-900 dark:bg-violet-500/15 dark:border-violet-500/40 dark:text-violet-200",
    },
  ];

  return (
    <div className="rounded-2xl border-2 border-border bg-surface p-4 shadow-sm">
      <div className="flex items-center justify-between gap-2 mb-2 pb-2 border-b border-border">
        <div className="flex items-center gap-2">
          <div className="p-1.5 rounded-lg bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300">
            <AlertTriangle className="w-4 h-4" />
          </div>
          <h3 className="text-sm font-bold text-ink">Emergency Re-Plan (&lt;3s)</h3>
        </div>
        {active && (
          <button
            onClick={onClear}
            className="rounded-lg bg-surface-2 border border-border px-2 py-0.5 text-[11px] font-semibold text-ink hover:border-[#0B3D91]"
          >
            Reset
          </button>
        )}
      </div>

      <div className="grid grid-cols-2 gap-2.5">
        {buttons.map((b) => {
          const Icon = b.icon;
          return (
            <button
              key={b.kind}
              disabled={busy}
              onClick={() => onTrigger(b.kind)}
              className={`flex flex-col items-start gap-1 rounded-xl border-2 p-3 text-left transition active:scale-[0.98] disabled:opacity-45 shadow-sm ${b.cls}`}
            >
              <Icon className="w-5 h-5" />
              <div className="text-xs font-extrabold leading-tight">{b.label}</div>
              <div className="text-[10px] opacity-80">{b.sub}</div>
            </button>
          );
        })}
      </div>

      {active && (
        <div className="mt-3 rounded-xl border-2 border-rose-400 bg-rose-50 dark:bg-rose-500/15 p-3 text-xs space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="font-bold text-rose-900 dark:text-rose-200">{active.label}</span>
            <span className="shrink-0 rounded-full bg-[#138808] px-2.5 py-0.5 font-mono text-[11px] font-bold text-white">
              {Math.round(active.solve_ms)} ms
            </span>
          </div>
          <div className="grid grid-cols-3 gap-1 text-[11px] font-mono font-bold text-ink">
            <span>Δ {active.delta_km >= 0 ? "+" : ""}{active.delta_km.toFixed(1)} km</span>
            <span>OT {active.delta_on_time_pp >= 0 ? "+" : ""}{active.delta_on_time_pp.toFixed(1)}pp</span>
            <span>{active.changed_riders_count} rerouted</span>
          </div>
        </div>
      )}
    </div>
  );
}
