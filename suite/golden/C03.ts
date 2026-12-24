export function carveCrater(heights: number[], cx: number, cy: number, r: number): number[] {
  if (![cx, cy, r].every(Number.isFinite) || r <= 0) throw new RangeError("bad crater");
  return heights.map((h, x) => {
    const dx = x - cx;
    if (Math.abs(dx) >= r) return h;
    const half = Math.sqrt(r * r - dx * dx);
    const lo = Math.max(0, cy - half), hi = cy + half;
    return h - Math.max(0, Math.min(h, hi) - lo);
  });
}
