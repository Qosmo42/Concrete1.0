// Générateur de contrôles (professeurs) : choix des chapitres, du nombre de questions et
// d'exercices, du barème ; aperçu imprimable (Imprimer → Enregistrer en PDF) avec le corrigé.
import { useMemo, useState } from 'react'
import { api } from '../lib/api'
import { useAuth } from '../lib/auth'
import { useFetch } from '../lib/useFetch'
import Markdown from '../components/Markdown'
import { LoginPrompt } from '../components/States'
import './pages.css'
import './controle.css'

export default function Controle() {
  const { user, isStaff } = useAuth()
  const prog = useFetch('/api/programme')
  const units = prog.data?.units || []
  const [sel, setSel] = useState([])
  const [opts, setOpts] = useState({ questions: 10, exercises: 1, difficulty: '', qpts: 1, epts: 5, title: 'Contrôle de SVT', classe: '', date: '', duration: 60, school: user?.school || '' })
  const [paper, setPaper] = useState(null)
  const [error, setError] = useState(null)
  const [answers, setAnswers] = useState(true)
  const set = (k) => (e) => setOpts({ ...opts, [k]: e.target.value })
  const total = useMemo(() => paper ? paper.questions.length * +opts.qpts + paper.exercises.length * +opts.epts : 0, [paper, opts.qpts, opts.epts])

  if (!user || !isStaff) return <LoginPrompt>Réservé aux professeurs.</LoginPrompt>
  const toggle = (id) => setSel((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]))
  const generate = async () => {
    setError(null)
    try {
      setPaper(await api.post('/api/controle/generate', { chapter_ids: sel, questions: opts.questions, exercises: opts.exercises, difficulty: opts.difficulty, seed: Date.now() }))
    } catch (e) { setError(e) }
  }

  return (
    <div className="stack controle-page">
      <div className="no-print stack">
        <div>
          <h1 style={{ margin: 0 }}>Générateur de contrôles</h1>
          <p className="muted">Questions et exercices tirés de la bibliothèque publiée. Relisez avant d’imprimer : les contenus marqués « IA, non vérifié » doivent être vérifiés.</p>
        </div>
        {error && <div className="alert alert-error">{error.message}</div>}
        <section className="card stack">
          <strong>1. Chapitres</strong>
          {units.map((u) => (
            <fieldset key={u.id} className="controle-unit">
              <legend>{u.title}</legend>
              {u.chapters.map((c) => (
                <label key={c.id} className="row" style={{ gap: '0.4rem' }}><input type="checkbox" checked={sel.includes(c.id)} onChange={() => toggle(c.id)} /> {c.title}</label>
              ))}
            </fieldset>
          ))}
        </section>
        <section className="card stack">
          <strong>2. Contenu et barème</strong>
          <div className="grid controle-grid">
            <label className="field">Titre<input className="input" value={opts.title} onChange={set('title')} /></label>
            <label className="field">Établissement<input className="input" value={opts.school} onChange={set('school')} /></label>
            <label className="field">Classe<input className="input" value={opts.classe} onChange={set('classe')} placeholder="2BAC SVT 1" /></label>
            <label className="field">Date<input className="input" type="date" value={opts.date} onChange={set('date')} /></label>
            <label className="field">Durée (min)<input className="input" type="number" value={opts.duration} onChange={set('duration')} /></label>
            <label className="field">Questions QCM<input className="input" type="number" min={0} max={40} value={opts.questions} onChange={set('questions')} /></label>
            <label className="field">Points par question<input className="input" type="number" step="0.25" value={opts.qpts} onChange={set('qpts')} /></label>
            <label className="field">Exercices<input className="input" type="number" min={0} max={6} value={opts.exercises} onChange={set('exercises')} /></label>
            <label className="field">Points par exercice<input className="input" type="number" step="0.5" value={opts.epts} onChange={set('epts')} /></label>
            <label className="field">Difficulté
              <select className="input" value={opts.difficulty} onChange={set('difficulty')}>
                <option value="">Toutes</option><option value="1">Facile</option><option value="2">Moyenne</option><option value="3">Difficile</option>
              </select>
            </label>
          </div>
          <div className="row">
            <button className="btn btn-primary" disabled={!sel.length} onClick={generate}>{paper ? '🔄 Nouveau tirage' : 'Générer le contrôle'}</button>
            {paper && <button className="btn" onClick={() => window.print()}>🖨 Imprimer / PDF</button>}
            {paper && <label className="row" style={{ gap: '0.3rem' }}><input type="checkbox" checked={answers} onChange={(e) => setAnswers(e.target.checked)} /> Imprimer aussi le corrigé</label>}
            {paper && <span className="faint">Disponibles : {paper.available.questions} questions, {paper.available.exercises} exercices · Total : {total} points</span>}
          </div>
        </section>
      </div>

      {paper && (
        <article className="controle-paper">
          <header className="controle-head">
            <div><strong>{opts.school}</strong><br />{opts.classe}</div>
            <div className="controle-title"><h2>{opts.title}</h2><span>Durée : {opts.duration} min · Barème : {total} points</span></div>
            <div>{opts.date && new Date(opts.date).toLocaleDateString('fr-FR')}<br />Nom : ……………………</div>
          </header>
          <p className="controle-chapters">Chapitres : {paper.chapters.join(' · ')}</p>
          {paper.questions.length > 0 && (
            <section>
              <h3>Partie I : questions à choix multiple ({paper.questions.length * +opts.qpts} pts)</h3>
              <p className="controle-consigne">Cochez la ou les bonne(s) réponse(s).</p>
              <ol className="controle-q">
                {paper.questions.map((q) => (
                  <li key={q.id}>
                    <span>{q.prompt} <em>({opts.qpts} pt)</em></span>
                    <ul>{q.choices.map((c, i) => <li key={i}>☐ {String.fromCharCode(97 + i)}) {c}</li>)}</ul>
                  </li>
                ))}
              </ol>
            </section>
          )}
          {paper.exercises.map((e, i) => (
            <section key={e.id} className="controle-ex">
              <h3>{paper.questions.length ? `Partie II, exercice ${i + 1}` : `Exercice ${i + 1}`} : {e.title} ({opts.epts} pts)</h3>
              <Markdown>{e.statement}</Markdown>
            </section>
          ))}
          <section className={`controle-key ${answers ? '' : 'no-print'}`}>
            <h3>Corrigé (professeur)</h3>
            <ol>{paper.questions.map((q) => <li key={q.id}>{q.answer.map((i) => String.fromCharCode(97 + i)).join(', ')} : {q.answer.map((i) => q.choices[i]).join(' ; ')}</li>)}</ol>
            {paper.exercises.map((e, i) => (
              <div key={e.id}><h4>Exercice {i + 1} : {e.title}</h4><Markdown>{e.correction}</Markdown></div>
            ))}
          </section>
        </article>
      )}
    </div>
  )
}
