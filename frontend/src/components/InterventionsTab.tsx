"use client";

import type { OptimiseSummary } from "@/lib/types";

export function InterventionsTab({
  summary,
  threshold,
}: {
  summary: OptimiseSummary | null;
  threshold: number;
}) {
  if (!summary) {
    return (
      <div className="rounded-2xl border border-border bg-surface p-8 text-center text-sm text-muted">
        Optimise a day first to inspect simulated pre-dispatch interventions.
      </div>
    );
  }

  const s = summary.interventions;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          { label: `Flagged (≥${(threshold * 100).toFixed(0)}% risk)`, value: s.flagged_orders.toString(), note: `${s.intervened_orders} net-positive actions` },
          { label: "Expected Prevented Fails", value: s.prevented_failures.toFixed(1), note: `${s.hold_back_count} held back for verify` },
          { label: "Action Cost", value: `₹${s.total_action_cost_inr.toLocaleString("en-IN")}`, note: "WhatsApp / UPI / Slot / Hold" },
          { label: "Net Benefit", value: `₹${s.total_net_benefit_inr.toLocaleString("en-IN")}`, note: "After subtracting action cost" },
        ].map((k) => (
          <div key={k.label} className="rounded-2xl border border-border bg-surface p-4">
            <div className="text-xs text-muted">{k.label}</div>
            <div className="mt-1 text-2xl font-bold font-mono text-ink">{k.value}</div>
            <div className="mt-0.5 text-[11px] text-muted">{k.note}</div>
          </div>
        ))}
      </div>

      <div className="rounded-2xl border border-border bg-surface overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border text-xs text-muted text-left">
              <th className="py-3 px-4 font-medium">Action (Mock Simulation)</th>
              <th className="py-3 px-4 font-medium text-right">Orders</th>
              <th className="py-3 px-4 font-medium text-right">Prevented Fails</th>
              <th className="py-3 px-4 font-medium text-right">Action Cost (₹)</th>
              <th className="py-3 px-4 font-medium text-right">Gross Saving (₹)</th>
              <th className="py-3 px-4 font-medium text-right">Net Benefit (₹)</th>
            </tr>
          </thead>
          <tbody>
            {summary.interventions_table.map((row) => (
              <tr key={row.action} className="border-b border-border/60 last:border-0">
                <td className="py-3 px-4 font-medium text-ink">{row.label}</td>
                <td className="py-3 px-4 text-right font-mono">{row.count}</td>
                <td className="py-3 px-4 text-right font-mono">{row.prevented_failures.toFixed(1)}</td>
                <td className="py-3 px-4 text-right font-mono text-rose-400">₹{row.total_cost_inr.toLocaleString("en-IN")}</td>
                <td className="py-3 px-4 text-right font-mono">₹{row.expected_saving_inr.toLocaleString("en-IN")}</td>
                <td className="py-3 px-4 text-right font-mono font-semibold text-emerald-500">
                  ₹{row.net_benefit_inr.toLocaleString("en-IN")}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
