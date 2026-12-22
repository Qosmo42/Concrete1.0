import { ACCIDENTAL_GLYPHS } from './accidentals.js'
import {LyricText} from '@voxsplit/score-react/layout'
import { sheetChordFont, sheetChordHeight } from './chordData.js'
import { connectionArcPath } from './tabGeometry.js'
import MeasureEnding from './MeasureEnding.js'
import { heldBeats } from './bridge.js'
import type { EditorMeasure, EditorNote, ScoreDocument } from './bridge.js'

interface ChordScoreProps {
  measures: (EditorMeasure & { x: number; y: number; width: number })[]
  document: ScoreDocument
  selectedId: string | null
  selectedIds: string[]
  multiSelect: boolean
  inputCursor: { measureId: string; slot: number } | null
  activeChord: { measureId: string; slot: number } | null
  lyricEditing: boolean
  previewMode: boolean
  onPickBeat: (measureId: string, beat: number, symbol?: string, note?: EditorNote) => void
  onCommitLyric: (noteId: string, line: number, value: string) => void
  onSelectNote: (note: EditorNote, shift?: boolean) => void
  onDeleteLyricLine?: (line: number) => void
}

const CELL_PAD = 5
function chordBoxWidth(symbol: string, fontSize: number): number {
  const chars = Array.from(symbol)
  let width = chars.length * fontSize * 0.62
  if (typeof document !== 'undefined') {
    const ctx = document.createElement('canvas').getContext('2d')
    if (ctx) {
      ctx.font = `600 ${fontSize}px 'Arial Narrow', Arial, sans-serif`
      width = ctx.measureText(symbol).width
    }
  }
  return Math.max(30, width + 10)
}

function lyricOf(note: EditorNote | undefined, line: number): string {
  if (!note) return ''
  if (line === 0) return note.lyricLines[0] ?? note.lyric ?? ''
  return note.lyricLines[line] ?? ''
}

function noteStartBeats(notes: EditorNote[], unit: number): number[] {
  const result: number[] = []
  let acc = 0
  for (const note of notes) {
    result.push(acc)
    acc += heldBeats(note) / unit
  }
  return result
}

function chordLabel(symbol: string) {
  const chars = Array.from(symbol)
  return chars.map((ch, i) => {
    if (ch === '♯' || ch === '♭') {
      return <tspan key={i} style={{ fontFamily: 'VoxScoreSymbols' }} fontSize="0.72em">{ch}</tspan>
    }
    if (i === chars.length - 1 && i > 0 && /\d/.test(ch) && chars[i - 1] !== '/' && !/[♯♭]/.test(chars[i - 1])) {
      return <tspan key={i} fontSize="0.9em">{ch}</tspan>
    }
    return ch
  })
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
    <foreignObject x={x} y={y} width={width} height={height} className="chord-lyric-cell">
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

export default function ChordScore({
  measures, document, selectedId, selectedIds, multiSelect, inputCursor, activeChord, lyricEditing, previewMode, onPickBeat, onCommitLyric, onSelectNote,
}: ChordScoreProps) {
  const score = document.score
  const lyricLines = Math.max(1, score.lyricLineCount, ...measures.flatMap(measure => measure.notes.map(note => note.lyricLines.length)))
  const hasMelody = measures.some(measure => measure.notes.some(note => note.kind === 'note'))
  const chordFont = sheetChordFont(score.chordBox.fontSize)
  const chordH = sheetChordHeight(score.chordBox.fontSize)
  const lyricBaseOffset = Math.max(-5, score.style.lyricGap) + (hasMelody ? 60 : 38) + chordH / 2 - 11
  const lyricSize = Math.max(12, Math.min(28, score.style.fonts.lyric?.size || 18))
  const boxBg = score.chordBox.background || '#ffffff'
  const boxBorder = score.chordBox.border || '#3d3d3d'
  const boxColor = score.chordBox.color || '#3d3d3d'
  const overrideOf = (measure: EditorMeasure) =>
    score.style.lineOverrides.find(line => String(line.measureNumber) === String(measure.number))

  const lines: { first: (typeof measures)[number]; last: (typeof measures)[number]; override: ReturnType<typeof overrideOf> }[] = []
  measures.forEach((measure, index) => {
    const isStart = index === 0 || measure.y > measures[index - 1].y
    if (isStart) lines.push({ first: measure, last: measure, override: overrideOf(measure) })
    else if (lines.length) lines[lines.length - 1].last = measure
  })

  let activeMeter = { beats: score.beats || 4, beatType: score.beatType || 4 }
  return (
    <g className="chord-score">

      {lines.map(line => line.override?.background ? (
        <rect key={`row-bg-${line.first.id}`} className="chord-row-bg"
          x={line.first.x - 12} y={line.first.y - chordH / 2 - 4}
          width={Math.max(0, line.last.x + line.last.width - 12 - (line.first.x - 12))} height={chordH + 8}
          fill={line.override.background} />
      ) : null)}
      {measures.map((measure, measureIndex) => {
        const priorMeter = activeMeter
        const meter = measure.timeChange || priorMeter
        activeMeter = meter
        const unit = 4 / meter.beatType
        const cellCount = Math.max(1, meter.beats)
        const leftX = measure.x - 12
        const rightX = measure.x + measure.width - 12
        const span = Math.max(20, rightX - leftX)
        const starts = noteStartBeats(measure.notes, unit)

        // A lyric-only chord bar contains silent timing slots. In a melody
        // bar an actual rest has its own rhythm, unlike a harmony placeholder.
        const pitchedBar = measure.notes.some(n => n.kind === 'note')
        const inMelody = (n: EditorNote) => n.kind === 'note' ||
          (pitchedBar && n.kind === 'rest' && !n.chordHolder && !n.chordPlaceholder)
        const levels = (n: EditorNote) => ['eighth', '16th', '32nd', '64th'].indexOf(n.type) + 1
        const melodyGroups = new Map<number, number[]>()
        measure.notes.forEach((note, i) => {
          if (!inMelody(note)) return
          const beatIndex = Math.floor(starts[i] + 1e-6)
          const list = melodyGroups.get(beatIndex) || []
          list.push(i)
          melodyGroups.set(beatIndex, list)
        })
        const melodyFractions = new Map<number, number>()
        melodyGroups.forEach(indices => {
          if (indices.length === 1) melodyFractions.set(indices[0], 0.5)
          else if (indices.length === 2) {
            melodyFractions.set(indices[0], 0.3)
            melodyFractions.set(indices[1], 0.7)
          } else indices.forEach((idx, k) => melodyFractions.set(idx, (k + 0.5) / indices.length))
        })
        const noteAtBeat = (beat: number): EditorNote | undefined => {
          for (let i = 0; i < measure.notes.length; i++) {
            const start = Math.floor(starts[i] + 1e-6)
            const end = Math.ceil(starts[i] + heldBeats(measure.notes[i]) / unit - 1e-6)
            if (beat >= start && beat < end) return measure.notes[i]
          }
          return measure.notes.find((_, i) => Math.floor(starts[i] + 1e-6) === beat)
        }
        const startsAtBeat = (beat: number): EditorNote | undefined => {
          for (let i = 0; i < measure.notes.length; i++) {
            if (Math.abs(starts[i] - beat) < 1e-6) return measure.notes[i]
          }
          return undefined
        }

        const desired = Array.from({ length: cellCount }, (_, beat) => {
          const symbol = startsAtBeat(beat)?.chordSymbol
          return Math.max(symbol ? chordBoxWidth(symbol, chordFont) + CELL_PAD : 24,
            (melodyGroups.get(beat)?.length || 0) * 22)
        })
        const total = desired.reduce((a, b) => a + b, 0)
        const inset = Math.min(10, span / 16)
        const space = span - 2 * inset
        const extra = Math.max(0, space - total) / cellCount
        const widths = desired.map(w => w * Math.min(1, space / total) + extra)
        const edges = [leftX + inset]
        for (const w of widths) edges.push(edges[edges.length - 1] + w)
        const center = (beat: number) => edges[beat] + widths[beat] / 2
        const isLineStart = measureIndex === 0 || measure.y > measures[measureIndex - 1].y
        const barStyle = measure.barline?.style || 'none'
        const y = measure.y
        const { measureNumberFrequency: frequency, measureNumberForm: form } = score.style
        const numbered = frequency === 1 ? isLineStart && measureIndex > 0
          : frequency === 2 || (frequency > 2 && (measureIndex + 1) % frequency === 0)
        const numberY = measure.ending ? y - Math.max(48, chordH / 2 + 28) : y - chordH / 2 - 10
        const numberWidth = String(measure.number).length * 9 + 6
        return (
          <g key={measure.id} data-chord-measure={measure.id}>
            {numbered && <g className="chord-measure-number" pointerEvents="none">
              {form === 'boxed' && <rect x={leftX - numberWidth / 2} y={numberY - 14}
                width={numberWidth} height={18} fill="none" stroke="#333" />}
              <text x={leftX} y={numberY} textAnchor="middle" fontSize={14} fill="#333">
                {form === 'bracket' ? `〔${measure.number}〕` : measure.number}
              </text>
            </g>}
            {(meter.beats !== priorMeter.beats || meter.beatType !== priorMeter.beatType) &&
              <text className="measure-meter-mark" x={leftX + 12} y={y - 22}>{meter.beats}/{meter.beatType}</text>}
            <MeasureEnding measures={measures} index={measureIndex} y={y - 34} dx={-12} />
            {measure.chordColor && <rect className="chord-measure-color" x={leftX} y={y - chordH / 2 - 4}
              width={span} height={chordH + 8} fill={measure.chordColor} pointerEvents="none" />}
            {measure.chordSkip && <text x={rightX - 21} y={y - 34}>⇥</text>}

            {isLineStart && barStyle !== 'repeat-left' && barStyle !== 'repeat-both' &&
              <line className="barline chord-barline" x1={leftX} x2={leftX} y1={y - 15} y2={y + 15} />}
            {barStyle === 'final' || barStyle === 'light-heavy'
              ? <>
                <line className="barline" x1={rightX - 4} x2={rightX - 4} y1={y - 15} y2={y + 15} />
                <line className="barline barline-thick" x1={rightX} x2={rightX} y1={y - 15} y2={y + 15} strokeWidth={3.4} />
              </>
              : barStyle === 'double'
                ? <>
                  <line className="barline" x1={rightX - 5} x2={rightX - 5} y1={y - 15} y2={y + 15} />
                  <line className="barline" x1={rightX} x2={rightX} y1={y - 15} y2={y + 15} />
                </>
                : barStyle === 'repeat-right' || barStyle === 'repeat-both'
                  ? <>
                    <circle className="repeat-dot" cx={rightX - 8} cy={y - 10} r={1.4} />
                    <circle className="repeat-dot" cx={rightX - 8} cy={y - 1} r={1.4} />
                    <line className="barline" x1={rightX - 4} x2={rightX - 4} y1={y - 15} y2={y + 15} />
                    <line className="barline barline-thick" x1={rightX} x2={rightX} y1={y - 15} y2={y + 15} strokeWidth={3.4} />
                  </>
                  : <line className="barline" x1={rightX} x2={rightX} y1={y - 15} y2={y + 15} />}
            {barStyle === 'repeat-left' || barStyle === 'repeat-both' ? <>
              <line className="barline barline-thick" x1={leftX} x2={leftX} y1={y - 15} y2={y + 15} strokeWidth={3.4} />
              <line className="barline" x1={leftX + 4} x2={leftX + 4} y1={y - 15} y2={y + 15} />
              <circle className="repeat-dot" cx={leftX + 8} cy={y - 10} r={1.4} />
              <circle className="repeat-dot" cx={leftX + 8} cy={y - 1} r={1.4} />
            </> : null}

            {Array.from({ length: cellCount }, (_, beat) => {
              const cx = center(beat)
              const cellWidth = widths[beat]
              const note = noteAtBeat(beat)
              const startNote = startsAtBeat(beat)
              const symbol = startNote?.chordSymbol || ''
              const markedSustain = startNote?.chordMark?.mark === 'sustain'
              const markedRest = startNote?.chordMark?.mark === 'rest'
              const active = activeChord?.measureId === measure.id && activeChord.slot === beat
              const cursor = inputCursor?.measureId === measure.id && inputCursor.slot === beat
              const showBox = !!symbol && symbol !== '-' && symbol !== '\\' && symbol !== '0' && !markedSustain && !markedRest
              const displayText = markedSustain ? '-' : markedRest ? '\\' : symbol === '-' ? '-' : symbol === '\\' ? '\\' : symbol === '0' ? '0' : (showBox ? symbol : '-')
              const isSelected = !!note && (selectedId === note.id || selectedIds.includes(note.id))
              const activeW = Math.min(cellWidth - 4, Math.max(chordBoxWidth(displayText, chordFont) + 6, 34))
              return (
                <g key={`cell-${beat}`} className="chord-cell" data-chord-beat={beat} data-cell-measure={measure.id}>
                  <rect className="chord-cell-hit" x={edges[beat]} y={y - chordH / 2 - 3} width={cellWidth} height={chordH + 6} rx={3}
                    fill="transparent"
                    data-chord-measure={measure.id} data-chord-beat={beat}
                    style={{ cursor: previewMode ? 'default' : 'pointer' }}
                    onClick={event => {
                      event.stopPropagation()
                      if (previewMode) return
                      if ((multiSelect || event.shiftKey || lyricEditing) && startNote) { onSelectNote(startNote, event.shiftKey); return }
                      onPickBeat(measure.id, beat, showBox ? symbol : undefined, startNote)
                    }} />

                  <rect className="chord-play-bg" x={cx - activeW / 2} y={y - chordH / 2 - 3} width={activeW} height={chordH + 6} rx={4} />
                  {cursor && <rect className="chord-input-cursor" x={edges[beat] + 2} y={y - chordH / 2 - 2} width={Math.max(1, cellWidth - 4)} height={chordH + 4} rx={4} />}
                  {active && <rect className="note-chord-active" x={cx - activeW / 2}
                    y={y - chordH / 2 - 3} width={activeW} height={chordH + 6} rx={4} />}
                  {isSelected && <rect className="chord-cell-selected" x={edges[beat] + 2} y={y - chordH / 2 - 2} width={Math.max(1, cellWidth - 4)} height={chordH + 4} rx={4} />}
                  {showBox ? (() => {
                    const natural = chordBoxWidth(displayText, chordFont)
                    const boxW = Math.max(6, Math.min(cellWidth - CELL_PAD, natural))
                    return <g className="note-chord-box" data-chord-measure={measure.id} data-chord-beat={beat}>
                      <rect x={cx - boxW / 2} y={y - chordH / 2} width={boxW} height={chordH} rx={3}
                        fill={boxBg} stroke={boxBorder} strokeWidth={1} />
                      <text className="note-chord" x={cx} y={y + chordFont * 0.36} textAnchor="middle"
                        textLength={natural > boxW ? Math.max(3, boxW - 8) : undefined} lengthAdjust="spacingAndGlyphs"
                        style={{ fill: boxColor, fontSize: chordFont, fontWeight: 600, fontFamily: "'Arial Narrow', Arial, sans-serif" }}>{startNote?.chordMark?.display === 'degree' && /^\d[79]/.test(displayText)
                          ? <>{displayText[0]}<tspan dy={-chordFont * .32} fontSize="0.72em">{displayText[1]}</tspan><tspan dy={chordFont * .32}>{chordLabel(displayText.slice(2))}</tspan></>
                          : chordLabel(displayText)}</text>
                    </g>
                  })() : !symbol && !markedSustain && !markedRest ? (
                    !previewMode && <rect className="chord-empty-cell" x={edges[beat] + 2.5} y={y - chordH / 2}
                      width={Math.max(1, cellWidth - 5)} height={chordH} rx={4} stroke="#bfc4cb" fill="none"
                      strokeDasharray="4 3" pointerEvents="none" />
                  ) : (
                    <text className="chord-dash" x={cx} y={y + 5} textAnchor="middle"
                      style={{ fontSize: chordFont, fontWeight: 400, fill: '#3d3d3d', fontFamily: "'Arial Narrow', Arial, sans-serif" }}>{displayText}</text>
                  )}

                  {startNote && Array.from({ length: lyricLines }, (_, line) => {
                    const value = lyricOf(startNote, line)
                    const ly = y + lyricBaseOffset + line * Math.round(lyricSize * 1.25)
                    if (lyricEditing && !previewMode) {
                      return <LyricCell key={line} noteId={startNote.id} line={line} value={value}
                        x={cx - cellWidth / 2 + 1} y={ly - lyricSize} width={Math.max(18, cellWidth - 2)} height={lyricSize + 8}
                        onCommit={onCommitLyric} />
                    }
                    if (!value) return null
                    return <LyricText key={line} chord x={cx} y={ly} width={cellWidth}
                      font={score.style.fonts.lyric} size={lyricSize} text={value} />
                  })}
                </g>
              )
            })}

            {hasMelody && (() => {
              const my = y + chordH / 2 + 23
              const melodyX = (i: number) => {
                const beat = Math.floor(starts[i] + 1e-6)
                return beat < cellCount ? edges[beat] + widths[beat] * (melodyFractions.get(i) ?? 0.5) : rightX
              }
              const brackets = []
              for (let i = 0; i < measure.notes.length; i++) {
                const ratio = measure.notes[i].tuplet
                if (!ratio || !inMelody(measure.notes[i])) continue
                const first = melodyX(i)
                let count = 1
                while (count < ratio.actual && measure.notes[i + 1]?.tuplet?.actual === ratio.actual &&
                  measure.notes[i + 1]?.tuplet?.normal === ratio.normal && inMelody(measure.notes[i + 1])) {
                  count++
                  i++
                }
                const last = melodyX(i)
                const mid = (first + last) / 2
                brackets.push(<g key={i} transform={`translate(0 ${my + 19})`}>
                  <path d={`M${first - 4} -4v4H${mid - 8} M${last + 4} -4v4H${mid + 8}`} fill="none" stroke="currentColor" />
                  <text x={mid} y={4} fontSize={12} textAnchor="middle">{ratio.actual}</text>
                </g>)
              }
              return <g className="chord-melody">
                {brackets}
                {measure.notes.map((n, i) => {
                  const start = n.connections.find(c => c.role === 'start')
                  if (!start) return null
                  const end = measure.notes.findIndex((other, k) => k > i && other.voice === n.voice &&
                    other.connections.some(c => c.type === start.type && c.number === start.number && c.role === 'stop'))
                  if (end < 0) return null
                  const dots = Math.max(0, ...measure.notes.slice(i, end + 1).map(note => document.toJianpu(note).octaveDot))
                  const d = connectionArcPath(melodyX(i), melodyX(end), my - 12 - dots * 5)
                  return d && <path key={'arc-' + i} className={start.type === 'tie' ? 'note-tie' : 'note-slur'} d={d} />
                })}
                {measure.notes.map((note, i) => {
                  if (!inMelody(note)) return null
                  const start = starts[i]
                  const nextStart = start + heldBeats(note) / unit
                  const beatIndex = Math.floor(start + 1e-6)

                  const x = melodyX(i)
                  const view = note.kind === 'rest' ? { degree: 0, octaveDot: 0, accidental: '' as const } : document.toJianpu(note)
                  const accidental = ACCIDENTAL_GLYPHS[note.accidentalDisplay || view.accidental]?.id
                  const hitWidth = Math.min(accidental ? 30 : 24, (widths[beatIndex] || 18) / (melodyGroups.get(beatIndex)?.length || 1))
                  const underline = levels(note)
                  const next = measure.notes[i + 1]
                  const joinLevels = next && inMelody(next) && next.voice === note.voice &&
                    Math.floor(starts[i+1] + 1e-6) === beatIndex ? Math.min(underline, levels(next)) : 0
                  const dashes: number[] = []
                  for (let b = beatIndex + 1; b < cellCount; b++) {
                    if (b + 0.5 < nextStart - 1e-6) dashes.push(b)
                  }
                  return <g key={note.id} className="chord-melody-note" style={{ cursor: previewMode ? 'default' : 'pointer' }}
                    onClick={event => { if (!previewMode) { event.stopPropagation(); onSelectNote(note, event.shiftKey) } }} data-melody-note-id={note.id} data-note-id={note.id}>

                    <rect style={{ pointerEvents: previewMode ? 'none' : 'all', opacity: (selectedId === note.id || selectedIds.includes(note.id)) && !previewMode ? 1 : undefined }} className="chord-melody-bg" x={x - hitWidth / 2} y={my - 19} width={hitWidth} height={32} rx={4} />

                    {Array.from({ length: Math.abs(view.octaveDot) }, (_, dot) => (
                      <circle key={dot} cx={x} r={2} cy={view.octaveDot > 0
                        ? my - 21 - dot * 5.3
                        : my + (underline > 0 ? 10.2 : 7) + dot * 5.3} />
                    ))}
                    {accidental && <use className="note-accidental-glyph" href={`#${accidental}`} x={x - 19} y={my - 18} width={13} height={13} />}
                    <text x={x} y={my} textAnchor="middle" style={{ fontSize: 20, fontFamily: "'Arial Narrow', Arial, sans-serif", fill: '#111' }}>
                      {view.degree}
                    </text>
                    {Array.from({ length: unit === 1 && heldBeats(note) >= 2 && Number.isInteger(heldBeats(note)) ? 0 : note.dots }, (_, k) => (
                      <circle key={`d${k}`} cx={x + 8} cy={my - 4} r={1.5} />
                    ))}
                    {Array.from({ length: underline }, (_, k) => (
                      <line key={`u${k}`} x1={x - 7} x2={k < joinLevels ? melodyX(i+1) - 6 : x + 7} y1={my + 3.2 + k * 2.8} y2={my + 3.2 + k * 2.8} stroke="#111" strokeWidth={1.4} />
                    ))}
                    {dashes.map(b => (
                      <text key={`s${b}`} className="chord-melody-dash" x={center(b)} y={my} textAnchor="middle"
                        style={{ fontSize: 20, fontFamily: "'Arial Narrow', Arial, sans-serif", fill: '#111' }}>-</text>
                    ))}
                  </g>
                })}
              </g>
            })()}

            {isLineStart && Array.from({ length: lyricLines }, (_, line) => {
              const mark = overrideOf(measure)?.lyricMarks?.[line]
              if (!mark) return null
              const ly = y + lyricBaseOffset + line * Math.round(lyricSize * 1.25)
              return <text key={`lyric-mark-${line}`} className="chord-lyric-mark" x={leftX + 8} y={ly - 1} textAnchor="end"
                style={{ fontSize: 15, fontFamily: "'Songti SC', 'SimSun', serif", fill: '#3d3d3d' }}>{mark}</text>
            })}
          </g>
        )
      })}
    </g>
  )
}
