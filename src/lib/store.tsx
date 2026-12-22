import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { allChapters, loadCatalog } from './data'
import { DEFAULT_SETTINGS, getSettings, saveSettings } from './db'
import type { Catalog, ChapterMeta, Settings, Unit } from './types'

interface AppState {
  ready: boolean
  error: string | null
  catalog: Catalog | null
  chapters: ChapterMeta[]
  units: Unit[]
  settings: Settings
  setSettings: (s: Partial<Settings>) => void
  refresh: () => Promise<void>
  version: number
  bump: () => void
}

const Ctx = createContext<AppState | null>(null)

export function AppProvider({ children }: { children: ReactNode }) {
  const [catalog, setCatalog] = useState<Catalog | null>(null)
  const [chapters, setChapters] = useState<ChapterMeta[]>([])
  const [settings, setS] = useState<Settings>(DEFAULT_SETTINGS)
  const [error, setError] = useState<string | null>(null)
  const [ready, setReady] = useState(false)
  const [version, setVersion] = useState(0)

  const refresh = useCallback(async () => {
    const [cat, chs] = await Promise.all([loadCatalog(), allChapters()])
    setCatalog(cat)
    setChapters(chs)
  }, [])

  useEffect(() => {
    ;(async () => {
      try {
        setS(await getSettings())
        await refresh()
        setReady(true)
      } catch (e) {
        setError((e as Error).message)
      }
    })()
  }, [refresh])

  useEffect(() => {
    const root = document.documentElement
    const mq = window.matchMedia('(prefers-color-scheme: dark)')
    const apply = () => {
      const t = settings.theme || (settings.dark ? 'dark' : 'system')
      const host = root.getAttribute('data-theme')
      const dark = t === 'dark' || (t === 'system' && (host ? host === 'dark' : mq.matches))
      root.classList.toggle('dark', dark)
      root.style.colorScheme = dark ? 'dark' : 'light'
      document.querySelector('meta[name=theme-color]')?.setAttribute('content', dark ? '#0a0918' : '#4c1d95')
    }
    apply()
    mq.addEventListener('change', apply)
    const ob = new MutationObserver(apply)
    ob.observe(root, { attributes: true, attributeFilter: ['data-theme'] })
    return () => {
      mq.removeEventListener('change', apply)
      ob.disconnect()
    }
  }, [settings.theme, settings.dark])

  const setSettings = useCallback((p: Partial<Settings>) => {
    setS((prev) => {
      const n = { ...prev, ...p }
      saveSettings(n)
      return n
    })
  }, [])

  const value = useMemo<AppState>(
    () => ({
      ready, error, catalog, chapters, units: catalog?.units || [], settings, setSettings, refresh, version,
      bump: () => setVersion((v) => v + 1),
    }),
    [ready, error, catalog, chapters, settings, setSettings, refresh, version],
  )
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useApp() {
  const v = useContext(Ctx)
  if (!v) throw new Error('useApp outside provider')
  return v
}

export function unitName(units: Unit[], id: string, lang: Settings['uiLang']) {
  const u = units.find((x) => x.id === id)
  if (!u) return id
  if (lang === 'en') return u.name
  if (lang === 'ta') return u.ta
  return `${u.name} · ${u.ta}`
}

export function unitLabel(id: string) {
  return id.startsWith('U') ? `Unit ${id.slice(1)}` : id === 'GT' ? 'Gen. Tamil' : 'Gen. English'
}

export function isDark() {
  return document.documentElement.classList.contains('dark')
}
