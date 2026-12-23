// Workspace landing pages: each shows the workspace's tools as cards plus a few real figures.
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import Icon from '../components/Icon'
import { bookmarkParts, useSciItems, WorkspaceHub } from '../components/workspace'
import { api } from '../lib/api'
import { useAuth } from '../lib/auth'
import { getRecent } from '../lib/history'
import { useFetch } from '../lib/useFetch'
import { MODELS } from '../three/lab/models'
import { ANIMATIONS, DIAGRAMS, LABS } from '../visuals/registry'
import { PROTOCOLS } from '../lib/protocols'
import './pages.css'

export function ApprendreHub() {
  const { data } = useFetch('/api/programme')
  const chapters = data ? data.units.flatMap((u) => u.chapters) : []
  const lessons = chapters.flatMap((c) => c.lessons)
  const done = lessons.filter((l) => l.completed).length
  const stats = data && [[data.units.length, 'unités'], [chapters.length, 'chapitres'], [lessons.length, 'leçons'], [`${done}/${lessons.length}`, 'leçons terminées']]
  return <WorkspaceHub id="apprendre" stats={stats} />
}

export function EntrainementHub() {
  return <WorkspaceHub id="entrainer" />
}

export function BacHub() {
  const { user } = useAuth()
  const [bacDate, setBacDate] = useState(null)
  useEffect(() => { if (user) api.get('/api/plan').then((d) => setBacDate(d.bac_date)).catch(() => {}) }, [user])
  const days = bacDate ? Math.ceil((new Date(bacDate) - new Date()) / 86400000) : null
  const stats = days != null && days >= 0 ? [[`J-${days}`, 'avant le BAC (votre planning)']] : null
  return (
    <WorkspaceHub id="bac" stats={stats}>
      {!bacDate && user && <p className="faint">Indiquez la date de votre examen dans <Link to="/app/planning">Planning</Link> pour afficher le compte à rebours.</p>}
      <section className="card stack" style={{ gap: '0.5rem' }}>
        <h2 className="section-title" style={{ margin: 0 }}>Préparer l’épreuve</h2>
        <div className="chip-row">
          <Link className="chip" to="/app/outils?outil=methode">Méthode BAC : verbes de consigne</Link>
          <Link className="chip" to="/app/revisions">Simulation d’examen</Link>
          <Link className="chip" to="/app/qcm?mode=daily">Défi du jour</Link>
          <Link className="chip" to="/app/exercices">Exercices type BAC</Link>
        </div>
      </section>
    </WorkspaceHub>
  )
}

export function LaboHub() {
  const stats = [[LABS.length + 9, 'expériences et manipulations'], [MODELS.length, 'modèles 3D'],
    [ANIMATIONS.length + DIAGRAMS.length, 'animations et schémas'], [PROTOCOLS.length, 'protocoles']]
  return <WorkspaceHub id="labo" stats={stats} />
}

export function AtelierHub() {
  return <WorkspaceHub id="atelier" />
}

const KIND_TOOL = {
  drawing: ['Dessins', '/app/atelier-scientifique/dessin', 'draw'],
  graph: ['Graphes', '/app/atelier-scientifique/graphes', 'plot'],
  table: ['Tableaux', '/app/atelier-scientifique/tableaux', 'table'],
  notebook: ['Carnet de laboratoire', '/app/atelier-scientifique/carnet', 'notebook'],
  annotation: ['Annotations', '/app/atelier-scientifique/annotation', 'highlight'],
  digitizer: ['Courbes extraites', '/app/atelier-scientifique/digitaliseur', 'crosshair'],
  section: ['Coupes géologiques', '/app/atelier-scientifique/coupe', 'mountain'],
  result: ['Résultats expérimentaux', '/app/laboratoire/resultats', 'results'],
}

export function MonEspace() {
  const { user } = useAuth()
  const { items: works } = useSciItems(Object.keys(KIND_TOOL).join(','))
  const { items: marks, reload } = useSciItems('bookmark')
  useEffect(() => { const f = () => reload(); window.addEventListener('svt:bookmarks', f); return () => window.removeEventListener('svt:bookmarks', f) }, [reload])
  const recent = getRecent()
  const byKind = Object.entries(KIND_TOOL).map(([k, v]) => [k, v, works.filter((w) => w.kind === k)]).filter(([, , l]) => l.length)
  const removeMark = async (m) => { await api.del(`/api/sci-items/${m.id}`).catch(() => {}); reload() }
  return (
    <WorkspaceHub id="moi" stats={user ? [[works.length, 'travaux enregistrés'], [marks.length, 'favoris'], [recent.length, 'pages récentes']] : null}
      before={!user && <div className="alert alert-info"><Link to="/connexion">Connectez-vous</Link> pour retrouver vos favoris et vos travaux sur tous vos appareils.</div>}>
      {user && (
        <div className="grid" style={{ alignItems: 'start' }}>
          <section className="card stack" style={{ gap: '0.6rem' }}>
            <h2 className="section-title" style={{ margin: 0 }}><Icon name="star" /> Favoris</h2>
            {marks.length ? marks.map((m) => {
              const { label, path } = bookmarkParts(m)
              return (
                <div key={m.id} className="row" style={{ justifyContent: 'space-between', flexWrap: 'nowrap' }}>
                  <Link to={path} style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{label}</Link>
                  <button className="btn btn-sm btn-ghost" onClick={() => removeMark(m)} aria-label={`Retirer ${label}`}>✕</button>
                </div>
              )
            }) : <p className="faint" style={{ margin: 0 }}>Cliquez sur l’étoile ☆ en haut d’une page pour l’ajouter ici.</p>}
            <Link to="/app/documents" className="faint">Documents favoris et Mes fichiers →</Link>
          </section>
          <section className="card stack" style={{ gap: '0.6rem' }}>
            <h2 className="section-title" style={{ margin: 0 }}><Icon name="draw" /> Travaux enregistrés</h2>
            {byKind.length ? byKind.map(([k, [label, to, icon], list]) => (
              <div key={k} className="stack" style={{ gap: '0.25rem' }}>
                <Link to={to} className="row" style={{ gap: '0.4rem' }}><Icon name={icon} size={16} /><strong>{label}</strong> <span className="badge">{list.length}</span></Link>
                <span className="faint">{list.slice(0, 3).map((w) => w.title).join(' · ')}</span>
              </div>
            )) : <p className="faint" style={{ margin: 0 }}>Vos dessins, graphes, tableaux et pages de carnet de laboratoire apparaîtront ici.</p>}
          </section>
          <section className="card stack" style={{ gap: '0.6rem' }}>
            <h2 className="section-title" style={{ margin: 0 }}><Icon name="clock" /> Historique</h2>
            {recent.length ? recent.map((r) => (
              <Link key={`${r.type}-${r.id}`} to={r.path} className="row" style={{ justifyContent: 'space-between' }}>
                <span>{r.title}</span><span className="faint">{new Date(r.at).toLocaleDateString()}</span>
              </Link>
            )) : <p className="faint" style={{ margin: 0 }}>Les leçons et termes que vous ouvrez apparaîtront ici (sur cet appareil).</p>}
          </section>
        </div>
      )}
    </WorkspaceHub>
  )
}
