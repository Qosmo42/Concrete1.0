import { useMemo } from 'react'

const SIZE = 21

/** Decorative pseudo QR code: three finder patterns + deterministic noise. */
function QrCode({ className }: { className?: string }) {
  const cells = useMemo(() => {
    let seed = 7
    const rnd = () => (seed = (seed * 9301 + 49297) % 233280) / 233280
    const finder = (x: number, y: number, ox: number, oy: number) => {
      const dx = x - ox
      const dy = y - oy
      if (dx < 0 || dy < 0 || dx > 6 || dy > 6) return null
      return dx === 0 || dy === 0 || dx === 6 || dy === 6 || (dx >= 2 && dx <= 4 && dy >= 2 && dy <= 4)
    }
    const result: boolean[] = []
    for (let y = 0; y < SIZE; y++) {
      for (let x = 0; x < SIZE; x++) {
        const f = finder(x, y, 0, 0) ?? finder(x, y, 14, 0) ?? finder(x, y, 0, 14)
        result.push(f ?? rnd() > 0.52)
      }
    }
    return result
  }, [])

  return (
    <div className={className} style={{ display: 'grid', gridTemplateColumns: `repeat(${SIZE}, 1fr)`, aspectRatio: '1' }}>
      {cells.map((on, i) => (
        <i key={i} className={on ? 'bg-neutral-900' : undefined} />
      ))}
    </div>
  )
}

export default QrCode
