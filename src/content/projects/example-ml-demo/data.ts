// Seeded random numbers and the two-spirals toy dataset.
export function mulberry32(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const TURNS = 1.25;
const clamp = (v: number) => Math.max(-1, Math.min(1, v));

/** Two interleaved spirals in [-1, 1]², labelled 0 and 1. */
export function makeSpirals(nPerClass: number, seed: number): { x: [number, number]; y: 0 | 1 }[] {
  const rng = mulberry32(seed);
  const out: { x: [number, number]; y: 0 | 1 }[] = [];
  for (const y of [0, 1] as const) {
    for (let i = 0; i < nPerClass; i++) {
      const t = (0.15 + 0.85 * rng()) * TURNS * 2 * Math.PI;
      const r = (t / (TURNS * 2 * Math.PI)) * 0.9;
      const angle = t + y * Math.PI;
      const noise = () => (rng() - 0.5) * 0.04;
      out.push({ x: [clamp(r * Math.cos(angle) + noise()), clamp(r * Math.sin(angle) + noise())], y });
    }
  }
  return out;
}
