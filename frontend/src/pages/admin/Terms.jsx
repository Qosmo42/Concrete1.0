import { useState } from 'react'
import { Empty, ErrorState, Loading } from '../../components/States'
import { api } from '../../lib/api'
import { useAuth } from '../../lib/auth'
import { useFetch } from '../../lib/useFetch'
import { FlagButtons } from './Documents'

const EMPTY = { term_fr: '', term_ar: '', definition: '', simple_explanation: '', example: '', related: '', lesson_id: '' }

export default function Terms() {
  const { canEdit } = useAuth()
  const terms = useFetch('/api/admin/terms')
  const chapters = useFetch('/api/admin/chapters')
  const [form, setForm] = useState(EMPTY)
  const [msg, setMsg] = useState(null)
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value })
  const lessons = chapters.data ? [...chapters.data.chapters.flatMap((c) => c.lessons), ...chapters.data.unassigned_lessons] : []

  const save = async (e) => {
    e.preventDefault()
    setMsg(null)
    const body = { ...form, lesson_id: form.lesson_id ? Number(form.lesson_id) : null }
    try {
      if (form.id) await api.patch(`/api/admin/terms/${form.id}`, body)
      else await api.post('/api/admin/terms', body)
      setForm(EMPTY)
      terms.reload()
    } catch (err) {
      setMsg(err.message)
    }
  }
  const patch = (t, b) => api.patch(`/api/admin/terms/${t.id}`, b).then(terms.reload).catch((e) => setMsg(e.message))

  return (
    <div className="stack" style={{ gap: '1.5rem' }}>
      <header className="page-head">
        <h1>Dictionnaire scientifique</h1>
        <p className="muted" style={{ margin: 0 }}>Ajoutez la terminologie à partir de vos cours vérifiés. Seuls les termes vérifiés et publiés sont visibles.</p>
      </header>
      <form className="card stack" onSubmit={save}>
        <div className="form-grid">
          <label className="field">Terme (français) *<input className="input" required value={form.term_fr} onChange={set('term_fr')} /></label>
          <label className="field">Traduction arabe<input className="input" dir="rtl" lang="ar" value={form.term_ar} onChange={set('term_ar')} /></label>
          <label className="field">Notions liées (séparées par des virgules)<input className="input" value={form.related} onChange={set('related')} /></label>
          <label className="field">Leçon
            <select className="select" value={form.lesson_id || ''} onChange={set('lesson_id')}>
              <option value="">— Aucune —</option>
              {lessons.map((l) => <option key={l.id} value={l.id}>{l.title}</option>)}
            </select>
          </label>
        </div>
        <label className="field">Définition scientifique<textarea className="textarea" rows={3} value={form.definition} onChange={set('definition')} /></label>
        <label className="field">Explication simplifiée<textarea className="textarea" rows={2} value={form.simple_explanation} onChange={set('simple_explanation')} /></label>
        <label className="field">Exemple d’utilisation<textarea className="textarea" rows={2} value={form.example || ''} onChange={set('example')} /></label>
        {msg && <div className="alert alert-error">{msg}</div>}
        <div className="row" style={{ justifyContent: 'flex-end' }}>
          {form.id && <button type="button" className="btn" onClick={() => setForm(EMPTY)}>Annuler</button>}
          <button className="btn btn-primary">{form.id ? 'Enregistrer' : 'Ajouter le terme'}</button>
        </div>
      </form>
      {terms.loading ? <Loading /> : terms.error ? <ErrorState error={terms.error} onRetry={terms.reload} /> : !terms.data.terms.length ? (
        <Empty icon="📖">Aucun terme pour l’instant.</Empty>
      ) : (
        <div className="card table-wrap">
          <table className="table">
            <thead><tr><th>Terme</th><th>Arabe</th><th>Leçon</th><th>Statut</th><th /></tr></thead>
            <tbody>
              {terms.data.terms.map((t) => (
                <tr key={t.id}>
                  <td><button className="link-btn" onClick={() => setForm({ ...t, related: t.related.join(', '), lesson_id: t.lesson_id || '' })}>{t.term_fr}</button></td>
                  <td dir="rtl" lang="ar">{t.term_ar}</td>
                  <td className="faint">{t.lesson || '—'}</td>
                  <td><FlagButtons item={t} onChange={(b) => patch(t, b)} /></td>
                  <td>{canEdit(t) && <button className="btn btn-sm btn-ghost btn-danger" onClick={() => window.confirm(`Supprimer « ${t.term_fr} » ?`) && api.del(`/api/admin/terms/${t.id}`).then(terms.reload)}>Supprimer</button>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
