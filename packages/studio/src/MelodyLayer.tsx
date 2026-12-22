import type { ReactNode } from 'react'
import { durationBeats, type EditorMeasure, type EditorNote, type JianpuView } from './bridge.js'
import { tabBeatX, connectionArcPath, connectionInkTop, MELODY_LYRIC_TOP, MELODY_LYRIC_H, MELODY_LYRIC_STEP } from './tabGeometry.js'

interface MelodyLayerProps {
  measures: (EditorMeasure & { x: number; y: number; width: number })[]
  beats: number
  selectedId: string | null
  selectedIds?: string[]
  jianpuOf: (note: EditorNote) => JianpuView
  inputCursor?: { measureId: string; slot: number } | null
  onSelect?: (note: EditorNote, shift?: boolean) => void
  onPickBeat?: (measureId: string, beat: number) => void

  lyricBand?: {
    lines: number
    onCommit: (noteId: string, line: number, value: string) => void

    onCommitBeat?: (measureId: string, beat: number, line: number, value: string) => void
  } | null

  bandRows?: (y: number) => boolean
}

function LyricCell({ noteId, line, value, x, y, width, height, onCommit }: {
  noteId: string
  line: number
  value: string
  x: number
  y: number
  width: number
  height: number
  onCommit: (noteId: string, line: number, value: string) => void
}) {
  return (
    <foreignObject x={x} y={y} width={width} height={height} className="staff-lyric-cell">
      <div className="staff-lyric-cell-inner">
        <input
          key={`${noteId}-${line}-${value}`}
          defaultValue={value}
          placeholder=" "
          onBlur={event => {
            const next = event.target.value.trim()
            if (next !== value) onCommit(noteId, line, next)
          }}
          onKeyDown={event => {
            if (event.key === 'Enter') { event.preventDefault(); (event.target as HTMLInputElement).blur() }
            if (event.key === 'Escape') { (event.target as HTMLInputElement).value = value; (event.target as HTMLInputElement).blur() }
          }}
        />
      </div>
    </foreignObject>
  )
}

const UNDERLINE_LEVEL: Record<string, number> = { eighth: 1, '16th': 2, '32nd': 3, '64th': 4 }

export default function MelodyLayer({
  measures, beats, selectedId, selectedIds = [], jianpuOf, inputCursor, onSelect, onPickBeat, lyricBand = null, bandRows,
}: MelodyLayerProps) {

  const lyricRowBounds = new Map<number, { left: number; right: number }>()
  const hasBand = !!lyricBand
  const bandAt = (y: number) => hasBand && (!bandRows || bandRows(y))
  if (hasBand) {
    measures.forEach(measure => {
      if (!bandAt(measure.y)) return
      const g = lyricRowBounds.get(measure.y)
      if (g) { g.left = Math.min(g.left, measure.x); g.right = Math.max(g.right, measure.x + measure.width) }
      else lyricRowBounds.set(measure.y, { left: measure.x, right: measure.x + measure.width })
    })
  }
  return (
    <g className="melody-layer">
      {hasBand && (
        <g className="melody-lyric-bands">
          {Array.from(lyricRowBounds.entries()).flatMap(([y, bounds]) =>
            Array.from({ length: Math.max(1, lyricBand.lines) }, (_, line) => (
              <rect key={`lyric-band-${y}-${line}`} className="staff-lyric-band"
                x={bounds.left} y={y + MELODY_LYRIC_TOP + line * MELODY_LYRIC_STEP}
                width={bounds.right - bounds.left} height={MELODY_LYRIC_H} />
            )))}
        </g>
      )}
      {measures.map(measure => {
        const beatCount = Math.max(1, measure.timeChange?.beats || beats || 4)

        const slot = Math.max(20, measure.width) / beatCount
        let walked = 0
        const starts = measure.notes.map(note => {
          const at = walked
          walked += durationBeats(note)
          return at
        })
        const cursorX = inputCursor?.measureId === measure.id ? tabBeatX(measure, inputCursor.slot, beatCount) : null

        const noteX = (index: number) => {
          const startAbs = starts[index]
          const whole = Math.floor(startAbs + 1e-6)
          const fracStart = startAbs - whole
          const fracDur = Math.max(0, Math.min(durationBeats(measure.notes[index]), 1 - fracStart))
          const within = fracStart + fracDur / 2
          return tabBeatX(measure, whole, beatCount) + (within - 0.5) * slot
        }

        const underlineLevelOf = (note: EditorNote) => note.kind === 'rest' && note.chordHolder ? 0 : (UNDERLINE_LEVEL[note.type] || 0)
        const underlineSegments: { key: string; x1: number; x2: number; y: number }[] = []
        {
          let groupStart = 0
          let groupSum = 0
          const flush = (end: number) => {
            const maxLevel = Math.max(0, ...measure.notes.slice(groupStart, end + 1).map(underlineLevelOf))
            for (let line = 0; line < maxLevel; line++) {
              const covered: number[] = []
              for (let i = groupStart; i <= end; i++) if (underlineLevelOf(measure.notes[i]) > line) covered.push(i)
              if (!covered.length) continue
              underlineSegments.push({
                key: `ug-${groupStart}-${line}`,
                x1: noteX(covered[0]) - 7.8,
                x2: noteX(covered[covered.length - 1]) + 7.8,
                y: measure.y + 4 + line * 3.5,
              })
            }
            groupStart = end + 1
            groupSum = 0
          }
          for (let i = 0; i < measure.notes.length; i++) {
            groupSum += durationBeats(measure.notes[i])
            if (groupSum >= 1 - 1e-6 || i === measure.notes.length - 1) flush(i)
          }
        }

        const remaining = Math.max(0, Math.ceil(beatCount - walked - 1e-6))
        const emptyBeats = Array.from({ length: remaining }, (_, index) => walked + index)

        const bandHere = bandAt(measure.y)
        measure.notes.forEach((note, index) => {
          if (note.kind === 'rest' && note.chordHolder) emptyBeats.push(starts[index])
        })
        return (
          <g key={`melody-${measure.id}`} className="melody-measure" data-measure-id={measure.id}>

            {onPickBeat && Array.from({ length: beatCount }, (_, beat) => {
              const cx = tabBeatX(measure, beat, beatCount)

              const left = Math.max(measure.x, cx - slot / 2)
              const right = Math.min(measure.x + measure.width, cx + slot / 2)
              return (
                <rect key={`mbeat-${beat}`} className="melody-beat-hit"
                  x={left} y={measure.y - 26} width={Math.max(8, right - left)} height={40}
                  onClick={() => onPickBeat(measure.id, beat)} />
              )
            })}
            {cursorX !== null && <line className="melody-cursor" x1={cursorX} x2={cursorX} y1={measure.y - 24} y2={measure.y + 8} />}
            {emptyBeats.filter(beat => beat < beatCount - 1e-6).map((beat, index) => {
              const x = tabBeatX(measure, beat, beatCount)
              return <line key={`empty-${index}`} className="melody-empty" x1={x - 7} x2={x + 7} y1={measure.y - 3} y2={measure.y - 3} />
            })}

            <line className="melody-bar" x1={measure.x + measure.width} x2={measure.x + measure.width}
              y1={measure.y - 10} y2={measure.y + 6} />

            {underlineSegments.length > 0 && (
              <g className="melody-underlines" pointerEvents="none">
                {underlineSegments.map(seg => (
                  <line key={seg.key} className="melody-underline" x1={seg.x1} x2={seg.x2} y1={seg.y} y2={seg.y} />
                ))}
              </g>
            )}
            {measure.notes.map((note, index) => {

              if (note.kind === 'rest' && note.chordHolder) {
                if (bandHere || (!note.lyric && !note.lyricLines.length)) return null
                const cx = noteX(index)
                return <g key={note.id} className="melody-note">
                  {note.lyric && <text className="melody-lyric" x={cx} y={measure.y + 33}>{note.lyric}</text>}
                  {note.lyricLines.slice(1).map((line, lineIndex) => (
                    <text key={`lyric-${lineIndex}`} className="melody-lyric melody-lyric-extra" x={cx} y={measure.y + 33 + 31 * (lineIndex + 1)}>{line}</text>
                  ))}
                </g>
              }
              if (note.kind === 'rest') {

                const x = noteX(index)
                const y = measure.y
                const selected = selectedId === note.id || selectedIds.includes(note.id)
                return (
                  <g key={note.id} data-note-id={note.id} className={`melody-note ${selected ? 'selected' : ''}`}
                    onClick={event => onSelect?.(note, event.shiftKey)}>
                    {selected && <rect className="melody-select" x={x - 11} y={y - 22} width={22} height={30} rx={3} />}
                    <rect className="melody-note-hit" x={x - 12} y={y - 24} width={24} height={36} />
                    <text className="melody-digit note-degree melody-rest" x={x} y={y} style={{ fontSize: 22 }}>0</text>
                    {note.dots > 0 && <circle className="melody-octave-dot" cx={x + 11} cy={y - 3} r={1.7} />}
                    {!bandHere && note.lyric && <text className="melody-lyric" x={x} y={y + 33}>{note.lyric}</text>}
                    {!bandHere && note.lyricLines.slice(1).map((line, lineIndex) => (
                      <text key={`lyric-${lineIndex}`} className="melody-lyric melody-lyric-extra" x={x} y={y + 33 + 31 * (lineIndex + 1)}>{line}</text>
                    ))}
                  </g>
                )
              }
              const x = noteX(index)
              const y = measure.y
              const view = jianpuOf(note)
              const text = `${view.accidental}${view.degree}`
              const level = UNDERLINE_LEVEL[note.type] || 0

              const lowDot = level === 0 ? 12.3 : 4 + (level - 1) * 3.5 + 8.3
              const dots = Math.trunc(view.octaveDot)
              const selected = selectedId === note.id || selectedIds.includes(note.id)
              return (
                <g key={note.id} data-note-id={note.id} className={`melody-note ${selected ? 'selected' : ''}`}
                  onClick={event => onSelect?.(note, event.shiftKey)}>
                  {selected && <rect className="melody-select" x={x - 11} y={y - 22} width={22} height={30} rx={3} />}

                  <rect className="melody-note-hit" x={x - 12} y={y - 24} width={24} height={36} />
                  <text className="melody-digit note-degree" x={x} y={y} style={{ fontSize: 22 }}>{text}</text>

                  {Array.from({ length: Math.max(0, dots) }, (_, dot) => (
                    <circle key={`ud-${dot}`} className="melody-octave-dot" cx={x} cy={y - 22 - dot * 5.3} r={2} />
                  ))}
                  {Array.from({ length: Math.max(0, -dots) }, (_, dot) => (
                    <circle key={`dd-${dot}`} className="melody-octave-dot" cx={x} cy={y + lowDot + dot * 5.3} r={2} />
                  ))}
                  {note.dots > 0 && <circle className="melody-octave-dot" cx={x + 11} cy={y - 3} r={1.7} />}

                  {Array.from({ length: Math.max(0, Math.floor(durationBeats(note) + 1e-6) - 1) }, (_, k) => {
                    const dx = tabBeatX(measure, starts[index] + k + 1, beatCount)
                    return <line key={`dash-${k}`} className="melody-dash" x1={dx - 4.5} x2={dx + 4.5} y1={y - 7} y2={y - 7} />
                  })}
                  {!bandHere && note.lyric && <text className="melody-lyric" x={x} y={y + 33}>{note.lyric}</text>}
                  {!bandHere && note.lyricLines.slice(1).map((line, lineIndex) => (
                    <text key={`lyric-${lineIndex}`} className="melody-lyric melody-lyric-extra" x={x} y={y + 33 + 31 * (lineIndex + 1)}>{line}</text>
                  ))}
                </g>
              )
            })}

            {(() => {
              const pos = new Map<number, { x: number; y: number; dots: number }>()
              measure.notes.forEach((note, index) => {
                if (note.kind === 'rest') return
                pos.set(index, { x: noteX(index), y: measure.y, dots: Math.trunc(jianpuOf(note).octaveDot) })
              })
              const nodes: ReactNode[] = []
              measure.notes.forEach((note, index) => {
                if (note.kind === 'rest' || !note.connections?.length) return
                const p = pos.get(index)
                if (!p) return
                for (const conn of note.connections) {
                  if (conn.role !== 'start') continue
                  let target = -1
                  for (let j = index + 1; j < measure.notes.length; j++) {
                    const other = measure.notes[j]
                    if (other.kind === 'rest') continue
                    if (other.connections.some(c => c.type === conn.type && c.number === conn.number && (c.role === 'stop' || c.role === 'continue'))) {
                      target = j
                      break
                    }
                  }
                  if (target < 0) continue
                  const q = pos.get(target)
                  if (!q) continue
                  const inkTop = Math.min(connectionInkTop(p.y, p.dots), connectionInkTop(q.y, q.dots))
                  const d = connectionArcPath(p.x, q.x, inkTop - 4.2)
                  if (!d) continue
                  if (conn.type === 'tie') {
                    nodes.push(<path key={`tie-${index}-${target}`} className="note-tie" d={d} />)
                  } else {
                    nodes.push(<path key={`slur-${index}-${target}-${conn.number}`} className="note-slur" d={d} />)
                  }
                }
              })
              return nodes.length ? <g className="melody-connections" pointerEvents="none">{nodes}</g> : null
            })()}

            {bandHere && lyricBand && (() => {
              const cells: { key: string; x: number; noteId?: string; beat?: number; lyric?: string; extra?: string[] }[] = []
              const covered = new Set<number>()
              measure.notes.forEach((note, index) => {
                const at = starts[index]
                covered.add(Math.round(at * 1000))
                cells.push({ key: `n-${note.id}`, x: noteX(index), noteId: note.id, lyric: note.lyric, extra: note.lyricLines })
              })
              for (let beat = 0; beat < beatCount; beat += 1) {
                if (covered.has(Math.round(beat * 1000))) continue
                cells.push({ key: `b-${beat}`, x: tabBeatX(measure, beat, beatCount), beat })
              }
              return cells.map(cell => Array.from({ length: Math.max(1, lyricBand.lines) }, (_, line) => (
                <LyricCell key={`lyc-${cell.key}-${line}`} noteId={cell.noteId ?? `${measure.id}-${cell.key}`} line={line}
                  value={cell.noteId ? (line === 0 ? cell.lyric || '' : cell.extra?.[line] || '') : ''}
                  x={cell.x - 17} y={measure.y + MELODY_LYRIC_TOP + line * MELODY_LYRIC_STEP} width={34} height={MELODY_LYRIC_H}
                  onCommit={(_, commitLine, value) => {
                    if (cell.noteId) lyricBand.onCommit(cell.noteId, commitLine, value)
                    else if (cell.beat !== undefined) lyricBand.onCommitBeat?.(measure.id, cell.beat, commitLine, value)
                  }} />
              )))
            })()}
          </g>
        )
      })}
    </g>
  )
}
