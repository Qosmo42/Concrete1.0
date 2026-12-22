"use client";

import { Play } from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { MonteCarloResponse, SensitivityResponse } from "@/lib/types";

export function SimulationTab({
  mc,
  sensitivity,
  loadingMc,
  loadingSens,
  onRunMc,
  onRunSensitivity,
}: {
  mc: MonteCarloResponse | null;
  sensitivity: SensitivityResponse | null;
  loadingMc: boolean;
  loadingSens: boolean;
  onRunMc: () => void;
  onRunSensitivity: () => void;
}) {
  const dailyChart = mc?.daily.map((d) => ({
    day: `${d.day_name} (${d.weather === "clear" ? "☀" : "🌧"})`,
    Baseline: d.baseline.cost_per_delivery_inr,
    Optimised: d.optimised.cost_per_delivery_inr,
  })) ?? [];

  const tornadoChart = sensitivity?.tornado.map((t) => ({
    factor: t.factor,
    Low: t.low_delta_inr,
    High: t.high_delta_inr,
    lowLabel: t.low_label,
    highLabel: t.high_label,
    swing: t.swing_inr,
  })) ?? [];

  const s = mc?.summary;

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-border bg-surface p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div>
            <h4 className="text-sm font-semibold text-ink">7-Day Paired-Seed Monte Carlo Proof</h4>
            <p className="text-xs text-muted">
              Same order draws &amp; outcome shocks for Baseline vs Optimised (mean ± 95% confidence interval)
            </p>
          </div>
          <button
            onClick={onRunMc}
            disabled={loadingMc}
            className="inline-flex items-center gap-1.5 rounded-xl bg-teal-600 hover:bg-teal-500 disabled:opacity-50 px-3.5 py-2 text-xs font-semibold text-white transition"
          >
            <Play className="w-3.5 h-3.5" />
            {loadingMc ? "Simulating 7 days…" : mc ? "Re-run 7-Day MC" : "Run 7-Day Monte Carlo"}
          </button>
        </div>

        {s && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-border text-muted text-left">
                    <th className="py-2 pr-2 font-medium">Metric</th>
                    <th className="py-2 px-2 font-medium text-right">Baseline (95% CI)</th>
                    <th className="py-2 px-2 font-medium text-right">Optimised (95% CI)</th>
                  </tr>
                </thead>
                <tbody className="font-mono">
                  <tr className="border-b border-border/60">
                    <td className="py-2 pr-2 font-sans text-ink">Cost / Delivery</td>
                    <td className="py-2 px-2 text-right">₹{s.cost_per_delivery_inr.baseline.mean.toFixed(2)} ± {s.cost_per_delivery_inr.baseline.ci95.toFixed(2)}</td>
                    <td className="py-2 px-2 text-right text-emerald-500 font-semibold">₹{s.cost_per_delivery_inr.optimised.mean.toFixed(2)} ± {s.cost_per_delivery_inr.optimised.ci95.toFixed(2)}</td>
                  </tr>
                  <tr className="border-b border-border/60">
                    <td className="py-2 pr-2 font-sans text-ink">First-Attempt Success</td>
                    <td className="py-2 px-2 text-right">{s.first_attempt_success_pct.baseline.mean.toFixed(1)}% ± {s.first_attempt_success_pct.baseline.ci95.toFixed(1)}</td>
                    <td className="py-2 px-2 text-right text-emerald-500 font-semibold">{s.first_attempt_success_pct.optimised.mean.toFixed(1)}% ± {s.first_attempt_success_pct.optimised.ci95.toFixed(1)}</td>
                  </tr>
                  <tr className="border-b border-border/60">
                    <td className="py-2 pr-2 font-sans text-ink">km / Delivery</td>
                    <td className="py-2 px-2 text-right">{s.km_per_delivery.baseline.mean.toFixed(3)} ± {s.km_per_delivery.baseline.ci95.toFixed(3)}</td>
                    <td className="py-2 px-2 text-right text-emerald-500 font-semibold">{s.km_per_delivery.optimised.mean.toFixed(3)} ± {s.km_per_delivery.optimised.ci95.toFixed(3)}</td>
                  </tr>
                  <tr className="border-b border-border/60">
                    <td className="py-2 pr-2 font-sans text-ink">Stops / Delivery</td>
                    <td className="py-2 px-2 text-right">{s.stops_per_delivery.baseline.mean.toFixed(3)}</td>
                    <td className="py-2 px-2 text-right text-emerald-500 font-semibold">{s.stops_per_delivery.optimised.mean.toFixed(3)} ± {s.stops_per_delivery.optimised.ci95.toFixed(3)}</td>
                  </tr>
                  <tr>
                    <td className="py-2 pr-2 font-sans text-ink">On-Time %</td>
                    <td className="py-2 px-2 text-right">{s.on_time_pct.baseline.mean.toFixed(1)}% ± {s.on_time_pct.baseline.ci95.toFixed(1)}</td>
                    <td className="py-2 px-2 text-right text-emerald-500 font-semibold">{s.on_time_pct.optimised.mean.toFixed(1)}% ± {s.on_time_pct.optimised.ci95.toFixed(1)}</td>
                  </tr>
                </tbody>
              </table>
              <div className="mt-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 px-3 py-2 text-xs text-emerald-400 font-mono">
                7-Day Mean Saving: ₹{s.saving_per_delivery_inr.mean.toFixed(2)} ± {s.saving_per_delivery_inr.ci95.toFixed(2)} / delivery ({s.saving_pct.mean.toFixed(1)}%)
              </div>
            </div>

            <div className="h-60">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={dailyChart} margin={{ top: 8, right: 8, left: -12, bottom: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.18)" vertical={false} />
                  <XAxis dataKey="day" tick={{ fill: "#94a3b8", fontSize: 10 }} />
                  <YAxis tick={{ fill: "#94a3b8", fontSize: 11 }} tickFormatter={(v) => `₹${v}`} />
                  <Tooltip contentStyle={{ backgroundColor: "var(--surface)", borderColor: "var(--border)", borderRadius: 10, fontSize: 12 }} />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Bar dataKey="Baseline" fill="#64748b" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="Optimised" fill="#14b8a6" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        )}
      </div>

      <div className="rounded-2xl border border-border bg-surface p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div>
            <h4 className="text-sm font-semibold text-ink">Sensitivity Tornado Chart</h4>
            <p className="text-xs text-muted">
              How ₹ saved/delivery shifts when COD share, failure rate, and fleet size vary
            </p>
          </div>
          <button
            onClick={onRunSensitivity}
            disabled={loadingSens}
            className="inline-flex items-center gap-1.5 rounded-xl border border-border hover:border-accent/50 bg-surface-2 disabled:opacity-50 px-3.5 py-2 text-xs font-semibold text-ink transition"
          >
            <Play className="w-3.5 h-3.5 text-accent" />
            {loadingSens ? "Sweeping…" : sensitivity ? "Re-run Sweep" : "Run Sensitivity"}
          </button>
        </div>

        {sensitivity && (
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={tornadoChart} layout="vertical" margin={{ top: 8, right: 20, left: 32, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.18)" horizontal={false} />
                <XAxis type="number" tick={{ fill: "#94a3b8", fontSize: 11 }} tickFormatter={(v) => `${v >= 0 ? "+" : ""}₹${v}`} />
                <YAxis type="category" dataKey="factor" width={115} tick={{ fill: "#94a3b8", fontSize: 11 }} />
                <ReferenceLine x={0} stroke="#64748b" />
                <Tooltip
                  contentStyle={{ backgroundColor: "var(--surface)", borderColor: "var(--border)", borderRadius: 10, fontSize: 12 }}
                  formatter={(v: unknown) => [`${Number(v) >= 0 ? "+" : ""}₹${Number(v).toFixed(2)} vs base ₹${sensitivity.base_saving_inr.toFixed(2)}`, "Δ Saving/delivery"]}
                />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Bar dataKey="Low" name="Low scenario" fill="#f59e0b" radius={[4, 4, 4, 4]} />
                <Bar dataKey="High" name="High scenario" fill="#10b981" radius={[4, 4, 4, 4]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>
    </div>
  );
}
