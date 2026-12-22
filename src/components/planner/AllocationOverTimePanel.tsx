import { useMemo, useState } from "react";
import { AllocationAreaChart } from "../charts/AllocationAreaChart";
import { computeAllocationOverTime } from "../../engine/analysis";
import type { SimResult, ZoneConfig } from "../../engine/seir";

interface Props {
  sim: SimResult;
  bedLimit: number;
  zones: ZoneConfig[];
  selectedDay: number;
  onSelectDay: (day: number) => void;
}

export function AllocationOverTimePanel({
  sim,
  bedLimit,
  zones,
  selectedDay,
  onSelectDay,
}: Props) {
  const [mode, setMode] = useState<"dynamic" | "static">("dynamic");
  const result = useMemo(
    () => computeAllocationOverTime(sim, bedLimit, zones),
    [sim, bedLimit, zones]
  );

  const safeDay = Math.max(0, Math.min(300, Math.round(selectedDay)));
  const pt = result.points[safeDay];
  const given = mode === "dynamic" ? pt.givenDynamic : pt.givenStatic;
  const unmet = mode === "dynamic" ? pt.unmetDynamic : pt.unmetStatic;
  const wsToday = mode === "dynamic" ? pt.wsDynamic : pt.wsStatic;

  return (
    <div className="border-t border-rule-strong pt-8 space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-ink-soft">
            Phase 1 · Allocation over time
          </p>
          <h3 className="mt-1 font-serif text-2xl font-semibold text-ink">
            Total weighted unmet bed-days:{" "}
            <span className="font-mono text-safe">
              {Math.round(
                mode === "dynamic"
                  ? result.totalWsPriorityDynamic
                  : result.totalWsPriorityStatic
              ).toLocaleString()}
            </span>{" "}
            <span className="text-base font-normal text-ink-muted">
              ({mode === "dynamic" ? "dynamic priority" : "static peak split"}) vs{" "}
              <span className="font-mono text-ink font-semibold">
                {Math.round(result.totalWsEqual).toLocaleString()}
              </span>{" "}
              (equal split)
            </span>
          </h3>
        </div>

        <div className="no-print flex border border-rule-strong shrink-0 font-mono text-[11px]">
          <button
            type="button"
            onClick={() => setMode("dynamic")}
            className={`px-3 py-1.5 ${mode === "dynamic" ? "bg-ink text-paper" : "bg-paper text-ink"}`}
          >
            Dynamic daily
          </button>
          <button
            type="button"
            onClick={() => setMode("static")}
            className={`px-3 py-1.5 border-l border-rule-strong ${mode === "static" ? "bg-ink text-paper" : "bg-paper text-ink"}`}
          >
            Static peak split
          </button>
        </div>
      </div>

      <AllocationAreaChart
        result={result}
        zones={zones}
        bedLimit={bedLimit}
        mode={mode}
        selectedDay={safeDay}
        onSelectDay={onSelectDay}
      />

      <div className="no-print bg-paper-warm border border-rule p-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2 mb-2">
          <label htmlFor="aot-day" className="text-xs font-medium text-ink">
            Inspect allocation on day <strong className="font-mono">{safeDay}</strong>
          </label>
          <span className="font-mono text-xs text-ink-muted">
            Demand: {pt.demandTotal.toFixed(1)} beds · Weighted unmet:{" "}
            <strong className={wsToday > 0.1 ? "text-signal" : "text-safe"}>
              {wsToday.toFixed(1)}
            </strong>{" "}
            (equal: {pt.wsEqual.toFixed(1)})
          </span>
        </div>
        <input
          id="aot-day"
          type="range"
          min={0}
          max={300}
          step={1}
          value={safeDay}
          onChange={(e) => onSelectDay(Number(e.target.value))}
          className="sw-range"
        />
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-xs sm:text-sm font-mono tabular-nums border-collapse">
          <thead>
            <tr className="border-b-2 border-ink text-left">
              <th className="py-2 pr-3 text-[11px] uppercase text-ink-soft">Zone (Day {safeDay})</th>
              <th className="py-2 px-2 text-[11px] uppercase text-ink-soft text-right">Demand</th>
              <th className="py-2 px-2 text-[11px] uppercase text-safe text-right">Given</th>
              <th className="py-2 pl-2 text-[11px] uppercase text-signal text-right">Unmet</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-rule">
            {zones.map((z, r) => (
              <tr key={z.id} className={unmet[r] > 0.1 ? "bg-signal-soft/40" : ""}>
                <td className="py-2 pr-3 font-sans font-medium text-ink">{z.name}</td>
                <td className="py-2 px-2 text-right">{pt.demands[r].toFixed(1)}</td>
                <td className="py-2 px-2 text-right font-semibold text-safe">{given[r].toFixed(1)}</td>
                <td className={`py-2 pl-2 text-right ${unmet[r] > 0.1 ? "font-semibold text-signal" : "text-ink-soft"}`}>
                  {unmet[r] > 0.1 ? unmet[r].toFixed(1) : "0.0"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
