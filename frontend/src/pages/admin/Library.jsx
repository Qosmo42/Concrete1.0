import { EXERCISE_KINDS } from '../../lib/exerciseKinds'
import { useState } from 'react'
import ChapterPicker from '../../components/ChapterPicker'
import { ErrorState, Loading } from '../../components/States'
import { api } from '../../lib/api'
import { useAuth } from '../../lib/auth'
import { useFetch } from '../../lib/useFetch'
import { FlagButtons } from './Documents'
import '../pages.css'

function Stat({ label, s }) {
  return (
    <div className="card stack" style={{ gap: '0.2rem' }}>
      <span className="faint">{label}</span>
      <strong style={{ fontSize: '1.4rem' }}>{s.verified} / {s.total}</strong>
      <span className="faint">vérifié(s) · {s.published} publié(s)</span>
    </div>
  )
}

function LibraryStatus() {
  const { can } = useAuth()
  const { data, error, loading, reload } = useFetch('/api/admin/library')
  const [msg, setMsg] = useState(null)
  if (loading && !data) return <Loading lines={1} />
  if (error) return <ErrorState error={error} onRetry={reload} />
  const importLib = async () => {
    try {
      const { created } = await api.post('/api/admin/library/import')
      const n = Object.values(created).reduce((a, b) => a + b, 0)
      setMsg(n ? `${n} élément(s) ajouté(s). Les éléments existants n’ont pas été modifiés.` : 'Tout est déjà importé : rien n’a été modifié.')
      reload()
    } catch (e) {
      setMsg(e.message)
    }
  }
  return (
    <section className="stack">
      <div className="alert alert-warn">
        🤖 La bibliothèque intégrée a été rédigée par une IA à partir de : <em>{data.source}</em>. Elle est visible par les élèves avec la mention « Contenu rédigé par IA, non vérifié ». Relisez chaque élément, corrigez-le si besoin, puis marquez-le vérifié.
      </div>
      <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))' }}>
        <Stat label="Leçons IA vérifiées" s={data.loaded.lessons} />
        <Stat label="Questions IA vérifiées" s={data.loaded.questions} />
        <Stat label="Exercices IA vérifiés" s={data.loaded.exercises} />
        <Stat label="Termes IA vérifiés" s={data.loaded.terms} />
      </div>
      {can('content.manage_all') && (
        <div className="row">
          <button className="btn btn-sm" onClick={importLib}>Importer les éléments manquants de la bibliothèque</button>
          <span className="faint">Ajoute seulement ce qui manque ; ne remplace jamais vos corrections.</span>
        </div>
      )}
      {msg && <div className="alert alert-ok">{msg}</div>}
    </section>
  )
}

const emptyQuestion = { kind: 'qcm', prompt: '', choices: ['', '', '', ''], answer: [], explanation: '' }

function QuestionEditor({ initial, onClose, onSaved }) {
  const [form, setForm] = useState(initial)
  const [error, setError] = useState(null)
  const choices = form.kind === 'vf' ? ['Vrai', 'Faux'] : form.choices
  const toggle = (i) => setForm({ ...form, answer: form.kind === 'vf' ? [i] : form.answer.includes(i) ? form.answer.filter((x) => x !== i) : [...form.answer, i] })
  const save = async (e) => {
    e.preventDefault()
    setError(null)
    const kept = choices.map((c, i) => [c.trim(), i]).filter(([c]) => c)
    const remap = Object.fromEntries(kept.map(([, old], n) => [old, n]))
    const body = { chapter_id: Number(form.chapter_id), kind: form.kind, prompt: form.prompt, explanation: form.explanation,
      choices: kept.map(([c]) => c), answer: form.answer.filter((a) => a in remap).map((a) => remap[a]) }
    try {
      if (form.id) await api.patch(`/api/admin/questions/${form.id}`, body)
      else await api.post('/api/admin/questions', body)
      onSaved()
    } catch (err) {
      setError(err.message)
    }
  }
  return (
    <div className="modal" role="dialog" aria-modal="true" aria-label="Éditer la question">
      <form className="card stack modal-body" onSubmit={save}>
        <h2 style={{ margin: 0 }}>{form.id ? 'Modifier la question' : 'Nouvelle question'}</h2>
        <div className="form-grid">
          <label className="field">Chapitre *<ChapterPicker value={form.chapter_id} onChange={(v) => setForm({ ...form, chapter_id: v })} allLabel="— Choisir —" /></label>
          <label className="field">Type
            <select className="select" value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value, answer: [] })}>
              <option value="qcm">QCM</option><option value="vf">Vrai / faux</option>
            </select>
          </label>
        </div>
        <label className="field">Énoncé *<textarea className="textarea" rows={2} dir="auto" required value={form.prompt} onChange={(e) => setForm({ ...form, prompt: e.target.value })} /></label>
        <fieldset className="stack" style={{ border: 0, padding: 0, margin: 0, gap: '0.4rem' }}>
          <legend className="faint">Propositions (cochez la ou les bonnes réponses)</legend>
          {choices.map((c, i) => (
            <div key={i} className="row" style={{ gap: '0.5rem' }}>
              <input type="checkbox" checked={form.answer.includes(i)} onChange={() => toggle(i)} aria-label={`Bonne réponse ${i + 1}`} />
              {form.kind === 'vf' ? <span>{c}</span> : (
                <input className="input" style={{ flex: 1 }} dir="auto" value={c} onChange={(e) => setForm({ ...form, choices: form.choices.map((x, j) => (j === i ? e.target.value : x)) })} />
              )}
            </div>
          ))}
        </fieldset>
        <label className="field">Explication<textarea className="textarea" rows={2} dir="auto" value={form.explanation} onChange={(e) => setForm({ ...form, explanation: e.target.value })} /></label>
        {error && <div className="alert alert-error">{error}</div>}
        <div className="row" style={{ justifyContent: 'flex-end' }}>
          <button type="button" className="btn" onClick={onClose}>Annuler</button>
          <button className="btn btn-primary">Enregistrer</button>
        </div>
      </form>
    </div>
  )
}

function ExerciseEditor({ initial, onClose, onSaved }) {
  const [form, setForm] = useState(initial)
  const [error, setError] = useState(null)
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value })
  const save = async (e) => {
    e.preventDefault()
    setError(null)
    const body = { chapter_id: Number(form.chapter_id), title: form.title, kind: form.kind, difficulty: Number(form.difficulty),
      duration_min: Number(form.duration_min), statement: form.statement, correction: form.correction }
    try {
      if (form.id) await api.patch(`/api/admin/exercises/${form.id}`, body)
      else await api.post('/api/admin/exercises', body)
      onSaved()
    } catch (err) {
      setError(err.message)
    }
  }
  return (
    <div className="modal" role="dialog" aria-modal="true" aria-label="Éditer l’exercice">
      <form className="card stack modal-body" onSubmit={save}>
        <h2 style={{ margin: 0 }}>{form.id ? 'Modifier l’exercice' : 'Nouvel exercice'}</h2>
        <div className="form-grid">
          <label className="field">Titre *<input className="input" required value={form.title} onChange={set('title')} /></label>
          <label className="field">Chapitre *<ChapterPicker value={form.chapter_id} onChange={(v) => setForm({ ...form, chapter_id: v })} allLabel="— Choisir —" /></label>
          <label className="field">Type<select className="select" value={form.kind} onChange={set('kind')}>{EXERCISE_KINDS.map((k) => <option key={k.id} value={k.id}>{k.label}</option>)}</select></label>
          <label className="field">Difficulté<select className="select" value={form.difficulty} onChange={set('difficulty')}><option value={1}>Facile</option><option value={2}>Moyen</option><option value={3}>Difficile</option></select></label>
          <label className="field">Durée (min)<input className="input" type="number" min={1} value={form.duration_min} onChange={set('duration_min')} /></label>
        </div>
        <label className="field">Énoncé (Markdown) *<textarea className="textarea" rows={10} dir="auto" required value={form.statement} onChange={set('statement')} /></label>
        <label className="field">Correction (Markdown)<textarea className="textarea" rows={10} dir="auto" value={form.correction} onChange={set('correction')} /></label>
        {error && <div className="alert alert-error">{error}</div>}
        <div className="row" style={{ justifyContent: 'flex-end' }}>
          <button type="button" className="btn" onClick={onClose}>Annuler</button>
          <button className="btn btn-primary">Enregistrer</button>
        </div>
      </form>
    </div>
  )
}

export default function Library() {
  const { can, canEdit } = useAuth()
  const [tab, setTab] = useState('questions')
  const [chapter, setChapter] = useState('')
  const [editing, setEditing] = useState(null)
  const [msg, setMsg] = useState(null)
  const url = `/api/admin/${tab}${chapter ? `?chapter_id=${chapter}` : ''}`
  const { data, error, loading, reload } = useFetch(url)
  const run = (p) => p.then(() => { setMsg(null); reload() }).catch((e) => setMsg(e.message))
  const rows = data?.[tab] || []
  const canDelete = (item) => canEdit(item) && (item.origin !== 'ai_draft' || can('content.manage_all'))

  return (
    <div className="stack" style={{ gap: '1.5rem' }}>
      <header className="page-head">
        <h1>Bibliothèque, QCM & exercices</h1>
        <p className="muted" style={{ margin: 0 }}>Relisez et validez le contenu rédigé par IA, et ajoutez vos propres questions et exercices.</p>
      </header>
      <LibraryStatus />
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <div className="tabs" role="tablist">
          {[['questions', 'QCM / vrai-faux'], ['exercises', 'Exercices']].map(([k, label]) => (
            <button key={k} role="tab" aria-selected={tab === k} className={`tab ${tab === k ? 'active' : ''}`} onClick={() => setTab(k)}>{label}</button>
          ))}
        </div>
        <div className="row">
          <ChapterPicker value={chapter} onChange={setChapter} allLabel="Tous les chapitres" />
          <button className="btn btn-primary btn-sm" onClick={() => setEditing(tab === 'questions'
            ? { ...emptyQuestion, chapter_id: chapter }
            : { title: '', chapter_id: chapter, kind: 'bac', difficulty: 2, duration_min: 20, statement: '', correction: '' })}>
            + Ajouter
          </button>
        </div>
      </div>
      {msg && <div className="alert alert-error">{msg}</div>}
      {loading && !data ? <Loading /> : error ? <ErrorState error={error} onRetry={reload} /> : (
        <ul className="admin-list">
          {rows.map((item) => (
            <li key={item.id}>
              <div className="stack" style={{ gap: '0.2rem', minWidth: 0 }}>
                <button className="link-btn" style={{ textAlign: 'start' }} onClick={() => canEdit(item) && setEditing({ ...item, chapter_id: String(item.chapter_id) })} disabled={!canEdit(item)}>
                  {tab === 'questions' ? item.prompt : item.title}
                </button>
                <span className="faint" style={{ fontSize: '0.8rem' }}>
                  {item.chapter}{tab === 'questions' ? ` · ${item.kind === 'vf' ? 'vrai/faux' : 'QCM'} · réponse : ${item.answer.map((a) => item.choices[a]).join(', ')}` : ''}
                  {item.origin === 'ai_draft' && !item.verified ? ' · 🤖 rédigé par IA' : ''}
                </span>
              </div>
              <div className="row" style={{ gap: '0.4rem' }}>
                <FlagButtons item={item} onChange={(b) => run(api.patch(`/api/admin/${tab}/${item.id}`, b))} />
                {canDelete(item) && <button className="btn btn-sm btn-ghost btn-danger" onClick={() => window.confirm('Supprimer cet élément ?') && run(api.del(`/api/admin/${tab}/${item.id}`))}>Supprimer</button>}
              </div>
            </li>
          ))}
          {!rows.length && <li className="faint">Aucun élément.</li>}
        </ul>
      )}
      {editing && tab === 'questions' && <QuestionEditor initial={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); reload() }} />}
      {editing && tab === 'exercises' && <ExerciseEditor initial={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); reload() }} />}
    </div>
  )
}
