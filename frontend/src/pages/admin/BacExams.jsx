import { useState } from 'react'
import { Empty, ErrorState, Loading } from '../../components/States'
import { api } from '../../lib/api'
import { useAuth } from '../../lib/auth'
import { useFetch } from '../../lib/useFetch'
import { useSubjects } from '../../lib/subjects'

const EMPTY = { year: new Date().getFullYear(), session: 'normale', title: '', source_url: '', notes: '', subject_document_id: '', correction_document_id: '', chapter_ids: [], subject: 'svt', branch: '', exam_type: 'national', region: '', duration_min: 0, parts: [] }
const TYPES = { national: 'Examen national', regional: 'Examen régional', blanc: 'Examen blanc', entrainement: 'Sujet d’entraînement' }

export default function BacExams() {
  const { can } = useAuth()
  const [form, setForm] = useState(EMPTY)
  const exams = useFetch('/api/admin/bac-exams')
  const docs = useFetch('/api/admin/documents')
  const { subjects, branches } = useSubjects()
  const programme = useFetch(`/api/programme?subject=${form.subject || 'svt'}`)
  const [msg, setMsg] = useState(null)
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value })
  const chapters = [...(programme.data?.units.flatMap((u) => u.chapters) || []), ...(programme.data?.other_chapters || [])]
  const setPart = (i, k, v) => setForm({ ...form, parts: form.parts.map((p, j) => (j === i ? { ...p, [k]: v } : p)) })
  const ready = (docs.data?.documents || []).filter((d) => d.status === 'ready')
  const domains = exams.data?.official_domains?.join(', ') || ''

  const save = async (e) => {
    e.preventDefault()
    setMsg(null)
    const body = { ...form, year: Number(form.year), duration_min: Number(form.duration_min) || 0,
      parts: form.parts.filter((p) => p.title.trim()).map((p) => ({ title: p.title.trim(), points: Number(p.points) || 0 })), subject_document_id: form.subject_document_id || null, correction_document_id: form.correction_document_id || null }
    delete body.official
    try {
      if (form.id) await api.patch(`/api/admin/bac-exams/${form.id}`, body)
      else await api.post('/api/admin/bac-exams', body)
      setForm(EMPTY)
      exams.reload()
    } catch (err) { setMsg(err.message) }
  }
  const patch = (ex, b) => api.patch(`/api/admin/bac-exams/${ex.id}`, b).then(exams.reload).catch((e) => setMsg(e.message))

  return (
    <div className="stack" style={{ gap: '1.5rem' }}>
      <header className="page-head">
        <h1>Archive du BAC (toutes matières)</h1>
        <p className="muted" style={{ margin: 0 }}>
          Ajoutez chaque sujet avec sa source. Seul un administrateur peut le marquer « Officiel », et seulement si le lien source est en https sur un domaine officiel ({domains}).
          Téléversez d’abord le PDF dans « Documents » (type examen, vérifié et publié) pour le proposer en aperçu et en téléchargement.
        </p>
      </header>
      <form className="card stack" onSubmit={save}>
        <div className="form-grid">
          <label className="field">Année *<input className="input" type="number" min="1990" max="2100" required value={form.year} onChange={set('year')} /></label>
          <label className="field">Session<select className="select" value={form.session} onChange={set('session')}><option value="normale">Normale</option><option value="rattrapage">Rattrapage</option></select></label>
          <label className="field">Matière<select className="select" value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value, chapter_ids: [] })}>
            {subjects.map((x) => <option key={x.slug} value={x.slug}>{x.name}</option>)}
          </select></label>
          <label className="field">Filière<select className="select" value={form.branch || ''} onChange={set('branch')}>
            <option value="">Toutes les filières</option>{branches.map((b) => <option key={b.slug} value={b.slug}>{b.name}</option>)}
          </select></label>
          <label className="field">Type<select className="select" value={form.exam_type} onChange={set('exam_type')}>
            {Object.entries(TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select></label>
          {form.exam_type === 'regional' && <label className="field">Académie / région<input className="input" maxLength={80} value={form.region || ''} onChange={set('region')} placeholder="Casablanca-Settat" /></label>}
          <label className="field">Durée officielle (min, 0 = non précisée)<input className="input" type="number" min="0" max="600" value={form.duration_min} onChange={set('duration_min')} /></label>
          <label className="field">Titre *<input className="input" required value={form.title} onChange={set('title')} placeholder="Examen national — session normale 2024" /></label>
          <label className="field">Lien source<input className="input" type="url" value={form.source_url} onChange={set('source_url')} placeholder="https://…" /></label>
          <label className="field">PDF du sujet<select className="select" value={form.subject_document_id || ''} onChange={set('subject_document_id')}>
            <option value="">— Aucun —</option>{ready.map((d) => <option key={d.id} value={d.id}>{d.title}{d.published ? '' : ' (non publié)'}</option>)}
          </select></label>
          <label className="field">PDF de la correction<select className="select" value={form.correction_document_id || ''} onChange={set('correction_document_id')}>
            <option value="">— Aucun —</option>{ready.map((d) => <option key={d.id} value={d.id}>{d.title}{d.published ? '' : ' (non publié)'}</option>)}
          </select></label>
        </div>
        <fieldset className="field" style={{ border: 0, padding: 0 }}>
          <legend>Chapitres couverts</legend>
          <div className="row" style={{ flexWrap: 'wrap', gap: '0.3rem 0.9rem' }}>
            {chapters.map((c) => (
              <label key={c.id} className="row" style={{ gap: '0.3rem', fontSize: '0.88rem' }}>
                <input type="checkbox" checked={form.chapter_ids.includes(c.id)} onChange={(e) => setForm({ ...form, chapter_ids: e.target.checked ? [...form.chapter_ids, c.id] : form.chapter_ids.filter((x) => x !== c.id) })} />{c.title}
              </label>
            ))}
          </div>
        </fieldset>
        <fieldset className="field" style={{ border: 0, padding: 0 }}>
          <legend>Parties du sujet (salle d’examen : navigation et barème ; vide = une seule réponse notée sur 20)</legend>
          <div className="stack" style={{ gap: '0.4rem' }}>
            {form.parts.map((p, i) => (
              <div key={i} className="row" style={{ gap: '0.4rem' }}>
                <input className="input" style={{ flex: '1 1 14rem' }} maxLength={120} value={p.title} onChange={(e) => setPart(i, 'title', e.target.value)} placeholder={`Partie ${i + 1} — ex. Restitution des connaissances`} aria-label={`Titre de la partie ${i + 1}`} />
                <input className="input" style={{ width: '6rem' }} type="number" min="0" step="0.25" value={p.points} onChange={(e) => setPart(i, 'points', e.target.value)} aria-label={`Points de la partie ${i + 1}`} />
                <button type="button" className="btn btn-sm btn-ghost" onClick={() => setForm({ ...form, parts: form.parts.filter((_, j) => j !== i) })} aria-label={`Retirer la partie ${i + 1}`}>✕</button>
              </div>
            ))}
            {form.parts.length < 20 && <button type="button" className="btn btn-sm" style={{ alignSelf: 'flex-start' }} onClick={() => setForm({ ...form, parts: [...form.parts, { title: '', points: 5 }] })}>+ Ajouter une partie</button>}
          </div>
        </fieldset>
        <label className="field">Remarques<textarea className="textarea" rows={2} value={form.notes} onChange={set('notes')} /></label>
        {msg && <div className="alert alert-error">{msg}</div>}
        <div className="row" style={{ justifyContent: 'flex-end' }}>
          {form.id && <button type="button" className="btn" onClick={() => setForm(EMPTY)}>Annuler</button>}
          <button className="btn btn-primary">{form.id ? 'Enregistrer' : 'Ajouter le sujet'}</button>
        </div>
      </form>
      {exams.loading ? <Loading /> : exams.error ? <ErrorState error={exams.error} onRetry={exams.reload} /> : !exams.data.exams.length ? (
        <Empty icon="🗂">Aucun sujet dans l’archive.</Empty>
      ) : (
        <div className="card table-wrap">
          <table className="table">
            <thead><tr><th>Année</th><th>Titre</th><th>Source</th><th>Statut</th><th /></tr></thead>
            <tbody>
              {exams.data.exams.map((ex) => (
                <tr key={ex.id}>
                  <td>{ex.year} · {ex.session}<div className="faint small">{ex.subject_slug} · {TYPES[ex.exam_type] || ex.exam_type}{ex.branch ? ` · ${ex.branch}` : ''}</div></td>
                  <td><button className="link-btn" onClick={() => setForm({ ...EMPTY, ...ex, subject: ex.subject_slug || 'svt', branch: ex.branch || '', region: ex.region || '', parts: ex.parts || [], subject_document_id: ex.subject_document_id || '', correction_document_id: ex.correction_document_id || '' })}>{ex.title}</button></td>
                  <td className="faint" style={{ overflowWrap: 'anywhere', maxWidth: '16rem' }}>{ex.source_url || '—'}</td>
                  <td className="row" style={{ gap: '0.3rem' }}>
                    <button className={`btn btn-sm ${ex.published ? 'btn-primary' : ''}`} onClick={() => patch(ex, { published: !ex.published })}>{ex.published ? 'Publié' : 'Publier'}</button>
                    {can('content.manage_all') && (
                      <button className={`btn btn-sm ${ex.official ? 'btn-primary' : ''}`} onClick={() => patch(ex, { official: !ex.official })}>{ex.official ? '✓ Officiel' : 'Marquer officiel'}</button>
                    )}
                  </td>
                  <td>{can('content.manage_all') && <button className="btn btn-sm btn-ghost btn-danger" onClick={() => window.confirm(`Supprimer « ${ex.title} » de l’archive ?`) && api.del(`/api/admin/bac-exams/${ex.id}`).then(exams.reload)}>Supprimer</button>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
