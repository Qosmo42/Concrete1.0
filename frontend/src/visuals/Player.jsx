import { useEffect, useRef, useState } from 'react'

/** Timeline player for an SVG animation: play/pause, speed, scrubbing and step markers.
 *  `anim.render(t)` draws the scene for t in [0, 1]; `anim.steps` = [{ at, text }]. */
export default function Player({ anim, title }) {
  const [t, setT] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [speed, setSpeed] = useState(1)
  const last = useRef(null)

  useEffect(() => { setT(0); setPlaying(false) }, [anim])
  useEffect(() => {
    if (!playing) return undefined
    let raf
    const tick = (now) => {
      const dt = last.current == null ? 0 : (now - last.current) / 1000
      last.current = now
      setT((x) => {
        const next = x + (dt * speed) / anim.duration
        if (next >= 1) { setPlaying(false); return 1 }
        return next
      })
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => { cancelAnimationFrame(raf); last.current = null }
  }, [playing, speed, anim])

  const stepIndex = anim.steps.reduce((acc, s, i) => (t >= s.at - 1e-6 ? i : acc), 0)
  const toggle = () => { if (t >= 1) setT(0); setPlaying(!playing) }

  return (
    <div className="stack anim-player" style={{ gap: '0.75rem' }}>
      <div className="anim-stage">
        <svg viewBox="0 0 600 340" role="img" aria-label={`${title} — étape ${stepIndex + 1} : ${anim.steps[stepIndex].text}`}>
          {anim.render(t)}
        </svg>
      </div>
      <p className="anim-caption" aria-live="polite"><span className="badge badge-cyan">Étape {stepIndex + 1}/{anim.steps.length}</span> {anim.steps[stepIndex].text}</p>
      <div className="row anim-controls">
        <button className="btn btn-sm btn-primary" onClick={toggle} aria-label={playing ? 'Pause' : 'Lecture'}>{playing ? '⏸ Pause' : t >= 1 ? '↺ Rejouer' : '▶ Lecture'}</button>
        <input type="range" min="0" max="1" step="0.001" value={t} aria-label="Position dans l’animation"
          onChange={(e) => { setPlaying(false); setT(Number(e.target.value)) }} style={{ flex: 1, minWidth: '8rem' }} />
        <label className="faint row" style={{ gap: '0.3rem' }}>Vitesse
          <select className="select" value={speed} onChange={(e) => setSpeed(Number(e.target.value))} style={{ width: 'auto' }}>
            {[0.5, 1, 1.5, 2].map((v) => <option key={v} value={v}>×{String(v).replace('.', ',')}</option>)}
          </select>
        </label>
      </div>
      <ol className="anim-steps">
        {anim.steps.map((s, i) => (
          <li key={s.at}>
            <button className={`link-btn ${i === stepIndex ? 'active' : ''}`} onClick={() => { setPlaying(false); setT(s.at) }}>{s.text}</button>
          </li>
        ))}
      </ol>
    </div>
  )
}
