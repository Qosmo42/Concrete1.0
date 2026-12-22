import { useState } from "react";
import type { SimResult } from "../../engine/seir";

interface InfectionChartProps {
  sim: SimResult;
  baseline?: SimResult;
  showIntervention?: boolean;
}

function niceCeil(val: number): number {
  if (val <= 10) return 10;
  const exp = Math.floor(Math.log10(val));
  const base = Math.pow(10, exp);
  const f = val / base;
  if (f <= 1.2) return 1.2 * base;
  if (f <= 1.5) return 1.5 * base;
  if (f <= 2) return 2 * base;
  if (f <= 2.5) return 2.5 * base;
  if (f <= 3) return 3 * base;
  if (f <= 4) return 4 * base;
  if (f <= 5) return 5 * base;
  if (f <= 6) return 6 * base;
  if (f <= 8) return 8 * base;
  return 10 * base;
}

export function InfectionChart({
  sim,
  baseline,
  showIntervention = false,
}: InfectionChartProps) {
  const [hoverDay, setHoverDay] = useState<number | null>(null);

  const W = 680;
  const H = 310;
  const pad = { top: 28, right: 24, bottom: 38, left: 52 };
  const plotW = W - pad.left - pad.right;
  const plotH = H - pad.top - pad.bottom;

  const maxY = niceCeil(
    Math.max(
      ...sim.I,
      ...sim.E,
      ...(showIntervention && baseline ? baseline.I : [0]),
      100
    ) * 1.08
  );

  const xOf = (day: number) => pad.left + (day / 300) * plotW;
  const yOf = (val: number) => pad.top + plotH - (val / maxY) * plotH;
  const pathOf = (arr: number[]) =>
    arr
      .map((v, i) => `${i === 0 ? "M" : "L"}${xOf(sim.t[i]).toFixed(1)},${yOf(v).toFixed(1)}`)
      .join(" ");

  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((f) => Math.round(f * maxY));
  const xTicks = [0, 50, 100, 150, 200, 250, 300];

  const handleMove = (e: React.MouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = ((e.clientX - rect.left) / rect.width) * W;
    if (relX < pad.left || relX > W - pad.right) {
      setHoverDay(null);
      return;
    }
    const day = Math.max(0, Math.min(300, Math.round(((relX - pad.left) / plotW) * 300)));
    setHoverDay(day);
  };

  const fmtK = (v: number) =>
    v >= 1000 ? `${(v / 1000).toFixed(v % 1000 === 0 ? 0 : 1)}k` : String(v);

  return (
    <figure className="w-full">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="w-full h-auto block select-none"
        role="img"
        aria-label="Exposed and infectious people over 300 days"
        onMouseMove={handleMove}
        onMouseLeave={() => setHoverDay(null)}
      >
        {yTicks.map((val) => {
          const y = yOf(val);
          return (
            <g key={val}>
              <line x1={pad.left} y1={y} x2={W - pad.right} y2={y} stroke="#E2DDD3" strokeWidth="1" />
              <text x={pad.left - 8} y={y + 4} textAnchor="end" className="font-mono fill-ink-soft" fontSize="10.5">
                {fmtK(val)}
              </text>
            </g>
          );
        })}

        {xTicks.map((day) => {
          const x = xOf(day);
          return (
            <g key={day}>
              <line x1={x} y1={pad.top + plotH} x2={x} y2={pad.top + plotH + 5} stroke="#B9B1A1" strokeWidth="1" />
              <text x={x} y={pad.top + plotH + 20} textAnchor="middle" className="font-mono fill-ink-soft" fontSize="10.5">
                {day === 0 ? "Day 0" : day}
              </text>
            </g>
          );
        })}

        <line x1={pad.left} y1={pad.top + plotH} x2={W - pad.right} y2={pad.top + plotH} stroke="#8B8477" strokeWidth="1.2" />

        {showIntervention && baseline && (
          <path d={pathOf(baseline.I)} fill="none" stroke="#7B8489" strokeWidth="1.6" strokeDasharray="5 4" />
        )}

        <path d={pathOf(sim.E)} fill="none" stroke="#9B7A2F" strokeWidth="1.9" strokeLinejoin="round" />
        <path d={pathOf(sim.I)} fill="none" stroke="#1D6B63" strokeWidth="2.4" strokeLinejoin="round" />

        <circle cx={xOf(sim.peakIDay)} cy={yOf(sim.peakI)} r="4" fill="#1D6B63" stroke="#F7F5F0" strokeWidth="1.5" />
        <text
          x={xOf(sim.peakIDay) + 8}
          y={Math.max(pad.top + 12, yOf(sim.peakI) - 6)}
          className="font-mono fill-ink"
          fontSize="10.5"
          fontWeight="600"
        >
          {`Peak ${Math.round(sim.peakI).toLocaleString()} (d${Math.round(sim.peakIDay)})`}
        </text>

        {hoverDay !== null && (
          <g>
            <line
              x1={xOf(hoverDay)}
              y1={pad.top}
              x2={xOf(hoverDay)}
              y2={pad.top + plotH}
              stroke="#14191D"
              strokeWidth="1"
              opacity="0.35"
            />
            <circle cx={xOf(hoverDay)} cy={yOf(sim.I[hoverDay])} r="3.8" fill="#1D6B63" />
            <g
              transform={`translate(${
                xOf(hoverDay) > W * 0.66 ? xOf(hoverDay) - 144 : xOf(hoverDay) + 10
              }, ${pad.top + 8})`}
            >
              <rect width="134" height="58" fill="#14191D" rx="2" />
              <text x="9" y="17" fill="#F7F5F0" className="font-mono" fontSize="10.5" fontWeight="600">
                {`Day ${hoverDay}`}
              </text>
              <text x="9" y="34" fill="#A9DDD7" className="font-mono" fontSize="10">
                {`I: ${Math.round(sim.I[hoverDay]).toLocaleString()}`}
              </text>
              <text x="9" y="49" fill="#E8D298" className="font-mono" fontSize="10">
                {`E: ${Math.round(sim.E[hoverDay]).toLocaleString()}`}
              </text>
            </g>
          </g>
        )}
      </svg>
      <figcaption className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-xs text-ink-soft font-mono">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3.5 h-0.5 bg-safe inline-block" /> Infectious (I)
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3.5 h-0.5 bg-[#9B7A2F] inline-block" /> Exposed (E)
        </span>
        {showIntervention && (
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3.5 border-t border-dashed border-[#7B8489] inline-block" /> No-action baseline (I)
          </span>
        )}
      </figcaption>
    </figure>
  );
}
