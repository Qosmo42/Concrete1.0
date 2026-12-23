// v10.2 — fil d’une demande d’aide (utilisé côté utilisateur et côté administration).
import { useEffect, useState } from 'react'
import { ErrorState, Loading } from './States'
import { api } from '../lib/api'

export const STATUS = {
  open: ['En attente', 'badge-amber'],
  answered: ['Répondu', 'badge-green'],
  closed: ['Clôturée', 'badge'],
}

export function StatusBadge({ status }) {
  const [label, cls] = STATUS[status] || [status, 'badge']
  return <span className={`badge ${cls}`}>{label}</span>
}

const when = (iso) => new Date(iso).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

export default function SupportThread({ id, staff = false, onChanged }) {
  const [ticket, setTicket] = useState(null)
  const [error, setError] = useState(null)
  const [body, setBody] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState(null)

  useEffect(() => {
    let live = true
    setTicket(null); setError(null)
    api.get(`/api/support/tickets/${id}`).then((d) => live && setTicket(d.ticket)).catch((e) => live && setError(e))
    return () => { live = false }
  }, [id])

  const run = async (p) => {
    setBusy(true); setMsg(null)
    try { const d = await p; setTicket(d.ticket); onChanged?.(); return true } catch (e) { setMsg(e.message); return false } finally { setBusy(false) }
  }
  const send = async (e) => {
    e.preventDefault()
    if (await run(api.post(`/api/support/tickets/${id}/reply`, { body }))) setBody('')
  }

  if (error) return <ErrorState error={error} />
  if (!ticket) return <Loading />
  return (
    <div className="stack support-thread">
      <header className="row" style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <div>
          <span className="eyebrow">{ticket.category_label}{staff && ticket.user ? ` · ${ticket.user.name}` : ''}</span>
          <h2 style={{ margin: '.15rem 0 0' }}>{ticket.subject}</h2>
        </div>
        <StatusBadge status={ticket.status} />
      </header>
      <ol className="support-msgs">
        {ticket.messages.map((m) => (
          <li key={m.id} className={`support-msg ${m.staff ? 'is-staff' : ''}`}>
            <div className="support-meta"><strong>{m.staff ? `🛟 ${m.by} · Administration` : m.by}</strong><span className="faint">{when(m.created_at)}</span></div>
            <p dir="auto">{m.body}</p>
          </li>
        ))}
      </ol>
      {ticket.status !== 'closed' ? (
        <form className="stack" onSubmit={send}>
          <label className="field">{staff ? 'Votre réponse' : 'Ajouter un message'}
            <textarea className="textarea" rows={3} dir="auto" value={body} onChange={(e) => setBody(e.target.value)} maxLength={4000} required />
          </label>
          <div className="row" style={{ justifyContent: 'space-between' }}>
            <button type="button" className="btn btn-sm btn-ghost" disabled={busy} onClick={() => run(api.post(`/api/support/tickets/${id}/status`, { status: 'closed' }))}>
              ✓ {staff ? 'Clôturer la demande' : 'Mon problème est réglé'}
            </button>
            <button className="btn btn-primary" disabled={busy || !body.trim()}>{staff ? 'Envoyer la réponse' : 'Envoyer'}</button>
          </div>
        </form>
      ) : (
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <span className="faint">Demande clôturée.</span>
          <button className="btn btn-sm" disabled={busy} onClick={() => run(api.post(`/api/support/tickets/${id}/status`, { status: 'open' }))}>Rouvrir</button>
        </div>
      )}
      {msg && <div className="alert alert-error">{msg}</div>}
    </div>
  )
}
