// Group call (audio / video / screen sharing), free and peer-to-peer (WebRTC mesh).
// The server only relays the connection set-up; media goes directly between browsers.
// The newcomer calls everybody already present; people already present answer.
// The panel is mounted once for the whole app (lib/call.jsx), so the call survives page changes;
// it can be shrunk to a small bar, shown full screen, or put in a floating window (Picture-in-Picture).
// v8: audio or video calls, outgoing ringing / declined / no answer, camera switch, quality,
// connection-quality bars, who-is-speaking highlight, automatic reconnection, clear permission errors.
// v8.4: the conversation's Ilmova Board opens beside the videos (live for everyone in the call),
// and the board can also be sent as the video track, like a screen share.
import { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../lib/api'
import { playTone } from '../lib/sounds'
import Icon from './Icon'
import { holdWakeLock } from '../lib/wakelock'
import './call.css'

const BoardEditor = lazy(() => import('./board/BoardEditor'))
const LiveClassPanel = lazy(() => import('./LiveClassPanel'))

const H = { 'X-SVT-Request': '1', 'Content-Type': 'application/json' }
const QUALITY = {
  low: { label: 'Économie (données mobiles)', width: 320, height: 180, frameRate: 15, bitrate: 150_000 },
  medium: { label: 'Normale', width: 640, height: 360, frameRate: 24, bitrate: 600_000 },
  high: { label: 'HD', width: 1280, height: 720, frameRate: 30, bitrate: 1_800_000 },
}

function mediaError(e, wanted) {
  if (!window.isSecureContext) return 'Micro et caméra demandent HTTPS (ou http://localhost). Lancez le serveur avec « python app.py --lan --https ».'
  if (e?.name === 'NotAllowedError') return `Accès ${wanted} refusé. Autorisez-le dans les réglages du site (icône 🔒 à gauche de l’adresse), puis rejoignez à nouveau.`
  if (e?.name === 'NotFoundError' || e?.name === 'OverconstrainedError') return `Aucun${wanted === 'au micro' ? ' micro' : 'e caméra'} détecté${wanted === 'au micro' ? '' : 'e'} sur cet appareil.`
  if (e?.name === 'NotReadableError') return 'Le micro ou la caméra est déjà utilisé par une autre application.'
  return null
}

function Bars({ level }) {
  if (!level) return null
  const n = { good: 3, medium: 2, poor: 1 }[level]
  return (
    <span className={`call-bars q-${level}`} title={{ good: 'Bonne connexion', medium: 'Connexion moyenne', poor: 'Connexion faible' }[level]}>
      {[1, 2, 3].map((i) => <i key={i} className={i <= n ? 'on' : ''} />)}
    </span>
  )
}

// One person's picture. The video is never cropped (object-fit: contain); the tile reports the
// camera's real shape so the stage can size every tile to its picture (no black bands).
function Tile({ id, name, photo, stream, muted, mirrored, state, screen, quality, speaking, micOff, camOff, rect, onAspect, onClick, small, title }) {
  const ref = useRef(null)
  const hasVideo = !camOff && stream?.getVideoTracks().some((t) => t.readyState === 'live' && t.enabled && !t.muted)
  useEffect(() => {
    if (ref.current && ref.current.srcObject !== stream) ref.current.srcObject = stream || null
  }, [stream])
  useEffect(() => {
    const v = ref.current
    if (!v || !onAspect) return undefined
    const report = () => { if (v.videoWidth && v.videoHeight) onAspect(id, v.videoWidth / v.videoHeight) }
    report()
    v.addEventListener('loadedmetadata', report); v.addEventListener('resize', report)
    return () => { v.removeEventListener('loadedmetadata', report); v.removeEventListener('resize', report) }
  }, [id, onAspect, stream])
  const label = state === 'failed' ? 'connexion impossible' : state === 'reconnecting' ? 'reconnexion…'
    : state && state !== 'connected' ? 'connexion…' : ''
  const style = rect ? { width: rect.w, height: rect.h, ...(rect.x !== undefined ? { left: rect.x, top: rect.y } : {}) } : undefined
  return (
    <figure className={`call-tile ${hasVideo ? '' : 'no-video'} ${speaking ? 'speaking' : ''} ${small ? 'small' : ''} ${onClick ? 'clickable' : ''}`} style={style}
      onClick={onClick} title={title}>
      <video ref={ref} autoPlay playsInline muted={muted} className={`${mirrored && !screen ? 'mirrored' : ''} ${hasVideo ? 'has-video' : ''} ${muted ? 'self' : 'remote'}`} />
      {!hasVideo && (
        <span className="call-avatar" aria-hidden="true">{photo ? <img src={photo} alt="" /> : (name || '?').slice(0, 1).toUpperCase()}</span>
      )}
      <figcaption>{micOff && <Icon name="micOff" size={13} strokeWidth={2} />}<span>{name}{label ? ` · ${label}` : ''}</span></figcaption>
      <Bars level={quality} />
    </figure>
  )
}

// Biggest tiles that fit: for 2 people, side by side or one above the other (whichever shows the
// pictures larger for this screen and these cameras); for more, the best number of columns.
function fitLayout(W, H, ratios, gap) {
  const n = ratios.length
  if (!n || W < 10 || H < 10) return []
  const center = (rects, totalW, totalH) => rects.map((r) => ({ ...r, x: r.x + (W - totalW) / 2, y: r.y + (H - totalH) / 2 }))
  if (n === 1) {
    const a = ratios[0]; const w = Math.min(W, H * a); const h = w / a
    return center([{ x: 0, y: 0, w, h }], w, h)
  }
  if (n === 2) {
    const [a1, a2] = ratios
    const hRow = Math.min(H, (W - gap) / (a1 + a2))
    const wCol = Math.min(W, (H - gap) / (1 / a1 + 1 / a2))
    const rowArea = hRow * hRow * (a1 + a2)
    const colArea = wCol * wCol * (1 / a1 + 1 / a2)
    if (rowArea >= colArea) {
      const w1 = hRow * a1; const w2 = hRow * a2
      return center([{ x: 0, y: 0, w: w1, h: hRow }, { x: w1 + gap, y: 0, w: w2, h: hRow }], w1 + w2 + gap, hRow)
    }
    const h1 = wCol / a1; const h2 = wCol / a2
    return center([{ x: 0, y: 0, w: wCol, h: h1 }, { x: 0, y: h1 + gap, w: wCol, h: h2 }], wCol, h1 + h2 + gap)
  }
  const a = ratios.reduce((x, y) => x + y, 0) / n
  let best = null
  for (let cols = 1; cols <= n; cols++) {
    const rows = Math.ceil(n / cols)
    const w = Math.min((W - (cols - 1) * gap) / cols, ((H - (rows - 1) * gap) / rows) * a)
    if (!best || w > best.w) best = { cols, rows, w }
  }
  const { cols, rows, w } = best
  const h = w / a
  const out = []
  for (let i = 0; i < n; i++) {
    const r = Math.floor(i / cols)
    const inRow = r === rows - 1 ? n - cols * (rows - 1) : cols          // last row is centred
    const offset = (cols - inRow) * (w + gap) / 2
    out.push({ x: offset + (i % cols) * (w + gap), y: r * (h + gap), w, h })
  }
  return center(out, cols * w + (cols - 1) * gap, rows * h + (rows - 1) * gap)
}

// Size of an element that may appear later (callback ref + ResizeObserver).
function useSize() {
  const [size, setSize] = useState({ w: 0, h: 0 })
  const ro = useRef(null)
  const ref = useCallback((el) => {
    ro.current?.disconnect(); ro.current = null
    if (!el || typeof ResizeObserver === 'undefined') return
    ro.current = new ResizeObserver(([e]) => {
      const w = Math.round(e.contentRect.width); const h = Math.round(e.contentRect.height)
      setSize((s) => (s.w === w && s.h === h ? s : { w, h }))
    })
    ro.current.observe(el)
  }, [])
  useEffect(() => () => ro.current?.disconnect(), [])
  return [ref, size]
}

// Round call button (icon + label for screen readers, tooltip on computers).
function CBtn({ icon, label, onClick, off, danger, disabled, pressed, badge, big }) {
  return (
    <button type="button" className={`cbtn ${off ? 'off' : ''} ${danger ? 'danger' : ''} ${big ? 'big' : ''}`} onClick={onClick} disabled={disabled}
      aria-label={label} title={label} aria-pressed={pressed}>
      <Icon name={icon} size={danger ? 26 : 22} strokeWidth={danger ? 1.6 : icon === 'moreH' ? 3.2 : 1.9} />
      {badge ? <b className="cbtn-badge">{badge}</b> : null}
    </button>
  )
}

const fmt = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`

export default function CallPanel({ roomId, title, href, kind = 'video', minimized = false, onMinimize = () => {}, onClose }) {
  const [phase, setPhase] = useState('joining')          // joining | live | error | ended | declined | noanswer
  const [error, setError] = useState(null)
  const [warning, setWarning] = useState(null)
  const [peers, setPeers] = useState({})                 // id -> {name, stream, state, quality, speaking}
  const [mic, setMic] = useState(true)
  const [cam, setCam] = useState(kind === 'video')
  const [sharing, setSharing] = useState(false)
  const [localStream, setLocalStream] = useState(null)
  const [ringing, setRinging] = useState([])             // people being rung by my call
  const [quality, setQuality] = useState('medium')
  const [cams, setCams] = useState(0)
  const [elapsed, setElapsed] = useState(0)
  const [full, setFull] = useState(false)
  const [selfSpeaking, setSelfSpeaking] = useState(false)
  const [board, setBoard] = useState(null)               // {id, title} of the conversation's board
  const [boardOpen, setBoardOpen] = useState(false)
  const [boardNotice, setBoardNotice] = useState(null)   // someone opened the board: {id, title, name}
  const [boardLive, setBoardLive] = useState(false)      // the board is my outgoing video
  const boardCanvas = useRef(null)
  const [live, setLive] = useState(null)                 // live classroom on this call: {id, role, settings, board_id}
  const [livePanel, setLivePanel] = useState(() => typeof window === 'undefined' || window.innerWidth > 760)
  const [liveBadge, setLiveBadge] = useState(0)
  const control = useRef(null)
  const ctx = useRef({ pcs: {}, pending: {}, names: {}, local: null, camTrack: null, screenTrack: null, callId: null, me: null, ice: [], es: null, facing: 'user', answeredAt: null })
  const root = useRef(null)
  const [, force] = useState(0)

  const updatePeer = (id, patch) => setPeers((p) => ({ ...p, [id]: { ...(p[id] || {}), ...patch } }))
  const known = useRef(new Set()) // ids the server says are in the call
  const dropPeer = (id) => {
    const c = ctx.current
    c.pcs[id]?.close()
    delete c.pcs[id]; delete c.pending[id]
    setPeers((p) => { const n = { ...p }; delete n[id]; return n })
  }
  const send = (to, kind_, payload) => fetch(`/api/calls/${ctx.current.callId}/signal`, {
    method: 'POST', headers: H, credentials: 'same-origin', body: JSON.stringify({ to, kind: kind_, payload }),
  }).catch(() => {})

  const videoTrack = () => ctx.current.screenTrack || ctx.current.camTrack || null
  const audioTrack = () => ctx.current.local?.getAudioTracks()[0] || null
  // v9.1: tell the others when my camera / micro is off, so they see my picture or my initial (not a black frame)
  const myState = () => ({ cam: !!(ctx.current.screenTrack || ctx.current.camTrack?.enabled), mic: !!ctx.current.local?.getAudioTracks()[0]?.enabled })
  const sendState = (only) => { const st = myState(); (only ? [only] : Object.keys(ctx.current.pcs)).forEach((id) => send(Number(id), 'state', st)) }

  const applyBitrate = (pc) => {
    const max = QUALITY[ctx.current.quality || 'medium']?.bitrate
    pc.getSenders().filter((s) => s.track?.kind === 'video').forEach((s) => {
      try {
        const p = s.getParameters()
        if (!p.encodings?.length) p.encodings = [{}]
        p.encodings[0].maxBitrate = ctx.current.screenTrack ? Math.max(max, 1_200_000) : max
        s.setParameters(p).catch(() => {})
      } catch { /* not supported */ }
    })
  }

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const makePc = useCallback((id) => {
    const c = ctx.current
    const pc = new RTCPeerConnection({ iceServers: c.ice })
    c.pcs[id] = pc
    c.pending[id] = []
    const remote = new MediaStream()
    updatePeer(id, { name: c.names[id] || '…', stream: remote, state: 'new' })
    pc.onicecandidate = (e) => e.candidate && send(id, 'candidate', e.candidate.toJSON())
    pc.ontrack = (e) => {
      remote.addTrack(e.track)
      e.track.onunmute = () => force((n) => n + 1)
      e.track.onmute = () => force((n) => n + 1)
      updatePeer(id, { stream: remote })
    }
    pc.onconnectionstatechange = () => {
      const st = pc.connectionState
      if (st === 'connected') {
        if (!c.answeredAt) c.answeredAt = Date.now()
        applyBitrate(pc)
        sendState(id)
      }
      updatePeer(id, { state: st })
      if (c.pcs[id] !== pc) return
      // Someone the server no longer lists and whose connection broke has really left.
      if (['failed', 'closed'].includes(st) && !known.current.has(id)) { dropPeer(id); return }
      // Network change (Wi-Fi → 4G…): one side (the smaller id) rebuilds the connection.
      if (st === 'failed' && known.current.has(id)) {
        updatePeer(id, { state: 'reconnecting' })
        if (c.me < id) setTimeout(() => { if (c.pcs[id] === pc) { dropPeer(id); c.callPeer?.(id) } }, 800)
      }
    }
    return pc
  }, [])

  const callPeer = useCallback(async (id) => {
    const pc = makePc(id)
    pc.addTransceiver(audioTrack() || 'audio', { direction: 'sendrecv' })
    pc.addTransceiver(videoTrack() || 'video', { direction: 'sendrecv' })
    await pc.setLocalDescription(await pc.createOffer())
    send(id, 'offer', pc.localDescription.toJSON())
  }, [makePc])
  ctx.current.callPeer = callPeer

  const onSignal = useCallback(async ({ from, kind: k, payload }) => {
    const c = ctx.current
    try {
      if (k === 'offer') {
        if (c.pcs[from]) dropPeer(from)
        const pc = makePc(from)
        await pc.setRemoteDescription(payload)
        for (const t of pc.getTransceivers()) {
          t.direction = 'sendrecv'
          const kindOf = t.receiver.track.kind
          await t.sender.replaceTrack(kindOf === 'audio' ? audioTrack() : videoTrack())
        }
        await pc.setLocalDescription(await pc.createAnswer())
        send(from, 'answer', pc.localDescription.toJSON())
        for (const cand of c.pending[from].splice(0)) await pc.addIceCandidate(cand)
      } else if (k === 'answer') {
        const pc = c.pcs[from]
        if (pc && pc.signalingState === 'have-local-offer') {
          await pc.setRemoteDescription(payload)
          for (const cand of c.pending[from].splice(0)) await pc.addIceCandidate(cand)
        }
      } else if (k === 'bye') {
        known.current.delete(from)
        dropPeer(from)
      } else if (k === 'decline') {
        setRinging((r) => {
          const left = r.filter((x) => x.user_id !== from)
          if (left.length === 0 && Object.keys(c.pcs).length === 0) {
            setWarning(`${payload?.name || 'Votre correspondant'} a refusé l’appel.`); setPhase('declined')
          }
          return left
        })
      } else if (k === 'control') {
        control.current?.(payload)
      } else if (k === 'state') {
        if (payload && typeof payload === 'object') updatePeer(from, { camOff: payload.cam === false, micOff: payload.mic === false })
      } else if (k === 'board') {
        if (payload?.id) { setBoard({ id: payload.id, title: payload.title }); setBoardNotice(payload) }
      } else if (k === 'candidate') {
        const pc = c.pcs[from]
        if (!pc) return
        if (pc.remoteDescription) await pc.addIceCandidate(payload)
        else c.pending[from].push(payload)
      }
    } catch (e) {
      console.warn('call signal', e)
    }
  }, [makePc])

  // join + media
  useEffect(() => {
    const c = ctx.current
    let cancelled = false
    let retry = null

    const listen = (cursor) => {
      c.es?.close()
      const es = new EventSource(`/api/calls/${c.callId}/stream?after=${cursor}`, { withCredentials: true })
      c.es = es
      es.onmessage = (e) => {
        const msg = JSON.parse(e.data)
        if (msg.type === 'ended') {
          es.close()
          if (c.stopped) return
          if (msg.reason === 'left' && !cancelled) { retry = setTimeout(() => connect(true), 500); return }
          setPhase((p) => (p === 'declined' || p === 'noanswer' ? p : 'ended')); return
        }
        if (msg.type === 'participants') {
          const ids = new Set(msg.participants.map((p) => p.user_id))
          known.current = ids
          if (ids.size) setRinging((r) => r.filter((x) => !ids.has(x.user_id)))
          msg.participants.forEach((p) => { c.names[p.user_id] = p.name; if (c.pcs[p.user_id]) updatePeer(p.user_id, { name: p.name }) })
          // A peer missing from the list but still connected is kept: the media flows directly between
          // browsers, and its presence may only be late (phone asleep, network change).
          Object.entries(c.pcs).filter(([id, pc]) => !ids.has(Number(id)) && pc.connectionState !== 'connected')
            .forEach(([id]) => dropPeer(Number(id)))
        } else if (msg.type === 'signal') {
          onSignal(msg)
        }
      }
    }

    const connect = async (again = false) => {
      try {
        const d = await api.post(`/api/calls/rooms/${roomId}/join`, { kind })
        if (cancelled) return
        c.callId = d.call.id; c.me = d.me; c.ice = d.ice_servers
        if (d.live) {
          setLive(d.live)
          if (!again && d.live.role === 'student' && (d.live.settings.start_muted || !d.live.settings.students_mic)) {
            const t = c.local?.getAudioTracks()[0]
            if (t) { t.enabled = false; setMic(false) }
          }
          if (d.live.role === 'student' && !d.live.settings.students_cam && c.camTrack) { c.camTrack.enabled = false; setCam(false) }
          if (!again && d.live.board_id) { setBoard({ id: d.live.board_id, title: d.live.title }); setBoardOpen(true) }
        }
        known.current = new Set(d.call.participants.map((p) => p.user_id))
        d.call.participants.forEach((p) => { c.names[p.user_id] = p.name })
        if (!again && d.call.started_by === d.me && d.call.participants.length === 0) setRinging(d.ringing || [])
        setPhase('live')
        listen(d.cursor)
        for (const p of d.call.participants) {
          if (again && c.pcs[p.user_id]?.connectionState === 'connected') continue
          if (c.pcs[p.user_id]) dropPeer(p.user_id)
          await callPeer(p.user_id)
        }
      } catch (e) {
        if (again) { setPhase('ended'); return }
        setError(e.message || 'Impossible de rejoindre l’appel.'); setPhase('error')
      }
    }

    ;(async () => {
      let local = null
      const audio = { echoCancellation: true, noiseSuppression: true, autoGainControl: true }
      const q = QUALITY.medium
      try {
        local = await navigator.mediaDevices.getUserMedia(kind === 'video'
          ? { audio, video: { width: { ideal: q.width }, height: { ideal: q.height }, frameRate: { ideal: q.frameRate }, facingMode: 'user' } }
          : { audio })
      } catch (e1) {
        try {
          local = await navigator.mediaDevices.getUserMedia({ audio }); setCam(false)
          if (kind === 'video') setWarning(mediaError(e1, 'à la caméra') || 'Caméra indisponible : appel en audio.')
        } catch (e2) {
          local = new MediaStream(); setMic(false); setCam(false)
          setWarning(mediaError(e2, 'au micro') || 'Micro indisponible : vous pouvez écouter et voir les autres.')
        }
      }
      if (cancelled) { local.getTracks().forEach((t) => t.stop()); return }
      c.local = local
      c.camTrack = local.getVideoTracks()[0] || null
      setLocalStream(local)
      navigator.mediaDevices.enumerateDevices?.().then((list) => setCams(list.filter((x) => x.kind === 'videoinput').length)).catch(() => {})
      await connect()
    })()

    // Back from the background: if the event stream was cut, reopen it right away.
    const onVisible = () => {
      if (document.visibilityState === 'visible' && c.callId && c.es && c.es.readyState === EventSource.CLOSED && !cancelled) connect(true)
    }
    const onOnline = () => { if (c.callId && !cancelled) connect(true) }
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('online', onOnline)
    const leave = () => {
      if (!c.callId) return
      fetch(`/api/calls/${c.callId}/leave`, { method: 'POST', headers: H, credentials: 'same-origin', keepalive: true }).catch(() => {})
    }
    window.addEventListener('pagehide', leave)
    return () => {
      cancelled = true
      clearTimeout(retry)
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('online', onOnline)
      window.removeEventListener('pagehide', leave)
      leave()
      c.es?.close()
      Object.values(c.pcs).forEach((pc) => pc.close())
      c.local?.getTracks().forEach((t) => t.stop())
      c.screenTrack?.stop()
      c.pcs = {}
      if (document.pictureInPictureElement) document.exitPictureInPicture().catch(() => {})
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {})
    }
  }, [roomId, kind, callPeer, onSignal])

  // Keep the screen awake during the call (where the browser allows it).
  useEffect(() => (phase === 'live' ? holdWakeLock('call') : undefined), [phase])

  // Outgoing ringing: ringback tone, then "no answer" after the ring time.
  const list = Object.entries(peers)
  const waiting = phase === 'live' && ringing.length > 0 && list.length === 0
  useEffect(() => {
    if (!waiting) return undefined
    const t = setInterval(() => playTone('pop'), 3000)
    const stop = setTimeout(() => { setWarning('Pas de réponse.'); setPhase('noanswer') }, 45_000)
    return () => { clearInterval(t); clearTimeout(stop) }
  }, [waiting])
  useEffect(() => {
    if (phase !== 'declined' && phase !== 'noanswer') return undefined
    const t = setTimeout(onClose, 3500)
    return () => clearTimeout(t)
  }, [phase, onClose])

  // Duration since the first connection.
  useEffect(() => {
    if (phase !== 'live') return undefined
    const t = setInterval(() => { const a = ctx.current.answeredAt; setElapsed(a ? Math.floor((Date.now() - a) / 1000) : 0) }, 1000)
    return () => clearInterval(t)
  }, [phase])

  // Connection quality (round-trip time + lost packets) and who is speaking.
  useEffect(() => {
    if (phase !== 'live') return undefined
    const last = {}
    const t = setInterval(async () => {
      for (const [id, pc] of Object.entries(ctx.current.pcs)) {
        try {
          const stats = await pc.getStats()
          let rtt = null; let lost = 0; let got = 0; let level = 0
          stats.forEach((s) => {
            if (s.type === 'candidate-pair' && s.nominated && s.currentRoundTripTime != null) rtt = s.currentRoundTripTime
            if (s.type === 'inbound-rtp') { lost += s.packetsLost || 0; got += s.packetsReceived || 0 }
            if (s.type === 'inbound-rtp' && s.kind === 'audio' && s.audioLevel != null) level = s.audioLevel
          })
          const prev = last[id] || { lost: 0, got: 0 }
          const dl = lost - prev.lost; const dg = got - prev.got
          last[id] = { lost, got }
          const loss = dg + dl > 0 ? dl / (dg + dl) : 0
          const q = rtt == null ? null : rtt < 0.25 && loss < 0.03 ? 'good' : rtt < 0.6 && loss < 0.1 ? 'medium' : 'poor'
          updatePeer(Number(id), { quality: q, speaking: level > 0.04 })
        } catch { /* closed meanwhile */ }
      }
    }, 1000)
    return () => clearInterval(t)
  }, [phase])

  // my own speaking indicator (local analyser, nothing sent anywhere)
  useEffect(() => {
    const track = localStream?.getAudioTracks()[0]
    if (!track || phase !== 'live') return undefined
    let ac
    try { ac = new (window.AudioContext || window.webkitAudioContext)() } catch { return undefined }
    const src = ac.createMediaStreamSource(new MediaStream([track]))
    const an = ac.createAnalyser(); an.fftSize = 512; src.connect(an)
    const buf = new Uint8Array(an.fftSize)
    const t = setInterval(() => {
      an.getByteTimeDomainData(buf)
      let sum = 0
      for (const v of buf) sum += ((v - 128) / 128) ** 2
      setSelfSpeaking(track.enabled && Math.sqrt(sum / buf.length) > 0.04)
    }, 250)
    return () => { clearInterval(t); ac.close().catch(() => {}) }
  }, [localStream, phase])

  // the page can make room for the small call bar (messages.css)
  useEffect(() => {
    document.body.classList.toggle('call-minimized', minimized)
    return () => document.body.classList.remove('call-minimized')
  }, [minimized])

  // fullscreen state follows the browser (Esc leaves it)
  useEffect(() => {
    const on = () => setFull(Boolean(document.fullscreenElement))
    document.addEventListener('fullscreenchange', on)
    return () => document.removeEventListener('fullscreenchange', on)
  }, [])

  const replaceVideo = (track) => Object.values(ctx.current.pcs).forEach((pc) => {
    pc.getTransceivers().filter((t) => (t.receiver.track?.kind === 'video')).forEach((t) => t.sender.replaceTrack(track))
    applyBitrate(pc)
  })
  const refreshLocal = () => {
    const c = ctx.current
    const v = c.screenTrack || c.camTrack
    setLocalStream(new MediaStream([...(v ? [v] : []), ...(c.local?.getAudioTracks() || [])]))
  }
  const toggleMic = () => { const t = audioTrack(); if (t && !(micLocked && !t.enabled)) { t.enabled = !t.enabled; setMic(t.enabled); sendState() } }
  const openCamera = async (constraints) => {
    const q = QUALITY[ctx.current.quality || 'medium']
    const s = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: q.width }, height: { ideal: q.height }, frameRate: { ideal: q.frameRate }, ...constraints } })
    return s.getVideoTracks()[0]
  }
  const toggleCam = async () => {
    const c = ctx.current
    if (camLocked && !(c.camTrack?.enabled)) return
    if (!c.camTrack) {                                  // audio call → turn the camera on
      try {
        const track = await openCamera({ facingMode: c.facing })
        c.camTrack = track
        c.local?.addTrack(track)
        if (!c.screenTrack) replaceVideo(track)
        setCam(true); setWarning(null); refreshLocal(); sendState()
        navigator.mediaDevices.enumerateDevices?.().then((l) => setCams(l.filter((x) => x.kind === 'videoinput').length)).catch(() => {})
      } catch (e) { setWarning(mediaError(e, 'à la caméra') || 'Caméra indisponible.') }
      return
    }
    c.camTrack.enabled = !c.camTrack.enabled; setCam(c.camTrack.enabled); force((n) => n + 1); sendState()
  }
  const switchCamera = async () => {
    const c = ctx.current
    if (!c.camTrack) return
    try {
      const devices = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'videoinput')
      const current = c.camTrack.getSettings().deviceId
      let track
      if (devices.length > 1 && devices.some((d) => d.deviceId)) {
        const i = devices.findIndex((d) => d.deviceId === current)
        track = await openCamera({ deviceId: { exact: devices[(i + 1) % devices.length].deviceId } })
      } else {
        c.facing = c.facing === 'user' ? 'environment' : 'user'
        track = await openCamera({ facingMode: { exact: c.facing } })
      }
      const enabled = c.camTrack.enabled
      c.local?.removeTrack(c.camTrack); c.camTrack.stop()
      track.enabled = enabled
      c.camTrack = track; c.local?.addTrack(track)
      c.facing = track.getSettings().facingMode || c.facing
      if (!c.screenTrack) replaceVideo(track)
      refreshLocal()
    } catch (e) { setWarning(mediaError(e, 'à la caméra') || 'Impossible de changer de caméra.') }
  }
  const changeQuality = (q) => {
    setQuality(q); ctx.current.quality = q
    const spec = QUALITY[q]
    ctx.current.camTrack?.applyConstraints({ width: { ideal: spec.width }, height: { ideal: spec.height }, frameRate: { ideal: spec.frameRate } }).catch(() => {})
    Object.values(ctx.current.pcs).forEach(applyBitrate)
  }
  const stopShare = () => {
    const c = ctx.current
    clearInterval(c.boardTick)
    c.screenTrack?.stop(); c.screenTrack = null
    replaceVideo(c.camTrack); setSharing(false); setBoardLive(false); sendState()
    refreshLocal()
  }
  const share = async () => {
    if (sharing) { stopShare(); return }
    if (boardLive) stopShare()
    try {
      const display = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: { ideal: 15 } }, audio: false })
      const track = display.getVideoTracks()[0]
      try { track.contentHint = 'detail' } catch { /* old browser */ }
      ctx.current.screenTrack = track
      track.onended = stopShare
      replaceVideo(track); setSharing(true); sendState()
      refreshLocal()
    } catch { /* user cancelled the picker */ }
  }
  const canShare = !!navigator.mediaDevices?.getDisplayMedia

  // ---- live classroom: orders from the teacher (sent by the server), and the student's limits
  const liveStudent = live?.role === 'student'
  const micLocked = liveStudent && !live.settings.students_mic
  const camLocked = liveStudent && !live.settings.students_cam
  const hardStop = (message) => {
    const c = ctx.current
    c.stopped = true
    c.es?.close()
    Object.values(c.pcs).forEach((pc) => pc.close()); c.pcs = {}
    c.local?.getTracks().forEach((t) => t.stop()); c.screenTrack?.stop()
    setPeers({}); setLocalStream(null); setBoardOpen(false)
    setWarning(message); setPhase('ended')
    setTimeout(() => actions.current.onClose(), 5000)
  }
  control.current = (p) => {
    if (p?.action === 'mute') {
      const t = audioTrack()
      if (t?.enabled) { t.enabled = false; setMic(false); sendState(); setWarning('🔇 Le professeur a coupé votre micro.') }
    } else if (p?.action === 'kick') hardStop('Le professeur vous a retiré de la classe en direct.')
    else if (p?.action === 'end') hardStop('Le professeur a terminé la classe en direct. Merci de votre participation !')
  }
  const onLiveSession = useCallback((sess) => {
    setLive((l) => (l ? { ...l, settings: sess.settings, title: sess.title } : l))
    setLiveBadge((sess.waiting || 0) + (sess.hands || 0))
  }, [])
  useEffect(() => {                                   // the teacher turned students' mic / camera off
    if (micLocked) { const t = audioTrack(); if (t?.enabled) { t.enabled = false; setMic(false) } }
    if (camLocked && ctx.current.camTrack?.enabled) { ctx.current.camTrack.enabled = false; setCam(false) }
  }, [micLocked, camLocked]) // eslint-disable-line react-hooks/exhaustive-deps

  // ---- Ilmova Board of this conversation
  const openBoard = async () => {
    if (boardOpen) { setBoardOpen(false); if (boardLive) stopShare(); return }
    try {
      let b = board || (await api.get(`/api/boards/room/${roomId}`)).board
      if (!b) b = (await api.post('/api/boards', { room_id: roomId, title: `Tableau · ${title}`.slice(0, 120), background: 'grid' })).board
      setBoard({ id: b.id, title: b.title }); setBoardOpen(true); setBoardNotice(null)
      Object.keys(ctx.current.pcs).forEach((id) => send(Number(id), 'board', { id: b.id }))
    } catch (e) { setWarning(e.message || 'Tableau indisponible.') }
  }
  const onBoardCanvas = useCallback((el) => { boardCanvas.current = el }, [])
  const canBoardVideo = typeof HTMLCanvasElement !== 'undefined' && 'captureStream' in HTMLCanvasElement.prototype
  const shareBoard = () => {
    if (boardLive) { stopShare(); return }
    const el = boardCanvas.current
    if (!el) return
    if (sharing) stopShare()
    const track = el.captureStream(12).getVideoTracks()[0]
    if (!track) return
    try { track.contentHint = 'detail' } catch { /* old browser */ }
    const c = ctx.current
    c.screenTrack = track
    c.boardTick = setInterval(() => track.requestFrame?.(), 1000)   // newcomers get a picture without waiting for a stroke
    replaceVideo(track); setBoardLive(true); refreshLocal()
  }
  useEffect(() => () => clearInterval(ctx.current.boardTick), [])
  const toggleFull = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen()
      else await root.current?.requestFullscreen()
    } catch { /* refused (iPhone: use the video's own full screen) */ }
  }
  const canFull = typeof document !== 'undefined' && document.fullscreenEnabled

  // System media controls (Chrome / Edge / Android notification): hang up, mute, camera.
  const actions = useRef({})
  actions.current = { toggleMic, toggleCam, onClose }
  useEffect(() => {
    const ms = navigator.mediaSession
    if (!ms || phase !== 'live') return undefined
    try { ms.metadata = new window.MediaMetadata({ title: `Appel · ${title}`, artist: 'Ilmova' }) } catch { /* old browser */ }
    const set = (name, fn) => { try { ms.setActionHandler(name, fn) } catch { /* action not supported here */ } }
    set('hangup', () => actions.current.onClose())
    set('togglemicrophone', () => actions.current.toggleMic())
    set('togglecamera', () => actions.current.toggleCam())
    return () => { ['hangup', 'togglemicrophone', 'togglecamera'].forEach((n) => set(n, null)); try { ms.metadata = null } catch { /* ignore */ } }
  }, [phase, title])
  useEffect(() => {
    const ms = navigator.mediaSession
    try { ms?.setMicrophoneActive?.(mic) } catch { /* ignore */ }
    try { ms?.setCameraActive?.(cam) } catch { /* ignore */ }
  }, [mic, cam])

  const pipSupported = typeof document !== 'undefined' && document.pictureInPictureEnabled
  const pip = async () => {
    try {
      if (document.pictureInPictureElement) { await document.exitPictureInPicture(); return }
      const v = document.querySelector('.call-overlay video.remote.has-video') || document.querySelector('.call-overlay video.has-video')
      if (v) await v.requestPictureInPicture()
    } catch { /* refused by the browser */ }
  }
  const anyVideo = Object.values(peers).some((p) => p.stream?.getVideoTracks().some((t) => t.readyState === 'live' && !t.muted)) || !!localStream?.getVideoTracks().length

  // ---- v9.1 stage layout: tiles sized to their camera picture, never cropped
  const stage = useRef(null)
  const [stageRef, stageSize] = useSize()
  const setStage = useCallback((el) => { stage.current = el; stageRef(el) }, [stageRef])
  const [aspects, setAspects] = useState({})
  const onAspect = useCallback((id, r) => setAspects((a) => (Math.abs((a[id] || 0) - r) < 0.01 ? a : { ...a, [id]: r })), [])
  const [layout, setLayout] = useState('split')          // split | pip (1:1 calls)
  const [swapped, setSwapped] = useState(false)          // pip: my picture large
  const [corner, setCorner] = useState('br')
  const [more, setMore] = useState(false)
  const moreRef = useRef(null)
  useEffect(() => {
    if (!more) return undefined
    const away = (e) => { if (!moreRef.current?.contains(e.target)) setMore(false) }
    const key = (e) => { if (e.key === 'Escape') setMore(false) }
    document.addEventListener('pointerdown', away); window.addEventListener('keydown', key)
    return () => { document.removeEventListener('pointerdown', away); window.removeEventListener('keydown', key) }
  }, [more])

  const status = phase === 'joining' ? 'Connexion…'
    : waiting ? 'Sonnerie…'
      : phase === 'live' ? (list.length ? (elapsed ? fmt(elapsed) : 'Connexion…') + (list.length > 1 ? ` · ${list.length + 1} participants` : '') : 'En attente…')
        : phase === 'declined' ? 'Appel refusé' : phase === 'noanswer' ? 'Pas de réponse' : phase === 'ended' ? 'Appel terminé' : ''
  const meName = `Vous${sharing ? ' (écran partagé)' : boardLive ? ' (tableau partagé)' : ''}`
  // the other people first (top / left), my own picture last
  const tiles = [
    ...list.map(([id, p]) => ({ id, name: p.name, stream: p.stream, state: p.state, quality: p.quality, speaking: p.speaking, camOff: p.camOff, micOff: p.micOff })),
    { id: 'me', name: meName, stream: localStream, muted: true, mirrored: ctx.current.facing === 'user', screen: sharing || boardLive, speaking: selfSpeaking, micOff: !mic },
  ]
  const videoOf = (t) => !t.camOff && t.stream?.getVideoTracks().some((x) => x.readyState === 'live' && x.enabled && !x.muted)
  const oneToOne = tiles.length === 2 && !(boardOpen && board)
  const audioOnly = oneToOne && !tiles.some(videoOf)
  const ratioOf = (t, other) => (videoOf(t) ? (aspects[t.id] || 4 / 3) : other && videoOf(other) ? (aspects[other.id] || 4 / 3) : 1)
  const narrow = stageSize.w < 640
  let rects = {}
  let smallId = null
  if (!(boardOpen && board) && !audioOnly && stageSize.w) {
    const gap = narrow ? 6 : 10
    if (oneToOne && layout === 'pip') {
      const big = swapped ? tiles[1] : tiles[0]
      const small = swapped ? tiles[0] : tiles[1]
      const [r] = fitLayout(stageSize.w, stageSize.h, [ratioOf(big, small)], 0)
      const ra = ratioOf(small, big)
      let sw = Math.min(narrow ? stageSize.w * 0.3 : Math.min(280, stageSize.w * 0.24), stageSize.h * 0.32 * ra)
      sw = Math.max(sw, 84)
      const sh = sw / ra
      const m = narrow ? 10 : 16
      const x = corner.includes('r') ? stageSize.w - sw - m : m
      const y = corner.includes('b') ? stageSize.h - sh - m : m
      rects = { [big.id]: r, [small.id]: { x, y, w: sw, h: sh } }
      smallId = small.id
    } else {
      const ratios = tiles.map((t, i) => ratioOf(t, tiles.length === 2 ? tiles[1 - i] : null))
      fitLayout(stageSize.w, stageSize.h, ratios, gap).forEach((r, i) => { rects[tiles[i].id] = r })
    }
  }
  // drag the small picture to any corner (pip)
  const drag = useRef(null)
  const onSmallPointer = (e) => {
    if (e.button && e.button !== 0) return
    const box = stage.current?.getBoundingClientRect()
    if (!box) return
    drag.current = { moved: false, x0: e.clientX, y0: e.clientY }
    const move = (ev) => { if (Math.hypot(ev.clientX - drag.current.x0, ev.clientY - drag.current.y0) > 8) drag.current.moved = true }
    const up = (ev) => {
      window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up)
      if (drag.current.moved) {
        const right = ev.clientX - box.left > box.width / 2
        const bottom = ev.clientY - box.top > box.height / 2
        setCorner(`${bottom ? 'b' : 't'}${right ? 'r' : 'l'}`)
      } else setSwapped((v) => !v)
    }
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up)
  }
  const peerTile = tiles[0]
  const callName = live ? live.title : title
  const camLabel = cam ? 'Désactiver la caméra' : ctx.current.camTrack ? 'Activer la caméra' : 'Activer la caméra'

  return (
    <div ref={root} className={`call-overlay ${minimized ? 'minimized' : ''}`} role={minimized ? 'region' : 'dialog'} aria-modal={minimized ? undefined : true} aria-label={`Appel : ${title}`}>
      {minimized && (
        <div className="call-mini">
          <button type="button" className="call-mini-main" onClick={() => onMinimize(false)} aria-label="Agrandir l’appel">
            <span className="call-mini-dot" aria-hidden="true" />
            <span className="call-mini-text"><strong>{title}</strong><small>{status}</small></span>
          </button>
          <button className={`cbtn sm ${mic ? '' : 'off'}`} onClick={toggleMic} aria-pressed={!mic} disabled={!audioTrack()} aria-label={mic ? 'Couper le micro' : 'Rétablir le micro'}><Icon name={mic ? 'mic' : 'micOff'} size={18} /></button>
          {pipSupported && anyVideo && <button className="cbtn sm" onClick={pip} aria-label="Fenêtre flottante"><Icon name="pip" size={18} /></button>}
          <button className="cbtn sm" onClick={() => onMinimize(false)} aria-label="Agrandir l’appel"><Icon name="expand" size={18} /></button>
          <button className="cbtn sm danger" onClick={onClose} aria-label="Quitter l’appel"><Icon name="hangup" size={20} /></button>
        </div>
      )}
      <div className={`call-full ${waiting ? 'is-ringing' : ''} ${audioOnly ? 'is-audio' : ''}`} inert={minimized || undefined}>
        <header className="call-head">
          <button type="button" className="cbtn ghost" onClick={() => onMinimize(true)} aria-label="Réduire l’appel" title="Réduire (l’appel continue)"><Icon name="chevronDown" size={22} strokeWidth={2} /></button>
          <div className="call-title">
            <strong>{live && <span className="live-dot" aria-hidden="true" />} {callName}</strong>
            <span aria-live="polite">{live ? 'Classe en direct · ' : ''}{status}</span>
          </div>
          <div className="call-head-actions">
            {href && <Link className="cbtn ghost" to={href} onClick={() => onMinimize(true)} aria-label="Ouvrir la conversation" title="Conversation"><Icon name="chat" size={20} /></Link>}
            {canFull && <button type="button" className="cbtn ghost" onClick={toggleFull} aria-pressed={full} aria-label={full ? 'Quitter le plein écran' : 'Plein écran'} title={full ? 'Quitter le plein écran' : 'Plein écran'}><Icon name={full ? 'shrink' : 'expand'} size={19} /></button>}
          </div>
        </header>
        <div className="call-toasts">
          {phase === 'error' && <div className="call-toast error" role="alert">{error}</div>}
          {warning && <div className="call-toast" role="status">{warning}</div>}
          {phase === 'ended' && <div className="call-toast" role="status">L’appel est terminé.</div>}
          {boardNotice && !boardOpen && (
            <div className="call-toast" role="status">
              <span>{boardNotice.name} a ouvert le tableau « {boardNotice.title} ».</span>
              <button className="btn btn-sm btn-primary" onClick={openBoard}>Voir</button>
              <button className="cbtn sm ghost" onClick={() => setBoardNotice(null)} aria-label="Fermer"><Icon name="close" size={16} /></button>
            </div>
          )}
        </div>
        {waiting ? (
          <div className="call-ringing">
            {cam && localStream && <Tile id="me-ring" name="Vous" stream={localStream} muted mirrored={ctx.current.facing === 'user'} />}
            <div className="call-ringing-card">
              <div className="call-ringing-avatar">{(ringing[0]?.name || '?').slice(0, 1).toUpperCase()}</div>
              <strong>{ringing.map((r) => r.name).join(', ')}</strong>
              <span>{kind === 'audio' && !cam ? 'Appel audio' : 'Appel vidéo'} · Ça sonne…</span>
            </div>
          </div>
        ) : (
          <div className={`call-body ${boardOpen && board ? 'with-board' : ''}`}>
            {boardOpen && board && (
              <section className="call-board" aria-label="Tableau de la conversation">
                <Suspense fallback={<div className="board-loading"><span className="spinner" /></div>}>
                  <BoardEditor boardId={board.id} compact onCanvas={onBoardCanvas} />
                </Suspense>
              </section>
            )}
            {audioOnly ? (
              <div className="call-audio">
                <div className={`call-audio-avatar ${peerTile.speaking ? 'speaking' : ''}`}>{(peerTile.name || '?').slice(0, 1).toUpperCase()}</div>
                <strong>{peerTile.name}</strong>
                <span>{peerTile.state && peerTile.state !== 'connected' ? 'Connexion…' : elapsed ? fmt(elapsed) : 'Appel audio'}</span>
                <Bars level={peerTile.quality} />
                {/* the streams still play (sound) */}
                <div className="call-hidden-media">{tiles.map((t) => <Tile key={t.id} {...t} />)}</div>
              </div>
            ) : boardOpen && board ? (
              <div className={`call-grid n${Math.min(tiles.length, 9)}`}>
                {tiles.map((t) => <Tile key={t.id} {...t} />)}
              </div>
            ) : (
              <div className={`call-stage ${layout === 'pip' && oneToOne ? 'pip' : ''}`} ref={setStage}>
                {tiles.map((t) => (
                  <Tile key={t.id} {...t} rect={rects[t.id]} onAspect={onAspect} small={t.id === smallId}
                    {...(t.id === smallId ? { onClick: undefined, title: 'Toucher pour agrandir, glisser pour déplacer' } : {})} />
                ))}
                {smallId && (
                  <button type="button" className="call-pip-handle" aria-label="Échanger les deux images"
                    style={{ left: rects[smallId].x, top: rects[smallId].y, width: rects[smallId].w, height: rects[smallId].h }}
                    onPointerDown={onSmallPointer} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setSwapped((v) => !v) } }} />
                )}
                {phase === 'live' && list.length === 0 && !waiting && (
                  <p className="call-wait">En attente des autres participants… Ils voient « Rejoindre l’appel » dans la conversation.</p>
                )}
              </div>
            )}
            {live && livePanel && phase === 'live' && (
              <Suspense fallback={null}>
                <LiveClassPanel sessionId={live.id} onSession={onLiveSession} onClose={() => setLivePanel(false)} />
              </Suspense>
            )}
          </div>
        )}
        <div className="call-controls" role="toolbar" aria-label="Commandes de l’appel">
          {cam && cams > 1 && <CBtn icon="flip" label="Changer de caméra (avant / arrière)" onClick={switchCamera} />}
          <CBtn icon={cam ? 'video' : 'videoOff'} label={camLocked && !cam ? 'Caméra bloquée par le professeur' : camLabel} onClick={toggleCam}
            off={!cam} pressed={!cam} disabled={camLocked && !cam} />
          <CBtn icon={mic ? 'mic' : 'micOff'} label={micLocked && !mic ? 'Micro bloqué par le professeur' : mic ? 'Couper le micro' : 'Rétablir le micro'} onClick={toggleMic}
            off={!mic} pressed={!mic} disabled={!audioTrack() || (micLocked && !mic)} />
          {live && !livePanel && <CBtn icon="users" label="Classe en direct" onClick={() => setLivePanel(true)} badge={liveBadge} />}
          <span className="call-more" ref={moreRef}>
            <CBtn icon="moreH" label="Plus d’options" onClick={() => setMore((v) => !v)} pressed={more} />
            {more && (
              <div className="call-more-menu" role="menu" onClick={(e) => { if (e.target.closest('button')) setMore(false) }}>
                {oneToOne && !audioOnly && (
                  <button role="menuitem" onClick={() => setLayout(layout === 'pip' ? 'split' : 'pip')}>
                    <Icon name={layout === 'pip' ? 'layout' : 'pip'} size={19} />{layout === 'pip' ? 'Deux images côte à côte' : 'Ma caméra en petit'}</button>
                )}
                {canShare && <button role="menuitem" onClick={share} disabled={phase !== 'live'}><Icon name="screen" size={19} />{sharing ? 'Arrêter le partage d’écran' : 'Partager l’écran'}</button>}
                <button role="menuitem" onClick={openBoard} disabled={phase !== 'live'}><Icon name="board" size={19} />{boardOpen ? 'Fermer le tableau' : 'Tableau SVT'}</button>
                {boardOpen && canBoardVideo && <button role="menuitem" onClick={shareBoard} title="Envoyer le tableau comme image vidéo (utile pour enregistrer ou pour un participant qui ne l’ouvre pas)"><Icon name="broadcast" size={19} />{boardLive ? 'Arrêter la diffusion' : 'Diffuser le tableau en vidéo'}</button>}
                {pipSupported && <button role="menuitem" onClick={pip} disabled={!anyVideo}><Icon name="pip" size={19} />Fenêtre flottante</button>}
                {cam && cams > 1 && <button role="menuitem" onClick={switchCamera}><Icon name="flip" size={19} />Changer de caméra</button>}
                {phase === 'live' && anyVideo && (
                  <label className="call-quality"><Icon name="gear" size={19} />Qualité
                    <select value={quality} onChange={(e) => changeQuality(e.target.value)} onClick={(e) => e.stopPropagation()}>
                      {Object.entries(QUALITY).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
                    </select></label>
                )}
                <p className="call-tip">L’appel continue si vous changez de page dans Ilmova. Sur téléphone, gardez l’onglet ouvert : certains téléphones coupent la caméra (et parfois le micro) d’une application en arrière-plan.</p>
              </div>
            )}
          </span>
          <CBtn icon="hangup" label={waiting ? 'Annuler l’appel' : 'Raccrocher'} onClick={onClose} danger />
        </div>
      </div>
    </div>
  )
}
