// Objectifs : simulateur de moyenne du BAC (note cible) et minuteur Pomodoro avec statistiques.
// Tout reste dans ce navigateur (localStorage) : rien n'est envoyé au serveur.
import { useEffect, useMemo, useRef, useState } from 'react'
import FocusBuild, { BUILDS } from '../components/FocusBuild'
import { showNotification } from '../lib/notify'
import './pages.css'
import './tools.css'

const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d } catch { return d } }
const save = (k, v) => localStorage.setItem(k, JSON.stringify(v))

const DEFAULT = {
  target: 14,
  cc: 14,
  national: [['SVT', 7, 13], ['Mathématiques', 7, 12], ['Physique-chimie', 5, 12], ['Philosophie', 2, 11], ['Anglais', 2, 14]],
  regional: [['Français', 4, 12], ['Arabe', 2, 13], ['Éducation islamique', 2, 15], ['Histoire-géographie', 2, 13]],
}

const avg = (rows) => {
  const c = rows.reduce((s, r) => s + (+r[1] || 0), 0)
  return c ? rows.reduce((s, r) => s + (+r[1] || 0) * (+r[2] || 0), 0) / c : 0
}

function Rows({ rows, set, title }) {
  const upd = (i, j, v) => set(rows.map((r, k) => (k === i ? r.map((x, m) => (m === j ? v : x)) : r)))
  return (
    <table className="table">
      <caption style={{ textAlign: 'start', fontWeight: 600 }}>{title}</caption>
      <thead><tr><th scope="col">Matière</th><th scope="col">Coef.</th><th scope="col">Note /20</th></tr></thead>
      <tbody>
        {rows.map((r, i) => (
          <tr key={i}>
            <td><input className="input" value={r[0]} onChange={(e) => upd(i, 0, e.target.value)} aria-label="Matière" /></td>
            <td><input className="input" style={{ width: '4.5rem' }} type="number" min={0} value={r[1]} onChange={(e) => upd(i, 1, e.target.value)} aria-label={`Coefficient ${r[0]}`} /></td>
            <td><input className="input" style={{ width: '5.5rem' }} type="number" min={0} max={20} step="0.25" value={r[2]} onChange={(e) => upd(i, 2, e.target.value)} aria-label={`Note ${r[0]}`} /></td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

function Simulator() {
  const [s, setS] = useState(() => load('svt.objectifs', DEFAULT))
  useEffect(() => save('svt.objectifs', s), [s])
  const nat = avg(s.national); const reg = avg(s.regional)
  const mg = 0.25 * (+s.cc || 0) + 0.25 * reg + 0.5 * nat
  // SVT national grade needed to reach the target, other grades unchanged
  const need = useMemo(() => {
    const i = s.national.findIndex((r) => /svt/i.test(r[0]))
    if (i < 0) return null
    const cSum = s.national.reduce((a, r) => a + (+r[1] || 0), 0)
    const others = s.national.reduce((a, r, k) => a + (k === i ? 0 : (+r[1] || 0) * (+r[2] || 0)), 0)
    const natNeeded = (+s.target - 0.25 * (+s.cc || 0) - 0.25 * reg) / 0.5
    return ((natNeeded * cSum - others) / (+s.national[i][1] || 1))
  }, [s, reg])
  const mention = mg >= 16 ? 'Très bien' : mg >= 14 ? 'Bien' : mg >= 12 ? 'Assez bien' : mg >= 10 ? 'Passable' : 'Non admis'
  return (
    <section className="card stack">
      <h2 style={{ margin: 0 }}>🎯 Ma note cible au BAC</h2>
      <p className="faint" style={{ margin: 0 }}>Moyenne générale = 25 % contrôle continu + 25 % examen régional (1re année) + 50 % examen national. Coefficients modifiables : vérifiez ceux de votre filière auprès de votre lycée.</p>
      <div className="row">
        <label className="field">Moyenne visée<input className="input" type="number" step="0.25" value={s.target} onChange={(e) => setS({ ...s, target: e.target.value })} /></label>
        <label className="field">Contrôle continu (moyenne)<input className="input" type="number" step="0.25" value={s.cc} onChange={(e) => setS({ ...s, cc: e.target.value })} /></label>
      </div>
      <div className="grid tool-parents">
        <Rows title="Examen national (2BAC)" rows={s.national} set={(national) => setS({ ...s, national })} />
        <Rows title="Examen régional (1BAC)" rows={s.regional} set={(regional) => setS({ ...s, regional })} />
      </div>
      <div className="row">
        <span className="badge badge-cyan">National : {nat.toFixed(2)}</span>
        <span className="badge">Régional : {reg.toFixed(2)}</span>
        <span className="badge badge-cyan" style={{ fontSize: '1rem' }}>Moyenne générale estimée : {mg.toFixed(2)} · {mention}</span>
      </div>
      {need != null && (
        <div className={`alert ${need <= 20 ? 'alert-ok' : 'alert-warn'}`}>
          {need <= 0 ? `Objectif ${s.target} déjà atteint avec ces notes.`
            : need <= 20 ? `Pour atteindre ${s.target}, il vous faut environ ${need.toFixed(2)}/20 en SVT au national (autres notes inchangées).`
              : `Avec ces notes, ${s.target} n’est pas atteignable par la SVT seule (il faudrait ${need.toFixed(1)}/20) : visez aussi d’autres matières.`}
        </div>
      )}
      <div><button className="btn btn-sm btn-ghost" onClick={() => setS(DEFAULT)}>Réinitialiser</button></div>
    </section>
  )
}

function beep() {
  try {
    const ctx = new AudioContext(); const o = ctx.createOscillator(); const g = ctx.createGain()
    o.connect(g); g.connect(ctx.destination); o.frequency.value = 880; g.gain.value = 0.15
    o.start(); o.stop(ctx.currentTime + 0.6)
  } catch { /* no audio */ }
}

// Leaving the page during a focus session (other tab, other app) for more than 10 s cracks the build.
const AWAY_LIMIT_MS = 10000

function Pomodoro() {
  const [build, setBuild] = useState(() => load('svt.pomo.build', 'adn'))
  const [away, setAway] = useState(0)          // times the student left for > 10 s this session
  const awayRef = useRef(0)
  awayRef.current = away
  const [collection, setCollection] = useState(() => load('svt.pomo.collection', []))
  useEffect(() => save('svt.pomo.build', build), [build])
  useEffect(() => save('svt.pomo.collection', collection.slice(-60)), [collection])
  const [cfg, setCfg] = useState(() => load('svt.pomo.cfg', { work: 25, rest: 5 }))
  const [phase, setPhase] = useState('work')
  const [left, setLeft] = useState(cfg.work * 60)
  const [running, setRunning] = useState(false)
  const [stats, setStats] = useState(() => load('svt.pomo.stats', {}))
  const end = useRef(null)
  useEffect(() => save('svt.pomo.cfg', cfg), [cfg])
  useEffect(() => save('svt.pomo.stats', stats), [stats])
  useEffect(() => {
    if (!running) return undefined
    end.current = Date.now() + left * 1000
    const t = setInterval(() => {
      const l = Math.max(0, Math.round((end.current - Date.now()) / 1000))
      setLeft(l)
      if (l === 0) {
        beep()
        if (phase === 'work') {
          setCollection((c) => [...c, { kind: build, date: new Date().toISOString(), minutes: cfg.work, perfect: awayRef.current === 0 }])
          window.dispatchEvent(new CustomEvent('svt:mascot', { detail: { mood: 'party', text: awayRef.current === 0 ? `Construction parfaite : ${BUILDS[build].label} ! ${cfg.work} minutes sans décrocher. Pause méritée.` : `${BUILDS[build].label} terminée, mais tu es sorti ${awayRef.current} fois. La prochaine sera parfaite !` } }))
          const day = new Date().toISOString().slice(0, 10)
          setStats((st) => ({ ...st, [day]: (st[day] || 0) + cfg.work }))
          showNotification('Pause !', `${cfg.work} minutes de travail : bravo. Pause de ${cfg.rest} min.`)
          setPhase('rest'); setLeft(cfg.rest * 60)
        } else {
          showNotification('On reprend', 'Nouvelle session de concentration.')
          setPhase('work'); setLeft(cfg.work * 60); setAway(0)
        }
      }
    }, 250)
    return () => clearInterval(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [running, phase])
  // focus check: the session keeps counting, but leaving the page too long cracks the build
  useEffect(() => {
    if (!running || phase !== 'work') return undefined
    let left = 0
    const onVis = () => {
      if (document.hidden) left = Date.now()
      else if (left && Date.now() - left > AWAY_LIMIT_MS) {
        setAway((a) => a + 1)
        window.dispatchEvent(new CustomEvent('svt:mascot', { detail: { mood: 'sad', text: 'Oups, tu as quitté la page : ta construction s’est fissurée. Reviens, on continue ensemble !' } }))
      }
    }
    document.addEventListener('visibilitychange', onVis)
    return () => document.removeEventListener('visibilitychange', onVis)
  }, [running, phase])
  useEffect(() => { document.title = running ? `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')} · ${phase === 'work' ? 'Concentration' : 'Pause'}` : 'Ilmova' }, [left, running, phase])
  useEffect(() => () => { document.title = 'Ilmova' }, [])
  const days = [...Array(7)].map((_, i) => { const d = new Date(); d.setDate(d.getDate() - 6 + i); return d.toISOString().slice(0, 10) })
  const max = Math.max(25, ...days.map((d) => stats[d] || 0))
  const week = days.reduce((a, d) => a + (stats[d] || 0), 0)
  return (
    <section className="card stack">
      <h2 style={{ margin: 0 }}>⏱ Mode concentration (Pomodoro)</h2>
      <p className="faint" style={{ margin: 0 }}>Choisissez ce que vous construisez : il s’assemble pièce par pièce pendant que vous travaillez. Si vous quittez la page plus de 10 secondes, la construction se fissure.</p>
      <div className="row" style={{ flexWrap: 'wrap', justifyContent: 'center' }} role="group" aria-label="Que construire ?">
        {Object.entries(BUILDS).map(([k, b]) => (
          <button key={k} className={`btn btn-sm ${build === k ? 'btn-primary' : ''}`} aria-pressed={build === k} disabled={running && phase === 'work'} onClick={() => setBuild(k)}>{b.label}</button>
        ))}
      </div>
      <div className="pomo-build">
        <FocusBuild kind={build} progress={phase === 'work' ? 1 - left / (cfg.work * 60) : 1} broken={away > 0} />
      </div>
      <div className="pomo-clock" role="timer" aria-live="off">
        <span>{phase === 'work' ? 'Concentration' : 'Pause'}</span>
        <strong>{Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')}</strong>
      </div>
      <div className="row" style={{ justifyContent: 'center' }}>
        <button className="btn btn-primary" onClick={() => setRunning((r) => !r)}>{running ? '⏸ Pause' : '▶ Démarrer'}</button>
        <button className="btn" onClick={() => { setRunning(false); setPhase('work'); setLeft(cfg.work * 60); setAway(0) }}>↺ Réinitialiser</button>
        <label className="field" style={{ width: '7rem' }}>Travail (min)<input className="input" type="number" min={5} max={90} value={cfg.work} disabled={running} onChange={(e) => { const w = +e.target.value; setCfg({ ...cfg, work: w }); if (phase === 'work') setLeft(w * 60) }} /></label>
        <label className="field" style={{ width: '7rem' }}>Pause (min)<input className="input" type="number" min={1} max={30} value={cfg.rest} disabled={running} onChange={(e) => setCfg({ ...cfg, rest: +e.target.value })} /></label>
      </div>
      {collection.length > 0 && (
        <div>
          <strong>Ma collection : {collection.length} construction(s), dont {collection.filter((c) => c.perfect).length} parfaite(s) ⭐</strong>
          <div className="pomo-collection">
            {collection.slice(-12).reverse().map((c, i) => (
              <span key={i} className={`badge ${c.perfect ? 'badge-green' : ''}`} title={new Date(c.date).toLocaleString('fr-FR')}>{c.perfect ? '⭐ ' : ''}{BUILDS[c.kind]?.label || c.kind} · {c.minutes} min</span>
            ))}
          </div>
        </div>
      )}
      <div>
        <strong>Cette semaine : {Math.floor(week / 60)} h {week % 60} min</strong>
        <div className="pomo-bars" aria-label="Minutes de concentration par jour, 7 derniers jours">
          {days.map((d) => (
            <div key={d} className="pomo-bar" title={`${d} : ${stats[d] || 0} min`}>
              <span style={{ height: `${((stats[d] || 0) / max) * 100}%` }} />
              <small>{new Date(d).toLocaleDateString('fr-FR', { weekday: 'short' })}</small>
              <small className="faint">{stats[d] || 0}</small>
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}

export default function Objectifs() {
  return (
    <div className="stack" style={{ maxWidth: 1000 }}>
      <div>
        <h1 style={{ margin: 0 }}>Objectifs et concentration</h1>
        <p className="muted">Fixez votre note cible, voyez ce qu’il faut en SVT pour l’atteindre, et travaillez par sessions de concentration.</p>
      </div>
      <Pomodoro />
      <Simulator />
    </div>
  )
}
