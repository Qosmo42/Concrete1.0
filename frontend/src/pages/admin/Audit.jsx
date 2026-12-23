import { useEffect, useState } from 'react'
import { Empty, ErrorState, Loading } from '../../components/States'
import { useFetch } from '../../lib/useFetch'
import { actionLabel } from './Users'

const GROUPS = [['', 'Toutes les actions'], ['user.', 'Comptes (admin)'], ['account.', 'Comptes (utilisateur)'], ['content.', 'Vérification / publication'],
  ['lesson.', 'Leçons'], ['document.', 'Documents'], ['chapter.', 'Chapitres'], ['term.', 'Dictionnaire'], ['ai.', 'Configuration IA']]

export default function Audit() {
  const [f, setF] = useState({ q: '', action: '', page: 1 })
  const [q, setQ] = useState('')
  useEffect(() => { const id = setTimeout(() => setQ(f.q), 250); return () => clearTimeout(id) }, [f.q])
  const qs = new URLSearchParams({ ...(q && { q }), ...(f.action && { action: f.action }), page: f.page })
  const { data, error, loading, reload } = useFetch(`/api/admin/audit?${qs}`)
  const pages = data ? Math.max(1, Math.ceil(data.total / 50)) : 1
  return (
    <div className="stack" style={{ gap: '1.25rem' }}>
      <header className="page-head">
        <h1>Journal d’audit</h1>
        <p className="muted" style={{ margin: 0 }}>Chaque action sensible est enregistrée : qui, quoi, sur quoi, quand et depuis quelle adresse IP. Le journal ne peut pas être modifié depuis l’interface.</p>
      </header>
      <div className="users-toolbar">
        <input className="input" placeholder="Rechercher un auteur ou une cible…" value={f.q} onChange={(e) => setF({ ...f, q: e.target.value, page: 1 })} aria-label="Rechercher" />
        <select className="select" value={f.action} onChange={(e) => setF({ ...f, action: e.target.value, page: 1 })} aria-label="Type d’action">
          {GROUPS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
      </div>
      {loading && !data ? <Loading /> : error ? <ErrorState error={error} onRetry={reload} /> : !data.entries.length ? <Empty icon="📜">Aucune entrée.</Empty> : (
        <div className="card table-wrap">
          <table className="table">
            <thead><tr><th>Date</th><th>Auteur</th><th>Action</th><th>Cible</th><th>Détails</th><th>IP</th></tr></thead>
            <tbody>
              {data.entries.map((e) => (
                <tr key={e.id}>
                  <td className="faint">{new Date(e.created_at).toLocaleString()}</td>
                  <td>{e.actor}</td>
                  <td>{actionLabel(e.action)}</td>
                  <td>{e.target || '—'}</td>
                  <td className="faint" style={{ maxWidth: 280, overflowWrap: 'anywhere' }}>{e.details}</td>
                  <td className="faint">{e.ip}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {pages > 1 && (
            <div className="pager">
              <button className="btn btn-sm" disabled={f.page <= 1} onClick={() => setF({ ...f, page: f.page - 1 })}>←</button>
              <span className="faint">{f.page} / {pages}</span>
              <button className="btn btn-sm" disabled={f.page >= pages} onClick={() => setF({ ...f, page: f.page + 1 })}>→</button>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
