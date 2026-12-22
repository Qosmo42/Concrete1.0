import type { InterventionGridResult } from "../../engine/analysis";

interface InterventionHeatmapProps {
  grid: InterventionGridResult;
  bedLimit: number;
  selected: { day: number; cut: number } | null;
  onSelect: (day: number, cut: number) => void;
}

export function InterventionHeatmap({
  grid,
  bedLimit,
  selected,
  onSelect,
}: InterventionHeatmapProps) {
  const { days, cuts, peakGrid } = grid;
  const W = 680;
  const H = 310;
  const pad = { top: 18, right: 20, bottom: 42, left: 52 };
  const plotW = W - pad.left - pad.right;
  const plotH = H - pad.top - pad.bottom;

  const cw = plotW / days.length;
  const ch = plotH / cuts.length;

  const colorFor = (peak: number) => {
    const ratio = peak / Math.max(1, bedLimit);
    if (ratio <= 0.5) return "#1D6B63";
    if (ratio <= 0.8) return "#53948B";
    if (ratio <= 1.0) return "#A7CBC5";
    if (ratio <= 1.15) return "#E3A79B";
    if (ratio <= 1.3) return "#D46E5A";
    return "#C83E2B";
  };

  return (
    <figure className="w-full">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="w-full h-auto block select-none"
        role="img"
        aria-label="Heatmap of peak hospital beds by intervention start day and transmission cut strength"
      >
        {cuts.map((cut, ci) => {
          // Put 60% at the top, 0% at the bottom
          const y = pad.top + (cuts.length - 1 - ci) * ch;
          return days.map((day, di) => {
            const x = pad.left + di * cw;
            const peak = peakGrid[ci][di];
            const isPass = peak <= bedLimit;
            const isSel = selected && selected.day === day && selected.cut === cut;
            return (
              <g
                key={`${ci}-${di}`}
                onClick={() => onSelect(day, cut)}
                className="cursor-pointer"
              >
                <rect
                  x={x}
                  y={y}
                  width={cw - 0.8}
                  height={ch - 0.8}
                  fill={colorFor(peak)}
                  stroke={isSel ? "#14191D" : isPass ? "rgba(255,255,255,0.25)" : "transparent"}
                  strokeWidth={isSel ? 2.2 : 0.6}
                >
                  <title>{`Day ${day}, ${cut}% cut -> peak ${Math.round(peak)} beds (${isPass ? "under limit" : "over limit"})`}</title>
                </rect>
              </g>
            );
          });
        })}

        {/* Y axis labels */}
        {cuts.filter((c) => c % 15 === 0).map((cut) => {
          const ci = cuts.indexOf(cut);
          const y = pad.top + (cuts.length - 1 - ci) * ch + ch / 2 + 3;
          return (
            <text key={cut} x={pad.left - 8} y={y} textAnchor="end" className="font-mono fill-ink-soft" fontSize="10">
              {cut}%
            </text>
          );
        })}

        {/* X axis labels */}
        {days.filter((d) => d % 30 === 0).map((day) => {
          const di = days.indexOf(day);
          const x = pad.left + di * cw + cw / 2;
          return (
            <text key={day} x={x} y={pad.top + plotH + 16} textAnchor="middle" className="font-mono fill-ink-soft" fontSize="10">
              d{day}
            </text>
          );
        })}

        <text x={pad.left + plotW / 2} y={H - 6} textAnchor="middle" className="font-mono fill-ink-muted" fontSize="10.5">
          Intervention start day (0–150)
        </text>
        <text
          x={14}
          y={pad.top + plotH / 2}
          textAnchor="middle"
          className="font-mono fill-ink-muted"
          fontSize="10.5"
          transform={`rotate(-90 14 ${pad.top + plotH / 2})`}
        >
          Transmission cut (%)
        </text>
      </svg>
      <figcaption className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-mono text-ink-soft">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3 h-2.5 bg-[#1D6B63] inline-block" /> Well below limit
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3 h-2.5 bg-[#A7CBC5] inline-block" /> Just under limit
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3 h-2.5 bg-[#C83E2B] inline-block" /> Over {bedLimit}-bed limit
        </span>
        <span className="text-ink-muted">Click any cell to apply.</span>
      </figcaption>
    </figure>
  );
}
