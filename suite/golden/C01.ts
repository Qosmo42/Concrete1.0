export function launchAngles(dx: number, dy: number, speed: number, g: number): number[] {
  for (const v of [dx, dy, speed, g]) if (!Number.isFinite(v)) throw new RangeError("non-finite input");
  if (dx <= 0 || speed <= 0 || g <= 0) throw new RangeError("dx, speed and g must be > 0");
  const v2 = speed * speed;
  const disc = v2 * v2 - g * (g * dx * dx + 2 * dy * v2);
  if (disc < 0) return [];
  const s = Math.sqrt(disc);
  const roots = new Set([(v2 - s) / (g * dx), (v2 + s) / (g * dx)]);
  return [...roots].map((t) => (Math.atan(t) * 180) / Math.PI).sort((a, b) => a - b);
}
