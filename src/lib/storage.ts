import { DEFAULT_TARGET_WORDS } from '../data/talk'
import { DEFAULT_ROUTINES } from '../data/routines'
import { todayName } from '../data/days'
import type { AppState, HowToId, PresetId, RoutineItem } from '../types'

export const STORAGE_KEY = 'ski-mama-v1'

function cloneRoutines(): Record<PresetId, RoutineItem[]> {
  return {
    school: DEFAULT_ROUTINES.school.map((item) => ({ ...item })),
    noschool: DEFAULT_ROUTINES.noschool.map((item) => ({ ...item })),
    custom: DEFAULT_ROUTINES.custom.map((item) => ({ ...item })),
  }
}

export function defaultState(): AppState {
  return {
    selectedDay: todayName(),
    preset: 'school',
    soundOn: true,
    routines: cloneRoutines(),
    completed: {},
    howToDone: {
      poop: Array(7).fill(false),
      dress: Array(6).fill(false),
      calm: Array(3).fill(false),
    },
    targetWords: [...DEFAULT_TARGET_WORDS],
    practicedStars: {},
    exerciseChecks: {},
    therapyNotes: {
      wins: '',
      bulolWords: '',
      therapistWords: '',
      otNotes: '',
      speechNotes: '',
    },
  }
}

function asStringArray(value: unknown, fallback: string[]): string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string') ? value : fallback
}

function asBoolArray(value: unknown, length: number): boolean[] {
  if (!Array.isArray(value)) return Array(length).fill(false)
  return Array.from({ length }, (_, index) => Boolean(value[index]))
}

function asRoutine(value: unknown, fallback: RoutineItem[]): RoutineItem[] {
  if (!Array.isArray(value)) return fallback.map((item) => ({ ...item }))
  const items = value
    .filter((item): item is RoutineItem => {
      return Boolean(item) && typeof item === 'object' && typeof item.id === 'string' && typeof item.key === 'string'
    })
    .map((item) => ({ id: item.id, key: item.key }))
  return items.length > 0 ? items : fallback.map((item) => ({ ...item }))
}

export function loadState(): AppState {
  const fallback = defaultState()
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return fallback
    const parsed = JSON.parse(raw) as Partial<AppState>
    const howToDone = parsed.howToDone ?? fallback.howToDone
    return {
      selectedDay: parsed.selectedDay ?? fallback.selectedDay,
      preset: parsed.preset === 'noschool' || parsed.preset === 'custom' || parsed.preset === 'school' ? parsed.preset : fallback.preset,
      soundOn: typeof parsed.soundOn === 'boolean' ? parsed.soundOn : fallback.soundOn,
      routines: {
        school: asRoutine(parsed.routines?.school, fallback.routines.school),
        noschool: asRoutine(parsed.routines?.noschool, fallback.routines.noschool),
        custom: asRoutine(parsed.routines?.custom, fallback.routines.custom),
      },
      completed: parsed.completed && typeof parsed.completed === 'object' ? parsed.completed : {},
      howToDone: {
        poop: asBoolArray(howToDone.poop, 7),
        dress: asBoolArray(howToDone.dress, 6),
        calm: asBoolArray((howToDone as Record<HowToId, unknown>).calm, 3),
      },
      targetWords: asStringArray(parsed.targetWords, fallback.targetWords).slice(0, 5),
      practicedStars:
        parsed.practicedStars && typeof parsed.practicedStars === 'object' ? parsed.practicedStars : {},
      exerciseChecks:
        parsed.exerciseChecks && typeof parsed.exerciseChecks === 'object' ? parsed.exerciseChecks : {},
      therapyNotes: {
        wins: parsed.therapyNotes?.wins ?? '',
        bulolWords: parsed.therapyNotes?.bulolWords ?? '',
        therapistWords: parsed.therapyNotes?.therapistWords ?? '',
        otNotes: parsed.therapyNotes?.otNotes ?? '',
        speechNotes: parsed.therapyNotes?.speechNotes ?? '',
      },
    }
  } catch {
    return fallback
  }
}

export function saveState(state: AppState): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state))
}

export function completionKey(day: string, preset: string): string {
  return `${day}:${preset}`
}

export function newItemId(key: string): string {
  return `${key}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
}
