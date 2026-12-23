// Annotation de documents: surligner, encadrer une preuve, flécher, ajouter des notes sur un PDF
// ou une image de "Mes fichiers". Les pages PDF sont rendues en image par le serveur (PyMuPDF).
import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { BoardToolbar, useHistory, VectorBoard } from '../../components/VectorBoard'
import { downloadDataUrl, printImagesAsPdf, SavePanel, svgToPng, ToolHeader, useSciItems } from '../../components/workspace'
import { api } from '../../lib/api'
import { useAuth } from '../../lib/auth'

const toDataUrl = (blob) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(blob) })
const size = (src) => new Promise((res) => { const i = new Image(); i.onload = () => res([i.naturalWidth, i.naturalHeight]); i.src = src })

export default function Annotate() {
  const { user } = useAuth()
  const [files, setFiles] = useState(null)
  const [file, setFile] = useState(null)
  const [page, setPage] = useState(1)
  const [img, setImg] = useState(null)             // { src, w, h }
  const [pages, setPages] = useState({})           // page -> objects
  const history = useHistory([])
  const [tool, setTool] = useState('highlight')
  const [color, setColor] = useState('#d97706')
  const [width, setWidth] = useState(3)
  const [text, setText] = useState('')
  const [selected, setSelected] = useState(null)
  const [current, setCurrent] = useState(null)
  const [msg, setMsg] = useState(null)
  const [busy, setBusy] = useState(false)
  const svg = useRef(null)
  const cache = useRef({})

  const loadFiles = () => api.get('/api/my-files').then((d) => setFiles(d.files.filter((f) => f.kind === 'pdf' || f.kind === 'image'))).catch((e) => setMsg(e.message))
  useEffect(() => { if (user) loadFiles() }, [user])

  const pageCount = file ? (file.kind === 'pdf' ? Math.min(file.pages || 1, 80) : 1) : 0
  useEffect(() => {
    if (!file) return
    let alive = true
    const key = `${file.id}:${page}`
    const go = async () => {
      if (!cache.current[key]) {
        const res = await fetch(`/api/my-files/${file.id}/page/${page}`, { credentials: 'same-origin' })
        if (!res.ok) throw new Error('Page illisible.')
        const src = await toDataUrl(await res.blob())
        const [w, h] = await size(src)
        cache.current[key] = { src, w, h }
      }
      if (alive) setImg(cache.current[key])
    }
    setImg(null)
    go().catch((e) => alive && setMsg(e.message))
    return () => { alive = false }
  }, [file, page])

  const { items: saved } = useSciItems('annotation')
  const reopen = async (id) => {
    const { item } = await api.get(`/api/sci-items/${id}`)
    const f = files?.find((x) => x.id === item.data.file_id)
    if (!f) { setMsg('Le document de ces annotations a été supprimé de Mes fichiers.'); return }
    choose(f, item.data); setCurrent(item)
  }
  const commit = () => ({ ...pages, [page]: history.objects })
  const goPage = (n) => { const all = commit(); setPages(all); history.reset(all[n] || []); setSelected(null); setPage(n) }
  const choose = (f, data) => {
    setFile(f); setPage(1); setPages(data?.pages || {}); history.reset(data?.pages?.[1] || []); setSelected(null)
    if (!data) setCurrent(null)
  }
  const upload = async (e) => {
    const f = e.target.files?.[0]
    if (!f) return
    setBusy(true); setMsg(null)
    const fd = new FormData(); fd.append('file', f)
    try { const { file: nf } = await api.upload('/api/my-files', fd); await loadFiles(); choose(nf) } catch (err) { setMsg(err.message) } finally { setBusy(false) }
  }
  const renderPage = async (n) => {
    const objs = n === page ? history.objects : pages[n] || []
    const key = `${file.id}:${n}`
    if (!cache.current[key]) {
      const res = await fetch(`/api/my-files/${file.id}/page/${n}`, { credentials: 'same-origin' })
      const src = await toDataUrl(await res.blob()); const [w, h] = await size(src)
      cache.current[key] = { src, w, h }
    }
    if (n === page) return svgToPng(svg.current, 1.5)
    // other pages: draw through a temporary off-screen SVG
    const { src, w, h } = cache.current[key]
    const holder = document.createElement('div')
    holder.style.cssText = 'position:fixed;left:-9999px;top:0'
    document.body.appendChild(holder)
    const { createRoot } = await import('react-dom/client')
    const { Shape } = await import('../../components/VectorBoard')
    const root = createRoot(holder)
    await new Promise((r) => { root.render(<svg viewBox={`0 0 ${w} ${h}`} ref={(el) => el && setTimeout(r, 30)}><image href={src} width={w} height={h} />{objs.map((o) => <Shape key={o.id} o={o} />)}</svg>) })
    const png = await svgToPng(holder.querySelector('svg'), 1.5)
    root.unmount(); holder.remove()
    return png
  }
  const exportPdf = async () => {
    const all = commit()
    const list = Object.keys(all).map(Number).filter((n) => all[n]?.length).sort((a, b) => a - b)
    const nums = list.length ? list : [page]
    const imgs = []
    for (const n of nums) imgs.push(await renderPage(n))   // eslint-disable-line no-await-in-loop
    printImagesAsPdf(`${file.filename} (annoté)`, imgs)
  }

  if (!user) return <div className="tool-shell"><ToolHeader icon="highlight" title="Annotation de documents" /><div className="alert alert-info"><Link to="/connexion">Connectez-vous</Link> : les documents à annoter sont rangés dans votre espace privé.</div></div>
  return (
    <div className="tool-shell">
      <ToolHeader icon="highlight" title="Annotation de documents"
        actions={file && <><button className="btn btn-sm" onClick={async () => downloadDataUrl(await renderPage(page), `${file.filename}-p${page}.png`)}>Page en PNG</button><button className="btn btn-sm" onClick={exportPdf}>PDF annoté</button></>}>
        Ouvrez un PDF ou une image, puis surlignez les informations, encadrez les preuves, fléchez et ajoutez vos notes.
      </ToolHeader>
      {msg && <div className="alert alert-error">{msg}</div>}
      <div className="split" style={{ gridTemplateColumns: 'minmax(0, 1fr) minmax(250px, 320px)' }}>
        <div className="stack">
          {file ? (
            <>
              <BoardToolbar tools={['select', 'highlight', 'evidence', 'arrow', 'note', 'pen', 'rect', 'eraser']} tool={tool} setTool={setTool}
                color={color} setColor={setColor} width={width} setWidth={setWidth}
                text={['note', 'evidence'].includes(tool) ? text : undefined} setText={['note', 'evidence'].includes(tool) ? setText : undefined}
                history={history} onClear={() => window.confirm('Effacer les annotations de cette page ?') && history.set([])} />
              {pageCount > 1 && (
                <div className="row">
                  <button className="btn btn-sm" disabled={page <= 1} onClick={() => goPage(page - 1)}>← Page précédente</button>
                  <span className="faint">Page {page} / {pageCount}</span>
                  <button className="btn btn-sm" disabled={page >= pageCount} onClick={() => goPage(page + 1)}>Page suivante →</button>
                </div>
              )}
              <div className="canvas-wrap">
                {img ? (
                  <VectorBoard history={history} tool={tool} color={color} width={width} fill={false} text={text} textSize={Math.max(14, img.w / 55)}
                    w={img.w} h={img.h} svgRef={svg} selected={selected} setSelected={setSelected} ariaLabel={`Page ${page} de ${file.filename}`}
                    background={<image href={img.src} x="0" y="0" width={img.w} height={img.h} />} />
                ) : <div className="empty" style={{ minHeight: 300 }}><span className="spinner" /> Chargement de la page…</div>}
              </div>
            </>
          ) : <div className="empty">Choisissez un document à droite, ou importez-en un.</div>}
        </div>
        <div className="stack">
          <section className="card stack" style={{ gap: '0.5rem' }}>
            <h2 className="section-title" style={{ margin: 0, fontSize: '1rem' }}>Mes documents</h2>
            <label className="btn btn-sm btn-primary">{busy ? 'Envoi…' : 'Importer un PDF ou une image'}<input type="file" accept="application/pdf,image/png,image/jpeg,image/webp" hidden onChange={upload} disabled={busy} /></label>
            {files === null ? <span className="spinner" /> : files.length ? (
              <div className="saved-list">
                {files.map((f) => <button key={f.id} className={`btn btn-sm btn-ghost ${file?.id === f.id ? 'active' : ''}`} style={{ justifyContent: 'flex-start' }} onClick={() => choose(f)}>{f.kind === 'pdf' ? '📄' : '🖼'} {f.filename}</button>)}
              </div>
            ) : <p className="faint" style={{ margin: 0 }}>Aucun PDF ni image dans <Link to="/app/documents">Mes fichiers</Link>.</p>}
          </section>
          {file && (
            <SavePanel kind="annotation" defaultTitle={`Annotations — ${file.filename}`} current={current} setCurrent={setCurrent}
              getData={() => ({ file_id: file.id, filename: file.filename, pages: commit() })}
              onOpen={(d) => { const f = files?.find((x) => x.id === d.file_id); if (f) choose(f, d); else setMsg('Le document de ces annotations a été supprimé de Mes fichiers.') }} />
          )}
          {!file && saved.length > 0 && (
            <section className="card stack" style={{ gap: '0.4rem' }}>
              <h2 className="section-title" style={{ margin: 0, fontSize: '1rem' }}>Mes annotations</h2>
              {saved.map((it) => <button key={it.id} className="btn btn-sm btn-ghost" style={{ justifyContent: 'flex-start' }} onClick={() => reopen(it.id)}>{it.title}</button>)}
            </section>
          )}
          <p className="faint" style={{ margin: 0 }}>Méthode : surligner les données chiffrées, encadrer chaque preuve utilisée dans la réponse, noter la conclusion partielle en marge.</p>
        </div>
      </div>
    </div>
  )
}
