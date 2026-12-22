import type { NoteType } from './bridge.js'

export interface KeyboardConfig {

  degreeKeys: Record<string, number>

  sharpKeys: string[]
  flatKeys: string[]

  octaveUpKeys: string[]
  octaveDownKeys: string[]

  durationKeys: Record<string, NoteType>

  restKey: string

  dotKey: string

  lineKey: string

  accidentalToggleKey: string

  playKey: string
  playFromStartKey: string

  undoKey: string
  redoKey: string

  escapeKey: string
}

export const DEFAULT_KEYBOARD: KeyboardConfig = {
  degreeKeys: { a: 1, s: 2, d: 3, f: 4, g: 5, h: 6, j: 7 },
  sharpKeys: ['w', 'e', 't', 'y', 'u'],
  flatKeys: [],
  octaveUpKeys: [']'],
  octaveDownKeys: ['['],
  durationKeys: { '1': 'whole', '2': 'half', '3': 'quarter', '4': 'eighth', '5': '16th' },
  restKey: '0',
  dotKey: '.',
  lineKey: '-',
  accidentalToggleKey: '\\',
  playKey: ' ',
  playFromStartKey: 'c',
  undoKey: 'z',
  redoKey: 'Z',
  escapeKey: 'Escape',
}

export interface KeyAction {
  type: 'degree' | 'sharp' | 'flat' | 'octave-up' | 'octave-down' | 'duration' | 'rest'
    | 'dot' | 'line' | 'accidental-toggle' | 'play' | 'play-from-start' | 'undo' | 'redo' | 'escape'
    | 'copy' | 'paste' | 'save'
    | 'nav-next' | 'nav-prev' | 'nav-measure' | 'delete'
    | 'none'
  value?: string | number
}

export function resolveKey(key: string, config: KeyboardConfig, modifiers: { ctrl: boolean; meta: boolean; shift: boolean }): KeyAction {
  if (modifiers.ctrl || modifiers.meta) {
    if (key === config.undoKey.toLowerCase()) return modifiers.shift ? { type: 'redo' } : { type: 'undo' }
    if (key === 'c') return { type: 'copy' }
    if (key === 'v') return { type: 'paste' }
    if (key === 's') return { type: 'save' }
    return { type: 'none' }
  }
  const lower = key.toLowerCase()
  if (lower in config.degreeKeys) return { type: 'degree', value: config.degreeKeys[lower] }
  if (config.sharpKeys.includes(lower)) return { type: 'sharp' }
  if (config.flatKeys.includes(lower)) return { type: 'flat' }
  if (config.octaveUpKeys.includes(key)) return { type: 'octave-up' }
  if (config.octaveDownKeys.includes(key)) return { type: 'octave-down' }
  if (lower in config.durationKeys) return { type: 'duration', value: config.durationKeys[lower] }
  if (key === config.restKey) return { type: 'rest' }
  if (key === config.dotKey) return { type: 'dot' }
  if (key === config.lineKey) return { type: 'line' }
  if (key === config.accidentalToggleKey) return { type: 'accidental-toggle' }
  if (key === config.playKey) return { type: 'play' }
  if (key === config.escapeKey) return { type: 'escape' }
  if (lower === config.playFromStartKey) return { type: 'play-from-start' }
  if (key === 'ArrowRight') return { type: 'nav-next' }
  if (key === 'ArrowLeft') return { type: 'nav-prev' }
  if (key === 'Tab') return { type: 'nav-measure' }
  if (key === 'Backspace') return { type: 'delete' }

  return { type: 'none' }
}

export function degreeToStep(degree: number, tonic: string): { step: string; alter: number } {
  const scale: Record<string, string[]> = {
    C: ['C', 'D', 'E', 'F', 'G', 'A', 'B'],
    G: ['G', 'A', 'B', 'C', 'D', 'E', 'F#'],
    D: ['D', 'E', 'F#', 'G', 'A', 'B', 'C#'],
    A: ['A', 'B', 'C#', 'D', 'E', 'F#', 'G#'],
    E: ['E', 'F#', 'G#', 'A', 'B', 'C#', 'D#'],
    B: ['B', 'C#', 'D#', 'E', 'F#', 'G#', 'A#'],
    'F#': ['F#', 'G#', 'A#', 'B', 'C#', 'D#', 'E#'],
    'C#': ['C#', 'D#', 'E#', 'F#', 'G#', 'A#', 'B#'],
    F: ['F', 'G', 'A', 'Bb', 'C', 'D', 'E'],
    Bb: ['Bb', 'C', 'D', 'Eb', 'F', 'G', 'A'],
    Eb: ['Eb', 'F', 'G', 'Ab', 'Bb', 'C', 'D'],
    Ab: ['Ab', 'Bb', 'C', 'Db', 'Eb', 'F', 'G'],
    Db: ['Db', 'Eb', 'F', 'Gb', 'Ab', 'Bb', 'C'],
    Gb: ['Gb', 'Ab', 'Bb', 'Cb', 'Db', 'Eb', 'F'],
    Cb: ['Cb', 'Db', 'Eb', 'Fb', 'Gb', 'Ab', 'Bb'],
  }
  const notes = scale[tonic] || scale.C
  const name = notes[(degree - 1 + 7) % 7]
  return { step: name[0], alter: name.includes('#') ? 1 : name.includes('b') ? -1 : 0 }
}
