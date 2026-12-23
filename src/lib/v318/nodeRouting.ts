export type HandleSide = 'top' | 'right' | 'bottom' | 'left'

export interface Point2D {
  x: number
  y: number
}

/**
 * Smart 4-side closest handle selector for DaVinci-style node wires.
 * Eliminates ugly looping wires when nodes are dragged around each other.
 */
export function pickBestHandles(source: Point2D, target: Point2D): {
  sourceHandle: HandleSide
  targetHandle: HandleSide
} {
  const dx = target.x - source.x
  const dy = target.y - source.y
  if (Math.abs(dx) >= Math.abs(dy)) {
    return dx >= 0
      ? { sourceHandle: 'right', targetHandle: 'left' }
      : { sourceHandle: 'left', targetHandle: 'right' }
  }
  return dy >= 0
    ? { sourceHandle: 'bottom', targetHandle: 'top' }
    : { sourceHandle: 'top', targetHandle: 'bottom' }
}

/** Compute crisp standalone SVG for exporting relationship graph or canvas offline. */
export function serializeGraphSvg(
  nodes: Array<{ id: string; label: string; x: number; y: number; color: string }>,
  edges: Array<{ source: string; target: string; label?: string; color?: string }>,
  bg = '#0d0d0f',
): string {
  const map = new Map(nodes.map((n) => [n.id, n]))
  const pad = 80
  const xs = nodes.map((n) => n.x)
  const ys = nodes.map((n) => n.y)
  const minX = (xs.length ? Math.min(...xs) : 0) - pad
  const minY = (ys.length ? Math.min(...ys) : 0) - pad
  const maxX = (xs.length ? Math.max(...xs) : 400) + pad + 120
  const maxY = (ys.length ? Math.max(...ys) : 300) + pad + 40
  const w = Math.max(400, maxX - minX)
  const h = Math.max(300, maxY - minY)

  const edgeSvg = edges
    .map((e) => {
      const a = map.get(e.source)
      const b = map.get(e.target)
      if (!a || !b) return ''
      const mx = (a.x + b.x) / 2
      const my = (a.y + b.y) / 2
      return `<line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" stroke="${e.color || '#dc4c2e'}" stroke-width="2"/>${
        e.label ? `<text x="${mx}" y="${my - 6}" text-anchor="middle" fill="#e8e8ea" font-size="11" font-family="sans-serif">${e.label}</text>` : ''
      }`
    })
    .join('\n')

  const nodeSvg = nodes
    .map(
      (n) => `<g transform="translate(${n.x - 60},${n.y - 18})">
  <rect width="120" height="36" rx="18" fill="#161619" stroke="${n.color}" stroke-width="2"/>
  <text x="60" y="22" text-anchor="middle" fill="#e8e8ea" font-size="12" font-family="sans-serif">${n.label}</text>
</g>`,
    )
    .join('\n')

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${minX} ${minY} ${w} ${h}" width="${w}" height="${h}">
<rect x="${minX}" y="${minY}" width="${w}" height="${h}" fill="${bg}"/>
${edgeSvg}
${nodeSvg}
</svg>`
}
