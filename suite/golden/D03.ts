export type P = { id: string; x: number; y: number; vx: number; vy: number };
export function updateProjectiles(ps: P[], dt: number, groundY: number): P[] {
  const h = Math.min(Math.max(Number.isFinite(dt) ? dt : 0, 0), 0.05);
  const out: P[] = [];
  for (const p of ps) {
    const vy = p.vy - 9.81 * h;
    const n = { ...p, vy, x: p.x + p.vx * h, y: p.y + vy * h };
    if (n.y > groundY) out.push(n);
  }
  return out;
}
