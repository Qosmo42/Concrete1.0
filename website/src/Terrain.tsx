import { useEffect, useRef } from "react";

type Point = [number, number];
const peaks = [
  [-0.13, -0.24, 191, 0.31, 0.36],
  [-0.53, 0.39, 99, 0.29, 0.26],
  [0.54, 0.28, 112, 0.3, 0.34],
  [0.54, -0.58, 68, 0.32, 0.3],
  [-0.72, -0.68, 42, 0.26, 0.23],
];
function height(x: number, y: number) {
  const h = peaks.reduce(
    (s, [u, v, z, a, b]) =>
      s + z * Math.exp(-(((x - u) / a) ** 2 + ((y - v) / b) ** 2)),
    0,
  );
  return (
    h *
      (1 +
        0.051 * Math.sin(x * 15 + y * 6) +
        0.035 * Math.cos(y * 17 - x * 6) +
        0.018 * Math.cos(y * 31 + x * 10)) +
    2 * Math.sin(x * 8 + y * 4)
  );
}
function project(x: number, y: number, z = height(x, y)): Point {
  return [350 + 164 * (x - y), 304 + 85 * (x + y) - z];
}
const labels: [number, number, string, number][] = [
  [-0.53, 0.39, "cli.ts", 48],
  [-0.13, -0.24, "index.ts", 50],
  [0.54, 0.28, "task.ts", -52],
  [0.54, -0.58, "parser.ts", 46],
];
function draw(ctx: CanvasRenderingContext2D, dark: boolean) {
  const paper = dark ? "#181a1b" : "#faf9f6",
    ink = dark ? "#bec2bf" : "#3e4543",
    hot = dark ? "#ff8b55" : "#ec5019";
  function path(
    points: Point[],
    color: string,
    alpha: number,
    width: number,
    fill = false,
  ) {
    ctx.beginPath();
    for (const [x, y] of points) ctx.lineTo(x, y);
    ctx.globalAlpha = alpha;
    if (fill) {
      ctx.fillStyle = color;
      ctx.fill();
    } else {
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.stroke();
    }
  }
  const n = 88;
  const at = (i: number, j: number): Point =>
    project((i * 2) / n - 1, (j * 2) / n - 1);
  ctx.setLineDash([2, 4]);
  for (let k = 0; k <= n; k += 13) {
    const x = (k * 2) / n - 1;
    path([project(x, -1.23, 0), project(x, 1.23, 0)], ink, 0.32, 0.7);
    path([project(-1.23, x, 0), project(1.23, x, 0)], ink, 0.32, 0.7);
  }
  ctx.setLineDash([]);
  for (let k = 0; k <= n; k += 13) {
    const p = project(1, (k * 2) / n - 1, 0),
      q = project((k * 2) / n - 1, 1, 0);
    for (const [x, y] of [p, q]) {
      path(
        [
          [x - 3, y],
          [x + 3, y],
        ],
        ink,
        0.75,
        0.9,
      );
      path(
        [
          [x, y - 3],
          [x, y + 3],
        ],
        ink,
        0.75,
        0.9,
      );
    }
  }
  for (let i = 0; i < n; i++) {
    const top = Array.from({ length: n + 1 }, (_, j) => at(i, j));
    const bottom = Array.from({ length: n + 1 }, (_, j) => at(i + 1, j));
    path([...top, ...bottom.slice().reverse()], paper, 1, 0, true);
    for (let j = 0; j < n; j++) {
      const z = height((i * 2) / n - 1, (j * 2) / n - 1);
      const a = top[j],
        b = top[j + 1],
        c = bottom[j + 1],
        d = bottom[j];
      const color = z > 132 ? hot : ink;
      const opacity = Math.min(0.83, 0.25 + z / 210);
      if (z > 125) path([a, b, c, d], hot, (z - 125) / 310, 0, true);
      path([b, c, d], color, opacity, 0.92);
      path([a, c], color, opacity * 0.48, 0.6);
    }
  }
}
export function Terrain({
  dark,
  files,
  active,
}: {
  dark: boolean;
  files: string[];
  active: number;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const ctx = ref.current!.getContext("2d")!;
    ctx.setTransform(2, 0, 0, 2, 0, 0);
    ctx.clearRect(0, 0, 700, 510);
    draw(ctx, dark);
  }, [dark]);
  const route = [
    [0, 1, 3, 2],
    [2, 0, 1, 3],
    [3, 1, 0, 2],
  ][active].map((i) => labels[i]);
  const path = route
    .slice(1)
    .flatMap(([x, y], i) => {
      const [a, b] = route[i];
      return Array.from({ length: 61 }, (_, j) =>
        project(a + ((x - a) * j) / 60, b + ((y - b) * j) / 60).join(","),
      );
    })
    .join(" ");
  return (
    <div className="terrain" aria-hidden="true">
      <canvas width="1400" height="1020" ref={ref} />
      <svg key={active} className="route" viewBox="0 0 700 510" fill="none">
        <polyline
          points={path}
          pathLength={1}
          stroke="var(--orange)"
          style={{ strokeWidth: 3 }}
        />
        {route.map(([u, v, label, rise], i) => {
          const [x, y] = project(u, v);
          return (
            <g className={"pin pin" + i} key={label}>
              <path d={`M${x},${y}v${-rise}`} stroke="var(--orange)" />
              <circle cx={x} cy={y} r={13} fill="var(--orange)" opacity=".16" />
              <circle
                cx={x}
                cy={y}
                r={7}
                fill="var(--orange)"
                stroke="var(--bg)"
              />
              <circle cx={x} cy={y} r={2.5} fill="white" />
            </g>
          );
        })}
      </svg>
      {route.map(([u, v, , rise], i) => {
        const [x, y] = project(u, v);
        return (
          <span
            key={files[i]}
            className={"pin pin" + i}
            style={{
              left: x / 7 + "%",
              top: (y - rise) / 5.1 + "%",
              transform: rise < 0 ? "translateX(-50%)" : undefined,
            }}
          >
            <b>{i + 1}</b>
            {files[i]}
          </span>
        );
      })}
    </div>
  );
}
