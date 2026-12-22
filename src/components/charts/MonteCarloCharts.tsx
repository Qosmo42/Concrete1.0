import type { MCResult } from "../../engine/analysis";

interface MCChartsProps {
  mc: MCResult;
  bedLimit: number;
}

export function MonteCarloBandChart({ mc, bedLimit }: MCChartsProps) {
  const W = 680;
  const H = 290;
  const pad = { top: 24, right: 20, bottom: 34, left: 48 };
  const plotW = W - pad.left - pad.right;
  const plotH = H - pad.top - pad.bottom;

  const maxY = Math.max(bedLimit * 1.25, ...mc.p90, 100);
  const ceilY = Math.ceil(maxY / 100) * 100;
  const xOf = (d: number) => pad.left + (d / 300) * plotW;
  const yOf = (v: number) => pad.top + plotH - (v / ceilY) * plotH;

  const topPts: string[] = [];
  const botPts: string[] = [];
  const medPts: string[] = [];
  for (let d = 0; d <= 300; d += 2) {
    topPts.push(`${xOf(d).toFixed(1)},${yOf(mc.p90[d]).toFixed(1)}`);
    botPts.push(`${xOf(d).toFixed(1)},${yOf(mc.p10[d]).toFixed(1)}`);
    medPts.push(`${d === 0 ? "M" : "L"}${xOf(d).toFixed(1)},${yOf(mc.p50[d]).toFixed(1)}`);
  }
  const bandPath = `M${topPts.join(" L")} L${botPts.reverse().join(" L")} Z`;
  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((f) => Math.round(f * ceilY));

  return (
    <figure className="w-full">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="w-full h-auto block select-none"
        role="img"
        aria-label="Monte Carlo 10th to 90th percentile uncertainty band for hospital beds needed"
      >
        {yTicks.map((v) => (
          <g key={v}>
            <line x1={pad.left} y1={yOf(v)} x2={W - pad.right} y2={yOf(v)} stroke="#E2DDD3" strokeWidth="1" />
            <text x={pad.left - 7} y={yOf(v) + 4} textAnchor="end" className="font-mono fill-ink-soft" fontSize="10">
              {v}
            </text>
          </g>
        ))}
        {[0, 50, 100, 150, 200, 250, 300].map((d) => (
          <text key={d} x={xOf(d)} y={pad.top + plotH + 18} textAnchor="middle" className="font-mono fill-ink-soft" fontSize="10">
            {d === 0 ? "Day 0" : d}
          </text>
        ))}
        <path d={bandPath} fill="#1D6B63" fillOpacity="0.22" />
        <path d={medPts.join(" ")} fill="none" stroke="#14191D" strokeWidth="2.2" />
        <line
          x1={pad.left}
          y1={yOf(bedLimit)}
          x2={W - pad.right}
          y2={yOf(bedLimit)}
          stroke="#C83E2B"
          strokeWidth="1.6"
          strokeDasharray="6 4"
        />
        <text x={W - pad.right} y={yOf(bedLimit) - 5} textAnchor="end" className="font-mono fill-signal" fontSize="10" fontWeight="600">
          Limit: {bedLimit}
        </text>
      </svg>
      <figcaption className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-xs font-mono text-ink-soft">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3 h-2.5 bg-safe/25 border border-safe/50 inline-block" /> 10–90th percentile band ({mc.runs} runs)
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3.5 h-0.5 bg-ink inline-block" /> Median (p50)
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3.5 border-t border-dashed border-signal inline-block" /> Bed limit ({bedLimit})
        </span>
      </figcaption>
    </figure>
  );
}

export function PeakHistogramChart({ mc, bedLimit }: MCChartsProps) {
  const W = 520;
  const H = 220;
  const pad = { top: 20, right: 16, bottom: 32, left: 36 };
  const plotW = W - pad.left - pad.right;
  const plotH = H - pad.top - pad.bottom;

  const minX = mc.bins[0].lo;
  const maxX = mc.bins[mc.bins.length - 1].hi;
  const maxC = Math.max(1, ...mc.bins.map((b) => b.count));
  const xOf = (v: number) => pad.left + ((v - minX) / Math.max(1, maxX - minX)) * plotW;
  const bw = plotW / mc.bins.length;

  return (
    <figure className="w-full">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="w-full h-auto block select-none"
        role="img"
        aria-label="Histogram of peak hospital beds across Monte Carlo runs"
      >
        {mc.bins.map((b, i) => {
          const h = (b.count / maxC) * plotH;
          const x = pad.left + i * bw;
          const mid = 0.5 * (b.lo + b.hi);
          const over = mid > bedLimit;
          return (
            <rect
              key={i}
              x={x + 1}
              y={pad.top + plotH - h}
              width={Math.max(1, bw - 2)}
              height={h}
              fill={over ? "#C83E2B" : "#1D6B63"}
              fillOpacity={0.82}
            />
          );
        })}
        <line x1={pad.left} y1={pad.top + plotH} x2={W - pad.right} y2={pad.top + plotH} stroke="#8B8477" strokeWidth="1" />
        {bedLimit >= minX && bedLimit <= maxX && (
          <g>
            <line
              x1={xOf(bedLimit)}
              y1={pad.top - 4}
              x2={xOf(bedLimit)}
              y2={pad.top + plotH}
              stroke="#14191D"
              strokeWidth="1.8"
              strokeDasharray="4 3"
            />
            <text x={xOf(bedLimit) + 4} y={pad.top + 8} className="font-mono fill-ink" fontSize="9.5" fontWeight="600">
              Limit {bedLimit}
            </text>
          </g>
        )}
        <text x={pad.left} y={pad.top + plotH + 18} className="font-mono fill-ink-soft" fontSize="9.5">
          {Math.round(minX)}
        </text>
        <text x={pad.left + plotW / 2} y={pad.top + plotH + 18} textAnchor="middle" className="font-mono fill-ink-soft" fontSize="9.5">
          Peak beds
        </text>
        <text x={W - pad.right} y={pad.top + plotH + 18} textAnchor="end" className="font-mono fill-ink-soft" fontSize="9.5">
          {Math.round(maxX)}
        </text>
      </svg>
    </figure>
  );
}
