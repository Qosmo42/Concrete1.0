import { useRef, useState } from 'react'
import Icon from '../../components/Icon'
import { Link } from 'react-router-dom'
import { Empty, ErrorState, Loading } from '../../components/States'
import { api } from '../../lib/api'
import { useAuth } from '../../lib/auth'
import { useFetch } from '../../lib/useFetch'

const KINDS = { cours: 'Cours', examen: 'Examen officiel', exercice: 'Exercice', autre: 'Autre' }

export function FlagButtons({ item, onChange, disabledPublish }) {
  const { canEdit } = useAuth()
  if (!canEdit(item)) {
    // Professors cannot change other people's content; show the state read-only.
    return (
      <div className="row" style={{ gap: '0.4rem' }} title="Contenu d’un autre auteur : lecture seule">
        <span className={`badge ${item.verified ? 'badge-green' : ''}`}>{item.verified ? '✓ Vérifié' : 'Non vérifié'}</span>
        <span className={`badge ${item.published ? 'badge-cyan' : ''}`}>{item.published ? 'Publié' : 'Non publié'}</span>
      </div>
    )
  }
  return (
    <div className="row" style={{ gap: '0.4rem' }}>
      <button className={`btn btn-sm ${item.verified ? 'btn-ok' : ''}`} onClick={() => onChange({ verified: !item.verified })} aria-pressed={item.verified}>
        {item.verified ? '✓ Vérifié' : 'Marquer vérifié'}
      </button>
      <button className={`btn btn-sm ${item.published ? 'btn-primary' : ''}`} disabled={(!item.verified && item.origin !== 'ai_draft') || disabledPublish} onClick={() => onChange({ published: !item.published })} aria-pressed={item.published}
        title={!item.verified && item.origin !== 'ai_draft' ? 'Vérifiez le contenu avant de le publier' : ''}>
        {item.published ? 'Publié' : 'Publier'}
      </button>
    </div>
  )
}

const ACCEPT = '.pdf,.docx,.txt,.md,.jpg,.jpeg,.png,.webp'
const FMT = (name) => (name.split('.').pop() || '').toUpperCase()

export default function Documents() {
  const { canEdit } = useAuth()
  const docs = useFetch('/api/admin/documents')
  const lessons = useFetch('/api/admin/chapters')
  const [form, setForm] = useState({ kind: 'cours', lesson_id: '', publish: false })
  const [queue, setQueue] = useState([])        // [{name, state, text}]
  const [over, setOver] = useState(false)
  const [msg, setMsg] = useState(null)
  const [busy, setBusy] = useState(false)
  const [q, setQ] = useState('')
  const [fk, setFk] = useState('')
  const [fs, setFs] = useState('')
  const [sel, setSel] = useState([])
  const fileRef = useRef()

  const allLessons = lessons.data
    ? [...lessons.data.chapters.flatMap((c) => c.lessons.map((l) => ({ ...l, chapter: c.title }))), ...lessons.data.unassigned_lessons]
    : []
  const list = docs.data?.documents || []
  const stats = ({
    total: list.length, published: list.filter((d) => d.published).length,
    review: list.filter((d) => d.status === 'ready' && !d.published).length, failed: list.filter((d) => d.status !== 'ready').length,
  })
  const fold = (s) => (s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
  const shown = list.filter((d) => (!fk || d.kind === fk)
    && (!fs || (fs === 'published' ? d.published : fs === 'review' ? d.status === 'ready' && !d.published : d.status !== 'ready'))
    && (!q || fold(`${d.title} ${d.original_filename} ${d.lesson || ''}`).includes(fold(q))))

  // Several files at once: sent one after the other (each one is extracted by the server).
  const uploadFiles = async (files) => {
    const arr = [...files]
    if (!arr.length) return
    setBusy(true); setMsg(null)
    setQueue(arr.map((f) => ({ name: f.name, state: 'wait', text: '' })))
    for (let i = 0; i < arr.length; i++) {
      setQueue((qq) => qq.map((x, j) => (j === i ? { ...x, state: 'run' } : x)))
      const fd = new FormData()
      fd.append('file', arr[i])
      fd.append('kind', form.kind)
      if (form.lesson_id) fd.append('lesson_id', form.lesson_id)
      if (form.publish) fd.append('publish', '1')
      try {
        const { document: d } = await api.upload('/api/admin/documents', fd)
        setQueue((qq) => qq.map((x, j) => (j === i ? { ...x, state: d.status === 'ready' ? 'ok' : 'warn', text: d.status === 'ready' ? `${d.page_count} p. · ${d.chunk_count} passage(s)${d.published ? ' · publié' : ''}` : d.error } : x)))
      } catch (err) {
        setQueue((qq) => qq.map((x, j) => (j === i ? { ...x, state: 'err', text: err.message } : x)))
      }
    }
    if (fileRef.current) fileRef.current.value = ''
    setBusy(false)
    docs.reload()
  }

  const patch = async (doc, body) => {
    try { await api.patch(`/api/admin/documents/${doc.id}`, body); docs.reload() } catch (err) { setMsg({ type: 'error', text: err.message }) }
  }
  const reextract = async (doc) => {
    try { const { document: d } = await api.post(`/api/admin/documents/${doc.id}/reextract`); setMsg({ type: d.status === 'ready' ? 'ok' : 'warn', text: `« ${d.title} » : ${d.status === 'ready' ? `${d.chunk_count} passage(s) réindexé(s).` : d.error}` }); docs.reload() } catch (err) { setMsg({ type: 'error', text: err.message }) }
  }
  const remove = async (doc) => {
    if (!window.confirm(`Supprimer définitivement « ${doc.title} » et ses passages indexés ?`)) return
    await api.del(`/api/admin/documents/${doc.id}`).catch((err) => setMsg({ type: 'error', text: err.message }))
    docs.reload()
  }
  const bulk = async (action, extra = {}) => {
    if (action === 'delete' && !window.confirm(`Supprimer définitivement ${sel.length} document(s) ?`)) return
    try {
      const r = await api.post('/api/admin/documents/bulk', { action, ids: sel, ...extra })
      setMsg({ type: r.skipped.length ? 'warn' : 'ok', text: `${r.done} document(s) traité(s).${r.skipped.length ? ` Ignorés : ${r.skipped.join(' ; ')}` : ''}` })
      setSel([]); docs.reload()
    } catch (err) { setMsg({ type: 'error', text: err.message }) }
  }
  const allSel = shown.length > 0 && shown.every((d) => sel.includes(d.id))

  return (
    <div className="adm-page">
      <header className="adm-head">
        <div>
          <h1>Documents de cours</h1>
          <p>PDF, Word (.docx), textes (.txt, .md) ou photos de pages : tout devient un PDF lisible par les élèves, et le texte est indexé pour l’assistant.
            Rien n’est visible par les élèves avant vérification et publication.</p>
        </div>
      </header>

      <div className="adm-stats">
        <div className="adm-stat"><b>{stats.total}</b><span>documents</span></div>
        <div className="adm-stat tone-ok"><b>{stats.published}</b><span>publiés</span></div>
        <div className={`adm-stat ${stats.review ? 'tone-warn' : ''}`}><b>{stats.review}</b><span>à vérifier</span></div>
        <div className={`adm-stat ${stats.failed ? 'tone-bad' : ''}`}><b>{stats.failed}</b><span>en échec</span></div>
      </div>

      <section className="adm-card">
        <div className="adm-card-head"><h2><Icon name="upload" size={18} /> Ajouter des documents</h2><span className="faint">Plusieurs fichiers à la fois · {ACCEPT.replaceAll(',', ' ')}</span></div>
        <div className="adm-card-body">
          <label className={`dropzone ${over ? 'is-over' : ''}`} onDragOver={(e) => { e.preventDefault(); setOver(true) }} onDragLeave={() => setOver(false)}
            onDrop={(e) => { e.preventDefault(); setOver(false); if (!busy) uploadFiles(e.dataTransfer.files) }}>
            <Icon name="upload" size={28} />
            <strong>Déposez vos fichiers ici, ou cliquez pour les choisir</strong>
            <span className="faint">PDF, Word, texte, Markdown, photos (JPG, PNG, WEBP) · les photos et PDF scannés sont lus par OCR si Tesseract est installé</span>
            <input ref={fileRef} type="file" multiple accept={ACCEPT} disabled={busy} onChange={(e) => uploadFiles(e.target.files)} />
          </label>
          <div className="form-grid">
            <label className="field">Type pour ces fichiers
              <select className="select" value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value })}>
                {Object.entries(KINDS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </label>
            <label className="field">Leçon associée
              <select className="select" value={form.lesson_id} onChange={(e) => setForm({ ...form, lesson_id: e.target.value })}>
                <option value="">— Aucune —</option>
                {allLessons.map((l) => <option key={l.id} value={l.id}>{l.chapter ? `${l.chapter} · ` : ''}{l.title}</option>)}
              </select>
            </label>
            <label className="check-line" style={{ alignSelf: 'end', paddingBottom: '.5rem' }}><input type="checkbox" checked={form.publish} onChange={(e) => setForm({ ...form, publish: e.target.checked })} />
              <span>Vérifié : publier directement<small className="faint" style={{ display: 'block' }}>si vous avez relu ces fichiers</small></span></label>
          </div>
          {queue.length > 0 && (
            <ul className="queue" aria-live="polite">
              {queue.map((x, i) => (
                <li key={i}>
                  <span className="pill pill-plain">{FMT(x.name)}</span>
                  <span className="q-name">{x.name}</span>
                  <span className="faint" style={{ fontSize: '.8rem' }}>{x.text}</span>
                  {x.state === 'wait' && <span className="pill pill-plain">en attente</span>}
                  {x.state === 'run' && <span className="spinner" />}
                  {x.state === 'ok' && <span className="pill pill-ok">prêt</span>}
                  {x.state === 'warn' && <span className="pill pill-warn">sans texte</span>}
                  {x.state === 'err' && <span className="pill pill-bad">refusé</span>}
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      {msg && <div className={`alert alert-${msg.type}`} role="status">{msg.text}</div>}

      <div className="adm-toolbar">
        <input className="input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Rechercher un document, un fichier, une leçon…" aria-label="Rechercher" />
        <select className="select" value={fk} onChange={(e) => setFk(e.target.value)} aria-label="Type"><option value="">Tous les types</option>{Object.entries(KINDS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        <select className="select" value={fs} onChange={(e) => setFs(e.target.value)} aria-label="Statut"><option value="">Tous les statuts</option><option value="published">Publiés</option><option value="review">À vérifier</option><option value="failed">En échec</option></select>
      </div>

      {sel.length > 0 && (
        <div className="selbar">
          <strong>{sel.length} sélectionné(s)</strong>
          <button className="btn btn-sm btn-primary" onClick={() => bulk('verify_publish')}>Vérifier et publier</button>
          <button className="btn btn-sm" onClick={() => bulk('unpublish')}>Dépublier</button>
          <select className="select" style={{ width: 'auto' }} value="" onChange={(e) => e.target.value && bulk('set_kind', { kind: e.target.value })} aria-label="Changer le type">
            <option value="">Changer le type…</option>{Object.entries(KINDS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
          <button className="btn btn-sm btn-ghost btn-danger" onClick={() => bulk('delete')}><Icon name="trash" size={15} /> Supprimer</button>
          <button className="btn btn-sm btn-ghost" onClick={() => setSel([])}>Annuler</button>
        </div>
      )}

      {docs.loading ? <Loading /> : docs.error ? <ErrorState error={docs.error} onRetry={docs.reload} /> : !list.length ? (
        <Empty icon="📄">Aucun document importé. Déposez vos premiers fichiers de cours ci-dessus.</Empty>
      ) : (
        <div className="adm-card table-wrap">
          <table className="table">
            <thead><tr>
              <th className="check"><input type="checkbox" aria-label="Tout sélectionner" checked={allSel} onChange={() => setSel(allSel ? [] : shown.filter(canEdit).map((d) => d.id))} /></th>
              <th>Document</th><th>Type</th><th>Extraction</th><th>Statut</th><th /></tr></thead>
            <tbody>
              {shown.map((d) => (
                <tr key={d.id}>
                  <td className="check">{canEdit(d) && <input type="checkbox" aria-label={`Sélectionner ${d.title}`} checked={sel.includes(d.id)} onChange={() => setSel((s) => (s.includes(d.id) ? s.filter((x) => x !== d.id) : [...s, d.id]))} />}</td>
                  <td><div className="doc-title-cell"><Link to={`/admin/documents/${d.id}`}><strong>{d.title}</strong></Link><small>{d.original_filename}{d.lesson ? ` · ${d.lesson}` : ''}</small></div></td>
                  <td>{KINDS[d.kind]}</td>
                  <td>
                    {d.status === 'ready' ? <span className="pill pill-ok">{d.page_count} p. · {d.chunk_count} passage(s)</span>
                      : <span className="pill pill-bad" title={d.error}>Échec</span>}
                    {d.error && <div className="faint" style={{ fontSize: '.8rem', maxWidth: 320 }}>{d.error}</div>}
                  </td>
                  <td><FlagButtons item={d} onChange={(b) => patch(d, b)} disabledPublish={d.status !== 'ready'} /></td>
                  <td>
                    <div className="row-actions">
                      <a className="btn btn-sm btn-ghost icon-btn" href={`/api/admin/documents/${d.id}/file`} target="_blank" rel="noreferrer" title="Ouvrir le PDF" aria-label="Ouvrir le PDF"><Icon name="eye" size={16} /></a>
                      {canEdit(d) && <button className="btn btn-sm btn-ghost icon-btn" onClick={() => reextract(d)} title="Relancer l’extraction du texte" aria-label="Relancer l’extraction"><Icon name="refresh" size={16} /></button>}
                      {canEdit(d) && <button className="btn btn-sm btn-ghost btn-danger icon-btn" onClick={() => remove(d)} title="Supprimer" aria-label="Supprimer"><Icon name="trash" size={16} /></button>}
                    </div>
                  </td>
                </tr>
              ))}
              {!shown.length && <tr><td colSpan={6} className="faint">Aucun document ne correspond aux filtres.</td></tr>}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
