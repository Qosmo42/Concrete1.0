import { createMarkPlacement } from '@voxsplit/score-react/layout'
import { spaceHeadMarks } from './headSpacing.js'
import type { FontStyle } from '@voxsplit/score-core'
import { lyricStart, lyricStep, lyricEnd, lyricWidth } from '@voxsplit/score-react/layout'
import {LyricText} from '@voxsplit/score-react/layout'
import ConnectingMark from './ConnectingMark.js'
import { isHairpin, isSlide, markEndpoints, rangedHairpins } from './markEndpoints.js'
import MeasureEnding from './MeasureEnding.js'
import { heldBeats, guitarPosition, type EditorMeasure, type EditorNote, type JianpuView } from './bridge.js'
import { HEAD_MARKS, MARK_GROUPS, type MarkDefinition } from './markCatalog.js'
import { MARK_BEND, type MarkArt } from './markArt.js'
import MarkArtIcon from './MarkArtIcon.js'
import { stringCount } from './instruments.js'
import { beatLayout } from './staffGeometry.js'
import { tabMarkLift, TAB_HEADER_WIDTH, TAB_LINE_GAP, TAB_FRAME_LIFT, tabBeatX, tabNoteX, tabTieCrescent } from './tabGeometry.js'
import ChordCard from './ChordCard.js'
import { CHORD_CARD_SIZE, chordShape } from './chordDiagram.js'

interface TabScoreProps {
  verseGap?: number
  chordGap?: number
  lyricFontStyle?: FontStyle
  onGracePick?: (noteId: string, graceId: string) => void
  measures: (EditorMeasure & { x: number; y: number; width: number })[]
  selectedId: string | null
  selectedIds?: string[]

  tuning: number[]

  beats: number

  beatType?: number

  showChordFrames: boolean

  showJianpu: boolean

  hasMelody?: boolean

  numberFrequency?: number

  showFretNumbers?: boolean
  jianpuOf: (note: EditorNote) => JianpuView

  onPickBeat?: (measureId: string, beat: number) => void

  onPickSlot?: (measureId: string, beat: number) => void

  cursor?: { measureId: string; slot: number; pos?: number } | null

  chordEditing?: boolean
  onSelect: (note: EditorNote, shift?: boolean) => void
}

const MARK_LOOKUP: Record<string, MarkDefinition> = Object.fromEntries(
  MARK_GROUPS.flatMap(group => group.items.map(item => [item.id, item])),
)

const slotOf = (id: string): 'top' | 'left' | 'right' | 'bottom' => {
  const head = HEAD_MARKS.get(id)
  if (head) return head.side
  const raw = MARK_LOOKUP[id]?.slot
  if (!raw) return 'top'
  if (raw === 'bottomLeft' || raw === 'leftFar' || raw === 'topLeft') return 'left'
  if (raw === 'bottomRight' || raw === 'rightFar' || raw === 'topRight') return 'right'
  if (raw === 'bottom') return 'bottom'
  return raw === 'left' || raw === 'right' ? raw : 'top'
}
const markText = (id: string) => MARK_LOOKUP[id]?.glyph || MARK_LOOKUP[id]?.text || ''

function technique(note: EditorNote, ...ids: string[]) {
  const id = ids.find(key => note.ornaments.includes(key))
  if (!id) return {}
  const style = note.ornamentStyles?.[id]
  return {
    'data-mark': id,
    'data-note-id': note.id,
    'data-technique': true,
    style: {
      color: style?.color,
      ...(style?.size ? { transformBox: 'fill-box' as const, transformOrigin: 'center', scale: style.size } : {}),
    },
  }
}
const STRUM_MARK_DIR: Record<string, 'up' | 'down'> = {
  gt6: 'up', gt7: 'down', bs11: 'up', bs12: 'down', uk1: 'up', uk2: 'down',
}

const TAB_BEAM_LEVEL: Record<string, number> = { eighth: 1, '16th': 2, '32nd': 3, '64th': 4 }

const ARTICULATION_ARC: Record<string, string> = Object.fromEntries(
  Object.values(MARK_LOOKUP).filter(item => item.arc).map(item => [item.id, item.arc as string]),
)

const STEP_SEMI: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }

const BEND_SCALE = TAB_LINE_GAP / 9.6

const arpeggioSpanPaths = (height:number,direction:string) => {
 const count=Math.max(2,Math.ceil(height/4))
 const step=(height-3)/count
 const points=Array.from({length:count},(_,i)=>'Q '+(i%2?0:6)+' '+(3+(i+.5)*step)+' 3 '+(3+(i+1)*step))
 return {wave:'M3 1 L3 3 '+points.join(' '),arrow:'M0 4 L3 0.5 L6 4',flip:direction==='down'?'translate(0 '+height+') scale(1 -1)':undefined}
}
const strumArrowPath = (x: number, spanTop: number, spanBottom: number, direction: 'up' | 'down') => {
  const halfW = 2.6
  const head = 4.2
  if (direction === 'down') {
    const tip = spanBottom + head
    return `M ${x} ${spanTop} L ${x} ${tip} M ${x - halfW} ${tip - head} L ${x} ${tip} L ${x + halfW} ${tip - head}`
  }
  const tip = spanTop - head
  return `M ${x} ${tip} L ${x} ${spanBottom} M ${x - halfW} ${tip + head} L ${x} ${tip} L ${x + halfW} ${tip + head}`
}

export default function TabScore({
  lyricFontStyle, verseGap = 0, chordGap = 0,
  measures, selectedId, selectedIds = [], tuning, beats, beatType = 4, showChordFrames, showJianpu, showFretNumbers = true, hasMelody = false, numberFrequency = 1, jianpuOf, onPickBeat, onPickSlot, cursor = null, chordEditing = false, onSelect, onGracePick,
}: TabScoreProps) {
  const verseSize = Math.max(8, Math.min(72, lyricFontStyle?.size || 14))
  const strings = stringCount(tuning)

  const headerRatios = strings <= 4 ? [1 / 6, 1 / 2, 5 / 6] : [0.2, 0.5, 0.8]
  const headerLetters = ['T', 'A', 'B']



  const positionOf = (note: EditorNote): { string: number; fret: number } => {
    if (note.kind === 'rest') return { string: note.string ?? 1, fret: note.fret ?? 0 }
    if (note.string != null && note.fret != null) return { string: note.string, fret: note.fret }
    const midi = (note.octave + 1) * 12 + (STEP_SEMI[note.step] || 0) + note.alter
    return guitarPosition(midi, tuning)
  }

  const artMark = (mark: { id: string; art?: MarkArt; size?: number; color?: string }, cx: number, cy: number, height = 23) => {
    height *= mark.size ?? 1
    const art = mark.art as MarkArt
    const [, , viewWidth, viewHeight] = art.viewBox.split(/\s+/).map(Number)
    const width = viewHeight ? (viewWidth / viewHeight) * height : height
    return (
      <g key={`m-${mark.id}`} className="tab-mark-art" data-mark={mark.id} style={{ color: mark.color }} transform={`translate(${cx - width / 2},${cy - height / 2})`}>
        <MarkArtIcon art={art} height={height} />
      </g>
    )
  }

  const bendMark = (note: EditorNote, mark: { id: string }, x: number, y: number, endX: number | null) => {
    const bend = MARK_BEND[mark.id]
    if (!bend) return null
    const rise = bend.label==='full'?27:19
    const w = bend.kind==='vert'?0:Math.min(66,Math.max(15,(endX??x+32)-x-9))
    const falling = bend.kind==='down'
    const start=falling?y-rise:bend.kind==='vert'?y-6:y
    const end=falling?y:y-rise-6
    const tx=x+w
    const sign=falling?-1:1
    const d='M '+x+' '+start+' Q '+tx+' '+start+' '+tx+' '+end+' m -3 '+sign*5+' l 3 '+(-sign*5)+' 3 '+sign*5
    return <g key={mark.id} className="tab-bend" {...technique(note,mark.id)}>
      <path d={d}/><text textAnchor="middle" x={falling?x:x+w*0.55} y={Math.min(start,end)-5}>{bend.label}</text>
    </g>
  }

  const deadNoteLegends: { id: string; x: number; y: number }[] = []
  measures.forEach((measure, index) => {
    if (index > 0 && measures[index - 1].y === measure.y) return
    let end = index
    while (end + 1 < measures.length && measures[end + 1].y === measure.y) end += 1
    const hasDead = measures.slice(index, end + 1).some(m => m.notes.some(n => n.ornaments.includes('gt27')))

    if (hasDead) deadNoteLegends.push({ id: measure.id, x: measure.x - TAB_HEADER_WIDTH - 4, y: measure.y + 44 })
  })

  const connectionArcs: { key: string; d: string; type: 'tie' | 'slur' }[] = []

  const notePositions = new Map<string, number>()
  const tieHiddenMainIds = new Set<string>()
  {
    const flat: { id: string; x: number; y: number; connections: EditorNote['connections'] }[] = []
    measures.forEach(measure => {
      const lineGap = TAB_LINE_GAP
      const top = measure.y - (strings - 1) * lineGap
      const beatCount = measure.timeChange?.beats || beats || 4
      const beatScale = (measure.timeChange?.beatType || beatType || 4) / 4
      let walked = 0
      const noteBeat = measure.notes.map(note => {
        const start = walked
        walked += heldBeats(note) * beatScale
        return start
      })
      const beatSlots = new Map<number, number[]>()
      noteBeat.forEach((beat, index) => {
        const key = Math.floor(beat + 1e-6)
        const list = beatSlots.get(key) || []
        list.push(index)
        beatSlots.set(key, list)
      })
      const positions = measure.notes.map((note, index) => {
        const key = Math.floor(noteBeat[index] + 1e-6)
        const list = beatSlots.get(key) || [index]
        const x = tabNoteX(measure, noteBeat[index], Math.max(0, list.indexOf(index)), list.length, beatCount)
        return { note, x, start: noteBeat[index] }
      })
      spaceHeadMarks(positions, measure.x + 3, measure.x + measure.width - 3, note => positionOf(note).fret)
      positions.forEach(({ note, x }) => {
        notePositions.set(note.id, x)
        if (note.kind !== 'note') return
        const pos = positionOf(note)
        const y = top + (Math.min(strings, pos.string) - 1) * lineGap
        flat.push({ id: note.id, x, y, connections: note.connections })
      })
    })
    flat.forEach((item, index) => {
      for (const conn of item.connections) {
        if (conn.role !== 'start') continue
        let target = -1
        for (let j = index + 1; j < flat.length; j++) {
          const other = flat[j]
          if (other.connections.some(c => c.type === conn.type && c.number === conn.number && (c.role === 'stop' || c.role === 'continue'))) {
            target = j
            break
          }
        }
        const to = target >= 0 ? flat[target] : flat[index + 1]
        if (!to) continue

        const endX = target >= 0 && Math.abs(to.x - item.x) > 2 ? to.x : null
        const d = tabTieCrescent(item.x, item.y, endX, target >= 0 ? to.y : item.y)
        if (!d) continue
        connectionArcs.push({ key: `${conn.type}-${item.id}-${to.id}`, d, type: conn.type === 'tie' ? 'tie' : 'slur' })
        if (conn.type === 'tie') tieHiddenMainIds.add(to.id)
      }
    })
  }

  const ranges = rangedHairpins(measures, notePositions)
  const spanEnds = markEndpoints(measures, notePositions, id => isSlide(id) || !!ARTICULATION_ARC[id])
  const reserve = createMarkPlacement(id => MARK_LOOKUP[id]?.align === 'left')
  return (
    <g className="tab-score">
      {measures.map((measure, measureIndex) => {
        const lineGap = TAB_LINE_GAP
        const top = measure.y - (strings - 1) * lineGap
        const beatCount = measure.timeChange?.beats || beats || 4

        const beatScale = (measure.timeChange?.beatType || beatType || 4) / 4

        const meterLayout = beatLayout(measure.timeChange?.beats || beats || 4, measure.timeChange?.beatType || beatType || 4)
        const beamUnit = meterLayout.unit * beatScale

        const firstInRow = measureIndex === 0 || measures[measureIndex - 1].y !== measure.y

        const beatX = (beat: number) => tabBeatX(measure, beat, beatCount)
        let walked = 0
        const noteBeat = measure.notes.map(note => {
          const start = walked
          walked += heldBeats(note) * beatScale
          return start
        })

        const cursorBeat = cursor && cursor.measureId === measure.id
          ? (cursor.pos !== undefined
            ? (Math.abs(cursor.pos * beatScale - Math.round(cursor.pos * beatScale)) < 1e-6
              ? Math.round(cursor.pos * beatScale)
              : Math.floor(cursor.pos * beatScale + 1e-6))
            : cursor.slot)
          : null

        const noteX = (index: number) => notePositions.get(measure.notes[index].id)!

        const beamLevelOf = (note: EditorNote) => note.kind === 'rest' ? 0 : (TAB_BEAM_LEVEL[note.type] ?? 0)
        const levelsInBar = Math.max(1, ...measure.notes.map(beamLevelOf))
        const beamBaseY = measure.y + 16 + Math.max(0, levelsInBar - 2) * 5
        const stemBottom = beamBaseY + 1
        const stemNotes = measure.notes
          .map((note, index) => {
            if (note.kind === 'rest') return null

            const y1 = hasMelody && !note.stroke
              ? top + (positionOf(note).string - 1) * lineGap + 7
              : measure.y + 9
            return { id: note.id, x: noteX(index), y1, y2: stemBottom }
          })
          .filter((stem): stem is { id: string; x: number; y1: number; y2: number } => Boolean(stem))
        const beamGroups: number[][] = []
        let beamRun: number[] = []
        measure.notes.forEach((note, index) => {
          const level = beamLevelOf(note)
          if (!level) {
            if (beamRun.length) { beamGroups.push(beamRun); beamRun = [] }
            return
          }
          if (beamRun.length) {
            const prev = beamRun[beamRun.length - 1]
            const sameBeat = Math.floor(noteBeat[prev] / beamUnit + 1e-6) === Math.floor(noteBeat[index] / beamUnit + 1e-6)
            if (!sameBeat || prev !== index - 1) { beamGroups.push(beamRun); beamRun = [] }
          }
          beamRun.push(index)
        })
        if (beamRun.length) beamGroups.push(beamRun)
        const beams: { key: string; x1: number; x2: number; y: number }[] = []
        beamGroups.forEach((group, groupIndex) => {
          if (group.length === 1) {
            const x = noteX(group[0])
            for (let k = 0; k < beamLevelOf(measure.notes[group[0]]); k++) {
              beams.push({ key: `hook-${groupIndex}-${k}`, x1: x, x2: x + 8, y: beamBaseY - k * 5 })
            }
            return
          }
          const xs = group.map(index => noteX(index))
          const levels = group.map(index => beamLevelOf(measure.notes[index]))
          const maxLevel = Math.max(...levels)
          beams.push({ key: `b-${groupIndex}-1`, x1: xs[0], x2: xs[xs.length - 1], y: beamBaseY })
          for (let level = 2; level <= maxLevel; level++) {
            let start = -1
            for (let k = 0; k <= group.length; k++) {
              const on = k < group.length && levels[k] >= level
              if (on && start < 0) start = k
              if (!on && start >= 0) {
                const y = beamBaseY - (level - 1) * 5
                if (k - start >= 2) beams.push({ key: `b-${groupIndex}-${level}-${start}`, x1: xs[start], x2: xs[k - 1], y })
                else beams.push({ key: `b-${groupIndex}-${level}-${start}`, x1: xs[start], x2: xs[start] + (start === group.length - 1 ? -1 : 1) * Math.min(9, Math.abs(xs[start] - xs[start ? start - 1 : 1]) / 2), y })
                start = -1
              }
            }
          }
        })
        const sustainDashes: { key: string; x: number; y: number }[] = []
        measure.notes.forEach((note, index) => {
          if (note.kind === 'rest') return
          const extraBeats = Math.floor(heldBeats(note) + 1e-6) - 1
          if (extraBeats <= 0) return
          // Center the sustain mark in a gap so it cannot disappear into a string.
          const y = top + (Math.floor(strings / 2) - 0.5) * lineGap
          for (let k = 1; k <= extraBeats; k++) {
            sustainDashes.push({ key: `${note.id}-${k}`, x: tabBeatX(measure, noteBeat[index] + k * beatScale, beatCount), y })
          }
        })

        const chordsByBeat = new Map<number, { symbol: string; mark: typeof measure.notes[number]['chordMark'] }>()
        measure.notes.forEach((note, index) => {
          if (note.chordSymbol) {
            chordsByBeat.set(Math.min(beatCount - 1, Math.floor(noteBeat[index])), { symbol: note.chordSymbol, mark: note.chordMark })
          }
        })

        const articulationArcs = measure.notes.flatMap((note, index) => {
          const markId = note.ornaments.find(id => ARTICULATION_ARC[id])
          const end = spanEnds.get(note.id)
          if (!markId || !end) return []
          const p1 = positionOf(note)
          const p2 = positionOf(end.target)

          if (p1.string !== p2.string || p1.fret === p2.fret || (ARTICULATION_ARC[markId] === 'S' && !p1.fret)) return []
          const y = top + (Math.min(strings, p1.string) - 1) * lineGap - 9
          const x1 = noteX(index)
          const x2 = end.x
          const wrap = Math.abs(end.y - measure.y) > 1
          const right = wrap ? end.right : x2 - 6
          const start = x1 + 6
          const cx = (start + right) / 2
          const nextY = y + end.y - measure.y
          const path = wrap
            ? `M${start},${y} Q${cx},${y - 8} ${right},${y - 8} M${end.left},${nextY - 8} Q${(end.left + x2) / 2},${nextY - 8} ${x2 - 6},${nextY}`
            : `M${start},${y} Q${cx},${y - 13} ${right},${y}`
          return [{ id: note.id, note, markId, letter: ARTICULATION_ARC[markId], cx, path, y }]
        })

        const priorMeter = measures[measureIndex - 1]?.timeChange || { beats, beatType }
        const headerTop = top - (showJianpu ? 46 : 8)

        const showNumber = numberFrequency === 1
          ? firstInRow && measureIndex > 0
          : numberFrequency === 2 || (numberFrequency > 2 && (measureIndex + 1) % numberFrequency === 0)

        const frameBottom = top - chordGap - (showJianpu ? 33 : TAB_FRAME_LIFT) - tabMarkLift(measure)
        return (
          <g key={`tab-${measure.id}`} data-measure-id={measure.id}>
            <MeasureEnding measures={measures} index={measureIndex} y={Math.min(headerTop - 30, frameBottom - (measure.notes.some(n => n.chordSymbol) ? CHORD_CARD_SIZE.height + 12 : showChordFrames ? 42 : 0))} />
            {measure.notes.map((note, index) => {
              const ratio = note.tuplet
              if (!ratio) return null
              let first = index
              while (first > 0 && measure.notes[first - 1].tuplet?.actual === ratio.actual &&
                measure.notes[first - 1].tuplet?.normal === ratio.normal) first--
              if ((index - first) % ratio.actual) return null
              let last = index
              while (last + 1 < index + ratio.actual && measure.notes[last + 1]?.tuplet?.actual === ratio.actual &&
                measure.notes[last + 1]?.tuplet?.normal === ratio.normal) last++
              const mid = (noteX(index) + noteX(last)) / 2
              const y = top - 16
              return <g key={`tuplet-${note.id}`} className="tab-tuplet" pointerEvents="none">
                {last > index && <path d={`M${noteX(index)} ${y+4}v-4H${mid-9} M${mid+9} ${y}H${noteX(last)}v4`} fill="none" stroke="currentColor" />}
                <text x={mid} y={y+4} textAnchor="middle" fontSize={13} fontStyle="italic">{ratio.actual}</text>
              </g>
            })}
            {measure.timeChange && (measure.timeChange.beats !== priorMeter.beats || measure.timeChange.beatType !== priorMeter.beatType) &&
              <text className="measure-meter-mark" x={measure.x + 10} y={headerTop - 7}>{measure.timeChange.beats}/{measure.timeChange.beatType}</text>}
            {showNumber && <text className="measure-number tab-measure-number"
              x={firstInRow ? measure.x - TAB_HEADER_WIDTH : measure.x} y={headerTop}>{measure.number}</text>}

            {hasMelody && firstInRow && (
              <g className="tab-system-bracket">
                <rect x={measure.x - TAB_HEADER_WIDTH - 7} y={top} width={3.4} height={(strings - 1) * lineGap + 71} />
                <line x1={measure.x - TAB_HEADER_WIDTH} x2={measure.x - TAB_HEADER_WIDTH} y1={top} y2={top + (strings - 1) * lineGap + 71} />
                <path d={`M${measure.x - TAB_HEADER_WIDTH - 3.6},${top} C${measure.x - TAB_HEADER_WIDTH + 5},${top - 1} ${measure.x - TAB_HEADER_WIDTH + 8},${top - 6} ${measure.x - TAB_HEADER_WIDTH + 10},${top - 12}`} />
              </g>
            )}

            {showJianpu && measure.notes.map((note, index) => {
              if (note.kind === 'rest') return null
              const view = jianpuOf(note)
              const x = noteX(index)
              const y = top - 34
              return (
                <g key={`jp-${note.id}`} className="tab-jianpu">
                  <text x={x} y={y}>{`${view.accidental === 'natural' ? '' : view.accidental}${view.degree}`}</text>
                  {Array.from({ length: Math.min(2, view.octaveDot) }, (_, dot) => (
                    <circle key={`ud-${dot}`} cx={x - 3 + dot * 6} cy={y - 13} r={1.6} />
                  ))}
                  {Array.from({ length: Math.min(2, -view.octaveDot) }, (_, dot) => (
                    <circle key={`dd-${dot}`} cx={x - 3 + dot * 6} cy={y + 5} r={1.6} />
                  ))}
                </g>
              )
            })}

            {Array.from({ length: beatCount }, (_, beat) => {
              const x = beatX(beat)
              const entry = chordsByBeat.get(beat)
              const active = chordEditing && !!cursor && cursor.measureId === measure.id && Math.floor((cursorBeat ?? 0) + 1e-6) === beat
              if (entry) {

                if (chordShape(entry.mark?.root, entry.mark?.quality, strings)) {
                  return (
                    <ChordCard key={`cf-${beat}`} x={x} bottom={frameBottom} symbol={entry.symbol} mark={entry.mark}
                      strings={strings} measureId={measure.id} beat={beat} active={active} onPick={() => onPickBeat?.(measure.id, beat)} />
                  )
                }
                const natural = Math.max(25, entry.symbol.length * 8.5 + 10)
                const width = Math.min(natural, Math.max(25, measure.width / beatCount - 5))
                return (
                  <g key={`cf-${beat}`} className="tab-chord-frame tab-chord-frame-set"
                    data-chord-measure={measure.id} data-chord-beat={beat}
                    onClick={() => onPickBeat?.(measure.id, beat)}>
                    <rect x={x - width / 2} y={frameBottom - 30} width={width} height={30} rx={5} />
                    <text x={x} y={frameBottom - 10} textAnchor="middle" textLength={natural > width ? width - 6 : undefined} lengthAdjust="spacingAndGlyphs">{entry.symbol}</text>
                  </g>
                )
              }
              if (!showChordFrames) return null
              return (
                <g key={`cf-${beat}`} className={`tab-chord-frame ${active ? 'tab-chord-frame-active' : ''}`}
                  data-chord-measure={measure.id} data-chord-beat={beat}
                  onClick={() => onPickBeat?.(measure.id, beat)}>
                  <rect x={x - 12} y={frameBottom - 30} width={25} height={30} rx={5} />
                </g>
              )
            })}

            {firstInRow && headerLetters.map((letter, index) => (
              <text key={letter} className={`tab-string-label${strings <= 4 ? ' tab-string-label-4' : ''}`} x={measure.x - TAB_HEADER_WIDTH / 2}
                y={top + headerRatios[index] * (strings - 1) * lineGap} dominantBaseline="central">{letter}</text>
            ))}
            {firstInRow && (
              <line className="tab-line" x1={measure.x - TAB_HEADER_WIDTH} x2={measure.x - TAB_HEADER_WIDTH} y1={top} y2={top + (strings - 1) * lineGap} />
            )}
            {Array.from({ length: strings }, (_, index) => (
              <line key={`line-${index}`} className="tab-line" x1={firstInRow ? measure.x - TAB_HEADER_WIDTH : measure.x} x2={measure.x + measure.width}
                y1={top + index * lineGap} y2={top + index * lineGap} />
            ))}

            {(stemNotes.length > 0 || beams.length > 0 || sustainDashes.length > 0) && (
              <g className="tab-rhythm" pointerEvents="none">
                {stemNotes.map(stem => (
                  <line key={`stem-${stem.id}`} className="tab-stem" x1={stem.x} x2={stem.x} y1={stem.y1} y2={stem.y2} />
                ))}
                {beams.map(beam => (
                  <line key={`beam-${beam.key}`} className="tab-beam" x1={beam.x1} x2={beam.x2} y1={beam.y} y2={beam.y} />
                ))}
                {sustainDashes.map(dash => (
                  <line key={`dash-${dash.key}`} className="tab-sustain-dash" x1={dash.x - 6.8} x2={dash.x + 6.8} y1={dash.y} y2={dash.y} />
                ))}
              </g>
            )}

            {measure.capo > 0 && <text className="tab-capo" x={measure.x + 2} y={top - 52}>Capo {measure.capo}</text>}

            {cursor && cursor.measureId === measure.id && (
              <rect className="tab-slot-cursor" x={beatX(cursorBeat ?? 0) - 7.5} y={top}
                width={15} height={(strings - 1) * lineGap} rx={3} />
            )}

            {onPickSlot && Array.from({ length: beatCount }, (_, beat) => {
              const slotWidth = Math.max(20, measure.width) / beatCount
              return (
                <rect key={`slot-${beat}`} className="tab-slot-hit" x={beatX(beat) - slotWidth / 2} y={top - 8}
                  width={slotWidth} height={(strings - 1) * lineGap + 16}
                  onClick={() => onPickSlot(measure.id, beat)} />
              )
            })}

            {measure.notes.map((note, index) => {
              const x = noteX(index)
              const showNumber = showFretNumbers || note.fretVisible
              const fretLabel = (fret: number) => showNumber ? String(fret) : '×'
              const pos = positionOf(note)
              const fret = pos.fret
              const stringNum = Math.min(strings, pos.string)
              const y = top + (stringNum - 1) * lineGap

              const strumDir = note.ornaments.map(id => STRUM_MARK_DIR[id]).find(Boolean)

              const harmonicText = !showNumber ? null
                : note.ornaments.includes('gt9')
                  ? `${fretLabel(fret)}<${fret + 12}>`
                  : note.ornaments.includes('gt8') || note.ornaments.includes('bs8') || note.ornaments.includes('uk9') ? `<${fretLabel(fret)}>` : null
              const end = spanEnds.get(note.id)
              const marks = note.ornaments
                .filter(id => !STRUM_MARK_DIR[id] && !(end && isSlide(id)))

                .filter(id => !['arpeggio', 'gt8', 'gt22', 'gt17', 'gt18', 'gt23', 'gt24', 'gt25', 'gt26', 'gt27', 'gt32', 'gt33',
                  'bs4', 'bs7', 'bs8', 'bs9', 'bs10', 'uk3', 'uk8', 'uk9'].includes(id))

                .filter(id => !ARTICULATION_ARC[id])
                .map(id => ({ id, slot: slotOf(id), text: markText(id), art: MARK_LOOKUP[id]?.art,
                  size: note.ornamentStyles?.[id]?.size ?? 1, color: note.ornamentStyles?.[id]?.color }))
                .filter(mark => mark.text)

                .filter(mark => !MARK_BEND[mark.id])
              const marksIn = (slot: 'top' | 'left' | 'right' | 'bottom') => marks.filter(mark => mark.slot === slot)

              const span = note.strokeSpan
              const spanTop = span ? top + (Math.min(span.from, span.to) - 1) * lineGap : 0
              const spanBottom = span ? top + (Math.max(span.from, span.to) - 1) * lineGap : 0

              const extraTones = note.chord.map(tone => {
                const pitch = (tone.octave + 1) * 12 + STEP_SEMI[tone.step] + tone.alter
                const position = tone.string && tone.fret != null && tuning[strings - tone.string] + tone.fret === pitch
                  ? { string: tone.string, fret: tone.fret } : guitarPosition(pitch, tuning)
                return { tone, position }
              })

              if (note.kind === 'rest' && note.chordHolder) return null

              const playLabels = note.kind === 'note' && !span
                ? [harmonicText ?? fretLabel(fret), ...extraTones.map(t => fretLabel(t.position.fret))]
                : []
              const playHalfW = playLabels.length ? Math.max(...playLabels.map(label => Math.max(7, label.length * 5))) + 3 : 10
              const playYs = note.kind === 'note'
                ? (span ? [spanTop, spanBottom] : [y, ...extraTones.map(t => top + (Math.min(strings, t.position.string) - 1) * lineGap)])
                : []

              const hitLeft = index ? Math.max(1, Math.min(22, (x - noteX(index - 1)) / 2)) : 22
              const hitRight = index + 1 < measure.notes.length ? Math.max(1, Math.min(22, (noteX(index + 1) - x) / 2)) : 22
              const playTop = (playYs.length ? Math.min(...playYs) : y) - 9
              const playHeight = (playYs.length ? Math.max(...playYs) - Math.min(...playYs) : 0) + 18
              return (
                <g key={note.id} data-note-id={note.id} className={`score-note ${selectedId === note.id ? 'selected' : ''} ${selectedIds.includes(note.id) ? 'multi-selected' : ''} ${note.uncertain ? 'uncertain' : ''}`} onClick={e => onSelect(note, e.shiftKey)}>
                  <rect className="note-hit" x={x - hitLeft} y={top - 16} width={hitLeft + hitRight} height={(strings - 1) * lineGap + 32} rx={6} />
                  {note.grace.map((g, index) => {
                    if (g.pending && !onGracePick) return null
                    const midi = (g.octave + 1) * 12 + (STEP_SEMI[g.step] || 0) + g.alter
                    const string = g.string || pos.string
                    const fret = midi - (tuning.at(-string) ?? Infinity)
                    const gp = fret >= 0 && fret <= 24 ? { string, fret } : guitarPosition(midi, tuning)
                    const side = g.position === 'before' ? -1 : 1
                    const level = note.grace.slice(0, index).filter(other => other.position === g.position).length
                    const gx = x + side * (15 + level * 13)
                    const gy = g.pending ? y : top + (gp.string - 1) * lineGap
                    return <g key={g.id} className="tab-grace" onClick={e => {
                      e.stopPropagation()
                      onGracePick?.(note.id, g.id)
                    }}>
                      <rect x={gx - 6} y={gy - 6} width={12} height={12} rx={2} fill={g.pending ? '#bfdbfe' : 'white'} />
                      {!g.pending && <text x={gx} y={gy} fontSize={10} dominantBaseline="central" textAnchor="middle">{gp.fret}</text>}
                      <path d={`M${gx} ${gy-6} Q${(gx+x)/2} ${Math.min(y,gy)-15} ${x} ${y-7}`} stroke="currentColor" fill="none" />
                    </g>
                  })}
                  {note.kind === 'rest'

                    ? null
                    : span
                      ? (() => {
                        const direction = note.stroke === 'down' ? 'down' : 'up'
                        if (note.ornaments.includes('gt22') || note.ornaments.includes('arpeggio')) {

                          const heightLocal = spanBottom - spanTop + 4 * BEND_SCALE
                          const topLocal = direction === 'down' ? spanTop - 4 * BEND_SCALE : spanTop
                          const height8 = heightLocal / BEND_SCALE
                          const paths = arpeggioSpanPaths(height8, direction)
                          return (
                            <g {...technique(note, 'gt22', 'arpeggio')} className="tab-arpeggio tab-arpeggio-span"
                              transform={`translate(${x - 3.1875 * BEND_SCALE},${topLocal}) scale(${BEND_SCALE})`}>
                              <path d={paths.wave} transform={paths.flip} />
                              <path d={paths.arrow} transform={paths.flip} />
                            </g>
                          )
                        }

                        return <path className="tab-strum-line" d={strumArrowPath(x, spanTop, spanBottom, direction)} />
                      })()
                      : <g className="tab-fret-group">
                          {note.ornaments.includes('gt27')
                            ? (() => {

                              const rows = note.stroke
                                ? Array.from({ length: strings }, (_, i) => top + i * lineGap)
                                : [...new Set([y, ...extraTones.map(({ position }) => top + (Math.min(strings, position.string) - 1) * lineGap)])]
                              return (
                                <>
                                  {rows.map((sy, si) => (
                                    <g key={`mute-${si}`}>
                                      {showNumber && <rect className="tab-fret-bg" x={x - 7} y={sy - 8.5} width={14} height={17} />}
                                      <path {...technique(note, 'gt27')} className="tab-dead-x" d={`M ${x - 2.6} ${sy - 5} L ${x + 2.6} ${sy + 5} M ${x + 2.6} ${sy - 5} L ${x - 2.6} ${sy + 5}`} />
                                    </g>
                                  ))}
                                </>
                              )
                            })()
                            : tieHiddenMainIds.has(note.id)

                              ? null
                              : <>

                              {showNumber && <rect className="tab-fret-bg" x={x - Math.max(7, (harmonicText ?? fretLabel(fret)).length * 5)} y={y - 8.5}
                                width={Math.max(14, (harmonicText ?? fretLabel(fret)).length * 10)} height={17} />}
                              {note.ornaments.includes('gt25') || note.ornaments.includes('bs4')
                                ? <g {...technique(note, 'gt25', 'bs4')} className="tab-slap">
                                  <rect x={x - 6.5} y={y - 7.5} width={13} height={15} rx={1} fill="#fff" stroke="#111827" strokeWidth={1} />
                                  <path d={`M ${x - 3.2} ${y - 3.6} L ${x + 3.2} ${y + 3.6} M ${x + 3.2} ${y - 3.6} L ${x - 3.2} ${y + 3.6}`} fill="none" stroke="#111827" strokeWidth={1} strokeLinecap="round" />
                                </g>
                                : <text {...technique(note, 'gt8', 'gt9', 'bs8', 'uk9')} className={`tab-fret ${showNumber ? '' : 'tab-fret-cross'}`} x={x} y={y} dominantBaseline="central">{harmonicText ?? fretLabel(fret)}</text>}
                            </>}
                        </g>}
                  {note.kind !== 'rest' && !span && !note.ornaments.includes('gt27') && extraTones.map(({ tone, position }) => (
                    <g key={`${tone.step}${tone.alter}${tone.octave}`} className="tab-fret-group">
                      {showNumber && <rect className="tab-fret-bg" x={x - (String(position.fret).length > 1 ? 10 : 7)}
                        y={top + (Math.min(strings, position.string) - 1) * lineGap - 8.5}
                        width={String(position.fret).length > 1 ? 20 : 14} height={17} />}
                      <text className={`tab-fret tab-fret-extra ${showNumber ? '' : 'tab-fret-cross'}`}
                        x={x} y={top + (Math.min(strings, position.string) - 1) * lineGap} dominantBaseline="central">{fretLabel(position.fret)}</text>
                    </g>
                  ))}
                  {note.kind !== 'rest' && !span && note.fingering !== null && <text className="tab-fingering" x={x + 18} y={y - 8}>{note.fingering}</text>}

                  {note.kind !== 'rest' && !span && (note.stroke || strumDir) && (() => {
                    const dir = note.stroke ?? strumDir
                    const ax = x - 9
                    const len = 14

                    const ay = y - len / 2
                    const halfW = 2.6
                    const head = 3.4
                    const d = dir === 'down'
                      ? `M ${ax} ${ay + len} L ${ax} ${ay} M ${ax - halfW} ${ay + head} L ${ax} ${ay} L ${ax + halfW} ${ay + head}`
                      : `M ${ax} ${ay} L ${ax} ${ay + len} M ${ax - halfW} ${ay + len - head} L ${ax} ${ay + len} L ${ax + halfW} ${ay + len - head}`
                    return <path {...technique(note, 'gt6', 'gt7', 'bs11', 'bs12', 'uk1', 'uk2')} className="tab-stroke-arrow" d={d} fill="none" strokeWidth={0.8} strokeLinecap="round" strokeLinejoin="round" />
                  })()}
                  {note.ornaments.filter(id => MARK_BEND[id]).map(id => bendMark(note, { id }, x, y,
                    index + 1 < measure.notes.length ? noteX(index + 1) : null))}

                  {(note.ornaments.includes('gt17') || note.ornaments.includes('uk3')) && <circle {...technique(note, 'gt17', 'uk3')} className="tab-cut-dot" cx={x} cy={top - 15} r={2.4} />}
                  {note.ornaments.includes('gt18') && <circle {...technique(note, 'gt18')} className="tab-mute-ring" cx={x} cy={top - 15} r={2.6} />}

                  {(note.ornaments.includes('gt26') || note.ornaments.includes('uk8') || note.ornaments.includes('bs7')) && (
                    <path {...technique(note, 'gt26', 'uk8', 'bs7')} className="tab-vibrato" stroke="#111827" strokeWidth={1} fill="none" strokeLinecap="round"
                      d={`M ${x - 9.25} ${y - 10.5} c 1.54 -2.6 3.08 -2.6 4.63 0 c 1.54 2.6 3.08 2.6 4.63 0 c 1.54 -2.6 3.08 -2.6 4.63 0 c 1.54 2.6 3.08 2.6 4.63 0`} />
                  )}

                  {note.ornaments.includes('gt32') && (
                    <path {...technique(note, 'gt32')} className="tab-body-tap" transform={`translate(${x},${top + (strings - 1) * lineGap + 16.5}) scale(1.35)`}
                      d="M 0 -3.5 V 3.5 M -3.03 -1.75 L 3.03 1.75 M -3.03 1.75 L 3.03 -1.75" />
                  )}
                  {note.ornaments.includes('gt33') && (
                    <path {...technique(note, 'gt33')} className="tab-body-tap" transform={`translate(${x},${y - 14}) scale(1.35)`}
                      d="M 0 -3.5 V 3.5 M -3.03 -1.75 L 3.03 1.75 M -3.03 1.75 L 3.03 -1.75" />
                  )}

                  {(note.ornaments.includes('gt23') || note.ornaments.includes('bs9')) && (
                    <path {...technique(note, 'gt23', 'bs9')} className="tab-slide-edge" stroke="#111827" strokeWidth={1.2} strokeLinecap="round"
                      d={`M ${x - 18.6} ${y + 5.9} L ${x - 8.6} ${y - 5.9}`} />
                  )}
                  {(note.ornaments.includes('gt24') || note.ornaments.includes('bs10')) && (
                    <path {...technique(note, 'gt24', 'bs10')} className="tab-slide-edge" stroke="#111827" strokeWidth={1.2} strokeLinecap="round"
                      d={`M ${x + 8.6} ${y - 5.9} L ${x + 18.6} ${y + 5.9}`} />
                  )}
                  {(() => {

                    let cursor = top - (note.tuplet ? 32 : 6)
                    return marksIn('top').map(mark => {
                      const height = (mark.art ? 23 : 22) * mark.size
                      cursor = top - reserve(top, 'top', x, top - cursor, height, mark)
                      const cy = cursor - height / 2
                      cursor -= height + 2
                      if (mark.id === 'gz15') {
                        const previous = measure.notes[index - 1]
                        const start = previous?.kind === 'note' && previous.voice === note.voice
                          ? Math.min(x - 9, noteX(index - 1) + 12) : x - 9
                        return <line key={mark.id} data-mark={mark.id} x1={start} x2={x + 9}
                          y1={cy} y2={cy} stroke={mark.color || '#111827'}
                          strokeWidth={1.3 * mark.size} strokeDasharray={`${3 * mark.size} ${2 * mark.size}`} />
                      }
                      if (mark.id === 'gzPick') return <path key={mark.id} data-mark={mark.id}
                        d="M-6.5 -5H-4L0 2L4 -5H6.5L0 6Z" fill={mark.color || '#111827'}
                        transform={`translate(${x} ${cy}) scale(${mark.size})`} />
                      return mark.art
                        ? artMark(mark, x, cy)
                        : <text key={`m-${mark.id}`} data-mark={mark.id} style={{ fill: mark.color, fontSize: 19 * mark.size }} className={`tab-mark ${mark.text.length > 2 ? 'tab-mark-long' : ''}`}
                          textLength={mark.id === 'gz1' || mark.id === 'gz28' ? 19 * mark.size * 0.93 : undefined} lengthAdjust="spacingAndGlyphs"
                          x={MARK_LOOKUP[mark.id]?.align === 'left' ? x - 8 : x} y={cy + 7}
                          textAnchor={MARK_LOOKUP[mark.id]?.align === 'left' ? 'start' : 'middle'}>{mark.text}</text>
                    })
                  })()}

                  {!span && note.ornaments.filter(id => id === 'gt22' || id === 'arpeggio').map((id, rank) => (
                    <g key={id} {...technique(note, id)} className="tab-arpeggio" transform={`translate(${x - 16 - rank * 11 - (fret > 9 ? 4 : 0)},${y - 5}) scale(${BEND_SCALE})`}>
                      <path d={arpeggioSpanPaths(22,"up").wave}/>
                      <path d={arpeggioSpanPaths(22,"up").arrow}/>
                    </g>
                  ))}

                  {end && note.ornaments.filter(isSlide).map((id, i) => {
                    const style = note.ornamentStyles?.[id]
                    const layers = Math.max(marksIn('top').length, end.target.ornaments.filter(k => slotOf(k) === 'top').length)
                    return <g key={id} data-mark={id}><ConnectingMark id={id} x={x} y={measure.y} end={end}
                      lane={top - 12 - (i + layers) * 22} scale={style?.size ?? 1} color={style?.color || '#111827'} /></g>
                  })}
                  {(['left', 'right'] as const).map(side => {
                    const sign = side === 'left' ? -1 : 1
                    const label = harmonicText ?? fretLabel(fret)
                    let edge = Math.max(8, label.length * 5 + 2)
                    return marksIn(side).map(mark => {
                      const head = HEAD_MARKS.get(mark.id)
                      const cy = y - (head?.raised ? 9 : 0)
                      const width = (mark.art ? 20 : 19) * mark.size
                      const anchor = x + sign * edge
                      edge += width + 2
                      return mark.art
                        ? artMark(mark, anchor + sign * width / 2, cy, 20)
                        : <text key={mark.id} data-mark={mark.id} className="tab-mark"
                          style={{ fill: mark.color, fontSize: width }} x={anchor} y={cy} dominantBaseline="central"
                          textAnchor={side === 'left' ? 'end' : 'start'}>{mark.text}</text>
                    })
                  })}
                  {(() => {

                    const lyrics = Math.max(note.lyric ? 1 : 0, note.lyricLines.length)
                    const lyricEdge = lyrics ? verseGap + lyricEnd(verseSize, lyrics) : 0
                    let edge = 0
                    return marksIn('bottom').map(mark => {
                      const height = (mark.art ? 23 : 22) * mark.size
                      edge = Math.max(edge, lyricEdge + (mark.id.startsWith('dy') ? 25 : 4))
                      edge = reserve(top, 'bottom', x, edge, height, mark)
                      const y0 = top + (strings - 1) * lineGap + edge
                      edge += height + 4
                      const hairpin = ranges.get(note.id) ?? end
                      if (hairpin && isHairpin(mark.id)) {
                        return <g key={mark.id} data-mark={mark.id}><ConnectingMark id={mark.id} x={x} y={measure.y}
                          end={{ ...hairpin, slide: false }} lane={y0 + 13} scale={mark.size} color={mark.color || '#111827'} /></g>
                      }
                      return mark.art
                        ? artMark(mark, x, y0 + 22)
                        : <text key={`m-${mark.id}`} data-mark={mark.id} style={{ fill: mark.color, fontSize: 19 * mark.size }} className="tab-mark" x={MARK_LOOKUP[mark.id]?.align === 'left' ? x - 7 : x} y={y0 + 20}
                            textAnchor={MARK_LOOKUP[mark.id]?.align === 'left' ? 'start' : 'middle'}>{mark.text}</text>
                    })
                  })()}
                  {Array.from({ length: Math.max(note.lyric ? 1 : 0, note.lyricLines.length) }, (_, line) =>
                    <LyricText key={line} extra={line > 0} x={x} y={measure.y + verseGap + lyricStart(verseSize) + line * lyricStep(verseSize)}
                      width={lyricWidth(x, index ? noteX(index - 1) : undefined, index + 1 < measure.notes.length ? noteX(index + 1) : undefined, measure.width / beatCount)}
                      size={verseSize} font={lyricFontStyle} text={line ? note.lyricLines[line] : note.lyric || ''} />)}
                  {note.kind === 'note' && (
                    <rect className="tab-play-box" x={x - playHalfW} y={playTop} width={playHalfW * 2} height={playHeight} rx={2} />
                  )}
                </g>
              )
            })}

            {articulationArcs.map(arc => (
              <g key={`arc-${arc.id}`} className="tab-artic-arc" {...technique(arc.note, arc.markId)}>
                <path d={arc.path} />
                <circle cx={arc.cx} cy={arc.y - 17} r={6.5} />
                <text x={arc.cx} y={arc.y - 13} textAnchor="middle">{arc.letter}</text>
              </g>
            ))}

            {Array.from({ length: beatCount }, (_, beat) => {

              const hasCard = chordsByBeat.has(beat)
              if (!hasCard && !showChordFrames) return null
              const w = hasCard ? CHORD_CARD_SIZE.width : 25
              const h = hasCard ? CHORD_CARD_SIZE.height : 30
              return (
                <rect key={`cf-hit-${beat}`} className="tab-chord-hit"
                  x={beatX(beat) - w / 2} y={frameBottom - h} width={w} height={h} rx={5}
                  onClick={() => onPickBeat?.(measure.id, beat)} />
              )
            })}

            {(() => {
              const picked = measure.notes
                .map((note, index) => ({ note, x: noteX(index) }))
                .filter(entry => selectedId === entry.note.id || selectedIds.includes(entry.note.id))
              if (!picked.length) return null
              return (
                <g className="tab-note-selection" pointerEvents="none">
                  {[...new Set(picked.map(entry => entry.x))].map(x => (
                    <rect key={`band-${x}`} className="tab-note-select" x={x - 7} y={top}
                      width={14} height={(strings - 1) * lineGap} />
                  ))}
                  {picked
                    .filter(entry => entry.note.kind !== 'rest' && !entry.note.strokeSpan)
                    .map(({ note, x }) => {
                      const pos = positionOf(note)
                      const wide = String(pos.fret).length > 1
                      const y = top + (Math.min(strings, pos.string) - 1) * lineGap
                      return (
                        <rect key={`mark-${note.id}`} className="tab-note-select-mark"
                          x={x - (wide ? 10 : 7)} y={y - 8.5} width={wide ? 20 : 14} height={17} />
                      )
                    })}
                </g>
              )
            })()}
            {(() => {

              const style = measure.barline?.style || 'none'
              const xL = measure.x
              const xR = measure.x + measure.width
              const bottom = top + (strings - 1) * lineGap
              const mid = top + ((strings - 1) * lineGap) / 2
              const next = measures[measureIndex + 1]
              const nextHasLeadingRepeat = !!next && next.y === measure.y && next.barline?.style === 'repeat-left'
              return <>
                {(style === 'repeat-left' || style === 'repeat-both') && <>
                  <line className="barline barline-thick" x1={xL} x2={xL} y1={top} y2={bottom} />
                  <line className="barline" x1={xL + 4} x2={xL + 4} y1={top} y2={bottom} />
                  <circle className="repeat-dot" cx={xL + 9} cy={mid - 6} r={1.8} />
                  <circle className="repeat-dot" cx={xL + 9} cy={mid + 6} r={1.8} />
                </>}
                {(style === 'repeat-right' || style === 'repeat-both') && <>
                  <line className="barline" x1={xR - 4} x2={xR - 4} y1={top} y2={bottom} />
                  <line className="barline barline-thick" x1={xR} x2={xR} y1={top} y2={bottom} />
                  <circle className="repeat-dot" cx={xR - 9} cy={mid - 6} r={1.8} />
                  <circle className="repeat-dot" cx={xR - 9} cy={mid + 6} r={1.8} />
                </>}
                {style !== 'repeat-right' && style !== 'repeat-both' && !nextHasLeadingRepeat && <>
                  {(style === 'double' || style === 'final' || style === 'light-heavy') &&
                    <line className="barline" x1={xR - 4} x2={xR - 4} y1={top} y2={bottom} />}
                  <line className={style === 'final' || style === 'light-heavy' ? 'barline barline-thick' : 'barline'}
                    x1={xR} x2={xR} y1={top} y2={bottom} />
                </>}
              </>
            })()}
          </g>
        )
      })}

      {connectionArcs.length > 0 && (
        <g className="tab-connections" pointerEvents="none">
          {connectionArcs.map(arc => (
            <path key={arc.key} className={arc.type === 'tie' ? 'note-tie' : 'note-slur'} d={arc.d} />
          ))}
        </g>
      )}

      {deadNoteLegends.map(legend => (
        <g key={`dead-legend-${legend.id}`} className="tab-legend">
          <path className="tab-legend-x" d={`M ${legend.x} ${legend.y - 10} L ${legend.x + 6} ${legend.y} M ${legend.x + 6} ${legend.y - 10} L ${legend.x} ${legend.y}`} />
          <text className="tab-legend-text" x={legend.x + 14} y={legend.y}>{'哑音'}</text>
        </g>
      ))}
    </g>
  )
}
