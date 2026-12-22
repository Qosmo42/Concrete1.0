"use client";

import { useState } from "react";
import { startTraining, stopTraining } from "@/lib/api";
import type { TrainingStatus } from "@/lib/types";
import LossChart from "./LossChart";

const fmt = (v: number | null | undefined, d = 3) => (v == null ? "—" : v.toFixed(d));

export default function TrainingPanel({ status, onChange }: { status: TrainingStatus | null; onChange: () => void }) {
  const [steps, setSteps] = useState(2000);
  const [lr, setLr] = useState(0.001);
  const [error, setError] = useState<string | null>(null);
  const running = status?.state === "training" || status?.state === "preparing";
  const pct = status && status.max_steps ? Math.min(100, (status.step / status.max_steps) * 100) : 0;

  async function start() {
    setError(null);
    try {
      await startTraining({ max_steps: steps, learning_rate: lr });
      onChange();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-4">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold">Training</h3>
        <span
          className={`rounded-full px-2 py-0.5 text-[10px] font-medium uppercase ${
            running ? "bg-amber-100 text-amber-800" : status?.state === "failed" ? "bg-rose-100 text-rose-800" : "bg-slate-100 text-slate-600"
          }`}
        >
          {status?.state ?? "offline"}
        </span>
      </div>

      {status && status.state !== "idle" && (
        <div className="mt-3 space-y-2 text-xs">
          {status.stage && running && <p className="text-slate-500">Stage: {status.stage}</p>}
          <div className="h-2 overflow-hidden rounded-full bg-slate-100">
            <div className="h-full bg-slate-900 transition-all" style={{ width: `${pct}%` }} />
          </div>
          <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-slate-600">
            <span>step</span><span className="text-right font-mono">{status.step}/{status.max_steps}</span>
            <span>train loss</span><span className="text-right font-mono">{fmt(status.train_loss)}</span>
            <span>val loss</span><span className="text-right font-mono">{fmt(status.val_loss)}</span>
            <span>start loss / ln(V)</span>
            <span className="text-right font-mono">{fmt(status.initial_loss, 2)} / {fmt(status.expected_initial_loss, 2)}</span>
            <span>tokens/s</span><span className="text-right font-mono">{status.tokens_per_sec ? Math.round(status.tokens_per_sec).toLocaleString() : "—"}</span>
            <span>device</span><span className="text-right font-mono">{status.device ?? "—"}</span>
          </div>
          <LossChart
            train={status.history.map((h) => ({ step: h.step, value: h.train_loss }))}
            val={status.eval_history.map((h) => ({ step: h.step, value: h.val_loss }))}
            baseline={status.expected_initial_loss}
          />
          <div className="flex gap-3 text-[10px] text-slate-500">
            <span><span className="text-slate-900">━</span> train (per step)</span>
            <span><span className="text-amber-500">━</span> validation</span>
          </div>
          {status.error && <p className="text-rose-600">{status.error}</p>}
        </div>
      )}

      <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
        <label className="flex flex-col gap-1 text-slate-500">
          steps
          <input type="number" min={10} max={50000} value={steps} onChange={(e) => setSteps(Number(e.target.value))}
            disabled={running} className="rounded border border-slate-300 px-2 py-1 text-slate-900" />
        </label>
        <label className="flex flex-col gap-1 text-slate-500">
          learning rate
          <input type="number" step={0.0001} min={0.00001} max={0.1} value={lr} onChange={(e) => setLr(Number(e.target.value))}
            disabled={running} className="rounded border border-slate-300 px-2 py-1 text-slate-900" />
        </label>
      </div>
      {running ? (
        <button onClick={() => stopTraining().then(onChange)} className="mt-3 w-full rounded-lg bg-rose-600 py-2 text-xs font-medium text-white">
          Stop training
        </button>
      ) : (
        <button onClick={start} disabled={!status} className="mt-3 w-full rounded-lg bg-slate-900 py-2 text-xs font-medium text-white disabled:opacity-40">
          Train from random weights
        </button>
      )}
      {error && <p className="mt-2 text-xs text-rose-600">{error}</p>}
    </section>
  );
}
