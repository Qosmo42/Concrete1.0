import { create } from 'zustand'
import { bikeById } from '@/catalog/fleet'

export interface BikeConfig {
  frame: string
  accent: string
  groupset: string
  wheels: string
  height: number
}

export type Theme = 'claro' | 'oscuro'

const THEME_KEY = 'chukito-cycles-tema'
const initialTheme = (): Theme => {
  try {
    const saved = localStorage.getItem(THEME_KEY)
    if (saved === 'claro' || saved === 'oscuro') return saved
  } catch {
    /* sin almacenamiento */
  }
  return matchMedia('(prefers-color-scheme: dark)').matches ? 'oscuro' : 'claro'
}

interface State {
  config: BikeConfig
  bikeId: string
  setBike: (id: string) => void
  unboxed: boolean
  inspect: boolean
  /** Progreso de la historia: índice de etapa activo y avance 0..1 dentro de ella. */
  stage: string
  theme: Theme
  set: <K extends keyof BikeConfig>(k: K, v: BikeConfig[K]) => void
  unbox: () => void
  setInspect: (v: boolean) => void
  setStage: (s: string) => void
  toggleTheme: () => void
}

export const useBike = create<State>((set, get) => ({
  config: { frame: 'plata', accent: 'naranja', groupset: 'pro', wheels: 'carbono-50', height: 175 },
  bikeId: 'aero-08',
  setBike: (id) => {
    const b = bikeById(id)
    set({ bikeId: b.id, config: { ...get().config, frame: b.defaults.frame, accent: b.defaults.accent } })
  },
  unboxed: false,
  inspect: false,
  stage: 'caja',
  theme: initialTheme(),
  set: (k, v) => set({ config: { ...get().config, [k]: v } }),
  unbox: () => set({ unboxed: true }),
  setInspect: (inspect) => set({ inspect }),
  setStage: (stage) => set({ stage }),
  toggleTheme: () => {
    const theme = get().theme === 'claro' ? 'oscuro' : 'claro'
    try {
      localStorage.setItem(THEME_KEY, theme)
    } catch {
      /* sin almacenamiento */
    }
    set({ theme })
  },
}))
