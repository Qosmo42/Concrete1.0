import { useState } from "react";
import type { SimResult } from "../../engine/seir";

export interface OverlayCurve {
  label: string;
  data: number[];
  color: string;
  dashed?: boolean;
}

interface BedsChartProps {
  sim: SimResult;
  baseline?: SimResult;
  bedLimit: number;
  leadTime: number;
  showIntervention?: boolean;
  overlayCurves?: OverlayCurve[];
  selectedDay?: number | null;
  onSelectDay?: (day: number) => void;
  compact?: boolean;
  animate?: boolean;
  ariaLabel?: string;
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

export function BedsChart({
  sim,
  baseline,
  bedLimit,
  leadTime,
  showIntervention = false,
  overlayCurves = [],
  selectedDay = null,
  onSelectDay,
  compact = false,
  animate = false,
  ariaLabel = "Hospital beds needed versus available limit over 300 days",
}: BedsChartProps) {
  const [hoverDay, setHoverDay] = useState<number | null>(null);

  const W = compact ? 560 : 680;
  const H = compact ? 290 : 340;
  const pad = { top: 42, right: 24, bottom: 38, left: 46 };
  const plotW = W - pad.left - pad.right;
  const plotH = H - pad.top - pad.bottom;

  const maxOverlay =
    overlayCurves.length > 0
      ? Math.max(...overlayCurves.flatMap((c) => c.data))
      : 0;
  const maxData = Math.max(
    ...sim.H,
    ...(showIntervention && baseline ? baseline.H : [0]),
    maxOverlay,
    bedLimit * 1.18,
    100
  );
  const maxY = niceCeil(maxData);

  const xOf = (day: number) => pad.left + (day / 300) * plotW;
  const yOf = (val: number) => pad.top + plotH - (val / maxY) * plotH;

  const curvePath = (arr: number[]) =>
    arr
      .map((v, i) => `${i === 0 ? "M" : "L"}${xOf(sim.t[i]).toFixed(1)},${yOf(v).toFixed(1)}`)
      .join(" ");

  // Build overload polygon (area above bedLimit)
  const overloadPaths: string[] = [];
  let seg: Array<[number, number]> = [];
  for (let i = 0; i < sim.t.length; i++) {
    const d = sim.t[i];
    const hv = sim.H[i];
    if (hv > bedLimit) {
      seg.push([xOf(d), yOf(hv)]);
    } else if (seg.length > 0) {
      const startX = seg[0][0];
      const endX = seg[seg.length - 1][0];
      const limY = yOf(bedLimit);
      overloadPaths.push(
        `M${startX.toFixed(1)},${limY.toFixed(1)} ` +
          seg.map(([x, y]) => `L${x.toFixed(1)},${y.toFixed(1)}`).join(" ") +
          ` L${endX.toFixed(1)},${limY.toFixed(1)} Z`
      );
      seg = [];
    }
  }
  if (seg.length > 0) {
    const startX = seg[0][0];
    const endX = seg[seg.length - 1][0];
    const limY = yOf(bedLimit);
    overloadPaths.push(
      `M${startX.toFixed(1)},${limY.toFixed(1)} ` +
        seg.map(([x, y]) => `L${x.toFixed(1)},${y.toFixed(1)}`).join(" ") +
        ` L${endX.toFixed(1)},${limY.toFixed(1)} Z`
    );
  }

  const limitY = yOf(bedLimit);
  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((f) => Math.round(f * maxY));
  const xTicks = [0, 50, 100, 150, 200, 250, 300];

  const handleMove = (e: React.MouseEvent<SVGSVGElement>) => {
    if (compact) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = ((e.clientX - rect.left) / rect.width) * W;
    if (relX < pad.left || relX > W - pad.right) {
      setHoverDay(null);
      return;
    }
    const day = Math.max(0, Math.min(300, Math.round(((relX - pad.left) / plotW) * 300)));
    setHoverDay(day);
  };

  const handleClick = (e: React.MouseEvent<SVGSVGElement>) => {
    if (compact || !onSelectDay) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = ((e.clientX - rect.left) / rect.width) * W;
    if (relX < pad.left || relX > W - pad.right) return;
    const day = Math.max(0, Math.min(300, Math.round(((relX - pad.left) / plotW) * 300)));
    onSelectDay(day);
  };

  const activeDay = hoverDay ?? selectedDay;

  const peakX = xOf(sim.peakHDay);
  const peakY = yOf(sim.peakH);
  const overStartDay = sim.overStart !== null ? Math.round(sim.overStart) : null;
  const buildByDay = overStartDay !== null ? Math.max(0, overStartDay - leadTime) : null;

  return (
    <figure className="w-full">
      <div className="relative">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className={`w-full h-auto block select-none ${onSelectDay && !compact ? "cursor-crosshair" : ""}`}
          role="img"
          aria-label={ariaLabel}
          onMouseMove={handleMove}
          onMouseLeave={() => setHoverDay(null)}
          onClick={handleClick}
        >
          {/* Horizontal gridlines */}
          {yTicks.map((val) => {
            const y = yOf(val);
            return (
              <g key={val}>
                <line
                  x1={pad.left}
                  y1={y}
                  x2={W - pad.right}
                  y2={y}
                  stroke="#E2DDD3"
                  strokeWidth="1"
                />
                <text
                  x={pad.left - 8}
                  y={y + 4}
                  textAnchor="end"
                  className="font-mono fill-ink-soft"
                  fontSize="10.5"
                >
                  {val}
                </text>
              </g>
            );
          })}

          {/* X-axis ticks */}
          {xTicks.map((day) => {
            const x = xOf(day);
            return (
              <g key={day}>
                <line
                  x1={x}
                  y1={pad.top + plotH}
                  x2={x}
                  y2={pad.top + plotH + 5}
                  stroke="#B9B1A1"
                  strokeWidth="1"
                />
                <text
                  x={x}
                  y={pad.top + plotH + 20}
                  textAnchor="middle"
                  className="font-mono fill-ink-soft"
                  fontSize="10.5"
                >
                  {day === 0 ? "Day 0" : day}
                </text>
              </g>
            );
          })}

          {/* Baseline axis */}
          <line
            x1={pad.left}
            y1={pad.top + plotH}
            x2={W - pad.right}
            y2={pad.top + plotH}
            stroke="#8B8477"
            strokeWidth="1.2"
          />

          {/* Overload shaded area */}
          {overloadPaths.map((d, idx) => (
            <path
              key={idx}
              d={d}
              fill="#C83E2B"
              fillOpacity="0.22"
              className={animate ? "animate-overload" : undefined}
            />
          ))}

          {/* Build-by vertical guide */}
          {buildByDay !== null && (
            <g>
              <line
                x1={xOf(buildByDay)}
                y1={pad.top + 8}
                x2={xOf(buildByDay)}
                y2={pad.top + plotH}
                stroke="#14191D"
                strokeWidth="1"
                strokeDasharray="2 3"
                opacity="0.5"
              />
            </g>
          )}

          {/* Optional no-action baseline */}
          {showIntervention && baseline && overlayCurves.length === 0 && (
            <path
              d={curvePath(baseline.H)}
              fill="none"
              stroke="#7B8489"
              strokeWidth="1.6"
              strokeDasharray="5 4"
            />
          )}

          {/* Optional multi-scenario overlay curves */}
          {overlayCurves.map((curve) => (
            <path
              key={curve.label}
              d={curvePath(curve.data)}
              fill="none"
              stroke={curve.color}
              strokeWidth="1.8"
              strokeDasharray={curve.dashed ? "5 4" : undefined}
              opacity="0.88"
            />
          ))}

          {/* Bed limit line */}
          <line
            x1={pad.left}
            y1={limitY}
            x2={W - pad.right}
            y2={limitY}
            stroke="#C83E2B"
            strokeWidth="1.6"
            strokeDasharray="6 4"
          />
          <text
            x={W - pad.right}
            y={limitY - 6}
            textAnchor="end"
            className="font-mono fill-signal"
            fontSize="10.5"
            fontWeight="600"
          >
            {`Limit: ${bedLimit} beds`}
          </text>

          {/* Main beds curve */}
          <path
            d={curvePath(sim.H)}
            fill="none"
            stroke={sim.overStart !== null ? "#14191D" : "#1D6B63"}
            strokeWidth="2.4"
            strokeLinejoin="round"
            className={animate ? "animate-curve-draw" : undefined}
          />

          {/* Peak dot */}
          <circle
            cx={peakX}
            cy={peakY}
            r="4"
            fill={sim.overStart !== null ? "#C83E2B" : "#1D6B63"}
            stroke="#F7F5F0"
            strokeWidth="1.5"
          />

          {/* Hand-placed annotation: Beds run out here */}
          {overStartDay !== null && overStartDay < 210 && (
            <g>
              <line
                x1={xOf(overStartDay)}
                y1={limitY}
                x2={xOf(overStartDay) - 22}
                y2={limitY - 38}
                stroke="#C83E2B"
                strokeWidth="1"
              />
              <circle cx={xOf(overStartDay)} cy={limitY} r="3" fill="#C83E2B" />
              <text
                x={Math.max(pad.left + 4, xOf(overStartDay) - 26)}
                y={limitY - 42}
                textAnchor={xOf(overStartDay) > pad.left + 145 ? "end" : "start"}
                className="font-sans fill-signal"
                fontSize="11"
                fontWeight="600"
              >
                {`Beds run out, day ${overStartDay}`}
              </text>
            </g>
          )}

          {/* Peak annotation */}
          {peakX < W - pad.right - 20 && (
            <text
              x={peakX + 8}
              y={Math.max(pad.top + 12, peakY - 8)}
              textAnchor={peakX > W * 0.65 ? "end" : "start"}
              className="font-mono fill-ink"
              fontSize="10.5"
              fontWeight="600"
            >
              {`Peak ${Math.round(sim.peakH)} (d${Math.round(sim.peakHDay)})`}
            </text>
          )}

          {/* Build-by top annotation */}
          {buildByDay !== null && (
            <text
              x={xOf(buildByDay)}
              y={pad.top - 12}
              textAnchor={buildByDay > 220 ? "end" : "middle"}
              className="font-mono fill-ink"
              fontSize="10"
              fontWeight="600"
            >
              {`Build by d${buildByDay}`}
            </text>
          )}

          {/* Active hover or scrubbed day crosshair */}
          {activeDay !== null && (
            <g>
              <line
                x1={xOf(activeDay)}
                y1={pad.top}
                x2={xOf(activeDay)}
                y2={pad.top + plotH}
                stroke={hoverDay !== null ? "#14191D" : "#C83E2B"}
                strokeWidth={hoverDay !== null ? "1" : "1.4"}
                opacity={hoverDay !== null ? "0.35" : "0.75"}
              />
              <circle
                cx={xOf(activeDay)}
                cy={yOf(sim.H[activeDay])}
                r="4.2"
                fill={sim.H[activeDay] > bedLimit ? "#C83E2B" : "#1D6B63"}
                stroke="#F7F5F0"
                strokeWidth="1.5"
              />
              {hoverDay !== null && (
                <g
                  transform={`translate(${
                    xOf(hoverDay) > W * 0.66 ? xOf(hoverDay) - 134 : xOf(hoverDay) + 10
                  }, ${pad.top + 10})`}
                >
                  <rect width="124" height="44" fill="#14191D" rx="2" />
                  <text x="9" y="17" fill="#F7F5F0" className="font-mono" fontSize="10.5" fontWeight="600">
                    {`Day ${hoverDay}`}
                  </text>
                  <text x="9" y="34" fill="#E6E1D6" className="font-mono" fontSize="10.5">
                    {`${Math.round(sim.H[hoverDay])} beds`}
                    {sim.H[hoverDay] > bedLimit
                      ? ` (+${Math.round(sim.H[hoverDay] - bedLimit)})`
                      : ""}
                  </text>
                </g>
              )}
            </g>
          )}
        </svg>
      </div>
      <figcaption className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-xs text-ink-soft font-mono">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3.5 h-0.5 bg-ink inline-block" /> Beds needed
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3.5 border-t border-dashed border-signal inline-block" /> Bed limit ({bedLimit})
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3 h-2.5 bg-signal/25 border border-signal/40 inline-block" /> Overload zone
        </span>
        {showIntervention && overlayCurves.length === 0 && (
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3.5 border-t border-dashed border-[#7B8489] inline-block" /> No-action baseline
          </span>
        )}
        {overlayCurves.map((c) => (
          <span key={c.label} className="inline-flex items-center gap-1.5">
            <span
              className={`w-3.5 inline-block ${c.dashed ? "border-t border-dashed" : "h-0.5"}`}
              style={
                c.dashed
                  ? { borderColor: c.color }
                  : { backgroundColor: c.color }
              }
            />
            {c.label}
          </span>
        ))}
      </figcaption>
    </figure>
  );
}
