import { useEffect, useRef, useState } from 'react'
import { FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision'
import { Camera, Zap } from 'lucide-react'
import { TECHNIQUES, detect } from './techniques.js'
import { drawEffect, playSound } from './effects.js'

const WASM = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm'
const MODEL = 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task'

export default function App() {
  const video = useRef(null)
  const canvas = useRef(null)
  const audio = useRef(null)
  const active = useRef(null)
  const [status, setStatus] = useState('idle')
  const [error, setError] = useState('')
  const [current, setCurrent] = useState(null)
  const [charge, setCharge] = useState(0)
  const [cast, setCast] = useState(null)

  function activate(tech) {
    audio.current ||= new AudioContext()
    audio.current.resume()
    active.current = { tech, start: performance.now() }
    setCast(tech)
    playSound(audio.current, tech.sound)
  }

  async function start() {
    setStatus('loading'); setError('')
    audio.current ||= new AudioContext()
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { width: 960, height: 720 } })
      video.current.srcObject = stream
      await video.current.play()
      const files = await FilesetResolver.forVisionTasks(WASM)
      video.current.landmarker = await HandLandmarker.createFromOptions(files, {
        baseOptions: { modelAssetPath: MODEL }, runningMode: 'VIDEO', numHands: 2,
      })
      setStatus('ready')
    } catch (e) {
      video.current.srcObject?.getTracks().forEach(t => t.stop())
      setError(e.name === 'NotAllowedError'
        ? 'Нет доступа к камере. Разрешите камеру в настройках браузера и нажмите кнопку снова.'
        : 'Не удалось запустить сканер. Проверьте интернет и камеру. ' + e.message)
      setStatus('idle')
    }
  }

  useEffect(() => {
    let frame, held = null, since = 0, fired = null, palm = [0.5, 0.5]
    const c = canvas.current.getContext('2d')
    function loop(now) {
      const v = video.current
      c.clearRect(0, 0, c.canvas.width, c.canvas.height)
      if (v.landmarker && v.readyState >= 2) {
        const hands = v.landmarker.detectForVideo(v, now).landmarks
        const hand = hands[0]
        const tech = detect(hands) || null
        if (hand) {
          palm = [hand[9].x, hand[9].y]
          c.fillStyle = tech?.color || '#4aa8ff'
          hands.flat().forEach(p => { c.beginPath(); c.arc(p.x * 960, p.y * 720, 6, 0, 7); c.fill() })
        }
        if (tech !== held) { held = tech; since = now; fired = null; setCurrent(tech) }
        const progress = held ? Math.min((now - since) / 700, 1) : 0
        setCharge(Math.round(progress * 100))
        const busy = active.current && now - active.current.start < 3500
        if (progress === 1 && fired !== held && !busy) { fired = held; activate(held) }
      }
      const a = active.current
      if (a) {
        const t = (now - a.start) / 3500
        if (t >= 1) { active.current = null; setCast(null) }
        else drawEffect(c, a.tech, Math.max(t, 0), palm[0] * 960, palm[1] * 720, v.readyState >= 2 ? v : null)
      }
      frame = requestAnimationFrame(loop)
    }
    frame = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(frame)
  }, [])

  return (
    <main style={{ '--chakra': (cast || current)?.color || '#3d8bff' }}>
      <header>
        <h1>HOKAGE</h1>
        <p>Покажите знак рукой и удержите, пока чакра не заполнится</p>
      </header>
      <section className={`scanner ${cast ? 'casting ' + cast.fx : ''}`}>
        <div className="mirror">
          <video ref={video} playsInline muted />
          <canvas ref={canvas} width="960" height="720" />
        </div>
        {status === 'ready' && <div className="scanline" />}
        {status !== 'ready' && (
          <button className="start" onClick={start} disabled={status === 'loading'}>
            <Camera /> {status === 'loading' ? 'Загружаю сканер…' : 'Включить камеру'}
          </button>
        )}
        {cast && <h2 key={cast.id}><small>{cast.ninja}</small>{cast.name}</h2>}
      </section>
      <div className="charge"><Zap size={18} /><progress max="100" value={charge} />
        <span>{current ? current.name : 'Знак не найден'}</span></div>
      {error && <p className="error" role="alert">{error}</p>}
      <ul>
        {TECHNIQUES.map(t => (
          <li key={t.id}>
            <button style={{ '--c': t.color }} className={current?.id === t.id ? 'on' : ''} onClick={() => activate(t)}>
              <b>{t.ninja}</b><strong>{t.name}</strong><span>{t.sign}</span>
            </button>
          </li>
        ))}
      </ul>
    </main>
  )
}
