export const lyricStep = (size: number) => Math.ceil(size * 1.42)
export const lyricStart = (size: number) => Math.max(34, 14 + size)
export const lyricEnd = (size: number, lines: number) =>
  lines ? lyricStart(size) + (lines - 1) * lyricStep(size) + Math.ceil(size * 0.4) : 0
export function lyricWidth(x: number, prev: number | undefined, next: number | undefined, fallback: number) {
  return Math.min(
    prev !== undefined && prev < x ? x - prev : fallback,
    next !== undefined && next > x ? next - x : fallback,
  )
}
