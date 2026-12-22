import type { CasePoint, FitResult } from "../../engine/analysis";

interface FitDataChartProps {
  points: CasePoint[];
  fit: FitResult;
}

export function FitDataChart({ points, fit }: FitDataChartProps) {
  const W = 580;
  const H = 240;
  const pad = { top: 20, right: 20, bottom: 32, left: 46 };
  const plotW = W - pad.left - pad.right;
  const plotH = H - pad.top - pad.bottom;

  const minD = Math.min(...points.map((p) => p.day));
  const maxD = Math.max(minD + 1, ...points.map((p) => p.day));
  const maxY = Math.max(
    10,
    ...points.map((p) => p.newCases),
    ...fit.predicted.map((p) => p.newCases)
  ) * 1.15;

  const xOf = (d: number) => pad.left + ((d - minD) / (maxD - minD)) * plotW;
  const yOf = (v: number) => pad.top + plotH - (v / maxY) * plotH;

  const line = fit.predicted
    .map((p, i) => `${i === 0 ? "M" : "L"}${xOf(p.day).toFixed(1)},${yOf(p.newCases).toFixed(1)}`)
    .join(" ");

  return (
    <figure className="w-full">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="w-full h-auto block select-none"
        role="img"
        aria-label="Observed daily new cases versus fitted SEIR model curve"
      >
        {[0, 0.5, 1].map((f) => {
          const val = Math.round(f * maxY);
          return (
            <g key={f}>
              <line x1={pad.left} y1={yOf(val)} x2={W - pad.right} y2={yOf(val)} stroke="#E2DDD3" strokeWidth="1" />
              <text x={pad.left - 7} y={yOf(val) + 4} textAnchor="end" className="font-mono fill-ink-soft" fontSize="10">
                {val}
              </text>
            </g>
          );
        })}
        <path d={line} fill="none" stroke="#1D6B63" strokeWidth="2.2" />
        {points.map((p, i) => (
          <circle key={i} cx={xOf(p.day)} cy={yOf(p.newCases)} r="3.2" fill="#14191D" />
        ))}
        <text x={pad.left} y={pad.top + plotH + 18} className="font-mono fill-ink-soft" fontSize="10">
          Day {minD}
        </text>
        <text x={W - pad.right} y={pad.top + plotH + 18} textAnchor="end" className="font-mono fill-ink-soft" fontSize="10">
          Day {maxD}
        </text>
      </svg>
      <figcaption className="mt-1.5 flex gap-4 text-xs font-mono text-ink-soft">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-ink inline-block" /> Data points
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3.5 h-0.5 bg-safe inline-block" /> Fitted model (β = {fit.fittedBeta.toFixed(3)})
        </span>
      </figcaption>
    </figure>
  );
}
