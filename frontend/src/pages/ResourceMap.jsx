import { Link } from 'react-router-dom'
import { ErrorState, Loading } from '../components/States'
import { useFetch } from '../lib/useFetch'
import { SubjectSwitcher, useSubjects } from '../lib/subjects'
import './pages.css'

const COLS = [
  ['counts', 'lessons', 'Cours'], ['counts', 'questions', 'QCM'], ['counts', 'exercises', 'Exercices'],
  ['counts', 'terms', 'Vocabulaire'], ['counts', 'documents', 'Documents'], ['visuals', 'models', '3D'],
  ['visuals', 'animations', 'Animations'], ['visuals', 'diagrams', 'Schémas'], ['visuals', 'labs', 'Labos'],
]

export default function ResourceMap() {
  const { current: subject, currentSubject } = useSubjects()
  const { data, error, loading, reload } = useFetch(`/api/resource-map?subject=${subject}`)
  if (loading && !data) return <Loading />
  if (error) return <ErrorState error={error} onRetry={reload} />
  return (
    <div className="stack" style={{ gap: '1.25rem' }}>
      <header className="page-head">
        <h1>Carte des ressources · {currentSubject?.name}</h1>
        <p className="muted">Pour chaque chapitre, ce qui existe déjà sur la plateforme et ce qui manque encore. Les chiffres sont comptés en direct, rien n’est estimé.</p>
        <SubjectSwitcher compact />
      </header>
      <div className="table-wrap card" style={{ padding: 0 }}>
        <table className="table res-table">
          <thead><tr><th>Chapitre</th>{COLS.map(([, , l]) => <th key={l}>{l}</th>)}</tr></thead>
          <tbody>
            {data.chapters.map((c) => (
              <tr key={c.id}>
                <th scope="row"><Link to={`/app/chapitre/${c.id}`}>{c.title}</Link></th>
                {COLS.map(([g, k, l]) => {
                  const n = c[g][k]
                  return <td key={l} className={n ? '' : 'res-gap'} aria-label={`${l} : ${n || 'manquant'}`}>{n || '—'}</td>
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="faint" style={{ margin: 0, fontSize: '0.85rem' }}>« — » = ressource manquante pour ce chapitre.</p>
    </div>
  )
}
