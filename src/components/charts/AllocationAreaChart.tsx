import type { AllocOverTimeResult } from "../../engine/analysis";
import type { ZoneConfig } from "../../engine/seir";

interface AllocationAreaChartProps {
  result: AllocOverTimeResult;
  zones: ZoneConfig[];
  bedLimit: number;
  mode: "dynamic" | "static";
  selectedDay: number;
  onSelectDay?: (day: number) => void;
}

const ZONE_COLORS = ["#14191D", "#1D6B63", "#9B7A2F", "#C8C1B4"];

export function AllocationAreaChart({
  result,
  zones,
  bedLimit,
  mode,
  selectedDay,
  onSelectDay,
}: AllocationAreaChartProps) {
  const W = 680;
  const H = 290;
  const pad = { top: 28, right: 20, bottom: 34, left: 46 };
  const plotW = W - pad.left - pad.right;
  const plotH = H - pad.top - pad.bottom;

  const maxY = Math.max(
    bedLimit * 1.25,
    ...result.points.map((p) => p.demandTotal),
    100
  );
  const ceilY = Math.ceil(maxY / 50) * 50;

  const xOf = (d: number) => pad.left + (d / 300) * plotW;
  const yOf = (v: number) => pad.top + plotH - (v / ceilY) * plotH;

  // Compute stacked polygons for zones[0..n-1]
  const n = zones.length;
  const areaPaths: string[] = [];
  for (let r = 0; r < n; r++) {
    const topPts: string[] = [];
    const botPts: string[] = [];
    for (let i = 0; i < result.points.length; i += 2) {
      const pt = result.points[i];
      const given = mode === "dynamic" ? pt.givenDynamic : pt.givenStatic;
      let bot = 0;
      for (let k = 0; k < r; k++) bot += given[k];
      const top = bot + given[r];
      topPts.push(`${xOf(pt.day).toFixed(1)},${yOf(top).toFixed(1)}`);
      botPts.push(`${xOf(pt.day).toFixed(1)},${yOf(bot).toFixed(1)}`);
    }
    areaPaths.push(`M${topPts.join(" L")} L${botPts.reverse().join(" L")} Z`);
  }

  // Total demand line
  const demandLine = result.points
    .filter((_, i) => i % 2 === 0)
    .map((pt, i) => `${i === 0 ? "M" : "L"}${xOf(pt.day).toFixed(1)},${yOf(pt.demandTotal).toFixed(1)}`)
    .join(" ");

  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((f) => Math.round(f * ceilY));
  const xTicks = [0, 50, 100, 150, 200, 250, 300];

  const handleClick = (e: React.MouseEvent<SVGSVGElement>) => {
    if (!onSelectDay) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = ((e.clientX - rect.left) / rect.width) * W;
    if (relX < pad.left || relX > W - pad.right) return;
    const d = Math.max(0, Math.min(300, Math.round(((relX - pad.left) / plotW) * 300)));
    onSelectDay(d);
  };

  return (
    <figure className="w-full">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className={`w-full h-auto block select-none ${onSelectDay ? "cursor-crosshair" : ""}`}
        role="img"
        aria-label="Stacked area chart of hospital beds allocated per zone over 300 days"
        onClick={handleClick}
      >
        {yTicks.map((v) => (
          <g key={v}>
            <line x1={pad.left} y1={yOf(v)} x2={W - pad.right} y2={yOf(v)} stroke="#E2DDD3" strokeWidth="1" />
            <text x={pad.left - 7} y={yOf(v) + 4} textAnchor="end" className="font-mono fill-ink-soft" fontSize="10">
              {v}
            </text>
          </g>
        ))}

        {xTicks.map((d) => (
          <g key={d}>
            <line x1={xOf(d)} y1={pad.top + plotH} x2={xOf(d)} y2={pad.top + plotH + 4} stroke="#B9B1A1" strokeWidth="1" />
            <text x={xOf(d)} y={pad.top + plotH + 18} textAnchor="middle" className="font-mono fill-ink-soft" fontSize="10">
              {d === 0 ? "Day 0" : d}
            </text>
          </g>
        ))}

        {areaPaths.map((d, r) => (
          <path
            key={zones[r].id}
            d={d}
            fill={ZONE_COLORS[r % ZONE_COLORS.length]}
            fillOpacity={0.86}
          />
        ))}

        {/* Total demand outline (shows unmet above limit) */}
        <path d={demandLine} fill="none" stroke="#C83E2B" strokeWidth="1.6" strokeDasharray="3 2" />

        {/* Limit line */}
        <line
          x1={pad.left}
          y1={yOf(bedLimit)}
          x2={W - pad.right}
          y2={yOf(bedLimit)}
          stroke="#C83E2B"
          strokeWidth="1.6"
          strokeDasharray="6 4"
        />
        <text
          x={W - pad.right}
          y={yOf(bedLimit) - 5}
          textAnchor="end"
          className="font-mono fill-signal"
          fontSize="10"
          fontWeight="600"
        >
          Limit: {bedLimit}
        </text>

        {/* Selected day line */}
        <line
          x1={xOf(selectedDay)}
          y1={pad.top}
          x2={xOf(selectedDay)}
          y2={pad.top + plotH}
          stroke="#14191D"
          strokeWidth="1.2"
          opacity="0.7"
        />
        <text
          x={xOf(selectedDay)}
          y={pad.top - 8}
          textAnchor={selectedDay > 240 ? "end" : "middle"}
          className="font-mono fill-ink"
          fontSize="10"
          fontWeight="600"
        >
          d{selectedDay}
        </text>
      </svg>

      <figcaption className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs font-mono text-ink-soft">
        {zones.map((z, r) => (
          <span key={z.id} className="inline-flex items-center gap-1.5">
            <span
              className="w-3 h-2.5 inline-block"
              style={{ backgroundColor: ZONE_COLORS[r % ZONE_COLORS.length] }}
            />
            {z.name}
          </span>
        ))}
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3.5 border-t border-dashed border-signal inline-block" /> Total demand / limit
        </span>
      </figcaption>
    </figure>
  );
}
