import type { SlideEnd } from './markEndpoints.js'

type Span = {
  id: string
  x: number
  y: number
  end: SlideEnd
  lane: number
  color: string
  scale: number
}

export default function ConnectingMark({ id, x, y, end, lane, color, scale }: Span) {
  const wrap = Math.abs(end.y - y) > 1
  const parts = end.segments ? end.segments.map(([a, b, offset]) => [a, b, lane + offset]) : wrap
    ? [[x, end.right, lane], [end.left, end.x, lane + end.y - y]]
    : [[x, end.x, lane]]
  const strokes: string[] = []
  parts.forEach(([start, stop, cy], index) => {
    if (stop <= start) return
    const last = index === parts.length - 1
    if (end.slide) {
      const height = Math.min(9 * scale, (stop - start) * 0.32)
      const from = index ? cy - height : cy
      const to = last ? cy : cy - height
      const shoulder = Math.min(17 * scale, (stop - start) / 2)
      const peak = cy - height
      strokes.push(`M${start} ${from} Q${start + shoulder / 4} ${peak} ${start + shoulder} ${peak} H${stop - shoulder} Q${stop - shoulder / 4} ${peak} ${stop} ${to}`)
      if (last) {
        const size = Math.min(6 * scale, (stop - start) * 0.32)
        strokes.push(`M${stop - size} ${to - size * 0.25} L${stop} ${to} l${size * 0.15} ${-size}`)
      }
    } else {
      const opening = (fraction: number) => 5.5 * scale * (id === 'dy11' ? fraction : 1 - fraction)
      const l = opening(index / parts.length)
      const r = opening((index + 1) / parts.length)

      const gap = last ? Math.max(0, ...end.target.ornaments.map(mark => {
        if (mark === 'dy11' || mark === 'dy12') return 6
        if (mark === 'dy13' || mark === 'dy14') return 14
        return mark.startsWith('dy') ? 19 : 0
      })) : 0
      const right = stop - Math.min(gap, (stop - start) * 0.6)
      strokes.push(`M${start} ${cy - l} L${right} ${cy - r} M${start} ${cy + l} L${right} ${cy + r}`)
    }
  })
  const d = strokes.join(' ')
  return <g className="connecting-mark" fill="none" strokeLinecap="round" strokeLinejoin="round">
    <path d={d} stroke={color} strokeWidth={(end.slide ? 1.6 : 1.25) * scale} />
    <path d={d} stroke="transparent" strokeWidth={10} pointerEvents="stroke" />
  </g>
}
