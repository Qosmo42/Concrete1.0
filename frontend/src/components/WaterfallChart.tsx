"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { WaterfallStep } from "@/lib/types";

export function WaterfallChart({ waterfall }: { waterfall: WaterfallStep[] }) {
  // Build floating [bottom, top] ranges for a true additive waterfall
  let running = 0;
  const rows = waterfall
    .filter((w) => w.kind !== "summary")
    .map((w) => {
      if (w.kind === "total") {
        running = w.value;
        return {
          name: w.step,
          range: [0, w.value] as [number, number],
          display: w.value,
          fill: w.step === "Baseline" ? "#64748b" : "#14b8a6",
          kind: w.kind,
        };
      }
      const next = Math.max(0, running + w.value);
      const low = Math.min(running, next);
      const high = Math.max(running, next);
      running = next;
      return {
        name: w.step,
        range: [low, high] as [number, number],
        display: w.value,
        fill: w.value <= 0 ? "#10b981" : "#f43f5e",
        kind: w.kind,
      };
    });

  const saved = waterfall.find((w) => w.kind === "summary")?.value ?? 0;

  return (
    <div className="rounded-2xl border border-border bg-surface p-4 flex flex-col">
      <div className="flex items-center justify-between mb-2">
        <div>
          <h3 className="text-sm font-semibold text-ink">₹ Saved per Delivery Waterfall</h3>
          <p className="text-xs text-muted">
            Additive stage decomposition (identical day &amp; cost model)
          </p>
        </div>
        <span className="rounded-full bg-emerald-500/15 border border-emerald-500/30 px-2.5 py-0.5 text-xs font-mono font-semibold text-emerald-500">
          Net −₹{saved.toFixed(2)}
        </span>
      </div>

      <div className="h-60 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={rows} margin={{ top: 12, right: 10, left: -12, bottom: 4 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.18)" vertical={false} />
            <XAxis
              dataKey="name"
              tick={{ fill: "#94a3b8", fontSize: 11 }}
              axisLine={false}
              tickLine={false}
            />
            <YAxis
              tick={{ fill: "#94a3b8", fontSize: 11 }}
              axisLine={false}
              tickLine={false}
              tickFormatter={(v) => `₹${v}`}
            />
            <ReferenceLine y={0} stroke="#475569" />
            <Tooltip
              cursor={{ fill: "rgba(148,163,184,0.08)" }}
              contentStyle={{
                backgroundColor: "var(--surface)",
                borderColor: "var(--border)",
                borderRadius: 10,
                fontSize: 12,
                color: "var(--ink)",
              }}
              formatter={(_val: unknown, _name: unknown, props: { payload?: { display: number; kind: string } }) => {
                const p = props?.payload;
                if (!p) return ["", ""];
                if (p.kind === "total") return [`₹${p.display.toFixed(2)} / delivery`, "Cost"];
                return [`${p.display <= 0 ? "−" : "+"}₹${Math.abs(p.display).toFixed(2)} / delivery`, "Delta"];
              }}
            />
            <Bar dataKey="range" radius={[6, 6, 6, 6]} maxBarSize={56}>
              {rows.map((entry, idx) => (
                <Cell key={`cell-${idx}`} fill={entry.fill} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
