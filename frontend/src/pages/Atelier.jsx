// Atelier « analyse de document » : the student answers step by step (décrire, interpréter,
// conclure), then self-checks with the BAC grid and/or asks for an AI correction (non vérifiée).
import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { api } from '../lib/api'
import { useAuth } from '../lib/auth'
import { useFetch } from '../lib/useFetch'
import Markdown from '../components/Markdown'
import { ErrorState, Loading } from '../components/States'
import { LineChart } from '../visuals/simulations'
import './pages.css'
import './tools.css'

function Figure({ fig }) {
  if (fig.type === 'table') {
    return (
      <div className="heat-wrap">
        <table className="table">
          <thead><tr>{fig.columns.map((c) => <th key={c} scope="col">{c}</th>)}</tr></thead>
          <tbody>{fig.rows.map((r, i) => <tr key={i}>{r.map((v, j) => (j === 0 ? <th key={j} scope="row">{v}</th> : <td key={j}>{v}</td>))}</tr>)}</tbody>
        </table>
      </div>
    )
  }
  return (
    <div className="stack" style={{ gap: '0.3rem' }}>
      <LineChart series={fig.series} xMax={fig.xMax} yMax={fig.yMax} xLabel={fig.xLabel} yLabel={fig.yLabel} markers={fig.markers || []} />
      {fig.series.length > 1 && <div className="row faint">{fig.series.map((s, i) => <span key={s.name} className="row" style={{ gap: '0.3rem' }}><span aria-hidden="true" style={{ width: 14, height: 4, background: ['#818cf8', '#f472b6', '#a3e635'][i], display: 'inline-block' }} />{s.name}</span>)}</div>}
      {fig.note && <span className="faint">{fig.note}</span>}
    </div>
  )
}

function Workshop({ id }) {
  const { user } = useAuth()
  const { data, error, reload } = useFetch(`/api/atelier/${id}`)
  const [answers, setAnswers] = useState({})
  const [grid, setGrid] = useState(null)
  const [ticks, setTicks] = useState({})
  const [ai, setAi] = useState(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => { setAnswers({}); setGrid(null); setTicks({}); setAi(null) }, [id])
  if (error) return <ErrorState error={error} onRetry={reload} />
  if (!data) return <Loading />
  const d = data.document
  const reveal = async () => setGrid((await api.post(`/api/atelier/${id}/reveal`)).document)
  const askAi = async () => {
    setBusy(true); setAi(null)
    try { setAi(await api.post(`/api/atelier/${id}/correct`, { answers })) } catch (e) { setAi({ error: e.message }) } finally { setBusy(false) }
  }
  const self = grid ? grid.steps.reduce((sum, s) => {
    const n = s.expected.length
    const got = s.expected.filter((_, i) => ticks[`${s.key}-${i}`]).length
    return sum + (n ? (s.points * got) / n : 0)
  }, 0) : 0
  return (
    <div className="stack">
      <article className="card stack">
        <h2 style={{ margin: 0 }}>{d.title}</h2>
        <p style={{ margin: 0 }}>{d.intro}</p>
        <Figure fig={d.figure} />
        <p className="faint" style={{ margin: 0, fontSize: '0.8rem' }}>Données simplifiées à but pédagogique.</p>
        <p style={{ margin: 0 }}><strong>Question :</strong> {d.question}</p>
      </article>
      {d.steps.map((s) => (
        <label key={s.key} className="field card">
          <strong>{s.label} <span className="faint">({s.points} pt{s.points > 1 ? 's' : ''})</span></strong>
          <textarea className="input" rows={4} value={answers[s.key] || ''} onChange={(e) => setAnswers({ ...answers, [s.key]: e.target.value })} />
        </label>
      ))}
      <div className="row">
        <button className="btn btn-primary" onClick={reveal}>Me corriger avec la grille BAC</button>
        {user && <button className="btn" disabled={busy || !Object.values(answers).some((v) => v.trim())} onClick={askAi}>{busy ? 'Correction en cours…' : '🤖 Correction par l’IA'}</button>}
        {!user && <span className="faint">Connectez-vous pour la correction par l’IA.</span>}
      </div>
      {ai && (ai.error ? <div className="alert alert-error">{ai.error}</div> : (
        <section className="card stack">
          <div className="alert alert-warn" style={{ margin: 0 }}>🤖 Correction générée par une IA gratuite, <strong>non vérifiée</strong> : comparez-la à la grille et demandez à votre professeur en cas de doute.</div>
          <Markdown>{ai.correction}</Markdown>
        </section>
      ))}
      {grid && (
        <section className="card stack">
          <h3 style={{ margin: 0 }}>Grille de correction : cochez ce que vous avez écrit</h3>
          {grid.steps.map((s) => (
            <fieldset key={s.key} className="controle-unit" style={{ border: '1px solid var(--border)', borderRadius: 10, padding: '0.6rem' }}>
              <legend><strong>{s.label}</strong> ({s.points} pts)</legend>
              {s.expected.map((e, i) => (
                <label key={i} className="row" style={{ gap: '0.4rem', alignItems: 'flex-start' }}>
                  <input type="checkbox" checked={!!ticks[`${s.key}-${i}`]} onChange={(ev) => setTicks({ ...ticks, [`${s.key}-${i}`]: ev.target.checked })} /> <span>{e}</span>
                </label>
              ))}
            </fieldset>
          ))}
          <div className="badge badge-cyan" style={{ alignSelf: 'flex-start' }}>Auto-évaluation : {Math.round(self * 4) / 4} / {grid.total}</div>
          <details><summary><strong>Voir la réponse modèle</strong></summary><Markdown>{grid.model}</Markdown></details>
        </section>
      )}
    </div>
  )
}

export default function Atelier() {
  const { data, error, reload } = useFetch('/api/atelier')
  const [params, setParams] = useSearchParams()
  if (error) return <ErrorState error={error} onRetry={reload} />
  if (!data) return <Loading />
  const current = params.get('doc') || data.documents[0]?.id
  return (
    <div className="stack" style={{ maxWidth: 980 }}>
      <div>
        <h1 style={{ margin: 0 }}>Atelier : analyse de document</h1>
        <p className="muted">La compétence la plus notée au BAC : décrire avec des valeurs, interpréter avec ses connaissances, conclure. Répondez, puis corrigez-vous avec la grille.</p>
      </div>
      <div className="tabs" role="tablist">
        {data.documents.map((d) => (
          <button key={d.id} role="tab" aria-selected={current === d.id} className={`btn btn-sm ${current === d.id ? 'btn-primary' : ''}`} onClick={() => setParams({ doc: d.id })}>
            {d.title}
          </button>
        ))}
      </div>
      {current && <Workshop id={current} />}
    </div>
  )
}
