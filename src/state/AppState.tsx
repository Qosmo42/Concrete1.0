import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import { DEFAULT_ROUTINES } from '../data/routines'
import { completionKey, loadState, newItemId, saveState } from '../lib/storage'
import { hasPlayedWelcome, playCelebrationChime, playDoneChime, tryPlayWelcomeJingle, unlockAudio } from '../lib/sounds'
import { getSpeechStatus, prepareSpeech, speak, stopSpeech, subscribeSpeech, unlockSpeech } from '../lib/speech'
import type { AppState, DayName, HowToId, PresetId, TherapyNotes } from '../types'

type Store = {
  state: AppState
  mamaEdit: boolean
  speakingPhrase: string | null
  speechHint: string | null
  showWelcome: boolean
  playWelcome: (speakHello?: boolean) => void
  setMamaEdit: (value: boolean) => void
  setDay: (day: DayName) => void
  setPreset: (preset: PresetId) => void
  toggleSound: () => void
  speakText: (text: string, rate?: number, onEnd?: () => void) => void
  praise: () => void
  celebrateDone: () => void
  completedIds: string[]
  toggleCard: (id: string) => void
  resetDay: () => void
  moveCard: (id: string, direction: -1 | 1) => void
  removeCard: (id: string) => void
  addCard: (key: string) => void
  resetRoutine: () => void
  toggleHowTo: (guide: HowToId, index: number) => void
  resetHowTo: (guide: HowToId) => void
  setTargetWord: (index: number, word: string) => void
  addStar: (id: string) => void
  toggleExercise: (id: string) => void
  setNotes: (patch: Partial<TherapyNotes>) => void
}

const AppStateContext = createContext<Store | null>(null)

export function AppStateProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AppState>(() => loadState())
  const [mamaEdit, setMamaEdit] = useState(false)
  const [speechStatus, setSpeechStatus] = useState(() => getSpeechStatus())
  const [showWelcome, setShowWelcome] = useState(false)

  useEffect(() => {
    prepareSpeech()
    return subscribeSpeech(setSpeechStatus)
  }, [])

  useEffect(() => {
    saveState(state)
  }, [state])

  const unlockSound = useCallback(() => {
    unlockAudio()
    unlockSpeech()
  }, [])

  const speakText = useCallback(
    (text: string, rate = 0.96, onEnd?: () => void) => {
      unlockSound()
      speak(text, { rate, enabled: state.soundOn, onEnd })
    },
    [state.soundOn, unlockSound],
  )

  const celebrateDone = useCallback(() => {
    unlockSound()
    if (state.soundOn) playDoneChime()
  }, [state.soundOn, unlockSound])

  const praise = useCallback(() => {
    unlockSound()
    if (state.soundOn) playCelebrationChime()
    speak('Good job, Ski!', { rate: 0.98, enabled: state.soundOn })
  }, [state.soundOn, unlockSound])

  const playWelcome = useCallback(
    (speakHello = false) => {
      if (!state.soundOn || hasPlayedWelcome()) {
        return
      }
      unlockSound()
      void tryPlayWelcomeJingle().then((played) => {
        if (!played) {
          setShowWelcome(true)
          return
        }
        setShowWelcome(false)
        if (speakHello) speak('Hi, Ski!', { rate: 1, enabled: true })
      })
    },
    [state.soundOn, unlockSound],
  )

  useEffect(() => {
    playWelcome(false)
  }, [playWelcome])

  const value = useMemo<Store>(
    () => ({
      state,
      mamaEdit,
      setMamaEdit,
      setDay: (day) => setState((current) => ({ ...current, selectedDay: day })),
      setPreset: (preset) => setState((current) => ({ ...current, preset })),
      speakingPhrase: speechStatus.speaking ? speechStatus.phrase : null,
      speechHint: state.soundOn ? speechStatus.hint : null,
      showWelcome: state.soundOn && showWelcome,
      playWelcome,
      toggleSound: () =>
        setState((current) => {
          unlockSound()
          if (current.soundOn) stopSpeech()
          return { ...current, soundOn: !current.soundOn }
        }),
      speakText,
      praise,
      celebrateDone,
      completedIds: state.completed[completionKey(state.selectedDay, state.preset)] ?? [],
      toggleCard: (id) =>
        setState((current) => {
          const key = completionKey(current.selectedDay, current.preset)
          const existing = current.completed[key] ?? []
          const next = existing.includes(id) ? existing.filter((item) => item !== id) : [...existing, id]
          return { ...current, completed: { ...current.completed, [key]: next } }
        }),
      resetDay: () =>
        setState((current) => {
          const key = completionKey(current.selectedDay, current.preset)
          return { ...current, completed: { ...current.completed, [key]: [] } }
        }),
      moveCard: (id, direction) =>
        setState((current) => {
          const list = [...current.routines[current.preset]]
          const index = list.findIndex((item) => item.id === id)
          const nextIndex = index + direction
          if (index < 0 || nextIndex < 0 || nextIndex >= list.length) return current
          const swap = list[index]
          const other = list[nextIndex]
          if (!swap || !other) return current
          list[index] = other
          list[nextIndex] = swap
          return { ...current, routines: { ...current.routines, [current.preset]: list } }
        }),
      removeCard: (id) =>
        setState((current) => ({
          ...current,
          routines: {
            ...current.routines,
            [current.preset]: current.routines[current.preset].filter((item) => item.id !== id),
          },
        })),
      addCard: (key) =>
        setState((current) => ({
          ...current,
          routines: {
            ...current.routines,
            [current.preset]: [...current.routines[current.preset], { id: newItemId(key), key }],
          },
        })),
      resetRoutine: () =>
        setState((current) => ({
          ...current,
          routines: {
            ...current.routines,
            [current.preset]: DEFAULT_ROUTINES[current.preset].map((item) => ({ ...item })),
          },
        })),
      toggleHowTo: (guide, index) =>
        setState((current) => {
          const next = [...current.howToDone[guide]]
          next[index] = !next[index]
          return { ...current, howToDone: { ...current.howToDone, [guide]: next } }
        }),
      resetHowTo: (guide) =>
        setState((current) => ({
          ...current,
          howToDone: {
            ...current.howToDone,
            [guide]: Array(current.howToDone[guide].length).fill(false),
          },
        })),
      setTargetWord: (index, word) =>
        setState((current) => {
          const next = [...current.targetWords]
          while (next.length < 5) next.push('')
          next[index] = word
          return { ...current, targetWords: next.slice(0, 5) }
        }),
      addStar: (id) =>
        setState((current) => ({
          ...current,
          practicedStars: {
            ...current.practicedStars,
            [id]: (current.practicedStars[id] ?? 0) + 1,
          },
        })),
      toggleExercise: (id) =>
        setState((current) => {
          const existing = current.exerciseChecks[current.selectedDay] ?? []
          const next = existing.includes(id) ? existing.filter((item) => item !== id) : [...existing, id]
          return {
            ...current,
            exerciseChecks: { ...current.exerciseChecks, [current.selectedDay]: next },
          }
        }),
      setNotes: (patch) =>
        setState((current) => ({
          ...current,
          therapyNotes: { ...current.therapyNotes, ...patch },
        })),
    }),
    [celebrateDone, mamaEdit, playWelcome, praise, showWelcome, speakText, speechStatus.hint, speechStatus.phrase, speechStatus.speaking, state, unlockSound],
  )

  return <AppStateContext.Provider value={value}>{children}</AppStateContext.Provider>
}

export function useAppState(): Store {
  const store = useContext(AppStateContext)
  if (!store) throw new Error('useAppState must be used inside AppStateProvider')
  return store
}
