// Lesson video player.
// * Uploaded files: our own player (play/pause, seek, volume, speed 0.5x–2x, HD/SD, subtitles,
//   full screen, picture-in-picture, keyboard), resuming where the student stopped.
// * YouTube / Vimeo: the official embedded player (no download, no bypass), driven through its
//   documented postMessage interface for resume, speed and progress. The third-party player stays
//   inside its iframe: no YouTube or Vimeo script runs in the Ilmova page.
// Progress: the player counts seconds really played (seeks excluded) and the server checks them
// against its own clock, so skipping to the end does not complete a video.
import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from '../../lib/api'
import './video.css'

export const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 2]
const YT_ORIGIN = 'https://www.youtube-nocookie.com'
const VIMEO_ORIGIN = 'https://player.vimeo.com'
const H = { 'Content-Type': 'application/json', 'X-SVT-Request': '1' }
export const fmtTime = (s) => {
  if (!Number.isFinite(s) || s < 0) return '0:00'
  const h = Math.floor(s / 3600); const m = Math.floor((s % 3600) / 60); const sec = Math.floor(s % 60)
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}` : `${m}:${String(sec).padStart(2, '0')}`
}

/** Counts real playback and sends heartbeats (every 10 s, on pause and when leaving). */
function useWatchTracker(videoId, onProgress) {
  const t = useRef({ played: 0, lastPos: null, lastWall: null, position: 0, duration: 0, timer: null })
  const send = useCallback((keepalive = false) => {
    const s = t.current
    const played = Math.round(s.played * 10) / 10
    if (played <= 0 && !keepalive) return
    s.played = 0
    const body = JSON.stringify({ position: Math.round(s.position * 10) / 10, played, duration: Math.round(s.duration) })
    if (keepalive) { fetch(`/api/videos/${videoId}/progress`, { method: 'POST', headers: H, body, credentials: 'same-origin', keepalive: true }).catch(() => {}); return }
    api.post(`/api/videos/${videoId}/progress`, JSON.parse(body)).then((r) => onProgress?.(r)).catch(() => {})
  }, [videoId, onProgress])
  const tick = useCallback((position, playing, rate = 1, duration = 0) => {
    const s = t.current
    const now = performance.now()
    if (duration) s.duration = duration
    if (playing && s.lastPos != null && s.lastWall != null) {
      const dPos = position - s.lastPos
      const dWall = (now - s.lastWall) / 1000
      if (dPos > 0 && dPos <= dWall * Math.max(rate, 1) + 1.5) s.played += dPos      // normal playback, not a seek
    }
    s.lastPos = position; s.lastWall = playing ? now : null; s.position = position
  }, [])
  useEffect(() => {
    const s = t.current
    s.timer = setInterval(() => send(false), 10_000)
    const leave = () => send(true)
    window.addEventListener('pagehide', leave)
    return () => { clearInterval(s.timer); window.removeEventListener('pagehide', leave); if (s.played > 0) send(true) }
  }, [send])
  return { tick, flush: () => send(false) }
}

// --------------------------------------------------------------------------- uploaded file
function FilePlayer({ video, start, onProgress }) {
  const box = useRef(null)
  const el = useRef(null)
  const [playing, setPlaying] = useState(false)
  const [time, setTime] = useState(0)
  const [dur, setDur] = useState(video.duration || 0)
  const [buffered, setBuffered] = useState(0)
  const [volume, setVolume] = useState(1)
  const [muted, setMuted] = useState(false)
  const [rate, setRate] = useState(1)
  const [q, setQ] = useState('hd')
  const [sub, setSub] = useState('')
  const [full, setFull] = useState(false)
  const [resumed, setResumed] = useState(null)
  const [hideUi, setHideUi] = useState(false)
  const [error, setError] = useState(null)
  const pending = useRef(null)                       // time to restore after a quality switch
  const { tick, flush } = useWatchTracker(video.id, onProgress)

  const src = `${video.media}${q === 'sd' ? '?q=sd' : ''}`
  useEffect(() => {
    const v = el.current
    if (!v) return undefined
    const onMeta = () => {
      setDur(v.duration || video.duration || 0)
      if (pending.current != null) { v.currentTime = pending.current; pending.current = null; v.playbackRate = rate; return }
      if (start > 5 && start < (v.duration || 0) - 10) { v.currentTime = start; setResumed(start) }
    }
    const onTime = () => { setTime(v.currentTime); tick(v.currentTime, !v.paused, v.playbackRate, v.duration) }
    const onProg = () => { try { setBuffered(v.buffered.length ? v.buffered.end(v.buffered.length - 1) : 0) } catch { /* ignore */ } }
    const onPlay = () => { setPlaying(true); tick(v.currentTime, true, v.playbackRate, v.duration) }
    const onPause = () => { setPlaying(false); tick(v.currentTime, false, v.playbackRate, v.duration); flush() }
    const onErr = () => setError('Lecture impossible : format non pris en charge par ce navigateur ou fichier indisponible.')
    v.addEventListener('loadedmetadata', onMeta); v.addEventListener('timeupdate', onTime); v.addEventListener('progress', onProg)
    v.addEventListener('play', onPlay); v.addEventListener('pause', onPause); v.addEventListener('ended', onPause); v.addEventListener('error', onErr)
    return () => {
      v.removeEventListener('loadedmetadata', onMeta); v.removeEventListener('timeupdate', onTime); v.removeEventListener('progress', onProg)
      v.removeEventListener('play', onPlay); v.removeEventListener('pause', onPause); v.removeEventListener('ended', onPause); v.removeEventListener('error', onErr)
    }
  }, [src]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const on = () => setFull(document.fullscreenElement === box.current)
    document.addEventListener('fullscreenchange', on)
    return () => document.removeEventListener('fullscreenchange', on)
  }, [])
  useEffect(() => {                                  // subtitles: one track showing at a time
    const v = el.current
    if (!v) return
    Array.from(v.textTracks || []).forEach((tr) => { tr.mode = tr.language === sub ? 'showing' : 'disabled' })
  }, [sub, src])
  useEffect(() => {                                  // controls fade while playing
    if (!playing) { setHideUi(false); return undefined }
    const id = setTimeout(() => setHideUi(true), 2600)
    return () => clearTimeout(id)
  }, [playing, time])

  const toggle = () => { const v = el.current; if (v.paused) v.play().catch(() => {}); else v.pause() }
  const seek = (s) => { const v = el.current; v.currentTime = Math.max(0, Math.min(s, v.duration || s)); tick(v.currentTime, false) }
  const setSpeed = (r) => { setRate(r); el.current.playbackRate = r }
  const setVol = (x) => { const v = el.current; v.volume = x; v.muted = x === 0; setVolume(x); setMuted(x === 0) }
  const switchQ = (nq) => { pending.current = el.current.currentTime; const wasPlaying = !el.current.paused; setQ(nq); if (wasPlaying) setTimeout(() => el.current?.play().catch(() => {}), 300) }
  const fullscreen = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen()
      else if (box.current.requestFullscreen) await box.current.requestFullscreen()
      else el.current.webkitEnterFullscreen?.()                // iPhone
    } catch { /* refused */ }
  }
  const pip = async () => { try { if (document.pictureInPictureElement) await document.exitPictureInPicture(); else await el.current.requestPictureInPicture() } catch { /* not allowed */ } }
  const onKey = (e) => {
    if (e.target.closest('select, input')) return
    const k = e.key.toLowerCase()
    if (k === ' ' || k === 'k') { e.preventDefault(); toggle() } else if (k === 'arrowright') seek(el.current.currentTime + 5)
    else if (k === 'arrowleft') seek(el.current.currentTime - 5)
    else if (k === 'f') fullscreen()
    else if (k === 'm') setVol(muted ? (volume || 1) : 0)
  }
  const pct = dur ? (time / dur) * 100 : 0

  return (
    <div ref={box} className={`vp ${hideUi ? 'idle' : ''} ${full ? 'full' : ''}`} tabIndex={0} onKeyDown={onKey} onMouseMove={() => setHideUi(false)}
      role="region" aria-label={`Lecteur vidéo : ${video.title}`}>
      <video ref={el} key={src} src={src} preload="metadata" playsInline onClick={toggle}
        poster={video.thumb || undefined} controlsList="nodownload">
        {(video.subtitles || []).map((s) => <track key={s.lang} kind="subtitles" srcLang={s.lang} label={s.label} src={s.url} />)}
      </video>
      {!playing && !error && <button type="button" className="vp-big" onClick={toggle} aria-label="Lire">▶</button>}
      {error && <div className="vp-error">{error}</div>}
      {resumed != null && (
        <div className="vp-toast" role="status">Reprise à {fmtTime(resumed)}
          <button type="button" onClick={() => { seek(0); setResumed(null) }}>Recommencer</button>
          <button type="button" onClick={() => setResumed(null)} aria-label="Fermer">✕</button></div>
      )}
      <div className="vp-bar">
        <div className="vp-seek">
          <div className="vp-buffer" style={{ width: `${dur ? (buffered / dur) * 100 : 0}%` }} />
          <input type="range" min={0} max={dur || 0} step={0.1} value={time} onChange={(e) => seek(Number(e.target.value))}
            aria-label="Position" aria-valuetext={`${fmtTime(time)} sur ${fmtTime(dur)}`} style={{ '--p': `${pct}%` }} />
        </div>
        <div className="vp-controls">
          <button type="button" onClick={toggle} aria-label={playing ? 'Pause' : 'Lire'}>{playing ? '❚❚' : '▶'}</button>
          <button type="button" onClick={() => seek(time - 10)} aria-label="Reculer de 10 secondes">↺10</button>
          <button type="button" onClick={() => seek(time + 10)} aria-label="Avancer de 10 secondes">10↻</button>
          <button type="button" onClick={() => setVol(muted ? (volume || 1) : 0)} aria-label={muted ? 'Rétablir le son' : 'Couper le son'}>{muted || volume === 0 ? '🔇' : '🔊'}</button>
          <input className="vp-vol" type="range" min={0} max={1} step={0.05} value={muted ? 0 : volume} onChange={(e) => setVol(Number(e.target.value))} aria-label="Volume" />
          <span className="vp-time">{fmtTime(time)} / {fmtTime(dur)}</span>
          <span className="vp-grow" />
          <select value={rate} onChange={(e) => setSpeed(Number(e.target.value))} aria-label="Vitesse de lecture">
            {SPEEDS.map((r) => <option key={r} value={r}>{r}x</option>)}</select>
          {video.has_sd && <select value={q} onChange={(e) => switchQ(e.target.value)} aria-label="Qualité"><option value="hd">HD</option><option value="sd">Légère</option></select>}
          {(video.subtitles || []).length > 0 && (
            <select value={sub} onChange={(e) => setSub(e.target.value)} aria-label="Sous-titres">
              <option value="">CC : non</option>
              {video.subtitles.map((s) => <option key={s.lang} value={s.lang}>{s.label}</option>)}</select>)}
          {document.pictureInPictureEnabled && <button type="button" onClick={pip} aria-label="Fenêtre flottante">⧉</button>}
          <button type="button" onClick={fullscreen} aria-label={full ? 'Quitter le plein écran' : 'Plein écran'}>{full ? '🗗' : '⛶'}</button>
        </div>
      </div>
    </div>
  )
}

// --------------------------------------------------------------------------- YouTube / Vimeo
function EmbedPlayer({ video, start, onProgress }) {
  const frame = useRef(null)
  const [rate, setRate] = useState(1)
  const [ready, setReady] = useState(false)
  const st = useRef({ time: 0, playing: false, duration: video.duration || 0, rate: 1 })
  const { tick, flush } = useWatchTracker(video.id, onProgress)
  const yt = video.provider === 'youtube'
  const origin = yt ? YT_ORIGIN : VIMEO_ORIGIN
  const startAt = start > 5 && (!video.duration || start < video.duration - 10) ? Math.floor(start) : 0
  const src = yt
    ? `${YT_ORIGIN}/embed/${video.external_id}?enablejsapi=1&rel=0&playsinline=1&modestbranding=1&cc_load_policy=0&start=${startAt}&origin=${encodeURIComponent(window.location.origin)}`
    : `${VIMEO_ORIGIN}/video/${video.external_id}?dnt=1&title=0&byline=0&portrait=0${startAt ? `#t=${startAt}s` : ''}`

  const post = useCallback((msg) => frame.current?.contentWindow?.postMessage(JSON.stringify(msg), origin), [origin])
  useEffect(() => {
    const onMsg = (e) => {
      if (e.origin !== origin || e.source !== frame.current?.contentWindow) return
      let m
      try { m = typeof e.data === 'string' ? JSON.parse(e.data) : e.data } catch { return }
      const s = st.current
      if (yt) {
        if (m.event === 'onReady' || m.event === 'initialDelivery') setReady(true)
        const info = m.info && typeof m.info === 'object' ? m.info : null
        if (m.event === 'onStateChange' && typeof m.info === 'number') s.playing = m.info === 1
        if (info) {
          if (typeof info.playerState === 'number') s.playing = info.playerState === 1
          if (typeof info.duration === 'number' && info.duration > 0) s.duration = info.duration
          if (typeof info.playbackRate === 'number') { s.rate = info.playbackRate; setRate(info.playbackRate) }
          if (typeof info.currentTime === 'number') { s.time = info.currentTime; tick(s.time, s.playing, s.rate, s.duration) }
          if (info.playerState === 2 || info.playerState === 0) flush()
        }
      } else {
        if (m.event === 'ready') {
          setReady(true)
          ;['timeupdate', 'play', 'pause', 'ended', 'playbackratechange'].forEach((ev) => post({ method: 'addEventListener', value: ev }))
          post({ method: 'getDuration' })
        }
        if (m.method === 'getDuration' && m.value) s.duration = m.value
        if (m.event === 'play') s.playing = true
        if (m.event === 'pause' || m.event === 'ended') { s.playing = false; tick(s.time, false, s.rate, s.duration); flush() }
        if (m.event === 'playbackratechange' && m.data?.playbackRate) { s.rate = m.data.playbackRate; setRate(m.data.playbackRate) }
        if (m.event === 'timeupdate' && m.data) {
          if (m.data.duration) s.duration = m.data.duration
          s.time = m.data.seconds; tick(s.time, s.playing, s.rate, s.duration)
        }
      }
    }
    window.addEventListener('message', onMsg)
    return () => window.removeEventListener('message', onMsg)
  }, [origin, yt, post, tick, flush])

  const onLoad = () => {
    if (!yt) return
    // start listening: the official player then reports time, duration, state and speed
    const hello = () => post({ event: 'listening', id: `svt-${video.id}`, channel: 'widget' })
    hello(); setTimeout(hello, 600); setTimeout(hello, 2000)
    post({ event: 'command', func: 'addEventListener', args: ['onStateChange'], id: `svt-${video.id}`, channel: 'widget' })
  }
  const speed = (r) => {
    setRate(r); st.current.rate = r
    if (yt) post({ event: 'command', func: 'setPlaybackRate', args: [r], id: `svt-${video.id}`, channel: 'widget' })
    else post({ method: 'setPlaybackRate', value: r })
  }

  return (
    <div className="vp-embed-wrap">
      <div className="vp-embed">
        <iframe ref={frame} src={src} title={video.title} onLoad={onLoad} allowFullScreen
          allow="autoplay; encrypted-media; picture-in-picture; fullscreen" referrerPolicy="strict-origin-when-cross-origin" />
      </div>
      <div className="vp-embed-bar">
        <span className="faint">Vitesse</span>
        {SPEEDS.map((r) => <button key={r} type="button" className={`chip ${rate === r ? 'active' : ''}`} onClick={() => speed(r)} disabled={!ready} aria-pressed={rate === r}>{r}x</button>)}
        <span className="vp-grow" />
        <small className="faint">{yt ? 'Lecteur officiel YouTube : volume, qualité, sous-titres et plein écran dans le lecteur.' : 'Lecteur officiel Vimeo.'}</small>
      </div>
    </div>
  )
}

export default function VideoPlayer({ video, onProgress }) {
  const start = video.progress?.position || 0
  if (video.provider === 'file') {
    if (!video.media) return <div className="vp-empty">Le fichier vidéo n’a pas encore été envoyé.</div>
    return <FilePlayer key={video.id} video={video} start={start} onProgress={onProgress} />
  }
  return <EmbedPlayer key={video.id} video={video} start={start} onProgress={onProgress} />
}
