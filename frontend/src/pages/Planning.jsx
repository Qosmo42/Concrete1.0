import { useState } from 'react'
import { Link } from 'react-router-dom'
import ChapterPicker from '../components/ChapterPicker'
import { ErrorState, Loading, LoginPrompt } from '../components/States'
import { api } from '../lib/api'
import { useAuth } from '../lib/auth'
import { useFetch } from '../lib/useFetch'
import './pages.css'

const KINDS = { cours: '📚 Cours', fiche: '📋 Fiche', qcm: '☑ QCM', exercice: '📝 Exercice', flashcards: '🃏 Flashcards', autre: '• Autre' }
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x }
const monday = (d) => addDays(d, -((d.getDay() + 6) % 7))

function linkFor(item) {
  if (!item.chapter_id) return item.kind === 'flashcards' ? '/app/flashcards' : item.kind === 'qcm' ? '/app/qcm?mode=exam' : null
  return {
    cours: `/app/chapitre/${item.chapter_id}`, fiche: `/app/chapitre/${item.chapter_id}/fiche`, qcm: `/app/qcm?chapitre=${item.chapter_id}`,
    exercice: `/app/exercices?chapitre=${item.chapter_id}`, flashcards: `/app/flashcards?chapitre=${item.chapter_id}`,
  }[item.kind] || `/app/chapitre/${item.chapter_id}`
}

export default function Planning() {
  const { user } = useAuth()
  const [start, setStart] = useState(() => monday(new Date()))
  const end = addDays(start, 6)
  const { data, error, loading, reload } = useFetch(user ? `/api/plan?from=${iso(start)}&to=${iso(end)}` : null)
  const [form, setForm] = useState({ day: iso(new Date()), kind: 'cours', chapter_id: '', title: '' })
  const [msg, setMsg] = useState(null)
  const [busy, setBusy] = useState(false)

  if (!user) return <LoginPrompt>Connectez-vous pour organiser vos révisions.</LoginPrompt>

  const run = async (fn, ok) => {
    setMsg(null); setBusy(true)
    try { const r = await fn(); setMsg(ok ? { ok: true, text: ok(r) } : null); reload() } catch (e) { setMsg({ ok: false, text: e.message }) } finally { setBusy(false) }
  }
  const saveSettings = (bac_date, days_per_week) => run(() => api.put('/api/plan/settings', { bac_date, days_per_week }), () => 'Réglages enregistrés.')
  const generate = () => run(() => api.post('/api/plan/generate'), (r) => `${r.created} tâche(s) ajoutée(s) sur ${r.days} jour(s) libres. Vos tâches existantes n’ont pas été modifiées.`)
  const add = (e) => {
    e.preventDefault()
    run(() => api.post('/api/plan/items', { ...form, chapter_id: form.chapter_id ? Number(form.chapter_id) : null }), () => 'Tâche ajoutée.')
  }
  const toggle = (it) => run(() => api.patch(`/api/plan/items/${it.id}`, { done: !it.done }))
  const remove = (it) => window.confirm('Supprimer cette tâche ?') && run(() => api.del(`/api/plan/items/${it.id}`))

  const today = iso(new Date())
  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i))
  const byDay = (d) => (data?.items || []).filter((it) => it.day === iso(d))
  const left = data?.bac_date ? Math.round((new Date(data.bac_date) - new Date(today)) / 86400000) : null

  return (
    <div className="stack" style={{ gap: '1.25rem' }}>
      <header className="page-head">
        <h1>Planning de révision</h1>
        <p className="muted">Votre calendrier personnel. Le planning automatique répartit les chapitres jusqu’au BAC selon le poids de chaque unité à l’examen et vos résultats aux QCM : c’est un ordre de travail conseillé, pas une prédiction de note.</p>
      </header>
      <section className="card row" style={{ flexWrap: 'wrap', alignItems: 'flex-end' }}>
        <label className="field">Date de mon BAC
          <input className="input" type="date" defaultValue={data?.bac_date || ''} key={data?.bac_date || 'none'} onBlur={(e) => e.target.value !== (data?.bac_date || '') && saveSettings(e.target.value || null, data?.days_per_week)} />
        </label>
        <label className="field">Jours de révision par semaine
          <select className="select" value={data?.days_per_week || 5} onChange={(e) => saveSettings(data?.bac_date, Number(e.target.value))}>
            {[3, 4, 5, 6, 7].map((n) => <option key={n} value={n}>{n}</option>)}
          </select>
        </label>
        <button className="btn btn-primary btn-sm" disabled={busy || !data?.bac_date} onClick={generate}>✨ Remplir mes jours libres jusqu’au BAC</button>
        {left != null && <span className="badge badge-cyan">J − {left}</span>}
      </section>
      {msg && <div className={`alert ${msg.ok ? 'alert-ok' : 'alert-error'}`} aria-live="polite">{msg.text}</div>}
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <button className="btn btn-sm" onClick={() => setStart(addDays(start, -7))}>← Semaine précédente</button>
        <strong>Semaine du {start.toLocaleDateString('fr-FR')} au {end.toLocaleDateString('fr-FR')}</strong>
        <button className="btn btn-sm" onClick={() => setStart(addDays(start, 7))}>Semaine suivante →</button>
      </div>
      {loading && !data ? <Loading /> : error ? <ErrorState error={error} onRetry={reload} /> : (
        <div className="week-grid">
          {days.map((d) => (
            <section key={iso(d)} className={`card day-col ${iso(d) === today ? 'today' : ''}`} aria-label={d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })}>
              <h3>{d.toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric' })}{iso(d) === today && <span className="badge badge-cyan">aujourd’hui</span>}</h3>
              {byDay(d).length ? byDay(d).map((it) => (
                <div key={it.id} className={`plan-item ${it.done ? 'done' : ''}`}>
                  <label className="plan-label">
                    <input type="checkbox" checked={it.done} onChange={() => toggle(it)} />
                    <span><span className="faint">{KINDS[it.kind]}</span><br />{linkFor(it) ? <Link to={linkFor(it)}>{it.title || it.chapter}</Link> : (it.title || it.chapter)}
                      {it.chapter && it.title && <span className="faint plan-chapter">{it.chapter}</span>}</span>
                  </label>
                  <button className="btn btn-sm btn-ghost" aria-label="Supprimer la tâche" onClick={() => remove(it)}>✕</button>
                </div>
              )) : <p className="faint" style={{ margin: 0, fontSize: '0.85rem' }}>Libre</p>}
            </section>
          ))}
        </div>
      )}
      <form className="card stack" onSubmit={add}>
        <h2 className="section-title" style={{ margin: 0 }}>Ajouter une tâche</h2>
        <div className="form-grid">
          <label className="field">Jour<input className="input" type="date" required value={form.day} onChange={(e) => setForm({ ...form, day: e.target.value })} /></label>
          <label className="field">Type<select className="select" value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value })}>
            {Object.entries(KINDS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select></label>
          <label className="field">Chapitre<ChapterPicker value={form.chapter_id} onChange={(v) => setForm({ ...form, chapter_id: v })} allLabel="— Aucun —" id="plan-chapter" /></label>
          <label className="field">Intitulé (facultatif)<input className="input" value={form.title} maxLength={255} onChange={(e) => setForm({ ...form, title: e.target.value })} /></label>
        </div>
        <div className="row" style={{ justifyContent: 'flex-end' }}><button className="btn btn-primary btn-sm" disabled={busy || (!form.chapter_id && !form.title.trim())}>Ajouter</button></div>
      </form>
    </div>
  )
}
