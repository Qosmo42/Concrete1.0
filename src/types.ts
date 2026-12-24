export type DayName =
  | 'Monday'
  | 'Tuesday'
  | 'Wednesday'
  | 'Thursday'
  | 'Friday'
  | 'Saturday'
  | 'Sunday'

export type PresetId = 'school' | 'noschool' | 'custom'

export type TabId = 'today' | 'howto' | 'talk' | 'mama'

export type HowToId = 'poop' | 'dress' | 'calm'

export type CategoryId =
  | 'daily'
  | 'bath'
  | 'dress'
  | 'after'
  | 'eve'
  | 'bed'
  | 'self'
  | 'play'
  | 'out'
  | 'fam'
  | 'calm'
  | 'feel'
  | 'ask'
  | 'me'
  | 'special'
  | 'howto'

export type CardDef = {
  key: string
  icon: string
  title: string
  phrase: string
  category: CategoryId
}

export type RoutineItem = {
  id: string
  key: string
}

export type TherapyNotes = {
  wins: string
  bulolWords: string
  therapistWords: string
  otNotes: string
  speechNotes: string
}

export type AppState = {
  selectedDay: DayName
  preset: PresetId
  soundOn: boolean
  routines: Record<PresetId, RoutineItem[]>
  completed: Record<string, string[]>
  howToDone: Record<HowToId, boolean[]>
  targetWords: string[]
  practicedStars: Record<string, number>
  exerciseChecks: Record<string, string[]>
  therapyNotes: TherapyNotes
}
