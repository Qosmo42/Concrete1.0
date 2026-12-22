// ---------- Content schema (shared by built-in textbooks and your own imports) ----------

export type UnitId = 'GT' | 'GE' | 'U1' | 'U2' | 'U3' | 'U4' | 'U5' | 'U6' | 'U7' | 'U8' | 'U9' | 'U10'
export type ExamLevel = 'G1' | 'G2' | 'G4'
export type Priority = 'core' | 'extra' | 'low'
export type Part = 'A' | 'B' | 'C' | null

export interface Unit {
  id: UnitId
  paper: 'lang' | 'gs' | 'apt'
  name: string
  ta: string
  questions?: number
  parts?: Record<string, string>
}

export interface ChapterCounts {
  concept: number
  box: number
  table: number
  glossary: number
  timeline: number
  mcq: number
  scored: number
  practice: number
}

export interface ChapterMeta {
  id: string
  bookId: string
  class: number
  term: number | null
  subject: string // book subject: Tamil, English, Science, Social Science, History...
  area: string // History, Geography, Polity, Economics, Science, Mathematics, Tamil, English
  tnpsc: UnitId
  part: Part
  priority: Priority
  levels: ExamLevel[]
  title: string
  num: number | null
  genre: string | null
  unitTitle: string | null
  pages: [number, number]
  counts: ChapterCounts
  heads: string[]
  terms: string[]
  kw?: string[] // distinctive words in the lesson (for search)
  kw2?: string[] // distinctive two-word phrases
  user?: boolean // created in Import Studio
  sourceRef?: string
}

export interface BookMeta {
  id: string
  class: number
  subject: string
  term: number | null
  chapters: string[]
}

export interface Catalog {
  version: number
  units: Unit[]
  blueprint: { total: number; lang: number; gs: number; apt: number; note: string }
  books: BookMeta[]
  chapters: ChapterMeta[]
}

interface BlockBase {
  id: string
  page?: number
  hidden?: boolean
}
export interface ConceptBlock extends BlockBase { type: 'concept'; heading: string; text: string }
export interface BoxBlock extends BlockBase { type: 'box'; kind: 'info' | 'author' | 'remember'; heading: string; text: string }
export interface TableBlock extends BlockBase { type: 'table'; heading: string; columns: string[]; rows: string[][] }
export interface GlossaryBlock extends BlockBase { type: 'glossary'; pairs: { en: string; ta: string }[] }
export interface TimelineBlock extends BlockBase { type: 'timeline'; events: { y: number; label: string; text: string }[] }
export interface FormulaBlock extends BlockBase { type: 'formula'; heading: string; items: { name: string; tex: string; note?: string }[] }
export type Block = ConceptBlock | BoxBlock | TableBlock | GlossaryBlock | TimelineBlock | FormulaBlock
export type BlockType = Block['type']

export type QuestionKind = 'mcq' | 'fill' | 'tf' | 'qa' | 'match'

export interface Question {
  id: string
  kind: QuestionKind
  q: string
  options?: string[]
  answer?: number // known correct option (textbook key, generated from lesson text, or set by you)
  answerSource?: string
  suggested?: number // likely answer found in the lesson text (please confirm)
  evidence?: string // lesson sentence that supports the answer
  source: 'book' | 'generated' | 'user' | 'aptitude'
  gen?: string
  lines?: string[]
  hidden?: boolean
  explain?: string
}

export interface ChapterData {
  blocks: Block[]
  quiz: Question[]
}

export interface BookShard {
  bookId: string
  chapters: Record<string, ChapterData>
}

// ---------- User state ----------

export type AnswerStatus = 'key' | 'gen' | 'user' | 'likely' | 'open'

export interface AnswerLog {
  id: string // question id
  chapterId: string
  unit: UnitId
  attempts: number
  correct: number
  last: number
  lastCorrect: boolean
}

export interface SrsItem {
  id: string // `${kind}:${ref}`
  kind: 'q' | 'block' | 'gloss'
  ref: string // question id / block id / `${blockId}#${pairIndex}`
  chapterId: string
  ease: number
  interval: number // days
  due: number // epoch ms
  reps: number
  lapses: number
  added: number
}

export interface Progress {
  chapterId: string
  seen: number // highest card index viewed
  total: number
  done: boolean
  last: number
}

export interface Bookmark {
  id: string // block id or question id
  kind: 'block' | 'q'
  chapterId: string
  added: number
}

export interface Edit {
  id: string // block or question id
  patch: Record<string, unknown>
  at: number
}

export interface Settings {
  uiLang: 'en' | 'ta' | 'both'
  langPaper: 'GT' | 'GE'
  levels: ExamLevel[]
  dark: boolean // legacy; use theme
  theme?: 'system' | 'light' | 'dark'
  name?: string
  simple?: boolean // show the simple explanation first
  dailyGoal: number
  showLow: boolean
}

export interface UserChapter {
  meta: ChapterMeta
  data: ChapterData
}
