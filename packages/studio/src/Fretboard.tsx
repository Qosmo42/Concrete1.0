import { useState } from 'react'
import { noteName, stringCount, stringLabels } from './instruments.js'

interface FretboardProps {
  visible: boolean
  tuning: number[]

  label?: string

  multi: boolean
  followChord: boolean
  strum: boolean
  onToggleMulti: () => void
  onToggleFollow: () => void
  onToggleStrum: () => void

  onPick: (string: number, fret: number) => void

  onStrum: (from: number, to: number, direction: 'down' | 'up') => void
  onClose: () => void

  hideClose?: boolean

  onRhythm?: () => void

  rhythmLabel?: string
}

const FRETS = 24
const FRET_WIDTH = 60
const OPEN_WIDTH = 60
const LABEL_WIDTH = 32
const BOARD_TOP = 17
const NAMES_HEIGHT = 133
const BOARD_BOTTOM = 30

const SINGLE_DOTS = [3, 5, 7, 9, 15, 17, 19, 21]
const DOUBLE_DOTS = [12, 24]

let pillCtx: CanvasRenderingContext2D | null = null
const pillWidth = (text: string) => {
  if (!pillCtx && typeof document !== 'undefined') {
    pillCtx = document.createElement('canvas').getContext('2d')
  }
  if (!pillCtx) return text.length * 8
  pillCtx.font = '500 12px system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif'
  return pillCtx.measureText(text).width
}

export default function Fretboard({
  visible, tuning, label = '吉他', multi, followChord, strum, onToggleMulti, onToggleFollow, onToggleStrum, onPick, onStrum, onClose,
  hideClose = false, onRhythm, rhythmLabel = '节奏型',
}: FretboardProps) {

  const [drag, setDrag] = useState<{ from: number; to: number; fret: number } | null>(null)

  const [hover, setHover] = useState<{ string: number; fret: number } | null>(null)
  if (!visible) return null

  const strings = stringCount(tuning)
  const labels = stringLabels(tuning)
  const pitch = NAMES_HEIGHT / strings
  const height = BOARD_TOP + NAMES_HEIGHT + BOARD_BOTTOM
  const gridLeft = LABEL_WIDTH + OPEN_WIDTH
  const boardRight = gridLeft + FRETS * FRET_WIDTH
  const width = boardRight + 8
  const boardBottom = BOARD_TOP + NAMES_HEIGHT
  const centerY = BOARD_TOP + NAMES_HEIGHT / 2

  const rowY = (index: number) => BOARD_TOP + pitch * index + pitch / 2
  const endDrag = () => {
    if (!drag) return
    if (drag.from === drag.to) onPick(drag.from, drag.fret)
    else onStrum(drag.from, drag.to, drag.to < drag.from ? 'up' : 'down')
    setDrag(null)
  }

  return (
    <div className="fretboard-panel">

      <div className="fretboard-side">
        <button className={`fretboard-mode ${multi ? 'on' : ''}`} onClick={onToggleMulti} title="多音：连续点格子叠在同一拍">多音</button>
        <button className={`fretboard-mode ${followChord ? 'on' : ''}`} onClick={onToggleFollow} title="跟随和弦：按小节里的和弦名一次铺满指法">跟随和弦</button>
        <button className="fretboard-mode" onClick={onRhythm} title={`打开${rhythmLabel}模板`}>{rhythmLabel}</button>
        <button className={`fretboard-mode ${strum ? 'on' : ''}`} onClick={onToggleStrum} title="扫弦：点击输入单音，按住某弦拖到另一根弦输入扫弦">扫弦</button>
        {!hideClose && <button className="fretboard-mode" onClick={onClose}>关闭</button>}
      </div>
      <div className="fretboard-scroll">
        <svg width={width} height={height} role="img" aria-label={`${label}指板`}
          onMouseLeave={() => { setDrag(null); setHover(null) }} onMouseUp={endDrag}>
          <defs>

            <linearGradient id="fretboard-wood" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#a8663f" />
              <stop offset="100%" stopColor="#5d3321" />
            </linearGradient>
          </defs>
          <rect x={0} y={0} width={width} height={height} fill="#000" />

          <line x1={0.5} x2={0.5} y1={0} y2={height} stroke="rgba(255,255,255,.14)" strokeWidth={1} />

          <rect x={LABEL_WIDTH} y={BOARD_TOP} width={OPEN_WIDTH} height={NAMES_HEIGHT} fill="#2e190f" />
          <rect x={gridLeft - 8} y={BOARD_TOP} width={8} height={NAMES_HEIGHT} fill="#d6cab9" opacity={0.75} />
          <rect x={gridLeft} y={BOARD_TOP} width={boardRight - gridLeft} height={NAMES_HEIGHT} fill="url(#fretboard-wood)" />
          {SINGLE_DOTS.map(fret => (
            <circle key={`dot-${fret}`} cx={gridLeft + (fret - 0.5) * FRET_WIDTH} cy={centerY} r={5.5} fill="#d9c9b8" />
          ))}
          {DOUBLE_DOTS.map(fret => (
            <g key={`dots-${fret}`}>
              <circle cx={gridLeft + (fret - 0.5) * FRET_WIDTH} cy={centerY - pitch / 2} r={5.5} fill="#d9c9b8" />
              <circle cx={gridLeft + (fret - 0.5) * FRET_WIDTH} cy={centerY + pitch / 2} r={5.5} fill="#d9c9b8" />
            </g>
          ))}

          {Array.from({ length: strings }, (_, index) => {
            const string = index + 1
            const y = rowY(index)
            return (
              <g key={string}>

                <text x={LABEL_WIDTH / 2} y={y} className="fretboard-label" textAnchor="middle"
                  dominantBaseline="central">{labels[index]}</text>

                <line x1={LABEL_WIDTH} x2={boardRight} y1={y} y2={y} stroke="#e2d5bd" strokeWidth={0.8 + 0.159 * index} />

                <rect x={LABEL_WIDTH} y={y - pitch / 2} width={OPEN_WIDTH} height={pitch}
                  className="fretboard-cell"
                  onMouseEnter={() => { setHover({ string, fret: 0 }); if (drag) setDrag({ ...drag, to: string }) }}
                  onMouseDown={() => onPick(string, 0)}>
                  <title>{`${string} 弦 0 品 · ${noteName(tuning[strings - string] ?? 40)}`}</title>
                </rect>
                {Array.from({ length: FRETS }, (_, fretIndex) => {
                  const fret = fretIndex + 1
                  const inDrag = drag && string >= Math.min(drag.from, drag.to) && string <= Math.max(drag.from, drag.to)
                  return (
                    <rect key={fret} x={gridLeft + fretIndex * FRET_WIDTH} y={y - pitch / 2}
                      width={FRET_WIDTH} height={pitch}
                      className={`fretboard-cell ${inDrag ? 'fretboard-cell-on' : ''}`}
                      onMouseDown={() => setDrag({ from: string, to: string, fret })}
                      onMouseEnter={() => { setHover({ string, fret }); if (drag) setDrag({ ...drag, to: string }) }}>
                      <title>{`${string} 弦 ${fret} 品 · ${noteName((tuning[strings - string] ?? 40) + fret)}`}</title>
                    </rect>
                  )
                })}
              </g>
            )
          })}
          {Array.from({ length: FRETS + 1 }, (_, fret) => (

            <line key={fret} x1={gridLeft + fret * FRET_WIDTH - 1} x2={gridLeft + fret * FRET_WIDTH - 1}
              y1={BOARD_TOP} y2={boardBottom}
              stroke="#d6cab9" strokeWidth={2} strokeOpacity={0.75} />
          ))}
          <text x={LABEL_WIDTH + OPEN_WIDTH / 2} y={boardBottom + 15}
            className="fretboard-open" textAnchor="middle" dominantBaseline="central">空弦</text>
          {Array.from({ length: FRETS }, (_, fret) => (
            <text key={`n-${fret}`} x={gridLeft + fret * FRET_WIDTH + FRET_WIDTH / 2} y={boardBottom + 15}
              className="fretboard-fret-number" textAnchor="middle" dominantBaseline="central">{fret + 1}</text>
          ))}

          {drag && drag.to !== drag.from && (() => {
            const x = drag.fret === 0 ? LABEL_WIDTH + OPEN_WIDTH / 2 : gridLeft + (drag.fret - 0.5) * FRET_WIDTH
            const y0 = rowY(drag.from - 1)
            const y1 = rowY(drag.to - 1)
            const dir = y1 < y0 ? -1 : 1
            const head = 6
            const halfW = 3.6
            const backY = y1 - dir * head
            return (
              <g className="fretboard-strum-preview" pointerEvents="none">
                <path d={`M ${x} ${y0} L ${x} ${y1} M ${x - halfW} ${backY} L ${x} ${y1} L ${x + halfW} ${backY}`}
                  fill="none" stroke="#fff" strokeWidth={2} />
              </g>
            )
          })()}

          {hover && !drag && (() => {
            const name = noteName((tuning[strings - hover.string] ?? 40) + hover.fret)
            const pillH = 21
            const pillW = Math.round(pillWidth(name) + 10)
            const cx = hover.fret === 0 ? LABEL_WIDTH + OPEN_WIDTH / 2 : gridLeft + (hover.fret - 0.5) * FRET_WIDTH
            const cy = rowY(hover.string - 1)
            return (
              <g className="fretboard-note-pill" pointerEvents="none">
                <rect x={cx - pillW / 2} y={cy - pillH / 2} width={pillW} height={pillH} rx={9} />
                <text x={cx} y={cy} textAnchor="middle" dominantBaseline="central">{name}</text>
              </g>
            )
          })()}
        </svg>
      </div>
    </div>
  )
}
