// Live classroom side panel, shown inside the call when the call is a class taught live.
// Teacher: waiting room (admit / refuse / admit all), participants, hands, mute, remove, settings,
// end for everybody. Student: raise hand, chat and questions. Everything goes through the server,
// which checks the role on every request; this panel only shows what the server sends.
import { useEffect, useRef, useState } from 'react'
import { api } from '../lib/api'
import { playTone } from '../lib/sounds'

const SETTINGS = [
  ['waiting_room', '🚪 Salle d’attente'], ['locked', '🔒 Verrouiller la classe'], ['students_mic', '🎤 Micros des élèves autorisés'],
  ['students_cam', '🎥 Caméras des élèves autorisées'], ['chat', '💬 Chat ouvert'], ['start_muted', '🔇 Élèves muets en entrant'],
]
const time = (iso) => (iso ? new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '')

export default function LiveClassPanel({ sessionId, onSession, onEnded, onClose }) {
  const [s, setS] = useState(null)
  const [tab, setTab] = useState('people')
  const [text, setText] = useState('')
  const [question, setQuestion] = useState(false)
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)
  const chatEnd = useRef(null)
  const prev = useRef({ waiting: 0, hands: 0 })
  const cb = useRef({ onSession, onEnded })
  cb.current = { onSession, onEnded }

  useEffect(() => {
    let es = null; let stop = false
    const apply = (next) => {
      setS(next); cb.current.onSession?.(next)
      if (next.status === 'ended') cb.current.onEnded?.(next)
      if (next.role === 'teacher') {
        if ((next.waiting || 0) > prev.current.waiting || (next.hands || 0) > prev.current.hands) playTone('pop')
        prev.current = { waiting: next.waiting || 0, hands: next.hands || 0 }
      }
    }
    api.get(`/api/live-sessions/${sessionId}`).then((d) => !stop && apply(d.session)).catch((e) => setError(e.message))
    es = new EventSource(`/api/live-sessions/${sessionId}/stream`, { withCredentials: true })
    es.onmessage = (e) => {
      const m = JSON.parse(e.data)
      if (m.type === 'session') apply(m.session)
      if (m.type === 'gone') es.close()
    }
    return () => { stop = true; es?.close() }
  }, [sessionId])
  useEffect(() => { if (tab === 'chat') chatEnd.current?.scrollIntoView({ block: 'end' }) }, [tab, s?.messages?.length])

  const act = async (path, body, method = 'post') => {
    setBusy(true); setError(null)
    try { const r = await api[method](`/api/live-sessions/${sessionId}${path}`, body); if (r?.session) { setS(r.session); cb.current.onSession?.(r.session) } return r } catch (e) { setError(e.message) } finally { setBusy(false) }
    return null
  }
  const send = async (e) => {
    e.preventDefault()
    if (!text.trim()) return
    const r = await act('/messages', { body: text, question })
    if (r) { setText(''); setQuestion(false) }
  }

  if (!s) return <aside className="live-panel"><div className="spinner" />{error && <p className="alert alert-error">{error}</p>}</aside>
  const teacher = s.role === 'teacher'
  const people = s.people || []
  const waiting = people.filter((p) => p.status === 'waiting')
  const inClass = people.filter((p) => p.status === 'admitted' || p.status === 'teacher')
  const questions = (s.messages || []).filter((m) => m.question && !m.answered)

  return (
    <aside className="live-panel" aria-label="Classe en direct">
      <header className="live-panel-head">
        <span className="live-dot" aria-hidden="true" />
        <strong title={s.title}>{s.title}</strong>
        <button className="btn btn-ghost btn-sm" onClick={onClose} aria-label="Masquer le panneau de la classe">✕</button>
      </header>
      <div className="live-tabs" role="tablist">
        <button role="tab" aria-selected={tab === 'people'} className={tab === 'people' ? 'on' : ''} onClick={() => setTab('people')}>
          👥 {inClass.length}{teacher && waiting.length ? <b className="live-badge">{waiting.length}</b> : null}</button>
        <button role="tab" aria-selected={tab === 'chat'} className={tab === 'chat' ? 'on' : ''} onClick={() => setTab('chat')}>
          💬 Chat{questions.length ? <b className="live-badge">{questions.length}</b> : null}</button>
        {teacher && <button role="tab" aria-selected={tab === 'settings'} className={tab === 'settings' ? 'on' : ''} onClick={() => setTab('settings')}>⚙ Réglages</button>}
      </div>
      {error && <p className="alert alert-error live-error" onClick={() => setError(null)}>{error}</p>}

      {!teacher && (
        <div className="live-me">
          <button className={`btn btn-sm ${s.me.hand ? 'btn-primary' : ''}`} disabled={busy} onClick={() => act('/hand', { up: !s.me.hand })} aria-pressed={s.me.hand}>
            ✋ {s.me.hand ? 'Baisser la main' : 'Lever la main'}</button>
          {!s.settings.students_mic && <small className="faint">🔇 Micros coupés par le professeur</small>}
        </div>
      )}

      {tab === 'people' && (
        <div className="live-body">
          {teacher && waiting.length > 0 && (
            <section className="live-waiting">
              <div className="row" style={{ justifyContent: 'space-between' }}>
                <strong>🚪 En attente ({waiting.length})</strong>
                <button className="btn btn-sm btn-primary" disabled={busy} onClick={() => act('/admit', { all: true })}>Tout admettre</button>
              </div>
              {waiting.map((p) => (
                <div key={p.id} className="live-person">
                  <span>{p.name}<small className="faint"> · {time(p.requested_at)}</small></span>
                  <button className="btn btn-sm" disabled={busy} onClick={() => act('/admit', { user_ids: [p.id] })}>Admettre</button>
                  <button className="btn btn-sm btn-ghost" disabled={busy} onClick={() => act('/admit', { user_ids: [p.id], refuse: true })} aria-label={`Refuser ${p.name}`}>✕</button>
                </div>
              ))}
            </section>
          )}
          {teacher && (
            <div className="live-actions">
              <button className="btn btn-sm" disabled={busy} onClick={() => act('/mute', { all: true })}>🔇 Couper tous les micros</button>
              {s.hands > 0 && <button className="btn btn-sm" disabled={busy} onClick={() => act('/hand', { all: true })}>✋ Baisser toutes les mains</button>}
            </div>
          )}
          <ul className="live-people">
            {inClass.map((p) => (
              <li key={p.id} className="live-person">
                <span className={`live-online ${p.online ? 'on' : ''}`} title={p.online ? 'Dans l’appel' : 'Pas encore dans l’appel'} />
                <span className="live-name">{p.hand && '✋ '}{p.name}{p.status === 'teacher' ? <small className="faint"> · professeur</small> : null}{p.id === s.me.id ? <small className="faint"> (vous)</small> : null}</span>
                {teacher && p.status !== 'teacher' && <>
                  {p.hand && <button className="btn btn-sm btn-ghost" onClick={() => act('/hand', { user_id: p.id })} aria-label={`Baisser la main de ${p.name}`}>⬇</button>}
                  {p.online && <button className="btn btn-sm btn-ghost" onClick={() => act('/mute', { user_id: p.id })} aria-label={`Couper le micro de ${p.name}`}>🔇</button>}
                  <button className="btn btn-sm btn-ghost" onClick={() => window.confirm(`Retirer ${p.name} de la classe en direct ? Il ne pourra pas revenir pendant cette session.`) && act('/remove', { user_id: p.id })} aria-label={`Retirer ${p.name}`}>🚫</button>
                </>}
              </li>
            ))}
          </ul>
        </div>
      )}

      {tab === 'chat' && (
        <div className="live-body live-chat">
          {teacher && questions.length > 0 && <p className="faint" style={{ margin: 0 }}>❓ {questions.length} question(s) sans réponse</p>}
          <ol className="live-messages">
            {(s.messages || []).map((m) => (
              <li key={m.id} className={`${m.question ? 'q' : ''} ${m.answered ? 'done' : ''}`}>
                <small><strong>{m.name}</strong> · {time(m.at)}{m.question ? (m.answered ? ' · ✅ répondu' : ' · ❓ question') : ''}</small>
                <p>{m.body}</p>
                {teacher && m.question && <button className="btn btn-ghost btn-sm" onClick={() => act(`/messages/${m.id}`, { answered: !m.answered }, 'patch')}>{m.answered ? 'Rouvrir' : '✅ Répondu'}</button>}
                {(teacher || m.user_id === s.me.id) && <button className="btn btn-ghost btn-sm" onClick={() => act(`/messages/${m.id}`, { delete: true }, 'patch')} aria-label="Supprimer le message">🗑</button>}
              </li>
            ))}
            <li ref={chatEnd} aria-hidden="true" className="end" />
          </ol>
          {s.settings.chat || teacher ? (
            <form className="live-send" onSubmit={send}>
              <input className="input" value={text} maxLength={1000} onChange={(e) => setText(e.target.value)} placeholder={question ? 'Votre question au professeur…' : 'Message à la classe…'} aria-label="Message" />
              {!teacher && <label className="row faint" style={{ fontSize: '.8rem' }}><input type="checkbox" checked={question} onChange={(e) => setQuestion(e.target.checked)} />Question</label>}
              <button className="btn btn-sm btn-primary" disabled={busy || !text.trim()}>Envoyer</button>
            </form>
          ) : <p className="faint">Le professeur a fermé le chat.</p>}
        </div>
      )}

      {tab === 'settings' && teacher && (
        <div className="live-body">
          {SETTINGS.map(([k, label]) => (
            <label key={k} className="row live-setting"><input type="checkbox" checked={!!s.settings[k]} disabled={busy} onChange={(e) => act('', { settings: { [k]: e.target.checked } }, 'patch')} />{label}</label>
          ))}
          <p className="faint" style={{ fontSize: '.78rem' }}>Les appels passent directement entre les appareils : « couper le micro » est appliqué par l’application de l’élève. Retirer un élève, la salle d’attente et le verrouillage sont contrôlés par le serveur.</p>
          <button className="btn btn-danger-solid btn-sm" disabled={busy} onClick={() => window.confirm('Terminer la classe en direct pour tout le monde ?') && act('/end')}>⏹ Terminer pour tous</button>
        </div>
      )}
    </aside>
  )
}
