// A tiny dependency-free SVG line chart for the loss curves.

type Point = { step: number; value: number };

export default function LossChart({
  train,
  val,
  baseline,
}: {
  train: Point[];
  val: Point[];
  baseline?: number | null;
}) {
  const W = 300, H = 140, P = { l: 30, r: 8, t: 8, b: 20 };
  const all = [...train, ...val];
  if (all.length < 2) return <div className="flex h-[140px] items-center justify-center text-xs text-slate-400">no data yet</div>;

  const maxStep = Math.max(...all.map((p) => p.step), 1);
  const maxY = Math.max(...all.map((p) => p.value), baseline ?? 0);
  const minY = Math.min(...all.map((p) => p.value), 0);
  const x = (s: number) => P.l + (s / maxStep) * (W - P.l - P.r);
  const y = (v: number) => P.t + (1 - (v - minY) / (maxY - minY || 1)) * (H - P.t - P.b);
  const path = (pts: Point[]) => pts.map((p, i) => `${i ? "L" : "M"}${x(p.step).toFixed(1)},${y(p.value).toFixed(1)}`).join("");
  const ticks = [minY, (minY + maxY) / 2, maxY];

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="training and validation loss">
      {ticks.map((t) => (
        <g key={t}>
          <line x1={P.l} x2={W - P.r} y1={y(t)} y2={y(t)} stroke="#e2e8f0" />
          <text x={P.l - 4} y={y(t) + 3} fontSize="8" textAnchor="end" fill="#94a3b8">
            {t.toFixed(1)}
          </text>
        </g>
      ))}
      {baseline != null && (
        <>
          <line x1={P.l} x2={W - P.r} y1={y(baseline)} y2={y(baseline)} stroke="#a78bfa" strokeDasharray="3 3" />
          <text x={W - P.r} y={y(baseline) - 3} fontSize="8" textAnchor="end" fill="#8b5cf6">
            random guess ln(V)
          </text>
        </>
      )}
      <path d={path(train)} fill="none" stroke="#0f172a" strokeWidth="1.5" />
      <path d={path(val)} fill="none" stroke="#f59e0b" strokeWidth="1.5" />
      {val.map((p) => (
        <circle key={p.step} cx={x(p.step)} cy={y(p.value)} r="1.8" fill="#f59e0b" />
      ))}
      <text x={P.l} y={H - 5} fontSize="8" fill="#94a3b8">0</text>
      <text x={W - P.r} y={H - 5} fontSize="8" textAnchor="end" fill="#94a3b8">step {maxStep}</text>
    </svg>
  );
}
