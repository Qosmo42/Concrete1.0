import type { ReactNode } from 'react'
import { useApp } from '../lib/store'
import { t, type LabelKey } from '../lib/i18n'
import { href } from '../lib/router'
import { cx } from './ui'

const NAV: { key: LabelKey; path: string; icon: string; mobile?: boolean }[] = [
  { key: 'home', path: '', icon: '🏠', mobile: true },
  { key: 'library', path: 'library', icon: '📚', mobile: true },
  { key: 'quiz', path: 'quiz', icon: '🎯', mobile: true },
  { key: 'revise', path: 'revise', icon: '🔁', mobile: true },
  { key: 'tables', path: 'tables', icon: '📊' },
  { key: 'studio', path: 'studio', icon: '📥' },
  { key: 'settings', path: 'more', icon: '⚙️' },
]

export function Layout({ current, children }: { current: string; children: ReactNode }) {
  const { settings, setSettings } = useApp()
  const active = (p: string) => (p === '' ? current === '' : current === p || (p === 'library' && current === 'lesson') || (p === 'tables' && current === 'table'))
  return (
    <div className="app-bg min-h-screen text-slate-900 dark:text-slate-100">
      {/* desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col border-r border-slate-200/70 bg-white/85 px-4 py-6 backdrop-blur-xl dark:border-white/10 dark:bg-[#100e24]/80 lg:flex">
        <a href={href('')} className="mb-8 flex items-center gap-3 px-2">
          <img src="./icons/icon-192.png" alt="" className="h-10 w-10 rounded-xl" />
          <div>
            <p className="text-lg font-extrabold leading-tight tracking-tight">TNPSC Master</p>
            <p className="text-xs text-slate-500">Free · Offline · Samacheer</p>
          </div>
        </a>
        <nav className="flex flex-1 flex-col gap-1">
          {NAV.map((n) => (
            <a
              key={n.key}
              href={href(n.path)}
              className={cx(
                'flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition',
                active(n.path) ? 'btn3d bg-gradient-to-b from-brand-600 to-brand-800 text-white' : 'text-slate-600 hover:translate-x-1 hover:bg-brand-50 dark:text-slate-300 dark:hover:bg-white/5',
              )}
            >
              <span className="text-lg">{n.icon}</span>
              <span className="truncate">{t(n.key, settings)}</span>
            </a>
          ))}
        </nav>
        <LangToggle />
        <ThemeSwitch wide />
      </aside>

      {/* mobile top bar */}
      <header className="sticky top-0 z-30 flex items-center justify-between border-b border-slate-200/70 bg-white/80 px-4 py-3 backdrop-blur-xl dark:border-white/10 dark:bg-[#0d0b1f]/80 lg:hidden">
        <a href={href('')} className="flex items-center gap-2">
          <img src="./icons/icon-192.png" alt="" className="h-8 w-8 rounded-lg" />
          <span className="font-extrabold tracking-tight">TNPSC Master</span>
        </a>
        <div className="flex items-center gap-1">
          <LangToggle small />
          <ThemeSwitch />
        </div>
      </header>

      <main className="relative z-10 overflow-x-hidden pb-28 lg:pb-10 lg:pl-64">
        <div className="mx-auto max-w-5xl px-4 pt-4 sm:px-6 lg:pt-8">{children}</div>
      </main>

      {/* mobile bottom nav */}
      <nav className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-slate-200/70 bg-white/85 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl dark:border-white/10 dark:bg-[#0d0b1f]/85 lg:hidden">
        {[...NAV.filter((n) => n.mobile), { key: 'more' as LabelKey, path: 'more', icon: '☰' }].map((n) => (
          <a
            key={n.key}
            href={href(n.path)}
            className={cx('group flex flex-col items-center gap-0.5 py-2 text-[11px] font-semibold transition active:scale-90', active(n.path) || (n.path === 'more' && ['studio', 'more', 'tables'].includes(current)) ? 'text-brand-700 dark:text-brand-300' : 'text-slate-500')}
          >
            <span className={cx('text-xl leading-none transition-transform duration-300', (active(n.path) || (n.path === 'more' && ['studio', 'more', 'tables'].includes(current))) && '-translate-y-1 scale-125 drop-shadow')}>{n.icon}</span>
            {t(n.key, { uiLang: 'en' })}
          </a>
        ))}
      </nav>
    </div>
  )
}

function LangToggle({ small }: { small?: boolean }) {
  const { settings, setSettings } = useApp()
  const opts: { v: 'en' | 'ta' | 'both'; l: string }[] = [
    { v: 'en', l: 'EN' },
    { v: 'ta', l: 'த' },
    { v: 'both', l: 'EN+த' },
  ]
  return (
    <div className={cx('flex rounded-xl bg-slate-100 p-1 dark:bg-slate-800', !small && 'mt-4')} role="group" aria-label="Language">
      {opts.map((o) => (
        <button
          key={o.v}
          onClick={() => setSettings({ uiLang: o.v })}
          className={cx('flex-1 rounded-lg px-2 py-1 text-xs font-bold', settings.uiLang === o.v ? 'bg-white text-brand-800 shadow dark:bg-slate-700 dark:text-white' : 'text-slate-500')}
        >
          {o.l}
        </button>
      ))}
    </div>
  )
}

function ThemeSwitch({ wide }: { wide?: boolean }) {
  const { settings, setSettings } = useApp()
  const cur = settings.theme || (settings.dark ? 'dark' : 'system')
  const next = cur === 'system' ? 'light' : cur === 'light' ? 'dark' : 'system'
  const icon = cur === 'light' ? '☀️' : cur === 'dark' ? '🌙' : '🌓'
  const label = cur === 'light' ? 'Light theme' : cur === 'dark' ? 'Dark theme' : 'Auto theme'
  return (
    <button
      onClick={() => setSettings({ theme: next })}
      title={`${label} — tap to change`}
      aria-label={label}
      className={cx('btn3d flat-edge flex items-center gap-2 rounded-xl bg-white text-sm font-semibold dark:bg-slate-800', wide ? 'mt-3 px-3 py-2' : 'h-9 w-9 justify-center')}
    >
      <span key={cur} className="spin-in inline-block text-lg leading-none">{icon}</span>
      {wide && <span className="text-slate-600 dark:text-slate-300">{label}</span>}
    </button>
  )
}
