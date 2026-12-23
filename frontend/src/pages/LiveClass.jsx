// One live class session: before (scheduled), the waiting room, entering the class call, and the
// attendance report afterwards. The class itself happens in the call panel (video, board, panel).
import { useEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { api } from '../lib/api'
import { useCall } from '../lib/call'
import './classes.css'

const when = (iso) => (iso ? new Date(iso).toLocaleString([], { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }) : '')
const hm = (iso) => (iso ? new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '—')
const STATUS = { présent: 'ok', retard: 'warn', absent: 'bad', retiré: 'bad' }

export function LiveReport({ sessionId }) {
  const [data, setData] = useState(null)
  const [error, setError] = useState(null)
  useEffect(() => { api.get(`/api/live-sessions/${sessionId}/report`).then(setData).catch((e) => setError(e.message)) }, [sessionId])
  if (error) return <div className="alert alert-error">{error}</div>
  if (!data) return <div className="spinner" />
  const { summary } = data
  return (
    <section className="card stack">
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <strong>📋 Présence</strong>
        <a className="btn btn-sm" href={`/api/live-sessions/${sessionId}/report?format=csv`} download>⬇ Exporter (CSV / Excel)</a>
      </div>
      <p className="muted" style={{ margin: 0 }}>{summary.present} présent(s) sur {summary.total} · {summary.late} en retard · {summary.absent} absent(s). Calculé d’après la présence dans l’appel (retard : arrivé plus de 5 min après le début).</p>
      <div className="table-wrap">
        <table className="live-report">
          <thead><tr><th>Élève</th><th>Statut</th><th>Minutes</th><th>Arrivée</th><th>Départ</th><th>✋</th><th>💬</th></tr></thead>
          <tbody>
            {data.rows.map((r) => (
              <tr key={r.id}><td>{r.name}</td><td><span className={`live-st ${STATUS[r.status]}`}>{r.status}</span></td><td>{r.minutes}</td>
                <td>{hm(r.first)}</td><td>{hm(r.last)}</td><td>{r.hands}</td><td>{r.messages}</td></tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}

export default function LiveClass() {
  const { id, sid } = useParams()
  const [s, setS] = useState(null)
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)
  const callCtx = useCall()
  const entered = useRef(false)

  useEffect(() => {
    let stop = false
    api.get(`/api/live-sessions/${sid}`).then((d) => !stop && setS(d.session)).catch((e) => setError(e.message))
    const es = new EventSource(`/api/live-sessions/${sid}/stream`, { withCredentials: true })
    es.onmessage = (e) => { const m = JSON.parse(e.data); if (m.type === 'session') setS(m.session); if (m.type === 'gone') es.close() }
    return () => { stop = true; es.close() }
  }, [sid])

  const href = `/app/classes/${id}/direct/${sid}`
  const enter = () => { if (s?.room_id) callCtx.start(s.room_id, s.title, href, 'video') }
  // a student admitted from the waiting room goes in by themself (once)
  useEffect(() => {
    if (s?.status === 'live' && s.role === 'student' && s.me.status === 'admitted' && !entered.current) { entered.current = true; enter() }
  }, [s?.status, s?.me?.status]) // eslint-disable-line react-hooks/exhaustive-deps

  const act = async (path, body) => {
    setBusy(true); setError(null)
    try { const r = await api.post(`/api/live-sessions/${sid}${path}`, body); if (r.session) setS(r.session); return r } catch (e) { setError(e.message) } finally { setBusy(false) }
    return null
  }

  if (error && !s) return <div className="alert alert-error">{error}</div>
  if (!s) return <div className="spinner" />
  const teacher = s.role === 'teacher'
  const st = s.me.status
  const inCall = callCtx.call?.roomId === s.room_id

  return (
    <div className="stack" style={{ maxWidth: 900 }}>
      <Link to={`/app/classes/${id}`} className="faint">← {s.class_name}</Link>
      <header className="page-head">
        <h1>{s.status === 'live' ? <><span className="live-dot" aria-hidden="true" /> </> : s.status === 'scheduled' ? '📅 ' : '✔ '}{s.title}</h1>
        <p className="muted">
          {s.status === 'live' && `En direct depuis ${hm(s.started_at)} · ${s.teacher}`}
          {s.status === 'scheduled' && `Prévue ${when(s.scheduled_at)} · ${s.duration_min} min · ${s.teacher}`}
          {s.status === 'ended' && `Terminée à ${hm(s.ended_at)}`}
          {s.status === 'cancelled' && 'Annulée'}
        </p>
        {s.description && <p>{s.description}</p>}
      </header>
      {error && <div className="alert alert-error">{error}</div>}

      {s.status === 'scheduled' && (
        <div className="card stack">
          {teacher ? <>
            <p style={{ margin: 0 }}>Les élèves ont été prévenus et recevront un rappel 10 minutes avant.</p>
            <div className="row">
              <button className="btn btn-primary" disabled={busy} onClick={async () => { const r = await act('/start'); if (r) enter() }}>🔴 Démarrer maintenant</button>
              <button className="btn btn-ghost" disabled={busy} onClick={() => window.confirm('Annuler cette classe en direct ? Les élèves seront prévenus.') && act('/cancel')}>Annuler la session</button>
            </div>
          </> : <p style={{ margin: 0 }}>Revenez à l’heure prévue : vous recevrez une notification quand le professeur commencera.</p>}
        </div>
      )}

      {s.status === 'live' && (
        <div className="card stack live-door">
          {teacher && <>
            <p style={{ margin: 0 }}>{s.waiting ? `🚪 ${s.waiting} élève(s) en salle d’attente. ` : ''}Admettez les élèves depuis le panneau « Classe » de l’appel.</p>
            <div className="row">
              <button className="btn btn-primary" onClick={enter}>{inCall ? '↗ Revenir à la classe' : '🎥 Entrer dans la classe'}</button>
              <button className="btn btn-ghost" disabled={busy} onClick={() => window.confirm('Terminer la classe en direct pour tout le monde ?') && act('/end')}>⏹ Terminer pour tous</button>
            </div>
          </>}
          {!teacher && (st === null || st === 'refused') && <>
            {st === 'refused' && <p className="alert" style={{ margin: 0 }}>Le professeur n’a pas encore accepté votre demande. Vous pouvez redemander.</p>}
            <p style={{ margin: 0 }}>{s.settings.waiting_room ? 'Demandez à entrer : le professeur vous admettra.' : 'Entrez directement dans la classe.'}</p>
            <div className="row"><button className="btn btn-primary" disabled={busy || s.settings.locked} onClick={() => act('/request')}>{s.settings.waiting_room ? '🚪 Demander à entrer' : '🎥 Entrer'}</button>
              {s.settings.locked && <span className="faint">🔒 Classe verrouillée par le professeur.</span>}</div>
          </>}
          {!teacher && st === 'waiting' && (
            <div className="live-wait-room" role="status"><span className="spinner" /><div><strong>Salle d’attente</strong><p className="muted" style={{ margin: 0 }}>Le professeur va vous admettre. Gardez cette page ouverte.</p></div></div>
          )}
          {!teacher && st === 'admitted' && (
            <div className="row"><span>✅ Vous êtes admis.</span><button className="btn btn-primary" onClick={enter}>{inCall ? '↗ Revenir à la classe' : '🎥 Rejoindre la classe'}</button></div>
          )}
          {!teacher && st === 'removed' && <p className="alert alert-error" style={{ margin: 0 }}>Le professeur vous a retiré de cette session.</p>}
          {s.board_id && (st === 'admitted' || teacher) && <p className="faint" style={{ margin: 0 }}>Appel complet ou connexion faible ? <Link to={`/app/tableaux/${s.board_id}`}>Suivez le tableau en direct</Link> (sans vidéo).</p>}
        </div>
      )}

      {s.status === 'ended' && !teacher && <div className="card"><p style={{ margin: 0 }}>Cette classe en direct est terminée.{s.board_id ? <> Le tableau reste consultable : <Link to={`/app/tableaux/${s.board_id}`}>ouvrir le tableau</Link> (bouton « Copier » pour garder votre version).</> : null}</p></div>}
      {s.status === 'ended' && teacher && s.board_id && <p><Link className="btn btn-sm" to={`/app/tableaux/${s.board_id}`}>🧑‍🏫 Ouvrir le tableau de la séance</Link></p>}
      {teacher && (s.status === 'live' || s.status === 'ended') && <LiveReport key={s.status} sessionId={s.id} />}
    </div>
  )
}
