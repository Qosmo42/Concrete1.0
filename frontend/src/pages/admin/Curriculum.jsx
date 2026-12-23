import { useEffect, useState } from 'react'
import { Empty, ErrorState, Loading } from '../../components/States'
import { api } from '../../lib/api'
import { useAuth } from '../../lib/auth'
import { useFetch } from '../../lib/useFetch'
import { FlagButtons } from './Documents'

const EMPTY_LESSON = { title: '', chapter_id: '', summary: '', content: '', source_note: '', position: 0 }

export function IndexBadge({ index }) {
  if (!index) return null
  const docs = index.documents.filter((d) => d.status === 'ready' && d.published)
  if (!index.usable) {
    return (
      <span className="badge badge-red" title="Ni texte de leçon, ni PDF publié lié : l’assistant n’a rien à lire pour cette leçon.">
        ⚠ Aucun contenu lisible par l’IA
      </span>
    )
  }
  return (
    <span className="badge badge-green" title="Ce que l’assistant peut lire pour cette leçon">
      IA : {index.lesson_chunks ? `${index.lesson_chars.toLocaleString()} car. de texte` : 'pas de texte'}
      {docs.length ? ` + ${docs.length} PDF` : ''}
    </span>
  )
}

function IndexPreview({ index, chunks }) {
  if (!index) return null
  return (
    <details className="card index-preview">
      <summary>Ce que l’assistant lit pour cette leçon</summary>
      {!index.usable && (
        <div className="alert alert-warn" style={{ marginTop: '0.6rem' }}>
          Cette leçon n’a ni contenu ni PDF publié associé. Collez le texte ci-dessous, ou importez le PDF du cours
          dans « Documents » en choisissant cette leçon, puis vérifiez et publiez-le.
        </div>
      )}
      {chunks.map((c, i) => <pre key={c.id} className="chunk-preview">{`Passage ${i + 1}\n${c.text}`}</pre>)}
      {index.documents.map((d) => (
        <p key={d.id} className="faint">
          PDF lié : <a href={`/admin/documents/${d.id}`}>{d.title}</a> · {d.status === 'ready' ? `${d.chunk_count} passage(s)` : 'échec d’extraction'}
          {' · '}{d.published ? 'publié' : 'non publié (invisible pour l’IA)'}
        </p>
      ))}
    </details>
  )
}

// datetime-local <-> ISO (the input works in the browser's local time).
const toLocalInput = (iso) => { if (!iso) return ''; const d = new Date(iso); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16) }
const fmtWhen = (iso) => new Date(iso).toLocaleString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })

// v10.2 — historique des versions d'une leçon, avec restauration.
function LessonHistory({ lessonId, onRestored, onClose }) {
  const [list, setList] = useState(null)
  const [open, setOpen] = useState(null)
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => { api.get(`/api/admin/lessons/${lessonId}/revisions`).then(setList).catch((e) => setError(e.message)) }, [lessonId])
  const show = (id) => api.get(`/api/admin/lessons/${lessonId}/revisions/${id}`).then((d) => setOpen(d.revision)).catch((e) => setError(e.message))
  const restore = async () => {
    if (!window.confirm('Restaurer cette version ? Le texte actuel sera gardé dans l’historique, et la leçon devra être revérifiée.')) return
    setBusy(true)
    try { await api.post(`/api/admin/lessons/${lessonId}/revisions/${open.id}/restore`); onRestored() } catch (e) { setError(e.message) } finally { setBusy(false) }
  }
  return (
    <div className="card stack lesson-history">
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <strong>🕘 Historique des versions</strong>
        <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>Fermer</button>
      </div>
      {error && <div className="alert alert-error">{error}</div>}
      {!list ? <p className="faint">Chargement…</p> : !list.revisions.length ? (
        <p className="faint" style={{ margin: 0 }}>Aucune version précédente : l’historique commence à la prochaine modification du texte.</p>
      ) : (
        <div className="history-grid">
          <ul className="history-list">
            {list.revisions.map((r) => (
              <li key={r.id}>
                <button type="button" className={`history-row ${open?.id === r.id ? 'active' : ''}`} onClick={() => show(r.id)}>
                  <span>{fmtWhen(r.created_at)}</span>
                  <span className="faint">{r.by} · {r.reason === 'restore' ? 'avant restauration' : 'avant modification'} · {r.chars.toLocaleString()} car.</span>
                </button>
              </li>
            ))}
          </ul>
          <div className="history-preview">
            {open ? (
              <>
                <div className="row" style={{ justifyContent: 'space-between' }}>
                  <strong>{open.data.title}</strong>
                  <button type="button" className="btn btn-sm btn-primary" disabled={busy} onClick={restore}>↩ Restaurer cette version</button>
                </div>
                {open.data.summary && <p className="faint">{open.data.summary}</p>}
                <pre className="chunk-preview">{open.data.content || '(contenu vide)'}</pre>
              </>
            ) : <p className="faint" style={{ margin: 0 }}>Choisissez une version pour la relire.</p>}
          </div>
        </div>
      )}
    </div>
  )
}

const lines = (v) => (Array.isArray(v) ? v : String(v || '').split('\n')).map((x) => x.trim()).filter(Boolean)

function LessonEditor({ initial, chapters, onClose, onSaved }) {
  const [form, setForm] = useState(() => ({
    ...initial,
    key_points: lines(initial.key_points).join('\n'),
    common_mistakes: lines(initial.common_mistakes).join('\n'),
    publish_at: toLocalInput(initial.publish_at),
  }))
  const [history, setHistory] = useState(false)
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value })
  const save = async (e) => {
    e.preventDefault()
    setBusy(true)
    setError(null)
    // Flags are changed with the Vérifié/Publier buttons only, so editing text can reset them.
    const { index: _i, chunks: _c, verified: _v, published: _p, publish_at: when, ...rest } = form
    const scheduleChanged = when !== toLocalInput(initial.publish_at)
    const body = { ...rest, ...(scheduleChanged && { publish_at: when ? new Date(when).toISOString() : '' }), key_points: lines(form.key_points), common_mistakes: lines(form.common_mistakes), chapter_id: form.chapter_id ? Number(form.chapter_id) : null, position: Number(form.position) || 0 }
    try {
      if (form.id) await api.patch(`/api/admin/lessons/${form.id}`, body)
      else await api.post('/api/admin/lessons', body)
      onSaved()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="modal" role="dialog" aria-modal="true" aria-label="Éditer la leçon">
      <form className="card stack modal-body" onSubmit={save}>
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <h2 style={{ margin: 0 }}>{form.id ? 'Modifier la leçon' : 'Nouvelle leçon'}</h2>
          {form.id && <button type="button" className="btn btn-sm btn-ghost" onClick={() => setHistory((h) => !h)}>🕘 Historique</button>}
        </div>
        {history && <LessonHistory lessonId={form.id} onClose={() => setHistory(false)} onRestored={onSaved} />}
        <div className="form-grid">
          <label className="field">Titre *<input className="input" required value={form.title} onChange={set('title')} /></label>
          <label className="field">Chapitre
            <select className="select" value={form.chapter_id || ''} onChange={set('chapter_id')}>
              <option value="">— Non classée —</option>
              {chapters.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
            </select>
          </label>
          <label className="field">Ordre<input className="input" type="number" value={form.position} onChange={set('position')} /></label>
          <label className="field">Source (référence vérifiable)<input className="input" value={form.source_note} onChange={set('source_note')} placeholder="Ex. : manuel, cours de Prof. …, page …" /></label>
        </div>
        <label className="field">Résumé (Markdown)<textarea className="textarea" dir="auto" rows={4} value={form.summary} onChange={set('summary')} /></label>
        <label className="field">Contenu (Markdown)<textarea className="textarea" dir="auto" rows={14} value={form.content} onChange={set('content')} /></label>
        <label className="field">À retenir (une idée par ligne)<textarea className="textarea" dir="auto" rows={4} value={form.key_points || ''} onChange={set('key_points')} /></label>
        <label className="field">Erreurs fréquentes (une par ligne)<textarea className="textarea" dir="auto" rows={3} value={form.common_mistakes || ''} onChange={set('common_mistakes')} /></label>
        <div className="form-grid">
          <label className="field">Titre en arabe<input className="input" dir="rtl" lang="ar" value={form.title_ar || ''} onChange={set('title_ar')} /></label>
          <label className="field">Publication programmée (facultatif)
            <input className="input" type="datetime-local" value={form.publish_at} onChange={set('publish_at')} />
            <small className="faint">La leçon sera publiée à cette date si elle est vérifiée. Videz le champ pour annuler.</small>
          </label>
        </div>
        <label className="field">Explication en arabe<textarea className="textarea" dir="rtl" lang="ar" rows={4} value={form.explanation_ar || ''} onChange={set('explanation_ar')} /></label>
        <label className="field">Explication en darija<textarea className="textarea" dir="auto" rows={4} value={form.explanation_darija || ''} onChange={set('explanation_darija')} /></label>
        {form.origin === 'ai_draft' && <div className="alert alert-warn">🤖 Leçon rédigée par IA. Relisez-la, corrigez-la si besoin, puis cliquez sur « Marquer vérifié » dans la liste : les élèves verront alors « Vérifié par » votre nom.</div>}
        <IndexPreview index={initial.index} chunks={initial.chunks || []} />
        {form.id && form.verified && <p className="faint" style={{ margin: 0 }}>Modifier le contenu d’une leçon vérifiée la repasse en « non vérifiée »{form.origin === 'ai_draft' ? '' : ' et la dépublie'}.</p>}
        {error && <div className="alert alert-error">{error}</div>}
        <div className="row" style={{ justifyContent: 'flex-end' }}>
          <button type="button" className="btn" onClick={onClose}>Annuler</button>
          <button className="btn btn-primary" disabled={busy}>Enregistrer</button>
        </div>
      </form>
    </div>
  )
}

export default function Curriculum() {
  const { can, canEdit } = useAuth()
  const structure = can('content.manage_all')   // chapters = programme structure: admins only
  const { data, error, loading, reload } = useFetch('/api/admin/chapters')
  const [chapter, setChapter] = useState({ title: '', domain: 'biologie' })
  const [editing, setEditing] = useState(null)
  const [msg, setMsg] = useState(null)

  const run = (p) => p.then(reload).catch((e) => setMsg(e.message))

  const addChapter = (e) => {
    e.preventDefault()
    run(api.post('/api/admin/chapters', { ...chapter, position: (data?.chapters.length || 0) + 1 }).then(() => setChapter({ title: '', domain: 'biologie' })))
  }
  const openLesson = async (id) => {
    const { lesson, index, chunks } = await api.get(`/api/admin/lessons/${id}`)
    setEditing({ ...lesson, chapter_id: lesson.chapter_id || '', index, chunks })
  }

  if (loading && !data) return <Loading />
  if (error && !data) return <ErrorState error={error} onRetry={reload} />
  const groups = [...data.chapters.map((c) => ({ ...c, isChapter: true })), { id: 0, title: 'Leçons non classées', lessons: data.unassigned_lessons }]

  return (
    <div className="stack" style={{ gap: '1.5rem' }}>
      <header className="page-head row" style={{ justifyContent: 'space-between' }}>
        <div>
          <h1>Programme & leçons</h1>
          <p className="muted" style={{ margin: 0 }}>Organisez les chapitres officiels et rédigez ou collez les leçons vérifiées. Les leçons publiées sont indexées pour l’assistant.</p>
        </div>
        <button className="btn btn-primary" onClick={() => setEditing(EMPTY_LESSON)}>+ Nouvelle leçon</button>
      </header>

      {structure && <form className="card row" onSubmit={addChapter}>
        <input className="input" style={{ flex: 1, minWidth: 220 }} required placeholder="Titre du chapitre (tel qu’il figure au programme officiel)" value={chapter.title} onChange={(e) => setChapter({ ...chapter, title: e.target.value })} />
        <select className="select" style={{ width: 'auto' }} value={chapter.domain} onChange={(e) => setChapter({ ...chapter, domain: e.target.value })}>
          <option value="biologie">Biologie</option>
          <option value="geologie">Géologie</option>
        </select>
        <button className="btn">Ajouter le chapitre</button>
      </form>}
      {msg && <div className="alert alert-error">{msg}</div>}

      {!data.chapters.length && !data.unassigned_lessons.length && (
        <Empty icon="🧬">Aucun chapitre. Ajoutez les chapitres du programme officiel 2BAC SVT à partir de vos documents de référence.</Empty>
      )}

      {groups.filter((g) => g.isChapter || g.lessons.length).map((g) => (
        <section key={g.id} className="card stack">
          <div className="row" style={{ justifyContent: 'space-between' }}>
            <div className="row">
              {g.isChapter && <span className={`badge ${g.domain === 'geologie' ? 'badge-amber' : 'badge-green'}`}>{g.domain}</span>}
              <h2 style={{ margin: 0, fontSize: '1.1rem' }}>{g.title}</h2>
            </div>
            {g.isChapter && structure && (
              <div className="row" style={{ gap: '0.4rem' }}>
                <button className={`btn btn-sm ${g.published ? 'btn-primary' : ''}`} onClick={() => run(api.patch(`/api/admin/chapters/${g.id}`, { published: !g.published }))}>
                  {g.published ? 'Chapitre publié' : 'Publier le chapitre'}
                </button>
                <button className="btn btn-sm btn-ghost btn-danger" onClick={() => window.confirm('Supprimer ce chapitre ? Ses leçons seront conservées comme non classées.') && run(api.del(`/api/admin/chapters/${g.id}`))}>Supprimer</button>
              </div>
            )}
          </div>
          {g.lessons.length ? (
            <ul className="admin-list">
              {g.lessons.map((l) => (
                <li key={l.id}>
                  <div className="row" style={{ gap: '0.5rem' }}>
                    <button className="link-btn" onClick={() => openLesson(l.id)}>{l.title}</button>
                    <IndexBadge index={l.index} />
                    {l.origin === 'ai_draft' && !l.verified && <span className="badge badge-amber" title="Rédigé par IA : à relire et vérifier">🤖 IA</span>}
                    {l.publish_at && !l.published && <span className={`badge ${l.verified || l.origin === 'ai_draft' ? 'badge-cyan' : 'badge-amber'}`} title={l.verified || l.origin === 'ai_draft' ? 'Publication automatique prévue' : 'Programmée, mais elle doit d’abord être vérifiée'}>⏰ {fmtWhen(l.publish_at)}{l.verified || l.origin === 'ai_draft' ? '' : ' · à vérifier'}</span>}
                  </div>
                  <div className="row" style={{ gap: '0.4rem' }}>
                    <FlagButtons item={l} onChange={(b) => run(api.patch(`/api/admin/lessons/${l.id}`, b))} />
                    <a className="btn btn-sm btn-ghost" href={`/app/cours/${l.id}`} target="_blank" rel="noreferrer" title="Aperçu élève">👁</a>
                    <a className="btn btn-sm btn-ghost" href={`/imprimer/lecon/${l.id}`} target="_blank" rel="noreferrer" title="Version A4 imprimable / PDF">🖨</a>
                    <button className="btn btn-sm btn-ghost" title="Dupliquer (copie non publiée)" onClick={() => run(api.post(`/api/admin/lessons/${l.id}/duplicate`, {}))}>⧉</button>
                    {canEdit(l) && data.chapters.length > 0 && (
                      <select className="select" style={{ width: 'auto', fontSize: '.8rem' }} value="" aria-label="Déplacer vers un chapitre"
                        onChange={(e) => e.target.value && run(api.post(`/api/admin/lessons/${l.id}/move`, { chapter_id: Number(e.target.value) }))}>
                        <option value="">Déplacer…</option>
                        {data.chapters.filter((c) => c.id !== g.id).map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
                      </select>
                    )}
                    {canEdit(l) && (l.origin !== 'ai_draft' || can('content.manage_all')) && <button className="btn btn-sm btn-ghost btn-danger" onClick={() => window.confirm(`Supprimer « ${l.title} » ?`) && run(api.del(`/api/admin/lessons/${l.id}`))}>Supprimer</button>}
                  </div>
                </li>
              ))}
            </ul>
          ) : <p className="faint" style={{ margin: 0 }}>Aucune leçon dans ce chapitre.</p>}
        </section>
      ))}

      {editing && <LessonEditor initial={editing} chapters={data.chapters} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); reload() }} />}
    </div>
  )
}
