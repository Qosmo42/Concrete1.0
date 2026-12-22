import { spaceHeadMarks, staffMarkSide } from './headSpacing.js'
import type { FontStyle } from '@voxsplit/score-core'
import { lyricStart, lyricStep, lyricEnd, lyricWidth } from '@voxsplit/score-react/layout'
import {LyricText} from '@voxsplit/score-react/layout'
import ConnectingMark from './ConnectingMark.js'
import { isHairpin, isSlide, markEndpoints, rangedHairpins } from './markEndpoints.js'
import MeasureEnding from './MeasureEnding.js'
import { useState } from 'react'
import { createPortal } from 'react-dom'
import type { ClefInfo, EditorMeasure, EditorNote } from './bridge.js'
import { tempoDisplayBpm, tempoSymbolOf, tokenizeLyric } from '@voxsplit/score-core'
import { GRACE_AFTER_GAP, GRACE_GAP, GRACE_STACK, STAFF_HALF as HALF, STAFF_KEY_CHOICES, beatLayout, graceAfterWidth, graceLeadWidth, keySigGlyph, STAFF_LINE_GAP as LINE_GAP, stepOf, voiceColor } from './staffGeometry.js'
import { percussionPlacement, type PercussionHead, type PercussionKind } from './percussion.js'
import { HEAD_MARKS, MARK_BY_ID } from './markCatalog.js'

interface StaffScoreProps {
  verseGap?: number
  chordGap?: number
  lyricFontStyle?: FontStyle
  measures: (EditorMeasure & { x: number; y: number; width: number })[]
  selectedId: string | null
  selectedIds?: string[]
  beats?: number
  beatType?: number
  fifths?: number

  numberFrequency?: number

  showMeasureNumbers?: boolean
  hideBarlines?: boolean
  soundingMeasures?: Set<string>
  pedalStaffOffset?: number

  slursAbove?: boolean

  inputCursor?: { measureId: string; slot: number } | null

  measureTargetId?: string | null
  onSlotClick?: (measureId: string, slot: number) => void

  onChordPick?: (measureId: string, slot: number) => void
  activeChord?: { measureId: string; slot: number } | null

  inputVoice?: number

  termSelection?: { measureId: string; kind: string } | null
  onRepeatTermSelect?: (measureId: string, kind: string) => void
  onRepeatTermDelete?: (measureId: string, kind: string) => void

  onKeyChange?: (measureId: string, fifths: number | null, allParts: boolean) => void
  onSelect: (note: EditorNote, shift?: boolean) => void

  onOctaveDelete?: (noteId: string) => void

  percussionKind?: PercussionKind | null

  onClefChange?: (measureId: string, clef: ClefInfo | null) => void
  onTimeChange?: (measureId: string, beats: number, beatType: number) => void

  onFreeTimeChange?: (measureId: string, freeTime: boolean) => void

  graceCursor?: { noteId: string; graceId: string } | null
  onGraceSlotClick?: (noteId: string, graceId: string) => void

  onGraceSelect?: (noteId: string, graceId: string) => void

  lyricBand?: {
    lines: number
    onCommit: (noteId: string, line: number, value: string) => void

    onCommitSlot?: (measureId: string, voice: number, beat: number, line: number, value: string) => void
    onDeleteLine?: (line: number) => void
  } | null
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

const CLEF_GLYPH: Record<string, string> = { G: '\uE050', F: '\uE062', C: '\uE05C', percussion: '\uE069', TAB: 'TAB', none: '' }
const REST_GLYPH: Record<string, string> = {
  whole: '\uE4E3', half: '\uE4E4', quarter: '\uE4E5', eighth: '\uE4E6', '16th': '\uE4E7', '32nd': '\uE4E8', '64th': '\uE4E9',
}
const ACCIDENTAL_GLYPH: Record<string, string> = { '#': '\uE262', b: '\uE260', natural: '\uE261', '##': '\uE263', bb: '\uE264' }

function timeSigGlyphText(value: number) {
  return String(value).split('').map(ch => {
    const digit = Number(ch)
    return Number.isFinite(digit) ? String.fromCharCode(0xE080 + digit) : ch
  }).join('')
}

const CLEF_LINE: Record<string, number> = { G: 2, F: 4, C: 3, percussion: 3 }

const RIGHT_PAD = 20

const STAFF_K = LINE_GAP / 7.14

const NOTE_HEAD_RX = 4.01957353814698 * STAFF_K
const NOTE_HEAD_RY = 2.6797156920979863 * STAFF_K
const NOTE_HEAD_STROKE = 1 * STAFF_K
const NOTE_HEAD_ANGLE = -30
const NOTE_HEAD_HALF_W = 4.23 * STAFF_K

const HALF_HOLE_RX = NOTE_HEAD_RX * 0.82
const HALF_HOLE_RY = NOTE_HEAD_RY * 0.5

const WHOLE_HEAD_RX = 4.1662 * STAFF_K
const WHOLE_HEAD_RY = 2.6039 * STAFF_K
const WHOLE_HOLE_RX = 4.1662 * 0.58 * STAFF_K
const WHOLE_HOLE_RY = 2.6039 * 0.85 * STAFF_K

const STEM_DX = 4.23 * STAFF_K
const STEM_WIDTH = 1 * STAFF_K
const STEM_LEN = LINE_GAP * 3.25
const BEAMED_STEM = LINE_GAP * 3

const BEAM_THICK = LINE_GAP * 0.4
const BEAM_STEP = LINE_GAP * 0.6
const FLAG_GAP = LINE_GAP * 0.8
const FLAG_LEN = LINE_GAP * 2.1

const DOT_R = LINE_GAP * 0.18
const DOT_DX = NOTE_HEAD_HALF_W + LINE_GAP * 0.45 + DOT_R

const LEDGER_HALF = 6.75 * STAFF_K
const LEDGER_WIDTH = 1.0625 * STAFF_K

function flagPath(stemX: number, tipY: number, up: boolean, index: number) {
  const s = up ? 1 : -1
  const baseY = tipY + s * index * FLAG_GAP
  const pts: [number, number][] = [[0, 0], [0.18, 0.55], [1.45, 0.85], [0.78, 2.1], [1.08, 1.12], [0.34, 0.88], [0, 0.58]]
  const xy = pts.map(([dx, dy]) => `${stemX + dx * LINE_GAP} ${baseY + s * dy * LINE_GAP}`)
  return `M ${xy[0]} C ${xy[1]} ${xy[2]} ${xy[3]} C ${xy[4]} ${xy[5]} ${xy[6]} Z`
}

function staffDotSteps(steps: number[]): Map<number, number> {
  const unique = Array.from(new Set(steps))
  const taken = new Set(unique.filter(step => Math.abs(step % 2) === 1))
  const map = new Map<number, number>()
  taken.forEach(step => map.set(step, step))
  unique.filter(step => Math.abs(step % 2) === 0).sort((a, b) => b - a).forEach(step => {
    let j = 1
    while (taken.has(step + j) && taken.has(step - j)) j += 2
    const target = taken.has(step + j) ? step - j : step + j
    taken.add(target)
    map.set(step, target)
  })
  return map
}

function graceCrescent(x1: number, y1: number, x2: number, y2: number) {
  const mx = (x1 + x2) / 2
  const my = (y1 + y2) / 2
  const dx = x2 - x1
  const dy = y2 - y1
  const len = Math.hypot(dx, dy) || 1
  let nx = -dy / len
  let ny = dx / len

  if (ny < 0) { nx = -nx; ny = -ny }
  const sag = Math.min(3.2, Math.max(1.4, len * 0.09))
  const ax = mx + nx * sag
  const ay = my + ny * sag
  const bx = mx + nx * sag * 0.4
  const by = my + ny * sag * 0.4
  return `M ${x1} ${y1} Q ${ax} ${ay} ${x2} ${y2} Q ${bx} ${by} ${x1} ${y1} Z`
}

const SELECTED_COLOR = '#1565ef'
const BEAM_LEVEL: Record<string, number> = { eighth: 1, '16th': 2, '32nd': 3, '64th': 4 }

const CLEF_CHOICES: { label: string; clef: ClefInfo }[] = [
  { label: '高音谱号', clef: { sign: 'G', line: 2 } },
  { label: '高八度高音谱号', clef: { sign: 'G', line: 2, clefOctaveChange: 1 } },
  { label: '低八度高音谱号', clef: { sign: 'G', line: 2, clefOctaveChange: -1 } },
  { label: '中音谱号', clef: { sign: 'C', line: 3 } },
  { label: '次中音谱号', clef: { sign: 'C', line: 4 } },
  { label: '低音谱号', clef: { sign: 'F', line: 4 } },
]

const TIME_CHOICES: [number, number][] = [
  [2, 2], [3, 2], [1, 4], [2, 4], [3, 4], [4, 4],
  [5, 4], [6, 4], [7, 4], [1, 8], [3, 8], [5, 8],
  [6, 8], [7, 8], [9, 8], [10, 8], [11, 8], [12, 8],
]

function clefKey(clef: ClefInfo | null | undefined): string {
  if (!clef) return ''
  return `${clef.sign}${clef.line}${clef.clefOctaveChange || 0}`
}

interface HeaderMenuState {
  kind: 'clef' | 'time' | 'key'
  measureId: string

  left: number
  top: number
  beats: number
  beatType: number
  clef: ClefInfo | null

  isFree?: boolean

  keyFifths?: number
  keyOwn?: number | null
}

const CLEF_POP_W = 190
const CLEF_POP_H = 177
const TIME_POP_W = 310
const TIME_POP_H = 272
const KEY_POP_W = 422
const KEY_POP_H = 227

const SHARP_ORDER: [string, number][] = [['F', 5], ['C', 5], ['G', 5], ['D', 5], ['A', 4], ['E', 5], ['B', 4]]
const FLAT_ORDER: [string, number][] = [['B', 4], ['E', 5], ['A', 4], ['D', 5], ['G', 4], ['C', 5], ['F', 4]]

const KEY_OCTAVE_SHIFT: Record<string, number> = { G: 0, F: -2, C: -1 }

function keySteps(fifths: number, clef: ClefInfo): number[] {
  const count = Math.min(7, Math.abs(fifths || 0))
  if (!count) return []
  const order = fifths >= 0 ? SHARP_ORDER : FLAT_ORDER
  const shift = KEY_OCTAVE_SHIFT[clef.sign] ?? 0
  return order.slice(0, count).map(([step, octave]) => stepOf(step, octave + shift, clef))
}

const voiceOrnaments = new Set(['mordent', 'inverted-mordent', 'long-mordent', 'long-inverted-mordent', 'turn', 'reverse-turn', 'trill'])

interface StaffNoteItem {
  note: EditorNote
  x: number
  start: number
  steps: number[]
  ys: number[]

  heads: PercussionHead[]
  level: number
  stemUp: boolean
  group: number | null
  tipY: number
}

interface StaffMeasureItem {
  measure: EditorMeasure & { x: number; y: number; width: number }
  clef: ClefInfo
  lineStart: boolean
  showClef: boolean
  showKey: boolean
  keys: number[]
  keyFifths: number

  keySourceId: string | null
  showTime: boolean
  timeSig: { beats: number; beatType: number }
  freeTime: boolean
  beatCount: number

  unitsPerBeat: number
  clefX: number
  keyX: number
  timeX: number
  innerLeft: number
  innerWidth: number

  graceLead: number
  usableWidth: number
  beatPushes: number[]
  notes: StaffNoteItem[]
  groups: number[][]

  beams: { key: string; points: string }[]
  tuplets: { from: number; to: number; label: number }[]
  octaves: { from: number; to: number; type: 'up' | 'down'; size: number }[]
}

const REST_GLYPH_HALF = 13.5 // 4 分休止符墨迹高度的一半（3 个谱线间 ÷ 2）

function restTypesForBeat(unit: number): string[] {
  if (unit >= 4) return ['whole']
  if (unit >= 3) return ['half', 'quarter']
  if (unit >= 2) return ['half']
  if (unit >= 1.5) return ['quarter', 'eighth']
  if (unit >= 1) return ['quarter']
  return ['eighth']
}

function beatStartX(item: {
  innerLeft: number; graceLead: number; beatCount: number; usableWidth: number; beatPushes: number[]
}, beat: number) {
  return item.innerLeft + item.graceLead
    + (beat / Math.max(1, item.beatCount)) * item.usableWidth
    + (item.beatPushes[Math.min(beat, item.beatPushes.length - 1)] || 0)
}

function beatUsageOf(item: { notes: { note: EditorNote; start: number }[]; unitsPerBeat: number }) {
  const usedByVoice = new Map<number, Set<number>>()
  item.notes.forEach(noteItem => {
    const voice = noteItem.note.voice || 1
    const set = usedByVoice.get(voice) || new Set<number>()
    const units = noteItem.note.duration / (noteItem.note.divisions || 1)
    const from = Math.floor(noteItem.start / item.unitsPerBeat + 1e-6)
    const to = Math.ceil((noteItem.start + units) / item.unitsPerBeat - 1e-6)
    for (let b = from; b < to; b += 1) set.add(b)
    usedByVoice.set(voice, set)
  })
  const restVoices = Array.from(usedByVoice.keys())
  if (!restVoices.includes(1)) restVoices.unshift(1)
  restVoices.sort((a, b) => a - b)
  return { usedByVoice, restVoices }
}

function RestGlyph({ x, centerY, type, dots, color }: { x: number; centerY: number; type: string; dots: number; color: string }) {

  const y = type === 'whole' ? centerY - LINE_GAP : centerY
  const dot = dots > 0 ? <circle cx={x + 13} cy={y} r={2} style={{ fill: color }} /> : null
  return (
    <g className="staff-rest">
      <text className="staff-rest-glyph" x={x} y={y} style={{ fill: color }}>{REST_GLYPH[type] || REST_GLYPH.quarter}</text>
      {dot}
    </g>
  )
}

export default function StaffScore({
  lyricFontStyle, verseGap = 0, chordGap = 0,
  measures, selectedId, selectedIds = [], beats = 4, beatType = 4, fifths = 0, numberFrequency = 1,
  showMeasureNumbers = true, hideBarlines = false, soundingMeasures, pedalStaffOffset = 0, slursAbove = false,
  inputCursor = null, measureTargetId = null, onSlotClick, onChordPick, activeChord = null, inputVoice = 1, termSelection = null,
  onRepeatTermSelect, onRepeatTermDelete, onSelect, onOctaveDelete, onClefChange, onTimeChange, onFreeTimeChange,
  graceCursor, onGraceSlotClick, onGraceSelect,
  onKeyChange, lyricBand = null, percussionKind = null,
}: StaffScoreProps) {
  const verseSize = Math.max(8, Math.min(72, lyricFontStyle?.size || 14))
  const [headerMenu, setHeaderMenu] = useState<HeaderMenuState | null>(null)

  const [keySyncAll, setKeySyncAll] = useState(true)

  const [lyricRevision, setLyricRevision] = useState(0)

  const openHeaderMenu = (
    kind: 'clef' | 'time', measureId: string, element: Element,
    clef: ClefInfo, popBeats: number, popBeatType: number, popFree: boolean,
  ) => {
    const box = element.getBoundingClientRect()
    const width = kind === 'clef' ? CLEF_POP_W : TIME_POP_W
    const height = kind === 'clef' ? CLEF_POP_H : TIME_POP_H
    let left = kind === 'clef' ? box.left - 11 : box.left + box.width / 2 - 40
    let top = box.top + box.height + 12
    if (top + height > window.innerHeight - 8) top = box.top - height - 10
    left = Math.max(8, Math.min(window.innerWidth - width - 8, left))
    setHeaderMenu({
      kind, measureId, left, top: Math.max(8, top), clef,
      beats: popBeats, beatType: popBeatType, isFree: popFree,
    })
  }

  const openKeyMenu = (measureId: string, element: Element, curFifths: number, own: number | null) => {
    const box = element.getBoundingClientRect()
    const left = Math.max(8, Math.min(window.innerWidth - KEY_POP_W - 8, box.left - 12))
    let top = box.bottom + 8
    if (top + KEY_POP_H > window.innerHeight - 8) top = box.top - KEY_POP_H - 10
    setHeaderMenu({
      kind: 'key', measureId, left, top: Math.max(8, top), beats: 0, beatType: 0, clef: null,
      keyFifths: curFifths, keyOwn: own,
    })
  }

  const items: StaffMeasureItem[] = []
  let clef: ClefInfo = { sign: 'G', line: 2 }
  let lastClef: ClefInfo | null = null
  let curFifths = fifths

  let curKeySource: string | null = null
  let curBeats = beats
  let curBeatType = beatType

  let curFree = false

  measures.forEach((measure, index) => {
    const clefBefore = clef
    if (measure.clef) clef = measure.clef
    const clefChanged = !!measure.clef && (!lastClef
      || lastClef.sign !== clef.sign
      || lastClef.line !== clef.line
      || (lastClef.clefOctaveChange || 0) !== (clef.clefOctaveChange || 0))
    lastClef = clef

    const beatsBefore = curBeats
    const beatTypeBefore = curBeatType
    const freeBefore = curFree

    const keyChanged = measure.keyChange !== null
    if (keyChanged) { curFifths = measure.keyChange as number; curKeySource = measure.id }
    if (measure.timeChange) { curBeats = measure.timeChange.beats; curBeatType = measure.timeChange.beatType }
    if (measure.freeTime !== undefined) curFree = measure.freeTime

    const prev = measures[index - 1]
    const lineStart = !prev || Math.abs(prev.y - measure.y) > 1
    const showClef = lineStart || clefChanged || clefBefore.sign !== clef.sign
    const showKey = lineStart || keyChanged || clefChanged
    const keys = showKey ? keySteps(curFifths, clef) : []

    const timeChanged = curBeats !== beatsBefore || curBeatType !== beatTypeBefore || curFree !== freeBefore
    const showTime = index === 0 || timeChanged

    const clefX = measure.x + 8
    const keyX = measure.x + 44
    const keyWidth = keys.length * 9

    const drawFree = showTime && curFree
    const freeGlyphHalf = 20
    const freeLeft = keys.length ? keyX + keyWidth + 4 : clefX + 26
    const timeX = drawFree
      ? freeLeft + freeGlyphHalf
      : keyX + keyWidth + 10
    const timeDigits = Math.max(String(curBeats).length, String(curBeatType).length)
    const timeHalfWidth = timeDigits > 1 ? 12 : 8.5

    const noHeader = !showClef && !showKey && !showTime
    const headerRight = noHeader
      ? 20.8
      : drawFree
        ? Math.max(62, freeLeft + freeGlyphHalf * 2 + 6 - measure.x)
        : showTime
          ? Math.max(62, timeX - measure.x + timeHalfWidth + 30)
          : Math.max(62, timeX - measure.x + 20)
    const innerLeft = measure.x + headerRight
    const innerWidth = Math.max(24, measure.width - headerRight - RIGHT_PAD)

    const graceLead = graceLeadWidth(measure.notes[0])

    const pickupUnits = (() => {
      if (!measure.pickup) return 0
      const byVoice = new Map<number, number>()
      measure.notes.forEach(note => {
        const voice = note.voice || 1
        byVoice.set(voice, (byVoice.get(voice) || 0) + note.duration / (note.divisions || 1))
      })
      return Math.max(1e-6, ...Array.from(byVoice.values()))
    })()
    const totalUnits = measure.pickup ? pickupUnits : Math.max(1, curBeats * (4 / curBeatType))

    const graceLeadPushes = measure.notes.map((note, i) => i === 0 ? 0 : graceLeadWidth(note))
    const graceAfterPushes = measure.notes.map(note => graceAfterWidth(note))
    const gracePushTotal = graceLeadPushes.reduce((sum, v) => sum + v, 0)
      + graceAfterPushes.reduce((sum, v) => sum + v, 0)
    const usable = Math.max(12, innerWidth - graceLead - gracePushTotal)

    const elapsedByVoice = new Map<number, number>()
    let carried = 0
    const notes: StaffNoteItem[] = measure.notes.map((note, noteIndex) => {
      const units = note.duration / (note.divisions || 1)
      const voice = note.voice || 1
      const start = elapsedByVoice.get(voice) ?? 0
      elapsedByVoice.set(voice, start + units)
      const steps: number[] = new Array(1 + note.chord.length).fill(0)
      const heads: PercussionHead[] = steps.map(() => 'normal')
      if (percussionKind) {
        const pitches = [{ step: note.step, alter: note.alter, octave: note.octave }, ...note.chord.map(tone => ({ step: tone.step, alter: tone.alter, octave: tone.octave }))]
        pitches.forEach((pitch, i) => {
          const placement = percussionPlacement(percussionKind, pitch.step, pitch.alter, pitch.octave)
          steps[i] = placement.step
          heads[i] = placement.head
        })
      } else {
        steps[0] = stepOf(note.step, note.octave, clef)
        note.chord.forEach((tone, i) => { steps[i + 1] = stepOf(tone.step, tone.octave, clef) })
      }
      carried += graceLeadPushes[noteIndex]
      const x = innerLeft + graceLead + (start / totalUnits) * usable + carried
      carried += graceAfterPushes[noteIndex]
      return {
        note,
        x,
        start,
        steps,
        ys: steps.map(step => measure.y - step * HALF),
        heads,
        level: note.kind === 'rest' || note.stem === 'none' ? 0 : (BEAM_LEVEL[note.type] || 0),
        stemUp: true,
        group: null,
        tipY: 0,
      }
    })

    const beatLayoutBase = beatLayout(curBeats, curBeatType)
    const beatLayoutNow = measure.pickup
      ? { count: Math.max(1, Math.round(pickupUnits)), unit: 1 }
      : beatLayoutBase

    const beatPushes: number[] = []
    for (let beat = 0; beat <= beatLayoutNow.count; beat++) {
      let sum = 0
      notes.forEach((item, i) => {
        if (Math.floor(item.start / beatLayoutNow.unit + 1e-6) < beat) sum += graceLeadPushes[i] + graceAfterPushes[i]
      })
      beatPushes.push(sum)
    }

    if (notes.some(n => n.note.ornaments.some(staffMarkSide))) {
      const beats = Array.from({length: beatLayoutNow.count}, (_, beat) => ({
        start: beat * beatLayoutNow.unit,
        x: innerLeft + graceLead + beat * usable / beatLayoutNow.count + beatPushes[beat],
      }))
      spaceHeadMarks(notes, Math.max(measure.x + 3, innerLeft - 18), measure.x + measure.width - 3, undefined, beats)
      beats.forEach(({x}, beat) => {
        beatPushes[beat] = x - innerLeft - graceLead - beat * usable / beatLayoutNow.count
      })
    }

    const groups: number[][] = []
    const byNumber = new Map<number, number[]>()
    notes.forEach((item, i) => {
      const beam = item.note.beam
      if (!beam) return
      const list = byNumber.get(beam.number) || []
      list.push(i)
      byNumber.set(beam.number, list)
    })
    const explicit = new Set<number>()
    byNumber.forEach(list => {
      list.forEach(i => explicit.add(i))
      if (list.length > 1) groups.push(list)
    })
    const beatUnit = beatLayoutBase.unit
    let run: number[] = []
    const flush = () => { if (run.length > 1) groups.push(run); run = [] }
    notes.forEach((item, i) => {
      const usable = item.level > 0 && !explicit.has(i) && item.note.kind !== 'rest'
      if (!usable) { flush(); return }

      if (run.length && (notes[run[0]].note.voice || 1) !== (item.note.voice || 1)) flush()
      if (run.length && Math.floor(item.start / beatUnit + 1e-6) !== Math.floor(notes[run[0]].start / beatUnit + 1e-6)) flush()
      run.push(i)
    })
    flush()

    const beams: StaffMeasureItem['beams'] = []
    groups.forEach((list, gi) => {
      const mids = list.map(i => (Math.min(...notes[i].steps) + Math.max(...notes[i].steps)) / 2)

      const forced = list.map(i => notes[i].note.stem).find(stem => stem === 'up' || stem === 'down')
      const up = forced ? forced === 'up' : mids.reduce((sum, v) => sum + v, 0) / mids.length < 4
      const entries = list.map(i => {
        const it = notes[i]
        const m = Math.max(BEAMED_STEM, LINE_GAP * 1.8 + Math.max(0, it.level - 1) * BEAM_STEP + BEAM_THICK)
        const desired = up ? Math.min(...it.ys) - m : Math.max(...it.ys) + m
        return {
          it,
          lvl: it.level,
          desired,
          headY: up ? Math.min(...it.ys) : Math.max(...it.ys),
          sorted: [...it.ys].sort((a, b) => a - b),
        }
      })
      const xs = entries.map(e => e.it.x)
      const xFirst = xs[0]
      const span = xs[xs.length - 1] - xFirst

      const infos = entries.map(e => ({ ys: e.sorted, top: e.sorted[0], bottom: e.sorted[e.sorted.length - 1], count: e.sorted.length, headY: e.headY }))
      const inf0 = infos[0]
      const infL = infos[infos.length - 1]
      const sameArr = (a: typeof inf0, b: typeof inf0) =>
        a.count === b.count && a.ys.every((v, k) => Math.abs(v - b.ys[k]) < 1e-7)
      let diff = 0
      if (infos.length >= 4 && infos.every((o, k) => sameArr(o, infos[k % 2]))) diff = 0
      else if (infos.every(o => o.count === 2) && infL.top < inf0.top && infL.bottom > inf0.bottom
        && infos.every((o, k) => k === 0 || (o.top <= infos[k - 1].top && o.bottom >= infos[k - 1].bottom))) diff = 0
      else if (inf0.count !== infL.count) diff = ((infL.top + infL.bottom) - (inf0.top + inf0.bottom)) / 2
      else diff = entries[entries.length - 1].headY - entries[0].headY
      const limit = Math.min(LINE_GAP, Math.max(0, span) * 0.25)
      const pSlope = Math.max(-limit, Math.min(limit, diff * 0.25))
      const mSlope = span > 0 ? pSlope / span : 0
      const aligned = entries.map(e => e.desired - mSlope * (e.it.x - xFirst))
      const anchor = up ? Math.min(...aligned) : Math.max(...aligned)
      entries.forEach(e => {
        e.it.stemUp = up
        e.it.group = gi
        e.it.tipY = anchor + mSlope * (e.it.x - xFirst)
      })

      const stemDx = up ? STEM_DX : -STEM_DX
      const stemXOf = (idx: number) => entries[idx].it.x + stemDx
      const firstStemX = stemXOf(0)
      const beamLineY = (x: number) => anchor + mSlope * (x - firstStemX)
      const levelOffset = (lvl: number) => (up ? 1 : -1) * lvl * BEAM_STEP
      const thicknessOffset = up ? BEAM_THICK : -BEAM_THICK
      const maxLevel = Math.max(...entries.map(e => e.lvl))
      for (let lvl = 0; lvl < maxLevel; lvl += 1) {
        let start = -1
        for (let k = 0; k <= entries.length; k += 1) {
          const active = k < entries.length && entries[k].lvl > lvl
          if (active && start < 0) start = k
          if (!active && start >= 0) {
            const end = k - 1
            let x1 = stemXOf(start)
            let x2 = stemXOf(end)
            if (start === end) {

              const neighbor = start > 0 ? start - 1 : start + 1
              if (neighbor >= 0 && neighbor < entries.length) {
                const nx = stemXOf(neighbor)
                const hookLen = Math.min(LINE_GAP * 1.6, Math.abs(nx - x1) * 0.45)
                if (nx > x1) x2 = x1 + hookLen
                else x1 -= hookLen
              }
            }
            const y1 = beamLineY(x1) + levelOffset(lvl)
            const y2 = beamLineY(x2) + levelOffset(lvl)
            beams.push({
              key: `beam-${gi}-${lvl}-${start}`,
              points: `${x1},${y1} ${x2},${y2} ${x2},${y2 + thicknessOffset} ${x1},${y1 + thicknessOffset}`,
            })
            start = -1
          }
        }
      }
    })
    notes.forEach(item => {
      if (item.group !== null) return
      const mid = (Math.min(...item.steps) + Math.max(...item.steps)) / 2

      item.stemUp = item.note.stem === 'up' ? true
        : item.note.stem === 'down' ? false
          : mid < 4
      const level = item.level
      const low = Math.min(...item.steps)
      const high = Math.max(...item.steps)
      const base = (item.stemUp ? low > 8 : high < 0) ? LINE_GAP * 3 : STEM_LEN
      const flagExtra = level > 0 ? Math.max(0, level - 1) * FLAG_GAP + FLAG_LEN + LINE_GAP : 0
      const len = Math.max(base, flagExtra)
      let tip = item.stemUp ? Math.min(...item.ys) - len : Math.max(...item.ys) + len

      if (item.note.stem !== 'up' && !item.stemUp && low >= 14) tip = Math.max(tip, measure.y - 3 * LINE_GAP)
      if (item.stemUp && high <= -6) tip = Math.min(tip, measure.y - LINE_GAP)
      item.tipY = tip
    })

    const tuplets: StaffMeasureItem['tuplets'] = []
    notes.forEach((item, i) => {
      const tuplet = item.note.tuplet
      if (!tuplet) return
      const last = tuplets[tuplets.length - 1]
      if (last && last.to === i - 1 && last.label === tuplet.actual && notes[last.from].note.tuplet?.normal === tuplet.normal && last.to - last.from + 1 < tuplet.actual) last.to = i
      else tuplets.push({ from: i, to: i, label: tuplet.actual })
    })

    const octaves: StaffMeasureItem['octaves'] = []
    notes.forEach((item, i) => {
      const shift = item.note.octaveShift
      if (!shift) return
      const last = octaves[octaves.length - 1]
      if (last && last.to === i - 1 && last.type === shift.type && last.size === shift.size) last.to = i
      else octaves.push({ from: i, to: i, type: shift.type, size: shift.size })
    })

    items.push({
      measure, clef, lineStart, showClef, showKey, keys, keyFifths: curFifths, keySourceId: curKeySource, showTime, freeTime: curFree,
      timeSig: { beats: curBeats, beatType: curBeatType },
      beatCount: beatLayoutNow.count,
      unitsPerBeat: beatLayoutNow.unit,
      clefX, keyX, timeX, innerLeft, innerWidth, notes, groups, beams, tuplets, octaves,
      graceLead, usableWidth: usable, beatPushes,
    })
  })

  const flat = items.flatMap(item => item.notes.map(n => ({
    id: n.note.id, note: n.note, x: n.x, y: n.ys[0], ys: n.ys, step: n.steps[0], stemUp: n.stemUp, tipY: n.tipY, rowY: item.measure.y,
  })))

  const rowBounds = new Map<number, { start: number; end: number }>()
  items.forEach(item => {
    const cur = rowBounds.get(item.measure.y)
    if (cur) {
      cur.start = Math.min(cur.start, item.measure.x)
      cur.end = Math.max(cur.end, item.measure.x + item.measure.width)
    } else {
      rowBounds.set(item.measure.y, { start: item.measure.x, end: item.measure.x + item.measure.width })
    }
  })
  const order = flat.map(f => f.id)
  const byId = new Map(flat.map(f => [f.id, f]))

  const accidentalDisplays = new Map<string, { main: string; chord: string[] }>()
  {
    const SHARP_STEPS = ['F', 'C', 'G', 'D', 'A', 'E', 'B']
    const FLAT_STEPS = ['B', 'E', 'A', 'D', 'G', 'C', 'F']
    const glyphOfAlter = (alter: number) => alter === 2 ? '##' : alter === 1 ? '#' : alter === -1 ? 'b' : alter === -2 ? 'bb' : 'natural'
    type AccEntry = { natural?: boolean; rest: boolean; step: string; octave: number; alter: number; noteId?: string; slot?: number }
    let prevEntries: AccEntry[] = []
    items.forEach(item => {
      const keyAlter: Record<string, number> = {}
      const fifthsNow = item.keyFifths || 0
      if (fifthsNow > 0) SHARP_STEPS.slice(0, Math.min(7, fifthsNow)).forEach(step => { keyAlter[step] = 1 })
      if (fifthsNow < 0) FLAT_STEPS.slice(0, Math.min(7, -fifthsNow)).forEach(step => { keyAlter[step] = -1 })
      const entries: AccEntry[] = []
      item.notes.forEach(({ note }) => {
        if (note.kind === 'rest') {
          entries.push({ rest: true, step: '', octave: 0, alter: 0 })
          return
        }
        accidentalDisplays.set(note.id, { main: '', chord: note.chord.map(() => '') })
        entries.push({ rest: false, natural: note.accidentalDisplay === 'natural', step: note.step, octave: note.octave, alter: note.alter || 0, noteId: note.id, slot: -1 })
        note.chord.forEach((tone, i) => {
          entries.push({ rest: false, step: tone.step, octave: tone.octave, alter: tone.alter || 0, noteId: note.id, slot: i })
        })
      })
      const state = new Map<string, number>()
      const curAlter = (step: string, octave: number) => {
        const key = `${step}${octave}`
        return state.has(key) ? (state.get(key) as number) : (keyAlter[step] || 0)
      }
      entries.forEach((entry, idx) => {
        if (entry.rest) return
        const keyDefault = keyAlter[entry.step] || 0
        const required = curAlter(entry.step, entry.octave) !== entry.alter
        let show = required
        if (!required && entry.alter === keyDefault) {

          let courtesy = false
          for (let j = idx - 1; j >= 0; j--) {
            const prev = entries[j]
            if (prev.rest) continue
            if (prev.step === entry.step) { courtesy = prev.alter !== entry.alter; break }
          }
          if (!courtesy && !entries.slice(0, idx).some(prev => !prev.rest && prev.step === entry.step)) {

            let seen = 0
            for (let j = prevEntries.length - 1; j >= 0; j--) {
              const prev = prevEntries[j]
              if (prev.rest) break
              seen += 1
              if (seen > 1) break
              if (prev.step === entry.step) { courtesy = prev.alter !== entry.alter; break }
            }
          }
          show = courtesy
        }
        state.set(`${entry.step}${entry.octave}`, entry.alter)

        if (!show && !(entry.natural && entry.alter === 0 && keyDefault === 0)) return
        const display = accidentalDisplays.get(entry.noteId as string)
        if (!display) return
        const glyph = glyphOfAlter(entry.alter)
        if (entry.slot === -1) display.main = glyph
        else display.chord[entry.slot as number] = glyph
      })
      prevEntries = entries
    })
  }
  const ties: { key: string; d: string }[] = []
  const slurs: { key: string; d: string }[] = []

  const pushSlurPath = (d: string) => slurs.push({ key: `slur-${slurs.length}`, d })
  const open = new Map<string, string>()
  const paired = new Set<string>()

  type FlatNote = (typeof flat)[number]

  const SLUR_K = LINE_GAP / 7.14
  const SLUR_HS = 1.425
  const SLUR_THICK = 17 * 0.12 * SLUR_K
  const SLUR_GAP = 1.53 * SLUR_K
  const SLUR_MARGIN = 2.72 * SLUR_K
  const SLUR_HEAD_HALF = 3.57 * SLUR_K
  const SLUR_STUB_WIDTH = 8.16 * (13.2 / 9.64)
  const slurArch = (span: number) => {
    const span8 = Math.abs(span) / SLUR_HS
    return Math.max(17 * 0.45, Math.min(17 * 1.6, span8 * 0.16)) * 0.65 * SLUR_K
  }
  const slurInkTop = (n: FlatNote) => {
    let top = Math.min(...n.ys) - SLUR_HEAD_HALF
    if (n.stemUp && n.note.kind !== 'rest' && n.note.stem !== 'none' && n.note.type !== 'whole') top = Math.min(top, n.tipY)
    return top
  }
  const slurInkBottom = (n: FlatNote) => {
    let bottom = Math.max(...n.ys) + SLUR_HEAD_HALF
    if (!n.stemUp && n.note.kind !== 'rest' && n.note.stem !== 'none' && n.note.type !== 'whole') bottom = Math.max(bottom, n.tipY)
    return bottom
  }
  const slurEndpointY = (n: FlatNote, side: number) => (side < 0 ? slurInkTop(n) - SLUR_GAP : slurInkBottom(n) + SLUR_GAP)
  const slurCurve = (x1: number, yStart: number, x2: number, yEnd: number, side: number, obstacles: FlatNote[]) => {
    const bt = slurArch(x2 - x1)
    const higher = side < 0 ? Math.min(yStart, yEnd) : Math.max(yStart, yEnd)
    let ctrlY = higher + side * bt
    const cap = higher + side * (17 * 1.6 * SLUR_K)
    ctrlY = side < 0 ? Math.max(ctrlY, cap) : Math.min(ctrlY, cap)
    for (const o of obstacles) {
      const t = (o.x - x1) / (x2 - x1)
      if (t <= 0 || t >= 1) continue
      const clearY = side < 0 ? slurInkTop(o) - SLUR_MARGIN : slurInkBottom(o) + SLUR_MARGIN
      const needCtrl = (clearY - yStart * (1 - t) ** 3 - yEnd * t ** 3) / (3 * t * (1 - t))
      ctrlY = side < 0 ? Math.min(ctrlY, needCtrl) : Math.max(ctrlY, needCtrl)
    }
    ctrlY = side < 0 ? Math.max(ctrlY, cap) : Math.min(ctrlY, cap)
    let shift = 0
    for (const o of obstacles) {
      const t = (o.x - x1) / (x2 - x1)
      if (t <= 0 || t >= 1) continue
      const clearY = side < 0 ? slurInkTop(o) - SLUR_MARGIN : slurInkBottom(o) + SLUR_MARGIN
      const curveY = yStart * (1 - t) ** 3 + 3 * t * (1 - t) * ctrlY + yEnd * t ** 3
      const need = clearY - curveY
      shift = side < 0 ? Math.min(shift, need) : Math.max(shift, need)
    }
    return { yStart: yStart + shift, yEnd: yEnd + shift, ctrlY: ctrlY + shift }
  }
  const slurD = (x1: number, yStart: number, x2: number, yEnd: number, ctrlY: number, side: number) => {
    const c1 = x1 + (x2 - x1) / 3
    const c2 = x1 + ((x2 - x1) * 2) / 3
    const inner = ctrlY - side * SLUR_THICK
    return `M ${x1} ${yStart} C ${c1} ${ctrlY} ${c2} ${ctrlY} ${x2} ${yEnd} C ${c2} ${inner} ${c1} ${inner} ${x1} ${yStart} Z`
  }
  function pushSlur(from: FlatNote, to: FlatNote) {
    const above = slursAbove || (from.step + to.step) / 2 >= 4
    const side = above ? -1 : 1
    if (Math.abs(from.rowY - to.rowY) < 1) {
      const obstacles = flat.filter(f => f !== from && f !== to && Math.abs(f.rowY - from.rowY) < 1 && f.x > from.x + 0.01 && f.x < to.x - 0.01)
      const curve = slurCurve(from.x, slurEndpointY(from, side), to.x, slurEndpointY(to, side), side, obstacles)
      pushSlurPath(slurD(from.x, curve.yStart, to.x, curve.yEnd, curve.ctrlY, side))
      return
    }
    const fromBounds = rowBounds.get(from.rowY)
    const toBounds = rowBounds.get(to.rowY)
    if (!fromBounds || !toBounds) {
      const obstacles = flat.filter(f => f !== from && f !== to && (Math.abs(f.rowY - from.rowY) < 1 || Math.abs(f.rowY - to.rowY) < 1) && f.x > from.x && f.x < to.x)
      const curve = slurCurve(from.x, slurEndpointY(from, side), to.x, slurEndpointY(to, side), side, obstacles)
      pushSlurPath(slurD(from.x, curve.yStart, to.x, curve.yEnd, curve.ctrlY, side))
      return
    }

    const endX = fromBounds.end - 2
    const tailStartY = slurEndpointY(from, side)
    const tailObstacles = flat.filter(f => f !== from && Math.abs(f.rowY - from.rowY) < 1 && f.x > from.x + 0.01 && f.x < endX - 0.01)
    const tail = slurCurve(from.x, tailStartY, endX, tailStartY, side, tailObstacles)
    const tailEndY = tail.ctrlY - side * Math.min(slurArch(endX - from.x) * 0.25, 17 * 0.2 * SLUR_K)
    pushSlurPath(slurD(from.x, tail.yStart, endX, tailEndY, tail.ctrlY, side))
    const endY = slurEndpointY(to, side)
    const stubX = to.x - SLUR_STUB_WIDTH
    const stubCtrl = endY + side * (17 * 0.45 * 0.65 * SLUR_K)
    pushSlurPath(slurD(stubX, stubCtrl, to.x, endY, stubCtrl, side))
  }

  flat.forEach((item, index) => {
    const note = item.note
    if (note.connections.some(c => c.type === 'tie' && c.role === 'start')) {
      const next = flat.find((other, i) => i > index && other.note.voice === note.voice)
      if (next && next.step === item.step && next.note.alter === note.alter) {
        const side = item.stemUp ? 1 : -1
        const add = (x: number, end: number, y: number) => {
          if (end <= x) return
          ties.push({
            key: `${item.id}-${next.id}-${ties.length}`,
            d: `M ${x} ${y} Q ${(x + end) / 2} ${y + side * 9} ${end} ${y}`,
          })
        }
        if (item.rowY === next.rowY) add(item.x + 6, next.x - 6, item.y + side * 11)
        else {
          add(item.x + 6, rowBounds.get(item.rowY)!.end - 2, item.y + side * 11)
          add(next.x - 22, next.x - 6, next.y + side * 11)
        }
      }
    }
    note.connections.filter(c => c.type === 'slur').sort((a, b) => Number(a.role === 'start') - Number(b.role === 'start')).forEach(c => {
      const key = note.voice + '/' + c.number
      if (c.role === 'start') { open.set(key, item.id); return }
      if (c.role !== 'stop' && (c.role as string) !== 'end') return
      const startId = open.get(key)
      open.delete(key)
      if (!startId) return
      const from = byId.get(startId)
      if (!from) return
      paired.add(startId)
      pushSlur(from, item)
    })
  })

  flat.forEach((item, index) => {
    if (paired.has(item.id)) return
    if (!item.note.connections.some(c => c.type === 'slur' && c.role === 'start')) return
    const nextId = order[index + 1]
    const next = nextId ? byId.get(nextId) : null
    if (next) pushSlur(item, next)
  })

  const lyricRows: { y: number; left: number; right: number; shift: number }[] = []
  if (lyricBand) {
    items.forEach(item => {
      const first = item.notes[0]
      const left = first ? first.x - 12 : item.measure.x + 20
      const right = item.measure.x + item.measure.width
      const shift = item.octaves.some(run => run.type === 'down') ? 24 : 0
      const row = lyricRows.find(entry => Math.abs(entry.y - item.measure.y) < 1)
      if (row) {
        row.left = Math.min(row.left, left)
        row.right = Math.max(row.right, right)
        row.shift = Math.max(row.shift, shift)
      } else {
        lyricRows.push({ y: item.measure.y, left, right, shift })
      }
    })
  }

  type LyricSlot = {
    key: string
    x: number
    row: number
    noteId?: string
    measureId: string
    voice: number
    beat: number
  }
  const lyricSlotRows = new Map<number, LyricSlot[]>()
  if (lyricBand) {
    items.forEach(item => {
      const row = item.measure.y
      if (!lyricRows.some(entry => Math.abs(entry.y - row) < 1)) return
      const list = lyricSlotRows.get(row) || []
      lyricSlotRows.set(row, list)
      const { usedByVoice, restVoices } = beatUsageOf(item)
      item.notes.forEach(noteItem => {
        list.push({
          key: `note:${noteItem.note.id}`, x: noteItem.x, row, noteId: noteItem.note.id,
          measureId: item.measure.id, voice: noteItem.note.voice || 1, beat: -1,
        })
      })
      restVoices.forEach(voice => {
        const used = usedByVoice.get(voice) || new Set<number>()
        for (let beat = 0; beat < item.beatCount; beat += 1) {
          if (used.has(beat)) continue
          list.push({
            key: `slot:${item.measure.id}:${voice}:${beat}`, x: beatStartX(item, beat), row,
            measureId: item.measure.id, voice, beat,
          })
        }
      })
    })
    lyricSlotRows.forEach(list => list.sort((a, b) => a.x - b.x))
  }
  const lyricNoteById = new Map(items.flatMap(item => item.notes.map(n => [n.note.id, n.note] as const)))
  const lyricTextAtSlot = (slot: LyricSlot, line: number) => {
    if (!slot.noteId) return ''
    const note = lyricNoteById.get(slot.noteId)
    if (!note) return ''
    return line === 0 ? (note.lyric || '') : (note.lyricLines[line] || '')
  }
  const writeSlotLyric = (slot: LyricSlot, line: number, value: string) => {
    if (!lyricBand) return
    if (slot.noteId) { lyricBand.onCommit(slot.noteId, line, value); return }
    lyricBand.onCommitSlot?.(slot.measureId, slot.voice, slot.beat, line, value)
  }

  const commitLyric = (slot: LyricSlot, line: number, text: string) => {
    if (!lyricBand) return
    const bump = () => setLyricRevision(revision => revision + 1)
    const list = lyricSlotRows.get(slot.row) || []
    const start = list.findIndex(entry => entry.key === slot.key)
    const tokens = tokenizeLyric(text)
    if (start < 0) { writeSlotLyric(slot, line, text); bump(); return }

    if (!tokens.length) { writeSlotLyric(slot, line, ''); bump(); return }
    const before = list.map(entry => lyricTextAtSlot(entry, line))
    const merged = [...before.slice(0, start), ...tokens, ...before.slice(start + 1)].slice(0, list.length)
    merged.forEach((value, index) => {
      if (before[index] !== value) writeSlotLyric(list[index], line, value)
    })
    bump()
  }
  const positions = new Map(flat.map(n => [n.id, n.x]))
  const spanEnds = markEndpoints(measures, positions)
  const ranges = rangedHairpins(measures, positions)
  const slideNotes = new Map(flat.map(n => [n.id, n]))

  const tempoBoxes = new Map<number, { right: number; top: number; bottom: number }[]>()
  const tempoWidths: Record<string, number> = { ritardando: 44, accelerando: 70, a_tempo: 86 }
  const lyricSlotByKey = new Map<string, LyricSlot>()
  lyricSlotRows.forEach(list => list.forEach(entry => lyricSlotByKey.set(entry.key, entry)))
  const lyricRowShift = (baseline: number) => lyricRows.find(entry => Math.abs(entry.y - baseline) < 1)?.shift || 0

  return (
    <g className="staff-score">
      {lyricRows.map((row, rowIndex) => Array.from({ length: lyricBand?.lines || 0 }, (_, line) => (
        <rect key={`lyric-band-${rowIndex}-${line}`} className="staff-lyric-band"
          x={row.left} y={row.y + 21 + row.shift + line * 26} width={row.right - row.left} height={25} />
      )))}
      {items.map((item, itemIndex) => {
        const { measure, clef: itemClef, notes } = item
        const baseline = measure.y
        const nextMeasure = measures[itemIndex + 1]
        const isRowEnd = !nextMeasure || Math.abs(nextMeasure.y - measure.y) > 1

        const usedByVoice = new Map<number, Set<number>>()
        notes.forEach(noteItem => {
          const voice = noteItem.note.voice || 1
          const set = usedByVoice.get(voice) || new Set<number>()
          const units = noteItem.note.duration / (noteItem.note.divisions || 1)
          const from = Math.floor(noteItem.start / item.unitsPerBeat + 1e-6)
          const to = Math.ceil((noteItem.start + units) / item.unitsPerBeat - 1e-6)
          for (let b = from; b < to; b += 1) set.add(b)
          usedByVoice.set(voice, set)
        })

        const restVoices = Array.from(usedByVoice.keys())
        if (!restVoices.includes(1)) restVoices.unshift(1)
        restVoices.sort((a, b) => a - b)
        const cursorUsedBeats = usedByVoice.get(inputVoice || 1) || new Set<number>()

        const multiRestRows = restVoices.length > 1
        const restRowY = (voice: number) => {
          const v = Math.max(1, Math.min(4, voice))
          if (!multiRestRows) return baseline - 2 * LINE_GAP
          if (v === restVoices[restVoices.length - 1]) return baseline
          const k = Math.max(0, restVoices.filter(other => other < v).length)
          return baseline - 4 * LINE_GAP - k * 3.5 * LINE_GAP
        }
        const restCenter = (voice: number) => restRowY(voice)

        const beatLeft = (beat: number) => beatStartX(item, beat)

        const noteBottoms = notes
          .filter(noteItem => noteItem.note.kind !== 'rest')
          .map(noteItem => Math.max(...noteItem.ys, noteItem.tipY))
        const restBottoms = restVoices.map(voice => restCenter(voice) + REST_GLYPH_HALF)
        const restTops = restVoices.map(voice => restCenter(voice) - REST_GLYPH_HALF)
        const selectTop = multiRestRows
          ? Math.min(baseline - 4 * LINE_GAP - REST_GLYPH_HALF - 3, ...restTops)
          : baseline - 46
        const selectBottom = Math.min(baseline + 84,
          Math.max(baseline + 12, ...noteBottoms, ...restBottoms))
        return (
          <g key={`staff-${measure.id}`} data-measure-id={measure.id}>
            <MeasureEnding measures={measures} index={itemIndex} y={baseline - 4 * LINE_GAP - Math.max(34, ...notes.map(n => n.note.ornaments.length * 22 + 14))} />

            {measureTargetId === measure.id && (
              <rect className="measure-select-bg" x={measure.x} y={selectTop} width={Math.max(20, measure.width)}
                height={selectBottom - selectTop} />
            )}
            {[0, 1, 2, 3, 4].map(line => (
              <line key={line} className="staff-line" x1={measure.x} x2={measure.x + measure.width}
                y1={baseline - line * LINE_GAP} y2={baseline - line * LINE_GAP} />
            ))}

            {onSlotClick && (
              <rect className="staff-slot-band" x={item.innerLeft} y={baseline - 42}
                width={Math.max(20, item.innerWidth)} height={50}
                onClick={event => {
                  const box = event.currentTarget.getBoundingClientRect()
                  if (!box.width) return

                  const svgX = item.innerLeft + ((event.clientX - box.left) / box.width) * item.innerWidth
                  let slot = 0
                  for (let beat = 0; beat < item.beatCount; beat++) if (svgX >= beatLeft(beat) - 1) slot = beat
                  onSlotClick(measure.id, Math.max(0, Math.min(item.beatCount - 1, slot)))
                }} />
            )}
            {(() => {

              const showNumber = showMeasureNumbers && (numberFrequency === 1
                ? item.lineStart && itemIndex > 0
                : numberFrequency === 2 || (numberFrequency > 2 && (itemIndex + 1) % numberFrequency === 0))
              return showNumber
                ? <text className="measure-number" x={measure.x} y={baseline - 44}>{measure.number}</text>
                : null
            })()}

            {!!measure.tempoBpm && itemIndex > 0 && (() => {
              const markBeatType = measure.timeChange?.beatType ?? beatType
              return <text className="staff-tempo-mark" x={item.innerLeft} y={baseline - 52}>{tempoSymbolOf(markBeatType).glyph} = {tempoDisplayBpm(measure.tempoBpm, markBeatType)}</text>
            })()}
            {item.showClef && (
              <g className="staff-clef-group">
                {itemClef.sign !== 'none' && (
                  <>
                    <text className="staff-clef" x={item.clefX}
                      y={baseline - ((itemClef.sign === 'C' ? (itemClef.line || 3) : CLEF_LINE[itemClef.sign] || 2) - 1) * LINE_GAP}>
                      {CLEF_GLYPH[itemClef.sign] || CLEF_GLYPH.G}
                    </text>
                    {!!itemClef.clefOctaveChange && (
                      <text className="staff-clef-octave" x={item.clefX + 26} y={baseline + (itemClef.clefOctaveChange > 0 ? -38 : 8)}>8</text>
                    )}
                  </>
                )}
                {onClefChange && (
                  <rect className="staff-header-hit" x={item.clefX - 6} y={baseline - 50} width={42} height={74}
                    onClick={event => openHeaderMenu('clef', measure.id, event.currentTarget,
                      itemClef, item.timeSig.beats, item.timeSig.beatType, item.freeTime)} />
                )}
              </g>
            )}
            {item.showKey && item.keys.length > 0 && (() => {

              const keyW = item.keys.length * 10
              const keyTop = baseline - Math.max(...item.keys) * HALF - 8
              const boxBottom = baseline + 4
              const open = headerMenu?.kind === 'key' && headerMenu.measureId === measure.id
              return (
                <g className={`staff-keysig-group${open ? ' open' : ''}`}>
                  {item.keys.map((step, i) => (
                    <text key={`key-${i}`} className="staff-keysig" x={item.keyX + i * 10} y={baseline - step * HALF}>
                      {item.keyFifths < 0 ? ACCIDENTAL_GLYPH.b : ACCIDENTAL_GLYPH['#']}
                    </text>
                  ))}

                  {onKeyChange && (
                    <rect className="staff-keysig-hit" x={item.keyX - 5} y={keyTop}
                      width={keyW + 8} height={boxBottom - keyTop}
                      onClick={event => {
                        event.stopPropagation()

                        openKeyMenu(measure.id, event.currentTarget, item.keyFifths, measure.keyChange ?? null)
                      }} />
                  )}
                </g>
              )
            })()}
            {item.showTime && (
              <g className="staff-timesig">
                {item.freeTime ? (

                  <text className="staff-free-glyph" x={item.timeX} y={baseline - 1} textAnchor="middle">{'散'}</text>
                ) : (
                  <>

                    <text className="staff-timesig-glyph" x={item.timeX} y={baseline - 27} textAnchor="middle"
                      style={String(item.timeSig.beats).length > 1 || String(item.timeSig.beatType).length > 1 ? { fontSize: 28 } : undefined}>{timeSigGlyphText(item.timeSig.beats)}</text>
                    <text className="staff-timesig-glyph" x={item.timeX} y={baseline - 9} textAnchor="middle"
                      style={String(item.timeSig.beats).length > 1 || String(item.timeSig.beatType).length > 1 ? { fontSize: 28 } : undefined}>{timeSigGlyphText(item.timeSig.beatType)}</text>
                  </>
                )}
                {onTimeChange && (
                  <rect className="staff-header-hit"
                    x={item.timeX - (item.freeTime ? 21 : 16)} y={baseline - 40}
                    width={item.freeTime ? 42 : 32} height={44}
                    onClick={event => openHeaderMenu('time', measure.id, event.currentTarget,
                      itemClef, item.timeSig.beats, item.timeSig.beatType, item.freeTime)} />
                )}
              </g>
            )}

            {!measure.notes.length && !measure.freeTime && !measure.repetition && soundingMeasures?.has(measure.number) &&
              <rect className="staff-measure-rest" fill="#111827" pointerEvents="none"
                x={item.innerLeft + item.innerWidth / 2 - 5.5} y={baseline - 3 * LINE_GAP} width={11} height={LINE_GAP / 2} />}
            {restVoices.map(voice => {
              const used = usedByVoice.get(voice) || new Set<number>()
              const centerY = restCenter(voice)
              const restTypes = restTypesForBeat(item.unitsPerBeat)
              const slotWidth = item.innerWidth / item.beatCount
              return (
                <g key={`rest-voice-${voice}`} className="staff-rest-voice">
                  {Array.from({ length: item.beatCount }, (_, i) => i)
                    .filter(i => !used.has(i))
                    .map(i => {
                      const active = !!inputCursor && inputCursor.measureId === measure.id && inputCursor.slot === i
                        && (inputVoice || 1) === voice
                      const left = beatLeft(i)

                      const xOf = (k: number) => (restTypes.length > 1
                        ? left + ((k + 0.5) / restTypes.length) * slotWidth
                        : left)
                      return (
                        <g key={`rest-placeholder-${voice}-${i}`} className={`staff-placeholder${active ? ' active' : ''}`}
                          style={{ pointerEvents: 'all' }}
                          onClick={onSlotClick ? () => onSlotClick(measure.id, i) : undefined}>
                          <rect className="staff-placeholder-hit" x={left - 11} y={centerY - 18} width={22} height={36} />
                          {restTypes.map((type, k) => (
                            <RestGlyph key={type + k} x={xOf(k)} centerY={centerY} type={type} dots={0}
                              color={active ? voiceColor(voice) : '#111827'} />
                          ))}

                          {lyricBand && (() => {
                            const slot = lyricSlotByKey.get(`slot:${measure.id}:${voice}:${i}`)
                            if (!slot) return null
                            const cellWidth = Math.min(36, Math.max(18, Math.max(24, item.usableWidth / Math.max(1, item.beatCount)) - 2))
                            return Array.from({ length: lyricBand.lines }, (_, line) => (
                              <LyricCell key={`lyric-slot-${voice}-${i}-${line}-${lyricRevision}`} noteId={slot.key} line={line} value=""
                                x={left - 9} y={baseline + 21 + lyricRowShift(baseline) + line * 26}
                                width={cellWidth} height={25}
                                onCommit={(_id, commitLine, text) => commitLyric(slot, commitLine, text)} />
                            ))
                          })()}
                        </g>
                      )
                    })}
                </g>
              )
            })}
            {inputCursor?.measureId === measure.id && (() => {
              const slot = Math.max(0, Math.min(item.beatCount - 1, inputCursor.slot))
              const cursorX = beatLeft(slot)

              if (!restVoices.includes(inputVoice || 1)) {
                return <rect className="staff-input-cursor staff-input-cursor-line" x={cursorX - 2} y={baseline - 42}
                  width={4} height={48} style={{ fill: voiceColor(inputVoice || 1) }} />
              }
              if (!cursorUsedBeats.has(inputCursor.slot)) return null
              return <rect className="studio-input-cursor staff-input-cursor" x={cursorX - 6} y={baseline - 33} width={11} height={26} rx={1}
                style={{ fill: voiceColor(inputVoice || 1) }} />
            })()}
            {notes.map((n, noteIndex) => {
              const note = n.note

              const color = '#111827'
              const selected = (selectedId === note.id || selectedIds.includes(note.id))

                && !(graceCursor?.noteId === note.id
                  && note.grace.some(g => g.id === graceCursor.graceId && !g.pending))
              const headColor = selected ? SELECTED_COLOR : color
              const ledgerSteps: number[] = []
              if (note.kind !== 'rest') {
                const low = Math.min(...n.steps)
                const high = Math.max(...n.steps)
                for (let s = -2; s >= Math.floor(low) - 0.01; s -= 2) ledgerSteps.push(s)
                for (let s = 10; s <= Math.ceil(high) + 0.01; s += 2) ledgerSteps.push(s)
              }
              // Adjacent notes in dense tuplets share the space between their centers.
              const leftHit = Math.min(13, (Math.abs(n.x - (notes[noteIndex - 1]?.x ?? n.x)) || 26) / 2)
              const rightHit = Math.min(13, (Math.abs((notes[noteIndex + 1]?.x ?? n.x) - n.x) || 26) / 2)
              const stemX = n.stemUp ? n.x + STEM_DX : n.x - STEM_DX
              const noStem = note.stem === 'none' || note.kind === 'rest' || note.type === 'whole'
              return (
                <g key={note.id} data-note-id={note.id}
                  className={`score-note ${selected ? 'selected' : ''} ${selectedIds.includes(note.id) ? 'multi-selected' : ''} ${note.uncertain ? 'uncertain' : ''}`}
                  onClick={e => onSelect(note, e.shiftKey)}>
                  <rect className="note-hit" x={n.x - leftHit} y={Math.min(...n.ys) - 34} width={leftHit + rightHit} height={Math.max(...n.ys) - Math.min(...n.ys) + 54} rx={6} />
                  {ledgerSteps.map(s => (
                    <line key={`ledger-${s}`} className="staff-ledger" x1={n.x - LEDGER_HALF} x2={n.x + LEDGER_HALF}
                      y1={baseline - s * HALF} y2={baseline - s * HALF} style={{ stroke: color, strokeWidth: LEDGER_WIDTH }} />
                  ))}
                  {note.kind === 'rest' ? (

                    <RestGlyph x={n.x} centerY={multiRestRows ? restCenter(note.voice || 1) : baseline - 2 * LINE_GAP}
                      type={note.type} dots={note.dots} color={headColor} />
                  ) : (
                    <>
                      {n.ys.map((y, i) => {
                        const headKind = n.heads[i] || 'normal'
                        if (headKind === 'diamond') {
                          const r = NOTE_HEAD_RX
                          const points = `M ${n.x} ${y - r} l ${r} ${r} l ${-r} ${r} l ${-r} ${-r} Z`
                          return <g key={`head-${i}`} className="staff-head">
                            <path d={points} fill={headColor} stroke={headColor} strokeLinejoin="round" />
                          </g>
                        }
                        if (headKind === 'x') {
                          const rx = NOTE_HEAD_RX * 0.92
                          const ry = NOTE_HEAD_RY * 1.1
                          return <g key={`head-${i}`} className="staff-head">
                            <path d={`M ${n.x - rx} ${y - ry} L ${n.x + rx} ${y + ry} M ${n.x + rx} ${y - ry} L ${n.x - rx} ${y + ry}`}
                              fill="none" stroke={headColor} strokeWidth={1.9} strokeLinecap="round" />
                          </g>
                        }
                        if (headKind === 'circle-x') {
                          const r = NOTE_HEAD_RX * 0.95
                          return <g key={`head-${i}`} className="staff-head">
                            <circle cx={n.x} cy={y} r={r} style={{ fill: 'none' }} stroke={headColor} strokeWidth={1.4} />
                            <path d={`M ${n.x - r * 0.62} ${y - r * 0.62} L ${n.x + r * 0.62} ${y + r * 0.62} M ${n.x + r * 0.62} ${y - r * 0.62} L ${n.x - r * 0.62} ${y + r * 0.62}`}
                              fill="none" stroke={headColor} strokeWidth={1.5} strokeLinecap="round" />
                          </g>
                        }
                        return note.type === 'whole' ? (
                          <g key={`head-${i}`} className="staff-head">
                            <ellipse cx={n.x} cy={y} rx={WHOLE_HEAD_RX} ry={WHOLE_HEAD_RY}
                              fill={headColor} stroke={headColor} strokeWidth={NOTE_HEAD_STROKE} />
                            <ellipse cx={n.x} cy={y} rx={WHOLE_HOLE_RX} ry={WHOLE_HOLE_RY} fill="#ffffff"
                              transform={`rotate(55 ${n.x} ${y})`} />
                          </g>
                        ) : (
                          <g key={`head-${i}`} className="staff-head">
                            <ellipse cx={n.x} cy={y} rx={NOTE_HEAD_RX} ry={NOTE_HEAD_RY}
                              fill={headColor} stroke={headColor} strokeWidth={NOTE_HEAD_STROKE}
                              transform={`rotate(${NOTE_HEAD_ANGLE} ${n.x} ${y})`} />
                            {note.type === 'half' && (
                              <ellipse cx={n.x} cy={y} rx={HALF_HOLE_RX} ry={HALF_HOLE_RY} fill="#ffffff"
                                transform={`rotate(${NOTE_HEAD_ANGLE} ${n.x} ${y})`} />
                            )}
                          </g>
                        )
                      })}
                      {!noStem && (
                        <line x1={stemX} x2={stemX}
                          y1={n.stemUp ? Math.max(...n.ys) - HALF : Math.min(...n.ys) + HALF} y2={n.tipY}
                          style={{ stroke: color, strokeWidth: STEM_WIDTH }} />
                      )}
                      {!noStem && n.level > 0 && n.group === null && Array.from({ length: n.level }, (_, i) => (
                        <path key={`flag-${i}`}
                          d={flagPath(stemX, n.tipY, n.stemUp, i)}
                          fill={color} />
                      ))}
                      {note.dots > 0 && (() => {
                        const dotMap = staffDotSteps(n.steps)
                        const targets = Array.from(new Set(n.steps.map(step => dotMap.get(step) ?? step)))
                        return targets.map(step => (
                          <circle key={`dot-${step}`} cx={n.x + DOT_DX} cy={baseline - step * HALF} r={DOT_R} style={{ fill: color }} />
                        ))
                      })()}
                      {(() => {
                        const accInfo = percussionKind ? undefined : accidentalDisplays.get(note.id)
                        if (!accInfo) return null
                        const ACC_X = n.x - 16.1
                        const chordAcc = note.chord.map((tone, i) => {
                          const glyph = accInfo.chord[i]
                          if (!glyph) return null
                          const toneStep = stepOf(tone.step, tone.octave, clef)
                          return <text key={`chord-acc-${i}`} className="staff-accidental" x={ACC_X} y={baseline - toneStep * HALF}>
                            {ACCIDENTAL_GLYPH[glyph] || glyph}
                          </text>
                        })
                        return <>
                          {accInfo.main && (
                            <text className="staff-accidental" x={ACC_X} y={n.ys[0]}>
                              {ACCIDENTAL_GLYPH[accInfo.main] || accInfo.main}
                            </text>
                          )}
                          {chordAcc}
                        </>
                      })()}
                    </>
                  )}
                  {note.grace.length > 0 && (() => {
                    const before = note.grace.filter(g => g.position !== 'after')
                    const after = note.grace.filter(g => g.position === 'after')

                    const k = LINE_GAP / 7.14
                    const graceActive = (grace: EditorNote['grace'][number]) =>
                      graceCursor?.noteId === note.id && graceCursor.graceId === grace.id
                    const ledgerFor = (step: number) => {
                      const list: number[] = []
                      for (let s = -2; s >= Math.floor(step) - 0.01; s -= 2) list.push(s)
                      for (let s = 10; s <= Math.ceil(step) + 0.01; s += 2) list.push(s)
                      return list
                    }

                    const renderSingle = (grace: EditorNote['grace'][number], gx: number, side: number) => {
                      if (grace.pending) {

                        const active = graceCursor?.noteId === note.id
                          && (graceCursor.graceId === grace.id || (!graceCursor.graceId && !!grace.pending))
                        return (
                          <rect key={grace.id} className="staff-grace-slot"
                            x={gx - 6} y={baseline - 30} width={12} height={24} rx={1}
                            style={{ fill: active ? 'rgba(21,101,239,0.5)' : 'rgba(21,101,239,0.28)', pointerEvents: 'all', cursor: 'pointer' }}
                            onClick={event => { event.stopPropagation(); onGraceSlotClick?.(note.id, grace.id) }} />
                        )
                      }
                      const step = stepOf(grace.step, grace.octave, clef)
                      const gy = baseline - step * HALF
                      const headBottom = Math.max(...n.ys) + 5
                      const stemX = gx + 4.2
                      const stemTop = gy - 20
                      const active = graceActive(grace)
                      const gColor = active ? SELECTED_COLOR : color
                      return (
                        <g key={grace.id} className={`staff-grace${active ? ' selected' : ''}`}
                          style={{ cursor: onGraceSelect ? 'pointer' : undefined }}
                          onClick={event => {
                            if (!onGraceSelect) return
                            event.stopPropagation()
                            onGraceSelect(note.id, grace.id)
                          }}>
                          {active && <rect className="staff-grace-bg" x={gx - 9} y={gy - 9} width={18} height={18} rx={1}
                            style={{ fill: 'rgba(21,101,239,0.28)' }} />}
                          {ledgerFor(step).map(s => (
                            <line key={`grace-ledger-${s}`} className="staff-ledger" x1={gx - 5.5} x2={gx + 5.5}
                              y1={baseline - s * HALF} y2={baseline - s * HALF} style={{ stroke: gColor, strokeWidth: 1 }} />
                          ))}
                          <ellipse cx={gx} cy={gy} rx={4.1} ry={3.5} fill={gColor} transform={`rotate(-30 ${gx} ${gy})`} />
                          <line x1={stemX} x2={stemX} y1={gy} y2={stemTop} style={{ stroke: gColor, strokeWidth: 1.1 }} />
                          <path d={`M ${stemX} ${stemTop} C ${stemX + 5} ${stemTop + 2} ${stemX + 6.6} ${stemTop + 6.5} ${stemX + 4.3} ${stemTop + 12} C ${stemX + 5} ${stemTop + 6} ${stemX + 3} ${stemTop + 2.4} ${stemX} ${stemTop + 1} Z`}
                            fill={gColor} />
                          <line className="grace-slash" x1={stemX - 4} x2={stemX + 4} y1={gy - 6.5} y2={gy - 13}
                            style={{ stroke: gColor, strokeWidth: 2 }} />
                          <path className="grace-slur"
                            d={graceCrescent(gx - side * 3, gy + 4, n.x + side * 7, headBottom)}
                            fill={gColor} />
                          <rect className="staff-grace-hit" x={gx - 6.5} y={gy - 8} width={13} height={16}
                            fill="transparent" style={{ pointerEvents: 'all' }} />
                        </g>
                      )
                    }
                    const grouped = before.length >= 2 && before.every(g => !g.pending)
                    if (!grouped) {
                      return note.grace.map(grace => {
                        const side = grace.position === 'after' ? 1 : -1
                        const list = side > 0 ? after : before
                        const order = list.findIndex(g => g.id === grace.id)
                        const gx = n.x + side * ((side > 0 ? GRACE_AFTER_GAP : GRACE_GAP) + order * GRACE_STACK)
                        return renderSingle(grace, gx, side)
                      })
                    }

                    const items = before.map((grace, i) => {
                      const step = stepOf(grace.step, grace.octave, clef)
                      const gy = baseline - step * HALF
                      const fromNearest = before.length - 1 - i
                      const gx = n.x - (19.296 + fromNearest * 13.5315) * k
                      return { grace, step, gy, gx }
                    })
                    const stemDx = 4.1
                    const stemLen = 16.43 * k
                    const beamT = 1.856 * k
                    const beamGapY = 2.785 * k
                    const beamOver = 0.326 * k
                    const first = items[0]
                    const sx = first.gx
                    const sy = first.gy + 3.8205 * k
                    const ex = n.x - 5.5 * k
                    const ey = n.ys[0] + 5.07 * k
                    const t = (ey - sy) - 1.2495 * k
                    const slurPath = `M ${sx} ${sy} C ${sx + 9.1095 * k} ${sy + 3.1494 * k + t * 0.33} ${sx + 18.219 * k} ${sy + 3.5659 * k + t * 0.67} ${ex} ${ey} C ${sx + 18.219 * k} ${sy + 2.1736 * k + t * 0.67} ${sx + 9.1095 * k} ${sy + 1.7571 * k + t * 0.33} ${sx} ${sy} Z`
                    return (
                      <g className="staff-grace-group">
                        {items.map(({ grace, step, gy, gx }) => {
                          const active = graceActive(grace)
                          const gColor = active ? SELECTED_COLOR : color
                          return (
                            <g key={grace.id} className={`staff-grace${active ? ' selected' : ''}`}
                              style={{ cursor: onGraceSelect ? 'pointer' : undefined }}
                              onClick={event => {
                                if (!onGraceSelect) return
                                event.stopPropagation()
                                onGraceSelect(note.id, grace.id)
                              }}>
                              {active && <rect className="staff-grace-bg" x={gx - 9} y={gy - 9} width={18} height={18} rx={1}
                                style={{ fill: 'rgba(21,101,239,0.28)' }} />}
                              {ledgerFor(step).map(s => (
                                <line key={`grace-ledger-${s}`} className="staff-ledger" x1={gx - 5.5} x2={gx + 5.5}
                                  y1={baseline - s * HALF} y2={baseline - s * HALF} style={{ stroke: gColor, strokeWidth: 1 }} />
                              ))}
                              <ellipse cx={gx} cy={gy} rx={3.9} ry={2.925} fill={gColor} transform={`rotate(-30 ${gx} ${gy})`} />
                              <line x1={gx + stemDx} x2={gx + stemDx} y1={gy} y2={gy - stemLen}
                                style={{ stroke: gColor, strokeWidth: 0.85 }} />
                              <rect className="staff-grace-hit" x={gx - 6} y={gy - 8} width={12} height={16}
                                fill="transparent" style={{ pointerEvents: 'all' }} />
                            </g>
                          )
                        })}
                        {items.slice(1).flatMap((b, i) => {
                          const a = items[i]
                          const ax = a.gx + stemDx
                          const bx = b.gx + stemDx
                          const ay = a.gy - stemLen
                          const by = b.gy - stemLen
                          const slope = (by - ay) / (bx - ax)
                          const xL = ax - beamOver
                          const xR = bx + beamOver
                          const yL = ay + slope * (xL - ax)
                          const yR = ay + slope * (xR - ax)
                          const count = Math.min(BEAM_LEVEL[a.grace.type] ?? 0, BEAM_LEVEL[b.grace.type] ?? 0)
                          return Array.from({ length: count }, (_, j) => {
                            const dy = j * beamGapY
                            return <path className="grace-beam" key={`grace-beam-${i}-${j}`}
                              d={`M ${xL} ${yL + dy} L ${xR} ${yR + dy} L ${xR} ${yR + dy + beamT} L ${xL} ${yL + dy + beamT} Z`}
                              fill={color} />
                          })
                        })}
                        <path className="grace-slur" d={slurPath} fill={color} />
                      </g>
                    )
                  })()}
                  {note.tuplet && !item.tuplets.some(t => t.to > t.from && t.from <= noteIndex && noteIndex <= t.to)
                    && <text className="note-tuplet" x={n.x} y={Math.min(...n.ys) - 20}>{note.tuplet.actual}</text>}
                  {note.ornaments.map((id, idx) => {
                    const def = MARK_BY_ID[id]
                    if (!def) return null
                    const style = note.ornamentStyles?.[id]
                    const size = 17 * (style?.size ?? 1)
                    const key = `orn-${id}-${idx}`
                    const high = Math.min(...n.ys)
                    const low = Math.max(...n.ys)
                    const verseBottom = note.lyric || note.lyricLines.length ? verseGap + lyricEnd(verseSize, Math.max(note.lyric ? 1 : 0, note.lyricLines.length)) : 0
                    const end = (isHairpin(id) && ranges.get(note.id)) || spanEnds.get(note.id)
                    if (end && isHairpin(id)) {
                      const target = slideNotes.get(end.target.id)!
                      const source = slideNotes.get(note.id)!
                      const edge = Math.max(verseBottom, slurInkBottom(source) - baseline, slurInkBottom(target) - end.y)
                      const lane = baseline + edge + 14 + idx * (size + 2)
                      return <g key={key} data-mark={id}><ConnectingMark id={id} x={n.x} y={baseline}
                        end={{ ...end, slide: false }} lane={lane} color={style?.color || color} scale={size / 17} /></g>
                    }
                    if (end && isSlide(id)) {
                      const target = slideNotes.get(end.target.id)!

                      const side = n.stemUp ? 1 : -1
                      const headEdge = side > 0 ? Math.max : Math.min
                      const y1 = headEdge(...n.ys) + side * (7 + idx * 10)
                      const y2 = (n.stemUp === target.stemUp ? headEdge(...target.ys)
                        : side > 0 ? slurInkBottom(target) : slurInkTop(target)) + side * 7
                      const parts = Math.abs(end.y - baseline) < 1
                        ? [[n.x, y1, end.x, y2]]
                        : [[n.x, y1, end.right, y1], [end.left, y2, end.x, y2]]
                      const paths = parts.map(([x1, start, x2, stop], i) => {
                        if (x2 <= x1) return ''
                        const bend = side * Math.min(13, (x2 - x1) * 0.24)
                        const cx = (x1 + x2) / 2
                        const cy = (start + stop) / 2 + bend
                        const angle = Math.atan2(stop - cy, x2 - cx)
                        const wing = (a: number) => `L${x2 - size * 0.35 * Math.cos(a)} ${stop - size * 0.35 * Math.sin(a)}`
                        return `M${x1} ${start}Q${cx} ${cy} ${x2} ${stop}` +
                          (i + 1 === parts.length ? wing(angle - 0.65) + `M${x2} ${stop}` + wing(angle + 0.65) : '')
                      })
                      return <g key={key} className="connecting-mark" data-mark={id}>
                        <path d={paths.join(' ')} stroke={style?.color || color} strokeWidth={size / 12}
                          strokeLinecap="round" fill="none" />
                      </g>
                    }

                    if ((id === 'dr14' || id === 'dr15') && note.kind === 'note' && percussionKind === 'drum-kit') {
                      const drag = id === 'dr15'
                      const ink = style?.color || color
                      const scale = size / 17
                      const shift = note.grace.filter(g => g.position !== 'after').length * 13
                      const offset = (drag ? 18 : 15) * scale
                      return <g key={key} data-mark={id} className="drum-grace" fill={ink} stroke={ink}
                        transform={`translate(${n.x - offset - shift} ${high}) scale(${scale})`}>
                        {!shift && <path d={drag ? 'M-8 4 Q4 10 16 4' : 'M0 4 Q7 9 13 4'} fill="none" strokeWidth={1.1} />}
                        {(drag ? [-10, 0] : [0]).map(gx => <g key={gx}>
                          <ellipse cx={gx} cy={0} rx={3.4} ry={2.4} stroke="none" transform={`rotate(-20 ${gx} 0)`} />
                          <path d={`M${gx + 3} 0v-17`} strokeWidth={1.1} />
                        </g>)}
                        {drag ? <path d="M-7 -17H3V-15H-7ZM-7 -13H3V-11H-7Z" stroke="none" />
                          : <path d="M3 -17Q10 -11 6 -7M-2 -5L8 -12" strokeWidth={1.2} fill="none" />}
                      </g>
                    }
                    if (id === 'dr1' && note.kind !== 'rest') {
                      const cy = (high + low) / 2
                      return <g key={key} data-mark={id} fill="none" stroke={style?.color || color} strokeWidth={1.25}>
                        {[-1, 1].map(side => <path key={side} d={`M${n.x + side * 8} ${high - 6} Q${n.x + side * 13} ${cy} ${n.x + side * 8} ${low + 6}`} />)}
                      </g>
                    }

                    if (!noStem && ['dr2', 'dr3', 'dr4', 'dr5', 'tremolo'].includes(id)) {
                      const center = ((n.stemUp ? high : low) + n.tipY) / 2
                      const count = id === 'tremolo' ? 3 : Number(id.slice(2)) - 1
                      return <g key={key} data-mark={id} fill={style?.color || color}
                        transform={`translate(${stemX} ${center}) scale(${style?.size || 1})`}>
                        {id === 'dr5'
                          ? <path d="M-5 -6H5V-4L-2 4H5V6H-5V4L2 -4H-5Z" />
                          : Array.from({ length: count }, (_, k) =>
                            <path key={k} d="M-5 0L5 -4V-1L-5 3Z" transform={`translate(0 ${(k - (count - 1) / 2) * 4.6})`} />)}
                      </g>
                    }
                    if (id === 'staccato') {
                      return <circle key={key} className="note-ornament-staccato" data-mark={id} cx={n.x}
                        cy={n.stemUp ? low + 11 : high - 11} r={size * 0.13} style={{ fill: style?.color }} />
                    }
                    const stem = note.kind !== 'rest' && note.type !== 'whole' && note.stem !== 'none'

                    const articulation = id === 'accent' || id === 'extra-accent' || id === 'sustain'
                    const above = articulation ? (multiRestRows ? n.stemUp : !n.stemUp)
                      : voiceOrnaments.has(id) && usedByVoice.size > 1 ? n.stemUp
                      : def.slot.startsWith('top') || def.slot.endsWith('Far') || id === 'breath'
                    const top = Math.min(baseline - 4 * LINE_GAP, high - 5, stem && n.stemUp ? n.tipY : Infinity)
                    const bottom = Math.max(baseline + verseBottom, low + 5, stem && !n.stemUp ? n.tipY : -Infinity)
                    const placement = HEAD_MARKS.get(id)
                    const side = staffMarkSide(id)
                    let dx = id === 'breath' ? 10 : 0
                    if (side) {
                      const acc = !percussionKind && accidentalDisplays.get(note.id)
                      const hasAccidental = acc && (acc.main || acc.chord.some(Boolean))
                      const edge = side === 'left' && hasAccidental ? 24 : side === 'right' && note.dots ? DOT_DX + DOT_R + 2 : 8
                      let offset = edge + (placement ? size / 2 : 4)
                      for (const other of note.ornaments.slice(0, idx)) {
                        if (staffMarkSide(other) === side) offset += 17 * (note.ornamentStyles?.[other]?.size ?? 1) + 1
                      }
                      dx = side === 'left' ? -offset : offset
                    }
                    const gap = 5 + size / 2 + idx * (size + 2)

                    const sideY = id === 'eh13' || id === 'eh15' || id === 'zhd6' ? 9
                      : id === 'eh22' ? -5 : id === 'zhd5' ? 0 : placement?.raised ? -9 : 0
                    let oy = side ? (high + low) / 2 + sideY : above ? top - gap : bottom + gap
                    if (id === 'arpeggio' || id === 'gz20' || id === 'gz21') {
                      const scale = size / 17
                      const ink = style?.color || color
                      const down = id === 'gz21'
                      const arrow = id !== 'arpeggio'
                      const span = low - high + 8
                      const start = arrow ? Math.min(6 * scale, span / 3) : 0
                      const waves = Math.max(2, Math.round((span - start) / (4.5 * scale)))
                      const step = (span - start) / waves
                      const curve = Array.from({ length: waves }, (_, j) =>
                        `q ${(j % 2 ? -4 : 4) * scale} ${step / 2} 0 ${step}`).join(' ')
                      return <g key={key} data-mark={id} className="staff-arpeggio"
                        transform={`translate(${n.x + dx} ${down ? low + 4 : high - 4}) scale(1 ${down ? -1 : 1})`}>
                        <path d={`M0 ${start} ${curve}`} stroke={ink} fill="none" strokeWidth={1.35 * scale} strokeLinecap="round" />
                        {arrow && <path d={`M0 0L${-3 * scale} ${start + 1}L${3 * scale} ${start + 1}Z`} fill={ink} />}
                      </g>
                    }
                    if (tempoWidths[id]) {
                      const width = tempoWidths[id] * size / 17
                      const boxes = tempoBoxes.get(baseline) || []
                      for (const box of boxes) {
                        if (n.x - width / 2 < box.right + 2 && oy + size / 2 > box.top - 2 && oy - size / 2 < box.bottom + 2) {
                          oy = box.top - size / 2 - 7
                        }
                      }
                      boxes.push({ right: n.x + width / 2, top: oy - size / 2, bottom: oy + size / 2 })
                      boxes.sort((a, b) => b.top - a.top)
                      tempoBoxes.set(baseline, boxes)
                    }
                    if (id === 'gz15') {
                      const previous = notes.slice(0, noteIndex).reverse().find(other => other.note.voice === note.voice)
                      const start = previous?.note.kind === 'note' ? Math.min(n.x - 9, previous.x + 12) : n.x - 9
                      return <line key={key} data-mark={id}
                        x1={start} x2={n.x + 9} y1={oy} y2={oy} stroke={style?.color || color}
                        strokeWidth={1.3 * (size / 18)} strokeDasharray={`${3 * (size / 18)} ${2 * (size / 18)}`} />
                    }
                    if (def.art) return <path key={key} data-mark={id} d={def.art.path}
                      transform={`translate(${n.x + dx} ${oy}) scale(${size / 20}) translate(-12 -12)`}
                      fill="none" stroke={style?.color || color} strokeWidth={1.8} strokeLinejoin="round" />
                    if (id === 'gzPick') return <path key={key} data-mark={id}
                      d="M-6.5 -5H-4L0 2L4 -5H6.5L0 6Z" fill={style?.color || color}
                      transform={`translate(${n.x + dx} ${oy}) scale(${size / 18})`} />
                    if (id === 'pn6' || id === 'pn7') oy = Math.max(oy, baseline + pedalStaffOffset + 47)
                    return <text key={key} data-mark={id}
                      textLength={id === 'gz1' || id === 'gz28' ? size * 0.93 : undefined} lengthAdjust="spacingAndGlyphs"
                      transform={id === 'extra-accent' && !above ? `rotate(180 ${n.x + dx} ${oy})` : undefined}
                      className={def.glyph ? 'note-ornament' : 'note-ornament note-ornament-text'}
                      x={n.x + dx} y={oy} textAnchor="middle" dominantBaseline="central"
                      style={{ fontSize: size, fill: style?.color,
                        ...(['dr6','dr7','dr10','dr11'].includes(id) ? {
                          fontFamily: 'Cardo, serif', fontWeight: 400, fontStyle: id === 'dr6' ? 'italic' : 'normal',
                        } : {}) }}>{def.glyph || def.text || def.label}</text>
                  })}
                  {note.chordSymbol && (() => {

                    const chordY = -chordGap + Math.min(baseline - 46,
                      Math.min(...n.ys) - 22,
                      item.octaves.some(run => run.type === 'up' && noteIndex >= run.from && noteIndex <= run.to) ? baseline - 74 : 999)

                    let chordSlot = 0
                    for (let b = 0; b < item.beatCount; b++) if (n.x >= beatLeft(b) - 1) chordSlot = b
                    const chordActive = !!activeChord && activeChord.measureId === measure.id && activeChord.slot === chordSlot
                    const label = note.chordPlaceholder ? `□${note.chordSymbol}` : note.chordSymbol
                    const boxWidth = Math.max(22, Array.from(label).length * 8 + 10)
                    return <g className="note-chord-box" data-chord-measure={measure.id} data-chord-beat={chordSlot}
                      style={{ cursor: onChordPick ? 'pointer' : undefined }}
                      onClick={onChordPick ? event => { event.stopPropagation(); onChordPick(measure.id, chordSlot) } : undefined}>
                      {chordActive && <rect className="note-chord-active" x={n.x - boxWidth / 2} y={chordY - 13}
                        width={boxWidth} height={19} rx={3} />}
                      <text className="note-chord" x={n.x} y={chordY}>{label}</text>
                    </g>
                  })()}
                  {(() => {

                    const slotWidth = Math.max(24, item.usableWidth / Math.max(1, item.beatCount))

                    const lyricShift = item.octaves.some(run => run.type === 'down' && noteIndex >= run.from && noteIndex <= run.to) ? 24 : 0
                    if (lyricBand) {
                      const cellWidth = Math.min(36, Math.max(18, slotWidth - 2))
                      const slot = lyricSlotByKey.get(`note:${note.id}`)
                      if (!slot) return null
                      return Array.from({ length: lyricBand.lines }, (_, line) => {
                        const value = line === 0 ? (note.lyric || '') : (note.lyricLines[line] || '')
                        return (
                          <LyricCell key={`lyric-cell-${line}-${lyricRevision}`} noteId={note.id} line={line} value={value}
                            x={n.x - 9} y={baseline + 21 + lyricRowShift(baseline) + line * 26}
                            width={cellWidth} height={25}
                            onCommit={(_id, commitLine, text) => commitLyric(slot, commitLine, text)} />
                        )
                      })
                    }
                    return (
                      <>
                        {Array.from({ length: Math.max(note.lyric ? 1 : 0, note.lyricLines.length) }, (_, line) =>
                          <LyricText key={line} extra={line > 0} x={n.x}
                            y={baseline + verseGap + lyricStart(verseSize) + line * lyricStep(verseSize) + lyricShift}
                            width={lyricWidth(n.x, notes[noteIndex - 1]?.x, notes[noteIndex + 1]?.x, slotWidth)}
                            minX={measure.x + 5}
                            size={verseSize} font={lyricFontStyle} text={line ? note.lyricLines[line] : note.lyric || ''} />)}
                      </>
                    )
                  })()}
                </g>
              )
            })}

            {lyricBand?.onDeleteLine && isRowEnd && (() => {
              const row = lyricRows.find(entry => Math.abs(entry.y - baseline) < 1)
              if (!row) return null
              return Array.from({ length: lyricBand.lines }, (_, line) => {
                const top = row.y + 21 + row.shift + line * 26
                return (
                  <g key={`lyric-del-${line}`} className="staff-lyric-del"
                    onClick={event => { event.stopPropagation(); lyricBand.onDeleteLine?.(line) }}>
                    <rect className="staff-lyric-del-box" x={row.right + 10} y={top} width={25} height={25} rx={5} />
                    <path className="staff-lyric-del-x"
                      d={`M${row.right + 17.5} ${top + 7.5} L${row.right + 27.5} ${top + 17.5} M${row.right + 27.5} ${top + 7.5} L${row.right + 17.5} ${top + 17.5}`} />
                  </g>
                )
              })
            })()}

            {item.beams.map(beam => (
              <polygon key={beam.key} points={beam.points} fill="#111827" />
            ))}

            {item.tuplets.filter(t => t.to > t.from).map((t, i) => {
              const group = notes.slice(t.from, t.to + 1)
              const up = group[0].stemUp
              const fs = 17 * 0.65 * STAFF_K
              const u = Math.max(3, 17 * 0.25) * STAFF_K
              const at = t.label === 3 ? u - 3 * STAFF_K : u
              const cx = (group[0].x + group[group.length - 1].x) / 2 + (up ? STEM_DX : -STEM_DX)
              const cy = up
                ? Math.min(baseline - LINE_GAP * 4, ...group.map(n => n.tipY)) - at - fs / 2
                : Math.max(baseline, ...group.map(n => n.tipY)) + at + fs / 2
              return (
                <text key={`tuplet-${i}`} className="staff-tuplet-label" x={cx} y={cy}
                  textAnchor="middle" dominantBaseline="central">{t.label}</text>
              )
            })}

            {item.octaves.map((run, i) => {
              const a = notes[run.from]
              const up = run.type === 'up'
              const y = up ? baseline - 52 : baseline + 26

              const endX = measure.x + measure.width
              const octaveSelected = selectedId === a.note.id
              return (
                <g key={`octave-${i}`} className={`staff-octave${octaveSelected ? ' selected' : ''}`}>
                  <path className="staff-octave-line" d={`M ${a.x + 9} ${y} L ${endX} ${y}`} />

                  <path className="staff-octave-line" d={`M ${endX} ${y} L ${endX} ${up ? y + 5 : y - 5}`} />
                  <text className="staff-octave-label" x={a.x} y={y} textAnchor="middle" dominantBaseline="central">{run.size === 15 ? '15' : '8'}</text>

                  <rect className="staff-octave-hit" x={a.x - 14} y={y - 12} width={Math.max(28, endX - a.x + 28)} height={24}
                    fill="transparent" role="button" aria-label="选择八度线"
                    onClick={event => { event.stopPropagation(); onSelect(a.note, event.shiftKey) }} />
                  {octaveSelected && onOctaveDelete && (
                    <g className="staff-octave-delete" onClick={event => { event.stopPropagation(); onOctaveDelete(a.note.id) }}>
                      <rect x={a.x + 12} y={y - 28} width={16} height={16} rx={4} />
                      <path d={`M${a.x + 16} ${y - 24} L${a.x + 24} ${y - 16} M${a.x + 24} ${y - 24} L${a.x + 16} ${y - 16}`} />
                    </g>
                  )}
                </g>
              )
            })}

            {!hideBarlines && (() => {
              const style = measure.barline?.style
              const left = Math.max(measure.x, item.innerLeft - 21)
              const right = measure.x + measure.width
              const start = style === 'repeat-left' || style === 'repeat-both'
              const end = style === 'repeat-right' || style === 'repeat-both'
              const final = style === 'final' || style === 'light-heavy'
              const stroke = (x: number, thick = false) => <line className="barline"
                x1={x} x2={x} y1={baseline - 4 * LINE_GAP} y2={baseline}
                style={{ strokeWidth: thick ? 3.5 : 1.2 }} strokeDasharray={style === 'dashed' ? '4 3' : undefined} />
              const dots = (x: number) => [1.5, 2.5].map(n =>
                <circle key={n} className="staff-repeat-dot" cx={x} cy={baseline - n * LINE_GAP} r={1.5} />)
              return <>
                {start && <g>{stroke(left, true)}{stroke(left + 4)}{dots(left + 8)}</g>}
                {(end || final || style === 'double') && stroke(right - 4)}
                {stroke(right, end || final)}
                {end && <g>{dots(right - 8)}</g>}
              </>
            })()}

            {measure.pedal && (() => {
              const anchor = notes.find(item => item.start === 0 && item.note.kind !== 'rest')
                || notes.find(item => item.start === 0) || notes[0]
              const px = anchor ? anchor.x : item.innerLeft + 14
              const lowest = notes.reduce((low, it) => {
                if (it.note.kind === 'rest') return low
                const head = Math.max(...it.ys) + 5
                return Math.max(low, it.stemUp ? head : Math.max(head, it.tipY))
              }, baseline)
              const centerY = Math.max(baseline + pedalStaffOffset + 46.7, lowest + 15)
              return <text className="staff-pedal" x={px} y={centerY} textAnchor="middle" dominantBaseline="central">{'Ped.'}</text>
            })()}

            {measure.repeatTerms.length > 0 && (
              <g className="staff-repeat-terms">
                {measure.repeatTerms.map((term, i) => {
                  const termY = baseline + 34 + i * 14
                  const termW = Math.max(26, term.label.length * 6.5 + 10)
                  const selected = !!termSelection && termSelection.measureId === measure.id && termSelection.kind === term.kind
                  return (
                    <g key={`${term.kind}-${i}`} className={`staff-repeat-term${selected ? ' selected' : ''}`}
                      style={{ cursor: onRepeatTermSelect ? 'pointer' : undefined }}
                      onClick={onRepeatTermSelect ? event => { event.stopPropagation(); onRepeatTermSelect(measure.id, term.kind) } : undefined}>

                      {selected && <rect className="staff-repeat-term-box" x={measure.x + 1} y={termY - 12} width={termW} height={16} rx={2} />}
                      <text className="measure-repeat-term" x={measure.x + 4} y={termY}>{term.label}</text>

                      <rect className="staff-repeat-term-hit" x={measure.x + 2} y={termY - 12} width={termW} height={17} />
                      {selected && onRepeatTermDelete && (
                        <g className="staff-repeat-term-delete" onClick={event => { event.stopPropagation(); onRepeatTermDelete(measure.id, term.kind) }}>
                          <rect x={measure.x - 5} y={termY - 34} width={16} height={16} rx={4} />
                          <path d={`M${measure.x - 1} ${termY - 30} L${measure.x + 7} ${termY - 22} M${measure.x + 7} ${termY - 30} L${measure.x - 1} ${termY - 22}`} />
                        </g>
                      )}
                    </g>
                  )
                })}
              </g>
            )}
          </g>
        )
      })}

      <g className="staff-connections">
        {ties.map(tie => <path key={tie.key} className="note-tie" d={tie.d} />)}
        {slurs.map(slur => <path key={slur.key} className="note-slur" d={slur.d} />)}
      </g>

      {headerMenu && createPortal(
        <div className="staff-popover-layer">
          <div className="staff-popover-backdrop" onClick={() => setHeaderMenu(null)} />
          {headerMenu.kind === 'clef' ? (
            <div className="staff-clef-popover" style={{ left: headerMenu.left, top: headerMenu.top }}>
              {CLEF_CHOICES.map(choice => (
                <button key={choice.label} type="button" title={choice.label}
                  className={`staff-clef-option${clefKey(headerMenu.clef) === clefKey(choice.clef) ? ' active' : ''}`}
                  onClick={() => { onClefChange?.(headerMenu.measureId, choice.clef); setHeaderMenu(null) }}>
                  <span className="staff-clef-option-glyph">{CLEF_GLYPH[choice.clef.sign] || CLEF_GLYPH.G}</span>
                  {!!choice.clef.clefOctaveChange && (
                    <i className={`staff-clef-option-8 ${choice.clef.clefOctaveChange > 0 ? 'up' : 'down'}`}>8</i>
                  )}
                </button>
              ))}
              <button type="button" className="staff-popover-remove"
                onClick={() => {

                  onClefChange?.(headerMenu.measureId, { sign: 'none', line: 2 })
                  setHeaderMenu(null)
                }}>移除谱号</button>
            </div>
          ) : headerMenu.kind === 'time' ? (
            <div className="staff-time-popover" style={{ left: headerMenu.left, top: headerMenu.top }}>
              <div className="staff-popover-title">拍号</div>
              <div className="staff-time-grid">
                {TIME_CHOICES.map(([menuBeats, menuBeatType]) => (
                  <button key={`${menuBeats}/${menuBeatType}`} type="button" title={`${menuBeats}/${menuBeatType}`}
                    className={`staff-time-cell${!headerMenu.isFree && headerMenu.beats === menuBeats && headerMenu.beatType === menuBeatType ? ' active' : ''}`}
                    onClick={() => {
                      onTimeChange?.(headerMenu.measureId, menuBeats, menuBeatType)

                      if (headerMenu.isFree) onFreeTimeChange?.(headerMenu.measureId, false)
                      setHeaderMenu(null)
                    }}>
                    <span>{menuBeats}</span><span>{menuBeatType}</span>
                  </button>
                ))}

                <button type="button" className={`staff-time-cell staff-time-free${headerMenu.isFree ? ' active' : ''}`} title="自由拍"
                  onClick={() => {
                    onFreeTimeChange?.(headerMenu.measureId, true)
                    setHeaderMenu(null)
                  }}>
                  <i className="staff-time-free-icon" aria-hidden="true">{'散'}</i>
                </button>
              </div>
            </div>
          ) : (
            <div className="staff-key-popover" style={{ left: headerMenu.left, top: headerMenu.top }}>
              {STAFF_KEY_CHOICES.map(fifths => (
                <button key={fifths} type="button"
                  className={`staff-key-option${headerMenu.keyFifths === fifths ? ' active' : ''}`}
                  onClick={() => { onKeyChange?.(headerMenu.measureId, fifths, keySyncAll); setHeaderMenu(null) }}>
                  <i className="key-sig-icon" aria-hidden="true">{keySigGlyph(fifths)}</i>
                </button>
              ))}

              <button type="button" className="staff-popover-remove staff-key-remove"
                disabled={headerMenu.keyOwn === null || headerMenu.keyOwn === undefined}
                title={headerMenu.keyOwn === null || headerMenu.keyOwn === undefined
                  ? '本小节没有独立调号' : '移除本小节调号，沿用之前的调号'}
                onClick={() => { onKeyChange?.(headerMenu.measureId, null, keySyncAll); setHeaderMenu(null) }}>
                移除调号
              </button>
              <label className="staff-key-sync">
                <span className={`staff-key-switch${keySyncAll ? ' on' : ''}`}
                  onClick={() => setKeySyncAll(value => !value)}><i /></span>
                为所有声部更改调号
              </label>
            </div>
          )}
        </div>,
        document.body,
      )}
    </g>
  )
}
