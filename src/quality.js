// Rendering quality tiers and how one is picked. Pure, unit-tested.

export const TIERS = {
  high: { label: 'High', pixelRatio: 2, shadowMap: 4096, ao: true, bloom: true, smaa: true, interiors: true },
  medium: { label: 'Medium', pixelRatio: 1.5, shadowMap: 2048, ao: false, bloom: true, smaa: true, interiors: true },
  low: { label: 'Low', pixelRatio: 1, shadowMap: 1024, ao: false, bloom: false, smaa: false, interiors: false },
};
export const TIER_ORDER = ['low', 'medium', 'high'];

/** Initial tier from coarse device hints. Unknown values count as "capable". */
export function pickTier({ coarsePointer = false, cores = 8, memoryGB = 8, smallScreen = false } = {}) {
  if (coarsePointer || smallScreen) return cores >= 8 && memoryGB >= 6 ? 'medium' : 'low';
  if (cores <= 4 || memoryGB <= 4) return 'medium';
  return 'high';
}

/**
 * Adaptive step: given recent frame times (ms), return the tier to use.
 * Steps down when frames are consistently slow; never steps up automatically.
 */
export function adaptTier(current, frameTimes, { slowMs = 30, minSamples = 45 } = {}) {
  if (!Array.isArray(frameTimes) || frameTimes.length < minSamples) return current;
  const sorted = frameTimes.slice().sort((a, b) => a - b);
  const median = sorted[Math.floor(sorted.length / 2)];
  const i = TIER_ORDER.indexOf(current);
  return median > slowMs && i > 0 ? TIER_ORDER[i - 1] : current;
}
