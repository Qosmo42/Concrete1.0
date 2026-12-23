// v13: lecteur PDF intégré (pdf.js). Pagination, zoom, plein écran, recherche dans le texte indexé,
// signets et reprise de lecture enregistrés sur le serveur. Le fichier original n'est jamais modifié.
import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import * as pdfjsLib from 'pdfjs-dist'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import { api } from '../lib/api'
import { useAuth } from '../lib/auth'
import { ErrorState, Loading } from '../components/States'
import { ReportButton, SaveButton, useTrackView } from '../components/v13/ContentActions'

pdfjsLib.GlobalWorkerOptions.workerSrc = workerUrl

const ZOOMS = [0.5, 0.75, 1, 1.25, 1.5, 2, 3]

export default function PdfReader() {
  const { id } = useParams()
  const [params] = useSearchParams()
  const { user } = useAuth()
  const [info, setInfo] = useState(null)
  const [error, setError] = useState(null)
  const [pdf, setPdf] = useState(null)
  const [loadPct, setLoadPct] = useState(0)
  const [page, setPage] = useState(1)
  const [pageInput, setPageInput] = useState('1')
  const [zoom, setZoom] = useState('fit')
  const [full, setFull] = useState(false)
  const [side, setSide] = useState(null) // 'search' | 'marks' | null
  const [bookmarks, setBookmarks] = useState([])
  const [q, setQ] = useState('')
  const [hits, setHits] = useState(null)
  const canvasRef = useRef(null)
  const wrapRef = useRef(null)
  const renderTask = useRef(null)
  const saveTimer = useRef(null)
  useTrackView('document', id)

  useEffect(() => {
    let off = false
    api.get(`/api/documents/${id}/info`).then((d) => {
      if (off) return
      setInfo(d)
      const start = Number(params.get('page')) || d.reading?.last_page || 1
      setPage(start); setPageInput(String(start))
      setBookmarks(d.reading?.bookmarks || [])
    }).catch((e) => !off && setError(e))
    return () => { off = true }
  }, [id, params])

  useEffect(() => {
    if (!info) return undefined
    const task = pdfjsLib.getDocument({ url: info.file_url, isEvalSupported: false, disableAutoFetch: false })
    task.onProgress = ({ loaded, total }) => total && setLoadPct(Math.round((100 * loaded) / total))
    task.promise.then(setPdf).catch((e) => setError(new Error(`Impossible d’ouvrir le PDF : ${e.message}`)))
    return () => { task.destroy() }
  }, [info])

  const total = pdf?.numPages || info?.document?.page_count || 1

  // Render the current page; "fit" adapts to the reader width (mobile friendly).
  useEffect(() => {
    if (!pdf) return undefined
    let off = false
    pdf.getPage(Math.min(page, pdf.numPages)).then((p) => {
      if (off) return
      const base = p.getViewport({ scale: 1 })
      const avail = Math.max(280, (wrapRef.current?.clientWidth || 800) - 24)
      const scale = zoom === 'fit' ? avail / base.width : zoom
      const dpr = window.devicePixelRatio || 1
      const vp = p.getViewport({ scale: scale * dpr })
      const canvas = canvasRef.current
      if (!canvas) return
      canvas.width = Math.floor(vp.width); canvas.height = Math.floor(vp.height)
      canvas.style.width = `${Math.floor(vp.width / dpr)}px`; canvas.style.height = `${Math.floor(vp.height / dpr)}px`
      renderTask.current?.cancel()
      renderTask.current = p.render({ canvas, canvasContext: canvas.getContext('2d'), viewport: vp })
      renderTask.current.promise.catch(() => {})
    })
    return () => { off = true }
  }, [pdf, page, zoom, full, side])

  // Save the reading position (debounced) for logged-in users.
  const persist = useCallback((body) => {
    if (!user) return
    clearTimeout(saveTimer.current)
    saveTimer.current = setTimeout(() => api.put(`/api/documents/${id}/reading`, { page_count: total, ...body }).catch(() => {}), 800)
  }, [user, id, total])
  const go = useCallback((n) => {
    const p = Math.max(1, Math.min(total, n))
    setPage(p); setPageInput(String(p)); persist({ last_page: p })
    wrapRef.current?.scrollTo({ top: 0 })
  }, [total, persist])

  useEffect(() => {
    const onKey = (e) => {
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) return
      if (e.key === 'ArrowRight' || e.key === 'PageDown') go(page + 1)
      if (e.key === 'ArrowLeft' || e.key === 'PageUp') go(page - 1)
      if (e.key === 'Escape' && full) setFull(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [go, page, full])

  // Simple swipe navigation on phones.
  const touch = useRef(null)
  const onTouchStart = (e) => { touch.current = e.touches[0].clientX }
  const onTouchEnd = (e) => {
    if (touch.current == null || zoom !== 'fit') return
    const dx = e.changedTouches[0].clientX - touch.current
    if (Math.abs(dx) > 70) go(page + (dx < 0 ? 1 : -1))
    touch.current = null
  }

  const search = async (e) => {
    e.preventDefault()
    setHits(null)
    try { setHits(await api.get(`/api/documents/${id}/search?q=${encodeURIComponent(q)}`)) } catch (err) { setHits({ results: [], error: err.message }) }
  }
  const toggleMark = () => {
    const has = bookmarks.some((b) => b.page === page)
    const next = has ? bookmarks.filter((b) => b.page !== page) : [...bookmarks, { page, label: `Page ${page}` }].sort((a, b) => a.page - b.page)
    setBookmarks(next); persist({ last_page: page, bookmarks: next })
  }

  if (error) return <ErrorState error={error} />
  if (!info) return <Loading />
  const doc = info.document
  const rtl = doc.language === 'ar'
  const marked = bookmarks.some((b) => b.page === page)
  return (
    <div className={`pdf-reader ${full ? 'fullscreen' : ''}`} dir="ltr">
      {!full && (
        <header className="row" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: '.5rem' }}>
          <div>
            <Link to="/app/documents" className="muted" style={{ fontSize: '.85rem' }}>← Documents</Link>
            <h1 style={{ margin: '.15rem 0 0', fontSize: '1.3rem' }} dir={rtl ? 'rtl' : 'auto'}>{doc.title}</h1>
            <div className="v13-meta muted">
              <span>{total} page{total > 1 ? 's' : ''}</span>
              {doc.language && <span className="badge">{doc.language.toUpperCase()}</span>}
              {doc.scanned && <span className="badge badge-amber" title="PDF scanné : la recherche dépend de l’OCR">Scanné</span>}
              {doc.level && <span className="badge">{doc.level}</span>}
            </div>
          </div>
          <div className="v13-row-actions">
            <SaveButton type="document" id={doc.id} initial={info.saved} />
            <ReportButton targetType="document" targetId={doc.id} label={doc.title} defaultCategory="broken_pdf" />
            {info.allow_download !== false && <a className="btn btn-sm" href={info.file_url} download>⬇ Télécharger</a>}
          </div>
        </header>
      )}
      <div className="card pdf-toolbar" role="toolbar" aria-label="Contrôles du lecteur">
        <button className="btn btn-sm" onClick={() => go(page - 1)} disabled={page <= 1} aria-label="Page précédente">‹</button>
        <form onSubmit={(e) => { e.preventDefault(); go(Number(pageInput) || 1) }} className="row" style={{ gap: '.25rem' }}>
          <input className="input pdf-page-input" value={pageInput} onChange={(e) => setPageInput(e.target.value)} inputMode="numeric" aria-label="Numéro de page" />
          <span className="muted">/ {total}</span>
        </form>
        <button className="btn btn-sm" onClick={() => go(page + 1)} disabled={page >= total} aria-label="Page suivante">›</button>
        <span style={{ width: '.5rem' }} />
        <button className="btn btn-sm" aria-label="Zoom arrière" onClick={() => setZoom((z) => ZOOMS[Math.max(0, ZOOMS.indexOf(z === 'fit' ? 1 : z) - 1)])}>−</button>
        <select className="select" value={String(zoom)} onChange={(e) => setZoom(e.target.value === 'fit' ? 'fit' : Number(e.target.value))} aria-label="Zoom">
          <option value="fit">Ajuster</option>
          {ZOOMS.map((z) => <option key={z} value={z}>{Math.round(z * 100)} %</option>)}
        </select>
        <button className="btn btn-sm" aria-label="Zoom avant" onClick={() => setZoom((z) => ZOOMS[Math.min(ZOOMS.length - 1, ZOOMS.indexOf(z === 'fit' ? 1 : z) + 1)])}>+</button>
        <span style={{ flex: 1 }} />
        <button className={`btn btn-sm ${side === 'search' ? 'btn-primary' : ''}`} onClick={() => setSide(side === 'search' ? null : 'search')}>🔍 Rechercher</button>
        {user && <button className={`btn btn-sm ${marked ? 'btn-primary' : ''}`} onClick={toggleMark} aria-pressed={marked}>{marked ? '🔖 Signet' : '🏷 Ajouter un signet'}</button>}
        {user && <button className={`btn btn-sm ${side === 'marks' ? 'btn-primary' : ''}`} onClick={() => setSide(side === 'marks' ? null : 'marks')}>Signets ({bookmarks.length})</button>}
        <button className="btn btn-sm" onClick={() => setFull(!full)}>{full ? '⤡ Quitter le plein écran' : '⤢ Plein écran'}</button>
      </div>
      <div className="pdf-progress" aria-hidden="true"><span style={{ width: `${Math.round((100 * page) / total)}%` }} /></div>
      <div className={`pdf-body ${side ? 'with-side' : ''}`}>
        {side === 'search' && (
          <aside className="card pdf-side">
            <form onSubmit={search} className="row" style={{ gap: '.3rem' }}>
              <input className="input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Mot ou expression…" dir="auto" minLength={2} required />
              <button className="btn btn-sm btn-primary">OK</button>
            </form>
            {hits?.error && <p className="alert alert-error">{hits.error}</p>}
            {hits && !hits.error && (hits.results.length === 0
              ? <p className="muted">Aucun résultat.{hits.scanned ? ' Ce PDF est scanné : seul le texte reconnu par OCR est cherchable.' : ''}</p>
              : <div>{hits.results.map((h, i) => (
                <button key={i} className="pdf-hit" onClick={() => go(h.page)} dir="auto"><strong>p. {h.page}</strong> — {h.excerpt}</button>
              ))}</div>)}
          </aside>
        )}
        {side === 'marks' && (
          <aside className="card pdf-side">
            {bookmarks.length === 0 ? <p className="muted">Aucun signet. Utilisez « Ajouter un signet » sur une page.</p> : bookmarks.map((b) => (
              <button key={b.page} className="pdf-hit" onClick={() => go(b.page)}>🔖 {b.label}</button>
            ))}
          </aside>
        )}
        <div className="pdf-canvas-wrap" ref={wrapRef} onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
          {!pdf ? <div className="stack" style={{ alignItems: 'center', padding: '3rem' }}><span className="spinner" /><span className="muted">Chargement… {loadPct ? `${loadPct} %` : ''}</span></div>
            : <canvas ref={canvasRef} aria-label={`Page ${page} sur ${total}`} role="img" />}
        </div>
      </div>
    </div>
  )
}
