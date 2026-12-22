import type { EditorMeasure } from './bridge.js'

type Placed = Pick<EditorMeasure, 'id' | 'ending'> & { x: number; y: number; width: number }

export default function MeasureEnding({ measures, index, y, dx = 0, continuationOnly = false }: {
  measures: Placed[]; index: number; y: number; dx?: number; continuationOnly?: boolean
}) {
  const current = measures[index]
  let start = index
  if (!current.ending) {
    if (!index || measures[index - 1].y === current.y) return null
    while (start > 0 && !measures[start].ending) start--
  } else if (continuationOnly) return null
  const ending = measures[start].ending
  if (!ending || start + ending.length <= index) return null
  const end = Math.min(measures.length - 1, start + ending.length - 1)
  let last = index
  while (last < end && measures[last + 1].y === current.y) last++
  const left = current.x + dx
  const right = measures[last].x + measures[last].width + dx
  return <g data-ending-id={measures[start].id}>
    <path className="measure-ending-line" d={`M${left} ${y + (index === start ? 7 : 0)}V${y}H${right}${ending.closed && last === end ? 'v7' : ''}`} />
    {index === start && <text x={left + 2} y={y - 4} fontSize={13} fill="#3d3d3d">{ending.label}</text>}
    <rect className="measure-ending-hit" x={left} y={y - 18} width={Math.max(1, right - left)} height={24} fill="transparent" />
  </g>
}
