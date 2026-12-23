// Messaging extras: emoji picker, links in messages, presence label, forward dialog, chat settings.
import { useEffect, useRef, useState } from 'react'
import Icon from '../Icon'
import { api } from '../../lib/api'
import { rememberPrefs } from '../../lib/chatPrefs'
import { SOUND_LABELS, playTone } from '../../lib/sounds'

const EMOJIS = {
  'Visages': '😀 😃 😄 😁 😆 😅 😂 🤣 😊 😇 🙂 😉 😍 🥰 😘 😋 😜 🤓 😎 🤩 🥳 😏 😌 😴 🤔 🤨 😐 😶 🙄 😮 😯 😲 😳 🥺 😢 😭 😤 😡 🤯 😱 🤗 🤫 🤭 🫡 🙃',
  'Gestes': '👍 👎 👌 ✌️ 🤞 🤟 👏 🙌 🙏 💪 👋 ✍️ 🫶 👀 🧠',
  'SVT': '🧬 🦠 🧫 🔬 🧪 🌱 🌿 🍃 🌍 🌋 🪨 💧 ⚡ 🫀 🫁 🦴 🩸 🐟 🐸 🐝 🍄 🌸 🧲 ☀️',
  'École': '📚 📖 📝 ✏️ 📐 📊 📈 🎓 🏫 ⏰ 📅 ✅ ❌ ❓ ❗ 💡 🎯 🏆 🥇 ⭐ 🔥 💯 🎉 ❤️ 💙 💚',
}

// Close a popup with the Escape key.
export function useEscape(onClose) {
  useEffect(() => {
    const h = (e) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [onClose])
}

export function EmojiPicker({ onPick, onClose }) {
  const [tab, setTab] = useState('Visages')
  useEscape(onClose)
  return (
    <div className="emoji-picker" role="dialog" aria-label="Choisir un emoji">
      <div className="emoji-tabs">{Object.keys(EMOJIS).map((k) => (
        <button key={k} type="button" className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{k}</button>))}
        <button type="button" onClick={onClose} aria-label="Fermer">✕</button></div>
      <div className="emoji-grid">{EMOJIS[tab].split(' ').map((e) => (
        <button key={e} type="button" onClick={() => onPick(e)} aria-label={e}>{e}</button>))}</div>
    </div>
  )
}

const URL_RE = /(https?:\/\/[^\s<>"']+[^\s<>"'.,;:!?)\]])/g
/** Plain text with clickable http(s) links. React escapes everything else (no HTML injection). */
export function Linkified({ text }) {
  const parts = text.split(URL_RE)
  return parts.map((p, i) => (i % 2 === 1
    ? <a key={i} href={p} target="_blank" rel="noopener noreferrer nofollow" className="msg-link">{p}</a>
    : p))
}

export function presenceLabel(p) {
  if (!p || p.online === null) return ''
  if (p.online) return 'En ligne'
  const d = new Date(p.last_seen)
  const today = new Date().toDateString() === d.toDateString()
  return `Vu ${today ? 'aujourd’hui' : 'le ' + d.toLocaleDateString('fr-FR')} à ${d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`
}

export function ForwardDialog({ message, rooms, onClose, onDone }) {
  const [picked, setPicked] = useState([])
  const [error, setError] = useState(null)
  useEscape(onClose)
  const toggle = (id) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id].slice(0, 10)))
  const send = async () => {
    try { await api.post(`/api/messages/${message.id}/forward`, { room_ids: picked }); onDone() } catch (e) { setError(e.message) }
  }
  return (
    <div className="modal" role="dialog" aria-modal="true" aria-label="Transférer le message">
      <div className="card stack modal-body" style={{ maxWidth: 420, width: '100%' }}>
        <h2 className="section-title" style={{ margin: 0 }}>↪ Transférer</h2>
        <p className="faint" style={{ margin: 0 }}>{message.body?.slice(0, 120) || message.file_name}</p>
        <ul className="fw-list">{rooms.map((r) => (
          <li key={r.id}><label className="row"><input type="checkbox" checked={picked.includes(r.id)} onChange={() => toggle(r.id)} />{r.title}</label></li>
        ))}</ul>
        {error && <div className="alert alert-error">{error}</div>}
        <div className="row"><button className="btn btn-primary" disabled={!picked.length} onClick={send}>Envoyer ({picked.length})</button>
          <button className="btn btn-ghost" onClick={onClose}>Annuler</button></div>
      </div>
    </div>
  )
}

// v9.1 wallpapers: drawn patterns (static SVGs tinted by the theme), soft gradients, plain colours
// and the user's own image. Bubbles stay opaque on top, and an adjustable dimming layer keeps
// the text readable whatever the picture.
export const WALLPAPERS = [
  ['default', 'Par défaut'], ['doodle', 'Croquis SVT'], ['molecules', 'Molécules'], ['botanic', 'Botanique'],
  ['topo', 'Relief'], ['dna', 'ADN'], ['cells', 'Cellules'], ['dots', 'Points'], ['leaves', 'Feuilles'],
  ['aurora', 'Aurore'], ['mint', 'Menthe'], ['dusk', 'Soir'], ['sand', 'Sable'], ['ocean', 'Océan'], ['sunset', 'Crépuscule'],
  ['plain', 'Uni'],
]

export function WallpaperLayer({ prefs }) {
  const id = prefs?.wallpaper || 'default'
  const custom = id === 'custom' && prefs?.wallpaper_url
  return (
    <div className="msg-wall-wrap" aria-hidden="true">
      <div className="msg-wall" data-wall={custom ? 'custom' : id} style={custom ? { backgroundImage: `url("${prefs.wallpaper_url}")` } : undefined} />
      {prefs?.wallpaper_dim > 0 && <div className="msg-wall-dim" style={{ opacity: prefs.wallpaper_dim / 100 }} />}
    </div>
  )
}

const MUTES = [[0, 'Non'], [1, '1 heure'], [8, '8 heures'], [168, '1 semaine'], [-1, 'Toujours']]
const BUBBLES = ['', '#0f766e', '#0369a1', '#4f46e5', '#7c3aed', '#be185d', '#b45309', '#15803d']

export function ChatSettings({ room, onClose, onChanged }) {
  const [p, setP] = useState(room.prefs)
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)
  const [dim, setDim] = useState(room.prefs?.wallpaper_dim || 0)
  const [applied, setApplied] = useState(false)
  const fileRef = useRef(null)
  useEscape(onClose)
  useEffect(() => { setP(room.prefs); setDim(room.prefs?.wallpaper_dim || 0) }, [room.prefs])
  const patch = async (body) => {
    setError(null)
    try { const r = await api.patch(`/api/messages/rooms/${room.id}/prefs`, body); setP(r.prefs); rememberPrefs(room.id, r.prefs); onChanged(r.prefs); return r.prefs }
    catch (e) { setError(e.message); return null }
  }
  const upload = async (file) => {
    if (!file) return
    setBusy(true); setError(null)
    try {
      const form = new FormData(); form.append('file', file)
      await api.upload('/api/messages/wallpaper', form)
      await patch({ wallpaper: 'custom', wallpaper_dim: Math.max(dim, 25) })     // a photo gets some dimming by default
    } catch (e) { setError(e.message) } finally { setBusy(false) }
  }
  const removeImage = async () => {
    try { await api.del('/api/messages/wallpaper'); await patch({ wallpaper: 'default' }) } catch (e) { setError(e.message) }
  }
  const preview = { ...p, wallpaper_dim: dim }
  return (
    <div className="modal" role="dialog" aria-modal="true" aria-label="Réglages de la conversation" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="card stack modal-body chat-settings">
        <div className="row" style={{ justifyContent: 'space-between' }}><h2 className="section-title" style={{ margin: 0 }}>{room.title}</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Fermer"><Icon name="close" size={20} /></button></div>

        <section className="cs-section">
          <h3>Fond d’écran</h3>
          <div className="cs-preview" style={p.bubble_color ? { '--msg-mine': p.bubble_color } : undefined}>
            <WallpaperLayer prefs={preview} />
            <div className="cs-preview-msgs">
              <span className="msg-pill">Aujourd’hui</span>
              <div className="msg-row theirs first"><div className="msg-bubble">Tu as compris la méiose ? <span className="msg-meta"><span>10:02</span></span></div></div>
              <div className="msg-row mine first"><div className="msg-bubble">Oui, grâce au schéma 🧬 <span className="msg-meta"><span>10:03</span></span></div></div>
            </div>
          </div>
          <div className="wall-grid" role="radiogroup" aria-label="Choisir un fond">
            {WALLPAPERS.map(([k, l]) => (
              <button key={k} type="button" role="radio" aria-checked={p.wallpaper === k} className={`wall-swatch ${p.wallpaper === k ? 'is-on' : ''}`} onClick={() => patch({ wallpaper: k })}>
                <span className="wall-swatch-art"><WallpaperLayer prefs={{ wallpaper: k }} /></span><span className="wall-swatch-label">{l}</span>
              </button>
            ))}
            {p.wallpaper_url && (
              <button type="button" role="radio" aria-checked={p.wallpaper === 'custom'} className={`wall-swatch ${p.wallpaper === 'custom' ? 'is-on' : ''}`} onClick={() => patch({ wallpaper: 'custom' })}>
                <span className="wall-swatch-art"><WallpaperLayer prefs={{ wallpaper: 'custom', wallpaper_url: p.wallpaper_url }} /></span><span className="wall-swatch-label">Mon image</span>
              </button>
            )}
          </div>
          <div className="row" style={{ gap: '0.5rem' }}>
            <input ref={fileRef} type="file" hidden accept="image/png,image/jpeg,image/webp" onChange={(e) => { upload(e.target.files[0]); e.target.value = '' }} />
            <button type="button" className="btn btn-sm" onClick={() => fileRef.current.click()} disabled={busy}>
              {busy ? <span className="spinner" /> : <Icon name="image" size={16} />} {p.wallpaper_url ? 'Changer mon image' : 'Importer une image'}</button>
            {p.wallpaper_url && <button type="button" className="btn btn-sm btn-ghost btn-danger" onClick={removeImage}>Supprimer mon image</button>}
          </div>
          <p className="faint" style={{ margin: 0 }}>JPG, PNG ou WEBP, 6 Mo maximum. L’image reste privée : vous seul la voyez.</p>
          <label className="field">Assombrir le fond pour mieux lire : {dim} %
            <input type="range" min="0" max="80" step="5" value={dim} onChange={(e) => setDim(Number(e.target.value))}
              onPointerUp={() => dim !== p.wallpaper_dim && patch({ wallpaper_dim: dim })} onKeyUp={() => dim !== p.wallpaper_dim && patch({ wallpaper_dim: dim })} />
          </label>
          <span className="field">Couleur de mes bulles
            <span className="bubble-swatches" role="radiogroup" aria-label="Couleur de mes bulles">
              {BUBBLES.map((c) => (
                <button key={c || 'default'} type="button" role="radio" aria-checked={(p.bubble_color || '') === c} title={c || 'Par défaut'}
                  className={`bubble-swatch ${(p.bubble_color || '') === c ? 'is-on' : ''} ${c ? '' : 'is-default'}`} style={c ? { background: c } : undefined}
                  onClick={() => patch({ bubble_color: c })} aria-label={c ? `Couleur ${c}` : 'Couleur par défaut'} />
              ))}
              <input type="color" className="bubble-picker" value={p.bubble_color || '#0f766e'} onChange={(e) => patch({ bubble_color: e.target.value })} aria-label="Autre couleur" />
            </span>
          </span>
          <button type="button" className="btn btn-sm" onClick={async () => { if (await patch({ apply_all: true })) setApplied(true) }}>
            <Icon name="check" size={16} /> {applied ? 'Appliqué à toutes les discussions' : 'Utiliser ce fond dans toutes mes discussions'}</button>
        </section>

        <section className="cs-section">
          <h3>Notifications et organisation</h3>
          <div className="row" style={{ flexWrap: 'wrap' }}>
            <button className="btn btn-sm" onClick={() => patch({ pinned: !p.pinned })}><Icon name="pin" size={16} />{p.pinned ? 'Désépingler' : 'Épingler'}</button>
            <button className="btn btn-sm" onClick={() => patch({ archived: !p.archived })}><Icon name="archive" size={16} />{p.archived ? 'Désarchiver' : 'Archiver'}</button>
          </div>
          <label className="field">Mettre en sourdine
            <select className="select" value="" onChange={(e) => e.target.value !== '' && patch({ mute_hours: Number(e.target.value) })}>
              <option value="">{p.muted ? `Jusqu’au ${new Date(p.muted_until).toLocaleString('fr-FR')}` : 'Non'}</option>
              {MUTES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
          <label className="field">Notifications de cette conversation
            <select className="select" value={p.notify} onChange={(e) => patch({ notify: e.target.value })}>
              <option value="all">Toutes</option><option value="none">Aucune</option></select></label>
          <label className="field">Son
            <span className="row"><select className="select" style={{ flex: 1 }} value={p.sound} onChange={(e) => { patch({ sound: e.target.value }); playTone(e.target.value, { force: true }) }}>
              {Object.entries(SOUND_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
              <button type="button" className="btn btn-sm" onClick={() => playTone(p.sound, { force: true })} aria-label="Écouter">▶</button></span></label>
        </section>
        {error && <div className="alert alert-error">{error}</div>}
      </div>
    </div>
  )
}

export function SearchPanel({ roomId, onClose, onOpen }) {
  const [q, setQ] = useState('')
  const [results, setResults] = useState([])
  useEscape(onClose)
  useEffect(() => {
    if (q.trim().length < 2) { setResults([]); return undefined }
    const id = setTimeout(() => {
      api.get(`/api/messages/search?q=${encodeURIComponent(q)}${roomId ? `&room_id=${roomId}` : ''}`).then((d) => setResults(d.results)).catch(() => {})
    }, 250)
    return () => clearTimeout(id)
  }, [q, roomId])
  const mark = (text) => {
    const i = text.toLowerCase().indexOf(q.toLowerCase())
    return i < 0 ? text.slice(0, 120) : <>{text.slice(Math.max(0, i - 40), i)}<mark>{text.slice(i, i + q.length)}</mark>{text.slice(i + q.length, i + q.length + 60)}</>
  }
  return (
    <div className="msg-search">
      <div className="row"><input className="input" autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder={roomId ? 'Rechercher dans cette conversation' : 'Rechercher dans tous les messages'} />
        <button className="icon-btn" onClick={onClose} aria-label="Fermer la recherche"><Icon name="close" size={18} /></button></div>
      {results.length > 0 && <ul className="msg-search-results">{results.map((m) => (
        <li key={m.id}><button type="button" onClick={() => onOpen(m)}>
          <small className="faint">{!roomId && <strong>{m.room_title} · </strong>}{m.sender} · {new Date(m.created_at).toLocaleString('fr-FR')}</small>
          <span>{mark(m.body || m.file_name || '')}</span></button></li>))}</ul>}
      {q.trim().length >= 2 && !results.length && <p className="faint" style={{ margin: 0 }}>Aucun résultat.</p>}
    </div>
  )
}
