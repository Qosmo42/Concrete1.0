// Jeu « relier » : associer chaque terme du dictionnaire à sa définition.
import { useCallback, useEffect, useState } from 'react'
import { api } from '../lib/api'
import { useFetch } from '../lib/useFetch'

const shuffle = (a) => { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]] } return b }

export default function MatchGame() {
  const prog = useFetch('/api/programme')
  const chapters = (prog.data?.units || []).flatMap((u) => u.chapters)
  const [chapter, setChapter] = useState('')
  const [round, setRound] = useState(null)
  const [sel, setSel] = useState(null)
  const [done, setDone] = useState([])
  const [wrong, setWrong] = useState(null)
  const [errors, setErrors] = useState(0)
  const [start, setStart] = useState(0)
  const [elapsed, setElapsed] = useState(0)
  const next = useCallback(async () => {
    const d = await api.get(`/api/terms${chapter ? `?chapter_id=${chapter}` : ''}`)
    const pool = shuffle(d.terms.filter((t) => t.definition)).slice(0, 5)
    setRound({ terms: pool, defs: shuffle(pool) }); setSel(null); setDone([]); setErrors(0); setStart(Date.now()); setElapsed(0)
  }, [chapter])
  useEffect(() => { next() }, [next])
  const finished = round && done.length === round.terms.length && round.terms.length > 0
  useEffect(() => { if (finished) setElapsed(Math.round((Date.now() - start) / 1000)) }, [finished, start])
  const pickDef = (t) => {
    if (sel == null || done.includes(t.id)) return
    if (sel === t.id) { setDone([...done, t.id]); setSel(null) } else { setWrong(t.id); setErrors((e) => e + 1); setTimeout(() => setWrong(null), 350) }
  }
  if (!round) return <p className="muted">Chargement…</p>
  return (
    <div className="stack">
      <div className="row">
        <label className="field">Chapitre
          <select className="input" value={chapter} onChange={(e) => setChapter(e.target.value)}>
            <option value="">Tout le programme</option>
            {chapters.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
          </select>
        </label>
        <button className="btn btn-ghost" onClick={next}>🔄 Nouvelle série</button>
        <span className="badge">{done.length}/{round.terms.length} · {errors} erreur(s)</span>
      </div>
      {round.terms.length === 0 ? <p className="muted">Pas de termes pour ce chapitre.</p> : (
        <div className="match-grid">
          <div className="match-col" role="group" aria-label="Termes">
            {round.terms.map((t) => (
              <button key={t.id} className={`match-item ${done.includes(t.id) ? 'ok' : sel === t.id ? 'sel' : ''}`} disabled={done.includes(t.id)} aria-pressed={sel === t.id} onClick={() => setSel(t.id)}>
                <strong>{t.term_fr}</strong>{t.term_ar && <span className="ar" lang="ar" dir="rtl"> · {t.term_ar}</span>}
              </button>
            ))}
          </div>
          <div className="match-col" role="group" aria-label="Définitions">
            {round.defs.map((t) => (
              <button key={t.id} className={`match-item ${done.includes(t.id) ? 'ok' : wrong === t.id ? 'ko' : ''}`} disabled={done.includes(t.id)} onClick={() => pickDef(t)}>{t.definition}</button>
            ))}
          </div>
        </div>
      )}
      {finished && <div className="alert alert-ok">Bravo ! Série terminée en {elapsed} s avec {errors} erreur(s). <button className="btn btn-sm" onClick={next}>Série suivante</button></div>}
      <p className="faint">Cliquez sur un terme, puis sur sa définition.</p>
    </div>
  )
}
