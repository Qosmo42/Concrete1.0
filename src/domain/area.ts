import { positive } from "./calculations";
import type { Clause } from "./model";

export type Point = { x: number; y: number };

// 正 X 向右，正 Y 沿作者给出的朝向。示意点保留实际米数，缩放只影响绘制。
export function areaGeometry(v: Clause["values"]) {
  const line = v.shape === "直线", ring = v.shape === "环形", fan = v.shape === "扇形";
  const size = line ? v.length : ring ? v.outer : v.radius;
  if (!positive(size) || (line && !positive(v.width)) ||
    (ring && !(positive(v.inner) && +v.inner < +size)) ||
    (fan && !(positive(v.angle) && +v.angle <= 360))) return;

  const radius = +size;
  const halfWidth = line ? +v.width / 2 : 0;
  const inner = ring ? +v.inner : 0;
  const halfAngle = fan ? +v.angle * Math.PI / 360 : Math.PI;
  const extent = Math.max(radius, halfWidth);

  function contains(p: Point) {
    if (line) return Math.abs(p.x) <= halfWidth && p.y >= 0 && p.y <= radius;
    const distance = Math.hypot(p.x, p.y);
    if (distance > radius || distance < inner) return false;
    return !fan || !distance || Math.abs(Math.atan2(p.x, p.y)) <= halfAngle;
  }

  return { line, radius, inner, halfWidth, halfAngle, extent, contains };
}

export function sampleCoordinates(x: string, y: string): Point | undefined {
  const numeric = (s: string) => /^[+-]?(?:\d+(?:\.\d+)?|\.\d+)$/.test(s.trim()) && Number.isFinite(+s);
  if (numeric(x) && numeric(y)) return { x: +x, y: +y };
}
