// v13: rôles & permissions (matrice), droits par compte, suspension temporaire, activité, export CSV.
// Le serveur vérifie chaque permission à chaque requête ; cette page ne fait que les afficher/modifier.
import { useEffect, useState } from 'react'
import { api } from '../../../lib/api'
import { useAuth } from '../../../lib/auth'
import { useFetch } from '../../../lib/useFetch'
import ConfirmDialog from '../../../components/ConfirmDialog'
import { ErrorState, Loading } from '../../../components/States'
import { fmtDate } from './Overview'

export default function Roles() {
  const matrix = useFetch('/api/admin/permissions')
  const { can } = useAuth()
  const [q, setQ] = useState('')
  const [dq, setDq] = useState('')
  const [sel, setSel] = useState(null)
  useEffect(() => { const t = setTimeout(() => setDq(q), 250); return () => clearTimeout(t) }, [q])
  const users = useFetch(`/api/admin/users?${new URLSearchParams({ ...(dq && { q: dq }), page: 1 })}`)
  if (matrix.error) return <ErrorState error={matrix.error} />
  if (!matrix.data) return <Loading />
  const { roles, permissions } = matrix.data
  return (
    <div className="stack">
      <header className="row" style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
        <div><h1 style={{ margin: 0 }}>Rôles & permissions</h1><p className="muted" style={{ margin: '.2rem 0 0' }}>6 rôles : Super administrateur, Administrateur, Professeur, Élève, Éditeur de contenu, Modérateur. Ajustez les droits compte par compte si besoin.</p></div>
        {can('users.manage') && <a className="btn btn-sm" href="/api/admin/users/export.csv" download>⬇ Exporter les comptes (CSV)</a>}
      </header>
      <section className="card" style={{ overflowX: 'auto' }}>
        <table className="table v13-matrix">
          <thead><tr><th>Permission</th>{roles.map((r) => <th key={r.id}>{r.label}</th>)}</tr></thead>
          <tbody>{permissions.map((p) => (
            <tr key={p.id}><td title={p.id}>{p.label}{p.grantable && <span className="muted" title="Ajustable compte par compte"> ⚙</span>}</td>
              {roles.map((r) => <td key={r.id}>{r.permissions.includes(p.id) ? '✓' : ''}</td>)}</tr>
          ))}</tbody>
        </table>
        <p className="muted" style={{ fontSize: '.8rem' }}>⚙ = permission ajustable compte par compte (accorder ou retirer). Le super administrateur garde toujours tous les droits.</p>
      </section>
      <div className="v13-two">
        <section className="card stack">
          <input className="input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Chercher un compte (nom, identifiant, email)…" />
          {users.data && <ul className="v13-list">{users.data.users.map((u) => (
            <li key={u.id}><button className="pdf-hit" onClick={() => setSel(u.id)}><strong>{u.full_name || u.username}</strong> <span className="badge">{u.role_label}</span> {u.suspended_until && <span className="badge badge-amber">suspendu</span>}</button></li>
          ))}</ul>}
        </section>
        {sel ? <UserRights key={sel} id={sel} permissions={permissions} onChanged={users.reload} /> : <section className="card"><p className="muted">Choisissez un compte pour voir ses droits effectifs, son activité et le suspendre si nécessaire.</p></section>}
      </div>
    </div>
  )
}

function UserRights({ id, permissions, onChanged }) {
  const { can } = useAuth()
  const act = useFetch(`/api/admin/users/${id}/activity`)
  const [over, setOver] = useState(null)
  const [msg, setMsg] = useState(null)
  const [susp, setSusp] = useState({ days: 7, reason: '' })
  const [confirm, setConfirm] = useState(false)
  useEffect(() => { if (act.data) setOver(act.data.user.perm_overrides || { grant: [], revoke: [] }) }, [act.data])
  if (act.error) return <ErrorState error={act.error} />
  if (!act.data || !over) return <Loading />
  const u = act.data.user
  const eff = new Set(act.data.permissions)
  const grantable = permissions.filter((p) => p.grantable)
  const cycle = (pid) => {
    const g = new Set(over.grant || []), r = new Set(over.revoke || [])
    if (g.has(pid)) { g.delete(pid); r.add(pid) } else if (r.has(pid)) { r.delete(pid) } else { g.add(pid) }
    setOver({ grant: [...g], revoke: [...r] })
  }
  const save = async () => {
    setMsg(null)
    try { await api.put(`/api/admin/users/${id}/permissions`, over); setMsg({ ok: true, text: 'Droits enregistrés.' }); act.reload() } catch (e) { setMsg({ text: e.message }) }
  }
  const lift = async () => { try { await api.del(`/api/admin/users/${id}/suspend`); act.reload(); onChanged() } catch (e) { setMsg({ text: e.message }) } }
  return (
    <section className="card stack">
      <div className="row" style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
        <h2 style={{ margin: 0, fontSize: '1.1rem' }}>{u.full_name || u.username} <span className="badge">{u.role_label}</span></h2>
        <span className="muted" style={{ fontSize: '.8rem' }}>Dernière connexion : {fmtDate(u.last_login_at)}</span>
      </div>
      <div className="v13-kpis">
        <div className="card v13-kpi"><strong>{act.data.lessons_done}</strong><span>leçons terminées</span></div>
        <div className="card v13-kpi"><strong>{act.data.quiz_count}</strong><span>QCM{act.data.quiz_average != null ? ` · ${act.data.quiz_average} %` : ''}</span></div>
        <div className="card v13-kpi"><strong>{act.data.exams.length}</strong><span>examens</span></div>
        <div className="card v13-kpi"><strong>{act.data.ai_requests}</strong><span>requêtes IA</span></div>
      </div>
      {u.suspended_until && new Date(u.suspended_until) > new Date() ? (
        <div className="alert alert-warn row" style={{ justifyContent: 'space-between' }}>
          <span>Suspendu jusqu’au {fmtDate(u.suspended_until)} — {u.suspension_reason}</span>
          {can('users.manage') && <button className="btn btn-sm" onClick={lift}>Lever la suspension</button>}
        </div>
      ) : can('users.manage') && u.role !== 'super_admin' && (
        <details className="card"><summary>Suspendre temporairement</summary>
          <div className="row" style={{ gap: '.5rem', flexWrap: 'wrap', marginTop: '.5rem' }}>
            <label className="field">Durée (jours)<input className="input" type="number" min={0.1} max={365} step={0.5} value={susp.days} onChange={(e) => setSusp({ ...susp, days: e.target.value })} /></label>
            <label className="field" style={{ flex: 1 }}>Raison<input className="input" value={susp.reason} onChange={(e) => setSusp({ ...susp, reason: e.target.value })} /></label>
          </div>
          <button className="btn btn-sm" disabled={susp.reason.trim().length < 3} onClick={() => setConfirm(true)}>Suspendre</button>
        </details>
      )}
      {can('users.manage') && u.role !== 'super_admin' && (
        <>
          <h3 style={{ margin: 0, fontSize: '1rem' }}>Droits ajustables (cliquer : accorder → retirer → par défaut)</h3>
          <ul className="v13-list">{grantable.map((p) => {
            const g = over.grant?.includes(p.id), r = over.revoke?.includes(p.id)
            return (
              <li key={p.id}><span>{p.label}</span>
                <button className={`btn btn-sm ${g ? 'btn-primary' : r ? '' : 'btn-ghost'}`} onClick={() => cycle(p.id)}>
                  {g ? '+ accordée' : r ? '− retirée' : eff.has(p.id) ? '✓ (rôle)' : '— (rôle)'}
                </button></li>
            )
          })}</ul>
          <button className="btn btn-primary btn-sm" onClick={save}>Enregistrer les droits</button>
        </>
      )}
      {msg && <div className={`alert ${msg.ok ? 'alert-ok' : 'alert-error'}`}>{msg.text}</div>}
      <details><summary>Permissions effectives ({eff.size})</summary><p className="muted" style={{ fontSize: '.85rem' }}>{[...eff].join(', ')}</p></details>
      {act.data.events.length > 0 && <details><summary>Dernières actions d’étude</summary><ul className="v13-list">{act.data.events.map((e, i) => <li key={i}><span>{e.kind}</span><span className="muted">{fmtDate(e.created_at)}</span></li>)}</ul></details>}
      {confirm && <ConfirmDialog danger title="Suspendre ce compte ?" confirmLabel="Suspendre"
        message={`Le compte sera déconnecté partout et ne pourra plus se connecter pendant ${susp.days} jour(s).`}
        onCancel={() => setConfirm(false)}
        onConfirm={async () => { await api.post(`/api/admin/users/${id}/suspend`, susp); setConfirm(false); act.reload(); onChanged() }} />}
    </section>
  )
}
