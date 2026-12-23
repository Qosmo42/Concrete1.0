// Incoming-call screen: rings (sound + vibration) until answered, declined or timed out.
// Appears on any page of the app, because the app layout mounts it once.
import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from '../lib/api'
import { onLive } from '../lib/live'
import { playTone, soundSettings } from '../lib/sounds'
import { showNotification } from '../lib/notify'
import Icon from './Icon'

export default function IncomingCall({ user, current, onAnswer }) {
  const [calls, setCalls] = useState([])
  const handled = useRef(new Set())

  const refresh = useCallback(() => {
    if (!user) return
    api.get('/api/calls/incoming').then((d) => setCalls(d.calls.filter((c) => !handled.current.has(c.call_id)))).catch(() => {})
  }, [user])

  useEffect(() => {
    if (!user) { setCalls([]); return undefined }
    refresh()
    return onLive((e) => { if (e.type === 'ring' || (e.type === 'call' && e.room_id)) refresh() })
  }, [user, refresh])

  const ringing = calls.filter((c) => c.room_id !== current?.roomId)
  const top = ringing[0]

  // ring: tone every 2.6 s + vibration, page title blinks; stops at the ring limit
  useEffect(() => {
    if (!top) return undefined
    const s = soundSettings()
    const tone = top.kind === 'video' ? s.video : s.call
    const ring = () => { playTone(tone); try { if (navigator.userActivation?.hasBeenActive) navigator.vibrate?.([400, 200, 400]) } catch { /* not supported */ } }
    ring()
    const timer = setInterval(ring, 2600)
    const left = Math.max(5, top.ring_seconds - (Date.now() - new Date(top.started_at).getTime()) / 1000)
    const stop = setTimeout(() => { handled.current.add(top.call_id); setCalls((x) => x.filter((c) => c.call_id !== top.call_id)) }, left * 1000)
    const old = document.title
    const blink = setInterval(() => { document.title = document.title === old ? `📞 ${top.caller?.name || 'Appel'}…` : old }, 1000)
    if (document.hidden) showNotification(`${top.kind === 'video' ? '🎥' : '📞'} ${top.caller?.name || ''} vous appelle`, top.room_title || 'Appel entrant', `/app/messages/${top.room_id}?appel=1`)
    return () => { clearInterval(timer); clearTimeout(stop); clearInterval(blink); document.title = old; try { if (navigator.userActivation?.hasBeenActive) navigator.vibrate?.(0) } catch { /* ignore */ } }
  }, [top])

  if (!top) return null
  const drop = () => { handled.current.add(top.call_id); setCalls((x) => x.filter((c) => c.call_id !== top.call_id)) }
  const decline = () => { drop(); api.post(`/api/calls/${top.call_id}/decline`).catch(() => {}) }
  const answer = (kind) => { drop(); onAnswer(top, kind) }
  const name = top.caller?.name || 'Quelqu’un'
  return (
    <div className="incoming-call" role="alertdialog" aria-modal="true" aria-label={`Appel entrant de ${name}`}>
      <div className="incoming-card">
        <div className="incoming-avatar">
          {top.caller?.photo_url ? <img src={top.caller.photo_url} alt="" /> : <span>{name.slice(0, 1).toUpperCase()}</span>}
        </div>
        <p className="incoming-kind"><Icon name={top.kind === 'video' ? 'video' : 'phone'} size={17} />{top.kind === 'video' ? 'Appel vidéo entrant' : 'Appel audio entrant'}</p>
        <h2>{name}</h2>
        {top.room_title && <p className="faint">{top.room_title}</p>}
        {current && <p className="incoming-busy">Vous êtes déjà en appel : répondre mettra fin à l’appel en cours.</p>}
        <div className="incoming-actions">
          <button className="incoming-btn decline" onClick={decline} aria-label="Refuser"><span><Icon name="hangup" size={30} strokeWidth={1.6} /></span>Refuser</button>
          <button className="incoming-btn accept" onClick={() => answer('audio')} aria-label="Répondre en audio"><span><Icon name="phone" size={26} /></span>Audio</button>
          {top.kind === 'video' && <button className="incoming-btn accept video" onClick={() => answer('video')} aria-label="Répondre en vidéo"><span><Icon name="video" size={28} /></span>Vidéo</button>}
        </div>
      </div>
    </div>
  )
}
