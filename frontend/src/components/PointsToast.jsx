// "+N points" bubble: lib/api.js emits `svt:points` when the server says an action earned points.
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import '../pages/points.css'

let seq = 0
export default function PointsToast() {
  const [items, setItems] = useState([])
  useEffect(() => {
    const on = (e) => {
      const id = ++seq
      setItems((t) => [...t, { id, points: e.detail.points }].slice(-3))
      setTimeout(() => setItems((t) => t.filter((x) => x.id !== id)), 4000)
    }
    window.addEventListener('svt:points', on)
    return () => window.removeEventListener('svt:points', on)
  }, [])
  if (!items.length) return null
  return (
    <div className="pt-toasts" aria-live="polite">
      {items.map((t) => (
        <div key={t.id} className="pt-toast" role="status">⭐ +{t.points} points <Link to="/app/points">Voir</Link></div>
      ))}
    </div>
  )
}
