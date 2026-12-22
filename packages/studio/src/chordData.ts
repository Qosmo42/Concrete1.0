export const CHORD_QUALITIES = [
  { value: '', label: '大三 (无标记)' },
  { value: 'm', label: '小三 m' },
  { value: '7', label: '属七 7' },
  { value: 'maj7', label: '大七 maj7' },
  { value: 'm7', label: '小七 m7' },
  { value: 'dim', label: '减三 dim' },
  { value: 'aug', label: '增三 aug' },
  { value: 'sus2', label: '挂二 sus2' },
  { value: 'sus4', label: '挂四 sus4' },
  { value: 'add9', label: '加九 add9' },
  { value: 'm7b5', label: '半减七 m7♭5' },
  { value: 'dim7', label: '减七 dim7' },
  { value: '9', label: '属九 9' },
  { value: '9sus', label: '挂留九 9sus' },
  { value: 'M9', label: '大九 M9' },
  { value: 'm9', label: '小九 m9' },
  { value: '11', label: '十一 11' },
  { value: '13', label: '十三 13' },
]

const DEGREE_ROOTS: Record<string, string[]> = {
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

export const CHORD_ROOTS = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B']

export const scaleTones = (tonic: string): string[] => DEGREE_ROOTS[tonic] || DEGREE_ROOTS.C

const NAME_TO_PC: Record<string, number> = {
  C: 0, 'C#': 1, Db: 1, D: 2, 'D#': 3, Eb: 3, E: 4, Fb: 4, 'E#': 5,
  F: 5, 'F#': 6, Gb: 6, G: 7, 'G#': 8, Ab: 8, A: 9, 'A#': 10, Bb: 10, B: 11, Cb: 11, 'B#': 0,
}
const SHARP_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']
const FLAT_NAMES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B']

export const pcOfName = (name: string): number => {
  const pc = NAME_TO_PC[name]
  if (pc !== undefined) return pc

  return 0
}
export const nameOfPc = (pc: number, flats = false) => (flats ? FLAT_NAMES : SHARP_NAMES)[((pc % 12) + 12) % 12]

export function degreeToChordRoot(degree: number, tonic: string, alter = 0): string {
  const scale = DEGREE_ROOTS[tonic] || DEGREE_ROOTS.C
  const name = scale[(degree - 1 + 7) % 7]
  if (!alter) return name
  return nameOfPc(pcOfName(name) + alter, alter < 0)
}

export function chordRootToDegree(root: string, tonic: string): string {
  if (!root) return ''
  if (NAME_TO_PC[root] === undefined) return root // 已经是级数写法
  const scale = DEGREE_ROOTS[tonic] || DEGREE_ROOTS.C
  const pc = pcOfName(root)
  const exact = scale.findIndex(name => pcOfName(name) === pc)
  if (exact >= 0) return String(exact + 1)

  const sameLetter = scale.findIndex(name => name[0] === root[0])
  if (sameLetter >= 0) {
    const diff = (pc - pcOfName(scale[sameLetter]) + 12) % 12
    if (diff === 1 || diff === 11) return `${sameLetter + 1}${diff === 1 ? '♯' : '♭'}`
  }
  for (let i = 0; i < 7; i++) {
    const base = pcOfName(scale[i])
    if ((base + 1 + 12) % 12 === pc) return `${i + 1}♯`
    if ((base - 1 + 12) % 12 === pc) return `${i + 1}♭`
  }
  return root
}

export function chordTextOf(
  chord: { root: string; quality: string; bass: string; display: 'named' | 'degree'; mark?: string },
  tonic: string,
): string {
  if (chord.mark === 'sustain') return '-'
  if (chord.mark === 'rest') return '\\'
  if (!chord.root && !chord.bass) return ''
  const degree = chord.display === 'degree'
  const root = degree ? chordRootToDegree(chord.root, tonic) : chord.root
  const bass = chord.bass ? (degree ? chordRootToDegree(chord.bass, tonic) : chord.bass) : ''
  return `${root}${chord.quality}${bass ? `/${bass}` : ''}`
}

export const CHORD_RHYTHMS = ['', '↓', '↑', '↓ ↑', '↓ ↓ ↑ ↑', '↓ ↑↓ ↑↓', '↓  ↓  ↓', '↑ ↑ ↑ ↑']

export const CHORD_FINGERINGS: Record<string, string> = {
  C: 'x32010', G: '320003', D: 'xx0232', A: 'x02220', E: '022100',
  Am: 'x02210', Em: '022000', Dm: 'xx0231', F: '133211', Bm: 'x24432',
  'C7': 'x32310', 'G7': '320001', 'D7': 'xx0212', 'A7': 'x02020', 'E7': '020100',
  Cmaj7: 'x32000', Gmaj7: '320002', Fmaj7: '133210',
}

export const sheetChordFont = (size: number) => Math.max(15, Math.round(size * 1.8))
export const sheetChordHeight = (size: number) => Math.round(sheetChordFont(size) * 1.23)
