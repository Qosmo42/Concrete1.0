// v9.3 — petits composants animés partagés par les pages d’administration.
import { useEffect, useRef, useState } from 'react'

const reduced = () => typeof window !== 'undefined' && (
  window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ||
  document.documentElement.dataset.admMotion === 'off')

// Chiffre qui « monte » jusqu’à sa valeur (désactivé si l’utilisateur réduit les animations).
export function CountUp({ value, duration = 700, format = (n) => n.toLocaleString('fr-FR') }) {
  const target = Number(value) || 0
  const [shown, setShown] = useState(reduced() ? target : 0)
  const from = useRef(0)
  useEffect(() => {
    if (reduced()) { setShown(target); from.current = target; return undefined }
    const start = performance.now()
    const a = from.current
    let raf
    const tick = (t) => {
      const p = Math.min(1, (t - start) / duration)
      const eased = 1 - (1 - p) ** 3
      setShown(Math.round(a + (target - a) * eased))
      if (p < 1) raf = requestAnimationFrame(tick)
      else from.current = target
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [target, duration])
  return <>{format(shown)}</>
}

// Jauge horizontale (disque, base…), couleur selon le niveau.
export function Meter({ value, max, label }) {
  const pct = max ? Math.min(100, Math.round((value / max) * 100)) : 0
  const tone = pct > 90 ? 'bad' : pct > 75 ? 'warn' : 'ok'
  return (
    <div className="meter" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-label={label}>
      <span className={`meter-fill meter-${tone}`} style={{ width: `${pct}%` }} />
    </div>
  )
}

export function Skeleton({ lines = 3 }) {
  return <div className="skel-wrap" aria-hidden="true">{Array.from({ length: lines }, (_, i) => <span key={i} className="skel" style={{ width: `${90 - i * 15}%` }} />)}</div>
}
