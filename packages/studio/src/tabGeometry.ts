import type { EditorMeasure } from '@voxsplit/score-core'

export function tabMarkLift(measure: EditorMeasure) {
  let height = 0
  for (const n of measure.notes) {
    let h = n.tuplet ? 20 : 0
    for (const id of n.ornaments) h += 25 * (n.ornamentStyles?.[id]?.size ?? 1)
    height = Math.max(height, h)
  }
  return Math.max(0, height - 16)
}

export function tabBeatX(measure: { x: number; width: number }, beat: number, beatCount: number): number {
  const slot = Math.max(20, measure.width) / Math.max(1, beatCount)
  return measure.x + (beat + 0.5) * slot
}

export function tabNoteX(
  measure: { x: number; width: number },
  beat: number,
  rank: number,
  count: number,
  beatCount: number,
): number {
  const slot = Math.max(20, measure.width) / Math.max(1, beatCount)
  const whole = Math.floor(beat + 1e-6)
  const frac = beat - whole

  const within = count <= 1 ? 0.5 + frac * 0.5 : (rank + 1) / (count + 1)
  return measure.x + (whole + within) * slot
}

export const TAB_HEADER_WIDTH = 34

export const TAB_LINE_GAP = 13.6

export const TAB_ROW_STEP = 157

export const TAB_FRAME_LIFT = 40

export const MELODY_LYRIC_TOP = 26
export const MELODY_LYRIC_H = 22
export const MELODY_LYRIC_STEP = 32

export function connectionArcPath(ax: number, bx: number, baseY: number): string | null {
  const scale = 1140 / 800
  const left = Math.min(ax, bx) + scale
  const right = Math.max(ax, bx) - scale
  const w = right - left
  if (w <= 2) return null
  const dx = Math.min(12 * scale, w / 2)
  const h = Math.max(3 * scale, Math.min(7 * scale, w * 0.18))
  const x1 = left
  const x2 = right
  return `M ${x1} ${baseY} C ${x1 + dx * 0.12} ${baseY - h * 0.52} ${x1 + dx * 0.5} ${baseY - h} ${x1 + dx} ${baseY - h} L ${x2 - dx} ${baseY - h} C ${x2 - dx * 0.5} ${baseY - h} ${x2 - dx * 0.12} ${baseY - h * 0.52} ${x2} ${baseY}`
}

export function tabTieCrescent(sx: number, sy: number, ex: number | null, ey?: number): string | null {
  const a = ex===null?sx-9:sx
  const b = ex??sx+9
  if(a===b)return null
  const y=Math.min(sy,ey??sy)-9
  const lift=Math.min(18,Math.max(7,Math.sqrt(Math.abs(a-b))*1.8))
  const c=(a+b)/2
  return 'M '+a+' '+y+' Q '+c+' '+(y-lift)+' '+b+' '+y+' Q '+c+' '+(y-lift+3)+' '+a+' '+y+' Z'
}

export function connectionInkTop(y: number, dots: number): number {
  return dots > 0 ? y - 24 - (dots - 1) * 5.3 : y - 20
}

export const melodyLyricBlockHeight = (lines: number) =>
  MELODY_LYRIC_TOP + (Math.max(1, lines) - 1) * MELODY_LYRIC_STEP + MELODY_LYRIC_H
