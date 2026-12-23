// Admin: Ilmova Points. See students' balances and correct points (mistake, cheating, a reward
// for a school event). Every adjustment needs a reason, is bounded, audited and notified to the student.
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../../lib/api'
import '../points.css'

export default function AdminPoints() {
  const [q, setQ] = useState('')
  const [data, setData] = useState(null)
  const [error, setError] = useState(null)
  const [form, setForm] = useState(null)
  const [msg, setMsg] = useState(null)
  const load = (query = q) => api.get(`/api/admin/points${query ? `?q=${encodeURIComponent(query)}` : ''}`).then(setData).catch((e) => setError(e.message))
  useEffect(() => { load('') }, [])

  const submit = async (e) => {
    e.preventDefault(); setMsg(null)
    try {
      const r = await api.post('/api/admin/points/adjust', { user_id: form.user.id, amount: Number(form.amount), reason: form.reason })
      setMsg({ type: 'ok', text: `${form.user.name} : nouveau solde ${r.balance} points.` }); setForm(null); load()
    } catch (err) { setMsg({ type: 'error', text: err.message }) }
  }

  return (
    <div className="stack">
      <header>
        <h1 style={{ margin: 0 }}>⭐ Ilmova Points</h1>
        <p className="muted" style={{ margin: '.25rem 0 0' }}>Les points se gagnent automatiquement (vérifiés par le serveur). Ici, vous pouvez corriger une erreur ou annuler des points obtenus par triche. Chaque correction est enregistrée dans le journal d’audit et l’élève est prévenu.</p>
      </header>
      {error && <div className="alert alert-error">{error}</div>}
      {msg && <div className={`alert alert-${msg.type}`} role="status">{msg.text}</div>}
      <form className="row" onSubmit={(e) => { e.preventDefault(); load() }} style={{ gap: '.4rem' }}>
        <input className="input" type="search" placeholder="Rechercher un élève…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Rechercher un élève" style={{ maxWidth: 320 }} />
        <button className="btn btn-sm">Rechercher</button>
        <Link className="btn btn-sm btn-ghost" to="/app/points">Voir les classements</Link>
      </form>

      {form && (
        <form className="card stack" onSubmit={submit} style={{ maxWidth: 560 }}>
          <strong>Corriger les points de {form.user.name} (solde : {form.user.balance})</strong>
          <div className="form-grid">
            <label className="field">Points (négatif pour retirer)<input className="input" type="number" min={-5000} max={5000} required value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} /></label>
            <label className="field">Raison (visible par l’élève)<input className="input" required minLength={5} maxLength={200} value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} placeholder="Ex. : points retirés, réponses copiées" /></label>
          </div>
          <div className="row"><button className="btn btn-primary btn-sm">Enregistrer</button><button type="button" className="btn btn-ghost btn-sm" onClick={() => setForm(null)}>Annuler</button></div>
        </form>
      )}

      {!data && !error && <span className="spinner" />}
      {data && (
        <div className="card" style={{ overflowX: 'auto', padding: 0 }}>
          <table className="table">
            <thead><tr><th>Élève</th><th>Solde</th><th>Gagnés</th><th>Badges</th><th>Classement</th><th /></tr></thead>
            <tbody>
              {data.users.length === 0 && <tr><td colSpan={6} className="faint">Aucun élève trouvé.</td></tr>}
              {data.users.map((u) => (
                <tr key={u.id}>
                  <td><Link to={`/app/u/${u.username}`}>{u.name}</Link> <small className="faint">@{u.username}</small></td>
                  <td>{u.balance}</td><td>{u.earned}</td><td>{u.badges}</td>
                  <td>{u.hidden ? <span className="badge">masqué</span> : 'visible'}</td>
                  <td><button className="btn btn-sm" onClick={() => { setMsg(null); setForm({ user: u, amount: '', reason: '' }) }}>Corriger</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {data?.adjustments?.length > 0 && (
        <section className="stack" style={{ gap: '.4rem' }}>
          <h2 style={{ margin: 0, fontSize: '1.05rem' }}>Dernières corrections</h2>
          <ul className="pt-history card">{data.adjustments.map((h) => (
            <li key={h.id}><span className={h.amount > 0 ? 'pt-plus' : 'pt-minus'}>{h.amount > 0 ? '+' : ''}{h.amount}</span>
              <span><strong>@{h.user}</strong> <small className="faint">· {h.ref}</small></span>
              <small className="faint">{new Date(h.at).toLocaleString('fr-FR')}</small></li>
          ))}</ul>
        </section>
      )}
    </div>
  )
}
