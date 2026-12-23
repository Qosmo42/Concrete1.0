// Voice message player in the style of messaging apps: play/pause, waveform you can click or
// drag to seek, elapsed / total time, and playback speed 1x / 1.5x / 2x.
// The waveform is computed in the browser from the real audio (Web Audio API) and cached per URL.
import { useEffect, useRef, useState } from 'react'

const BARS = 42
const SPEEDS = [1, 1.5, 2]
const peaksCache = new Map()
let current = null // only one voice message plays at a time

function fmt(s) {
  if (!Number.isFinite(s) || s < 0) s = 0
  return `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`
}

async function loadPeaks(url) {
  if (peaksCache.has(url)) return peaksCache.get(url)
  const job = (async () => {
    const Ctx = window.AudioContext || window.webkitAudioContext
    if (!Ctx) return null
    const buf = await (await fetch(url, { credentials: 'same-origin' })).arrayBuffer()
    const ctx = new Ctx()
    try {
      const audio = await new Promise((res, rej) => {
        const p = ctx.decodeAudioData(buf, res, rej)
        if (p?.then) p.then(res, rej)
      })
      const data = audio.getChannelData(0)
      const step = Math.max(1, Math.floor(data.length / BARS))
      const peaks = []
      for (let i = 0; i < BARS; i++) {
        let sum = 0
        const start = i * step
        for (let j = start; j < Math.min(start + step, data.length); j++) sum += data[j] * data[j]
        peaks.push(Math.sqrt(sum / step))
      }
      const max = Math.max(...peaks, 0.0001)
      return { peaks: peaks.map((p) => Math.max(0.08, p / max)), duration: audio.duration }
    } finally { ctx.close?.() }
  })().catch(() => null)
  peaksCache.set(url, job)
  return job
}

export default function VoicePlayer({ src, duration: hint, mine, label = 'Message vocal' }) {
  const audio = useRef(null)
  const bar = useRef(null)
  const [playing, setPlaying] = useState(false)
  const [time, setTime] = useState(0)
  const [duration, setDuration] = useState(hint || 0)
  const [peaks, setPeaks] = useState(null)
  const [speed, setSpeed] = useState(() => Number(localStorage.getItem('svt-voice-speed')) || 1)

  useEffect(() => {
    let alive = true
    loadPeaks(src).then((r) => {
      if (!alive || !r) return
      setPeaks(r.peaks)
      if (Number.isFinite(r.duration) && r.duration > 0) setDuration(r.duration)
    })
    return () => { alive = false }
  }, [src])

  useEffect(() => { if (audio.current) audio.current.playbackRate = speed }, [speed])
  useEffect(() => () => { if (current === audio.current) current = null }, [])

  const toggle = () => {
    const a = audio.current
    if (!a) return
    if (a.paused) {
      if (current && current !== a) current.pause()
      current = a
      a.playbackRate = speed
      a.play().catch(() => setPlaying(false))
    } else a.pause()
  }
  const seekTo = (clientX) => {
    const a = audio.current
    const rect = bar.current.getBoundingClientRect()
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width))
    const d = duration || a.duration
    if (Number.isFinite(d) && d > 0) { a.currentTime = ratio * d; setTime(a.currentTime) }
  }
  const onKey = (e) => {
    const a = audio.current
    if (e.key === 'ArrowRight') { a.currentTime = Math.min((duration || a.duration || 0), a.currentTime + 5); e.preventDefault() }
    if (e.key === 'ArrowLeft') { a.currentTime = Math.max(0, a.currentTime - 5); e.preventDefault() }
  }
  const nextSpeed = () => {
    const s = SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length]
    setSpeed(s)
    localStorage.setItem('svt-voice-speed', String(s))
  }

  const progress = duration ? Math.min(1, time / duration) : 0
  const shown = peaks || Array.from({ length: BARS }, (_, i) => 0.25 + 0.2 * Math.abs(Math.sin(i * 0.7)))
  return (
    <div className={`voice ${mine ? 'mine' : ''}`}>
      <audio
        ref={audio} src={src} preload="metadata"
        onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)}
        onEnded={() => { setPlaying(false); setTime(0) }}
        onTimeUpdate={(e) => setTime(e.currentTarget.currentTime)}
        onLoadedMetadata={(e) => { const d = e.currentTarget.duration; if (Number.isFinite(d) && d > 0) setDuration(d) }}
      />
      <button type="button" className="voice-play" onClick={toggle} aria-label={playing ? 'Pause' : `Écouter : ${label}`}>
        {playing ? '❚❚' : '▶'}
      </button>
      <div className="voice-main">
        <div
          ref={bar} className={`voice-wave ${peaks ? '' : 'loading'}`} role="slider" tabIndex={0}
          aria-label="Position de lecture" aria-valuemin={0} aria-valuemax={Math.round(duration)} aria-valuenow={Math.round(time)}
          aria-valuetext={`${fmt(time)} sur ${fmt(duration)}`}
          onPointerDown={(e) => { e.currentTarget.setPointerCapture?.(e.pointerId); seekTo(e.clientX) }}
          onPointerMove={(e) => { if (e.buttons) seekTo(e.clientX) }}
          onKeyDown={onKey}
        >
          {shown.map((p, i) => (
            <span key={i} className={(i + 0.5) / shown.length <= progress ? 'on' : ''} style={{ height: `${Math.round(p * 100)}%` }} />
          ))}
        </div>
        <div className="voice-meta">
          <span>{playing || time > 0 ? fmt(time) : fmt(duration)}</span>
          <span className="voice-mic" aria-hidden="true">🎤</span>
        </div>
      </div>
      <button type="button" className="voice-speed" onClick={nextSpeed} aria-label={`Vitesse de lecture ${speed}x, changer`}>
        {String(speed).replace('.', ',')}×
      </button>
    </div>
  )
}
