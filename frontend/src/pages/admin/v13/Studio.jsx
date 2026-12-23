// v13: Content Studio — tous les contenus (leçons, PDF, vidéos, exercices, examens) dans une seule
// liste, avec leur vrai statut, et des raccourcis de création. Chaque type s'édite dans son éditeur.
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../../lib/auth'
import { useSubjects } from '../../../lib/subjects'
import { useFetch } from '../../../lib/useFetch'
import { Empty, ErrorState, Loading } from '../../../components/States'
import { fmtDate } from './Overview'

const TYPES = { lesson: 'Leçon', document: 'PDF', video: 'Vidéo', exercise: 'Exercice', exam_paper: 'Examen conçu', bac_exam: 'Sujet BAC' }
const STATUS = { published: ['Publié', 'badge-green'], review: ['À publier', 'badge-cyan'], draft: ['Brouillon', 'badge-amber'], error: ['Erreur', 'badge-red'], archived: ['Archivé', ''] }

export default function Studio() {
  const { can } = useAuth()
  const { subjects } = useSubjects()
  const [f, setF] = useState({ type: '', subject: '', status: '', q: '', mine: false })
  const [dq, setDq] = useState('')
  useEffect(() => { const t = setTimeout(() => setDq(f.q), 300); return () => clearTimeout(t) }, [f.q])
  const qs = new URLSearchParams({ ...(f.type && { type: f.type }), ...(f.subject && { subject: f.subject }), ...(f.status && { status: f.status }), ...(dq && { q: dq }), ...(f.mine && { mine: '1' }) })
  const { data, error, reload } = useFetch(`/api/admin/studio/items?${qs}`)
  const create = [
    ['/admin/programme', '📘', 'Leçon', 'Éditeur de leçon'],
    can('ai.generate') && ['/admin/generateur-lecons', '📚', 'Leçon longue (IA)', 'Plan + sections'],
    ['/admin/bibliotheque-pdf', '📄', 'PDF', 'Envoi multiple'],
    can('content.manage_all') && ['/admin/videos', '🎬', 'Vidéo', 'YouTube ou fichier'],
    ['/admin/bibliotheque', '✏️', 'Exercice / QCM', 'Bibliothèque'],
    can('exams.design') && ['/admin/examens', '📝', 'Examen A4', 'Sujet, corrigé, barème'],
    ['/admin/import', '⬆', 'Import JSON', 'En masse'],
  ].filter(Boolean)
  return (
    <div className="stack">
      <header><h1 style={{ margin: 0 }}>Content Studio</h1><p className="muted" style={{ margin: '.2rem 0 0' }}>Tout le contenu au même endroit, avec son statut réel. Cliquez pour ouvrir l’éditeur correspondant.</p></header>
      <nav className="v13-kpis" aria-label="Créer">
        {create.map(([to, icon, label, sub]) => <Link key={to} to={to} className="card v13-kpi"><strong>{icon} {label}</strong><span>{sub}</span></Link>)}
      </nav>
      <div className="card row" style={{ gap: '.5rem', flexWrap: 'wrap' }}>
        <input className="input" style={{ flex: '1 1 220px' }} placeholder="Chercher un titre…" value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} />
        <select className="select" style={{ width: 'auto' }} value={f.type} onChange={(e) => setF({ ...f, type: e.target.value })}><option value="">Tous types</option>{Object.entries(TYPES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
        <select className="select" style={{ width: 'auto' }} value={f.subject} onChange={(e) => setF({ ...f, subject: e.target.value })}><option value="">Toutes matières</option>{subjects.map((s) => <option key={s.slug} value={s.slug}>{s.name}</option>)}</select>
        <select className="select" style={{ width: 'auto' }} value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })}><option value="">Tous statuts</option>{Object.entries(STATUS).map(([k, [l]]) => <option key={k} value={k}>{l}</option>)}</select>
        <label className="check-line"><input type="checkbox" checked={f.mine} onChange={(e) => setF({ ...f, mine: e.target.checked })} /> Mes contenus</label>
      </div>
      {error ? <ErrorState error={error} onRetry={reload} /> : !data ? <Loading /> : (
        <>
          <div className="v13-meta">{Object.entries(data.counts).map(([k, n]) => <span key={k} className={`badge ${STATUS[k]?.[1] || ''}`}>{STATUS[k]?.[0] || k} : {n}</span>)}<span className="muted">{data.total} éléments</span></div>
          {data.items.length === 0 ? <Empty icon="🗂">Aucun contenu ne correspond.</Empty> : (
            <div className="card" style={{ overflowX: 'auto' }}>
              <table className="table">
                <thead><tr><th>Titre</th><th>Type</th><th>Matière</th><th>Chapitre</th><th>Statut</th><th>Modifié</th></tr></thead>
                <tbody>{data.items.map((i) => (
                  <tr key={`${i.type}-${i.id}`}>
                    <td><Link to={i.link} dir="auto">{i.title}</Link>{i.origin === 'ai_draft' || i.origin === 'ai' ? <span className="badge badge-amber" style={{ marginInlineStart: 4 }}>IA</span> : null}</td>
                    <td>{TYPES[i.type]}</td><td>{i.subject || '—'}</td><td className="muted">{i.chapter || '—'}</td>
                    <td><span className={`badge ${STATUS[i.status]?.[1] || ''}`}>{STATUS[i.status]?.[0] || i.status}</span></td>
                    <td className="muted">{fmtDate(i.updated_at)}</td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          )}
        </>
      )}
    </div>
  )
}
