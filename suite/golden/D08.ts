export function allocate(totalCents: number, weights: number[]): number[] {
  if (!Number.isSafeInteger(totalCents)) throw new RangeError("totalCents must be an integer");
  if (!Array.isArray(weights) || weights.length === 0) throw new RangeError("weights required");
  for (const w of weights) if (typeof w !== "number" || !Number.isFinite(w) || w < 0) throw new RangeError("bad weight");
  const sum = weights.reduce((a, b) => a + b, 0);
  if (!(sum > 0)) throw new RangeError("weights sum to zero");
  const abs = Math.abs(totalCents);
  const base = weights.map(w => Math.floor((abs * w) / sum));
  const rem = weights.map((w, i) => (abs * w) / sum - base[i]);
  let left = abs - base.reduce((a, b) => a + b, 0);
  const order = weights.map((_, i) => i).sort((a, b) => rem[b] - rem[a] || a - b);
  for (let k = 0; left > 0; k++, left--) base[order[k]] += 1;
  return totalCents < 0 ? base.map(x => (x === 0 ? 0 : -x)) : base;
}
