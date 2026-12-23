import { useRef } from 'react'
import { Link, NavLink, useSearchParams } from 'react-router-dom'
import { SaveResultButton } from './Labo'
import { useFetch } from '../lib/useFetch'
import { SCENES } from '../visuals/animations'
import Player from '../visuals/Player'
import { ANIMATIONS, DIAGRAMS, LABS } from '../visuals/registry'
import { LAB_COMPONENTS } from '../visuals/simulations'
import Workshop from '../visuals/Workshop'
import './pages.css'

const KINDS = {
  animations: {
    list: ANIMATIONS, title: 'Animations',
    intro: 'Mécanismes du programme animés étape par étape : lecture, pause, vitesse, et retour à n’importe quelle étape.',
    notice: 'Schémas animés simplifiés : formes et proportions stylisées pour comprendre un mécanisme, pas à l’échelle.',
  },
  schemas: {
    list: DIAGRAMS, title: 'Atelier de schémas',
    intro: 'Légendez les schémas du programme, faites corriger automatiquement, puis exportez en image ou en PDF.',
    notice: 'Schémas simplifiés, inspirés des schémas classiques des manuels, pas à l’échelle.',
  },
  simulations: {
    list: LABS, title: 'Expériences (laboratoire virtuel)',
    intro: 'Expériences simulées : changez les paramètres et observez les résultats.',
    notice: 'SIMULATION : les résultats sont produits par un modèle (tirages au hasard ou règles du cours), ce ne sont pas des mesures réelles.',
  },
}

// v7: the workspace bar now links the lab sections; this sub-nav only switches between
// animations and labelled diagrams (both under the "Animations" tab).
export function StudioTabs({ schemasOnly = false }) {
  const all = [['/app/laboratoire/3d', '🧪 Modèles 3D'], ['/app/animations', '🎞 Animations'], ['/app/schemas', '✏️ Schémas à légender'], ['/app/simulations', '⚗️ Simulations']]
  const tabs = schemasOnly ? all.slice(1, 3) : all
  return (
    <nav className="tabs studio-tabs" aria-label="Studio visuel">
      {tabs.map(([to, label]) => <NavLink key={to} to={to} className={({ isActive }) => `tab ${isActive ? 'active' : ''}`}>{label}</NavLink>)}
    </nav>
  )
}

export default function Studio({ kind }) {
  const conf = KINDS[kind]
  const [params, setParams] = useSearchParams()
  const item = conf.list.find((x) => x.id === params.get('id')) || conf.list[0]
  const { data } = useFetch('/api/programme')
  const chapter = data?.units.flatMap((u) => u.chapters).find((c) => c.slug === item.chapter)
  const Lab = LAB_COMPONENTS[item.id]
  const box = useRef(null)

  return (
    <div className="stack studio">
      <header className="page-head">
        <h1>{conf.title}</h1>
        <p className="muted">{conf.intro}</p>
      </header>
      {kind !== 'simulations' && <StudioTabs schemasOnly />}
      <div className="lab-models" role="list">
        {conf.list.map((x) => (
          <button key={x.id} role="listitem" className={`tab ${x.id === item.id ? 'active' : ''}`} aria-current={x.id === item.id} onClick={() => setParams({ id: x.id })}>{x.title}</button>
        ))}
      </div>
      <section className="card stack studio-card">
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <h2 className="section-title" style={{ margin: 0 }}>{item.title}</h2>
          {chapter && <Link className="btn btn-sm btn-ghost no-print" to={`/app/chapitre/${chapter.id}`}>📚 Chapitre : {chapter.title}</Link>}
        </div>
        <div className={`alert ${kind === 'simulations' ? 'alert-warn' : 'alert-info'}`} style={{ fontSize: '0.85rem' }}>{conf.notice}</div>
        {kind === 'animations' && <Player anim={SCENES[item.id]} title={item.title} key={item.id} />}
        {kind === 'schemas' && <Workshop id={item.id} title={item.title} key={item.id} />}
        {kind === 'simulations' && <div ref={box}><Lab key={item.id} /></div>}
        {kind === 'simulations' && <SaveResultButton title={item.title} containerRef={box} source="Expérience simulée" />}
      </section>
    </div>
  )
}
