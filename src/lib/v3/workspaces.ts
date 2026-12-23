import type { ActiveView } from '../types'

export type ProjectFormatMode = 'chapter-release' | 'manuscript' | 'hybrid'

export interface WorkspacePreset {
  id: string
  name: string
  leftOpen: boolean
  rightOpen: boolean
  defaultView: ActiveView
  drawerTab: 'scene' | 'lore' | 'mentions' | 'snapshots'
  custom?: boolean
}

export const BUILTIN_WORKSPACES: WorkspacePreset[] = [
  { id: 'drafting', name: 'Drafting', leftOpen: true, rightOpen: true, defaultView: 'editor', drawerTab: 'scene' },
  { id: 'worldbuilding', name: 'Worldbuilding', leftOpen: true, rightOpen: true, defaultView: 'bible', drawerTab: 'lore' },
  { id: 'plotting', name: 'Plotting', leftOpen: true, rightOpen: false, defaultView: 'plot', drawerTab: 'scene' },
  { id: 'editing', name: 'Editing', leftOpen: false, rightOpen: true, defaultView: 'editor', drawerTab: 'snapshots' },
  { id: 'overview', name: 'Overview', leftOpen: true, rightOpen: false, defaultView: 'analytics', drawerTab: 'scene' },
]

export const GENRE_PRESETS = [
  'Xianxia / Cultivation',
  'Wuxia',
  'LitRPG / Progression Fantasy',
  'Epic / High Fantasy',
  'Dark Fantasy',
  'Urban Fantasy',
  'Sci-Fi / Space Opera',
  'Cyberpunk',
  'Mystery / Thriller',
  'Horror / Supernatural',
  'Historical Fiction',
  'Romance',
  'Slice of Life',
  'Isekai / Portal Fantasy',
  'Dystopian',
  'Light Novel / Web Serial',
  'Other (Custom...)',
]

export const PROJECT_FORMATS: Array<{ id: ProjectFormatMode; label: string; desc: string }> = [
  { id: 'chapter-release', label: 'Chapter-Based Release', desc: 'Web serial / Light Novel with schedule & author notes' },
  { id: 'manuscript', label: 'Manuscript', desc: 'Book / Audiobook / Script with Volumes → Scenes' },
  { id: 'hybrid', label: 'Both (Hybrid)', desc: 'Modular scenes mapped to serial episodes & books' },
]

export function estimateAudiobookMinutes(words: number, wpm = 150): number {
  return Math.max(1, Math.ceil(words / wpm))
}

export function formatDuration(minutes: number): string {
  if (minutes < 60) return `${minutes}m`
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  return m === 0 ? `${h}h` : `${h}h ${m}m`
}

const CUSTOM_WS_KEY = 'cinnabar:workspaces:v3'

export function loadCustomWorkspaces(): WorkspacePreset[] {
  try {
    const raw = localStorage.getItem(CUSTOM_WS_KEY)
    return raw ? (JSON.parse(raw) as WorkspacePreset[]) : []
  } catch {
    return []
  }
}

export function saveCustomWorkspaces(list: WorkspacePreset[]): void {
  try {
    localStorage.setItem(CUSTOM_WS_KEY, JSON.stringify(list))
  } catch {
    // ignore quota
  }
}
