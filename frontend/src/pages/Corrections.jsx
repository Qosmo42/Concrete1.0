// v10.1 — Boîte de correction : toutes les copies à corriger de toutes mes classes, une par une.
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import GradingPanel from '../components/GradingPanel'
import Markdown from '../components/Markdown'
import { Empty, ErrorState, Loading } from '../components/States'
import { useFetch } from '../lib/useFetch'
import './classes.css'
import './pages.css'

const STATES = [['to_grade', 'À corriger'], ['returned', 'Renvoyées'], ['graded', 'Corrigées']]
const fmt = (iso) => iso ? new Date(iso).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : ''

export default function Corrections() {
  const [state, setState] = useState('to_grade')
  const [cls, setCls] = useState('')
  const [pick, setPick] = useState(null)
  const { data, error, loading, reload } = useFetch(`/api/teacher/inbox?state=${state}`)
  const items = useMemo(() => (data?.items || []).filter((i) => !cls || String(i.class_id) === cls), [data, cls])
  if (loading && !data) return <Loading />
  if (error) return <ErrorState error={error} onRetry={reload} />
  const current = items.find((i) => i.id === pick) || items[0]
  const idx = current ? items.indexOf(current) : -1
  const next = () => setPick(items[idx + 1]?.id ?? null)

  return (
    <div className="stack" style={{ gap: '1.1rem' }}>
      <header className="page-head">
        <h1>Boîte de correction</h1>
        <p className="muted">Les copies rendues de toutes vos classes (travaux et exercices ; les QCM sont notés automatiquement).
          Barème, commentaires réutilisables, renvoi pour correction : tout se fait ici.</p>
      </header>
      <div className="row">
        <div className="tabs row" role="tablist">
          {STATES.map(([k, label]) => (
            <button key={k} role="tab" aria-selected={state === k} className={`btn btn-sm ${state === k ? 'btn-primary' : ''}`}
              onClick={() => { setState(k); setPick(null) }}>{label} ({data.counts[k]})</button>
          ))}
        </div>
        {data.classes.length > 1 && (
          <select className="select" style={{ width: 'auto' }} value={cls} onChange={(e) => { setCls(e.target.value); setPick(null) }} aria-label="Classe">
            <option value="">Toutes mes classes</option>
            {data.classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        )}
      </div>
      {!items.length ? (
        <Empty icon="✅" action={<Link className="btn btn-sm" to="/app/classes">Mes classes</Link>}>
          {state === 'to_grade' ? 'Aucune copie à corriger. Bravo !' : 'Rien dans cette liste.'}
        </Empty>
      ) : (
        <div className="inbox">
          <ul className="inbox-list" aria-label="Copies">
            {items.map((i) => (
              <li key={i.id}>
                <button className={i.id === current.id ? 'on' : ''} onClick={() => setPick(i.id)}>
                  <strong>{i.student}</strong>
                  <small>{i.assignment}</small>
                  <small className="faint">{i.class_name}{i.group ? ` · ${i.group}` : ''} · {fmt(i.submitted_at)}{i.late ? ' · retard' : ''}</small>
                </button>
              </li>
            ))}
          </ul>
          <section className="card stack inbox-detail" key={current.id}>
            <div className="row" style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
              <div>
                <span className="eyebrow">{current.class_name}</span>
                <h2 style={{ margin: '.2rem 0 0', fontSize: '1.15rem' }}>{current.student} · {current.assignment}</h2>
                <small className="faint">Rendu {fmt(current.submitted_at)}{current.late ? ' (en retard)' : ''}{current.grade != null ? ` · note actuelle ${current.grade}/20` : ''}</small>
              </div>
              <Link className="btn btn-sm btn-ghost" to={`/app/devoirs/${current.assignment_id}`}>Ouvrir le devoir</Link>
            </div>
            {current.instructions && <details><summary>Consigne</summary><Markdown>{current.instructions}</Markdown></details>}
            <GradingPanel submission={current} rubric={current.rubric_def || []} onSaved={() => { reload(); if (state === 'to_grade') next() }} />
            <div className="row" style={{ justifyContent: 'space-between' }}>
              <button className="btn btn-sm btn-ghost" disabled={idx <= 0} onClick={() => setPick(items[idx - 1].id)}>← Copie précédente</button>
              <span className="faint">{idx + 1} / {items.length}</span>
              <button className="btn btn-sm btn-ghost" disabled={idx >= items.length - 1} onClick={next}>Copie suivante →</button>
            </div>
          </section>
        </div>
      )}
    </div>
  )
}
