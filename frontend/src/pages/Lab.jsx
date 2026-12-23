import { useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { usePrefs } from '../lib/prefs'
import { useFetch } from '../lib/useFetch'
import { LabScene } from '../three/Scene3D'
import { MODELS, sarcomere } from '../three/lab/models'
import './pages.css'

const UNITS = { 1: 'Énergie', 2: 'Information génétique', 3: 'Reproduction', 5: 'Immunologie', 6: 'Géologie' }
const DNA_LEGEND = [
  ['#22D3EE', 'Guanine (G)', 's’apparie avec C (3 liaisons H)'],
  ['#6366F1', 'Cytosine (C)', 's’apparie avec G'],
  ['#34D399', 'Adénine (A)', 's’apparie avec T (2 liaisons H)'],
  ['#F59E0B', 'Thymine (T)', 's’apparie avec A'],
]

function Controls({ model, value, setValue }) {
  if (model.control === 'contraction') {
    const m = sarcomere(value)
    const f = (x) => x.toFixed(2).replace('.', ',')
    return (
      <div className="stack" style={{ gap: '0.5rem' }}>
        <label className="faint" htmlFor="contraction">Contraction : {Math.round(value * 100)} %</label>
        <input id="contraction" type="range" min="0" max="1" step="0.01" value={value} onChange={(e) => setValue(Number(e.target.value))} />
        <table className="table lab-measures">
          <tbody>
            <tr><th>Sarcomère</th><td>{f(m.s)} µm</td></tr>
            <tr><th>Bande A</th><td>{f(m.a)} µm <span className="badge badge-green">constante</span></td></tr>
            <tr><th>Bande I</th><td>{f(m.i)} µm</td></tr>
            <tr><th>Zone H</th><td>{f(m.h)} µm</td></tr>
          </tbody>
        </table>
        <p className="faint" style={{ margin: 0, fontSize: '0.85rem' }}>La contraction nécessite Ca²⁺ (fixation des têtes de myosine) et ATP (détachement des têtes).</p>
      </div>
    )
  }
  if (model.control === 'steps') {
    const last = model.steps.length - 1
    return (
      <div className="stack" style={{ gap: '0.5rem' }}>
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <button className="btn btn-sm" disabled={value === 0} onClick={() => setValue(value - 1)}>← Précédent</button>
          <span className="faint">Étape {value + 1} / {last + 1}</span>
          <button className="btn btn-sm btn-primary" disabled={value === last} onClick={() => setValue(value + 1)}>Suivant →</button>
        </div>
        <p style={{ margin: 0 }} aria-live="polite"><strong>{model.steps[value]}</strong></p>
      </div>
    )
  }
  if (model.control === 'toggle') {
    return (
      <button className={`btn btn-sm ${value ? 'btn-primary' : ''}`} aria-pressed={!!value} onClick={() => setValue(!value)}>
        {value ? '✓ ' : ''}{model.toggleLabel}
      </button>
    )
  }
  return null
}

export default function Lab() {
  const { t, lang } = usePrefs()
  const [params, setParams] = useSearchParams()
  const model = MODELS.find((m) => m.id === params.get('modele')) || MODELS[0]
  const [selected, setSelected] = useState(null)
  const [value, setValue] = useState(0)
  const stage = useRef(null)
  const [full, setFull] = useState(false)
  useEffect(() => {
    const onChange = () => setFull(document.fullscreenElement === stage.current)
    document.addEventListener('fullscreenchange', onChange)
    return () => document.removeEventListener('fullscreenchange', onChange)
  }, [])
  const toggleFull = () => (document.fullscreenElement ? document.exitFullscreen() : stage.current?.requestFullscreen?.())
  const { data } = useFetch('/api/programme')
  useEffect(() => { setSelected(null); setValue(model.control === 'toggle' ? false : 0) }, [model])

  const lesson = data?.units.flatMap((u) => u.chapters.flatMap((c) => c.lessons)).find((l) => l.slug === model.lesson)
  const part = selected && model.parts[selected]
  const partEntries = Object.entries(model.parts)

  return (
    <div className="stack">
      <header className="page-head">
        <h1>{t('nav.lab')}</h1>
        <p className="muted">Modèles 3D interactifs du programme : faites tourner (clic gauche), déplacez (clic droit ou deux doigts), zoomez (molette) et cliquez sur une structure pour l’identifier.</p>
      </header>
      <nav className="lab-models" aria-label="Modèles 3D">
        {MODELS.map((m) => (
          <button key={m.id} className={`tab ${m.id === model.id ? 'active' : ''}`} aria-current={m.id === model.id} onClick={() => setParams({ modele: m.id })}>
            <span className="faint">U{m.unit} · {UNITS[m.unit]}</span> {m.title}
          </button>
        ))}
      </nav>
      <div className="lab-grid">
        <div className="card lab-canvas" ref={stage}>
          {document.fullscreenEnabled && (
            <button className="btn btn-sm lab-full" onClick={toggleFull} aria-pressed={full}>{full ? '✕ Quitter le plein écran' : '⛶ Plein écran'}</button>
          )}
          <LabScene model={model.id} selected={selected} onSelect={setSelected} value={value} lang={lang} />
        </div>
        <aside className="card stack">
          <div>
            <h2 className="section-title" style={{ marginBottom: '0.3rem' }}>{model.title}</h2>
            <p className="faint" style={{ margin: 0 }}>{model.hint}</p>
          </div>
          <Controls model={model} value={value} setValue={setValue} />
          {part ? (
            <div className="alert alert-ok" aria-live="polite"><strong>{part[0]}</strong><div>{part[1]}</div></div>
          ) : partEntries.length > 0 && <p className="faint" style={{ margin: 0 }}>Cliquez sur une structure du modèle ou dans la liste.</p>}
          {model.id === 'dna' ? (
            <ul className="legend">
              {DNA_LEGEND.map(([c, name, desc]) => (
                <li key={name}><span className="swatch" style={{ background: c }} aria-hidden="true" /><div><strong>{name}</strong><div className="faint">{desc}</div></div></li>
              ))}
            </ul>
          ) : (
            <ul className="lab-parts">
              {partEntries.map(([id, [name]]) => (
                <li key={id}><button className={`link-btn ${selected === id ? 'active' : ''}`} onClick={() => setSelected(selected === id ? null : id)}>{name}</button></li>
              ))}
            </ul>
          )}
          {lesson && <Link className="btn btn-sm" to={`/app/cours/${lesson.id}`}>📚 Leçon liée : {lesson.title}</Link>}
          <div className="alert alert-warn" style={{ fontSize: '0.85rem' }}>
            Modèle pédagogique simplifié : formes et proportions stylisées, pour comprendre les mécanismes du programme, pas pour mesurer.
          </div>
        </aside>
      </div>
    </div>
  )
}
