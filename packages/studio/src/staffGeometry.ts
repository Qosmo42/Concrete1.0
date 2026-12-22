import type { ClefInfo } from './bridge.js'

export const STAFF_LINE_GAP = 9
export const STAFF_HALF = STAFF_LINE_GAP / 2

const STEP_INDEX: Record<string, number> = { C: 0, D: 1, E: 2, F: 3, G: 4, A: 5, B: 6 }

export function firstLineDiatonic(clef: ClefInfo): number {
  if (clef.sign === 'F') return 24 - 2 * ((clef.line || 4) - 1)
  if (clef.sign === 'C') return 28 - 2 * ((clef.line || 3) - 1)
  if (clef.sign === 'G') return 32 - 2 * ((clef.line || 2) - 1)
  return 30
}

export const STAFF_KEY_CHOICES = [1, 2, 3, 4, 5, 6, 7, -1, -2, -3, -4, -5, -6, -7]

export function keySigGlyph(fifths: number): string {
  return fifths ? Math.abs(fifths)+(fifths>0?'♯':'♭') : 'C'
}
export const VOICE_COLORS = ['#1565ef', '#d57916', '#16866b', '#a34488']
export function voiceColor(voice: number): string {
  return VOICE_COLORS[Math.max(0, Math.min(3, (voice || 1) - 1))]
}

export function beatLayout(beats: number, beatType: number): { count: number; unit: number } {
  const total = (beats || 4) * (4 / (beatType || 4))
  const compound = beatType === 8 && beats >= 6 && beats % 3 === 0
  const unit = compound ? 1.5 : 4 / (beatType || 4)
  return { count: Math.max(1, Math.round(total / unit)), unit }
}

export const GRACE_LEAD = 30
export const GRACE_GAP = 30
export const GRACE_AFTER_GAP = 16

export const GRACE_STACK = 12

export const GRACE_AFTER_ADVANCE = 20

export function graceLeadWidth(note?: { grace: readonly { position: string }[] }): number {
  const count = note ? note.grace.filter(g => g.position === 'before').length : 0
  return count ? GRACE_LEAD + GRACE_STACK * (count - 1) : 0
}

export function graceAfterWidth(note?: { grace: readonly { position: string }[] }): number {
  const count = note ? note.grace.filter(g => g.position === 'after').length : 0
  return count ? GRACE_AFTER_ADVANCE + GRACE_STACK * (count - 1) : 0
}

export function stepOf(step: string, octave: number, clef: ClefInfo): number {
  return octave * 7 + (STEP_INDEX[step] ?? 0) - firstLineDiatonic(clef) + (clef.clefOctaveChange || 0) * 7
}
