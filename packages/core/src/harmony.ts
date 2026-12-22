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

// 某个调的 7 个调内音（级数 1–7 的音名）。根音行、变音可用性都用它。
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
  // 级数写法（1~7）不是音名，原样返回 0，由调用方判断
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
  // 保留输入的音名拼法，例如 C 调的 Db 应回显为降二级。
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

// 谱面上显示的和弦文字：延音 - / 空和弦 \ / 正常和弦（按 display 选音名或级数）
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
