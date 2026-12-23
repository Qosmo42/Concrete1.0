import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { STRINGS } from './strings'
import { useSite } from './site'

const PrefsContext = createContext(null)

function initial(key, fallback) {
  return localStorage.getItem(key) || fallback
}

export function PrefsProvider({ children }) {
  const [lang, setLang] = useState(() => initial('svtai.lang', 'fr'))
  const [theme, setTheme] = useState(() => initial('svtai.theme', 'dark'))
  // v13: a first-time visitor (no theme stored yet) gets the theme chosen by the admin.
  const [chosen] = useState(() => localStorage.getItem('svtai.theme') != null)
  const { site } = useSite()
  useEffect(() => {
    if (chosen || !site?.theme_default) return
    const auto = window.matchMedia?.('(prefers-color-scheme: light)').matches ? 'light' : 'dark'
    setTheme(site.theme_default === 'auto' ? auto : site.theme_default === 'light' ? 'light' : 'dark')
  }, [chosen, site?.theme_default])

  useEffect(() => {
    const root = document.documentElement
    root.lang = lang
    root.dir = lang === 'ar' ? 'rtl' : 'ltr'
    localStorage.setItem('svtai.lang', lang)
  }, [lang])

  useEffect(() => {
    document.documentElement.dataset.theme = theme
    localStorage.setItem('svtai.theme', theme)
  }, [theme])

  const t = useCallback((key) => STRINGS[lang]?.[key] ?? STRINGS.fr[key] ?? key, [lang])
  const value = useMemo(() => ({ lang, setLang, theme, setTheme, t }), [lang, theme, t])
  return <PrefsContext.Provider value={value}>{children}</PrefsContext.Provider>
}

// eslint-disable-next-line react-refresh/only-export-components
export function usePrefs() {
  return useContext(PrefsContext)
}
