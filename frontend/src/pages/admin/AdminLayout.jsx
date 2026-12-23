import { useEffect, useMemo, useState } from 'react'
import { Navigate, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { Logo } from '../../components/Brand'
import Icon from '../../components/Icon'
import { TopControls } from '../../components/AppLayout'
import { useAuth } from '../../lib/auth'
import './admin.css'

// v9.2: grouped sidebar. Each entry is shown only if the server says this account has the
// permission; the server checks the same permission on every request (hiding is only clarity).
export const ADMIN_GROUPS = [
  { title: 'Vue d’ensemble', items: [
    { to: '/admin/vue-ensemble', label: 'Vue d’ensemble', icon: 'grid', perm: 'users.view', hint: 'Comptes, contenus, IA, stockage, santé — chiffres réels', isNew: true },
    { to: '/admin/statistiques', label: 'Statistiques', icon: 'chart', perm: 'analytics.view', hint: 'Période au choix, contenus populaires, export CSV', isNew: true },
    { to: '/admin/signalements', label: 'Signalements', icon: 'flag', perm: 'reports.manage', hint: 'Erreurs signalées, PDF cassés, demandes de publication', isNew: true },
    { to: '/admin/centre', label: 'Centre de contrôle', icon: 'chart', perm: 'users.view', hint: 'Chiffres, éléments à traiter, santé du système' },
    { to: '/admin/analyses', label: 'Analyses pédagogiques', icon: 'chart', perm: 'users.view', hint: 'Réussite par chapitre, questions difficiles, contenus manquants', isNew: true },
  ] },
  { title: 'Contenu pédagogique', items: [
    { to: '/admin/studio', label: 'Content Studio', icon: 'layers', perm: 'content.manage_own', hint: 'Tous les contenus et leur statut, au même endroit', isNew: true },
    { to: '/admin/structure', label: 'Structure', icon: 'list', perm: 'content.manage_all', hint: 'Niveaux, matières, filières, unités et semestres', isNew: true },
    { to: '/admin/bibliotheque-pdf', label: 'Bibliothèque PDF', icon: 'file', perm: 'content.manage_own', hint: 'Couvertures, métadonnées, versions, statistiques', isNew: true },
    { to: '/admin/examens', label: 'Examens A4', icon: 'clipboard', perm: 'exams.design', hint: 'Concevoir sujet, corrigé et barème (PDF A4)', isNew: true },
    { to: '/admin/generateur-lecons', label: 'Leçons longues (IA)', icon: 'book', perm: 'ai.generate', hint: 'Plan + rédaction section par section', isNew: true },
    { to: '/admin/philosophie', label: 'Philosophie', icon: 'bulb', perm: 'philo.manage', hint: 'Méthodologies, philosophes, concepts, grilles', isNew: true },
    { to: '/admin/matieres', label: 'Matières & filières', icon: 'layers', perm: 'content.manage_all', hint: 'Les 5 matières, les filières du BAC, les matières des professeurs', isNew: true },
    { to: '/admin', label: 'Documents', icon: 'file', perm: 'content.manage_own', end: true, hint: 'PDF, Word, textes et photos de cours' },
    { to: '/admin/programme', label: 'Programme & leçons', icon: 'book', perm: 'content.manage_own', hint: 'Chapitres et leçons' },
    { to: '/admin/import', label: 'Import / export JSON', icon: 'upload', perm: 'content.manage_own', hint: 'Ajouter beaucoup de leçons d’un coup' },
    { to: '/admin/bibliotheque', label: 'QCM & exercices', icon: 'clipboard', perm: 'content.manage_own', hint: 'Bibliothèque, questions, exercices' },
    { to: '/admin/archive-bac', label: 'Archive BAC', icon: 'archive', perm: 'content.manage_own', hint: 'Sujets d’examens nationaux' },
    { to: '/admin/dictionnaire', label: 'Dictionnaire', icon: 'dict', perm: 'content.manage_own', hint: 'Termes FR / AR' },
    { to: '/admin/videos', label: 'Vidéos', icon: 'film', perm: 'content.manage_all', hint: 'Vidéos des leçons' },
  ] },
  { title: 'Communauté', items: [
    { to: '/admin/utilisateurs', label: 'Utilisateurs', icon: 'users', perm: 'users.view', hint: 'Comptes, rôles, invitations' },
    { to: '/admin/roles', label: 'Rôles & permissions', icon: 'shield', perm: 'users.view', hint: 'Matrice, droits par compte, suspension, export', isNew: true },
    { to: '/admin/points', label: 'Ilmova Points', icon: 'star', perm: 'users.manage', hint: 'Barème et récompenses' },
    { to: '/admin/support', label: 'Aide & support', icon: 'chat', perm: 'support.manage', hint: 'Demandes des utilisateurs, FAQ', isNew: true },
    { to: '/admin/annonces', label: 'Annonces', icon: 'broadcast', perm: 'notifications.broadcast', hint: 'Notifications à tous ou à une classe' },
  ] },
  { title: 'Sécurité', items: [
    { to: '/admin/securite', label: 'Tableau de sécurité', icon: 'shield', perm: 'security.view', hint: 'Alertes, comptes bloqués' },
    { to: '/admin/journal', label: 'Journal d’audit', icon: 'list', perm: 'audit.view', hint: 'Qui a fait quoi' },
    { to: '/admin/sauvegardes', label: 'Sauvegardes', icon: 'archive', perm: 'system.backup', hint: 'Exporter, importer, restaurer tout le site' },
  ] },
  { title: 'Configuration', items: [
    { to: '/admin/integrations', label: 'Intégrations & API', icon: 'key', perm: 'integrations.manage', hint: 'Clés API, e-mail, images IA, appels' },
    { to: '/admin/ia', label: 'IA & utilisation', icon: 'sparkle', perm: 'ai.configure', hint: 'Modèles gratuits, consommation' },
    { to: '/admin/centre-ia', label: 'Centre IA', icon: 'sparkle', perm: 'ai.configure', hint: 'Fonctions, quotas, prompts, journal des requêtes', isNew: true },
    { to: '/admin/parametres', label: 'Personnalisation & paramètres', icon: 'gear', perm: 'site.customize', hint: 'Logo, favicon, accueil, pied de page, paramètres', isNew: true },
    { to: '/admin/apparence', label: 'Apparence', icon: 'palette', perm: 'site.customize', hint: 'Nom, couleurs, textes du site' },
    { to: '/admin/modules', label: 'Modules par rôle', icon: 'layers', perm: 'system.manage', hint: 'Activer ou couper un outil pour les élèves ou les professeurs', isNew: true },
    { to: '/admin/systeme', label: 'Système & maintenance', icon: 'gear', perm: 'system.manage', hint: 'Santé du serveur, mode maintenance, nettoyage' },
  ] },
]
// Kept for code that imported the flat list before v9.2.
export const ADMIN_TABS = ADMIN_GROUPS.flatMap((g) => g.items)

export function RequirePermission({ perm, children }) {
  const { can } = useAuth()
  if (!can(perm)) {
    return <div className="alert alert-error" role="alert">Accès refusé : votre rôle ne permet pas d’ouvrir cette section.</div>
  }
  return children
}

// v9.3: préférences d’affichage de l’admin (propres à ce navigateur, sans effet sur le site élève).
export const ACCENTS = {
  cyan: ['Cyan', '#818cf8', '#0891b2'], indigo: ['Indigo', '#818cf8', '#4f46e5'], emerald: ['Émeraude', '#34d399', '#059669'],
  amber: ['Ambre', '#fbbf24', '#d97706'], rose: ['Rose', '#fb7185', '#e11d48'], violet: ['Violet', '#c084fc', '#9333ea'],
}
const PREFS_KEY = 'svt-admin-prefs'
const DEFAULT_PREFS = { accent: 'cyan', density: 'comfortable', collapsed: false, motion: true }
function loadPrefs() {
  try { return { ...DEFAULT_PREFS, ...JSON.parse(localStorage.getItem(PREFS_KEY) || '{}') } } catch { return DEFAULT_PREFS }
}

function Customizer({ prefs, set, onClose }) {
  return (
    <div className="custo anim-pop" role="dialog" aria-label="Personnaliser l’administration">
      <div className="custo-head"><strong><Icon name="palette" size={16} /> Personnaliser</strong>
        <button className="btn btn-ghost btn-sm icon-btn" onClick={onClose} aria-label="Fermer"><Icon name="close" size={16} /></button></div>
      <div className="custo-label">Couleur d’accent</div>
      <div className="custo-swatches">
        {Object.entries(ACCENTS).map(([k, [label, dark]]) => (
          <button key={k} className={`swatch ${prefs.accent === k ? 'on' : ''}`} style={{ '--sw': dark }} title={label} aria-label={label}
            aria-pressed={prefs.accent === k} onClick={() => set({ accent: k })} />
        ))}
      </div>
      <div className="custo-label">Densité</div>
      <div className="seg">
        {[['comfortable', 'Confortable'], ['compact', 'Compacte']].map(([k, l]) => (
          <button key={k} aria-pressed={prefs.density === k} onClick={() => set({ density: k })}>{l}</button>
        ))}
      </div>
      <label className="check-line"><input type="checkbox" checked={prefs.motion} onChange={(e) => set({ motion: e.target.checked })} /> Animations</label>
      <label className="check-line"><input type="checkbox" checked={prefs.collapsed} onChange={(e) => set({ collapsed: e.target.checked })} /> Menu réduit (icônes seules)</label>
      <button className="btn btn-ghost btn-sm" onClick={() => set(DEFAULT_PREFS)}>Réinitialiser</button>
    </div>
  )
}

function Shortcuts({ onClose }) {
  const rows = [['Ctrl / ⌘ K', 'Aller à une section'], ['?', 'Afficher cette aide'], ['G puis D', 'Documents'], ['G puis I', 'Import / export'],
    ['G puis U', 'Utilisateurs'], ['G puis C', 'Centre de contrôle'], ['G puis S', 'Sauvegardes'], ['[', 'Réduire / déplier le menu'], ['Échap', 'Fermer']]
  return (
    <div className="cmdk-scrim" onMouseDown={onClose}>
      <div className="cmdk anim-pop" role="dialog" aria-modal="true" aria-label="Raccourcis clavier" onMouseDown={(e) => e.stopPropagation()}>
        <div className="custo-head" style={{ padding: '.9rem 1rem' }}><strong><Icon name="grid" size={16} /> Raccourcis clavier</strong>
          <button className="btn btn-ghost btn-sm icon-btn" onClick={onClose} aria-label="Fermer"><Icon name="close" size={16} /></button></div>
        <ul className="kbd-list">{rows.map(([k, l]) => <li key={k}><kbd>{k}</kbd><span>{l}</span></li>)}</ul>
      </div>
    </div>
  )
}

function currentItem(pathname, items) {
  const exact = items.find((i) => i.to === pathname)
  if (exact) return exact
  if (pathname.startsWith('/admin/documents/')) return items.find((i) => i.to === '/admin')
  return [...items].filter((i) => i.to !== '/admin' && pathname.startsWith(i.to)).sort((a, b) => b.to.length - a.to.length)[0]
}

// Ctrl/⌘ K: jump to any section by typing a few letters.
function CommandPalette({ items, onClose }) {
  const [q, setQ] = useState('')
  const [i, setI] = useState(0)
  const navigate = useNavigate()
  const fold = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
  const list = items.filter((it) => fold(`${it.label} ${it.hint || ''} ${it.group}`).includes(fold(q)))
  const go = (it) => { navigate(it.to); onClose() }
  return (
    <div className="cmdk-scrim" onMouseDown={onClose}>
      <div className="cmdk" role="dialog" aria-modal="true" aria-label="Aller à une section" onMouseDown={(e) => e.stopPropagation()}>
        <div className="cmdk-input">
          <Icon name="search" size={18} />
          <input autoFocus value={q} placeholder="Aller à… (documents, import, clés API, utilisateurs…)"
            onChange={(e) => { setQ(e.target.value); setI(0) }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') { e.preventDefault(); setI((n) => Math.min(n + 1, list.length - 1)) }
              if (e.key === 'ArrowUp') { e.preventDefault(); setI((n) => Math.max(n - 1, 0)) }
              if (e.key === 'Enter' && list[i]) go(list[i])
              if (e.key === 'Escape') onClose()
            }} />
          <kbd>Échap</kbd>
        </div>
        <ul className="cmdk-list" role="listbox">
          {list.map((it, n) => (
            <li key={it.to} role="option" aria-selected={n === i}>
              <button className={n === i ? 'active' : ''} onMouseEnter={() => setI(n)} onClick={() => go(it)}>
                <Icon name={it.icon} size={18} />
                <span className="cmdk-label">{it.label}<small>{it.hint}</small></span>
                <span className="cmdk-group">{it.group}</span>
              </button>
            </li>
          ))}
          {!list.length && <li className="faint cmdk-empty">Aucune section ne correspond.</li>}
        </ul>
      </div>
    </div>
  )
}

export default function AdminLayout() {
  const { user, loading, isStaff, can, logout } = useAuth()
  const location = useLocation()
  const [open, setOpen] = useState(false)          // mobile drawer
  const [palette, setPalette] = useState(false)
  const [help, setHelp] = useState(false)
  const [custo, setCusto] = useState(false)
  const [prefs, setPrefs] = useState(loadPrefs)
  const navigate = useNavigate()
  const setPref = (patch) => setPrefs((p) => {
    const next = { ...p, ...patch }
    try { localStorage.setItem(PREFS_KEY, JSON.stringify(next)) } catch { /* stockage plein ou désactivé */ }
    return next
  })

  const groups = useMemo(() => ADMIN_GROUPS
    .map((g) => ({ ...g, items: g.items.filter((it) => can(it.perm)) }))
    .filter((g) => g.items.length), [can])
  const flat = useMemo(() => groups.flatMap((g) => g.items.map((it) => ({ ...it, group: g.title }))), [groups])
  const here = currentItem(location.pathname, flat)

  useEffect(() => { setOpen(false) }, [location.pathname])
  useEffect(() => {
    document.documentElement.dataset.admMotion = prefs.motion ? 'on' : 'off'
    return () => { delete document.documentElement.dataset.admMotion }
  }, [prefs.motion])
  useEffect(() => {
    const GO = { d: '/admin', i: '/admin/import', u: '/admin/utilisateurs', c: '/admin/centre', s: '/admin/sauvegardes' }
    let pendingG = 0
    const onKey = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setPalette((v) => !v); return }
      const t = e.target
      if (e.ctrlKey || e.metaKey || e.altKey || t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return
      if (e.key === 'Escape') { setHelp(false); setCusto(false); return }
      if (e.key === '?') { setHelp((v) => !v); return }
      if (e.key === '[') { setPrefs((p) => { const n = { ...p, collapsed: !p.collapsed }; try { localStorage.setItem(PREFS_KEY, JSON.stringify(n)) } catch { /* */ } return n }); return }
      const k = e.key.toLowerCase()
      if (k === 'g') { pendingG = Date.now(); return }
      if (GO[k] && Date.now() - pendingG < 1200) { pendingG = 0; navigate(GO[k]) }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [navigate])
  useEffect(() => { document.title = here ? `${here.label} · Administration` : 'Administration' }, [here])

  if (loading) return <div className="admin-login"><span className="spinner" /></div>
  if (!user) return <Navigate to={`/connexion?next=${encodeURIComponent(location.pathname)}`} replace />
  if (!isStaff) {
    return (
      <div className="admin-login">
        <div className="card stack" style={{ maxWidth: 440, textAlign: 'center' }}>
          <h1 style={{ fontSize: '1.3rem' }}>Espace réservé</h1>
          <p className="muted">L’administration est réservée aux professeurs et aux administrateurs.</p>
          <NavLink to="/app" className="btn btn-primary">Retour à mon espace</NavLink>
        </div>
      </div>
    )
  }
  const initials = (user.full_name || user.username || '?').split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase()

  return (
    <div className={`admin2 ${open ? 'is-open' : ''} ${prefs.collapsed ? 'is-collapsed' : ''} ${prefs.motion ? '' : 'no-motion'}`}
      data-accent={prefs.accent} data-density={prefs.density}>
      <aside className="adm-side" aria-label="Administration">
        <div className="adm-side-head">
          <Logo to={can('users.view') ? '/admin/centre' : '/admin'} />
          <span className="adm-badge">Admin</span>
        </div>
        <button className="adm-search" onClick={() => setPalette(true)}>
          <Icon name="search" size={16} /><span>Rechercher…</span><kbd>Ctrl K</kbd>
        </button>
        <nav className="adm-nav">
          {groups.map((g) => (
            <div key={g.title} className="adm-group">
              <div className="adm-group-title">{g.title}</div>
              {g.items.map((it) => (
                <NavLink key={it.to} to={it.to} end={it.end} className="adm-link" title={prefs.collapsed ? it.label : it.hint}>
                  <Icon name={it.icon} size={18} />
                  <span>{it.label}</span>
                  {it.isNew && <em className="adm-new">nouveau</em>}
                </NavLink>
              ))}
            </div>
          ))}
        </nav>
        <div className="adm-side-foot">
          <NavLink to="/app/profil" className="adm-user">
            <span className="adm-avatar" aria-hidden="true">{user.photo_url ? <img src={user.photo_url} alt="" /> : initials}</span>
            <span className="adm-user-text"><strong>{user.full_name || user.username}</strong><small>{user.role_label}</small></span>
          </NavLink>
          {custo && <Customizer prefs={prefs} set={setPref} onClose={() => setCusto(false)} />}
          <div className="adm-foot-actions">
            <button className={`btn btn-sm btn-ghost ${custo ? 'active' : ''}`} onClick={() => setCusto((v) => !v)} title="Couleur, densité, animations"><Icon name="palette" size={16} /> <span>Thème</span></button>
            <button className="btn btn-sm btn-ghost" onClick={() => setPref({ collapsed: !prefs.collapsed })} title="Réduire / déplier le menu ( [ )" aria-label="Réduire le menu">
              <Icon name={prefs.collapsed ? 'expand' : 'shrink'} size={16} /> <span>{prefs.collapsed ? 'Déplier' : 'Réduire'}</span></button>
            <NavLink to="/app" className="btn btn-sm btn-ghost" title="Retour au site élève"><Icon name="external" size={16} /> <span>Site</span></NavLink>
            <button className="btn btn-sm btn-ghost" onClick={logout} title="Se déconnecter"><Icon name="logout" size={16} /> <span>Quitter</span></button>
          </div>
        </div>
      </aside>
      {open && <div className="adm-scrim" onClick={() => setOpen(false)} />}

      <div className="adm-main">
        <header className="adm-top">
          <button className="btn btn-ghost btn-sm adm-burger" onClick={() => setOpen(true)} aria-label="Ouvrir le menu"><Icon name="menu" /></button>
          <div className="adm-title">
            <span className="adm-crumb">Administration{here ? ` · ${flat.find((x) => x.to === here.to)?.group}` : ''}</span>
            <strong>{here?.label || 'Administration'}</strong>
          </div>
          <div className="row adm-top-actions">
            <button className="btn btn-ghost btn-sm adm-help" onClick={() => setHelp(true)} aria-label="Raccourcis clavier" title="Raccourcis clavier ( ? )"><kbd>?</kbd></button>
            <button className="btn btn-ghost btn-sm adm-top-search" onClick={() => setPalette(true)} aria-label="Rechercher une section"><Icon name="search" size={18} /></button>
            <TopControls />
          </div>
        </header>
        <main className="content adm-content" id="content">
          <div key={location.pathname} className="adm-enter"><Outlet /></div>
        </main>
      </div>
      {palette && <CommandPalette items={flat} onClose={() => setPalette(false)} />}
      {help && <Shortcuts onClose={() => setHelp(false)} />}
    </div>
  )
}
