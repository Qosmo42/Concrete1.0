import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import ChapterPicker from '../components/ChapterPicker'
import { Empty, ErrorState, Loading, LoginPrompt } from '../components/States'
import { api } from '../lib/api'
import { useAuth } from '../lib/auth'
import { useFetch } from '../lib/useFetch'
import { SubjectSwitcher, useSubjects } from '../lib/subjects'
import './pages.css'

const KINDS = { cours: 'Cours', examen: 'Examen', exercice: 'Exercice', autre: 'Autre' }
const METHOD = { pdf_text: 'texte extrait', docx_text: 'texte extrait', ocr: 'texte reconnu (OCR)', none: 'pas de texte lisible' }
const size = (b) => (b > 1048576 ? `${(b / 1048576).toFixed(1)} Mo` : `${Math.max(1, Math.round(b / 1024))} Ko`)

function Viewer({ src, title, onClose, kind = 'pdf', text }) {
  return (
    <section className="card stack doc-viewer" aria-label={`Aperçu : ${title}`}>
      <div className="row" style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
        <strong>{title}</strong>
        <span className="row" style={{ gap: '0.35rem' }}>
          {kind !== 'docx' && <a className="btn btn-sm" href={src} target="_blank" rel="noopener noreferrer">↗ Ouvrir / imprimer</a>}
          <a className="btn btn-sm" href={`${src.split('#')[0]}?download=1`}>⬇ Télécharger</a>
          <button className="btn btn-sm btn-ghost" onClick={onClose}>✕ Fermer</button>
        </span>
      </div>
      {kind === 'image' ? <img src={src} alt={title} className="doc-image" />
        : kind === 'docx' ? <pre className="doc-text">{text || 'Chargement…'}</pre>
          : <iframe src={src} title={title} className="doc-frame" />}
    </section>
  )
}

function CourseDocs() {
  const { user } = useAuth()
  const [q, setQ] = useState('')
  const [debounced, setDebounced] = useState('')
  const [kind, setKind] = useState('')
  const [chapter, setChapter] = useState('')
  const [fav, setFav] = useState(false)
  const [open, setOpen] = useState(null)
  useEffect(() => { const id = setTimeout(() => setDebounced(q.trim()), 300); return () => clearTimeout(id) }, [q])
  const { current: subject } = useSubjects()
  const qs = new URLSearchParams({ subject, ...(debounced && { q: debounced }), ...(kind && { kind }), ...(chapter && { chapter_id: chapter }), ...(fav && { favorites: '1' }) }).toString()
  const { data, error, loading, reload } = useFetch(`/api/library/documents${qs ? `?${qs}` : ''}`)
  const toggleFav = async (d) => {
    if (d.favorite) await api.del(`/api/documents/${d.id}/favorite`)
    else await api.post(`/api/documents/${d.id}/favorite`)
    reload()
  }
  return (
    <div className="stack">
      <SubjectSwitcher compact onChange={() => setChapter('')} />
      <div className="row" role="search" style={{ flexWrap: 'wrap' }}>
        <input className="input" style={{ flex: '1 1 16rem' }} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Rechercher dans le titre et le texte des documents…" aria-label="Rechercher dans les documents" />
        <select className="select" style={{ width: 'auto' }} value={kind} onChange={(e) => setKind(e.target.value)} aria-label="Type de document">
          <option value="">Tous les types</option>{Object.entries(KINDS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <ChapterPicker value={chapter} onChange={setChapter} allLabel="Tous les chapitres" id="docs-chapter" />
        {user && <label className="row" style={{ gap: '0.3rem' }}><input type="checkbox" checked={fav} onChange={(e) => setFav(e.target.checked)} /> Mes favoris</label>}
      </div>
      {open && <Viewer src={open.src} title={open.title} onClose={() => setOpen(null)} />}
      {loading && !data ? <Loading /> : error ? <ErrorState error={error} onRetry={reload} /> : !data.documents.length ? (
        <Empty icon="📄">{qs ? 'Aucun document ne correspond à cette recherche.' : 'Aucun document publié pour l’instant. Les documents apparaissent ici quand un professeur les vérifie et les publie.'}</Empty>
      ) : (
        <div className="grid unit-grid">
          {data.documents.map((d) => (
            <article key={d.id} className="card stack" style={{ gap: '0.45rem' }}>
              <div className="row" style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
                <strong>{d.title}</strong>
                {user && <button className="btn btn-sm btn-ghost" aria-pressed={d.favorite} aria-label={d.favorite ? 'Retirer des favoris' : 'Ajouter aux favoris'} onClick={() => toggleFav(d)}>{d.favorite ? '★' : '☆'}</button>}
              </div>
              <span className="row" style={{ gap: '0.3rem' }}>
                <span className="badge">{KINDS[d.kind] || d.kind}</span>
                <span className="faint">{d.page_count} p.</span>
                {d.verified && <span className="badge badge-green">✓ vérifié</span>}
              </span>
              {d.chapter && <span className="faint" style={{ fontSize: '0.85rem' }}>{d.chapter}</span>}
              {d.matches.map((m, i) => (
                <button key={i} className="match" onClick={() => setOpen({ src: `/api/documents/${d.id}/file#page=${m.page || 1}`, title: `${d.title} — p. ${m.page}` })}>
                  <span className="badge badge-cyan">p. {m.page}</span> {m.excerpt}
                </button>
              ))}
              <div className="row" style={{ gap: '0.35rem' }}>
                <Link className="btn btn-sm btn-primary" to={`/app/lecteur/${d.id}`}>📖 Lire</Link>
                <button className="btn btn-sm" onClick={() => setOpen({ src: `/api/documents/${d.id}/file`, title: d.title })}>👁 Aperçu rapide</button>
                <a className="btn btn-sm" href={`/api/documents/${d.id}/file?download=1`}>⬇ Télécharger</a>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  )
}

function MyFiles() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const { data, error, loading, reload } = useFetch(user ? '/api/my-files' : null)
  const [chapter, setChapter] = useState('')
  const [msg, setMsg] = useState(null)
  const [busy, setBusy] = useState(false)
  const [open, setOpen] = useState(null)
  const input = useRef(null)
  if (!user) return <LoginPrompt>Connectez-vous pour garder vos propres fichiers.</LoginPrompt>

  const send = async (e) => {
    const file = e.target.files?.[0]
    if (!file) return
    setBusy(true); setMsg(null)
    const form = new FormData()
    form.append('file', file)
    if (chapter) form.append('chapter_id', chapter)
    try { await api.upload('/api/my-files', form); reload(); setMsg({ ok: true, text: `« ${file.name} » ajouté.` }) } catch (err) { setMsg({ ok: false, text: err.message }) } finally { setBusy(false); e.target.value = '' }
  }
  const view = async (f) => {
    const src = `/api/my-files/${f.id}/file`
    if (f.kind === 'docx') {
      setOpen({ src, title: f.filename, kind: 'docx', text: '' })
      const r = await api.get(`/api/my-files/${f.id}/text`)
      setOpen({ src, title: f.filename, kind: 'docx', text: r.text })
    } else setOpen({ src, title: f.filename, kind: f.kind })
  }
  const ask = async (f) => {
    try {
      const r = await api.post(`/api/my-files/${f.id}/ask`)
      navigate('/app/assistant', { state: { attachments: [r.attachment], mode: 'analyse' } })
    } catch (err) { setMsg({ ok: false, text: err.message }) }
  }
  const remove = async (f) => {
    if (!window.confirm(`Supprimer définitivement « ${f.filename} » ?`)) return
    await api.del(`/api/my-files/${f.id}`)
    if (open?.src.includes(`/${f.id}/`)) setOpen(null)
    reload()
  }
  return (
    <div className="stack">
      <p className="faint" style={{ margin: 0 }}>Vos fichiers personnels (PDF, Word .docx, photos JPG/PNG/WEBP, 10 Mo max) : privés, visibles par vous seul.
        {data && ` Espace utilisé : ${size(data.used_bytes)} sur ${size(data.quota_bytes)}.`}
        {data && !data.ocr_available && ' La reconnaissance de texte (OCR) des photos n’est pas installée sur ce serveur : les photos sont gardées mais leur texte n’est pas lu.'}</p>
      <div className="row" style={{ flexWrap: 'wrap' }}>
        <ChapterPicker value={chapter} onChange={setChapter} allLabel="Chapitre (facultatif)" id="myfile-chapter" />
        <input ref={input} type="file" hidden accept=".pdf,.docx,image/png,image/jpeg,image/webp" onChange={send} />
        <button className="btn btn-primary btn-sm" disabled={busy} onClick={() => input.current?.click()}>{busy ? 'Envoi…' : '⬆ Ajouter un fichier'}</button>
      </div>
      {msg && <div className={`alert ${msg.ok ? 'alert-ok' : 'alert-error'}`} aria-live="polite">{msg.text}</div>}
      {open && <Viewer {...open} onClose={() => setOpen(null)} />}
      {loading && !data ? <Loading /> : error ? <ErrorState error={error} onRetry={reload} /> : !data.files.length ? (
        <Empty icon="🗂">Aucun fichier personnel pour l’instant.</Empty>
      ) : (
        <div className="card table-wrap">
          <table className="table">
            <thead><tr><th>Fichier</th><th>Chapitre</th><th>Lecture</th><th /></tr></thead>
            <tbody>
              {data.files.map((f) => (
                <tr key={f.id}>
                  <td><strong>{f.kind === 'image' ? '🖼️' : '📄'} {f.filename}</strong><div className="faint">{size(f.size)}{f.pages ? ` · ${f.pages} p.` : ''}</div></td>
                  <td className="faint">{f.chapter || '—'}</td>
                  <td className="faint">{METHOD[f.method] || f.method}</td>
                  <td>
                    <span className="row" style={{ gap: '0.3rem', flexWrap: 'wrap' }}>
                      <button className="btn btn-sm" onClick={() => view(f)}>👁 Voir</button>
                      <button className="btn btn-sm" onClick={() => ask(f)} title="Joindre ce fichier à une question pour l’assistant">✦ Demander à l’assistant</button>
                      <button className="btn btn-sm btn-ghost btn-danger" onClick={() => remove(f)}>Supprimer</button>
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

export default function Documents() {
  const [params, setParams] = useSearchParams()
  const tab = params.get('vue') === 'perso' ? 'perso' : 'cours'
  return (
    <div className="stack" style={{ gap: '1.25rem' }}>
      <header className="page-head">
        <h1>Bibliothèque</h1>
        <p className="muted">Les documents de cours publiés par vos professeurs (recherche dans le texte, aperçu, impression, téléchargement, favoris) et votre espace de fichiers personnel.</p>
      </header>
      <div className="tabs" role="tablist">
        <button role="tab" aria-selected={tab === 'cours'} className={`tab ${tab === 'cours' ? 'active' : ''}`} onClick={() => setParams({})}>📚 Documents du cours</button>
        <button role="tab" aria-selected={tab === 'perso'} className={`tab ${tab === 'perso' ? 'active' : ''}`} onClick={() => setParams({ vue: 'perso' })}>🗂 Mes fichiers</button>
      </div>
      {tab === 'cours' ? <CourseDocs /> : <MyFiles />}
    </div>
  )
}
