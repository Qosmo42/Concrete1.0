/** New camera distance after a zoom button press. */
export function zoomDistance(current: number, dir: 'in' | 'out', min: number, max: number, factor = 0.78): number {
  const next = dir === 'in' ? current * factor : current / factor
  return Math.min(max, Math.max(min, next))
}
