import { number, date } from "../api/client";
export default function QualityGauge({
  score,
}: {
  score?: number | string | null;
}) {
  const length = 2 * Math.PI * 68;
  return (
    <div className="gauge">
      <svg viewBox="0 0 164 164" aria-hidden>
        <defs>
          <linearGradient id="pulse">
            <stop stopColor="#FF00E5" />
            <stop offset=".45" stopColor="#9D4EDD" />
            <stop offset="1" stopColor="#00F5FF" />
          </linearGradient>
        </defs>
        <circle
          cx="82"
          cy="82"
          r="68"
          fill="none"
          stroke="#252746"
          strokeWidth="10"
        />
        <circle
          cx="82"
          cy="82"
          r="68"
          fill="none"
          stroke="url(#pulse)"
          strokeWidth="10"
          strokeLinecap="round"
          strokeDasharray={length}
          strokeDashoffset={length * (1 - Number(score || 0) / 100)}
          transform="rotate(-90 82 82)"
        />
      </svg>
      <div>
        <strong>{number(score)}</strong>
        <small>Quality / 100</small>
      </div>
    </div>
  );
}
export function Trend({ items }: { items: any[] }) {
  if (!items.length) return <p>Complete a validation to see its score here.</p>;
  const left = 38,
    right = 502,
    top = 18,
    bottom = 141;
  const points = items.map((v, i) => [
    left + (i * (right - left)) / Math.max(items.length - 1, 1),
    bottom - ((bottom - top) * Number(v.overall_score)) / 100,
  ]);
  const ticks = [
    [100, top],
    [75, top + (bottom - top) * 0.25],
    [50, top + (bottom - top) * 0.5],
    [25, top + (bottom - top) * 0.75],
    [0, bottom],
  ];
  return (
    <>
      <svg
        className="trend"
        viewBox="0 0 520 190"
        role="img"
        aria-label="Quality score trend: Y-axis represents quality score from zero to one hundred; X-axis represents validation date"
      >
        {ticks.map(([value, y]) => (
          <g key={value}>
            <path
              d={"M " + left + " " + y + " H" + right}
              stroke="#33385a"
              strokeDasharray="5 4"
            />
            <text
              className="trend-axis-tick"
              x="34"
              y={Number(y) + 4}
              textAnchor="end"
            >
              {value}
            </text>
          </g>
        ))}
        <text
          className="trend-axis-label"
          x="12"
          y="80"
          textAnchor="middle"
          transform="rotate(-90 12 80)"
        >
          Quality score (0–100)
        </text>
        <polyline
          fill="none"
          stroke="#00F5FF"
          strokeWidth="3"
          points={points.map((x) => x.join(",")).join(" ")}
        />
        {points.map(([x, y], i) => (
          <circle key={i} cx={x} cy={y} r="5" stroke="#00F5FF" fill="#9D4EDD">
            <title>
              {date(items[i].created_at)} · Quality score {number(items[i].overall_score)} / 100
            </title>
          </circle>
        ))}
        <text
          className="trend-axis-label"
          x={(left + right) / 2}
          y="178"
          textAnchor="middle"
        >
          Validation date
        </text>
      </svg>
      <div className="row spread">
        <small>{date(items[0].created_at)}</small>
        <small>
          {items.length} validations · latest{" "}
          {number(items.at(-1).overall_score)} / 100
        </small>
      </div>
    </>
  );
}
