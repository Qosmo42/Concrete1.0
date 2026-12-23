// Messaging: direct chats (student <-> teacher, classmates) and groups, live without refreshing.
// Text, photos, audio files, voice notes, PDF and Word; reply, edit and delete your messages.
// v9.1: two-pane messenger layout (list + conversation), grouped bubbles with tails, day separators,
// read ticks, long-press menu on touch screens, wallpapers (patterns, gradients or your own image).
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { ChatSettings, EmojiPicker, ForwardDialog, Linkified, SearchPanel, WallpaperLayer, presenceLabel, useEscape } from '../components/chat/ChatExtras'
import { rememberRooms } from '../lib/chatPrefs'
import { api } from '../lib/api'
import { useAuth } from '../lib/auth'
import { onLive } from '../lib/live'
import { disableNotify, enableNotify, notifyEnabled, notifySupported } from '../lib/notify'
import { enablePush, pushSupport } from '../lib/push'
import { useCall } from '../lib/call'
import ConfirmDialog from '../components/ConfirmDialog'
import Icon from '../components/Icon'
import VoicePlayer from '../components/VoicePlayer'
import { holdWakeLock } from '../lib/wakelock'
import { ErrorState, Loading, LoginPrompt } from '../components/States'
import './messages.css'

const ROLE = { student: 'Élève', professor: 'Professeur', admin: 'Administrateur', super_admin: 'Administrateur' }
const MAX_VOICE_SECONDS = 300

const hhmm = (d) => d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })
// Conversation list: time today, "Hier", weekday this week, else a short date (like phone messengers).
function listTime(iso) {
  const d = new Date(iso)
  const now = new Date()
  const days = Math.floor((new Date(now.toDateString()) - new Date(d.toDateString())) / 86400000)
  if (days === 0) return hhmm(d)
  if (days === 1) return 'Hier'
  if (days < 7) return d.toLocaleDateString('fr-FR', { weekday: 'long' })
  return d.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: '2-digit' })
}
function dayLabel(iso) {
  const d = new Date(iso)
  const days = Math.floor((new Date(new Date().toDateString()) - new Date(d.toDateString())) / 86400000)
  if (days === 0) return 'Aujourd’hui'
  if (days === 1) return 'Hier'
  if (days < 7) return d.toLocaleDateString('fr-FR', { weekday: 'long' })
  return d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })
}

function sizeLabel(n) {
  return n > 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} Mo` : `${Math.max(1, Math.round(n / 1024))} Ko`
}

// Stable colour per name for avatars and group sender names (readable in both themes).
const HUES = [172, 200, 262, 330, 24, 140, 220, 290, 45, 190]
const hueOf = (s) => HUES[[...(s || '?')].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7) % HUES.length]

function Avatar({ name, group, photo, size }) {
  return (
    <span className={`msg-avatar ${size ? `msg-avatar-${size}` : ''}`} aria-hidden="true" style={{ '--h': hueOf(name) }}>
      {photo ? <img src={photo} alt="" loading="lazy" /> : group ? <Icon name="users" size={size === 'lg' ? 26 : 20} /> : (name || '?').slice(0, 1).toUpperCase()}
    </span>
  )
}

function Ticks({ read }) {
  return (
    <svg className={`msg-ticks ${read ? 'read' : ''}`} width="17" height="11" viewBox="0 0 17 11" aria-label={read ? 'Lu' : 'Envoyé'} role="img">
      <path d="M1 6l3 3 6-7.5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
      {read && <path d="M7.5 8.6l.9.9 6-7.5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />}
    </svg>
  )
}

// --------------------------------------------------------------------------- new chat / group
function NewChat({ onClose, onOpen }) {
  const [q, setQ] = useState('')
  const [people, setPeople] = useState(null)
  const [group, setGroup] = useState(false)
  const [picked, setPicked] = useState([])
  const [title, setTitle] = useState('')
  const [error, setError] = useState(null)

  useEffect(() => {
    const id = setTimeout(() => {
      api.get(`/api/messages/contacts?q=${encodeURIComponent(q)}`).then((d) => setPeople(d.contacts)).catch(setError)
    }, 200)
    return () => clearTimeout(id)
  }, [q])

  const start = async (userId) => {
    try { onOpen((await api.post('/api/messages/rooms', { user_id: userId })).room) } catch (e) { setError(e) }
  }
  const createGroup = async () => {
    try {
      onOpen((await api.post('/api/messages/rooms', { kind: 'group', title, member_ids: picked.map((p) => p.id) })).room)
    } catch (e) { setError(e) }
  }
  const toggle = (p) => setPicked((cur) => (cur.some((x) => x.id === p.id) ? cur.filter((x) => x.id !== p.id) : [...cur, p]))

  return (
    <div className="modal" role="dialog" aria-modal="true" aria-labelledby="newchat-title">
      <div className="card stack modal-body" style={{ width: 'min(520px, 100%)' }}>
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <h2 id="newchat-title" style={{ margin: 0, fontSize: '1.15rem' }}>{group ? 'Nouveau groupe' : 'Nouvelle conversation'}</h2>
          <button className="btn btn-ghost btn-sm" onClick={onClose} aria-label="Fermer">✕</button>
        </div>
        <div className="tabs" role="tablist">
          <button role="tab" aria-selected={!group} className={`btn btn-sm ${!group ? 'btn-primary' : ''}`} onClick={() => setGroup(false)}>Message privé</button>
          <button role="tab" aria-selected={group} className={`btn btn-sm ${group ? 'btn-primary' : ''}`} onClick={() => setGroup(true)}>Groupe</button>
        </div>
        {group && (
          <label className="field">Nom du groupe
            <input className="input" value={title} maxLength={80} onChange={(e) => setTitle(e.target.value)} placeholder="Ex. Révisions génétique" />
          </label>
        )}
        <input className="input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Rechercher un professeur ou un camarade…" aria-label="Rechercher" autoFocus />
        <p className="faint" style={{ margin: 0, fontSize: '0.85rem' }}>Vous pouvez écrire à vos professeurs et aux élèves de votre classe.</p>
        {error && <div className="alert alert-error">{error.message}</div>}
        <div className="msg-contacts">
          {people === null ? <Loading lines={2} /> : people.length === 0 ? (
            <p className="muted">Personne trouvé. Vérifiez que votre classe est renseignée dans votre profil.</p>
          ) : people.map((p) => (
            group ? (
              <label key={p.id} className="msg-contact">
                <input type="checkbox" checked={picked.some((x) => x.id === p.id)} onChange={() => toggle(p)} />
                <Avatar name={p.name} photo={p.photo_url} /> <span><strong>{p.name}</strong><small>{ROLE[p.role]}{p.class_name ? ` · ${p.class_name}` : ''}</small></span>
              </label>
            ) : (
              <button key={p.id} className="msg-contact" onClick={() => start(p.id)}>
                <Avatar name={p.name} photo={p.photo_url} /> <span><strong>{p.name}</strong><small>{ROLE[p.role]}{p.class_name ? ` · ${p.class_name}` : ''}</small></span>
              </button>
            )
          ))}
        </div>
        {group && (
          <div className="row" style={{ justifyContent: 'space-between' }}>
            <span className="muted">{picked.length} membre(s) choisi(s)</span>
            <button className="btn btn-primary" disabled={!title.trim() || !picked.length} onClick={createGroup}>Créer le groupe</button>
          </div>
        )}
      </div>
    </div>
  )
}

// --------------------------------------------------------------------------- group details
function GroupInfo({ room, me, onClose, onChanged, onLeft }) {
  const [title, setTitle] = useState(room.title)
  const [adding, setAdding] = useState(false)
  const [contacts, setContacts] = useState([])
  const [error, setError] = useState(null)
  const present = new Set(room.members.map((m) => m.id))

  useEffect(() => {
    if (adding) api.get('/api/messages/contacts').then((d) => setContacts(d.contacts.filter((c) => !present.has(c.id)))).catch(setError)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [adding])

  const run = async (fn) => { setError(null); try { await fn(); onChanged() } catch (e) { setError(e) } }
  return (
    <div className="modal" role="dialog" aria-modal="true" aria-labelledby="group-title">
      <div className="card stack modal-body" style={{ width: 'min(520px, 100%)' }}>
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <h2 id="group-title" style={{ margin: 0, fontSize: '1.15rem' }}>Infos du groupe</h2>
          <button className="btn btn-ghost btn-sm" onClick={onClose} aria-label="Fermer">✕</button>
        </div>
        {error && <div className="alert alert-error">{error.message}</div>}
        {room.is_admin && (
          <div className="row">
            <input className="input" style={{ flex: 1 }} value={title} maxLength={80} onChange={(e) => setTitle(e.target.value)} aria-label="Nom du groupe" />
            <button className="btn btn-sm" disabled={!title.trim() || title === room.title} onClick={() => run(() => api.patch(`/api/messages/rooms/${room.id}`, { title }))}>Renommer</button>
          </div>
        )}
        <strong>{room.members.length} membre(s)</strong>
        <div className="msg-contacts">
          {room.members.map((m) => (
            <div key={m.id} className="msg-contact">
              <Avatar name={m.name} photo={m.photo_url} />
              <span style={{ flex: 1 }}><strong>{m.name}{m.id === me.id ? ' (vous)' : ''}</strong><small>{ROLE[m.role]}{m.is_admin ? ' · admin du groupe' : ''}</small></span>
              {room.is_admin && m.id !== me.id && (
                <button className="btn btn-ghost btn-sm" onClick={() => run(() => api.del(`/api/messages/rooms/${room.id}/members/${m.id}`))}>Retirer</button>
              )}
            </div>
          ))}
        </div>
        {room.is_admin && (adding ? (
          <div className="msg-contacts">
            {contacts.length === 0 ? <p className="muted">Personne d’autre à ajouter.</p> : contacts.map((c) => (
              <button key={c.id} className="msg-contact" onClick={() => run(() => api.post(`/api/messages/rooms/${room.id}/members`, { user_ids: [c.id] }))}>
                <Avatar name={c.name} photo={c.photo_url} /> <span><strong>+ {c.name}</strong><small>{ROLE[c.role]}{c.class_name ? ` · ${c.class_name}` : ''}</small></span>
              </button>
            ))}
          </div>
        ) : <button className="btn btn-sm" onClick={() => setAdding(true)}>Ajouter des membres</button>)}
        <button className="btn btn-danger btn-sm" onClick={async () => {
          try { await api.del(`/api/messages/rooms/${room.id}/members/${me.id}`); onLeft() } catch (e) { setError(e) }
        }}>Quitter le groupe</button>
      </div>
    </div>
  )
}

// --------------------------------------------------------------------------- voice recorder
// Records with MediaRecorder. Time is counted from timestamps (not timer ticks), so it stays right
// when the tab is in the background and the browser slows timers down. Recording keeps going in a
// hidden tab on desktop browsers; the screen is kept awake while recording where supported.
function useRecorder(onDone) {
  const [state, setState] = useState({ recording: false, paused: false, seconds: 0, level: 0, error: null })
  const rec = useRef(null)
  const chunks = useRef([])
  const elapsed = useRef(0) // seconds recorded before the current run (pause/resume)
  const runStart = useRef(0)
  const timer = useRef(null)
  const cancelled = useRef(false)
  const meter = useRef(null) // { ctx, analyser, data }
  const release = useRef(null)

  const seconds = () => elapsed.current + (rec.current?.state === 'recording' ? (Date.now() - runStart.current) / 1000 : 0)
  const cleanup = () => {
    rec.current?.stream.getTracks().forEach((t) => t.stop())
    clearInterval(timer.current)
    meter.current?.ctx.close?.()
    meter.current = null
    release.current?.(); release.current = null
  }
  const start = async () => {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setState((s) => ({ ...s, error: 'Votre navigateur ne permet pas d’enregistrer l’audio.' })); return
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } })
      const type = ['audio/webm;codecs=opus', 'audio/ogg;codecs=opus', 'audio/mp4'].find((t) => MediaRecorder.isTypeSupported?.(t))
      const r = new MediaRecorder(stream, type ? { mimeType: type } : undefined)
      chunks.current = []
      cancelled.current = false
      elapsed.current = 0
      r.ondataavailable = (e) => e.data.size && chunks.current.push(e.data)
      r.onstop = () => {
        const total = elapsed.current
        cleanup()
        setState({ recording: false, paused: false, seconds: 0, level: 0, error: null })
        if (!cancelled.current && chunks.current.length) {
          const mime = (r.mimeType || 'audio/webm').split(';')[0]
          const ext = mime.includes('mp4') ? 'm4a' : mime.includes('ogg') ? 'ogg' : 'webm'
          onDone(new File(chunks.current, `message-vocal.${ext}`, { type: mime }), total)
        }
      }
      rec.current = r
      try {
        const Ctx = window.AudioContext || window.webkitAudioContext
        const ctx = new Ctx()
        const analyser = ctx.createAnalyser()
        analyser.fftSize = 512
        ctx.createMediaStreamSource(stream).connect(analyser)
        meter.current = { ctx, analyser, data: new Uint8Array(analyser.fftSize) }
        ctx.resume?.().catch(() => {})
      } catch { meter.current = null }
      release.current = holdWakeLock('voice')
      runStart.current = Date.now()
      r.start(1000) // a chunk every second: nothing is lost if the page is closed abruptly mid-way
      setState({ recording: true, paused: false, seconds: 0, level: 0, error: null })
      timer.current = setInterval(() => {
        const s = seconds()
        let level = 0
        const m = meter.current
        if (m && rec.current?.state === 'recording') {
          m.analyser.getByteTimeDomainData(m.data)
          let sum = 0
          for (const v of m.data) sum += ((v - 128) / 128) ** 2
          level = Math.min(1, Math.sqrt(sum / m.data.length) * 4)
        }
        setState((st) => ({ ...st, seconds: s, level }))
        if (s >= MAX_VOICE_SECONDS) stop()
      }, 120)
    } catch {
      cleanup()
      setState((s) => ({ ...s, error: 'Micro refusé ou indisponible. Autorisez le micro dans le navigateur.' }))
    }
  }
  function stop() {
    const r = rec.current
    if (!r || r.state === 'inactive') return
    if (r.state === 'recording') elapsed.current += (Date.now() - runStart.current) / 1000
    r.stop()
  }
  const cancel = () => { cancelled.current = true; stop() }
  const togglePause = () => {
    const r = rec.current
    if (!r || typeof r.pause !== 'function') return
    if (r.state === 'recording') {
      elapsed.current += (Date.now() - runStart.current) / 1000
      r.pause()
      setState((s) => ({ ...s, paused: true, level: 0, seconds: elapsed.current }))
    } else if (r.state === 'paused') {
      runStart.current = Date.now()
      r.resume()
      setState((s) => ({ ...s, paused: false }))
    }
  }
  // Leaving the conversation while recording sends what was recorded instead of losing it.
  useEffect(() => () => { if (rec.current && rec.current.state !== 'inactive') stop(); else cleanup() }, []) // eslint-disable-line react-hooks/exhaustive-deps
  return { ...state, start, stop, cancel, togglePause }
}

// --------------------------------------------------------------------------- one message
const REACTIONS = ['👍', '❤️', '😂', '😮', '😢', '🙏', '✅']

// Long press (touch screens) opens the message menu, like phone messengers; right click too.
function useLongPress(onLong) {
  const timer = useRef(null)
  const start = useRef(null)
  const fired = useRef(false)
  const clear = () => { clearTimeout(timer.current); timer.current = null }
  return {
    onPointerDown: (e) => {
      if (e.pointerType === 'mouse') return
      fired.current = false
      start.current = [e.clientX, e.clientY]
      clear()
      timer.current = setTimeout(() => { fired.current = true; try { navigator.vibrate?.(15) } catch { /* not supported */ } onLong() }, 450)
    },
    onPointerMove: (e) => { if (timer.current && start.current && Math.hypot(e.clientX - start.current[0], e.clientY - start.current[1]) > 10) clear() },
    onPointerUp: clear,
    onPointerCancel: clear,
    onContextMenu: (e) => { if (e.target.closest('a, audio, video, input, textarea')) return; e.preventDefault(); clear(); if (!fired.current) onLong(); fired.current = false },
    onClickCapture: (e) => { if (fired.current) { e.preventDefault(); e.stopPropagation(); fired.current = false } },
  }
}

// "🎥 Appel vidéo démarré…" messages written by the server: shown as a call card, like phone messengers.
const CALL_RE = /^(📞 Appel|🎥 Appel vidéo) démarré : rejoignez-le depuis la conversation\.$/

function Bubble({ m, mine, first, read, showSender, onReply, onEdit, onDelete, onForward, onCall, canModerate, me, names, highlight }) {
  const [menu, setMenu] = useState(false)
  const [up, setUp] = useState(false)
  const [error, setError] = useState(null)
  const ref = useRef(null)
  const open = useCallback(() => {
    const el = ref.current
    const list = el?.closest('.msg-list')
    if (el && list) {
      const r = el.getBoundingClientRect(); const l = list.getBoundingClientRect()
      setUp(r.top - l.top > l.bottom - r.bottom)            // open towards the side with more room
    }
    setMenu(true)
  }, [])
  const press = useLongPress(open)
  useEffect(() => {
    if (!menu) return undefined
    const h = (e) => { if (e.key === 'Escape') setMenu(false) }
    const away = (e) => { if (!ref.current?.contains(e.target)) setMenu(false) }
    window.addEventListener('keydown', h)
    document.addEventListener('pointerdown', away)
    return () => { window.removeEventListener('keydown', h); document.removeEventListener('pointerdown', away) }
  }, [menu])
  const react = async (emoji) => {
    setMenu(false)
    try { await api.post(`/api/messages/${m.id}/react`, { emoji }) } catch (e) { setError(e.message) }
  }
  const cls = `msg-row ${mine ? 'mine' : 'theirs'} ${first ? 'first' : ''}`
  if (m.deleted) {
    return (
      <div className={cls}>
        <div className="msg-bubble deleted"><Icon name="close" size={14} /> {mine ? 'Vous avez supprimé ce message' : 'Ce message a été supprimé'}
          <span className="msg-meta"><span>{hhmm(new Date(m.created_at))}</span></span></div>
      </div>
    )
  }
  const call = m.kind === 'text' && !m.reply_to && !m.forwarded ? CALL_RE.exec(m.body || '') : null
  if (call) {
    const video = call[1].includes('vidéo')
    return (
      <div className={`${cls} ${highlight ? 'is-hit' : ''}`} id={`msg-${m.id}`}>
        <div className="msg-bubble msg-call-log">
          {showSender && !mine && <div className="msg-sender" style={{ '--h': hueOf(m.sender) }}>{m.sender}</div>}
          <div className="msg-call-log-row">
            <span className="msg-call-log-icon"><Icon name={video ? 'video' : 'phone'} size={20} /></span>
            <span className="msg-call-log-text"><strong>{video ? 'Appel vidéo' : 'Appel audio'}</strong>
              <small>{mine ? 'Vous avez appelé' : `${m.sender} a appelé`} · {hhmm(new Date(m.created_at))}</small></span>
          </div>
          {onCall && <button type="button" className="msg-call-log-btn" onClick={() => onCall(video ? 'video' : 'audio')}>{mine ? 'Rappeler' : 'Rejoindre ou rappeler'}</button>}
        </div>
      </div>
    )
  }
  const media = m.kind === 'image'
  const onlyMedia = media && !m.body && !m.reply_to && !m.forwarded && (mine || !showSender)
  return (
    <div className={`${cls} ${highlight ? 'is-hit' : ''} ${m.reactions?.length ? 'has-reactions' : ''}`} id={`msg-${m.id}`}>
      <div ref={ref} className={`msg-bubble ${media ? 'has-media' : ''} ${onlyMedia ? 'only-media' : ''} ${menu ? 'menu-open' : ''}`} {...press}>
        <button type="button" className="msg-more" onClick={() => (menu ? setMenu(false) : open())} aria-label="Actions sur le message" aria-expanded={menu}>
          <Icon name="chevronDown" size={16} strokeWidth={2.2} />
        </button>
        {m.forwarded && <div className="msg-fwd"><Icon name="arrow" size={13} /> Transféré</div>}
        {showSender && !mine && <div className="msg-sender" style={{ '--h': hueOf(m.sender) }}>{m.sender}{m.sender_role && m.sender_role !== 'student' ? <small> · {ROLE[m.sender_role]}</small> : ''}</div>}
        {m.reply_to && <div className="msg-quote"><strong style={{ '--h': hueOf(m.reply_to.sender) }}>{m.reply_to.sender}</strong><span>{m.reply_to.body}</span></div>}
        {m.kind === 'image' && (
          <a href={m.file_url} target="_blank" rel="noreferrer" className="msg-image-link"><img className="msg-image" src={m.file_url} alt={m.file_name || 'Photo'} loading="lazy" /></a>
        )}
        {m.kind === 'audio' && (
          <VoicePlayer src={m.file_url} duration={m.duration} mine={mine} label={m.file_name || 'Message vocal'} />
        )}
        {m.kind === 'file' && (
          <a className="msg-file" href={m.file_url} target="_blank" rel="noreferrer">
            <span className="msg-file-icon"><Icon name="file" size={22} /></span>
            <span className="msg-file-text"><strong>{m.file_name}</strong><small>{sizeLabel(m.size)} · {(m.file_name || '').split('.').pop().toUpperCase()}</small></span>
          </a>
        )}
        {m.body && <div className="msg-text"><Linkified text={m.body} /><span className="msg-meta-spacer" aria-hidden="true" /></div>}
        <span className="msg-meta">
          {m.edited_at && <span>modifié</span>}
          <span>{hhmm(new Date(m.created_at))}</span>
          {mine && <Ticks read={read} />}
        </span>
        {m.reactions?.length > 0 && (
          <div className="msg-reactions">
            {m.reactions.map((r) => (
              <button key={r.emoji} type="button" className={`msg-reaction ${r.user_ids.includes(me) ? 'mine' : ''}`} onClick={() => react(r.emoji)}
                title={r.user_ids.map((id) => names[id] || '…').join(', ')}
                aria-label={`${r.emoji} ${r.user_ids.length} : ${r.user_ids.map((id) => names[id] || '').join(', ')}${r.user_ids.includes(me) ? ' (cliquer pour retirer)' : ''}`}>
                {r.emoji}{r.user_ids.length > 1 ? <small>{r.user_ids.length}</small> : ''}
              </button>
            ))}
          </div>
        )}
        {error && <div className="faint" role="alert" style={{ fontSize: '0.8rem' }}>{error}</div>}
        {menu && (
          <div className={`msg-menu ${up ? 'up' : ''}`} role="menu">
            <div className="msg-react-bar" role="group" aria-label="Réagir">
              {REACTIONS.map((e) => <button key={e} type="button" onClick={() => react(e)} aria-label={`Réagir ${e}`}>{e}</button>)}
            </div>
            <button role="menuitem" onClick={() => { setMenu(false); onReply(m) }}><Icon name="reply" size={17} />Répondre</button>
            <button role="menuitem" onClick={() => { setMenu(false); onForward(m) }}><Icon name="arrow" size={17} />Transférer</button>
            {m.body && <button role="menuitem" onClick={() => { setMenu(false); navigator.clipboard?.writeText(m.body) }}><Icon name="clipboard" size={17} />Copier</button>}
            {mine && m.body && <button role="menuitem" onClick={() => { setMenu(false); onEdit(m) }}><Icon name="pen" size={17} />Modifier</button>}
            {(mine || canModerate) && <button role="menuitem" className="danger" onClick={() => { setMenu(false); onDelete(m) }}><Icon name="trash" size={17} />Supprimer</button>}
          </div>
        )}
      </div>
    </div>
  )
}

// Small dropdown menu (header ⋮ menu). Closes on Escape and on any click outside.
function Menu({ label, icon = 'more', children }) {
  const [open, setOpen] = useState(false)
  const ref = useRef(null)
  const close = useCallback(() => setOpen(false), [])
  useEffect(() => {
    if (!open) return undefined
    const away = (e) => { if (!ref.current?.contains(e.target)) setOpen(false) }
    const key = (e) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('pointerdown', away); window.addEventListener('keydown', key)
    return () => { document.removeEventListener('pointerdown', away); window.removeEventListener('keydown', key) }
  }, [open])
  return (
    <span className="msg-dropdown" ref={ref}>
      <button type="button" className="icon-btn" onClick={() => setOpen((v) => !v)} aria-label={label} aria-expanded={open} title={label}>
        <Icon name={icon} size={20} strokeWidth={icon === 'more' ? 3 : 1.8} />
      </button>
      {open && <div className="msg-dropdown-menu" role="menu" onClick={close}>{children}</div>}
    </span>
  )
}

// --------------------------------------------------------------------------- conversation
function Thread({ room, me, onBack, onRoomsChanged, rooms }) {
  const [messages, setMessages] = useState(null)
  const [hasMore, setHasMore] = useState(false)
  const [error, setError] = useState(null)
  const [text, setText] = useState('')
  const [file, setFile] = useState(null)
  const [reply, setReply] = useState(null)
  const [editing, setEditing] = useState(null)
  const [confirm, setConfirm] = useState(null)
  const [sending, setSending] = useState(false)
  const [info, setInfo] = useState(false)
  const [forwarding, setForwarding] = useState(null)
  const [settings, setSettings] = useState(false)
  const navigate = useNavigate()
  const openBoard = async () => {
    try {
      let b = (await api.get(`/api/boards/room/${room.id}`)).board
      if (!b) b = (await api.post('/api/boards', { room_id: room.id, title: `Tableau · ${room.title}`.slice(0, 120), background: 'grid' })).board
      navigate(`/app/tableaux/${b.id}`)
    } catch (e) { setError(e) }
  }
  const [searching, setSearching] = useState(false)
  const [emoji, setEmoji] = useState(false)
  const [hit, setHit] = useState(null)
  const [prefs, setPrefs] = useState(room.prefs || {})
  useEffect(() => setPrefs(room.prefs || {}), [room.prefs])
  const jumpTo = (m) => {
    setHit(m.id)
    const el = document.getElementById(`msg-${m.id}`)
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' })
    setTimeout(() => setHit(null), 2500)
  }
  const callCtx = useCall()
  const calling = callCtx.call?.roomId === room.id
  const startCall = useCallback((kind = 'video') => callCtx.start(room.id, room.title, `/app/messages/${room.id}`, kind), [callCtx, room.id, room.title])
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('appel') === '1') startCall()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [room.id])
  const [activeCall, setActiveCall] = useState(null)
  const [reads, setReads] = useState(() => Object.fromEntries(room.members.map((m) => [m.id, m.last_read_id])))
  const [typing, setTyping] = useState({}) // user id -> time until which "écrit…" is shown
  const [, tick] = useState(0)
  useEffect(() => {
    if (!Object.keys(typing).length) return undefined
    const id = setInterval(() => {
      tick((n) => n + 1)
      setTyping((t) => { const now = Date.now(); const n = Object.fromEntries(Object.entries(t).filter(([, u]) => u > now)); return Object.keys(n).length === Object.keys(t).length ? t : n })
    }, 1000)
    return () => clearInterval(id)
  }, [typing])
  const names = useMemo(() => Object.fromEntries(room.members.map((m) => [m.id, m.name])), [room.members])
  const lastTyping = useRef(0)
  const signalTyping = () => {
    if (Date.now() - lastTyping.current < 3000) return
    lastTyping.current = Date.now()
    api.post(`/api/messages/rooms/${room.id}/typing`).catch(() => {})
  }
  const listRef = useRef(null)
  const fileRef = useRef(null)
  const inputRef = useRef(null)
  const atBottom = useRef(true)
  const [showDown, setShowDown] = useState(false)
  const [unseen, setUnseen] = useState(0)

  const scrollDown = (smooth) => requestAnimationFrame(() => {
    const el = listRef.current
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: smooth ? 'smooth' : 'auto' })
    setUnseen(0)
  })
  const markRead = useCallback((list) => {
    const last = list?.[list.length - 1]
    if (last) api.post(`/api/messages/rooms/${room.id}/read`, { last_id: last.id }).catch(() => {})
  }, [room.id])

  useEffect(() => {
    setMessages(null); setReply(null); setEditing(null); setText(''); setFile(null); setTyping({}); setUnseen(0)
    setReads(Object.fromEntries(room.members.map((m) => [m.id, m.last_read_id])))
    api.get(`/api/messages/rooms/${room.id}/messages`).then((d) => {
      setMessages(d.messages); setHasMore(d.has_more); scrollDown(); markRead(d.messages)
    }).catch(setError)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [room.id])

  const loadCall = useCallback(() => {
    api.get(`/api/calls/rooms/${room.id}`).then((d) => setActiveCall(d.call)).catch(() => {})
  }, [room.id])
  useEffect(loadCall, [loadCall, calling])

  useEffect(() => onLive((e) => {
    if (e.room_id !== room.id) return
    if (e.type === 'call') { loadCall(); return }
    if (e.type === 'read') { setReads((r) => ({ ...r, [e.user_id]: e.message_id })); return }
    if (e.type === 'typing') {
      if (e.user_id !== me.id) setTyping((t) => ({ ...t, [e.user_id]: Date.now() + 4500 }))
      return
    }
    if (e.type === 'message' && e.message) setTyping((t) => { const n = { ...t }; delete n[e.message.sender_id]; return n })
    if (!e.message) return
    setMessages((list) => {
      if (!list) return list
      const i = list.findIndex((m) => m.id === e.message.id)
      if (i >= 0) { const copy = [...list]; copy[i] = e.message; return copy }
      if (e.type !== 'message') return list
      const next = [...list, e.message]
      if (e.message.sender_id !== me.id) markRead(next)
      if (atBottom.current || e.message.sender_id === me.id) scrollDown(true)
      else setUnseen((n) => n + 1)
      return next
    })
  }), [room.id, me.id, markRead, loadCall])

  const older = async () => {
    const el = listRef.current
    const before = el ? el.scrollHeight - el.scrollTop : 0
    const d = await api.get(`/api/messages/rooms/${room.id}/messages?before=${messages[0].id}`)
    setMessages((list) => [...d.messages, ...list]); setHasMore(d.has_more)
    requestAnimationFrame(() => { if (el) el.scrollTop = el.scrollHeight - before })   // keep the reading position
  }

  const send = async (e, voice) => {
    e?.preventDefault()
    setError(null)
    if (editing) {
      try {
        const d = await api.patch(`/api/messages/${editing.id}`, { body: text })
        setMessages((list) => list.map((m) => (m.id === d.message.id ? d.message : m)))
        setEditing(null); setText('')
      } catch (err) { setError(err) }
      return
    }
    const attach = voice?.file || file
    if (!attach && !text.trim()) return
    setSending(true)
    try {
      let d
      if (attach) {
        const form = new FormData()
        form.append('file', attach)
        if (!voice) form.append('body', text)
        if (voice) form.append('duration', String(voice.seconds))
        if (reply) form.append('reply_to_id', reply.id)
        d = await api.upload(`/api/messages/rooms/${room.id}/messages`, form)
      } else {
        d = await api.post(`/api/messages/rooms/${room.id}/messages`, { body: text, reply_to_id: reply?.id })
      }
      setMessages((list) => (list.some((m) => m.id === d.message.id) ? list : [...list, d.message]))
      if (!voice) { setText(''); setFile(null) }
      setReply(null); scrollDown(true); onRoomsChanged()
    } catch (err) { setError(err) } finally { setSending(false) }
  }

  const recorder = useRecorder((voiceFile, seconds) => send(null, { file: voiceFile, seconds }))
  const others = room.members.filter((m) => m.id !== me.id)
  const typers = Object.entries(typing).filter(([, until]) => until > Date.now()).map(([id]) => names[id]).filter(Boolean)
  // ✓✓ in blue once every other member has read up to this message
  const readByAll = (id) => others.length > 0 && others.every((o) => (reads[o.id] || 0) >= id)
  const other = room.kind === 'direct' ? others[0] : null
  const isGroup = room.kind === 'group'
  const subtitle = typers.length
    ? <span className="msg-typing-text">{isGroup ? `${typers.join(', ')} ${typers.length > 1 ? 'écrivent' : 'écrit'}…` : 'écrit…'}</span>
    : isGroup ? room.members.map((m) => (m.id === me.id ? 'Vous' : m.name.split(' ')[0])).join(', ')
      : other ? (presenceLabel(room.presence) || ROLE[other.role] + (other.class_name ? ` · ${other.class_name}` : '')) : ''
  useEffect(() => { if (reply || editing) inputRef.current?.focus() }, [reply, editing])

  // day separators + grouping of consecutive messages by the same person (tail on the first one)
  const items = []
  let prev = null
  for (const m of messages || []) {
    const day = new Date(m.created_at).toDateString()
    const newDay = !prev || new Date(prev.created_at).toDateString() !== day
    if (newDay) items.push({ day: dayLabel(m.created_at), key: `d-${m.id}` })
    const first = newDay || prev.sender_id !== m.sender_id || new Date(m.created_at) - new Date(prev.created_at) > 10 * 60 * 1000
    items.push({ m, first, key: m.id })
    prev = m
  }

  return (
    <section className="msg-thread" aria-label={`Conversation : ${room.title}`}>
      <header className="msg-thread-head">
        <button className="icon-btn msg-back" onClick={onBack} aria-label="Retour aux conversations"><Icon name="chevronLeft" size={22} strokeWidth={2} /></button>
        <button type="button" className="msg-head-who" onClick={() => (isGroup ? setInfo(true) : other && room.other_username ? navigate(`/app/u/${room.other_username}`) : setSettings(true))}
          title={isGroup ? 'Infos du groupe' : 'Voir le profil'}>
          <span className="msg-avatar-wrap">
            <Avatar name={room.title} group={isGroup} photo={other?.photo_url} />
            {room.presence?.online && <span className="msg-online-dot on-avatar" aria-hidden="true" />}
          </span>
          <span className="msg-head-text">
            <strong className="msg-ellipsis">{room.title}</strong>
            <small className="msg-ellipsis" aria-live="polite">{subtitle}</small>
          </span>
        </button>
        <div className="msg-head-actions">
          {calling ? (
            <button className="btn btn-sm msg-join-btn" onClick={() => startCall()} aria-label="Voir l’appel"><Icon name="phone" size={16} /><span className="msg-call-label">Voir l’appel</span></button>
          ) : <>
            <button className="icon-btn" onClick={() => startCall('video')} title="Appel vidéo (partage d’écran possible)" aria-label="Appel vidéo"><Icon name="video" size={21} /></button>
            <button className="icon-btn" onClick={() => startCall('audio')} title="Appel audio" aria-label="Appel audio"><Icon name="phone" size={19} /></button>
          </>}
          <button className="icon-btn msg-hide-sm" onClick={() => setSearching((v) => !v)} aria-label="Rechercher dans la conversation" title="Rechercher" aria-pressed={searching}><Icon name="search" size={19} /></button>
          <Menu label="Plus d’options">
            {room.kind === 'direct' && room.other_username && <button role="menuitem" onClick={() => navigate(`/app/u/${room.other_username}`)}><Icon name="user" size={17} />Voir le profil</button>}
            {isGroup && <button role="menuitem" onClick={() => setInfo(true)}><Icon name="users" size={17} />Infos du groupe</button>}
            <button role="menuitem" onClick={() => setSearching((v) => !v)}><Icon name="search" size={17} />Rechercher</button>
            <button role="menuitem" onClick={openBoard}><Icon name="board" size={17} />Tableau partagé</button>
            <button role="menuitem" onClick={() => setSettings(true)}><Icon name="image" size={17} />Fond d’écran et réglages</button>
          </Menu>
        </div>
      </header>
      {activeCall && !calling && (
        <div className="msg-call-banner" role="status">
          <span className="msg-call-banner-dot" aria-hidden="true" />
          <span className="msg-ellipsis">Appel en cours · {activeCall.participants.map((p) => p.name).join(', ')}</span>
          <button className="btn btn-sm msg-join-btn" onClick={() => startCall(activeCall.kind || 'video')}><Icon name={activeCall.kind === 'audio' ? 'phone' : 'video'} size={16} />Rejoindre</button>
        </div>
      )}

      {searching && <SearchPanel roomId={room.id} onClose={() => setSearching(false)} onOpen={jumpTo} />}
      <div className="msg-stage" style={prefs.bubble_color ? { '--msg-mine': prefs.bubble_color } : undefined}>
        <WallpaperLayer prefs={prefs} />
        <div className="msg-list" ref={listRef} onScroll={(e) => {
          const el = e.currentTarget
          const bottom = el.scrollHeight - el.scrollTop - el.clientHeight
          atBottom.current = bottom < 80
          setShowDown(bottom > 320)
          if (atBottom.current && unseen) setUnseen(0)
        }}>
          {messages === null ? <div className="msg-loading"><span className="spinner" /></div> : (
            <>
              {hasMore && <button className="msg-pill msg-older" onClick={older}>Messages plus anciens</button>}
              {messages.length === 0 && (
                <div className="msg-pill msg-empty"><Icon name="lock" size={14} /> Les messages de cette conversation ne sont visibles que par ses membres. Écrivez le premier !</div>
              )}
              {items.map((it) => (it.day ? (
                <div key={it.key} className="msg-day" role="separator"><span className="msg-pill">{it.day}</span></div>
              ) : (
                <Bubble key={it.key} m={it.m} first={it.first} mine={it.m.sender_id === me.id} read={readByAll(it.m.id)} me={me.id} names={names}
                  showSender={isGroup && it.first} highlight={hit === it.m.id} onForward={setForwarding} onCall={calling ? null : startCall}
                  canModerate={isGroup && room.is_admin}
                  onReply={setReply} onEdit={(msg) => { setEditing(msg); setText(msg.body); setReply(null) }}
                  onDelete={(msg) => setConfirm(msg)} />
              )))}
            </>
          )}
        </div>
        {(showDown || unseen > 0) && (
          <button type="button" className="msg-down" onClick={() => scrollDown(true)} aria-label="Aller aux derniers messages">
            {unseen > 0 && <span className="msg-down-count">{unseen}</span>}<Icon name="chevronDown" size={22} strokeWidth={2} />
          </button>
        )}
      </div>

      <form className="msg-composer" onSubmit={send}>
        {error && <div className="alert alert-error msg-composer-alert">{error.message}</div>}
        {recorder.error && <div className="alert alert-error msg-composer-alert">{recorder.error}</div>}
        {(reply || editing) && (
          <div className="msg-context">
            <span className="msg-context-bar" aria-hidden="true" />
            <span className="msg-context-text">
              {editing ? <><strong>Modifier le message</strong><span>{editing.body}</span></>
                : <><strong style={{ '--h': hueOf(reply.sender) }}>{reply.sender_id === me.id ? 'Vous' : reply.sender}</strong><span>{reply.body || reply.file_name}</span></>}
            </span>
            <button type="button" className="icon-btn" onClick={() => { setReply(null); if (editing) { setEditing(null); setText('') } }} aria-label="Annuler"><Icon name="close" size={18} /></button>
          </div>
        )}
        {file && (
          <div className="msg-context">
            <span className="msg-context-bar" aria-hidden="true" />
            <span className="msg-context-text"><strong><Icon name="paperclip" size={14} /> {file.name}</strong><span>{sizeLabel(file.size)} · ajoutez une légende si vous voulez</span></span>
            <button type="button" className="icon-btn" onClick={() => setFile(null)} aria-label="Retirer le fichier"><Icon name="close" size={18} /></button>
          </div>
        )}
        {recorder.recording ? (
          <div className="msg-input-row msg-recording" role="status" aria-live="off">
            <div className="msg-input-pill">
              <button type="button" className="icon-btn" onClick={recorder.cancel} aria-label="Supprimer l’enregistrement"><Icon name="trash" size={19} /></button>
              <span className={`msg-dot ${recorder.paused ? 'paused' : ''}`} aria-hidden="true" />
              <span className="msg-rec-time">{Math.floor(recorder.seconds / 60)}:{String(Math.floor(recorder.seconds % 60)).padStart(2, '0')}</span>
              <span className="msg-level" aria-hidden="true">
                {[0.35, 0.6, 0.85, 1, 0.85, 0.6, 0.35].map((k, i) => (
                  <span key={i} style={{ transform: `scaleY(${Math.max(0.12, Math.min(1, recorder.level * k * 1.6))})` }} />
                ))}
              </span>
              <span className="faint msg-rec-hint">{recorder.paused ? 'En pause' : 'Enregistrement…'}</span>
              <span style={{ flex: 1 }} />
              <button type="button" className="icon-btn" onClick={recorder.togglePause} aria-label={recorder.paused ? 'Reprendre l’enregistrement' : 'Mettre en pause'}>
                <Icon name={recorder.paused ? 'mic' : 'pause'} size={19} />
              </button>
            </div>
            <button type="button" className="msg-send-btn" onClick={recorder.stop} aria-label="Envoyer le message vocal"><Icon name="send" size={20} /></button>
          </div>
        ) : (
          <div className="msg-input-row">
            <div className="msg-input-pill">
              <button type="button" className="icon-btn" onClick={() => setEmoji((v) => !v)} aria-label="Emoji" aria-expanded={emoji}><Icon name="smile" size={21} /></button>
              {emoji && <EmojiPicker onPick={(e) => setText((t) => t + e)} onClose={() => setEmoji(false)} />}
              <textarea ref={inputRef} className="msg-textarea" rows={1} value={text} maxLength={4000} placeholder={editing ? 'Modifier le message' : 'Écrire un message'}
                aria-label="Message" onChange={(e) => { setText(e.target.value); if (e.target.value && !editing) signalTyping() }}
                onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send() } }} />
              {!editing && (
                <>
                  <input ref={fileRef} type="file" hidden accept="image/png,image/jpeg,image/webp,image/gif,audio/*,.pdf,.docx"
                    onChange={(e) => { setFile(e.target.files[0] || null); e.target.value = '' }} />
                  <button type="button" className="icon-btn" onClick={() => fileRef.current.click()} aria-label="Joindre une photo, un audio ou un fichier"><Icon name="paperclip" size={20} /></button>
                </>
              )}
            </div>
            {!editing && !text.trim() && !file ? (
              <button type="button" className="msg-send-btn" onClick={recorder.start} aria-label="Enregistrer un message vocal" disabled={sending}><Icon name="mic" size={21} /></button>
            ) : (
              <button type="submit" className="msg-send-btn" disabled={sending} aria-label={editing ? 'Enregistrer la modification' : 'Envoyer'}>
                <Icon name={editing ? 'check' : 'send'} size={20} />
              </button>
            )}
          </div>
        )}
      </form>

      {confirm && (
        <ConfirmDialog title="Supprimer ce message ?" danger confirmLabel="Supprimer"
          message="Le message et son fichier joint seront supprimés pour tout le monde."
          onCancel={() => setConfirm(null)}
          onConfirm={async () => {
            const d = await api.del(`/api/messages/${confirm.id}`)
            setMessages((list) => list.map((m) => (m.id === d.message.id ? d.message : m)))
            setConfirm(null); onRoomsChanged()
          }} />
      )}
      {forwarding && <ForwardDialog message={forwarding} rooms={rooms || []}
        onClose={() => setForwarding(null)} onDone={() => { setForwarding(null); onRoomsChanged() }} />}
      {settings && <ChatSettings room={{ ...room, prefs }} onClose={() => setSettings(false)} onChanged={(p) => { setPrefs(p); onRoomsChanged() }} />}
      {info && <GroupInfo room={room} me={me} onClose={() => setInfo(false)} onChanged={onRoomsChanged} onLeft={() => { setInfo(false); onRoomsChanged(); onBack() }} />}
    </section>
  )
}

// --------------------------------------------------------------------------- page
const FILTERS = [['all', 'Toutes'], ['unread', 'Non lues'], ['groups', 'Groupes']]

export default function Messages() {
  const { user, loading: authLoading } = useAuth()
  const { roomId } = useParams()
  const navigate = useNavigate()
  const [rooms, setRooms] = useState(null)
  const [error, setError] = useState(null)
  const [creating, setCreating] = useState(false)
  const [filter, setFilter] = useState('')
  const [kind, setKind] = useState('all')
  const [notif, setNotif] = useState(notifyEnabled)
  const [showArchived, setShowArchived] = useState(false)
  const [globalSearch, setGlobalSearch] = useState(false)
  useEscape(useCallback(() => setGlobalSearch(false), []))

  const load = useCallback(() => (
    api.get('/api/messages/rooms').then((d) => { setRooms(d.rooms); rememberRooms(d.rooms); setError(null) }).catch(setError)
  ), [])
  useEffect(() => { if (user) load() }, [user, load])
  useEffect(() => {
    if (!user) return undefined
    let pending = null
    const off = onLive(() => {                 // any change: refresh the list (debounced)
      clearTimeout(pending)
      pending = setTimeout(load, 250)
    })
    return () => { off(); clearTimeout(pending) }
  }, [user, load])

  // "Envoyer un message" from a profile page: /app/messages?to=<user id>
  const [params] = useSearchParams()
  const to = params.get('to')
  useEffect(() => {
    if (!user || !to) return
    api.post('/api/messages/rooms', { user_id: Number(to) })
      .then((d) => { load(); navigate(`/app/messages/${d.room.id}`, { replace: true }) })
      .catch((e) => { setError(e); navigate('/app/messages', { replace: true }) })
  }, [user, to]) // eslint-disable-line react-hooks/exhaustive-deps

  const active = useMemo(() => rooms?.find((r) => String(r.id) === roomId) || null, [rooms, roomId])
  useEffect(() => {
    if (rooms && roomId && !active) navigate('/app/messages', { replace: true })   // left or removed
  }, [rooms, roomId, active, navigate])
  // the page fills the screen like a messenger app (see messages.css: body.msg-app)
  useEffect(() => {
    document.body.classList.add('msg-app')
    return () => document.body.classList.remove('msg-app', 'msg-app-thread')
  }, [])
  useEffect(() => { document.body.classList.toggle('msg-app-thread', !!roomId) }, [roomId])

  if (authLoading) return <Loading />
  if (!user) return <LoginPrompt>Connectez-vous pour écrire à vos professeurs et à vos camarades.</LoginPrompt>

  const shown = (rooms || [])
    .filter((r) => r.title.toLowerCase().includes(filter.toLowerCase()))
    .filter((r) => showArchived ? r.prefs?.archived : !r.prefs?.archived)
    .filter((r) => kind === 'unread' ? r.unread > 0 : kind === 'groups' ? r.kind === 'group' : true)
    .sort((a, b) => (b.prefs?.pinned ? 1 : 0) - (a.prefs?.pinned ? 1 : 0))
  const archivedCount = (rooms || []).filter((r) => r.prefs?.archived).length
  const photoOf = (r) => (r.kind === 'direct' ? r.members.find((m) => m.id !== user.id)?.photo_url : null)
  return (
    <div className={`msg-page ${active ? 'has-active' : ''}`}>
      <aside className="msg-sidebar" aria-label="Conversations">
        <div className="msg-sidebar-head">
          <h1>{showArchived ? 'Archivées' : 'Discussions'}</h1>
          <div className="msg-head-actions">
            {notifySupported() && (
              <button className="icon-btn" aria-pressed={notif} title={notif ? 'Notifications activées' : 'Activer les notifications'}
                aria-label={notif ? 'Désactiver les notifications' : 'Activer les notifications'}
                onClick={async () => {
                  if (notif) { disableNotify(); setNotif(false); return }
                  const ok = await enableNotify(); setNotif(ok)
                  if (ok && pushSupport().ok) enablePush().catch(() => {})       // also when the site is closed
                }}>
                <Icon name={notif ? 'bell' : 'mute'} size={19} />
              </button>
            )}
            <button className="icon-btn" onClick={() => setGlobalSearch((v) => !v)} aria-label="Rechercher dans tous les messages" title="Rechercher dans tous les messages" aria-pressed={globalSearch}><Icon name="filter" size={19} /></button>
            <button className="icon-btn icon-btn-accent" onClick={() => setCreating(true)} aria-label="Nouvelle discussion" title="Nouvelle discussion ou groupe"><Icon name="plusChat" size={21} /></button>
          </div>
        </div>
        <div className="msg-search-box">
          <Icon name="search" size={17} />
          <input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Rechercher une discussion" aria-label="Filtrer les conversations" />
          {filter && <button type="button" className="icon-btn" onClick={() => setFilter('')} aria-label="Effacer"><Icon name="close" size={16} /></button>}
        </div>
        {globalSearch && <SearchPanel onClose={() => setGlobalSearch(false)} onOpen={(m) => { setGlobalSearch(false); navigate(`/app/messages/${m.room_id}`) }} />}
        <div className="msg-chips" role="group" aria-label="Filtrer">
          {FILTERS.map(([k, l]) => <button key={k} type="button" className={`msg-chip ${kind === k ? 'on' : ''}`} aria-pressed={kind === k} onClick={() => setKind(k)}>{l}</button>)}
        </div>
        {(archivedCount > 0 || showArchived) && (
          <button className="msg-archived-row" onClick={() => setShowArchived((v) => !v)}>
            <Icon name={showArchived ? 'chevronLeft' : 'archive'} size={18} />
            <span>{showArchived ? 'Retour aux discussions' : 'Archivées'}</span>
            {!showArchived && <small>{archivedCount}</small>}
          </button>
        )}
        <div className="msg-rooms-scroll">
          {error ? <ErrorState error={error} onRetry={load} /> : rooms === null ? <Loading lines={4} /> : shown.length === 0 ? (
            <div className="msg-list-empty">
              <Icon name="chat" size={34} strokeWidth={1.3} />
              <p>{filter || kind !== 'all' ? 'Aucune discussion ne correspond.' : 'Aucune conversation pour l’instant.'}</p>
              {!filter && kind === 'all' && <button className="btn btn-sm btn-primary" onClick={() => setCreating(true)}>Écrire à quelqu’un</button>}
            </div>
          ) : (
            <ul className="msg-rooms">
              {shown.map((r) => (
                <li key={r.id}>
                  <Link to={`/app/messages/${r.id}`} className={`msg-room ${active?.id === r.id ? 'active' : ''} ${r.unread > 0 ? 'unread' : ''}`} aria-current={active?.id === r.id ? 'true' : undefined}>
                    <span className="msg-avatar-wrap"><Avatar name={r.title} group={r.kind === 'group'} photo={photoOf(r)} size="md" />
                      {r.presence?.online && <span className="msg-online-dot on-avatar" aria-label="En ligne" />}</span>
                    <span className="msg-room-main">
                      <span className="msg-room-top"><strong className="msg-ellipsis">{r.title}</strong>
                        {r.last_message && <small className="msg-room-time">{listTime(r.last_message.created_at)}</small>}</span>
                      <span className="msg-room-bottom">
                        <small className="msg-ellipsis msg-room-preview">
                          {r.last_message ? `${r.kind === 'group' || r.last_message.sender === 'Vous' ? r.last_message.sender + ' : ' : ''}${r.last_message.text}` : 'Nouvelle conversation'}
                        </small>
                        {r.prefs?.muted && <span className="msg-room-flag" title="En sourdine"><Icon name="mute" size={15} /></span>}
                        {r.prefs?.pinned && <span className="msg-room-flag" title="Épinglée"><Icon name="pin" size={15} /></span>}
                        {r.unread > 0 && <span className="msg-badge" aria-label={`${r.unread} non lu(s)`}>{r.unread}</span>}
                      </span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      </aside>
      {active ? (
        <Thread key={active.id} room={active} me={user} rooms={rooms} onBack={() => navigate('/app/messages')} onRoomsChanged={load} />
      ) : (
        <section className="msg-thread msg-placeholder">
          <div className="msg-placeholder-inner">
            <svg className="msg-placeholder-art" viewBox="0 0 220 150" aria-hidden="true">
              <rect x="20" y="22" width="120" height="74" rx="16" className="a" />
              <path d="M44 96l-10 18 26-18z" className="a" />
              <rect x="86" y="52" width="114" height="66" rx="16" className="b" />
              <path d="M176 118l12 16-26-16z" className="b" />
              <path d="M40 48h76M40 64h52M106 78h74M106 94h48" className="l" />
            </svg>
            <h2>Messages Ilmova</h2>
            <p className="muted">Écrivez à vos professeurs et à vos camarades, envoyez des photos, des documents et des messages vocaux, ou lancez un appel vidéo.</p>
            <button className="btn btn-primary" onClick={() => setCreating(true)}><Icon name="plusChat" size={18} /> Nouvelle discussion</button>
            <p className="faint msg-placeholder-note"><Icon name="lock" size={13} /> Seuls les membres d’une conversation peuvent la lire.</p>
          </div>
        </section>
      )}
      {creating && <NewChat onClose={() => setCreating(false)} onOpen={async (room) => { setCreating(false); await load(); navigate(`/app/messages/${room.id}`) }} />}
    </div>
  )
}
