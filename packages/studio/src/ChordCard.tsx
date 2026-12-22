import type { ChordMark } from './bridge.js'
import { chordShape } from './chordDiagram.js'

const SCALE_800 = 1140 / 800
const CARD_W = 51.3
const CARD_H = 59.5
const CARD_RX = 3 * SCALE_800
const TITLE_FONT = 12.75 * SCALE_800
const TITLE_BASELINE = 10.9072265625 * SCALE_800
const TITLE_SUP_RAISE = TITLE_FONT * 0.1
const GRID_LEFT = 6 * SCALE_800
const GRID_TOP = 15.75 * SCALE_800
const GRID_SIZE = 24 * SCALE_800
const GRID_ROWS = 4
const DOT_RADIUS = 1.6320000000000001 * SCALE_800
const MUTE_FONT = 10 * SCALE_800

const BARRE_HALF = Math.max(1.5, 1.6320000000000001 * 1.6) * SCALE_800 / 2

const CHORD_SUP_SPLIT: Record<string, [string, string]> = {
  '7': ['', '7'],
  maj7: ['maj', '7'],
  M7: ['M', '7'],
  m7: ['m', '7'],
  '9': ['', '9'],
  M9: ['M', '9'],
  maj9: ['maj', '9'],
  m9: ['m', '9'],
  '11': ['', '11'],
  '13': ['', '13'],
  add9: ['', 'add9'],
  sus2: ['sus', '2'],
  sus4: ['sus', '4'],
  m7b5: ['m', '7b5'],
  'ø7': ['ø', '7'],
  dim7: ['dim', '7'],
}

function splitChordTitle(symbol: string, quality?: string): { base: string; sup: string; bass: string } {
  const slash = symbol.indexOf('/')
  const body = slash >= 0 ? symbol.slice(0, slash) : symbol
  const bass = slash >= 0 ? symbol.slice(slash) : ''
  let q = quality && body.endsWith(quality) ? quality : ''
  if (!q) {
    q = Object.keys(CHORD_SUP_SPLIT).sort((a, b) => b.length - a.length).find(key => body.endsWith(key)) || ''
  }
  const split = q ? CHORD_SUP_SPLIT[q] : undefined
  if (!split) return { base: body + bass, sup: '', bass: '' }
  const rootPart = body.slice(0, body.length - q.length)
  return { base: rootPart + split[0], sup: split[1], bass }
}

interface ChordCardProps {

  x: number
  bottom: number
  symbol: string
  mark: ChordMark | null
  strings: number
  onPick?: () => void

  active?: boolean

  measureId?: string
  beat?: number
}

export default function ChordCard({ x, bottom, symbol, mark, strings, onPick, active = false, measureId, beat }: ChordCardProps) {
  const shape = chordShape(mark?.root, mark?.quality, strings)
  const top = bottom - CARD_H
  const left = x - CARD_W / 2
  const gx = left + GRID_LEFT
  const gy = top + GRID_TOP
  const columnStep = strings > 1 ? GRID_SIZE / (strings - 1) : GRID_SIZE
  const rowStep = GRID_SIZE / GRID_ROWS

  const frets = shape ? shape[0] : []
  const barres = shape ? shape[1] : []
  const title = splitChordTitle(symbol, mark?.quality)

  const columnX = (index: number) => gx + index * columnStep
  const fingerAt = (index: number) => {
    const fret = frets[index]
    return typeof fret === 'number' ? fret : -1
  }

  return (
    <g className="tab-chord-card" onClick={onPick} data-chord-measure={measureId} data-chord-beat={beat}>
      {active && <rect className="tab-chord-card-active" x={left - 2} y={top - 2}
        width={CARD_W + 4} height={CARD_H + 4} rx={CARD_RX + 1} />}
      <rect className="tab-chord-card-bg" x={left} y={top} width={CARD_W} height={CARD_H} rx={CARD_RX} />
      <text className="tab-chord-card-title" x={x} y={top + TITLE_BASELINE}>
        {title.base}
        {title.sup && <tspan className="tab-chord-card-title-sup" dy={-TITLE_SUP_RAISE}>{title.sup}</tspan>}
        {title.bass && <tspan dy={title.sup ? TITLE_SUP_RAISE : 0}>{title.bass}</tspan>}
      </text>
      {shape && (
        <>
          {Array.from({ length: strings }, (_, index) => (
            <line key={`cs-${index}`} className="tab-chord-card-line"
              x1={columnX(index)} x2={columnX(index)} y1={gy} y2={gy + GRID_SIZE} />
          ))}
          {Array.from({ length: GRID_ROWS + 1 }, (_, row) => (
            <line key={`cf-${row}`} className="tab-chord-card-line"
              x1={gx} x2={gx + GRID_SIZE} y1={gy + row * rowStep} y2={gy + row * rowStep} />
          ))}
          {Array.from({ length: strings }, (_, index) => {
            const fret = fingerAt(index)

            if (fret >= 0) return null
            return (
              <text key={`cx-${index}`} className="tab-chord-card-mute"
                x={columnX(index)} y={gy + MUTE_FONT / 18} dominantBaseline="middle">{'×'}</text>
            )
          })}

          {barres.map(barre => {
            const columns = Array.from({ length: strings }, (_, index) => index).filter(index => fingerAt(index) === barre)
            if (columns.length < 2) return null
            const from = columns[0]
            const to = columns[columns.length - 1]
            const cy = gy + (barre - 1) * rowStep + rowStep / 2
            return (
              <rect key={`cb-${barre}`} className="tab-chord-card-barre"
                x={columnX(from) - BARRE_HALF}
                y={cy - BARRE_HALF}
                width={columnX(to) - columnX(from) + BARRE_HALF * 2}
                height={BARRE_HALF * 2}
                rx={BARRE_HALF} />
            )
          })}
          {Array.from({ length: strings }, (_, index) => {
            const fret = fingerAt(index)
            if (fret <= 0) return null
            if (barres.includes(fret)) return null
            return (
              <circle key={`cd-${index}`} className="tab-chord-card-dot"
                cx={columnX(index)} cy={gy + (fret - 1) * rowStep + rowStep / 2} r={DOT_RADIUS} />
            )
          })}
        </>
      )}
    </g>
  )
}
