export type ProjectStatus = 'planning' | 'drafting' | 'revising' | 'completed'

export type SceneStatus = 'outline' | 'draft' | 'revision' | 'polished'

export type LoreCategory =
  | 'characters'
  | 'locations'
  | 'factions'
  | 'systems'
  | 'items'
  | 'species'
  | 'religions'
  | 'cultures'
  | 'languages'
  | 'events'

export const LORE_CATEGORIES: Array<{
  id: LoreCategory
  label: string
  singular: string
  color: string
  short: string
}> = [
  { id: 'characters', label: 'Characters', singular: 'Character', color: '#dc4c2e', short: 'CHR' },
  { id: 'locations', label: 'Locations', singular: 'Location', color: '#3b8c6e', short: 'LOC' },
  { id: 'factions', label: 'Factions', singular: 'Faction', color: '#c49a3a', short: 'FAC' },
  { id: 'systems', label: 'Systems', singular: 'System', color: '#d98a2b', short: 'SYS' },
  { id: 'items', label: 'Items', singular: 'Item', color: '#a86b3a', short: 'ITM' },
  { id: 'species', label: 'Species', singular: 'Species', color: '#5c8f62', short: 'SPC' },
  { id: 'religions', label: 'Religions', singular: 'Religion', color: '#b83227', short: 'REL' },
  { id: 'cultures', label: 'Cultures', singular: 'Culture', color: '#9c7c4a', short: 'CUL' },
  { id: 'languages', label: 'Languages', singular: 'Language', color: '#8f6556', short: 'LNG' },
  { id: 'events', label: 'Events', singular: 'Event', color: '#b55638', short: 'EVT' },
]

export function getCategoryMeta(cat: string) {
  return LORE_CATEGORIES.find((c) => c.id === cat) ?? LORE_CATEGORIES[0]
}

export interface NarrativeStrand {
  id: string
  name: string
  color: string
  description: string
}

export interface ProjectMeta {
  title: string
  subtitle?: string
  author: string
  genre: string
  premise?: string
  fabula?: string
  setting?: string
  themes?: string[]
  targetWordCount?: number
  targetWordsPerChapter?: number
  calendarId?: string
  status: ProjectStatus
  createdAt: string
  updatedAt: string
}

export interface SceneFrontmatter {
  id: string
  type: 'scene' | 'chapter'
  title: string
  volume?: string
  chapter?: string
  status: SceneStatus
  pov?: string
  location?: string
  strands?: string[]
  in_world_date?: string
  timeline_tick?: number
  word_target?: number
  hook?: string
  goal?: string
  conflict?: string
  outcome?: string
  promise?: string
  progress?: string
  payoff?: string
  try_fail_cycle?: string
  tags?: string[]
  order?: number
  updated_at?: string
}

export interface SceneDoc {
  path: string // relative to vault root, e.g. "manuscript/vol-01/ch-01/sc-01.md"
  frontmatter: SceneFrontmatter
  body: string
  raw: string
  wordCount: number
}

export type LorePanelKind =
  | 'traits'
  | 'sliders'
  | 'interview'
  | 'progression'
  | 'rules'
  | 'inventory'
  | 'quotes'
  | 'custom'

export interface LorePanel {
  id: string
  title: string
  kind: LorePanelKind
  collapsed?: boolean
  data: Record<string, string | number | boolean | string[]>
}

export interface LoreFrontmatter {
  id: string
  type: string // singular or category id
  name: string
  aliases?: string[]
  role?: string
  status?: string
  portrait?: string
  parent?: string
  birth_tick?: number
  tags?: string[]
  infobox?: Record<string, string>
  panels?: LorePanel[]
  secrets?: string[]
  definition?: string // glossary quick tooltip definition
  updated_at?: string
}

export interface LoreCard {
  path: string // relative to vault root, e.g. "bible/characters/wei-lin.md"
  category: LoreCategory
  frontmatter: LoreFrontmatter
  body: string
  raw: string
}

export interface ManuscriptOrderVolume {
  id: string
  title: string
  synopsis?: string
  chapters: Array<{
    id: string
    title: string
    hook?: string
    scenes: string[] // relative paths under vault root
  }>
}

export interface ManuscriptOrder {
  volumes: ManuscriptOrderVolume[]
}

export type RelationKind =
  | 'ally'
  | 'rival'
  | 'master-disciple'
  | 'bloodline'
  | 'secret'
  | 'hostile'
  | 'romantic'
  | 'member'

export interface RelationshipEdge {
  id: string
  source: string // lore card path
  target: string // lore card path
  kind: RelationKind
  label: string
  arc?: string
  directed?: boolean
  notes?: string
}

export interface RelationshipsData {
  edges: RelationshipEdge[]
  updatedAt: string
}

export interface BoardNode {
  id: string
  title: string
  status: 'todo' | 'in-progress' | 'done'
  arc?: string
  scenePath?: string
  beat?: string
  promise?: string
  progress?: string
  payoff?: string
  tryFail?: string
  subplot?: string
  notes?: string
}

export interface PlotBoard {
  template?: 'three-act' | 'save-the-cat' | 'kishotenketsu' | 'xianxia-arc' | 'custom'
  nodes: BoardNode[]
  updatedAt: string
}

export interface CalendarMonth {
  name: string
  days: number
}

export interface CalendarDef {
  id: string
  name: string
  eraName: string
  months: CalendarMonth[]
  daysPerWeek: number
  weekDays: string[]
}

export interface TimelineTrack {
  id: string
  name: string
  color: string
}

export interface TimelineEvent {
  id: string
  trackId: string
  title: string
  tick: number // numeric chronological coordinate, e.g. year*10000 + month*100 + day
  dateLabel: string
  description: string
  scenePath?: string
  lorePaths?: string[]
}

export interface TimelineData {
  tracks: TimelineTrack[]
  events: TimelineEvent[]
  updatedAt: string
}

export interface MapLayer {
  id: string
  name: string
  visible: boolean
  color: string
}

export interface MapPin {
  id: string
  layerId: string
  x: number // percentage 0..100
  y: number // percentage 0..100
  label: string
  kind: 'city' | 'sect' | 'ruin' | 'battle' | 'portal' | 'custom'
  color: string
  lorePath?: string
  notes?: string
}

export interface MapData {
  id: string
  name: string
  imagePath: string // relative vault path or data:image/svg+xml...
  scaleKmPerPercent: number // used by Distance & Travel-Time Ruler
  layers: MapLayer[]
  pins: MapPin[]
  updatedAt: string
}

export interface CanvasNodeData {
  id: string
  kind: 'note' | 'scene' | 'lore' | 'group'
  x: number
  y: number
  width?: number
  height?: number
  title: string
  body?: string
  color?: string
  refPath?: string
}

export interface CanvasEdgeData {
  id: string
  source: string
  target: string
  label?: string
}

export interface CanvasData {
  id: string
  name: string
  nodes: CanvasNodeData[]
  edges: CanvasEdgeData[]
  updatedAt: string
}

export interface SnapshotMeta {
  path: string
  targetPath: string
  createdAt: string
  label: string
  wordCount: number
}

export interface DailyStats {
  dailyWords: Record<string, number> // YYYY-MM-DD -> words written
  updatedAt: string
}

export interface WorkspaceTab {
  id: string
  kind: 'scene' | 'lore'
  path: string
  title: string
}

export type ActiveView =
  | 'editor'
  | 'architecture'
  | 'bible'
  | 'graph'
  | 'relationships'
  | 'maps'
  | 'timeline'
  | 'canvas'
  | 'plot'
  | 'analytics'
  | 'export'

export type EditorMode = 'live' | 'source' | 'reader'
