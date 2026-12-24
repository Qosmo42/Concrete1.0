// Bounded chord error for common mm-scale radii. Multiples of four keep
// cardinal points exact. Large parts and close-ups don't grow without limit.
export function circleSegments(radius) {
  const n = Math.PI / Math.acos(1 - Math.min(1, 0.025 / Math.max(0.025, radius)));
  return Math.max(48, Math.min(112, 4 * Math.ceil(n / 4)));
}
