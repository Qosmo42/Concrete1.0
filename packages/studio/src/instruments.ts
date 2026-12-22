import type { InstrumentKind } from '@voxsplit/score-core'

export interface InstrumentPreset {
  key: InstrumentKind

  label: string

  scoreType: string

  hint: string

  tuning: number[]
}

const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']

export const INSTRUMENTS: Record<InstrumentKind, InstrumentPreset> = {
  guitar: {
    key: 'guitar',
    label: '吉他',
    scoreType: '吉他指弹谱',
    hint: '记录吉他指法与品位，适用于独奏与指弹。',

    tuning: [40, 45, 50, 55, 59, 64],
  },
  ukulele: {
    key: 'ukulele',
    label: '尤克里里',
    scoreType: '尤克里里谱',
    hint: '用四线谱记录扫弦和指弹，可自定义调弦。',

    tuning: [67, 60, 64, 69],
  },
  bass: {
    key: 'bass',
    label: '贝斯',
    scoreType: '贝斯谱',
    hint: '用四线谱记录低音声部的节奏和指法，可自定义调弦。',

    tuning: [28, 33, 38, 43],
  },
}

export const INSTRUMENT_LIST = [INSTRUMENTS.guitar, INSTRUMENTS.ukulele, INSTRUMENTS.bass]

export function noteName(midi: number): string {
  return `${NOTE_NAMES[((midi % 12) + 12) % 12]}${Math.floor(midi / 12) - 1}`
}

export function stringLabels(tuning: number[]): string[] {
  return [...tuning].reverse().map(noteName)
}

export function stringCount(tuning: number[]): number {
  return Math.max(1, tuning.length)
}

export function instrumentOf(tuning: number[], fallback: InstrumentKind = 'guitar'): InstrumentKind {
  const match = INSTRUMENT_LIST.find(item => item.tuning.length === tuning.length && item.tuning.every((midi, index) => midi === tuning[index]))
  if (match) return match.key
  return tuning.length === 4 ? 'ukulele' : fallback
}
