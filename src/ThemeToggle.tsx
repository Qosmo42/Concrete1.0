import { useEffect, useState } from 'react'
import { Icon } from './Icons.tsx'

const page = document.documentElement
const themeColor = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')

function applyTheme(value: string | null | undefined) {
  const theme = value === 'dark' ? 'dark' : 'light'
  // Switch all the SVG fills in the same frame as the page background.
  if (page.dataset.theme !== theme) {
    page.classList.add('switching-theme')
    page.dataset.theme = theme
    requestAnimationFrame(() => page.classList.remove('switching-theme'))
  }
  if (themeColor) themeColor.content = getComputedStyle(page).backgroundColor
  return theme
}

// The document starts in light mode unless the reader saved a dark preference.
applyTheme(page.dataset.theme)

export function ThemeToggle() {
  const [theme, setTheme] = useState(page.dataset.theme)
  useEffect(() => {
    function onStorage(event: StorageEvent) {
      if (event.key === 'shrincs-theme' || event.key === null) {
        setTheme(applyTheme(event.newValue))
      }
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [])

  const next = theme === 'dark' ? 'light' : 'dark'
  const label = `Switch to ${next} mode`
  return <button type="button" className="theme-toggle" title={label} aria-label={label}
    onClick={() => {
      setTheme(applyTheme(next))
      try { localStorage.setItem('shrincs-theme', next) } catch { /* Keep the in-memory choice. */ }
    }}>
    <Icon name={next === 'dark' ? 'moon' : 'sun'} size={19} />
  </button>
}
