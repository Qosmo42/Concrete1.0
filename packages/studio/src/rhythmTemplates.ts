export interface RhythmHit {
  beat: number
  strings: number[]
  direction: 'down' | 'up'
  label: string

  span?: { from: number; to: number }
}

export interface RhythmTemplate {
  id: string
  name: string
  meter: string
  category: 'arpeggio' | 'strum' | 'custom'
  hits: RhythmHit[]

  lines?: 4 | 6
}

export const RHYTHM_TEMPLATES: RhythmTemplate[] = []
export const GUITAR_RHYTHM_TEMPLATES: RhythmTemplate[] = []
export const RHYTHM_HINTS = { strum: '请选择自定义节奏型', arpeggio: '请选择自定义节奏型' }
export const GUITAR_RHYTHM_HINTS = RHYTHM_HINTS
const STORAGE_KEY = 'scorefold-custom-rhythms'

export function loadCustomRhythms(): RhythmTemplate[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    return raw ? (JSON.parse(raw) as RhythmTemplate[]) : []
  } catch {
    return []
  }
}

export function saveCustomRhythms(templates: RhythmTemplate[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(templates))
  } catch {}
}
