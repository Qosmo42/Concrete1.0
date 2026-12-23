import { lazy, Suspense, useEffect, useState } from 'react'
import ChapterPicker from '../components/ChapterPicker'
import { Empty, ErrorState, Loading, LoginPrompt } from '../components/States'
import { api } from '../lib/api'
import { useAuth } from '../lib/auth'
import { useFetch } from '../lib/useFetch'
import { SubjectSwitcher, useSubjects } from '../lib/subjects'
import './pages.css'

const Markdown = lazy(() => import('../components/Markdown'))
const EMPTY = { title: '', body: '', chapter_id: '' }

export default function Notebook() {
  const { user } = useAuth()
  const [q, setQ] = useState('')
  const [debounced, setDebounced] = useState('')
  const [chapter, setChapter] = useState('')
  const [form, setForm] = useState(EMPTY)
  const [preview, setPreview] = useState(false)
  const [msg, setMsg] = useState(null)
  useEffect(() => { const id = setTimeout(() => setDebounced(q.trim()), 250); return () => clearTimeout(id) }, [q])
  const { current: subject } = useSubjects()
  const qs = new URLSearchParams({ subject, ...(debounced && { q: debounced }), ...(chapter && { chapter_id: chapter }) }).toString()
  const { data, error, loading, reload } = useFetch(user ? `/api/notes${qs ? `?${qs}` : ''}` : null)

  if (!user) return <LoginPrompt>Connectez-vous pour utiliser votre carnet de notes personnel.</LoginPrompt>

  const save = async (e) => {
    e.preventDefault()
    setMsg(null)
    const body = { ...form, chapter_id: form.chapter_id ? Number(form.chapter_id) : null }
    try {
      const r = form.id ? await api.patch(`/api/notes/${form.id}`, body) : await api.post('/api/notes', body)
      setForm({ ...r.note, chapter_id: r.note.chapter_id || '' })
      setMsg({ ok: true, text: 'Note enregistrée.' })
      reload()
    } catch (err) {
      setMsg({ ok: false, text: err.message })
    }
  }
  const remove = async () => {
    if (!form.id || !window.confirm('Supprimer définitivement cette note ?')) return
    await api.del(`/api/notes/${form.id}`)
    setForm(EMPTY)
    reload()
  }
  const pin = async (n) => { await api.patch(`/api/notes/${n.id}`, { pinned: !n.pinned }); reload() }
  const notes = data?.notes || []

  return (
    <div className="stack" style={{ gap: '1.25rem' }}>
      <header className="page-head no-print">
        <h1>Mon carnet</h1>
        <p className="muted">Vos notes personnelles, classées par chapitre. Elles sont privées : personne d’autre, ni les professeurs ni les administrateurs, ne peut les lire dans l’application.</p>
        <SubjectSwitcher compact onChange={() => setChapter('')} />
      </header>
      <div className="row no-print" style={{ flexWrap: 'wrap' }}>
        <input className="input" style={{ flex: '1 1 14rem' }} placeholder="Rechercher dans mes notes…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Rechercher dans mes notes" />
        <ChapterPicker value={chapter} onChange={setChapter} allLabel="Tous les chapitres" id="notes-chapter" />
        <button className="btn btn-sm" onClick={() => setForm(EMPTY)}>+ Nouvelle note</button>
        <button className="btn btn-sm" disabled={!notes.length} onClick={() => window.print()}>🖨 Exporter en PDF</button>
      </div>
      <div className="notebook-grid no-print">
        <aside className="card stack notebook-list" aria-label="Mes notes">
          {loading && !data ? <Loading /> : error ? <ErrorState error={error} onRetry={reload} /> : !notes.length ? (
            <Empty icon="🗒">{debounced || chapter ? 'Aucune note pour ce filtre.' : 'Aucune note pour l’instant.'}</Empty>
          ) : notes.map((n) => (
            <div key={n.id} className={`note-item ${form.id === n.id ? 'active' : ''}`}>
              <button className="link-btn" onClick={() => setForm({ ...n, chapter_id: n.chapter_id || '' })}>
                <strong>{n.title || 'Sans titre'}</strong>
                <span className="faint">{n.chapter || 'Sans chapitre'} · {new Date(n.updated_at).toLocaleDateString()}</span>
              </button>
              <button className="btn btn-sm btn-ghost" aria-pressed={n.pinned} title={n.pinned ? 'Désépingler' : 'Épingler'} onClick={() => pin(n)}>{n.pinned ? '📌' : '📍'}</button>
            </div>
          ))}
        </aside>
        <form className="card stack" onSubmit={save}>
          <div className="form-grid">
            <label className="field">Titre<input className="input" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} maxLength={255} /></label>
            <label className="field">Chapitre<ChapterPicker value={form.chapter_id} onChange={(v) => setForm({ ...form, chapter_id: v })} allLabel="— Aucun —" id="note-chapter" /></label>
          </div>
          <div className="tabs" role="tablist">
            <button type="button" role="tab" aria-selected={!preview} className={`tab ${!preview ? 'active' : ''}`} onClick={() => setPreview(false)}>Écrire</button>
            <button type="button" role="tab" aria-selected={preview} className={`tab ${preview ? 'active' : ''}`} onClick={() => setPreview(true)}>Aperçu</button>
          </div>
          {preview ? (
            <div className="prose-card" style={{ minHeight: '14rem' }}><Suspense fallback={<Loading />}><Markdown>{form.body || '*Rien à afficher.*'}</Markdown></Suspense></div>
          ) : (
            <textarea className="textarea" rows={14} dir="auto" value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })}
              placeholder={'Écrivez en Markdown : **gras**, listes avec -, titres avec ##…'} aria-label="Contenu de la note" />
          )}
          {msg && <div className={`alert ${msg.ok ? 'alert-ok' : 'alert-error'}`}>{msg.text}</div>}
          <div className="row" style={{ justifyContent: 'flex-end' }}>
            {form.id && <button type="button" className="btn btn-ghost btn-danger" onClick={remove}>Supprimer</button>}
            <button className="btn btn-primary" disabled={!form.title.trim() && !form.body.trim()}>{form.id ? 'Enregistrer' : 'Créer la note'}</button>
          </div>
        </form>
      </div>
      <section className="print-only">
        <h1>Mon carnet</h1>
        {notes.map((n) => (
          <article key={n.id} className="print-note">
            <h2>{n.title || 'Sans titre'}</h2>
            <p className="faint">{n.chapter || 'Sans chapitre'} · {new Date(n.updated_at).toLocaleDateString()}</p>
            <Suspense fallback={null}><Markdown>{n.body}</Markdown></Suspense>
          </article>
        ))}
      </section>
    </div>
  )
}
