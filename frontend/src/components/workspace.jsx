// Building blocks shared by the v7 workspaces: hub page, tool cards with a subtle 3D tilt,
// the "my saved documents" panel (sci items), bookmarks and PNG/PDF export helpers.
import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { api } from '../lib/api'
import { useAuth } from '../lib/auth'
import { usePrefs } from '../lib/prefs'
import { useSite } from '../lib/site'
import { L, visibleTools, WORKSPACES } from '../lib/workspaces'
import { useSubjects } from '../lib/subjects'
import Icon from './Icon'

const reduceMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

// Pointer-driven tilt (max ~6°) + a light spot following the pointer. Disabled when the admin
// sets effects to "off" or the system asks for reduced motion.
export function useTilt(strength = 6) {
  const ref = useRef(null)
  useEffect(() => {
    const el = ref.current
    if (!el || reduceMotion() || document.documentElement.dataset.effects === 'off') return undefined
    const k = document.documentElement.dataset.effects === 'rich' ? strength * 1.5 : strength
    const move = (e) => {
      const r = el.getBoundingClientRect()
      const x = (e.clientX - r.left) / r.width
      const y = (e.clientY - r.top) / r.height
      el.style.setProperty('--mx', `${x * 100}%`)
      el.style.setProperty('--my', `${y * 100}%`)
      el.style.transform = `perspective(900px) rotateX(${(0.5 - y) * k}deg) rotateY(${(x - 0.5) * k}deg) translateY(-2px)`
    }
    const leave = () => { el.style.transform = '' }
    el.addEventListener('pointermove', move)
    el.addEventListener('pointerleave', leave)
    return () => { el.removeEventListener('pointermove', move); el.removeEventListener('pointerleave', leave) }
  }, [strength])
  return ref
}

export function ToolCard({ tool, lang = 'fr', index = 0, children }) {
  const ref = useTilt()
  return (
    <Link ref={ref} to={tool.to} className="tool-card reveal" style={{ '--i': index }}>
      <span className="tool-card-icon"><Icon name={tool.icon} size={22} /></span>
      <span className="tool-go"><Icon name="arrow" size={18} /></span>
      <h3>{L(tool.label, lang)}</h3>
      {tool.desc && <p>{tool.desc}</p>}
      {tool.ref && <span className="badge">Raccourci</span>}
      {children}
    </Link>
  )
}

export function WorkspaceHub({ id, stats, children, before }) {
  const { lang } = usePrefs()
  const { isStaff, modulesOff } = useAuth()
  const { site } = useSite()
  const ws = WORKSPACES.find((w) => w.id === id)
  const { current: subject } = useSubjects()
  const tools = visibleTools(ws, { isStaff, showAi: site.show_ai, withRefs: true, modulesOff, subject })
  const groups = ws.groups ? Object.entries(ws.groups) : [[null, null]]
  return (
    <div className="stack" style={{ gap: '1.5rem' }}>
      <header className="hub-hero">
        <span className="orb" style={{ width: 220, height: 220, background: 'var(--cyan)', top: -90, insetInlineEnd: 80 }} aria-hidden="true" />
        <span className="eyebrow">Espace de travail</span>
        <h1>{L(ws.label, lang)}</h1>
        <p className="muted">{L(ws.desc, lang)}</p>
        {stats && <div className="hub-stats">{stats.map(([v, label]) => <div key={label} className="hub-stat"><strong>{v}</strong><span>{label}</span></div>)}</div>}
        <span className="hub-hero-icon"><Icon name={ws.icon} size={120} strokeWidth={1} /></span>
      </header>
      {before}
      {groups.map(([g, title]) => {
        const list = tools.filter((x) => !g || x.group === g)
        if (!list.length) return null
        return (
          <section key={g || 'all'} className="stack" style={{ gap: '0.8rem' }}>
            {title && <h2 className="hub-group-title">{title}</h2>}
            <div className="tool-grid">
              {list.map((tool, i) => <ToolCard key={tool.to} tool={tool} lang={lang} index={i} />)}
            </div>
          </section>
        )
      })}
      {children}
    </div>
  )
}

export function ToolHeader({ icon, title, children, actions }) {
  return (
    <header className="tool-head">
      <div>
        <h1><Icon name={icon} size={26} />{title}</h1>
        {children && <p className="muted">{children}</p>}
      </div>
      {actions && <div className="row">{actions}</div>}
    </header>
  )
}

// ----------------------------------------------------------------- saved documents (sci items)
export function useSciItems(kind) {
  const { user } = useAuth()
  const [items, setItems] = useState([])
  const [error, setError] = useState(null)
  const reload = useCallback(() => {
    if (!user) { setItems([]); return Promise.resolve() }
    return api.get(`/api/sci-items?kind=${kind}`).then((d) => setItems(d.items)).catch((e) => setError(e.message))
  }, [user, kind])
  useEffect(() => { reload() }, [reload])
  return { items, error, reload, loggedIn: !!user }
}

/** Save / open / delete panel. `getData()` returns the tool's JSON; `onOpen(data, item)` restores it. */
export function SavePanel({ kind, getData, onOpen, defaultTitle = '', current, setCurrent }) {
  const { items, reload, loggedIn } = useSciItems(kind)
  const [title, setTitle] = useState(defaultTitle)
  const [msg, setMsg] = useState(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => { if (current?.title) setTitle(current.title) }, [current])

  if (!loggedIn) return <div className="card faint" style={{ fontSize: '0.88rem' }}><Link to="/connexion">Connectez-vous</Link> pour enregistrer vos travaux dans votre espace (ils restent privés).</div>
  const save = async (asNew) => {
    setBusy(true); setMsg(null)
    try {
      const body = { kind, title: title.trim() || defaultTitle || 'Sans titre', data: getData() }
      const r = current && !asNew ? await api.patch(`/api/sci-items/${current.id}`, body) : await api.post('/api/sci-items', body)
      setCurrent?.(r.item)
      setMsg({ ok: true, text: 'Enregistré dans Mon espace.' })
      reload()
    } catch (e) { setMsg({ ok: false, text: e.message }) } finally { setBusy(false) }
  }
  const open = async (id) => {
    try {
      const { item } = await api.get(`/api/sci-items/${id}`)
      setCurrent?.(item); setTitle(item.title); onOpen(item.data, item)
      setMsg(null)
    } catch (e) { setMsg({ ok: false, text: e.message }) }
  }
  const remove = async (item) => {
    if (!window.confirm(`Supprimer « ${item.title} » ?`)) return
    await api.del(`/api/sci-items/${item.id}`).catch(() => {})
    if (current?.id === item.id) setCurrent?.(null)
    reload()
  }
  return (
    <section className="card stack" style={{ gap: '0.6rem' }}>
      <h2 className="section-title" style={{ margin: 0, fontSize: '1rem' }}>Enregistrer</h2>
      <label className="field">Titre
        <input className="input" value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} placeholder={defaultTitle} />
      </label>
      <div className="row" style={{ gap: '0.4rem' }}>
        <button className="btn btn-sm btn-primary" disabled={busy} onClick={() => save(false)}>{current ? 'Mettre à jour' : 'Enregistrer'}</button>
        {current && <button className="btn btn-sm" disabled={busy} onClick={() => save(true)}>Enregistrer une copie</button>}
        {current && <button className="btn btn-sm btn-ghost" onClick={() => { setCurrent?.(null); setTitle('') }}>Nouveau</button>}
      </div>
      {msg && <div className={`alert ${msg.ok ? 'alert-ok' : 'alert-error'}`} role="status">{msg.text}</div>}
      {items.length > 0 && (
        <>
          <h3 className="faint" style={{ margin: '0.3rem 0 0' }}>Mes documents ({items.length})</h3>
          <div className="saved-list">
            {items.map((it) => (
              <div key={it.id} className="row" style={{ gap: '0.3rem', flexWrap: 'nowrap' }}>
                <button className={`btn btn-sm btn-ghost ${current?.id === it.id ? 'active' : ''}`} style={{ flex: 1, justifyContent: 'flex-start', overflow: 'hidden' }} onClick={() => open(it.id)}>
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{it.title}</span>
                </button>
                <button className="btn btn-sm btn-ghost btn-danger" aria-label={`Supprimer ${it.title}`} onClick={() => remove(it)}>✕</button>
              </div>
            ))}
          </div>
        </>
      )}
    </section>
  )
}

// ----------------------------------------------------------------- bookmarks
export function BookmarkButton() {
  const { user } = useAuth()
  const { pathname, search } = useLocation()
  const path = pathname + search
  const { items, reload } = useSciItems('bookmark')
  if (!user) return null
  const found = items.find((b) => b.title.split('\u0001')[1] === path)
  const toggle = async () => {
    if (found) await api.del(`/api/sci-items/${found.id}`).catch(() => {})
    else {
      const h1 = document.querySelector('#content h1')?.textContent?.trim() || document.title
      await api.post('/api/sci-items', { kind: 'bookmark', title: `${h1.slice(0, 150)}\u0001${path}`.slice(0, 200), data: { path } }).catch(() => {})
    }
    reload()
    window.dispatchEvent(new Event('svt:bookmarks'))
  }
  return (
    <button className="btn btn-sm btn-ghost bookmark-btn" aria-pressed={!!found} onClick={toggle} title={found ? 'Retirer des favoris' : 'Ajouter aux favoris'}>
      <Icon name="star" size={16} /><span className="sr-only">{found ? 'Retirer des favoris' : 'Ajouter aux favoris'}</span>
    </button>
  )
}
export const bookmarkParts = (item) => { const [label, path] = item.title.split('\u0001'); return { label, path: path || item.data?.path || '/app' } }

// ----------------------------------------------------------------- export helpers
export function downloadDataUrl(dataUrl, filename) {
  const a = document.createElement('a')
  a.href = dataUrl
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
}

export function svgToPng(svg, scale = 2) {
  return new Promise((resolve, reject) => {
    const clone = svg.cloneNode(true)
    const { width, height } = svg.viewBox.baseVal
    clone.setAttribute('width', width); clone.setAttribute('height', height)
    clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
    const xml = new XMLSerializer().serializeToString(clone)
    const img = new Image()
    img.onload = () => {
      const c = document.createElement('canvas')
      c.width = width * scale; c.height = height * scale
      const ctx = c.getContext('2d')
      ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, c.width, c.height)
      ctx.drawImage(img, 0, 0, c.width, c.height)
      resolve(c.toDataURL('image/png'))
    }
    img.onerror = reject
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(xml)}`
  })
}

/** Opens a print window with images (one per page) and an optional title: "Enregistrer en PDF". */
export function printImagesAsPdf(title, images, extraHtml = '') {
  const w = window.open('', '_blank')
  if (!w) { window.alert('Autorisez les fenêtres pop-up pour exporter en PDF.'); return }
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))
  w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)}</title>
<style>body{font-family:system-ui,sans-serif;margin:0;padding:12mm;color:#111}h1{font-size:16pt;margin:0 0 6mm}
img{max-width:100%;display:block;margin:0 auto 6mm;page-break-inside:avoid}.pb{page-break-after:always}
table{border-collapse:collapse;width:100%;font-size:10pt}td,th{border:1px solid #444;padding:4px 6px;text-align:center}th{background:#eef}
caption{font-weight:700;margin-bottom:4px}@page{margin:10mm}</style></head><body>
<h1>${esc(title)}</h1>${extraHtml}${images.map((src, i) => `<img src="${src}" class="${i < images.length - 1 ? 'pb' : ''}">`).join('')}
<script>window.onload=function(){setTimeout(function(){window.print()},250)}</script></body></html>`)
  w.document.close()
}
