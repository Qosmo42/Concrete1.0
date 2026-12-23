import { Fragment, useEffect, useState } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { api } from '../lib/api'
import { useAuth } from '../lib/auth'
import { CallProvider, useCall } from '../lib/call'
import Mascot from './Mascot'
import NotificationBell from './NotificationBell'
import PointsToast from './PointsToast'
import { refreshPush } from '../lib/push'
import { onLive, stopLive } from '../lib/live'
import { showNotification } from '../lib/notify'
import { isMuted, rememberRooms, roomPrefs } from '../lib/chatPrefs'
import { playTone, soundSettings } from '../lib/sounds'
import { usePrefs } from '../lib/prefs'
import { useInstallPrompt, useOnline } from '../lib/pwa'
import { Credits, Logo } from './Brand'
import Icon from './Icon'
import { BookmarkButton } from './workspace'
import { useSite } from '../lib/site'
import { L, offModuleFor, toolMatches, visibleTools, workspaceOf, workspaceVisible, WORKSPACES } from '../lib/workspaces'
import { useSubjects } from '../lib/subjects'
import './layout.css'

// Main navigation = 8 workspaces (lib/workspaces.js). The active workspace unfolds its tools
// in the sidebar, and WorkspaceBar repeats them as tabs above the page.
export function TopControls() {
  const { lang, setLang, theme, setTheme } = usePrefs()
  return (
    <div className="row top-controls">
      <button className="btn btn-ghost btn-sm top-lang" onClick={() => setLang(lang === 'fr' ? 'ar' : 'fr')} aria-label="Changer la langue" title={lang === 'fr' ? 'العربية' : 'Français'}>
        <Icon name="globe" size={17} /><span className="lang-long">{lang === 'fr' ? 'العربية' : 'Français'}</span><span className="lang-short">{lang === 'fr' ? 'ع' : 'Fr'}</span>
      </button>
      <button className="btn btn-ghost btn-sm top-icon" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')} aria-label={theme === 'dark' ? 'Passer en mode clair' : 'Passer en mode sombre'} title={theme === 'dark' ? 'Mode clair' : 'Mode sombre'}>
        <Icon name={theme === 'dark' ? 'sun' : 'moon'} size={18} />
      </button>
    </div>
  )
}

function UserBox() {
  const { t } = usePrefs()
  const { user, isStaff, logout, loading } = useAuth()
  if (loading) return null
  if (!user) {
    return (
      <div className="row user-box">
        <NavLink to="/connexion" className="btn btn-sm btn-primary">{t('auth.login')}</NavLink>
        <NavLink to="/inscription" className="btn btn-sm">{t('auth.noAccount')}</NavLink>
      </div>
    )
  }
  return (
    <div className="user-box">
      <NavLink to="/app/profil" className="user-chip">
        <span className="avatar" aria-hidden="true">{user.photo_url
          ? <img src={user.photo_url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: 'inherit' }} />
          : (user.full_name || user.username).slice(0, 1).toUpperCase()}</span>
        <span className="user-meta"><strong>{user.full_name || user.username}</strong><small>{user.role_label}</small></span>
      </NavLink>
      <div className="row" style={{ gap: '0.4rem' }}>
        {isStaff && <NavLink to="/admin" className="btn btn-sm">{t('nav.admin')}</NavLink>}
        <button className="btn btn-sm btn-ghost" onClick={logout}>{t('auth.logout')}</button>
      </div>
    </div>
  )
}

// Unread messages counter, kept live: refreshed on every message event of the stream.
function useUnread(user) {
  const [unread, setUnread] = useState(0)
  useEffect(() => {
    if (!user) return undefined
    api.get('/api/messages/rooms').then((d) => rememberRooms(d.rooms)).catch(() => {})
    return onLive((e) => {
      const m = e.message
      if (e.type !== 'message' || !m || m.sender_id === user) return
      const here = window.location.pathname === `/app/messages/${e.room_id}` && !document.hidden
      if (isMuted(e.room_id)) return
      const p = roomPrefs(e.room_id)
      playTone(p?.sound && p.sound !== 'default' ? p.sound : soundSettings().message)
      if (!here) {
        const what = m.body || { image: '📷 Photo', audio: '🎤 Message vocal', file: `📎 ${m.file_name}` }[m.kind] || ''
        showNotification(m.sender, what.slice(0, 140), `/app/messages/${e.room_id}`)
      }
    })
  }, [user])
  useEffect(() => {
    if (!user) { stopLive(); setUnread(0); return undefined }
    let timer = null
    const refresh = () => api.get('/api/messages/unread').then((d) => setUnread(d.unread)).catch(() => {})
    refresh()
    const off = onLive((e) => {
      if (e.type === 'message' || e.type === 'read' || e.type === 'delete' || e.type === 'room') {
        clearTimeout(timer)
        timer = setTimeout(refresh, 300)
      }
    })
    return () => { off(); clearTimeout(timer) }
  }, [user])
  return unread
}

// While a call is open, moving to another page shrinks it into a small bar instead of ending it.
function CallAutoMinimize() {
  const { call, setMinimized } = useCall()
  const { pathname } = useLocation()
  const roomId = call?.roomId
  useEffect(() => { if (roomId) setMinimized(true) }, [pathname]) // eslint-disable-line react-hooks/exhaustive-deps
  return null
}

// v12: the selected subject drives every page (programme, QCM, BAC, videos…) and which subject
// tools (Laboratoire SVT, Atelier) appear in the menu.
function SidebarSubject() {
  const { subjects, mySubjects, current, setCurrent, currentSubject } = useSubjects()
  const list = mySubjects.length ? mySubjects : subjects
  return (
    <label className="sidebar-subject" style={{ '--subject': currentSubject.color }}>
      <span>Matière</span>
      <select value={current} onChange={(e) => setCurrent(e.target.value)} aria-label="Matière sélectionnée">
        {list.map((s) => <option key={s.slug} value={s.slug}>{s.name}</option>)}
        {!list.some((s) => s.slug === current) && <option value={current}>{currentSubject.name}</option>}
      </select>
    </label>
  )
}

export function WorkspaceBar() {
  const { lang } = usePrefs()
  const { isStaff, modulesOff } = useAuth()
  const { site } = useSite()
  const { pathname } = useLocation()
  const { current: subject } = useSubjects()
  const ws = workspaceOf(pathname)
  if (!ws) return null
  // the tool being used stays in the tabs even when it belongs to another subject (direct link)
  const tools = ws.tools.filter((t) => visibleTools(ws, { isStaff, showAi: site.show_ai, modulesOff, subject }).includes(t)
    || (visibleTools(ws, { isStaff, showAi: site.show_ai, modulesOff }).includes(t) && toolMatches(t, pathname)))
  if (tools.length < 2 || (pathname === ws.to && ws.id !== 'dashboard' && ws.id !== 'communaute' && ws.id !== 'moi')) return null
  return (
    <nav className="ws-bar no-print" aria-label={L(ws.label, lang)}>
      {!tools.some((x) => x.to === ws.to) && <NavLink to={ws.to} end className="ws-bar-home" title={L(ws.label, lang)}><Icon name={ws.icon} size={18} /><span>{L(ws.label, lang)}</span></NavLink>}
      <div className="ws-bar-tabs">
        {tools.map((tool) => (
          <NavLink key={tool.to} to={tool.to} end className={() => `ws-tab ${toolMatches(tool, pathname) ? 'active' : ''}`}>
            <Icon name={tool.icon} size={16} />{L(tool.label, lang)}
          </NavLink>
        ))}
      </div>
      <BookmarkButton />
    </nav>
  )
}

export default function AppLayout() {
  const { t, lang } = usePrefs()
  const { site, maintenance } = useSite()
  const { user, isStaff, logout, modulesOff } = useAuth()
  const unread = useUnread(modulesOff.includes('messages') ? null : user?.id)
  const [open, setOpen] = useState(false)
  const location = useLocation()
  const { canInstall, install } = useInstallPrompt()
  const online = useOnline()
  const current = workspaceOf(location.pathname)
  const { current: subject } = useSubjects()
  const offTool = offModuleFor(location.pathname, modulesOff)

  useEffect(() => setOpen(false), [location.pathname])
  useEffect(() => { if (user?.id) refreshPush() }, [user?.id])
  useEffect(() => {                                   // /app/parametres#notifications → scroll to it
    if (!location.hash) return undefined
    let tries = 0
    const t = setInterval(() => {
      const el = document.getElementById(decodeURIComponent(location.hash.slice(1)))
      if (el || ++tries > 20) { clearInterval(t); el?.scrollIntoView({ behavior: 'smooth', block: 'start' }) }
    }, 100)
    return () => clearInterval(t)
  }, [location.pathname, location.hash])
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && setOpen(false)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  if (maintenance.on && !isStaff) {
    return (
      <div className="maint-screen" role="alert">
        <div className="maint-card">
          <div className="maint-orbit" aria-hidden="true"><span /><span /><span /></div>
          <Logo to="/" />
          <h1>{lang === 'ar' ? 'الموقع في صيانة' : 'Site en maintenance'}</h1>
          <p>{maintenance.message || (lang === 'ar' ? 'نعود بعد دقائق.' : 'Nous revenons dans quelques minutes. Merci de votre patience !')}</p>
          <div className="row" style={{ justifyContent: 'center' }}>
            <button className="btn btn-primary" onClick={() => window.location.reload()}>{lang === 'ar' ? 'إعادة المحاولة' : 'Réessayer'}</button>
            {user && <button className="btn btn-ghost" onClick={logout}>{lang === 'ar' ? 'خروج' : 'Se déconnecter'}</button>}
          </div>
        </div>
      </div>
    )
  }

  return (
    <CallProvider>
    <CallAutoMinimize />
    <div className="app-shell">
      <a href="#content" className="skip-link">Aller au contenu</a>
      <aside className={`sidebar ${open ? 'open' : ''}`} aria-label="Menu principal">
        <div className="sidebar-head">
          <Logo to="/" />
        </div>
        <SidebarSubject />
        <nav className="sidebar-nav" aria-label="Espaces de travail">
          {WORKSPACES.filter((ws) => workspaceVisible(ws, subject) || current?.id === ws.id).map((ws) => {
            const active = current?.id === ws.id
            const tools = visibleTools(ws, { isStaff, showAi: site.show_ai, modulesOff, subject })
              .concat(ws.tools.filter((t) => t.subject && !t.subject.includes(subject) && toolMatches(t, location.pathname)))
            const wsTo = offModuleFor(ws.to, modulesOff) ? (tools[0]?.to || '/app') : ws.to
            const wsUnread = ws.tools.some((x) => x.badge === 'messages') && unread > 0
            return (
              <div key={ws.id} className={`ws-entry ${active ? 'open' : ''}`}>
                <NavLink to={wsTo} end className={() => `nav-item ws-item ${active ? 'active' : ''}`} aria-current={active ? 'page' : undefined}>
                  <span className="nav-icon"><Icon name={ws.icon} /></span>
                  <span className="nav-label">{L(ws.label, lang)}</span>
                  {wsUnread && <span className="nav-badge" aria-label={`${unread} message(s) non lu(s)`}>{unread > 99 ? '99+' : unread}</span>}
                </NavLink>
                {active && tools.length > 1 && (
                  <div className="ws-sub" role="group" aria-label={L(ws.label, lang)}>
                    {tools.map((tool, i) => (
                      <Fragment key={tool.to}>
                        {ws.groups && tool.group !== tools[i - 1]?.group && <div className="ws-sub-group">{ws.groups[tool.group]}</div>}
                        <NavLink to={tool.to} end className={() => `ws-sub-item ${toolMatches(tool, location.pathname) ? 'active' : ''}`}>
                          {L(tool.label, lang)}
                        </NavLink>
                      </Fragment>
                    ))}
                  </div>
                )}
              </div>
            )
          })}
        </nav>
        <div className="sidebar-foot">
          <UserBox />
          <Credits />
        </div>
      </aside>
      {open && <div className="scrim" onClick={() => setOpen(false)} aria-hidden="true" />}

      <div className="app-main">
        <header className="topbar">
          <button className="btn btn-ghost btn-sm menu-btn top-icon" onClick={() => setOpen(true)} aria-label="Ouvrir le menu" aria-expanded={open}>
            <Icon name="menu" size={20} />
          </button>
          <div className="topbar-brand faint">{current ? <><Icon name={current.icon} size={17} /> <span>{L(current.label, lang)}</span></> : <span>{site.brand_name}</span>}</div>
          {site.show_ai && !modulesOff.includes('assistant') && <NavLink to="/app/assistant" className="btn btn-sm topbar-ai" title="Assistant IA"><Icon name="sparkle" size={16} /><span>Assistant</span></NavLink>}
          <NotificationBell user={user} />
          {canInstall && <button className="btn btn-sm" onClick={install} title="Ajouter l’application à l’écran d’accueil ou au bureau">📲 Installer l’app</button>}
          <TopControls />
        </header>
        {!online && <div className="offline-banner" role="status">Hors ligne : les cours déjà ouverts restent lisibles. Messages et appels reviendront avec la connexion.</div>}
        {site.announcement && <div className={`site-announce alert alert-${site.announcement_level === 'warn' ? 'warn' : site.announcement_level === 'ok' ? 'ok' : 'info'}`} role="status">{site.announcement}</div>}
        <main id="content" className="content">
          <WorkspaceBar />
          <div className="page-enter" key={location.pathname}>
            {offTool ? (
              <div className="card stack module-off" role="status">
                <h1 style={{ margin: 0 }}>{L(offTool.label, lang)}</h1>
                <p className="muted" style={{ margin: 0 }}>Cet outil a été désactivé par l’administration de l’établissement pour votre profil.</p>
                <div><NavLink className="btn btn-primary" to="/app">Retour au tableau de bord</NavLink></div>
              </div>
            ) : <Outlet />}
          </div>
        </main>
        <PointsToast />
      </div>
      {site.show_mascot && <Mascot />}
    </div>
    </CallProvider>
  )
}
