import { pcOfName } from './chordData.js'
import { GUITAR_CHORD_SHAPES, UKULELE_CHORD_SHAPES, type TabChordShape } from './chordShapes.js'

const QUALITY_SUFFIX: Record<string, string> = {
  '': 'major',
  m: 'minor',
  aug: 'aug',
  dim: 'dim',
  sus2: 'sus2',
  sus: 'sus4',
  sus4: 'sus4',
  '7': '7',
  M7: 'maj7',
  m7: 'm7',
  '7sus': '7sus4',
  'ø7': 'm7b5',
  'm7-5': 'm7b5',
  '7-5': '7b5',
  '9': '9',
  M9: 'maj9',
  m9: 'm9',
  '11': '11',
  '13': '13',
  '6': '6',
  m6: 'm6',
  add9: 'add9',
  '7-9': '7b9',
  '7+9': '7#9',
  '7alt': 'alt',
  M11: 'maj11',

  '11M': 'maj11',
  maj7: 'maj7',
  m7b5: 'm7b5',
}

const DB_KEYS = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B']

export function chordShape(root: string | undefined, quality: string | undefined, strings: number): TabChordShape | null {
  if (!root) return null
  const suffix = QUALITY_SUFFIX[quality || '']
  if (!suffix) return null
  const table = strings === 4 ? UKULELE_CHORD_SHAPES : strings === 6 ? GUITAR_CHORD_SHAPES : null
  if (!table) return null
  return table[`${DB_KEYS[pcOfName(root)]}|${suffix}`] || null
}

export const CHORD_CARD_SIZE = { width: 51.3, height: 59.5 }
