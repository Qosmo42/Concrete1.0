// v10 — Entraîneur de raisonnement scientifique : 9 compétences de la démarche, correction pas à pas.
import { lazy, Suspense, useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import Icon from '../components/Icon'
import { ErrorState, Loading } from '../components/States'
import { api } from '../lib/api'
import { useFetch } from '../lib/useFetch'
import './pages.css'

const Markdown = lazy(() => import('../components/Markdown'))

// Petit graphique en ligne (SVG) pour les items « lire un graphique ».
function MiniChart({ chart }) {
  const W = 520, H = 260, P = { l: 52, r: 16, t: 14, b: 40 }
  const pts = chart.series.flatMap((s) => s.points)
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1])
  const nice = (span) => { const e = 10 ** Math.floor(Math.log10(span || 1)); const f = span / e; return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * e }
  const y0 = Math.min(0, ...ys), step = nice((Math.max(...ys) - y0) / 5), y1 = Math.ceil(Math.max(...ys) / step) * step || 1
  const x0 = Math.min(...xs), x1 = Math.max(...xs)
  const sx = (x) => P.l + ((x - x0) / (x1 - x0 || 1)) * (W - P.l - P.r)
  const sy = (y) => H - P.b - ((y - y0) / (y1 - y0 || 1)) * (H - P.t - P.b)
  const ticks = (a, b) => Array.from({ length: Math.round((b - a) / step) + 1 }, (_, i) => +(a + i * step).toFixed(6))
  return (
    <svg className="mini-chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${chart.y} en fonction de ${chart.x}`}>
      {ticks(y0, y1).map((t) => (
        <g key={`y${t}`}><line x1={P.l} x2={W - P.r} y1={sy(t)} y2={sy(t)} className="grid" /><text x={P.l - 6} y={sy(t) + 4} textAnchor="end">{t}</text></g>
      ))}
      {[...new Set(xs)].map((t) => <text key={`x${t}`} x={sx(t)} y={H - P.b + 16} textAnchor="middle">{t}</text>)}
      <line x1={P.l} x2={P.l} y1={P.t} y2={H - P.b} className="axis" />
      <line x1={P.l} x2={W - P.r} y1={H - P.b} y2={H - P.b} className="axis" />
      {chart.series.map((s) => (
        <g key={s.name}>
          <polyline points={s.points.map((p) => `${sx(p[0])},${sy(p[1])}`).join(' ')} className="line" />
          {s.points.map((p) => <circle key={p.join()} cx={sx(p[0])} cy={sy(p[1])} r="3.5" className="dot" />)}
        </g>
      ))}
      <text x={(W + P.l) / 2} y={H - 6} textAnchor="middle" className="label">{chart.x}</text>
      <text x={14} y={H / 2} textAnchor="middle" className="label" transform={`rotate(-90 14 ${H / 2})`}>{chart.y}</text>
    </svg>
  )
}

function Feedback({ item, result }) {
  return (
    <div className={`rz-feedback ${result.correct ? 'ok' : 'ko'} anim-in`} role="status">
      <strong>{result.correct ? '✓ Bravo, c’est juste !' : result.score != null ? `${result.score} / ${result.total} — regardez la correction` : '✗ Pas tout à fait — voici le raisonnement'}</strong>
      {item.type === 'choice' && (
        <ul className="rz-why">
          {result.options.map((o) => <li key={o.text} className={o.correct ? 'ok' : ''}><span>{o.correct ? '✓' : '·'}</span><div><em>{o.text}</em><p>{o.why}</p></div></li>)}
        </ul>
      )}
      {item.type === 'classify' && (
        <ul className="rz-why">
          {result.parts.map((p) => <li key={p.text} className={p.correct ? 'ok' : 'bad'}><span>{p.correct ? '✓' : '✗'}</span><div><em>{p.text}</em> → <b>{p.expected}</b><p>{p.why}</p></div></li>)}
        </ul>
      )}
      {item.type === 'numeric' && (
        <>
          <p style={{ margin: 0 }}>Réponse attendue : <b>{String(result.expected).replace('.', ',')} {result.unit}</b></p>
          <ol className="rz-steps">{result.steps.map((s) => <li key={s}>{s}</li>)}</ol>
        </>
      )}
      {item.type === 'order' && <ol className="rz-steps">{result.order.map((s) => <li key={s}>{s}</li>)}</ol>}
    </div>
  )
}

function ItemCard({ item, onDone }) {
  const navigate = useNavigate()
  const [pick, setPick] = useState(null)
  const [cls, setCls] = useState(() => (item.statements || []).map(() => -1))
  const [num, setNum] = useState('')
  const [order, setOrder] = useState(item.items || [])
  const [result, setResult] = useState(null)
  const [err, setErr] = useState(null)
  const answer = item.type === 'choice' ? pick : item.type === 'classify' ? cls : item.type === 'numeric' ? num : order.map((o) => o.id)
  const ready = item.type === 'choice' ? pick !== null : item.type === 'classify' ? cls.every((c) => c >= 0) : item.type === 'numeric' ? num.trim() !== '' : true
  const check = async () => {
    setErr(null)
    try { const r = await api.post(`/api/reasoning/${item.id}/check`, { answer }); setResult(r); onDone?.(r.correct) } catch (e) { setErr(e.message) }
  }
  const move = (i, d) => setOrder((o) => { const n = [...o]; [n[i], n[i + d]] = [n[i + d], n[i]]; return n })
  const askAi = () => navigate('/app/assistant', { state: { question: `Explique-moi pas à pas ce raisonnement de SVT (2BAC) :\n\n${item.context || ''}\n\nQuestion : ${item.prompt}` } })
  const locked = !!result

  return (
    <article className="card stack rz-item anim-in">
      <header className="row" style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <div>
          {item.chapter && <span className="eyebrow">{item.chapter.title}</span>}
          <h2 style={{ margin: '.2rem 0 0', fontSize: '1.15rem' }}>{item.title}</h2>
        </div>
        <span className="badge badge-amber" title="Contenu d’entraînement rédigé par IA, non vérifié">🤖 IA</span>
      </header>
      {item.context && <Suspense fallback={null}><div className="rz-context"><Markdown>{item.context}</Markdown></div></Suspense>}
      {item.chart && <MiniChart chart={item.chart} />}
      <p className="rz-prompt"><b>{item.prompt}</b></p>

      {item.type === 'choice' && (
        <div className="rz-options" role="radiogroup">
          {item.options.map((o, i) => (
            <label key={o} className={`rz-option ${pick === i ? 'on' : ''} ${result ? (result.options[i].correct ? 'right' : pick === i ? 'wrong' : '') : ''}`}>
              <input type="radio" name={`rz-${item.id}`} checked={pick === i} disabled={locked} onChange={() => setPick(i)} /> {o}
            </label>
          ))}
        </div>
      )}
      {item.type === 'classify' && (
        <div className="rz-classify">
          {item.statements.map((s, i) => (
            <div key={s} className={`rz-stmt ${result ? (result.parts[i].correct ? 'right' : 'wrong') : ''}`}>
              <span>{s}</span>
              <div className="seg-mini" role="group" aria-label={s}>
                {item.categories.map((c, k) => (
                  <button key={c} type="button" aria-pressed={cls[i] === k} disabled={locked}
                    onClick={() => setCls((v) => v.map((x, j) => (j === i ? k : x)))}>{c}</button>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
      {item.type === 'numeric' && (
        <div className="row">
          <input className="input" inputMode="decimal" style={{ maxWidth: 180 }} value={num} disabled={locked} placeholder="Votre réponse"
            onChange={(e) => setNum(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && ready && !locked && check()} aria-label="Votre réponse" />
          {item.unit && <span className="muted">{item.unit}</span>}
        </div>
      )}
      {item.type === 'order' && (
        <ol className="rz-order">
          {order.map((o, i) => (
            <li key={o.id}>
              <span>{o.text}</span>
              <span className="rz-move">
                <button type="button" className="btn btn-sm btn-ghost icon-btn" disabled={locked || i === 0} onClick={() => move(i, -1)} aria-label="Monter">↑</button>
                <button type="button" className="btn btn-sm btn-ghost icon-btn" disabled={locked || i === order.length - 1} onClick={() => move(i, 1)} aria-label="Descendre">↓</button>
              </span>
            </li>
          ))}
        </ol>
      )}

      {err && <div className="alert alert-error">{err}</div>}
      {result && <Feedback item={item} result={result} />}
      <div className="row">
        {!result && <button className="btn btn-primary btn-sm" disabled={!ready} onClick={check}>Vérifier</button>}
        {result && !result.correct && <button className="btn btn-sm" onClick={() => { setResult(null); setPick(null); setCls(cls.map(() => -1)); setNum('') }}>Réessayer</button>}
        <button className="btn btn-ghost btn-sm" onClick={askAi}>✦ Expliquer autrement (IA)</button>
      </div>
    </article>
  )
}

export default function Raisonnement() {
  const [params, setParams] = useSearchParams()
  const skill = params.get('competence') || ''
  const { data, error, loading, reload } = useFetch('/api/reasoning')
  const [index, setIndex] = useState(0)
  const [local, setLocal] = useState({})   // results of this session, shown on the progress dots
  const items = useMemo(() => (data?.items || []).filter((i) => i.skill === skill), [data, skill])
  if (loading && !data) return <Loading />
  if (error) return <ErrorState error={error} onRetry={reload} />
  const totals = data.skills.reduce((a, s) => [a[0] + s.mastered, a[1] + s.total], [0, 0])
  const open = (id) => { setIndex(0); setParams(id ? { competence: id } : {}) }

  if (skill) {
    const s = data.skills.find((x) => x.id === skill)
    const item = items[index]
    return (
      <div className="stack" style={{ gap: '1.1rem' }}>
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <button className="btn btn-sm btn-ghost" onClick={() => { open(''); reload() }}>← Toutes les compétences</button>
          <span className="faint">{index + 1} / {items.length}</span>
        </div>
        <header className="page-head" style={{ marginBottom: 0 }}>
          <span className="eyebrow">Raisonnement scientifique</span>
          <h1>{s?.title}</h1>
          <p className="muted">{s?.hint}</p>
        </header>
        <div className="rz-dots" aria-hidden="true">{items.map((it, i) => <span key={it.id} className={`${i === index ? 'cur' : ''} ${local[it.id] || it.status}`} />)}</div>
        {item && <ItemCard key={item.id} item={item} onDone={(ok) => setLocal((m) => ({ ...m, [item.id]: ok || m[item.id] === 'ok' ? 'ok' : 'ko' }))} />}
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <button className="btn btn-sm" disabled={index === 0} onClick={() => setIndex(index - 1)}>← Précédent</button>
          {index < items.length - 1
            ? <button className="btn btn-sm btn-primary" onClick={() => setIndex(index + 1)}>Suivant →</button>
            : <button className="btn btn-sm btn-primary" onClick={() => { open(''); reload() }}>Terminer ✓</button>}
        </div>
      </div>
    )
  }

  return (
    <div className="stack" style={{ gap: '1.25rem' }}>
      <header className="page-head">
        <h1>Raisonnement scientifique</h1>
        <p className="muted">Les compétences notées au BAC, une par une : distinguer observation et interprétation, identifier les variables,
          formuler une hypothèse, lire un graphique, conclure, rédiger. Chaque réponse est corrigée pas à pas.</p>
      </header>
      <div className="card ex-progress">
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <strong>{totals[0]} / {totals[1]} exercices réussis</strong>
          <span className="faint">+3 Ilmova Points par exercice réussi</span>
        </div>
        <div className="meter-line" aria-hidden="true"><span style={{ width: `${totals[1] ? (totals[0] / totals[1]) * 100 : 0}%` }} /></div>
      </div>
      <div className="grid rz-skills">
        {data.skills.map((s, i) => (
          <button key={s.id} className="card card-link rz-skill anim-in" style={{ '--i': i }} onClick={() => open(s.id)}>
            <span className="rz-icon"><Icon name={s.icon} size={22} /></span>
            <strong>{s.title}</strong>
            <small className="muted">{s.hint}</small>
            <span className="rz-skill-foot">
              <span className="meter-line"><span style={{ width: `${(s.mastered / s.total) * 100}%` }} /></span>
              <small className="faint">{s.mastered}/{s.total}</small>
            </span>
          </button>
        ))}
      </div>
    </div>
  )
}
