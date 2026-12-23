import { lazy, Suspense, useEffect, useState } from 'react'
import { NavLink, Route, Routes, useLocation } from 'react-router-dom'
import { useI18n } from './lib/i18n'
import { NAV } from './nav'
import Dashboard from './pages/Dashboard'
const Time = lazy(() => import('./pages/Time'))
const History = lazy(() => import('./pages/History'))
const Settings = lazy(() => import('./pages/Settings'))
const ItemsPage = lazy(() => import('./pages/ItemsPage'))
const Tomorrow = lazy(() => import('./pages/Tomorrow'))
const Ohm = lazy(() => import('./pages/Ohm'))
const Notifications = lazy(() => import('./pages/Notifications'))
import { useReminderEngine } from './lib/useReminders'
import { startAutoSync } from './lib/sync'

export default function App() {
  const { t } = useI18n()
  useReminderEngine()
  useEffect(() => startAutoSync(), [])
  const [menu, setMenu] = useState(false)
  const loc = useLocation()
  const cur = NAV.find(n => n.path === loc.pathname) ?? NAV[0]
  const link = (n: (typeof NAV)[number], extra = '') => (
    <NavLink key={n.path} to={n.path} end onClick={() => setMenu(false)}
      className={({ isActive }) => `flex min-h-[48px] items-center gap-3 rounded-lg px-3 text-sm font-semibold ${extra}
        ${isActive ? 'bg-volt text-slate-900' : 'hover:bg-slate-200 dark:hover:bg-slate-800'}`}>
      <span aria-hidden className="w-6 text-center text-lg">{n.icon}</span>{t[n.key]}
    </NavLink>
  )

  return (
    <div className="min-h-screen lg:flex">
      <aside className="hidden w-64 shrink-0 border-r border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900 lg:block">
        <div className="mb-4 flex items-center gap-2 px-3 py-3 text-lg font-extrabold"><span className="text-volt">⚡</span>{t.appName}</div>
        <nav className="space-y-1">{NAV.map(n => link(n))}</nav>
      </aside>
      <div className="flex min-h-screen flex-1 flex-col">
        <header className="sticky top-0 z-30 flex items-center justify-between border-b border-slate-200 bg-white/95 px-4 py-3 backdrop-blur dark:border-slate-800 dark:bg-slate-900/95">
          <h1 className="text-lg font-extrabold"><span className="text-volt lg:hidden">⚡ </span>{t[cur.key]}</h1>
          <button className="btn-ghost lg:hidden" onClick={() => setMenu(true)} aria-label={t.menu}>☰ {t.menu}</button>
        </header>
        <main className="mx-auto w-full max-w-3xl flex-1 p-4 pb-28 lg:pb-8">
          <Suspense fallback={<p className="p-4 text-sm text-slate-500">{t.loading}</p>}>
          <Routes>
            <Route path="/" element={<Dashboard />} />
            <Route path="/time" element={<Time />} />
            <Route path="/history" element={<History />} />
            <Route path="/settings" element={<Settings />} />
            <Route path="/materials" element={<ItemsPage kind="material" />} />
            <Route path="/tools" element={<ItemsPage kind="tool" />} />
            <Route path="/tomorrow" element={<Tomorrow />} />
            <Route path="/ohm" element={<Ohm />} />
            <Route path="/notifications" element={<Notifications />} />
            <Route path="*" element={<Dashboard />} />
          </Routes>
          </Suspense>
        </main>
        <nav className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-4 border-t border-slate-200 bg-white pb-[env(safe-area-inset-bottom)] dark:border-slate-800 dark:bg-slate-900 lg:hidden">
          {[NAV[0], NAV[1], NAV[6]].map(n => (
            <NavLink key={n.path} to={n.path} end className={({ isActive }) => `flex min-h-[60px] flex-col items-center justify-center text-[11px] font-semibold ${isActive ? 'text-volt-dark dark:text-volt' : 'text-slate-500'}`}>
              <span className="text-xl" aria-hidden>{n.icon}</span>{t[n.key].split(' ')[0]}
            </NavLink>
          ))}
          <button onClick={() => setMenu(true)} className="flex min-h-[60px] flex-col items-center justify-center text-[11px] font-semibold text-slate-500"><span className="text-xl" aria-hidden>☰</span>{t.menu}</button>
        </nav>
      </div>
      {menu && (
        <div className="fixed inset-0 z-50 bg-black/60 lg:hidden" onClick={() => setMenu(false)}>
          <div className="absolute inset-x-0 bottom-0 rounded-t-2xl bg-white p-3 dark:bg-slate-900" onClick={e => e.stopPropagation()}>
            <div className="mb-2 flex items-center justify-between px-2"><b>{t.appName}</b><button className="btn-ghost" onClick={() => setMenu(false)}>{t.close}</button></div>
            <div className="space-y-1">{NAV.map(n => link(n))}</div>
          </div>
        </div>
      )}
    </div>
  )
}
