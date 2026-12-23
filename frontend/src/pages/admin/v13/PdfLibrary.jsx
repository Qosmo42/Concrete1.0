// v13: bibliothèque PDF — envoi multiple, couvertures, métadonnées, visibilité, statistiques,
// remplacement avec historique des versions (l'original n'est jamais effacé), suppression confirmée.
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../../../lib/api'
import { useAuth } from '../../../lib/auth'
import { useSubjects } from '../../../lib/subjects'
import { useFetch } from '../../../lib/useFetch'
import ChapterPicker from '../../../components/ChapterPicker'
import ConfirmDialog from '../../../components/ConfirmDialog'
import { Empty, ErrorState, Loading } from '../../../components/States'
import { fmtBytes, fmtDate } from './Overview'

const KINDS = { cours: 'Cours', examen: 'Examen', exercice: 'Exercices', autre: 'Autre' }
const LANGS = { fr: 'Français', ar: 'العربية', en: 'English', mixed: 'Bilingue' }

export default function PdfLibrary() {
  const { data, error, reload } = useFetch('/api/admin/documents')
  const { subjects } = useSubjects()
  const [f, setF] = useState({ q: '', subject: '', language: '', status: '' })
  const [sel, setSel] = useState(null)
  const [upload, setUpload] = useState(false)
  const [msg, setMsg] = useState(null)
  const list = useMemo(() => (data?.documents || []).filter((d) =>
    (!f.q || `${d.title} ${d.original_filename} ${d.description}`.toLowerCase().includes(f.q.toLowerCase())) &&
    (!f.subject || d.subject === f.subject) && (!f.language || d.language === f.language) &&
    (!f.status || (f.status === 'published' ? d.published : f.status === 'draft' ? !d.published : f.status === 'members' ? d.visibility === 'members' : d.status === 'error'))), [data, f])
  const covers = async () => { setMsg(null); try { const r = await api.post('/api/admin/documents/covers'); setMsg(`${r.done} couverture(s) générée(s).`); reload() } catch (e) { setMsg(e.message) } }
  if (error) return <ErrorState error={error} onRetry={reload} />
  if (!data) return <Loading />
  const totalSize = data.documents.reduce((s, d) => s + (d.file_size || 0), 0)
  return (
    <div className="stack">
      <header className="row" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: '.5rem' }}>
        <div><h1 style={{ margin: 0 }}>Bibliothèque PDF</h1><p className="muted" style={{ margin: '.2rem 0 0' }}>{data.documents.length} documents · {fmtBytes(totalSize)} · les fichiers originaux sont conservés à chaque remplacement.</p></div>
        <div className="v13-row-actions">
          <button className="btn btn-sm" onClick={covers}>Générer les couvertures manquantes</button>
          <button className="btn btn-primary btn-sm" onClick={() => setUpload(true)}>+ Ajouter des PDF</button>
        </div>
      </header>
      {msg && <div className="alert">{msg}</div>}
      <div className="card row" style={{ gap: '.5rem', flexWrap: 'wrap' }}>
        <input className="input" style={{ flex: '1 1 220px' }} placeholder="Chercher (titre, fichier, description)…" value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} />
        <select className="select" style={{ width: 'auto' }} value={f.subject} onChange={(e) => setF({ ...f, subject: e.target.value })}><option value="">Toutes matières</option>{subjects.map((s) => <option key={s.slug} value={s.slug}>{s.short || s.name}</option>)}</select>
        <select className="select" style={{ width: 'auto' }} value={f.language} onChange={(e) => setF({ ...f, language: e.target.value })}><option value="">Toutes langues</option>{Object.entries(LANGS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
        <select className="select" style={{ width: 'auto' }} value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })}>
          <option value="">Tous</option><option value="published">Publiés</option><option value="draft">Brouillons</option><option value="members">Réservés aux membres</option><option value="error">En erreur</option>
        </select>
      </div>
      {upload && <UploadPanel onClose={() => setUpload(false)} onDone={reload} />}
      {list.length === 0 ? <Empty icon="📄">Aucun document.</Empty> : (
        <div className="v13-covers">
          {list.map((d) => (
            <button key={d.id} className="card v13-cover" style={{ textAlign: 'start', cursor: 'pointer' }} onClick={() => setSel(d.id)}>
              <span className="v13-cover-img">{d.cover_url ? <img src={d.cover_url} alt="" loading="lazy" /> : '📄'}</span>
              <h3 dir="auto">{d.title}</h3>
              <span className="v13-meta">
                <span className={`badge ${d.published ? 'badge-green' : 'badge-amber'}`}>{d.published ? 'Publié' : 'Brouillon'}</span>
                {d.visibility === 'members' && <span className="badge">Membres</span>}
                <span className="badge">{d.language?.toUpperCase()}</span>
                {d.scanned && <span className="badge badge-amber">Scanné</span>}
                {d.status === 'error' && <span className="badge badge-red">Erreur</span>}
              </span>
              <span className="muted" style={{ fontSize: '.75rem' }}>{d.subject} · {d.page_count || '?'} p. · {fmtBytes(d.file_size)} · 👁 {d.view_count} · ⬇ {d.download_count}</span>
            </button>
          ))}
        </div>
      )}
      {sel && <DocPanel key={sel} id={sel} doc={data.documents.find((d) => d.id === sel)} onClose={() => setSel(null)} onChanged={reload} />}
    </div>
  )
}

function UploadPanel({ onClose, onDone }) {
  const { subjects, current } = useSubjects()
  const [files, setFiles] = useState([])
  const [meta, setMeta] = useState({ subject: current, kind: 'cours', language: 'fr', level: '2BAC', visibility: 'public', description: '', publish: false })
  const [log, setLog] = useState([])
  const [busy, setBusy] = useState(false)
  const send = async () => {
    setBusy(true); setLog([])
    for (const file of files) {
      const fd = new FormData()
      fd.append('file', file)
      Object.entries(meta).forEach(([k, v]) => fd.append(k, typeof v === 'boolean' ? (v ? '1' : '0') : v))
      try {
        const r = await api.upload('/api/admin/documents', fd)
        setLog((l) => [...l, `✅ ${file.name} — ${r.document.page_count} p.${r.document.status === 'error' ? ` (erreur : ${r.document.error})` : ''}`])
      } catch (e) { setLog((l) => [...l, `❌ ${file.name} — ${e.message}`]) }
    }
    setBusy(false); onDone()
  }
  return (
    <section className="card stack">
      <div className="row" style={{ justifyContent: 'space-between' }}><h2 style={{ margin: 0, fontSize: '1.05rem' }}>Ajouter des documents</h2><button className="btn btn-sm btn-ghost" onClick={onClose}>Fermer</button></div>
      <input type="file" multiple accept=".pdf,.docx,.txt,.md,.jpg,.jpeg,.png,.webp" onChange={(e) => setFiles([...e.target.files])} />
      <p className="muted" style={{ margin: 0, fontSize: '.85rem' }}>PDF, Word, texte ou photos. Chaque fichier devient un PDF indexé (recherche + assistant). {files.length > 0 && `${files.length} fichier(s) sélectionné(s).`}</p>
      <div className="row" style={{ gap: '.5rem', flexWrap: 'wrap' }}>
        <label className="field">Matière<select className="select" value={meta.subject} onChange={(e) => setMeta({ ...meta, subject: e.target.value })}>{subjects.map((s) => <option key={s.slug} value={s.slug}>{s.name}</option>)}</select></label>
        <label className="field">Type<select className="select" value={meta.kind} onChange={(e) => setMeta({ ...meta, kind: e.target.value })}>{Object.entries(KINDS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
        <label className="field">Langue<select className="select" value={meta.language} onChange={(e) => setMeta({ ...meta, language: e.target.value })}>{Object.entries(LANGS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
        <label className="field">Niveau<input className="input" value={meta.level} onChange={(e) => setMeta({ ...meta, level: e.target.value })} /></label>
        <label className="field">Visibilité<select className="select" value={meta.visibility} onChange={(e) => setMeta({ ...meta, visibility: e.target.value })}><option value="public">Public</option><option value="members">Membres connectés</option></select></label>
      </div>
      <label className="field">Description<textarea className="textarea" rows={2} value={meta.description} onChange={(e) => setMeta({ ...meta, description: e.target.value })} /></label>
      <label className="check-line"><input type="checkbox" checked={meta.publish} onChange={(e) => setMeta({ ...meta, publish: e.target.checked })} /> Publier directement (si votre rôle le permet)</label>
      <button className="btn btn-primary" disabled={!files.length || busy} onClick={send}>{busy ? `Envoi ${log.length + 1}/${files.length}…` : 'Envoyer'}</button>
      {log.length > 0 && <ul className="v13-list">{log.map((l, i) => <li key={i}>{l}</li>)}</ul>}
    </section>
  )
}

function DocPanel({ id, doc, onClose, onChanged }) {
  const { can } = useAuth()
  const { subjects } = useSubjects()
  const versions = useFetch(`/api/admin/documents/${id}/versions`)
  const [m, setM] = useState(() => ({ title: doc.title, description: doc.description, language: doc.language, level: doc.level, branches: doc.branches.join(','), visibility: doc.visibility, kind: doc.kind, subject: doc.subject, doc_chapter_id: doc.doc_chapter_id || '', exercise_id: doc.exercise_id || '', bac_exam_id: doc.bac_exam_id || '' }))
  const [note, setNote] = useState('')
  const [msg, setMsg] = useState(null)
  const [del, setDel] = useState(false)
  const run = async (fn, ok) => { setMsg(null); try { await fn(); setMsg({ ok: true, text: ok }); onChanged(); versions.reload() } catch (e) { setMsg({ text: e.message }) } }
  const replace = (file) => run(async () => { const fd = new FormData(); fd.append('file', file); fd.append('note', note); await api.upload(`/api/admin/documents/${id}/replace`, fd) }, 'Fichier remplacé ; l’ancien est gardé dans l’historique.')
  return (
    <div className="modal" role="dialog" aria-modal="true" aria-label={doc.title} onMouseDown={onClose}>
      <div className="card stack modal-body" style={{ width: 'min(760px,100%)' }} onMouseDown={(e) => e.stopPropagation()}>
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <h2 style={{ margin: 0, fontSize: '1.1rem' }} dir="auto">{doc.title}</h2>
          <button className="btn btn-sm btn-ghost" onClick={onClose}>Fermer</button>
        </div>
        <div className="v13-row-actions">
          <Link className="btn btn-sm" to={`/app/lecteur/${id}`} target="_blank">Aperçu (lecteur)</Link>
          <Link className="btn btn-sm" to={`/admin/documents/${id}`}>Fiche détaillée (texte, IA)</Link>
          {doc.status === 'ready' && can('content.publish') && <button className="btn btn-sm" onClick={() => run(() => api.patch(`/api/admin/documents/${id}`, { published: !doc.published, verified: true }), doc.published ? 'Dépublié.' : 'Publié.')}>{doc.published ? 'Dépublier' : 'Publier'}</button>}
          <button className="btn btn-sm btn-ghost" style={{ color: 'var(--red)' }} onClick={() => setDel(true)}>Supprimer</button>
        </div>
        <p className="muted" style={{ margin: 0, fontSize: '.85rem' }}>{doc.original_filename} · {doc.page_count} pages · {fmtBytes(doc.file_size)} · ajouté le {fmtDate(doc.created_at)} · 👁 {doc.view_count} vues · ⬇ {doc.download_count} téléchargements</p>
        <div className="row" style={{ gap: '.5rem', flexWrap: 'wrap' }}>
          <label className="field" style={{ flex: '1 1 100%' }}>Titre<input className="input" value={m.title} onChange={(e) => setM({ ...m, title: e.target.value })} /></label>
          <label className="field">Matière<select className="select" value={m.subject} onChange={(e) => setM({ ...m, subject: e.target.value })}>{subjects.map((s) => <option key={s.slug} value={s.slug}>{s.name}</option>)}</select></label>
          <label className="field">Type<select className="select" value={m.kind} onChange={(e) => setM({ ...m, kind: e.target.value })}>{Object.entries(KINDS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
          <label className="field">Langue<select className="select" value={m.language} onChange={(e) => setM({ ...m, language: e.target.value })}>{Object.entries(LANGS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
          <label className="field">Niveau<input className="input" value={m.level} onChange={(e) => setM({ ...m, level: e.target.value })} /></label>
          <label className="field">Filières (codes, virgules)<input className="input" value={m.branches} onChange={(e) => setM({ ...m, branches: e.target.value })} placeholder="sm, pc, svt" /></label>
          <label className="field">Visibilité<select className="select" value={m.visibility} onChange={(e) => setM({ ...m, visibility: e.target.value })}><option value="public">Public</option><option value="members">Membres connectés</option></select></label>
          <label className="field">Chapitre<ChapterPicker value={m.doc_chapter_id} subject={m.subject} allLabel="— aucun —" onChange={(v) => setM({ ...m, doc_chapter_id: v })} /></label>
          <label className="field">Exercice lié (id)<input className="input" inputMode="numeric" value={m.exercise_id} onChange={(e) => setM({ ...m, exercise_id: e.target.value })} /></label>
          <label className="field">Sujet BAC lié (id)<input className="input" inputMode="numeric" value={m.bac_exam_id} onChange={(e) => setM({ ...m, bac_exam_id: e.target.value })} /></label>
        </div>
        <label className="field">Description<textarea className="textarea" rows={3} value={m.description} onChange={(e) => setM({ ...m, description: e.target.value })} /></label>
        <button className="btn btn-primary btn-sm" onClick={() => run(() => api.patch(`/api/admin/documents/${id}`, m), 'Enregistré.')}>Enregistrer</button>
        {msg && <div className={`alert ${msg.ok ? 'alert-ok' : 'alert-error'}`}>{msg.text}</div>}
        <details className="card"><summary><strong>Remplacer le fichier & historique</strong></summary>
          <div className="stack" style={{ marginTop: '.5rem' }}>
            <input className="input" placeholder="Note de version (ex. : correction page 3)" value={note} onChange={(e) => setNote(e.target.value)} />
            <input type="file" accept=".pdf,.docx,.txt,.md,.jpg,.jpeg,.png,.webp" onChange={(e) => e.target.files[0] && replace(e.target.files[0])} />
            {versions.data?.versions.length ? <ul className="v13-list">{versions.data.versions.map((v) => (
              <li key={v.id}><span>{fmtDate(v.created_at)} · {v.original_filename} · {v.page_count} p. {v.note && `· ${v.note}`}</span>
                <span className="v13-row-actions"><a className="btn btn-sm btn-ghost" href={`/api/admin/documents/${id}/versions/${v.id}/file`} target="_blank" rel="noreferrer">Ouvrir</a>
                  <button className="btn btn-sm" onClick={() => run(() => api.post(`/api/admin/documents/${id}/versions/${v.id}/restore`), 'Version restaurée (la version actuelle est gardée).')}>Restaurer</button></span></li>
            ))}</ul> : <p className="muted">Aucune version antérieure.</p>}
          </div>
        </details>
        {del && <ConfirmDialog danger title="Supprimer ce document ?" typeToConfirm="SUPPRIMER" confirmLabel="Supprimer définitivement"
          message="Le PDF, ses versions, sa couverture et son index de recherche seront supprimés. Pensez à faire une sauvegarde avant."
          onCancel={() => setDel(false)} onConfirm={async () => { await api.del(`/api/admin/documents/${id}`); setDel(false); onClose(); onChanged() }} />}
      </div>
    </div>
  )
}
