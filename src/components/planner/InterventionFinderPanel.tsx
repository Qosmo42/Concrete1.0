import { useEffect, useState } from "react";
import { InterventionHeatmap } from "../charts/InterventionHeatmap";
import { searchInterventions, type InterventionGridResult } from "../../engine/analysis";
import type { SimParams } from "../../engine/seir";

interface Props {
  params: SimParams;
  onApply: (day: number, cut: number) => void;
}

export function InterventionFinderPanel({ params, onApply }: Props) {
  const [goal, setGoal] = useState<"smallest" | "latest">("smallest");
  const [grid, setGrid] = useState<InterventionGridResult | null>(null);
  const [picked, setPicked] = useState<{ day: number; cut: number } | null>(null);

  useEffect(() => {
    const res = searchInterventions(params);
    setGrid(res);
  }, [params.N, params.beta, params.incubation, params.infectious, params.hospPct, params.los, params.beds]);

  const best = grid
    ? goal === "smallest"
      ? grid.bestSmallestCut
      : grid.bestLatestDay
    : null;

  return (
    <div className="border-t border-rule-strong pt-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-ink-soft">
            Phase 4 · Best intervention finder (day 0–150 &times; cut 0–60%)
          </p>
          <h3 className="mt-1 font-serif text-2xl font-semibold text-ink">
            {best
              ? `Act by day ${best.day} with at least a ${best.cut}% cut.`
              : "No tested combination keeps peak beds under the limit."}
          </h3>
        </div>

        <div className="no-print flex border border-rule-strong shrink-0 font-mono text-[11px]">
          <button
            type="button"
            onClick={() => setGoal("smallest")}
            className={`px-3 py-1.5 ${goal === "smallest" ? "bg-ink text-paper" : "bg-paper text-ink"}`}
          >
            Smallest cut
          </button>
          <button
            type="button"
            onClick={() => setGoal("latest")}
            className={`px-3 py-1.5 border-l border-rule-strong ${goal === "latest" ? "bg-ink text-paper" : "bg-paper text-ink"}`}
          >
            Latest day
          </button>
        </div>
      </div>

      {best && (
        <div className="border-l-4 border-safe bg-safe-soft px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-ink">
            Recommended ({goal === "smallest" ? "minimum strength" : "latest feasible start"}):{" "}
            <strong className="font-mono">Day {best.day}, {best.cut}% cut</strong>{" "}
            &rarr; peak <strong className="font-mono">{Math.round(best.peak)} beds</strong> (limit {params.beds}).
          </p>
          <button
            type="button"
            onClick={() => {
              setPicked({ day: best.day, cut: best.cut });
              onApply(best.day, best.cut);
            }}
            className="no-print px-3.5 py-1.5 bg-ink text-paper text-xs font-mono uppercase tracking-wider hover:bg-signal transition-colors"
          >
            Apply to planner
          </button>
        </div>
      )}

      {grid && (
        <InterventionHeatmap
          grid={grid}
          bedLimit={params.beds}
          selected={picked ?? (best ? { day: best.day, cut: best.cut } : null)}
          onSelect={(d, c) => {
            setPicked({ day: d, cut: c });
            onApply(d, c);
          }}
        />
      )}
    </div>
  );
}
