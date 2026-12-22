interface ShortfallBarChartProps {
  wsGreedy: number;
  wsEqual: number;
  wsProportional: number;
}

export function ShortfallBarChart({
  wsGreedy,
  wsEqual,
  wsProportional,
}: ShortfallBarChartProps) {
  const maxVal = Math.max(wsGreedy, wsEqual, wsProportional, 1);
  const rows = [
    {
      label: "Priority (greedy)",
      sub: "Optimal fractional knapsack",
      value: wsGreedy,
      color: "#1D6B63",
    },
    {
      label: "Equal split",
      sub: "Same cap per zone",
      value: wsEqual,
      color: "#9B7A2F",
    },
    {
      label: "Proportional split",
      sub: "Scaled to demand share",
      value: wsProportional,
      color: "#C83E2B",
    },
  ];

  return (
    <div className="space-y-4" role="img" aria-label="Comparison of weighted unmet demand across allocation strategies">
      {rows.map((row) => {
        const pct = Math.max(0, (row.value / maxVal) * 100);
        return (
          <div key={row.label}>
            <div className="flex items-baseline justify-between gap-4 mb-1.5">
              <div>
                <span className="text-sm font-medium text-ink">{row.label}</span>
                <span className="hidden sm:inline text-xs text-ink-soft ml-2">
                  {row.sub}
                </span>
              </div>
              <span className="font-mono text-sm font-semibold tabular-nums text-ink">
                {Math.round(row.value)}
              </span>
            </div>
            <div className="w-full h-3.5 bg-paper-warm border border-rule">
              <div
                className="h-full transition-all duration-300"
                style={{
                  width: `${pct.toFixed(1)}%`,
                  backgroundColor: row.color,
                }}
              />
            </div>
          </div>
        );
      })}
      <p className="text-xs font-mono text-ink-soft pt-1">
        Weighted unmet demand = &Sigma; w<sub>r</sub> &middot; max(D<sub>r</sub> &minus; x<sub>r</sub>, 0). Lower is better.
      </p>
    </div>
  );
}
