export type PercussionKind = 'drum-kit' | 'luogu' | 'luogu-ensemble' | 'djembe' | 'handpan'

export interface PercussionPreset {
  kind: PercussionKind
  title: string
  part: string
  hint: string
}

export const PERCUSSION_PRESETS: Record<PercussionKind, PercussionPreset> = {
  'drum-kit': { kind: 'drum-kit', title: '架子鼓谱', part: '架子鼓', hint: '标准鼓组五线谱（鼓谱号 + 符头映射）' },
  luogu: { kind: 'luogu', title: '锣鼓谱', part: '锣鼓', hint: '锣鼓经谱字' },
  'luogu-ensemble': { kind: 'luogu-ensemble', title: '锣鼓合奏', part: '锣鼓合奏', hint: '多声部锣鼓合奏谱' },
  djembe: { kind: 'djembe', title: '非洲鼓谱', part: '非洲鼓', hint: '低/中/高/闷音非洲鼓谱' },
  handpan: { kind: 'handpan', title: '手碟谱', part: '手碟', hint: '手碟定音简谱' },
}

export const PERCUSSION_KINDS = Object.keys(PERCUSSION_PRESETS) as PercussionKind[]

export function percussionKindOf(scoreType: string): PercussionKind | null {
  return (PERCUSSION_KINDS as string[]).includes(scoreType) ? scoreType as PercussionKind : null
}

export type PercussionHead = 'normal' | 'x' | 'circle-x' | 'diamond'

export interface PercussionPlacement {

  step: number
  head: PercussionHead
}

const STEP_SEMI: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }
const STEP_INDEX: Record<string, number> = { C: 0, D: 1, E: 2, F: 3, G: 4, A: 5, B: 6 }

export function pitchMidi(step: string, alter: number, octave: number): number {
  return (octave + 1) * 12 + (STEP_SEMI[step.toUpperCase()] ?? 0) + (alter || 0)
}

const DRUM_KIT_MAP: Record<number, [number, PercussionHead]> = {
  // Staff steps count up from the bottom line. GM numbers remain the stored pitches.
  35: [1, 'normal'], 36: [1, 'normal'], // alternate kick / kick
  37: [5, 'x'], 38: [5, 'normal'], 40: [5, 'normal'],
  41: [3, 'normal'], 43: [3, 'normal'],
  45: [6, 'normal'], 47: [7, 'normal'],
  48: [8, 'normal'], 50: [8, 'normal'],
  42: [9, 'x'], 44: [-1, 'x'], 46: [9, 'circle-x'],
  49: [10, 'x'], 52: [12, 'x'], 55: [10, 'x'], 57: [10, 'x'],
  51: [8, 'x'], 53: [8, 'diamond'], 59: [8, 'x'],
  54: [6, 'diamond'], 56: [7, 'diamond'],
}

const LUOGU_MAP: Record<number, [number, PercussionHead]> = {
  48: [-1, 'normal'], // 大鼓
  50: [2, 'normal'], // 板鼓
  52: [1, 'normal'], // 堂鼓
  53: [6, 'x'], // 小锣
  55: [4, 'normal'], // 大锣
  57: [8, 'x'], // 钹
  60: [7, 'x'], // 铙
  62: [5, 'normal'], // 木鱼
}

const DJEMBE_MAP: Record<number, [number, PercussionHead]> = {
  50: [0, 'normal'], // 低音
  52: [3, 'normal'], // 中音
  53: [4, 'x'], // 闷音
  55: [6, 'x'], // 高音
  57: [8, 'x'], // 边击
}

const fallbackPlacement = (midi: number): PercussionPlacement => ({
  step: Math.max(-4, Math.min(10, Math.round((midi - 48) / 3))),
  head: midi >= 51 ? 'x' : 'normal',
})

export function percussionPlacement(kind: PercussionKind, step: string, alter: number, octave: number): PercussionPlacement {
  if (kind === 'handpan') {

    const index = octave * 7 + (STEP_INDEX[step.toUpperCase()] ?? 0)
    return { step: 4 + (index - 29), head: 'normal' }
  }
  const midi = pitchMidi(step, alter, octave)
  const table = kind === 'drum-kit' ? DRUM_KIT_MAP : kind === 'djembe' ? DJEMBE_MAP : LUOGU_MAP
  const hit = table[midi]
  if (hit) return { step: hit[0], head: hit[1] }
  return fallbackPlacement(midi)
}

export interface PercussionPad {
  symbol?: string
  label: string
  step: string
  alter: number
  octave: number
}

export const PERCUSSION_PADS: Record<PercussionKind, PercussionPad[]> = {
  'drum-kit': [
    { label: '底鼓', step: 'C', alter: 0, octave: 2 },
    { label: '军鼓', step: 'D', alter: 0, octave: 2 },
    { label: '边击', step: 'C', alter: 1, octave: 2 },
    { label: '踩镲', step: 'F', alter: 1, octave: 2 },
    { label: '开镲', step: 'A', alter: 1, octave: 2 },
    { label: '落嗵', step: 'F', alter: 0, octave: 2 },
    { label: '中嗵', step: 'A', alter: 0, octave: 2 },
    { label: '高嗵', step: 'C', alter: 0, octave: 3 },
    { label: '碎镲', step: 'C', alter: 1, octave: 3 },
    { label: '叮叮', step: 'D', alter: 1, octave: 3 },
    { label: '脚踩镲', step: 'G', alter: 1, octave: 2 },
    { label: '原声底鼓', step: 'B', alter: 0, octave: 1 },
    { label: '中高嗵', step: 'B', alter: 0, octave: 2 },
    { label: '镲帽', step: 'F', alter: 0, octave: 3 },
    { label: '铃鼓', step: 'F', alter: 1, octave: 3 },
    { label: '牛铃', step: 'G', alter: 1, octave: 3 },
    { label: '水镲', step: 'E', alter: 0, octave: 3 },
  ],
  luogu: [
    { label: '大鼓', symbol: '咚', step: 'C', alter: 0, octave: 3 },
    { label: '板鼓', symbol: '大', step: 'D', alter: 0, octave: 3 },
    { label: '堂鼓', symbol: '冬', step: 'E', alter: 0, octave: 3 },
    { label: '小锣', symbol: '台', step: 'F', alter: 0, octave: 3 },
    { label: '大锣', symbol: '仓', step: 'G', alter: 0, octave: 3 },
    { label: '钹', symbol: '七', step: 'A', alter: 0, octave: 3 },
    { label: '铙', symbol: '勾', step: 'C', alter: 0, octave: 4 },
    { label: '板', symbol: '扎', step: 'B', alter: 0, octave: 3 },
    { label: '铙合', symbol: '嚓', step: 'C', alter: 1, octave: 4 },
    { label: '木鱼', symbol: '笃', step: 'D', alter: 0, octave: 4 },
  ],
  'luogu-ensemble': [
    { label: '大鼓', symbol: '咚', step: 'C', alter: 0, octave: 3 },
    { label: '板鼓', symbol: '大', step: 'D', alter: 0, octave: 3 },
    { label: '堂鼓', symbol: '冬', step: 'E', alter: 0, octave: 3 },
    { label: '小锣', symbol: '台', step: 'F', alter: 0, octave: 3 },
    { label: '大锣', symbol: '仓', step: 'G', alter: 0, octave: 3 },
    { label: '钹', symbol: '七', step: 'A', alter: 0, octave: 3 },
    { label: '铙', symbol: '勾', step: 'C', alter: 0, octave: 4 },
    { label: '板', symbol: '扎', step: 'B', alter: 0, octave: 3 },
    { label: '铙合', symbol: '嚓', step: 'C', alter: 1, octave: 4 },
    { label: '木鱼', symbol: '笃', step: 'D', alter: 0, octave: 4 },
  ],
  djembe: [
    { label: '低音', symbol: 'B', step: 'D', alter: 0, octave: 3 },
    { label: '中音', symbol: 'T', step: 'E', alter: 0, octave: 3 },
    { label: '高音', symbol: 'S', step: 'F', alter: 0, octave: 3 },
    { label: '闷音', symbol: 'b', step: 'G', alter: 0, octave: 3 },
    { label: '轻触', symbol: 't', step: 'C', alter: 0, octave: 3 },
    { label: '低音轮指', symbol: 'Lb', step: 'D', alter: 1, octave: 3 },
    { label: '高音轮指', symbol: 'Ls', step: 'F', alter: 1, octave: 3 },
    { label: '低音双音', symbol: 'Bb', step: 'B', alter: -1, octave: 3 },
    { label: '高音双音', symbol: 'Ss', step: 'B', alter: 0, octave: 3 },
    { label: '擦音', symbol: '～', step: 'C', alter: 0, octave: 4 },
    { label: '边击', symbol: 'X', step: 'A', alter: 0, octave: 3 },
  ],
  handpan: [
    { label: 'D3', step: 'D', alter: 0, octave: 3 },
    { label: 'E3', step: 'E', alter: 0, octave: 3 },
    { label: 'F3', step: 'F', alter: 0, octave: 3 },
    { label: 'G3', step: 'G', alter: 0, octave: 3 },
    { label: 'A3', step: 'A', alter: 0, octave: 3 },
    { label: 'B♭3', step: 'B', alter: -1, octave: 3 },
    { label: 'C4', step: 'C', alter: 0, octave: 4 },
    { label: 'D4', step: 'D', alter: 0, octave: 4 },
    { label: 'E4', step: 'E', alter: 0, octave: 4 },
    { label: 'F4', step: 'F', alter: 0, octave: 4 },
    { label: 'G4', step: 'G', alter: 0, octave: 4 },
    { label: 'A4', step: 'A', alter: 0, octave: 4 },
    { label: 'B♭4', step: 'B', alter: -1, octave: 4 },
    { label: 'C5', step: 'C', alter: 0, octave: 5 },
    { label: 'D5', step: 'D', alter: 0, octave: 5 },
  ],
}
