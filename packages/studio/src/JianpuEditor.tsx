import { pitchedOrnaments, scoreTools } from './scoreTools.js'
import RibbonScroll from './RibbonScroll.js'
import StudioIcon from './StudioIcon.js'
import { ACCIDENTAL_GLYPHS } from './accidentals.js'
import { tabMarkWidth } from './headSpacing.js'
import { rangedHairpins, type SlideEnd } from './markEndpoints.js'
import { lyricStart, lyricStep, lyricEnd, lyricWidth } from '@voxsplit/score-react/layout'
import {LyricText} from '@voxsplit/score-react/layout'
import ConnectingMark from './ConnectingMark.js'
import MeasureEnding from './MeasureEnding.js'
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ChangeEvent, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent, type Ref } from 'react'
import VirtualKeyboard from './VirtualKeyboard.js'
import PopupPanel from './PopupPanel.js'
import MidiInput from './MidiInput.js'
import ChordPanel from './ChordPanel.js'
import { chordTextOf, sheetChordHeight } from './chordData.js'
import RhythmPanel from './RhythmPanel.js'
import SharePanel from './SharePanel.js'
import { loadCustomRhythms, saveCustomRhythms, type RhythmTemplate } from './rhythmTemplates.js'
import { midiToStepAlterOctave } from './midiUtils.js'
import { degreeToStep, resolveKey, type KeyboardConfig } from './KeyboardInput.js'
import { loadKeyboardConfig } from './keyboardStore.js'
import ShortcutPanel from './ShortcutPanel.js'
import KeyCheatPanel from './KeyCheatPanel.js'
import StudioShortcutDialog from './StudioShortcutDialog.js'
import AdvancedPanel from './AdvancedPanel.js'
import Fretboard from './Fretboard.js'
import { decodeAudioFile, formatTime } from './audioDecode.js'
import { midiFileToXml, mxlFileToXml } from './midiImport.js'
import {newScoreXml} from '@voxsplit/score-core'
import {
  detectCompatibility, durationBeats, heldBeats, exportMidi, exportPdf, exportPng,
  exportAudioWav, exportPart, exportPrint,
  FeatureConfig, History, KEY_BY_FIFTHS, ScoreDocument, tempoDisplayBpm, tempoSymbolOf,
  type CompatReport, type ClefInfo, type DynamicScoreState, type EditorMeasure, type EditorNote, type EditorPart, type FeatureMap, type NotationType, type NoteType,
} from './bridge.js'
import StaffScore from './StaffScore.js'
import { STAFF_KEY_CHOICES, beatLayout, keySigGlyph } from './staffGeometry.js'
import { STAFF_HALF, graceAfterWidth, graceLeadWidth, stepOf } from './staffGeometry.js'
import TabScore from './TabScore.js'
import MelodyLayer from './MelodyLayer.js'
import ChordScore from './ChordScore.js'
import PercussionPads from './PercussionPads.js'
import { PERCUSSION_PADS, percussionKindOf, percussionPlacement } from './percussion.js'
import { INSTRUMENTS } from './instruments.js'
import { tabMarkLift, TAB_HEADER_WIDTH, TAB_LINE_GAP, TAB_ROW_STEP, TAB_FRAME_LIFT, MELODY_LYRIC_STEP, MELODY_LYRIC_TOP, MELODY_LYRIC_H, melodyLyricBlockHeight, connectionArcPath, connectionInkTop } from './tabGeometry.js'
import { measureRowGrowth, STUDIO_ROW_GAP, type RowGapPlaced } from '@voxsplit/score-react/layout'
import { CHORD_FINGERINGS } from './chordData.js'
import { chordShape } from './chordDiagram.js'
import { Playback } from './playback.js'
import { buildPlaybackSequence } from './playbackSequence.js'
import PreviewToolbar, { type PreviewAbRange, type PreviewRepeatMode } from './PreviewToolbar.js'
import { playNote } from './audio.js'
import { MARK_GROUPS, MARK_BY_ID, type MarkSlot } from './markCatalog.js'
import type { MarkArt } from './markArt.js'
import MarkArtIcon from './MarkArtIcon.js'

type MixedRowRole = 'main' | 'compare'
type MixedRowPlan = { key: string; part: EditorPart; notation: 'jianpu' | 'staff'; role: MixedRowRole; groupBrace: boolean }
type PlacedRowMeta = { key: string; partId: string; notation: 'jianpu' | 'staff'; role: MixedRowRole }
type Placed = EditorMeasure & { x: number; y: number; width: number; beatWidth: number; unitX: number; beatGap: number; chordLift?: number; annTop?: number; row?: PlacedRowMeta; leadX?: number; free?: boolean; freeFontSize?: number; freeColor?: string; splitChild?: boolean; line?: number }

const JIANPU_BRACKET = {
  thickW: 4.04,
  thinW: 1.35,
  gap: 7.76,
  padTop: 3.56,
  padBottom: 3.58,
  heightAboveInk: 7.76,
  heightBelowBase: 7.13,
  inkHeight: 10.95,
}
function jianpuBracketPaths(x: number, lineTop: number, lineBottom: number): { top: string; bottom: string } {
  const t = (dx: number, dy: number) => `${x + dx} ${lineTop + dy}`
  const b = (dx: number, dy: number) => `${x + dx} ${lineBottom + dy}`
  return {
    top: `M ${t(0, 0.014)} L ${t(0, 1.446)} C ${t(5.161, 1.062)} ${t(8.978, -0.288)} ${t(12.247, -3.563)} L ${t(11.372, -3.563)} C ${t(8.518, -1.235)} ${t(4.018, -0.315)} ${t(0, 0.014)} Z`,
    bottom: `M ${b(0, 0.007)} L ${b(0, -1.425)} C ${b(5.161, -1.041)} ${b(8.978, 0.309)} ${b(12.247, 3.583)} L ${b(11.372, 3.583)} C ${b(8.518, 1.256)} ${b(4.018, 0.335)} ${b(0, 0.007)} Z`,
  }
}

type InputMode = 'guitar' | 'piano' | 'keyboard' | 'midi' | 'off'

const SECTION_COLORS = ['transparent', '#dddfe2', '#ffba70', '#ffde68', '#80d8ab', '#69cfd1', '#85b8ff', '#b491ed', '#ee8fb3']
const CHORD_BOX_PAD = 6
const CHORD_BOX_MIN_W = 28.5
const chordTextWidthCache = new Map<string, number>()
let chordMeasureCtx: CanvasRenderingContext2D | null | undefined
function chordBoxWidthOf(symbol: string, fontSize: number): number {
  const key = `${fontSize}:${symbol}`
  const cached = chordTextWidthCache.get(key)
  if (cached !== undefined) return Math.max(CHORD_BOX_MIN_W, cached + CHORD_BOX_PAD)
  if (chordMeasureCtx === undefined) {
    chordMeasureCtx = typeof document === 'undefined' ? null : document.createElement('canvas').getContext('2d')
  }
  let width = 0
  if (chordMeasureCtx) {

    const chars = Array.from(symbol)
    chars.forEach((ch, i) => {
      if (ch === '♯' || ch === '♭') {
        chordMeasureCtx!.font = `400 ${fontSize * 0.72}px VoxScoreSymbols, 'Arial Narrow', Arial, sans-serif`
      } else if (i === chars.length - 1 && i > 0 && /\d/.test(ch) && chars[i - 1] !== '/' && !/[♯♭]/.test(chars[i - 1])) {
        chordMeasureCtx!.font = `400 ${fontSize * 0.9}px 'Arial Narrow', Arial, sans-serif`
      } else {
        chordMeasureCtx!.font = `400 ${fontSize}px 'Arial Narrow', Arial, sans-serif`
      }
      width += chordMeasureCtx!.measureText(ch).width
    })
  }

  if (!width) width = Array.from(symbol).length * fontSize * 0.62

  const fontReady = typeof document !== 'undefined' && !!document.fonts
    && [...document.fonts].some(f => f.family.replace(/["']/g, '').toLowerCase().includes('s-roboto-condensed') && f.status === 'loaded')
  if (fontReady) chordTextWidthCache.set(key, width)
  return Math.max(CHORD_BOX_MIN_W, width + CHORD_BOX_PAD)
}

function renderChordLabel(symbol: string) {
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

const chordBoxHeightOf = (fontSize: number) => Math.max(21, Math.round(fontSize * 1.4))

const STUDIO_ANNOTATION_GAP = 6

const noteRatioBase = (note: EditorNote) => {
  const beats = durationBeats(note)
  return Math.min(4,Math.max(1,1.55*Math.sqrt(beats)))
}
const noteRatioOf = (note: EditorNote) => noteRatioBase(note) + (note.extraLines || 0) * 1.5

const heldBeatsOf = heldBeats
const layoutBeatsOf = heldBeats
const measureBeatsOf = (measure: EditorMeasure, fallbackBeats: number) => {
  const used = measure.notes.reduce((sum, n) => sum + layoutBeatsOf(n), 0)

  const nominal = measure.pickup ? Math.max(used, 1e-6) : (measure.timeChange?.beats || fallbackBeats || 4)
  return Math.max(nominal, used)
}

// Every sustained beat occupies a separate column in numbered notation.
const numberedUnits = (n: EditorNote) => !n.tuplet && n.kind !== 'rest' && (n.type === 'whole' || n.type === 'half')
  ? durationBeats(n) * 1.55 : noteRatioBase(n)
const numberedRatio = (n: EditorNote) => numberedUnits(n) + (n.extraLines || 0) * 1.5
const measureUnitsOf = (measure: EditorMeasure, fallbackBeats: number, ratio = noteRatioOf) => {
  const beats = measureBeatsOf(measure, fallbackBeats)
  const used = measure.notes.reduce((sum, n) => sum + layoutBeatsOf(n), 0)
  const noteUnits = measure.notes.reduce((sum, n) => sum + ratio(n), 0)
  const restBeats = measure.pickup ? 0 : Math.max(0, Math.ceil(beats - used - 1e-6))
  return noteUnits + restBeats * 1.5
}

const INITIAL_DYNAMIC: DynamicScoreState = {
  tracks: [], mode: 'scroll', cursorColor: '#ef4444', cursorWidth: 2, highlightMeasure: true,
  measureBackground: '', videoRatio: '16:9', watermark: '', watermarkFont: null, loopRange: null, step: 0,
}

const KEY_NAMES = ['Cb', 'Gb', 'Db', 'Ab', 'Eb', 'Bb', 'F', 'C', 'G', 'D', 'A', 'E', 'B', 'F#', 'C#']

const CLEF_OPTIONS: { value: string; label: string; clef: ClefInfo }[] = [
  { value: 'G2', label: '高音谱号 G', clef: { sign: 'G', line: 2 } },
  { value: 'G2+8', label: '高八度高音谱号', clef: { sign: 'G', line: 2, clefOctaveChange: 1 } },
  { value: 'G2-8', label: '低八度高音谱号', clef: { sign: 'G', line: 2, clefOctaveChange: -1 } },
  { value: 'C3', label: '中音谱号 C', clef: { sign: 'C', line: 3 } },
  { value: 'C4', label: '次中音谱号 C', clef: { sign: 'C', line: 4 } },
  { value: 'F4', label: '低音谱号 F', clef: { sign: 'F', line: 4 } },
]

function clefCode(clef: ClefInfo | null | undefined): string {
  if (!clef) return ''
  const base = `${clef.sign}${clef.line}`
  return clef.clefOctaveChange ? `${base}${clef.clefOctaveChange > 0 ? '+8' : '-8'}` : base
}

interface JianpuEditorProps {
  initialXml: string
  onClose: () => void
  onSave?: (xml: string) => void | Promise<void>
  onChange?: (xml: string) => void
  readOnly?: boolean
  onNew?: () => void
  onImport?: (xml: string) => void
  featureConfig?: FeatureMap
  entitlements?: string[]
  variant?: 'core' | 'studio'
  initialPartId?: string | null
  initialNotation?: NotationType
}

const TYPES: { value: NoteType; label: string }[] = [
  { value: 'whole', label: '全音符 4拍' },
  { value: 'half', label: '二分音符 2拍' },
  { value: 'quarter', label: '四分音符 1拍' },
  { value: 'eighth', label: '八分音符 0.5拍' },
  { value: '16th', label: '十六分音符 0.25拍' },
  { value: '32nd', label: '三十二分音符 0.125拍' },
  { value: '64th', label: '六十四分音符 0.0625拍' },
]

const DURATION_NUM: Record<string, string> = { whole: '1', half: '2', quarter: '4', eighth: '8', '16th': '16', '32nd': '32', '64th': '64' }

const REPEAT_ICONS: Record<string, string> = {
  '反复起点': 'Segno', '跳过': '⊕', '尾声入口': 'Coda', '从反复': 'D.S.', '从头反复': 'D.C.',
  '结束': 'Fine', '从头反复至 Fine': 'D.C. al Fine', '从头反复至尾声': 'D.C. al Segno e poi la Coda',
}

const TUPLET_RATIOS: [number, number][] = [[3, 2], [5, 4], [6, 4], [7, 4], [9, 8], [10, 8], [11, 8], [2, 3], [4, 3], [5, 6], [7, 6]]

const KEY_CHOICES: { name: string; fifths: number }[] = [
  { name: '♭G', fifths: -6 }, { name: '♭D', fifths: -5 }, { name: '♭A', fifths: -4 }, { name: '♭E', fifths: -3 },
  { name: '♭B', fifths: -2 }, { name: 'F', fifths: -1 }, { name: 'C', fifths: 0 },
  { name: 'G', fifths: 1 }, { name: 'D', fifths: 2 }, { name: 'A', fifths: 3 },
  { name: 'E', fifths: 4 }, { name: 'B', fifths: 5 }, { name: '♯F', fifths: 6 }, { name: '♯C', fifths: 7 },
]
const METER_CHOICES: [number, number][] = [
  [2, 2], [3, 2], [1, 4], [2, 4], [3, 4], [4, 4], [5, 4], [6, 4], [7, 4],
  [1, 8], [3, 8], [5, 8], [6, 8], [7, 8], [9, 8], [10, 8], [11, 8], [12, 8],
]

const CLEF_CHOICES: { label: string; glyph: string; clef: ClefInfo; octave?: 1 | -1 }[] = [
  { label: '高音谱号', glyph: '\uE050', clef: { sign: 'G', line: 2 } },
  { label: '高八度高音谱号', glyph: '\uE050', clef: { sign: 'G', line: 2, clefOctaveChange: 1 }, octave: 1 },
  { label: '低八度高音谱号', glyph: '\uE050', clef: { sign: 'G', line: 2, clefOctaveChange: -1 }, octave: -1 },
  { label: '中音谱号', glyph: '\uE05C', clef: { sign: 'C', line: 3 } },
  { label: '次中音谱号', glyph: '\uE05C', clef: { sign: 'C', line: 4 } },
  { label: '低音谱号', glyph: '\uE062', clef: { sign: 'F', line: 4 } },
]
const STUDIO_ICONS: Record<string, string> = {
  '♯ 半音': '♯', '♭ 半音': '♭', '还原号': '♮', '重升': '𝄪', '重降': '𝄫',
  '高八度点': 'ȯ', '低八度点': '̣', '附点': '·', '休止符': '𝄽',
  '同音连线': '⌒', '连音线': '⌢', '前倚音': 'ᵒ1', '后倚音': '1ᵒ',
  '虚线钢琴': '♩', '虚拟钢琴': '♩', 'MIDI': '♬', '输入试听': '▶',
  '1': '1', '2': '2', '3': '3', '4': '4', '5': '5', '6': '6', '7': '7',
  '颤音': 'tr', '顿音': '▼', '波音': '∿', '回音': '∽', '散拍': '≋',
  '符干↑': '↑', '符干↓': '↓', '房号1': '1.', '房号2': '2.',
  '+1': '+1', '+3': '+3', '+5': '+5', '+增时线': '―',
  '智能歌词': '文', '旋律': '♬', '多连音': '3', '转调': 'K⁺', '变拍': '4/4',
  '反复术语': '𝄋', '变速': '♩=', '×N': '×N', '和弦编辑器': 'C',
  '复制': '⧉', '粘贴': '⇧', '删除所选': '⌫', '批量颤音': 'tr', '批量顿音': '▼',
  '撤销': '↶', '重做': '↷', '+ 音符': '+', '- 删除': '−', '快捷键': '⌨',
}

const TOOL_ICON_GLYPHS = {
  tuplet: '③', tie: '⌒', motif: '↻', graceBefore: 'ᵒ1', graceAfter: '1ᵒ',
  notex: '×', dot: '·', rest: '0', sustain: '—',
  sharp: '♯', flat: '♭', natural: '♮', doubleSharp: '𝄪', doubleFlat: '𝄫',
  keyChange: '1=C', keyDown: '−', keyUp: '+', keyDown8: '8↓', keyUp8: '8↑',
  barLine: '│', barLoopStart: '𝄆', barPart: '‖', barLoopEnd: '𝄇', barStop: '▏',

  barDashed: '┊',
  barBeat: '4/4', barBpm: '♩', repeatHouse: '1.', loopX2: '×2',
  repeat1: '%', repeat2: '‰', skip: '⇥', repeatTerm: 'D.C.',
  addBar: '＋', deleteBar: '−', nextLine: '↵', prevLine: '↑', resetLine: '↺',
  lyricAdd: '文', markIcon: '✓',

  staffBeamOff: '╱', staffBeamDir: '↕', clef: '𝄞', keySig: '♯', voices: 'ⅠⅡ',

  octave8va: '8va', octave8vb: '8vb',

  restStaff: '\ue4e5',

  noteWhole: '1', noteHalf: '½', noteQuarter: '¼', noteEighth: '⅛',
  note16th: '16', note32nd: '32', note64th: '64',

  showFret: '12',
}

const TUPLET_BRACKET_LEFT = 'M0 10 V7 H7'
const TUPLET_BRACKET_RIGHT = 'M12.5 7 H19.5 V10'
const TUPLET_BRACKET_W = 19.52
const TUPLET_BRACKET_LABEL_X = 9.76
const TUPLET_BRACKET_LABEL_Y = 7.2514

const TUPLET_TONE_BASELINE_DY = 71.707
const TUPLET_BRACKET_NODE_DY = 44.5818
const TUPLET_VERTICAL_SCALE = 1.294

const GRACE_TAIL_BEFORE = 'M3 15 Q3 19 8 19'
const GRACE_TAIL_AFTER = 'M2 15 Q2 19 -3 19'

const MOTIF_WARNING = '音型重复需要本小节内前一拍和当前拍均为完整、等长的音型'
let warningIdSeq = 0

const panelOrder: Record<string, string[]> = {
  erhu: 'eh1 eh2 eh3 eh5 eh25 eh6 eh7 eh8 eh9 eh10 eh11 eh12 eh13 eh14 eh15 eh16 eh17 eh18 eh19 eh20 eh21 eh22 eh24 ehSlide'.split(' '),
  pipa: 'pp1 pp2 pp3 pp4 pp5 pp6 pp7 pp8 pp9 pp10 pp11 pp12 pp13 pp14 pp15 pp16 pp17 pp18 pp19 pp20 pp21 pp22 pp23 pp29 pp25 pp26 pp27 pp28 pp24 pp30 pp31 pp32 pp33 pp34 pp35 pp36 pp37 pp38 pp39 pp40 pp41 pp42 pp43 pp44 pp45 pp46 pp47 pp48 pp49 pp50 pp51 ppBend'.split(' '),
  zhudi: Array.from({ length: 14 }, (_, i) => 'zhd' + (i + 1)),
  electric: 'gt19 gt20 gt1 gt29 gt26 gt8 gt9 gt5 gt11 gt12 gt13 gt14 gt15 gt16 gt23 gt24 gt27 gt6 gt7 gt28 gt17 gt18 gt30 gt31 gt32 gt33 gt25 gt22'.split(' '),
}
const MARK_ITEMS = MARK_GROUPS.flatMap(group => group.items)
const ORNAMENT_GLYPHS: Record<string, string> = Object.fromEntries(
  MARK_ITEMS.filter(item => item.glyph).map(item => [item.id, item.glyph as string]),
)
const ORNAMENT_TEXTS: Record<string, string> = Object.fromEntries(
  MARK_ITEMS.filter(item => item.text).map(item => [item.id, item.text as string]),
)

const ARTICULATION_IDS = new Set(MARK_ITEMS.filter(item => item.arc).map(item => item.id))



const MARK_RULE: Record<string, { group: string; slot: MarkSlot; type: number }> = Object.fromEntries(
  MARK_GROUPS.flatMap(group => group.items.map(item => [item.id, { group: group.key, slot: item.slot, type: item.type }])),
)

type OrnamentSlot = MarkSlot
const ORNAMENT_SLOT: Record<string, OrnamentSlot> = {

  ...Object.fromEntries(MARK_ITEMS.map(item => [item.id, item.slot === 'bottomLeft' ? 'left' : item.slot])),

  arpeggio: 'left', lparen: 'left', rparen: 'right', breath: 'topRight',

  gz20: 'left', gz17: 'right', eh5: 'rightFar', eh22: 'topRight',
  gz26: 'rightFar', gz27: 'leftFar',
  gz21: 'leftFar', gz29: 'leftFar', gz30: 'leftFar',
  gz31: 'topLeft',

  eh13: 'leftFar', eh14: 'leftFar', eh15: 'leftFar', eh16: 'leftFar',

  pp24: 'left', pp30: 'left',

  zhd5: 'leftFar', zhd6: 'leftFar', zhd7: 'leftFar', zhd8: 'leftFar', zhd9: 'leftFar',
}

const ORNAMENT_START_ANCHOR = new Set(['dy13', 'dy14', 'accelerando', 'a_tempo', 'gt5', 'gt9', 'zhd13', 'zhd14'])
const ORNAMENT_LEFT_ANCHOR = new Set([...ORNAMENT_START_ANCHOR, ...MARK_ITEMS.filter(item => item.align === 'left').map(item => item.id)])

const ORNAMENT_END_ANCHOR = new Set(['zhd5', 'zhd6', 'zhd7', 'zhd8', 'zhd9'])

const ORNAMENT_STACK_STEP = 21
function padSymbolFor(percussionKind: ReturnType<typeof percussionKindOf>, note: EditorNote) {
  return percussionKind === 'luogu-ensemble' ? 'X'
    : percussionKind && PERCUSSION_PADS[percussionKind].find(p => p.step === note.step && p.alter === note.alter && p.octave === note.octave)?.symbol
}

function lowerMarkOffset(rows: number, lowDots: number, lowDotBase: number, underlines: number, size: number) {
  const lyricEdge = rows ? lyricEnd(size, rows) + 14 : 0
  const inkEdge = lowDots ? lowDotBase + (lowDots - 1) * 5.3 + 2 : underlines ? 5 + (underlines - 1) * 3.4 : 0
  return Math.max(18, lyricEdge, inkEdge + 13)
}
const SLIDE_MARKS = new Set(['gzSlide', 'ehSlide', 'ppBend'])
const HAIRPIN_MARKS = new Set(['dy11', 'dy12'])
const raisedSlides = new Set(['gz26', 'gz27', 'eh13', 'eh14', 'zhd6', 'zhd7'])
const raisedWaves = new Set(['eh15', 'eh16'])
const ORNAMENT_LABELS: Record<string, string> = Object.fromEntries(MARK_ITEMS.map(item => [item.id, item.label]))
const REPEAT_TERMS: { kind: 'segno' | 'skip' | 'coda' | 'ds' | 'dc' | 'fine' | 'ds-fine' | 'ds-coda' | 'dc-fine' | 'dc-coda'; label: string }[] = [
  { kind: 'segno', label: '反复起点' }, { kind: 'skip', label: '跳过' }, { kind: 'coda', label: '尾声入口' },
  { kind: 'ds', label: '从反复' }, { kind: 'dc', label: '从头反复' }, { kind: 'fine', label: '结束' },
  { kind: 'dc-fine', label: '从头反复至 Fine' }, { kind: 'dc-coda', label: '从头反复至尾声' },
]

const VOICE_LAYERS = [
  { voice: 1, label: '第一层', color: '#1565ef' },
  { voice: 2, label: '第二层', color: '#d57916' },
  { voice: 3, label: '第三层', color: '#16866b' },
  { voice: 4, label: '第四层', color: '#a34488' },
] as const

function downloadXml(xml: string, filename: string) {
  const url = URL.createObjectURL(new Blob([xml], { type: 'application/xml' }))
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  URL.revokeObjectURL(url)
}

function fitOrnamentSelectBox(el: SVGRectElement | null) {
  if (!el) return
  const text = el.parentElement?.querySelector('text.note-ornament') as SVGTextElement | null
  if (!text) return
  const box = text.getBBox()
  if (!box.width || !box.height) return
  el.setAttribute('x', String(box.x - 2))
  el.setAttribute('y', String(box.y - 2))
  el.setAttribute('width', String(box.width + 4))
  el.setAttribute('height', String(box.height + 4))
}

function spreadOrnaments(svg: SVGSVGElement) {
  const wraps = Array.from(svg.querySelectorAll<SVGGElement>('g.note-ornament-wrap'))
  for (const wrap of wraps) wrap.style.transform = ''
  const lanes = new Map<number, { wrap: SVGGElement; x: number; w: number }[]>()
  for (const wrap of wraps) {
    const text = wrap.querySelector<SVGTextElement>('text.note-ornament')
    if (!text) continue
    const box = text.getBBox()
    if (!box.width) continue
    const key = Math.round(box.y / 8)
    const lane = lanes.get(key) || []
    lane.push({ wrap, x: box.x, w: box.width })
    lanes.set(key, lane)
  }
  for (const lane of lanes.values()) {
    lane.sort((a, b) => a.x - b.x)
    let right = Number.NEGATIVE_INFINITY
    for (const item of lane) {
      if (right === Number.NEGATIVE_INFINITY) { right = item.x + item.w; continue }

      const overlap = right - item.x
      const shift = overlap > 0.05 ? Math.ceil((overlap + 2) * 10) / 10 : 0
      if (shift) item.wrap.style.transform = `translateX(${shift.toFixed(1)}px)`

      right = Math.max(right, item.x + shift + item.w)
    }
  }
}

const NO_SELECTION_ACTIONS = new Set(['score.import', 'edit.undo', 'score.export.musicxml', 'score.export.midi', 'score.export.pdf', 'style.custom'])

function LyricField({ value, placeholder, disabled, title, className, onChangeDone, onEscape, inputRef }: {
  value: string
  placeholder: string
  disabled?: boolean
  title?: string
  className?: string
  onChangeDone: (text: string) => void
  onEscape?: () => void
  inputRef?: Ref<HTMLInputElement>
}) {

  const [draft, setDraft] = useState<{ base: string; text: string } | null>(null)
  const text = draft && draft.base === value ? draft.text : value
  return (
    <input
      ref={inputRef}
      className={className}
      value={text}
      disabled={disabled}
      placeholder={placeholder}
      title={title}
      onChange={event => setDraft({ base: value, text: event.target.value })}
      onBlur={() => {
        if (!draft || draft.text === draft.base) { setDraft(null); return }
        onChangeDone(draft.text)
        setDraft(null)
      }}
      onKeyDown={event => {
        if (event.key === 'Enter') { event.currentTarget.blur(); return }
        if (event.key === 'Escape') {
          setDraft(null)
          onEscape?.()
        }
      }}
    />
  )
}

export default function JianpuEditor({ initialXml, onClose, onSave, onChange, readOnly = false, onNew, onImport, featureConfig, entitlements = [], variant = 'core', initialPartId = 'all', initialNotation }: JianpuEditorProps) {
  const studio = variant === 'studio'
  const [document, setDocument] = useState<ScoreDocument>(() => ScoreDocument.fromXML(initialXml))
  const [approvedImage, setApprovedImage] = useState<{owner: ScoreDocument; url: string} | null>(null)
  const watermarkUrl = document.score.style.watermarkImage || ''
  const embeddedWatermark = /^data:image\/(?:png|jpeg|webp|gif);base64,[a-z0-9+/=]+$/i.test(watermarkUrl)
  const showWatermark = embeddedWatermark || (approvedImage?.owner === document && approvedImage.url === watermarkUrl)


  const [, setFontReadyTick] = useState(0)
  useEffect(() => {
    if (typeof window === 'undefined' || !window.document.fonts) return
    let alive = true
    const fonts = window.document.fonts
    const refresh = () => {
      chordTextWidthCache.clear()
      if (alive) setFontReadyTick(v => v + 1)
    }
    Promise.all([
      fonts.load("400 16px 'Arial Narrow'"),
      ...(document.partsList().some(p => p.notation === 'staff') ? [fonts.load('400 16px VoxScoreSymbols')] : []),
    ]).then(refresh).catch(() => {})
    fonts.ready.then(refresh).catch(() => {})
    fonts.addEventListener('loadingdone', refresh)
    return () => { alive = false; fonts.removeEventListener('loadingdone', refresh) }
  }, [])
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [selectedIds, setSelectedIds] = useState<string[]>([])

  const [selectedDash, setSelectedDash] = useState<{ noteId: string; index: number } | null>(null)
  const [multiSelect, setMultiSelect] = useState(false)
  const clearMultiSelect = () => {
    setMultiSelect(false)
    setSelectedIds([])
  }
  const [clipboard, setClipboard] = useState<EditorNote[]>([])
  const [status, setStatus] = useState('')

  const [warning, setWarning] = useState<{ message: string; id: number } | null>(null)
  useEffect(() => {
    if (!warning) return
    const timer = window.setTimeout(() => setWarning(null), 3200)
    return () => window.clearTimeout(timer)
  }, [warning])
  const [verification, setVerification] = useState('')

  const [ornamentMenu, setOrnamentMenu] = useState<{ noteId: string; index: number; x: number; y: number } | null>(null)
  useEffect(() => {
    if (!ornamentMenu) return
    const close = () => setOrnamentMenu(null)
    window.addEventListener('pointerdown', close)
    return () => window.removeEventListener('pointerdown', close)
  }, [ornamentMenu])
  const [exportedXml, setExportedXml] = useState('')
  const [history] = useState(() => new History())
  const [version, setVersion] = useState(0)
  const changeCallback = useRef(onChange)
  changeCallback.current = onChange
  const initialDocument = useRef(document)
  useEffect(() => {
    if (!readOnly && (version > 0 || initialDocument.current !== document)) changeCallback.current?.(document.toXML())
  }, [version, document, readOnly])
  const [features] = useState(() => new FeatureConfig(featureConfig))
  const [compat] = useState<CompatReport>(() => detectCompatibility())
  const [activePartId, setActivePartId] = useState<string | null>(initialPartId)
  const [toolTab, setToolTab] = useState<'basic' | 'notation' | 'chord' | 'edit' | 'measure' | 'text' | 'extra' | 'mark' | 'color'>('basic')

  const [markGroup, setMarkGroup] = useState('common')

  const markItemsRef = useRef<HTMLDivElement | null>(null)
  const [markGrid, setMarkGrid] = useState({ cols: 0, rows: 1 })
  const coreTabs = [
    ['basic', '常用'], ['notation', '记谱'], ['chord', '和弦 / 吉他'], ['edit', '编辑'],
  ] as const
  const [renderNotation, setRenderNotation] = useState<NotationType>(() => initialNotation ?? document.partsList()[0]?.notation ?? "jianpu")
  const [convertTarget, setConvertTarget] = useState<'jianpu' | 'functional' | 'chord' | 'guitar-finger' | 'guitar-song'>('jianpu')
  const tools = scoreTools(document.score, renderNotation)
  const { chord: chordScore, percussion: percussionKind, melody: extraAllowed } = tools
  const unpitched = !!percussionKind && percussionKind !== 'handpan'

  const studioTabs = (chordScore
    ? [['chord', '和弦'], ['measure', '小节'], ['basic', '音符'], ['extra', '旋律'], ['text', '文本'], ['color', '着色']] as const
    : [['basic', '音符'], ['measure', '小节'], ['chord', '和弦'], ['text', '文本'], ['extra', '拓展'], ['mark', '记号']] as const
  ).filter(([key]) => !(key === 'extra' && !extraAllowed))
  useEffect(() => {
    setToolTab(chordScore ? 'chord' : 'basic')
    setShowChordPanel(false)
    setShowRhythmPanel(false)
  }, [document, document.score.scoreType, renderNotation, chordScore])

  const effectiveToolTab = !studio && !['basic', 'notation', 'chord', 'edit'].includes(toolTab)
    ? 'basic'
    : (renderNotation === 'staff' && toolTab === 'extra' && !extraAllowed) ? 'basic' : toolTab
  const [folded,setFolded] = useState(false)
  const ribbon = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {ribbon.current?.scrollTo({left:0,top:0,behavior:'instant'})},[effectiveToolTab])
  const [playing, setPlaying] = useState(false)
  const playCursorRef = useRef<HTMLSpanElement | null>(null)

  const highlightChordBeat = (target: { measureId: string; slot: number } | null) => {
    const root = window.document
    root.querySelectorAll<SVGElement>('.chord-cell.beat-playing').forEach(el => el.classList.remove('beat-playing'))
    if (!target) return
    const cells = root.querySelectorAll<SVGElement>('.chord-cell')
    cells.forEach(el => {
      if (el.getAttribute('data-cell-measure') === target.measureId && Number(el.getAttribute('data-chord-beat')) === target.slot) {
        el.classList.add('beat-playing')
      }
    })
  }
  const highlightPlayingNotes = (noteIds: string[] | null) => {
    const root = window.document
    if (noteIds === null) highlightChordBeat(null)
    const active = new Set(noteIds || [])
    root.querySelectorAll<HTMLElement>('[data-note-id]').forEach(el => {
      const id = el.dataset.noteId || ''
      el.classList.toggle('playing', active.size > 0 && active.has(id))
    })
    const cursor = playCursorRef.current
    if (cursor) {
      const noteId = noteIds?.[0]
      if (noteId) {

        const part = document.partsList().find(p => p.measures.some(m => m.notes.some(n => n.id === noteId)))
        const measure = part ? part.measures.findIndex(m => m.notes.some(n => n.id === noteId)) + 1 : 0
        cursor.textContent = measure > 0 ? `♪ 正在播放：第 ${measure} 小节` : ''
      } else {
        cursor.textContent = ''
      }
    }
  }

  const scoreTempoBpm = () => document.measuresList()[0]?.tempoBpm ?? document.score.bpm ?? 100
  const [bpm, setBpm] = useState(scoreTempoBpm)
  const lastScoreTempoRef = useRef(scoreTempoBpm())
  useEffect(() => {
    const nextBpm = document.measuresList()[0]?.tempoBpm ?? document.score.bpm
    if (nextBpm && nextBpm > 0 && nextBpm !== lastScoreTempoRef.current) {
      lastScoreTempoRef.current = nextBpm
      setBpm(nextBpm)
    }
  }, [document, version])
  const [loop, setLoop] = useState(false)
  const [metronome, setMetronome] = useState(false)
  const [countIn, setCountIn] = useState(0)
  const [playTranspose, setPlayTranspose] = useState(0)
  const [startMeasure, setStartMeasure] = useState(1)
  const [playback] = useState(() => new Playback())
  const [dynamic, setDynamic] = useState<DynamicScoreState>(() => document.score.dynamic || INITIAL_DYNAMIC)

  const [inputMode, setInputMode] = useState<InputMode>(() => (studio ? 'piano' : 'off'))

  useEffect(() => {
    if (!studio) { setInputMode('off'); return }
    if (renderNotation === 'tab') setInputMode(mode => (mode === 'piano' ? 'guitar' : mode === 'off' ? 'guitar' : mode))
    else setInputMode(mode => (mode === 'guitar' || mode === 'off' ? 'piano' : mode))
  }, [studio, renderNotation])
  const [showChordPanel, setShowChordPanel] = useState(false)
  const [chordAnchor, setChordAnchor] = useState<{ x: number; y: number } | null>(null)
  const [showRhythmPanel, setShowRhythmPanel] = useState(false)
  const [showFretboard, setShowFretboard] = useState(false)

  const [fretMulti, setFretMulti] = useState(false)
  const [fretFollowChord, setFretFollowChord] = useState(false)
  const [fretStrum, setFretStrum] = useState(false)

  const lastInsertedRef = useRef<string | null>(null)
  const [showShare, setShowShare] = useState(false)
  const [quickInput, setQuickInput] = useState<{
    kind: string; label: string; value: string
    measureNumber?: number; sectionColor?: string; annotationId?: string
  } | null>(null)

  const partInActiveScope = (part: EditorPart): boolean => {
    if (!part.visible) return false
    if (activePartId === null || activePartId === 'all') return true
    if (part.id === activePartId || part.extensionParent === activePartId || part.splitParent === activePartId) return true
    const activePart = document.getPart(activePartId)
    return !!activePart && (activePart.extensionParent === part.id || activePart.splitParent === part.id)
  }

  const mixedPartRows = (): MixedRowPlan[] => {
    if (!studio || chordScore || percussionKind || renderNotation === 'tab') return []
    if (document.score.scoreType === 'chord') return []
    const visible = document.partsList().filter(part => part.visible && (
      activePartId === null || part.id === activePartId || activePartId === 'all' || part.extensionParent === activePartId
      || part.splitParent === activePartId))
    if (visible.some(part => part.melodyKind === 'extension')) return []
    const normal = visible.filter(part => part.melodyKind === 'normal' && !part.splitParent)
    if (!normal.length) return []
    if (normal.some(part => part.notation === 'tab')) return []
    const pairs = normal.map(part => {
      const main = (part.notation === 'staff' ? 'staff' : 'jianpu') as 'jianpu' | 'staff'
      const c = part.compareNotation
      const compare = c && c !== main && ((main === 'jianpu' && c === 'staff') || (main === 'staff' && c === 'jianpu'))
        ? (c as 'jianpu' | 'staff') : null
      return { part, main, compare }
    })
    const distinct = new Set(pairs.map(item => item.main)).size > 1
    const hasCompare = pairs.some(item => item.compare !== null)
    if (!distinct && !hasCompare) return []
    const rows: MixedRowPlan[] = []
    pairs.forEach(({ part, main, compare }) => {
      const keyOf = (notation: 'jianpu' | 'staff', role: MixedRowRole) => `${part.id}:${role}:${notation}`
      if (main === 'staff' && compare === 'jianpu') {
        rows.push({ key: keyOf('jianpu', 'compare'), part, notation: 'jianpu', role: 'compare', groupBrace: false })
        rows.push({ key: keyOf('staff', 'main'), part, notation: 'staff', role: 'main', groupBrace: false })
      } else if (main === 'jianpu' && compare === 'staff') {
        rows.push({ key: keyOf('jianpu', 'main'), part, notation: 'jianpu', role: 'main', groupBrace: false })
        rows.push({ key: keyOf('staff', 'compare'), part, notation: 'staff', role: 'compare', groupBrace: false })
      } else {
        rows.push({ key: keyOf(main, 'main'), part, notation: main, role: 'main', groupBrace: false })
      }
    })

    for (let i = 0; i < rows.length;) {
      const first = rows[i]
      const group = first.part.group
      if (first.notation === 'staff' && first.role === 'main' && group) {
        let j = i + 1
        while (j < rows.length && rows[j].notation === 'staff' && rows[j].role === 'main' && rows[j].part.group === group) j += 1
        const hasBrace = rows.slice(i, j).some(row => row.part.bracket === 'brace')
        if (j - i >= 2 && hasBrace) {
          for (let k = i; k < j; k += 1) rows[k] = { ...rows[k], groupBrace: true }
          i = j
          continue
        }
      }
      i += 1
    }
    return rows
  }

  const stackedJianpuParts = () => {
    if (mixedPartRows().length) return []
    const visible = document.partsList().filter(part => part.visible && (
      activePartId === null || part.id === activePartId || activePartId === 'all' || part.extensionParent === activePartId))
    const normal = visible.filter(part => part.melodyKind === 'normal' && !part.splitParent)
    return renderNotation === 'jianpu' && normal.length >= 2 && normal.every(part => part.notation === 'jianpu') ? normal : []
  }

  const stackedStaffParts = () => {
    if (renderNotation !== 'staff' || mixedPartRows().length) return []
    const visible = document.partsList().filter(part => part.visible && (
      activePartId === null || part.id === activePartId || activePartId === 'all' || part.extensionParent === activePartId))
    const staff = visible.filter(part => part.melodyKind === 'normal' && !part.splitParent && part.notation === 'staff' && part.group)
    if (staff.length < 2) return []
    const byGroup = new Map<string, typeof staff>()
    staff.forEach(part => {
      const list = byGroup.get(part.group) || []
      list.push(part)
      byGroup.set(part.group, list)
    })
    const order = (part: typeof staff[number]) => document.partsList().indexOf(part)
    for (const list of byGroup.values()) {
      if (list.length >= 2 && list.some(part => part.bracket === 'brace' || part.bracket === 'bracket')) {
        return [...list].sort((a, b) => (a.order - b.order) || (order(a) - order(b)))
      }
    }
    return []
  }
  const addLineBreakHere = () => {
    const id = currentMeasureId()
    const measure = document.measuresList().find(m => m.id === id)
    if (!measure) return
    if (document.score.style.lineOverrides.some(l => l.measureNumber === String(measure.number))) return
    handleStyle({ lineOverrides: [...document.score.style.lineOverrides, {
      measureNumber: String(measure.number), layout: 'follow', lyricMode: 'follow',
      measuresPerLine: 0, afterSpacing: 0, partSpacing: 0, indent: 0, pageBreak: false,
    }] })
    setStatus(`已在第 ${measure.number} 小节前换行`)
  }
  const moveMeasureUp = () => {
    const id = currentMeasureId()
    const measure = document.measuresList().find(m => m.id === id)
    if (!measure) return
    const own = document.score.style.lineOverrides.filter(l => l.measureNumber === String(measure.number))
    if (!own.length) {

      setStatus(`第 ${measure.number} 小节不在行首，没有可上移的换行`)
      return
    }
    const overrides = document.score.style.lineOverrides.filter(l => l.measureNumber !== String(measure.number))
    handleStyle({ lineOverrides: overrides })
    setStatus(`已将第 ${measure.number} 小节上移`)
  }

  const appendMeasures = (anchor: string, count: number) => {
    const ids: string[] = []
    let cursor = anchor
    for (let i = 0; i < count; i++) {
      const command = document.insertMeasure(cursor)
      run(command)
      cursor = command.resultId || cursor
      ids.push(cursor)
    }
    return ids
  }
  const addEmptyLine = () => {
    const parts = document.partsList()
    if (!parts.length) return

    const cursorPart = inputCursor
      ? parts.find(part => part.measures.some(measure => measure.id === inputCursor.measureId))
      : undefined
    let active = (activePartId && activePartId !== 'all' ? parts.find(part => part.id === activePartId) : undefined)
      || cursorPart
      || parts.find(part => part.notation === renderNotation && part.melodyKind === 'normal' && !part.splitParent)
      || parts[0]

    if (active.splitParent) active = parts.find(part => part.id === active.splitParent) || active
    if (active.melodyKind === 'free') active = parts.find(part => part.notation === renderNotation && part.melodyKind === 'normal' && !part.splitParent) || active

    const stacked = stackedJianpuParts()
    if (stacked.length >= 2 && stacked.some(part => part.id === active.id)) {
      const firstOfPart = new Map<string, string>()
      const commands: Parameters<History['execute']>[0][] = []
      run({
        label: '新增一行',
        execute: () => {
          commands.length = 0
          for (const part of stacked) {
            let anchor = part.measures[part.measures.length - 1]?.id
            for (let i = 0; i < 4; i++) {
              if (!anchor) break
              const command = document.insertMeasure(anchor)
              command.execute()
              commands.push(command)
              anchor = command.resultId || anchor
              if (i === 0 && command.resultId) firstOfPart.set(part.id, command.resultId)
            }
          }
        },
        undo: () => [...commands].reverse().forEach(command => command.undo()),
      })
      const first = firstOfPart.get(active.id)
      setSelectedId(null)
      clearMultiSelect()
      setInputCursor(first ? { measureId: first, slot: 0 } : null)
      setStatus('已新增一行（每个声部 4 个空小节）')
      return
    }

    const staffGrand = renderNotation === 'staff' ? stackedStaffParts() : []
    const grandTargets = staffGrand.length >= 2 && staffGrand.some(part => part.id === active.id) ? staffGrand : null

    const mixedTargets: EditorPart[] = []
    mixedPartRows().forEach(row => { if (!mixedTargets.includes(row.part)) mixedTargets.push(row.part) })
    if (active.melodyKind === 'extension') active = parts.find(part => part.id === active.extensionParent) || active
    const targets = mixedTargets.length ? mixedTargets
      : grandTargets || [active, ...parts.filter(part => part.melodyKind === 'extension' && part.extensionParent === active.id)]
    const firstOfPart = new Map<string, string>()
    const commands: Parameters<History['execute']>[0][] = []
    run({
      label: '新增一行',
      execute: () => {
        commands.length = 0
        for (const part of targets) {
          let anchor = part.measures[part.measures.length - 1]?.id
          for (let i = 0; i < 4; i++) {
            if (!anchor) break
            const command = document.insertMeasure(anchor)
            command.execute()
            commands.push(command)

            if (chordScore && command.resultId) {
              const meter = active.measures[active.measures.length - 1]?.timeChange || { beats: document.score.beats, beatType: document.score.beatType }
              const quarterSpan = meter.beats * (4 / meter.beatType)
              const restType: NoteType = Number.isInteger(quarterSpan) ? 'quarter' : 'eighth'
              const restCount = restType === 'quarter' ? Math.max(1, Math.round(quarterSpan)) : Math.max(1, Math.round(quarterSpan * 2))
              let afterId: string | undefined
              for (let b = 0; b < restCount; b++) {
                const rest = document.insertNote(command.resultId, afterId, { step: 'C', alter: 0, octave: 4, type: restType }, b === 0, 'rest', 1, null, false)
                rest.execute()
                commands.push(rest)
                afterId = rest.resultId
              }
            }
            anchor = command.resultId || anchor
            if (i === 0 && command.resultId) firstOfPart.set(part.id, command.resultId)
          }
        }
      },
      undo: () => [...commands].reverse().forEach(command => command.undo()),
    })
    const first = firstOfPart.get(active.id)
    setSelectedId(null)
    clearMultiSelect()
    setInputCursor(first ? { measureId: first, slot: 0 } : null)
    setStatus('已新增一行（4 个空小节）')
  }
  const resetLineHere = () => {
    const id = currentMeasureId()
    const measures = document.measuresList()
    const idx = measures.findIndex(m => m.id === id)
    if (idx < 0) return
    const overrides = document.score.style.lineOverrides
    const row = layout.find(item => item.id === id)?.line
    const inRow = new Set(row === undefined ? [String(measures[idx].number)]
      : layout.filter(item => item.line === row).map(item => String(item.number)))
    const removed = overrides.filter(o => inRow.has(o.measureNumber))
    if (!removed.length) {
      setStatus(`第 ${measures[idx].number} 小节所在行没有自定义设置，无需重置`)
      return
    }
    handleStyle({ lineOverrides: overrides.filter(o => !inRow.has(o.measureNumber)) })
    setStatus(`已重置第 ${measures[idx].number} 小节所在行设置（清掉 ${removed.length} 项）`)
  }
  const editSection = (measureNumber: number, anchor?: Element) => {
    const labels = document.score.annotations.filter(a => a.sectionColor !== undefined)
    const existing = labels.find(a => a.measureNumber === measureNumber)
    const used = new Set(labels.map(a => a.text))
    const next = Array.from('ABCDEFGHIJKLMNOPQRSTUVWXYZ').find(letter => !used.has(letter)) ?? String(labels.length + 1)
    const rect = anchor?.getBoundingClientRect()
    setPopupAnchor(rect ? { x: rect.left + rect.width / 2, y: rect.bottom + 8 } : null)
    setQuickInput({ kind: 'section', label: '段落', measureNumber, value: existing?.text ?? next,
      annotationId: existing?.id, sectionColor: existing?.sectionColor ?? SECTION_COLORS[2] })
  }
  const applyQuickInput = () => {
    if (!quickInput) return
    const value = quickInput.value.trim()
    if (quickInput.kind === 'section') {
      if (!value) { setStatus('请输入段落名'); return }
      const { annotationId, sectionColor, measureNumber } = quickInput
      run(annotationId
        ? document.updateAnnotation(annotationId, { text: value, sectionColor })
        : document.addAnnotation(value, 'section', measureNumber, 40, 30, sectionColor))
    } else if (quickInput.kind === 'annotation' || quickInput.kind === 'textpara') {
      if (!value) { setStatus('请输入文字'); return }
      const measure = document.measuresList().find(m => m.id === currentMeasureId())
      run(document.addAnnotation(value, quickInput.kind === 'textpara' ? 'section' : 'performance', Number(measure?.number || 0)))
      setStatus(`已添加${quickInput.kind === 'textpara' ? '文本段落' : '标注'}：${value}`)
    }
    setQuickInput(null)
  }
  const restCurrentMeasure = () => {
    const id = currentMeasureId()
    const measure = document.measuresList().find(m => m.id === id)
    if (!measure || !measure.notes.length) { setStatus('当前小节没有音符'); return }
    const notes = [...measure.notes]
    const first = notes[0]
    const commands: Parameters<History['execute']>[0][] = []
    if (first.kind !== 'rest') commands.push(document.toggleRest(first.id))
    commands.push(document.setDuration(first.id, 'whole', 0))
    notes.slice(1).forEach(n => commands.push(document.deleteNote(n.id)))

    run({
      label: '小节休止',
      execute: () => commands.forEach(command => command.execute()),
      undo: () => [...commands].reverse().forEach(command => command.undo()),
    })
    setStatus(`已将第 ${measure.number} 小节设为休止`)
  }
  const openPanel = (name: 'chord' | 'rhythm' | 'share' | 'fretboard') => {
    if (name === 'chord') {

      const fromScore = chordAnchorFromScore()
      if (fromScore) setChordAnchor(fromScore)
      else {
        const bar = scoreSvgRef.current?.closest('.editor-card')?.querySelector('.editor-toolbar')?.getBoundingClientRect()
        setChordAnchor({ x: window.innerWidth / 2, y: (bar?.bottom ?? 160) + 6 })
      }
    }
    setShowChordPanel(name === 'chord')
    setShowRhythmPanel(name === 'rhythm')
    setShowShare(name === 'share')
    setShowFretboard(name === 'fretboard')

    if (name === 'fretboard' && renderNotation === 'tab') { setFolded(false); setInputMode('guitar') }
    setStudioPopup(null)
  }

  const pickChordAt = (measureId: string, slot: number, symbol?: string) => {
    if (previewMode) return
    setSelectedId(null)
    clearMultiSelect()
    setInputCursor({ measureId, slot })
    setToolTab('chord')
    openPanel('chord')
    setStatus(symbol ? `第 ${slot + 1} 拍：和弦 ${symbol} · 点候选和弦可改` : `第 ${slot + 1} 拍 · 点候选和弦就写到这一拍`)
  }
  const openPopup = (name: string, anchorEl?: Element | null) => {
    if (name === 'meter') setPendingMeter(null)
    setShowChordPanel(false)
    setShowRhythmPanel(false)
    setShowFretboard(false)
    closePanel()

    const rect = anchorEl?.getBoundingClientRect()
    setPopupAnchor(rect && (rect.width > 0 || rect.height > 0) ? { x: rect.left + rect.width / 2, y: rect.bottom + 10 } : null)
    setStudioPopup(name as never)
  }

  const openTempoPopup = (anchorEl?: Element | null) => {
    const sel = document.getNote(selectedId || '')
    const measure = sel ? document.noteMeasure(sel.id) : document.measuresList()[0]
    const meter = measure?.timeChange || { beats: document.score.beats, beatType: document.score.beatType }
    setTempoInput(tempoDisplayBpm(measure?.tempoBpm ?? document.score.bpm, meter.beatType))
    openPopup('tempo', anchorEl)
  }
  const togglePanel = (next: 'file'|'score'|'layout', line = false) => {
    setShowChordPanel(false)
    setShowRhythmPanel(false)
    setShowFretboard(false)
    setStudioPopup(null)
    setPanel(panel === next && !line ? false : next)
    setLayoutTab(line ? '分行' : '页面')
    scoreSvgRef.current?.closest('.editor-card')?.querySelector('.studio-drawer')?.scrollTo(0,0)
  }
  const [keyboardConfig, setKeyboardConfig] = useState<KeyboardConfig>(() => loadKeyboardConfig())
  const [showShortcuts, setShowShortcuts] = useState(false)
  const [showStudioShortcuts, setShowStudioShortcuts] = useState(false)
  const [showKeyCheat, setShowKeyCheat] = useState(false)
  const [previewMode, setPreviewMode] = useState(readOnly)
  const [previewZoom, setPreviewZoom] = useState(() => typeof window !== 'undefined' && window.innerWidth < 800 ? Math.max(0.6, window.innerWidth / 1040) : 1)
  const [previewStartBeat, setPreviewStartBeat] = useState(0)
  const [previewRepeatMode, setPreviewRepeatMode] = useState<PreviewRepeatMode>('off')
  const [previewAbRange, setPreviewAbRange] = useState<PreviewAbRange>({ start: 1, end: 1 })

  const previewMeasureInfo = useMemo(() => {
    void version
    const visibleParts = document.partsList().filter(part => part.visible && part.melodyKind !== 'extension')
    const parts = visibleParts.length ? visibleParts : document.partsList()
    const measures = parts[0]?.measures ?? []
    const sequence = buildPlaybackSequence(document)
    const measureStarts: number[] = []
    let beat = 0
    for (let index = 0; index < measures.length; index++) {
      measureStarts.push(beat)
      let stepBeats = 0
      for (const part of parts) {
        const measure = part.measures[index]
        if (!measure) continue
        const local = measure.notes.reduce((sum, note) => sum + heldBeatsOf(note), 0)
        if (local > stepBeats) stepBeats = local
      }
      if (stepBeats <= 0) {
        const meter = measures[index].timeChange || { beats: document.score.beats, beatType: document.score.beatType }
        stepBeats = meter.beats * (4 / (meter.beatType || 4))
      }
      beat += stepBeats
    }
    return { measureCount: measures.length, measureStarts, totalBeats: sequence.totalBeats }
  }, [document, version])
  const [inputPreview, setInputPreview] = useState(true)
  const [showAux, setShowAux] = useState(false)
  const [auxPos, setAuxPos] = useState({ x: 24, y: 120 })
  const dragRef = useRef<{ x: number; y: number; originX: number; originY: number } | null>(null)
  const audioInputRef = useRef<HTMLInputElement>(null)
  const [cursorPos, setCursorPos] = useState(0)
  const cursorPosRef = useRef(0)
  const moveCursor = (value: number) => { cursorPosRef.current = value; setCursorPos(value); setStatus(`定位 ${formatTime(value)}`) }
  const [keyboardOctave, setKeyboardOctave] = useState(4)

  const [graceCursor, setGraceCursor] = useState<{ noteId: string; graceId: string } | null>(null)
  const [inputDuration, setInputDuration] = useState<NoteType>('quarter')

  const [voiceLayer, setVoiceLayer] = useState(1)
  const [inputCursor, setInputCursor] = useState<{ measureId: string; slot: number; pos?: number } | null>(null)
  const entryCursor = useRef<typeof inputCursor>(null)

  const focusPart = (() => {
    const measureId = inputCursor?.measureId
      ?? (selectedId ? document.noteMeasure(selectedId)?.id : undefined)
    if (!measureId) return undefined
    return document.partsList().find(candidate => candidate.measures.some(m => m.id === measureId))
  })()
  const cursorOnMelody = focusPart?.melodyKind === 'extension'
  const cursorOnTab = focusPart?.notation === 'tab'

  const lyricsMode = studio && !previewMode && toolTab === 'text'

  useEffect(() => {
    if (renderNotation !== 'tab') return
    if (cursorOnMelody) setInputMode(mode => (mode === 'guitar' ? 'piano' : mode))
    else if (cursorOnTab) setInputMode(mode => (mode === 'piano' ? 'guitar' : mode))
  }, [renderNotation, cursorOnMelody, cursorOnTab])

  const [repeatMeasureId, setRepeatMeasureId] = useState<string | null>(null)

  const [termSelection, setTermSelection] = useState<{ measureId: string; kind: string } | null>(null)
  const [defaultAccidental, setDefaultAccidental] = useState<'#' | 'b'>('#')
  const [panel,setPanel] = useState<false|'file'|'score'|'layout'>(false)
  const [layoutTab,setLayoutTab] = useState<'页面'|'字体'|'分行'|'水印'>('页面')
  const studioSettingsOpen = panel === 'score' || panel === 'layout'
  const closePanel = () => setPanel(false)
  const [studioPopup, setStudioPopup] = useState<string | null>(null)

  const [stackDegree, setStackDegree] = useState(3)
  const [stackOctaveDot, setStackOctaveDot] = useState(0)
  const [stackAccidental, setStackAccidental] = useState<'' | '#' | 'b'>('')

  const [popupAnchor, setPopupAnchor] = useState<{ x: number; y: number } | null>(null)

  const [freeSelectedId, setFreeSelectedId] = useState<string | null>(null)
  const [freeDrag, setFreeDrag] = useState<{ partId: string; dx: number; dy: number } | null>(null)
  const [freeDragMode, setFreeDragMode] = useState(false)
  const [splitTarget, setSplitTarget] = useState<{ parentId: string; start: number; end: number } | null>(null)
  const [splitRangeStart, setSplitRangeStart] = useState(1)
  const [splitRangeEnd, setSplitRangeEnd] = useState(1)
  const [pendingMeter, setPendingMeter] = useState<[number, number] | null>(null)
  const [meterToEnd, setMeterToEnd] = useState(false)
  const [smartLyricText, setSmartLyricText] = useState('')
  const [smartLyricClear, setSmartLyricClear] = useState(false)
  const [melodyPosition, setMelodyPosition] = useState<'above' | 'below'>('below')
  const [melodyBars, setMelodyBars] = useState(4)
  const [tempoInput, setTempoInput] = useState(120)
  const [repeatCountInput, setRepeatCountInput] = useState(2)

  const [endingTarget, setEndingTarget] = useState<string | null>(null)
  const [endingLabel, setEndingLabel] = useState('1.')
  const [endingLength, setEndingLength] = useState(1)
  const [endingStop, setEndingStop] = useState(false)
  const [endingClosed, setEndingClosed] = useState(true)
  const openEndingPopup = (measureId: string) => {
    const measure = document.measuresList().find(item => item.id === measureId)
    const current = measure?.ending || null
    setEndingTarget(measureId)
    setEndingLabel(current ? (current.stop ? '1.' : current.label) : '1.')
    setEndingLength(current?.length ?? 1)
    setEndingStop(current?.stop ?? false)
    setEndingClosed(current?.closed ?? true)
    openPopup('ending')
  }

  const commitEnding = (patch: { label?: string; length?: number; stop?: boolean; closed?: boolean }) => {
    if (!endingTarget) return
    run(document.setEnding(endingTarget, {
      label: patch.label ?? endingLabel,
      length: patch.length ?? endingLength,
      stop: patch.stop ?? endingStop,
      closed: patch.closed ?? endingClosed,
    }))
  }
  const [studioLyricMode, setStudioLyricMode] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)
  const lyricRef = useRef<HTMLInputElement>(null)

  const allowed = (id: Parameters<FeatureConfig['isEnabled']>[0]) => features.isEnabled(id, entitlements)

  const selected = document.getNote(selectedId || '') || null
  const view = selected ? document.toJianpu(selected) : null

  const STUDIO_BEAT_W = 58
  const STUDIO_CHAR_W = 16

  const displayTonic = (tonic?: string) => percussionKind === 'handpan' ? 'C' : tonic
  const STUDIO_SIDE_INDENT = chordScore ? 98 : 30

  const headerFonts = document.score.style.fonts
  const titleSize = headerFonts.title?.size || 34
  const subtitleSize = headerFonts.subtitle?.size || 21
  const authorSize = headerFonts.header?.size || 20
  const authorStep = Math.max(30, Math.ceil(authorSize * 1.4))
  const titleRows = useMemo(() => {
    const ctx = window.document.createElement('canvas').getContext('2d')
    const split = (text: string, size: number, key: 'title' | 'subtitle' | 'header', width = 980) => {
      if (!text) return []
      const font = headerFonts[key]
      if (ctx) ctx.font = (font?.weight || 'normal') + ' ' + size + 'px ' + (font?.family || 'sans-serif')
      const rows: string[] = []
      for (const para of text.split(/\r?\n/)) {
        let line = ''
        for (const char of para) {
          if (line && ctx && ctx.measureText(line + char).width > width) {
            rows.push(line)
            line = ''
          }
          line += char
        }
        rows.push(line)
      }
      return rows
    }
    const authors = document.score.author?.split(/\s*[/\n]\s*/).filter(Boolean) || []
    return {
      main: split(document.score.title, titleSize, 'title'),
      sub: split(document.score.subtitle, subtitleSize, 'subtitle'),
      authors: authors.flatMap(line => split(line, authorSize, 'header', document.score.authorAlign === 'right' ? 650 : 920)),
    }
  }, [document.score.title, document.score.subtitle, titleSize, subtitleSize, headerFonts, document.score.author, document.score.authorAlign, authorSize])
  const titleStep = Math.ceil(titleSize * 1.4)
  const subStep = Math.ceil(subtitleSize * 1.4)
  const subOffset = Math.max(48, Math.ceil(titleSize * 0.4 + subtitleSize * 1.1 + 6))
    + Math.max(0, titleRows.main.length - 1) * titleStep
  const titleExtra = Math.max(0, titleRows.main.length - 1) * titleStep + Math.max(0, titleSize - 34)
  const subExtra = titleRows.sub.length ? subOffset + (titleRows.sub.length - 1) * subStep + subtitleSize * 0.4 : 0
  const headerShift = Math.ceil(Math.max(titleExtra, subExtra))
  const authorCount = titleRows.authors.length
  const authorTop = document.score.authorAlign === 'left' ? 188 + authorSize
    : Math.max(renderNotation === 'tab' ? 146.5 : 118, 104 + authorSize)
  const authorBottom = authorCount ? authorTop + (authorCount - 1) * authorStep + authorSize * 0.4 : 0
  const extraHeader = headerShift + Math.max(0, authorBottom - 171)
  const STUDIO_FIRST_ROW_Y = (chordScore ? 235 : 259) + extraHeader

  const STUDIO_TITLE_Y = 94
  const STUDIO_HEAD_TONIC_Y = 130 + headerShift
  const STUDIO_HEAD_METER_TOP = 119.7 + headerShift
  const STUDIO_HEAD_METER_BOTTOM = 142.5 + headerShift
  const STUDIO_HEAD_METER_LINE_Y = 125 + headerShift
  const STUDIO_HEAD_TEMPO_Y = 168 + headerShift
  const STUDIO_HEAD_TEMPO_BOTTOM = STUDIO_HEAD_TEMPO_Y + 5

  const STUDIO_AUTHOR_Y = authorTop + headerShift

  const TAB_CHORD_CARD_H = 59.6
  const TAB_CHORD_FRAME_LIFT = TAB_FRAME_LIFT

  const STUDIO_NOTE_FONT_SIZE = document.score.style.fonts.note?.size || 22

  const MELODY_DROP = 69

  const MELODY_BAND = 96 + 16 + 9 + 30

  const MELODY_BAND_REST_ONLY = 96

  const EXT_OFFSET_LYRIC = 74
  const EXT_OFFSET_PLAIN = 46
  const EXT_NOTE_FONT_SIZE = 17

  const SPLIT_ROW_BASE = 58
  const SPLIT_ROW_BASE_LYRIC = 78
  const SPLIT_ROW_STEP = 52

  const STUDIO_MEASURE_FIXED = 1/12

  const STUDIO_NOTE_PAD = 16

  const STUDIO_MEASURE_TAIL = 17.5

  const GRAND_STAFF_INDENT = 151

  const GRAND_STAFF_ROW_INDENT = 77
  const GRAND_STAFF_RIGHT = 71
  const partGap = Math.max(-12, document.score.style.partSpacing)
  const verseGap = Math.max(-5, document.score.style.lyricGap)
  const chordGap = Math.max(-4, document.score.style.chordGap)
  const lineSpacing = Math.min(2, Math.max(0.8, document.score.style.lineSpacing || 1))

  const lineExtra = (lineSpacing - 1) * 60
  const maxVerses = Math.max(0, ...document.allNotes().map(n => n.lyricLines.length))
  const verseDepth = lyricEnd(Math.min(72, document.score.style.fonts.lyric?.size || 14), maxVerses) + (maxVerses ? verseGap : 0)
  const GRAND_STAFF_GAP = (maxVerses ? Math.max(93, verseDepth + 105) : 93) + partGap
  const GRAND_STAFF_SPACE = 70

  const GRAND_STAFF_TOP_ROW_Y = 304 + extraHeader

  const noteRatio = renderNotation === 'jianpu' || mixedPartRows().length > 0 ? numberedRatio : noteRatioOf

  const metersById = useMemo(() => {
    const units = new Map<string, { beats: number; beatType: number }>()
    for (const part of document.partsList()) {
      let meter = { beats: document.score.beats, beatType: document.score.beatType }
      for (const m of part.measures) {
        meter = m.timeChange ?? meter
        units.set(m.id, meter)
      }
    }
    return units
  }, [document, version])

  const meterChanges = useMemo(() => {
    const changes = new Set<string>()
    for (const part of document.partsList()) {
      let { beats, beatType } = document.score
      for (const measure of part.measures) {
        const next = measure.timeChange
        if (!next || (next.beats === beats && next.beatType === beatType)) continue
        changes.add(measure.id)
        beats = next.beats
        beatType = next.beatType
      }
    }
    return changes
  }, [document, version])

  const measureBeats = (measure: EditorMeasure) => {
    const meter = metersById.get(measure.id) ?? document.score
    return Math.max(measure.pickup ? 1e-6 : meter.beats * 4 / meter.beatType,
      measure.notes.reduce((sum, n) => sum + layoutBeatsOf(n), 0))
  }
  const unitsInBar = (m: EditorMeasure) => {
    const used = m.notes.reduce((s, n) => s + layoutBeatsOf(n), 0)
    return m.notes.reduce((s, n) => s + noteRatio(n), 0) + Math.max(0, measureBeats(m) - used) * 1.5
  }

  const graceExtraOf = (measure: EditorMeasure) =>
    measure.notes.reduce((sum, n) => sum + graceLeadWidth(n) + graceAfterWidth(n), 0)

  const columnLayout = (notes: EditorNote[], unitX: number, beatGap: number, beats: number, leadX = 0) => {
    const xs = new Array<number>(notes.length).fill(0)
    let cursor = STUDIO_NOTE_PAD + leadX + graceLeadWidth(notes[0])
    let acc = 0
    for (let i = 0; i < notes.length; i++) {
      if (i > 0) cursor += graceLeadWidth(notes[i])
      xs[i] = cursor
      cursor += noteRatio(notes[i]) * unitX + graceAfterWidth(notes[i])
      const before = Math.min(Math.floor(acc + 1e-6), beats - 1)
      acc += layoutBeatsOf(notes[i])
      const after = Math.min(Math.floor(acc + 1e-6), beats - 1)
      if (after > before) cursor += (after - before) * beatGap
    }
    return { xs, end: cursor }
  }
  const noteXOffsets = (notes: EditorNote[], unitX: number, beatGap: number, beats: number, leadX = 0): number[] =>
    columnLayout(notes, unitX, beatGap, beats, leadX).xs

  const beatSharedLayout = (rowsNotes: EditorNote[][], beats: number, unitX: number, beatGap: number) => {
    const beatCount = Math.max(1, Math.round(beats))
    const rows = rowsNotes.map(notes => {
      const units = new Array<number>(beatCount).fill(0)
      const entries: { beat: number; intra: number; note: EditorNote }[] = []
      let abs = 0
      for (const note of notes) {
        const beat = Math.min(beatCount - 1, Math.max(0, Math.floor(abs + 1e-6)))
        const intra = units[beat]
        const sustain = note.type === 'half' || note.type === 'whole'
        units[beat] += sustain ? 1.55 : noteRatioBase(note)
        if (sustain) {
          for (let k = 1; k < durationBeats(note) && beat + k < beatCount; k++) units[beat + k] += 1.55
        }
        entries.push({ beat, intra, note })

        for (let k = 1; k <= (note.extraLines || 0); k++) {
          const bk = beat + k
          if (bk < beatCount) units[bk] += 1.5
        }
        abs += layoutBeatsOf(note)
      }
      return { units, entries }
    })
    const maxUnits = Array.from({ length: beatCount }, (_, b) => Math.max(...rows.map(row => row.units[b] || 0)))
    const beatStarts: number[] = []
    let cursor = STUDIO_NOTE_PAD
    for (let b = 0; b < beatCount; b++) {
      beatStarts.push(cursor)
      cursor += maxUnits[b] * unitX + (b < beatCount - 1 ? beatGap : 0)
    }
    const offsets = rows.map(row => row.entries.map(entry => beatStarts[entry.beat] + entry.intra * unitX))
    const extraLineOffsets = rows.map(row => row.entries.map(entry => {
      const list: number[] = []
      const sustained = entry.note.kind !== 'rest' && (entry.note.type === 'half' || entry.note.type === 'whole')
        ? Math.round(durationBeats(entry.note)) - 1 : 0
      for (let k = 1; k <= sustained + (entry.note.extraLines || 0); k++) {
        const bk = Math.min(beatCount - 1, entry.beat + k)
        list.push(beatStarts[bk])
      }
      return list
    }))
    return { offsets, extraLineOffsets, beatStarts, maxUnits, end: cursor }
  }
  const sharedLayoutEligible = (main: EditorMeasure | Placed, ext: EditorMeasure | undefined): ext is EditorMeasure => {
    if (!ext?.notes.length) return false
    const beatsMain = measureBeatsOf(main, document.score.beats)
    const beatsExt = measureBeatsOf(ext, document.score.beats)
    if (Math.abs(beatsMain - beatsExt) > 1e-6) return false
    const bad = (note: EditorNote) => !!note.tuplet || note.grace.length > 0
    if (main.notes.some(bad) || ext.notes.some(bad)) return false
    return true
  }

  const underlineGroups = (measure: EditorMeasure, offsets: number[], measureX: number) => {
    const lines: { x1: number; x2: number; line: number }[] = []
    const { notes } = measure
    const meter = metersById.get(measure.id) ?? document.score
    const unit = beatLayout(meter.beats, meter.beatType).unit
    let time = 0
    const beats = notes.map(n => {
      const beat = Math.floor(time / unit + 1e-6)
      time += layoutBeatsOf(n)
      return beat
    })
    const levels = notes.map(n => ['eighth', '16th', '32nd', '64th'].indexOf(n.type) + 1)
    // Split each depth independently, so a shorter note never extends a
    // second underline across an intervening eighth.
    for (let line = 0; line < 4; line++) {
      for (let i = 0; i < notes.length; i++) {
        if (levels[i] <= line) continue
        const x1 = measureX + offsets[i] - STUDIO_CHAR_W * 0.5
        while (levels[i + 1] > line && beats[i + 1] === beats[i]) i++
        lines.push({ x1, x2: measureX + offsets[i] + STUDIO_CHAR_W * 0.5, line })
      }
    }
    return lines
  }

  useEffect(() => {
    if (!activePartId) return
    const notation = activePartId === 'all'
      ? document.partsList().find(part => part.visible && part.melodyKind !== 'extension')?.notation
      : document.getPart(activePartId)?.notation
    if (notation && notation !== renderNotation) setRenderNotation(notation)

  }, [activePartId, version])

  const lyricFont = document.score.style.fonts.lyric
  const lyricSize = Math.max(8, Math.min(72, lyricFont?.size || 14))
  const lyricScale = lyricSize / 14

  const chordBoxExtra = chordBoxHeightOf(document.score.chordBox.fontSize) - 21

  const extMeasureByParentId = useMemo(() => {
    void version
    const map = new Map<string, EditorMeasure>()
    if (renderNotation !== 'jianpu') return map
    const parts = document.partsList().filter(part => part.visible && (
      activePartId === null || part.id === activePartId || activePartId === 'all' || part.extensionParent === activePartId))
    for (const part of parts) {
      if (part.melodyKind !== 'extension') continue
      const parent = document.getPart(part.extensionParent)
      if (!parent || !parent.visible || parent.notation !== 'jianpu' || parent.melodyKind !== 'normal' || parent.splitParent) continue
      part.measures.forEach((measure, index) => {
        const parentMeasure = parent.measures[index]
        if (parentMeasure) map.set(parentMeasure.id, measure)
      })
    }
    return map
  }, [document, version, renderNotation, activePartId])

  const [rowGrow, setRowGrow] = useState<number[]>([])

  const melodyBandEverywhere = studio && !previewMode && toolTab === 'text'
  const layout = useMemo<Placed[]>(() => {
    const lineRules = new Map(document.score.style.lineOverrides.map(rule => [String(rule.measureNumber), rule]))
    const rowLimit = (first: EditorMeasure | undefined, fallback: number) => {
      const count = lineRules.get(String(first?.number))?.measuresPerLine
      return count && count > 0 ? Math.min(8, count) : fallback
    }
    const equalRow = (measure?: EditorMeasure) => lineRules.get(String(measure?.number))?.layout === 'equal'
    void version // 音符增删/撤销后触发重绘
    void freeDrag // P5：自由旋律拖动时实时重算坐标
    const visibleParts = document.partsList().filter(partInActiveScope)

    const lyricDemand = (m: EditorMeasure | undefined) => {
      if (!m || document.score.style.measuresPerLine) return 0
      let width = 0
      for (const n of m.notes) {
        let longest = 0
        for (const word of n.lyricLines) {
          let units = 0
          for (const ch of word) units += ch.charCodeAt(0) > 255 ? 1 : 0.58
          longest = Math.max(longest, units)
        }
        width += longest ? lyricSize * longest + 7 : 0
      }
      return width ? width + 34 : 0
    }

    const layerParts = renderNotation === 'tab'
      ? visibleParts.filter(part => part.melodyKind === 'extension'
        && visibleParts.some(parent => parent.id === part.extensionParent && parent.notation === 'tab'))
      : renderNotation === 'jianpu'
        ? visibleParts.filter(part => part.melodyKind === 'extension'
          && visibleParts.some(parent => parent.id === part.extensionParent && parent.notation === 'jianpu' && parent.melodyKind === 'normal'))
        : []

    const freeParts = renderNotation === 'jianpu' && studio
      ? visibleParts.filter(part => part.melodyKind === 'free' && part.notation === 'jianpu')
      : []
    const splitParts = renderNotation === 'jianpu' && studio
      ? document.partsList().filter(part => !!part.splitParent && part.visible && partInActiveScope(part))
      : []
    const flowParts = visibleParts.filter(part => !layerParts.includes(part) && part.melodyKind !== 'free' && !part.splitParent)
    const measures = flowParts.flatMap(part => part.measures)

    const melodyContentById = new Map<string, boolean>()
    for (const part of layerParts) {
      const parent = document.getPart(part.extensionParent)
      if (!parent) continue
      parent.measures.forEach((parentMeasure, index) => {
        if (part.measures[index]?.notes.some(note => note.kind === 'note' || note.lyric || note.lyricLines.length)) melodyContentById.set(parentMeasure.id, true)
      })
    }
    const flowPartOfMeasure = new Map<string, EditorPart>()
    flowParts.forEach(part => part.measures.forEach(measure => flowPartOfMeasure.set(measure.id, part)))
    const rowLyricById = new Map<string, boolean>()

    const indent = studio ? STUDIO_SIDE_INDENT + (renderNotation === 'tab' ? TAB_HEADER_WIDTH : percussionKind === 'luogu-ensemble' ? 60 : 0) : 44 + document.score.style.headerIndentLeft

    const headerDisplay = document.score.headerDisplay
    const authorLines = titleRows.authors
    const studioAuthorY = STUDIO_AUTHOR_Y
    const headerBottom = Math.max(-8, document.score.style.headerGap) + Math.max(
      document.score.title ? STUDIO_TITLE_Y + 11.5 : 0,
      document.score.subtitle ? STUDIO_TITLE_Y + 48 + 4 : 0,
      authorLines.length ? studioAuthorY + (authorLines.length - 1) * authorStep + authorSize * 0.4 : 0,
      headerDisplay.showKey ? STUDIO_HEAD_TONIC_Y + 5 : 0,

      headerDisplay.showTime ? STUDIO_HEAD_METER_BOTTOM + 3.6 : 0,
      headerDisplay.showTempo ? STUDIO_HEAD_TEMPO_BOTTOM : 0,
    )
    const tabStrings = Math.max(4, Math.min(6, document.score.guitar.tuning.length || 6))

    const hasChordCard = document.allNotes().some(note => !!note.chordSymbol)
    const tabExtra = (m: EditorMeasure) => tabMarkLift(m) + (m.ending ? 30 : 0)
    const tabFirstRowY = Math.max(STUDIO_FIRST_ROW_Y,
      headerBottom + Math.max(0, ...measures.slice(0, 8).map(tabExtra)) + 48.9 + (tabStrings - 1) * TAB_LINE_GAP
      + (hasChordCard ? TAB_CHORD_FRAME_LIFT + TAB_CHORD_CARD_H : 12.1))

    if (!studio) {

      return measures.reduce((acc, measure) => {
        const noteBeats = measure.notes.reduce((sum, n) => sum + durationBeats(n), 0)
        const width = Math.max(190, Math.max(noteBeats * 64, measure.notes.length * 30) + 70) + graceExtraOf(measure)
        const wrap = acc.x + width > 1100
        const lineIndex = wrap ? acc.lineIndex + 1 : acc.lineIndex
        const x = wrap ? indent : acc.x
        const y = 110 + lineIndex * 140
        return { x: x + width, lineIndex, lineCount: wrap ? 1 : acc.lineCount + 1,
          items: [...acc.items, { ...measure, x, y, width, beatWidth: 64, unitX: 0, beatGap: 0 }] }
      }, { x: indent, lineIndex: 0, lineCount: 0, items: [] as Placed[] }).items
    }

    const mixedRows = mixedPartRows()
    if (mixedRows.length) {

      const BEAT_W = STUDIO_BEAT_W
      const FIXED = STUDIO_NOTE_PAD + STUDIO_MEASURE_TAIL
      const MIN_BEAT_GAP = 6
      const MIXED_RIGHT = 78
      const MIXED_FIRST_INDENT = 148
      const MIXED_NEXT_INDENT = 86
      const MIXED_SYSTEM_GAP = 108
      const MIXED_BRACE_GAP = 104 + partGap
      const MAX_PER_LINE = Math.max(1, Math.min(8, document.score.style.measuresPerLine || 4))
      const uniqueParts: EditorPart[] = []
      mixedRows.forEach(row => { if (!uniqueParts.includes(row.part)) uniqueParts.push(row.part) })
      const columnCount = Math.min(...uniqueParts.map(part => part.measures.length))
      const chunks: number[][] = []
      let pending: number[] = []
      for (let ci = 0; ci < columnCount; ci++) {
        const number = uniqueParts[0].measures[ci]?.number
        if (pending.length && number && lineRules.has(String(number))) { chunks.push(pending); pending = [] }
        pending.push(ci)
        if (pending.length >= rowLimit(uniqueParts[0].measures[pending[0]], MAX_PER_LINE)) { chunks.push(pending); pending = [] }
      }
      if (pending.length) chunks.push(pending)

      const staffExtentByKey = new Map<string, { lo: number; hi: number; hasPedal: boolean }>()
      mixedRows.filter(row => row.notation === 'staff').forEach(row => {
        let clef: ClefInfo = { sign: 'G', line: 2 }
        row.part.measures.forEach(measure => {
          if (measure.clef) clef = measure.clef
          let lo = 99
          let hi = -99
          let hasPedal = !!measure.pedal
          for (const note of measure.notes) {
            if (note.kind === 'rest') continue
            const step = stepOf(note.step, note.octave, clef)
            if (step < lo) lo = step
            if (step > hi) hi = step
            for (const tone of note.chord) {
              const chordStep = stepOf(tone.step, tone.octave, clef)
              if (chordStep < lo) lo = chordStep
              if (chordStep > hi) hi = chordStep
            }
          }
          staffExtentByKey.set(`${row.key}|${measure.id}`, { lo, hi, hasPedal })
        })
      })
      const jpChordTop = 31 + chordBoxHeightOf(document.score.chordBox.fontSize) + 8
      const extentOfRow = (row: MixedRowPlan, idxs: number[]): { top: number; bottom: number } => {
        if (row.notation === 'jianpu') {
          let top = 26
          let bottom = 14
          for (const ci of idxs) {
            const measure = row.part.measures[ci]
            if (!measure) continue
            for (const note of measure.notes) {
              if (note.kind === 'note') {
                const view = document.toJianpu(note, document.score.tonic)
                if (view.octaveDot > 0) top = Math.max(top, 22 + (view.octaveDot - 1) * 5.3 + 6)
                if (view.octaveDot < 0) bottom = Math.max(bottom, 12 + (-view.octaveDot) * 5.3 + 4)
              }
              if (note.chordSymbol) top = Math.max(top, jpChordTop)
              const lyricRows = note.lyric ? Math.max(1, note.lyricLines.length) : note.lyricLines.length
              if (lyricRows > 0) bottom = Math.max(bottom, 34 + (lyricRows - 1) * 16 + 16)
              if (note.ornaments.some(ornament => (ORNAMENT_SLOT[ornament] || 'top') === 'bottom')) bottom = Math.max(bottom, 66)
            }
          }
          return { top, bottom }
        }
        let lo = 99
        let hi = -99
        let hasPedal = false
        for (const ci of idxs) {
          const measure = row.part.measures[ci]
          if (!measure) continue
          const ext = staffExtentByKey.get(`${row.key}|${measure.id}`)
          if (!ext) continue
          if (ext.hasPedal) hasPedal = true
          if (ext.lo < lo) lo = ext.lo
          if (ext.hi > hi) hi = ext.hi
        }
        const top = 36 + Math.max(0, (hi > -99 ? hi : 8) - 8) * STAFF_HALF + 12
        const bottom = Math.max(8, lo < 99 ? Math.max(0, -lo * STAFF_HALF) + 8 : 8, hasPedal ? 65 : 0)
        return { top, bottom }
      }
      const ordered: Placed[] = []
      let systemTop = 0
      chunks.forEach((idxs, chunkIndex) => {
        const indent = chunkIndex === 0 ? MIXED_FIRST_INDENT : MIXED_NEXT_INDENT
        const paperAvail = 1140 - indent - MIXED_RIGHT
        const unitsOfCol = idxs.map(ci => Math.max(1e-6, ...uniqueParts.map(part => {
          const measure = part.measures[ci]
          return measure ? measureUnitsOf(measure, document.score.beats, numberedRatio) : 0
        })))
        const totalUnits = unitsOfCol.reduce((sum, value) => sum + value, 0) || 1
        const beatsOfCol = (ci: number) => Math.max(document.score.beats || 4, ...uniqueParts.map(part => {
          const measure = part.measures[ci]
          return measure ? measureBeats(measure) : document.score.beats
        }))
        const graceOfCol = (ci: number) => Math.max(0, ...uniqueParts.map(part => {
          const measure = part.measures[ci]
          return measure ? graceExtraOf(measure) : 0
        }))
        const gapsTotal = idxs.reduce((sum, ci) => sum + Math.max(0, beatsOfCol(ci) - 1), 0)
        const graceTotal = idxs.reduce((sum, ci) => sum + graceOfCol(ci), 0)
        const G0 = paperAvail * STUDIO_MEASURE_FIXED
        const firstMeasure = uniqueParts[0].measures[idxs[0]]
        const headerBonus = firstMeasure?.pickup ? 110 : 46
        const fixedTotal = idxs.length * FIXED + graceTotal + headerBonus
        let beatGap = Math.max(MIN_BEAT_GAP, (G0 - FIXED) / Math.max(1, gapsTotal / idxs.length))
        let unitX = (paperAvail - fixedTotal - gapsTotal * beatGap) / totalUnits
        if (unitX < 6) {
          beatGap = MIN_BEAT_GAP
          unitX = Math.max(0.2, (paperAvail - fixedTotal - gapsTotal * beatGap) / totalUnits)
        }
        let x = indent
        const columns: { x: number; width: number }[] = []
        idxs.forEach((ci, k) => {
          const gaps = Math.max(0, beatsOfCol(ci) - 1)
          const width = equalRow(uniqueParts[0].measures[idxs[0]]) ? paperAvail / idxs.length : unitsOfCol[k] * unitX + FIXED + gaps * beatGap + graceOfCol(ci) + (k === 0 ? headerBonus : 0)
          columns.push({ x, width })
          x += width
        })
        const extents = mixedRows.map(row => extentOfRow(row, idxs))
        if (chunkIndex === 0) systemTop = Math.max(STUDIO_FIRST_ROW_Y - 26, headerBottom + 86)
        let baseline = systemTop + extents[0].top
        let prevBottom = 0
        mixedRows.forEach((row, ri) => {
          if (ri > 0) {
            const prev = mixedRows[ri - 1]
            const sameBrace = prev.notation === 'staff' && row.notation === 'staff'
              && prev.groupBrace && row.groupBrace && prev.part.group === row.part.group
            if (sameBrace) {
              baseline += MIXED_BRACE_GAP
            } else {
              const gap = prev.notation === 'jianpu' && row.notation === 'staff'
                ? (prev.part.id === row.part.id ? 28 : 44)
                : prev.notation === 'staff' && row.notation === 'jianpu' ? 64
                : 28
              baseline += prevBottom + gap + partGap + extents[ri].top
            }
          } else {
            baseline = systemTop + extents[0].top
          }
          prevBottom = extents[ri].bottom
          idxs.forEach((ci, k) => {
            const measure = row.part.measures[ci]
            if (!measure) return
            const col = columns[k]
            const localUnit = equalRow(uniqueParts[0].measures[idxs[0]])
              ? Math.max(0.2, (col.width - FIXED - Math.max(0, beatsOfCol(ci)-1)*beatGap - graceOfCol(ci) - (k === 0 ? headerBonus : 0)) / unitsOfCol[k])
              : unitX
            if (row.notation === 'staff') {
              ordered.push({
                ...measure, x: col.x, y: baseline, width: col.width, beatWidth: BEAT_W, unitX: localUnit, beatGap,
                row: { key: row.key, partId: row.part.id, notation: 'staff', role: row.role }, line: chunkIndex,
              })
            } else {

              const leadX = k === 0 ? Math.max(0, headerBonus - 26) : 0
              ordered.push({
                ...measure, x: col.x + 12, y: baseline, width: col.width, beatWidth: BEAT_W, unitX: localUnit, beatGap,
                row: { key: row.key, partId: row.part.id, notation: 'jianpu', role: row.role },
                ...(leadX ? { leadX } : {}), line: chunkIndex,
              })
            }
          })
        })
        systemTop = baseline + prevBottom + MIXED_SYSTEM_GAP + lineExtra + (rowGrow[chunkIndex] || 0)
      })
      return ordered
    }

    if (chordScore) {

      const BEAT_W = STUDIO_BEAT_W
      const paperAvail = 1140 - indent * 2
      const MAX_PER_LINE = Math.max(1, Math.min(8, document.score.style.measuresPerLine || 4))
      const cellsOf = (m: EditorMeasure) => {
        const meter = m.timeChange || { beats: document.score.beats, beatType: document.score.beatType }
        return Math.max(1, meter.beats)
      }
      const hasMelodyNote = measures.some(m => m.notes.some(n => n.kind === 'note'))
      const lyricLinesMax = Math.max(1, document.score.lyricLineCount,
        ...measures.flatMap(m => m.notes.map(n => Math.max(n.lyricLines.length, n.lyric ? 1 : 0))))
      const chordH = sheetChordHeight(document.score.chordBox.fontSize)
      const lyricSize = Math.max(12, Math.min(28, document.score.style.fonts.lyric?.size || 18))
      const lyricStep = Math.round(lyricSize * 1.25)
      const contentBottom = verseGap + (hasMelodyNote ? 60 : 38) + chordH / 2 - 11 + (lyricLinesMax - 1) * lyricStep + lyricSize * 0.35
      const annotationHeights = new Map<number, number>()
      for (const a of document.score.annotations) {
        const h = Math.max(26, (a.font?.size ?? 15) + 10)
        annotationHeights.set(a.measureNumber, (annotationHeights.get(a.measureNumber) ?? 0) + h)
      }

      const rowStep = chordH / 2 + 10 + contentBottom + 53
      const firstY = Math.max(STUDIO_FIRST_ROW_Y, headerBottom + 35 + chordH / 2 + 6)
      const result: Placed[] = []
      let lineTop = firstY

      const minCellWidth = measures.map(m => {
        let start = 0, width = lyricDemand(m) / Math.max(1, cellsOf(m))
        const counts: number[] = []
        for (const n of m.notes) {
          const beat = Math.floor(start + 1e-6)
          if (n.kind === 'note') {
            counts[beat] = (counts[beat] || 0) + 1
            width = Math.max(width, counts[beat] * (document.score.style.measuresPerLine && counts[beat] === 2 ? 19 : 22))
          }
          // ChordScore fits long labels inside their own cells for fixed-width rows.
          // Only automatic layout should wrap the entire row for a single wide label.
          if (n.chordSymbol && !document.score.style.measuresPerLine) {
            width = Math.max(width, chordBoxWidthOf(n.chordSymbol, document.score.chordBox.fontSize) + 6)
          }
          start += heldBeats(n) * (m.timeChange?.beatType || document.score.beatType) / 4
        }
        return width
      })
      for (let rowStart = 0, lineIndex = 0; rowStart < measures.length; lineIndex++) {
        const row = measures.slice(rowStart, rowStart + rowLimit(measures[rowStart], MAX_PER_LINE))
        const nextRule = row.findIndex((m, i) => i > 0 && lineRules.has(String(m.number)))
        if (nextRule > 0) row.length = nextRule
        while (row.length > 1 && Math.max(...minCellWidth.slice(rowStart, rowStart + row.length)) *
          row.reduce((sum, m) => sum + cellsOf(m), 0) > paperAvail) row.pop()
        rowStart += row.length
        const totalCells = row.reduce((sum, m) => sum + cellsOf(m), 0)
        const cellW = paperAvail / Math.max(1, totalCells)
        let x = indent
        const annExtra = Math.max(0, ...row.map(m => annotationHeights.get(Number(m.number)) ?? 0))
        const y = lineTop + annExtra
        for (const m of row) {
          const width = cellW * cellsOf(m)
          result.push({ ...m, x, y, width, beatWidth: BEAT_W, unitX: cellW, beatGap: 0, line: lineIndex })
          x += width
        }
        lineTop = y + rowStep + lineExtra + (rowGrow[lineIndex] || 0)
      }
      return result
    }

    const stackParts = stackedJianpuParts()
    if (stackParts.length >= 2) {
      const BEAT_W = STUDIO_BEAT_W
      const labelSpace = Math.max(0, ...stackParts.map(p => p.showName ? Math.min(136, p.name.length * 18 + 36) - indent : 0))
      const paperAvail = 1140 - indent * 2 - labelSpace
      const ROW_STEP = 84
      const PART_ROW_GAP = Math.max(96, verseDepth + 60) + partGap
      const MAX_PER_LINE = Math.max(1, Math.min(8, document.score.style.measuresPerLine || 4))
      const FIXED = STUDIO_NOTE_PAD + STUDIO_MEASURE_TAIL
      const MIN_BEAT_GAP = 6
      const columnCount = Math.max(...stackParts.map(part => part.measures.length))
      const chunks: number[][] = []
      let pending: number[] = []
      for (let ci = 0; ci < columnCount; ci++) {
        const number = stackParts[0].measures[ci]?.number
        const demand = (k: number) => Math.max(0, ...stackParts.map(p => lyricDemand(p.measures[k])))
        const full = pending.reduce((w, k) => w + demand(k), demand(ci)) > 900
        if (pending.length && (full || (number && lineRules.has(String(number))))) { chunks.push(pending); pending = [] }
        pending.push(ci)
        if (pending.length >= rowLimit(stackParts[0].measures[pending[0]], MAX_PER_LINE)) { chunks.push(pending); pending = [] }
      }
      if (pending.length) chunks.push(pending)
      const placed = new Map<string, Placed>()
      const ordered: Placed[] = []
      let rowY = STUDIO_FIRST_ROW_Y
      let prevUnitX = 0
      let prevBeatGap = 0
      chunks.forEach((idxs, chunkIndex) => {
        const unitsOfCol = idxs.map(ci => Math.max(1e-6, ...stackParts.map(part => {
          const measure = part.measures[ci]
          return measure ? unitsInBar(measure) : 0
        })))
        const totalUnits = unitsOfCol.reduce((sum, value) => sum + value, 0) || 1
        const beatsOfCol = (ci: number) => {
          const measure = stackParts.map(part => part.measures[ci]).find(Boolean)
          return measure ? measureBeats(measure) : document.score.beats
        }
        const gapsTotal = idxs.reduce((sum, ci) => sum + Math.max(0, beatsOfCol(ci) - 1), 0)
        // Reserve one shared pickup area per column, so a meter change or
        // repeat on one part never shifts it out of sync with its neighbours.
        const leads = idxs.map((ci, k) => {
          const bars = stackParts.map(part => part.measures[ci]).filter(Boolean)
          const meter = bars.some(m => meterChanges.has(m.id))
          const repeat = bars.some(m => m.barline?.style === 'repeat-left' || m.barline?.style === 'repeat-both')
          return (meter ? (k === 0 ? 18 : 9) : 0) + (repeat ? (k === 0 ? 16 : 6) : 0)
        })
        const available = paperAvail - leads.reduce((sum, lead) => sum + lead, 0)
        const G0 = paperAvail * STUDIO_MEASURE_FIXED
        let beatGap = Math.min(12, Math.max(MIN_BEAT_GAP, (G0 - FIXED) / Math.max(1, gapsTotal / idxs.length)))
        let unitX = (available - idxs.length * FIXED - gapsTotal * beatGap) / totalUnits
        // Leave a full digit and side bearings for dense numbered runs before widening beat gaps.
        if (unitX < 16) {
          beatGap = MIN_BEAT_GAP
          unitX = Math.max(0.2, (available - idxs.length * FIXED - gapsTotal * beatGap) / totalUnits)
        }
        const isLastRow = chunkIndex === chunks.length - 1
        if (isLastRow && document.score.style.lastLineRagged && prevUnitX > 0) {
          unitX = prevUnitX
          beatGap = prevBeatGap
        }
        prevUnitX = unitX
        prevBeatGap = beatGap
        let x = indent + labelSpace
        const columnBox = new Map<number, { x: number; width: number; leadX: number }>()
        idxs.forEach((ci, k) => {
          const gaps = Math.max(0, beatsOfCol(ci) - 1)
          const width = equalRow(stackParts[0].measures[idxs[0]]) ? paperAvail / idxs.length : unitsOfCol[k] * unitX + FIXED + gaps * beatGap + leads[k]
          columnBox.set(ci, { x, width, leadX: leads[k] })
          x += width
        })
        let systemDepth = 0
        // A per-measure visibility rule collapses a part only for complete systems.
        const visibleRows = stackParts.filter(part => !idxs.every(ci =>
          part.localHiddenMeasures?.includes(Number(part.measures[ci]?.number))))
        const systemParts = visibleRows.length ? visibleRows : stackParts
        systemParts.forEach((part, partIndex) => {
          const y = rowY + partIndex * PART_ROW_GAP
          idxs.forEach(ci => {
            const measure = part.measures[ci]
            if (!measure) return
            const col = columnBox.get(ci)!
            const ownUnits = Math.max(1e-6, unitsInBar(measure))
            const ownGaps = Math.max(0, measureBeats(measure) - 1)
            const ownUnitX = Math.max(1.2, (col.width - col.leadX - FIXED - ownGaps * beatGap - graceExtraOf(measure)) / ownUnits)
            const placedMeasure: Placed = { ...measure, x: col.x, y, leadX: col.leadX, width: col.width, beatWidth: BEAT_W, unitX: ownUnitX, beatGap, line: chunkIndex }
            placed.set(measure.id, placedMeasure)
            ordered.push(placedMeasure)
            if (partIndex === systemParts.length - 1) {
              for (const note of measure.notes) {
                const lyricRows = Math.max(note.lyric ? 1 : 0, note.lyricLines.length)
                if (note.ornaments.some(ornament => (ORNAMENT_SLOT[ornament] || 'top') === 'bottom')) {
                  systemDepth = Math.max(systemDepth, lyricRows ? 34 + (lyricRows - 1) * 16 + 18 + 9 : 52 + 9)
                } else if (lyricRows) {
                  systemDepth = Math.max(systemDepth, 34 + Math.round(((lyricRows - 1) * 16 + 18) * lyricScale))
                }
              }
            }
          })
        })
        rowY += (systemParts.length - 1) * PART_ROW_GAP + Math.max(ROW_STEP, systemDepth + 66, systemDepth ? systemDepth + 37 : 0) + lineExtra + (rowGrow[chunkIndex] || 0)
      })
      return ordered
    }

    if (renderNotation === 'staff' && studio) {
      const staffParts = stackedStaffParts()
      if (staffParts.length >= 2) {
        const BEAT_W = STUDIO_BEAT_W
        const FIXED = STUDIO_NOTE_PAD + STUDIO_MEASURE_TAIL
        const MIN_BEAT_GAP = 6
        const MAX_PER_LINE = Math.max(1, Math.min(8, document.score.style.measuresPerLine || 4))

        const columnCount = Math.min(...staffParts.map(part => part.measures.length))
        const clefAt = staffParts.map(part => {
          let clef: ClefInfo = { sign: 'G', line: 2 }
          return part.measures.map(measure => {
            if (measure.clef) clef = measure.clef
            return clef
          })
        })
        const extents = staffParts.map((part, pi) => part.measures.map((measure, mi) => {
          const clef = clefAt[pi][mi]
          let lo = 99
          let hi = -99
          let hasPedal = false
          if (measure.pedal || measure.notes.some(n => n.ornaments.some(id => id === 'pn6' || id === 'pn7'))) hasPedal = true
          for (const note of measure.notes) {
            if (note.kind === 'rest') continue
            const s = stepOf(note.step, note.octave, clef)
            if (s < lo) lo = s
            if (s > hi) hi = s
            for (const tone of note.chord) {
              const cs = stepOf(tone.step, tone.octave, clef)
              if (cs < lo) lo = cs
              if (cs > hi) hi = cs
            }
          }
          return { lo, hi, hasPedal }
        }))
        const chunks: number[][] = []
        let pending: number[] = []
        for (let ci = 0; ci < columnCount; ci++) {
          const number = staffParts[0].measures[ci]?.number
          const demand = (k: number) => Math.max(0, ...staffParts.map(p => lyricDemand(p.measures[k])))
          const full = pending.reduce((w, k) => w + demand(k), demand(ci)) > 900
          if (pending.length && (full || (number && lineRules.has(String(number))))) { chunks.push(pending); pending = [] }
          pending.push(ci)
          if (pending.length >= rowLimit(staffParts[0].measures[pending[0]], MAX_PER_LINE)) { chunks.push(pending); pending = [] }
        }
        if (pending.length) chunks.push(pending)
        const placed = new Map<string, Placed>()
        const ordered: Placed[] = []
        let rowY = GRAND_STAFF_TOP_ROW_Y
        let prevUnitX = 0
        let prevBeatGap = 0
        chunks.forEach((idxs, chunkIndex) => {
          const indent = chunkIndex === 0 ? GRAND_STAFF_INDENT : GRAND_STAFF_ROW_INDENT
          const paperAvail = 1140 - indent - GRAND_STAFF_RIGHT
          const unitsOfCol = idxs.map(ci => Math.max(1e-6, ...staffParts.map(part => {
            const measure = part.measures[ci]
            return measure ? measureUnitsOf(measure, document.score.beats, noteRatio) : 0
          })))
          const totalUnits = unitsOfCol.reduce((sum, value) => sum + value, 0) || 1
          const beatsOfCol = (ci: number) => Math.max(...staffParts.map(part => {
            const measure = part.measures[ci]
            return measure ? measureBeats(measure) : document.score.beats
          }))
          const graceOfCol = (ci: number) => Math.max(0, ...staffParts.map(part => {
            const measure = part.measures[ci]
            return measure ? graceExtraOf(measure) : 0
          }))
          const gapsTotal = idxs.reduce((sum, ci) => sum + Math.max(0, beatsOfCol(ci) - 1), 0)
          const graceTotal = idxs.reduce((sum, ci) => sum + graceOfCol(ci), 0)
          const G0 = paperAvail * STUDIO_MEASURE_FIXED

          const headerBonus = staffParts[0].measures[idxs[0]]?.pickup ? 110 : 46
          const fixedTotal = idxs.length * FIXED + graceTotal + headerBonus
          let beatGap = Math.max(MIN_BEAT_GAP, (G0 - FIXED) / Math.max(1, gapsTotal / idxs.length))
          let unitX = (paperAvail - fixedTotal - gapsTotal * beatGap) / totalUnits
          if (unitX < 6) {
            beatGap = MIN_BEAT_GAP
            unitX = Math.max(0.2, (paperAvail - fixedTotal - gapsTotal * beatGap) / totalUnits)
          }
          const isLastRow = chunkIndex === chunks.length - 1
          if (isLastRow && document.score.style.lastLineRagged && prevUnitX > 0) {
            unitX = prevUnitX
            beatGap = prevBeatGap
          }
          prevUnitX = unitX
          prevBeatGap = beatGap
          let x = indent
          const columnBox = new Map<number, { x: number; width: number }>()
          idxs.forEach((ci, k) => {
            const gaps = Math.max(0, beatsOfCol(ci) - 1)
            const width = equalRow(staffParts[0].measures[idxs[0]]) ? paperAvail / idxs.length : unitsOfCol[k] * unitX + FIXED + gaps * beatGap + graceOfCol(ci) + (k === 0 ? headerBonus : 0)
            columnBox.set(ci, { x, width })
            x += width
          })
          staffParts.forEach((part, partIndex) => {
            const y = rowY + partIndex * GRAND_STAFF_GAP
            idxs.forEach(ci => {
              const measure = part.measures[ci]
              if (!measure) return
              const col = columnBox.get(ci)!
              const k = idxs.indexOf(ci)
              const localUnit = equalRow(staffParts[0].measures[idxs[0]])
                ? Math.max(0.2, (col.width - FIXED - Math.max(0, beatsOfCol(ci)-1)*beatGap - graceOfCol(ci) - (k === 0 ? headerBonus : 0)) / unitsOfCol[k])
                : unitX
              const placedMeasure: Placed = { ...measure, x: col.x, y, width: col.width, beatWidth: BEAT_W, unitX: localUnit, beatGap, line: chunkIndex }
              placed.set(measure.id, placedMeasure)
              ordered.push(placedMeasure)
            })
          })
          const lastPartExt = idxs.map(ci => extents[staffParts.length - 1][ci] || { lo: 99, hi: -99, hasPedal: false })
          const bassLow = Math.min(0, ...lastPartExt.map(e => (e.lo <= 90 ? Math.min(0, e.lo) : 0)))
          const anyPedal = idxs.some(ci => staffParts.some((_, pi) => extents[pi][ci]?.hasPedal))
          const bassBottom = Math.max(
            Math.max(0, -bassLow * STAFF_HALF) + 8,
            anyPedal ? 53 + 12 : 0,
            12,
          )
          const bottom = (staffParts.length - 1) * GRAND_STAFF_GAP + bassBottom
          const nextIdxs = chunks[chunkIndex + 1] || []
          const nextTopHi = nextIdxs.length
            ? Math.max(8, ...nextIdxs.map(ci => extents[0][ci]?.hi ?? -99))
            : 8
          const nextTopExtent = Math.max(36, nextTopHi * STAFF_HALF + 12)
          rowY += Math.max(250, bottom + GRAND_STAFF_SPACE + nextTopExtent) + lineExtra + (rowGrow[chunkIndex] || 0)
        })
        return ordered
      }
    }

    const BEAT_W = STUDIO_BEAT_W
    const paperAvail = 1140 - indent * 2
    const ROW_STEP = 84

    const STAFF_ROW_STEP = 114

    const MAX_PER_LINE = Math.max(1, Math.min(8, document.score.style.measuresPerLine || 4))

    const measureTonic = new Map<string, string>()
    {
      let fifths = document.score.fifths
      for (const measure of measures) {
        if (measure.keyChange !== null && measure.keyChange !== undefined) fifths = measure.keyChange
        measureTonic.set(measure.id, KEY_BY_FIFTHS[fifths] || document.score.tonic)
      }
    }

    const chordLiftOf = (idxs: number[]): number => {
      if (renderNotation !== 'jianpu') return 0
      let maxDots = 0
      for (const i of idxs) {
        const tonic = measureTonic.get(measures[i].id)
        for (const note of measures[i].notes) {
          if (note.kind !== 'note') continue
          const dots = document.toJianpu(note, displayTonic(tonic)).octaveDot
          if (dots > maxDots) maxDots = dots
        }
      }
      const tupletSpace = idxs.some(i => measures[i].notes.some(n => n.tuplet)) ? 16 : 0
      return chordGap + tupletSpace + (maxDots > 0 ? Math.max(0, 3 + (maxDots - 1) * 5.3) : 0)
    }

    const jianpuChordFontSize = document.score.chordBox.fontSize
    const jianpuChordBoxH = chordBoxHeightOf(jianpuChordFontSize)

    const JIANPU_ROW_GAP = 46
    const annotationKindOrder: Record<string, number> = { section: 0, instrument: 1, performance: 2, free: 3 }
    const annotationFontSizeOf = (annotation: { kind: string; font: { size: number } | null }) =>
      annotation.font?.size ?? (annotation.kind === 'section' ? 16 : 13)
    const rowTopOf = (idxs: number[]): number => {

      let top = -20.3
      const lift = chordLiftOf(idxs)
      for (const i of idxs) {
        const measure = measures[i]
        const tonic = measureTonic.get(measure.id)
        for (const note of measure.notes) {
          const dots = note.kind === 'note' ? document.toJianpu(note, displayTonic(tonic)).octaveDot : 0
          if (dots > 0) top = Math.min(top, -(22 + (dots - 1) * 5.3 + 2))
          if (note.chordSymbol) {
            const chordTop = -(31 + jianpuChordBoxH + lift)
            top = Math.min(top, chordTop)
            if (note.chordMark?.rhythm?.includes('/')) {
              top = Math.min(top, chordTop - 14.25 - jianpuChordFontSize * 0.6 * 0.93)
            }
          }
          const topOrnaments = note.ornaments.filter(ornament => {
            const slot = ORNAMENT_SLOT[ornament] || 'top'
            return slot === 'top' || slot === 'topRight'
          }).length
          if (topOrnaments > 0) {
            const clearance = (note.grace.length ? 18 : 0) + (note.tuplet ? 14 : 0)
              + (note.chordSymbol ? 26 + chordBoxExtra + lift : 0)
              + (dots > 0 ? 5 + 5.3 * (dots - 1) : 0)
            top = Math.min(top, -(39 + clearance + (topOrnaments - 1) * ORNAMENT_STACK_STEP))
          }
        }
      }
      return top
    }

    const rowAnnotationsOf = (idxs: number[]) => {
      const numbers = new Set(idxs.map(i => Number(measures[i].number)))
      const rowsByMeasure = new Map<number, number>()
      return document.score.annotations
        .filter(a => a.placement !== 'extension' && numbers.has(Number(a.measureNumber)))
        .sort((a, b) => (annotationKindOrder[a.kind] ?? 9) - (annotationKindOrder[b.kind] ?? 9))
        .map(annotation => {
          const row = rowsByMeasure.get(annotation.measureNumber) || 0
          rowsByMeasure.set(annotation.measureNumber, row + 1)
          return { annotation, row, fontSize: annotationFontSizeOf(annotation) }
        })
    }

    const rowTopWithAnnotationsOf = (idxs: number[]): number => {
      if (!idxs.length) return 0
      const rowTop = rowTopOf(idxs) - (idxs.some(i => measures[i].ending) ? 30 : 0)
      let top = rowTop
      for (const { row, fontSize } of rowAnnotationsOf(idxs)) {
        const annBaseline = rowTop - STUDIO_ANNOTATION_GAP - fontSize * 0.22 - row * 22
        top = Math.min(top, annBaseline - fontSize * 0.95)
      }
      return top
    }

    const units = measures.map(m => {
      const extMeasure = renderNotation === 'jianpu' ? extMeasureByParentId.get(m.id) : undefined
      if (extMeasure && sharedLayoutEligible(m, extMeasure)) {
        const beats = Math.max(1, Math.round(measureBeatsOf(m, document.score.beats)))
        return beatSharedLayout([m.notes, extMeasure.notes], beats, 1, 0).maxUnits.reduce((sum, value) => sum + value, 0)
      }
      const base = Math.max(measureUnitsOf(m, document.score.beats, noteRatio), renderNotation === 'tab' ? tabMarkWidth(m.notes) / 11 : 0)

      if (renderNotation !== 'tab' || !m.notes.some(n => n.tuplet)) return base
      const divisions = (m.timeChange?.beatType || document.score.beatType) / 4
      const perBeat: number[] = []
      let start = 0
      for (const note of m.notes) {
        const beat = Math.floor(start + 1e-6)
        perBeat[beat] = (perBeat[beat] || 0) + ((note.fret ?? 0) > 9 ? 2.2 : 1.5)
        start += heldBeats(note) * divisions
      }
      return Math.max(base, Math.max(...perBeat.filter(Boolean)) * (m.timeChange?.beats || document.score.beats))
    })

    const staffExtent = renderNotation === 'staff'
      ? (() => {
        let clef: ClefInfo = { sign: 'G', line: 2 }
        return measures.map(m => {
          if (m.clef) clef = m.clef
          let lo = 0
          let hi = 8
          for (const note of m.notes) {
            if (note.kind === 'rest') continue
            const s = percussionKind
              ? percussionPlacement(percussionKind, note.step, note.alter, note.octave).step
              : stepOf(note.step, note.octave, clef)
            if (s < lo) lo = s
            if (s > hi) hi = s
          }
          return { lo, hi }
        })
      })()
      : null

    const TAB_NATURAL_UNIT_X = 11
    const TAB_NATURAL_BEAT_GAP = 15.5
    const rows: number[][] = []
    let row: number[] = []

    if (renderNotation === 'tab' && studio && !document.score.style.measuresPerLine && measures.some(m => m.notes.length)) {
      const FIXED_NATURAL = STUDIO_NOTE_PAD + STUDIO_MEASURE_TAIL
      let rowWidth = 0
      measures.forEach((measure, i) => {
        const rowBreak = lineRules.has(String(measure.number))
        const gaps = Math.max(0, measureBeatsOf(measure, document.score.beats) - 1)
        const natural = Math.max(lyricDemand(measure), units[i] * TAB_NATURAL_UNIT_X + FIXED_NATURAL + gaps * TAB_NATURAL_BEAT_GAP + graceExtraOf(measure))
        const wouldOverflow = row.length > 0 && rowWidth + natural > paperAvail
        if (row.length && (rowBreak || wouldOverflow)) { rows.push(row); row = []; rowWidth = 0 }
        row.push(i)
        rowWidth += natural
      })
      if (row.length) rows.push(row)
    } else {
      measures.forEach((measure, i) => {
        const rowBreak = lineRules.has(String(measure.number))
        const demand = row.reduce((w, k) => w + lyricDemand(measures[k]), lyricDemand(measure))
        if (row.length && (rowBreak || demand > paperAvail)) { rows.push(row); row = [] }
        row.push(i)
        if (row.length >= rowLimit(measures[row[0]], MAX_PER_LINE)) { rows.push(row); row = [] }
      })
      if (row.length) rows.push(row)
    }

    const placed = new Map<string, Placed>()

    const firstRowY = renderNotation === 'jianpu' && studio && rows.length
      ? Math.max(STUDIO_FIRST_ROW_Y, headerBottom + JIANPU_ROW_GAP - rowTopWithAnnotationsOf(rows[0]))
      : STUDIO_FIRST_ROW_Y
    let rowY = renderNotation === 'tab' && studio ? tabFirstRowY : firstRowY

    const lyricLineCount = Math.max(document.score.lyricLineCount, 0, ...document.allNotes().map(note => note.lyricLines.length))
    const LYRIC_BAND_TOP = 21
    const LYRIC_BAND_STEP = 26
    const LYRIC_BAND_H = 25
    const LYRIC_GAP = 55

    let prevUnitX = 0
    let prevBeatGap = 0
    rows.forEach((idxs, line) => {
      const rowHasLyric = idxs.some(i => measures[i].notes.some(note => !!note.lyric))
      const totalUnits = idxs.reduce((sum, i) => sum + units[i], 0) || 1
      const beatsOf = (i: number) => measureBeatsOf(measures[i], document.score.beats)
      const gapsTotal = idxs.reduce((sum, i) => sum + Math.max(0, beatsOf(i) - 1), 0)
      const FIXED = STUDIO_NOTE_PAD + STUDIO_MEASURE_TAIL

      const MIN_BEAT_GAP = 6
      const G0 = paperAvail * STUDIO_MEASURE_FIXED
      const graceExtraTotal = idxs.reduce((sum, i) => sum + graceExtraOf(measures[i]), 0)
      const fixedTotal = idxs.length * FIXED + graceExtraTotal
      let beatGap = Math.max(MIN_BEAT_GAP, (G0 - FIXED) / Math.max(1, gapsTotal / idxs.length))
      let unitX = (paperAvail - fixedTotal - gapsTotal * beatGap) / totalUnits
      if (unitX < (renderNotation === 'jianpu' ? 16 : 6)) {
        beatGap = MIN_BEAT_GAP
        unitX = Math.max(0.2, (paperAvail - fixedTotal - gapsTotal * beatGap) / totalUnits)
      }
      const isLastRow = line === rows.length - 1
      if (isLastRow && document.score.style.lastLineRagged && prevUnitX > 0) {
        unitX = prevUnitX
        beatGap = prevBeatGap
      }
      prevUnitX = unitX
      prevBeatGap = beatGap
      let x = indent
      const rowChordLift = chordLiftOf(idxs)
      const rowTop = rowTopOf(idxs)
      for (const i of idxs) {
        const gaps = Math.max(0, beatsOf(i) - 1)
        const fixed = FIXED + gaps * beatGap + graceExtraOf(measures[i])
        const width = equalRow(measures[idxs[0]]) ? paperAvail / idxs.length : units[i] * unitX + fixed
        const perUnit = Math.max(0.2, (width - fixed) / Math.max(1e-6, units[i]))

        placed.set(measures[i].id, { ...measures[i], x, y: rowY, width, beatWidth: BEAT_W, unitX: perUnit, beatGap, chordLift: rowChordLift, annTop: rowTop, line })
        rowLyricById.set(measures[i].id, rowHasLyric)
        x += width
      }

      let depth = 0
      for (const i of idxs) {
        for (const note of measures[i].notes) {
          if (!note.ornaments.some(ornament => (ORNAMENT_SLOT[ornament] || 'top') === 'bottom')) continue
          const lyricRows = Math.max(note.lyric ? 1 : 0, note.lyricLines.length)
          depth = Math.max(depth, lyricRows ? 34 + (lyricRows - 1) * 16 + 18 + 9 : 52 + 9)
        }
      }

      let lift = 0
      for (const i of rows[line + 1] || []) {
        for (const note of measures[i].notes) {
          const count = note.ornaments.filter(ornament => {
            const slot = ORNAMENT_SLOT[ornament] || 'top'
            return slot === 'top' || slot === 'topRight'
          }).length
          if (!count) continue

          const clearance = (note.grace.length ? 18 : 0) + (note.tuplet ? 14 : 0) + (note.chordSymbol ? 26 + chordBoxExtra : 0)
          lift = Math.max(lift, 53 + clearance + (count - 1) * ORNAMENT_STACK_STEP)
        }
      }

      if (renderNotation === 'staff' && staffExtent) {
        const low = Math.min(0, ...idxs.map(i => staffExtent[i].lo))
        const bottom = -low * STAFF_HALF + 5
        const nextIdx = rows[line + 1] || []
        const high = nextIdx.length ? Math.max(8, ...nextIdx.map(i => staffExtent[i].hi)) : 8
        const top = nextIdx.length ? (high - 8) * STAFF_HALF + 28 : 0

        const rowHasDownOctave = idxs.some(i => measures[i].notes.some(note => note.octaveShift?.type === 'down'))
        const lyricSpace = lyricLineCount > 0
          ? LYRIC_BAND_TOP + (rowHasDownOctave ? 24 : 0) + (lyricLineCount - 1) * LYRIC_BAND_STEP + LYRIC_BAND_H + LYRIC_GAP
          : 0
        rowY += Math.max(STAFF_ROW_STEP, 36 + bottom + top + 2, 36 + lyricSpace, maxVerses ? verseDepth + 124 : 0) + lineExtra + (rowGrow[line] || 0)
      } else {

        const lyricBottom = lyricEnd(lyricSize, lyricLineCount) + verseGap

        const lineHasExt = renderNotation === 'jianpu' && idxs.some(i => {
          const extMeasure = extMeasureByParentId.get(measures[i].id)
          return !!extMeasure && extMeasure.notes.some(note => !note.chordHolder)
        })
        const lineHasLyric = idxs.some(i => measures[i].notes.some(note => !!note.lyric))
        const extSpace = lineHasExt ? (lineHasLyric ? EXT_OFFSET_LYRIC : EXT_OFFSET_PLAIN) + 17 + 12 + 53 : 0
        const nextIdxs = rows[line + 1] || []

        const nextHasChord = nextIdxs.some(i => measures[i].notes.some(note => !!note.chordSymbol))
        const chordSpace = nextHasChord && lyricLineCount > 0
          ? 34 + Math.round(((lyricLineCount - 1) * 16 + 18) * lyricScale) + 12 + 31 + chordBoxHeightOf(document.score.chordBox.fontSize)
          : 0

        const melodyBandOnLine = layerParts.length > 0 && (melodyBandEverywhere || idxs.some(i => melodyContentById.get(measures[i].id) === true))
        const tabSpace = renderNotation === 'tab'
          ? TAB_ROW_STEP + Math.max(0, verseDepth - 25) + Math.max(0, ...nextIdxs.map(i => tabExtra(measures[i])))

            + (layerParts.length
              ? (melodyBandOnLine ? MELODY_BAND : MELODY_BAND_REST_ONLY) + (melodyBandOnLine ? Math.max(0, lyricLineCount - 1) * MELODY_LYRIC_STEP : 0)
              : 0)
          : 0
        let autoRowStep = 0
        if (renderNotation === 'jianpu') {

          const noteTypeUnderline = (type: EditorNote['type']) => type === 'eighth' ? 1 : type === '16th' ? 2 : type === '32nd' ? 3 : type === '64th' ? 4 : 0
          let contentBottom = 0
          let lineLyricRows = 0
          for (const i of idxs) {
            const measure = measures[i]
            const tonic = measureTonic.get(measure.id)
            const maxUnderline = Math.max(0, ...measure.notes.map(n => noteTypeUnderline(n.type)))
            const lowDotBase = maxUnderline === 0 ? 12.3 : 4 + (maxUnderline - 1) * 3.4 + 8.3
            for (const note of measure.notes) {
              if (note.kind === 'note' && !padSymbolFor(percussionKind, note)) {
                const view = document.toJianpu(note, displayTonic(tonic))
                const lowDots = Math.max(0, -view.octaveDot)
                if (lowDots > 0) contentBottom = Math.max(contentBottom, lowDotBase + (lowDots - 1) * 5.3 + 2)
              }
              const lyricRows = Math.max(note.lyric ? 1 : 0, note.lyricLines.length)
              if (lyricRows > 0) lineLyricRows = Math.max(lineLyricRows, lyricRows)
              const bottomOrnaments = note.ornaments.filter(ornament => (ORNAMENT_SLOT[ornament] || 'top') === 'bottom').length
              if (bottomOrnaments > 0) {
                const lane = lowerMarkOffset(lyricRows, padSymbolFor(percussionKind, note) ? 0 : Math.max(0, -document.toJianpu(note, displayTonic(tonic)).octaveDot), lowDotBase, maxUnderline, lyricSize) + (lyricRows ? verseGap : 0)
                contentBottom = Math.max(contentBottom, lane + (bottomOrnaments - 1) * ORNAMENT_STACK_STEP + 9)
              }
            }
            const extMeasure = extMeasureByParentId.get(measure.id)
            if (extMeasure && extMeasure.notes.some(note => !note.chordHolder)) {
              const extY = lineHasLyric ? EXT_OFFSET_LYRIC : EXT_OFFSET_PLAIN
              const extMaxUnderline = Math.max(0, ...extMeasure.notes.map(n => noteTypeUnderline(n.type)))
              const extLowDotBase = extMaxUnderline === 0 ? 10.5 : 3.2 + (extMaxUnderline - 1) * 2.8 + 7
              let extLower = extMaxUnderline > 0 ? 3.2 + (extMaxUnderline - 1) * 2.8 + 0.75 : 4.4
              for (const note of extMeasure.notes) {
                if (note.chordHolder || note.kind !== 'note') continue
                const view = document.toJianpu(note, displayTonic(tonic))
                const lowDots = Math.max(0, -view.octaveDot)
                if (lowDots > 0) extLower = Math.max(extLower, extLowDotBase + (lowDots - 1) * 4.6 + 1.8)
              }
              contentBottom = Math.max(contentBottom, extY + extLower)
            }
          }
          if (lineLyricRows > 0) {
            const lastLyricBaseline = verseGap + lyricStart(lyricSize) + (lineLyricRows - 1) * lyricStep(lyricSize)
            contentBottom = Math.max(contentBottom, lastLyricBaseline + lyricSize * 0.34)
          }

          if (splitParts.length) {
            const splitOnLine = idxs.flatMap(i => {
              const parent = flowPartOfMeasure.get(measures[i].id)
              if (!parent) return []
              const ownIdx = parent.measures.findIndex(m => m.id === measures[i].id)
              return splitParts.filter(child => child.splitParent === parent.id && child.splitRange
                && ownIdx >= child.splitRange.start && ownIdx <= child.splitRange.end)
            })
            if (splitOnLine.length) {
              let maxChildren = 1
              for (const child of splitOnLine) {
                const same = splitOnLine.filter(other => other.splitParent === child.splitParent
                  && other.splitRange?.start === child.splitRange?.start && other.splitRange?.end === child.splitRange?.end)
                maxChildren = Math.max(maxChildren, same.length)
              }
              const base = rowHasLyric ? SPLIT_ROW_BASE_LYRIC : SPLIT_ROW_BASE
              contentBottom = Math.max(contentBottom, base + (maxChildren - 1) * SPLIT_ROW_STEP + 22)
            }
          }

          const nextTop = rowTopWithAnnotationsOf(nextIdxs)
          autoRowStep = contentBottom + JIANPU_ROW_GAP - nextTop
        }
        rowY += Math.max(ROW_STEP, depth + 66, lift, lyricBottom + 37, tabSpace, extSpace, chordSpace, autoRowStep) + lineExtra + (rowGrow[line] || 0)
      }
    })
    const result = measures.map(m => placed.get(m.id)!).filter(Boolean)

    if (splitParts.length) {
      for (const child of splitParts) {
        const parent = document.getPart(child.splitParent || '')
        const range = child.splitRange
        if (!parent || !range) continue
        const siblings = splitParts.filter(other => other.splitParent === parent.id && other.splitRange
          && other.splitRange.start === range.start && other.splitRange.end === range.end)
          .sort((a, b) => (a.splitOrder || 0) - (b.splitOrder || 0))
        const order = Math.max(0, siblings.findIndex(other => other.id === child.id))
        for (let idx = Math.max(0, range.start); idx <= Math.min(range.end, parent.measures.length - 1); idx++) {
          const parentMeasure = parent.measures[idx]
          const parentPlaced = placed.get(parentMeasure.id)
          const childMeasure = child.measures[idx]
          if (!parentPlaced || !childMeasure) continue
          const base = rowLyricById.get(parentMeasure.id) ? SPLIT_ROW_BASE_LYRIC : SPLIT_ROW_BASE
          result.push({
            ...childMeasure,
            x: parentPlaced.x,
            y: parentPlaced.y + base + order * SPLIT_ROW_STEP,
            width: parentPlaced.width,
            beatWidth: parentPlaced.beatWidth,
            unitX: parentPlaced.unitX,
            beatGap: parentPlaced.beatGap,
            splitChild: true,
          })
        }
      }
    }

    if (freeParts.length) {
      for (const part of freeParts) {
        const style = part.freeStyle || { fontSize: 22, color: '#4f46e5' }
        const origin = part.freePosition
        const drag = freeDrag && freeDrag.partId === part.id
          ? { x: origin.x + freeDrag.dx, y: origin.y + freeDrag.dy }
          : origin
        const startX = Math.max(6, drag.x)
        const rowStartY = Math.max(20, drag.y) + 48
        const maxWidth = Math.max(240, 1140 - startX - 40)
        const unitX = 26
        const beatGap = 8
        const FREE_FIXED = STUDIO_NOTE_PAD + STUDIO_MEASURE_TAIL
        let x = 0
        let row = 0
        for (const measure of part.measures) {
          const unitsOf = measureUnitsOf(measure, document.score.beats, noteRatio)
          const gaps = Math.max(0, measureBeatsOf(measure, document.score.beats) - 1)
          const width = Math.max(90, unitsOf * unitX + FREE_FIXED + gaps * beatGap)
          if (x > 0 && x + width > maxWidth) { x = 0; row += 1 }
          result.push({
            ...measure,
            x: startX + x,
            y: rowStartY + row * 74,
            width,
            beatWidth: 48,
            unitX,
            beatGap,
            free: true,
            freeFontSize: style.fontSize,
            freeColor: style.color,
          })
          x += width
        }
      }
    }
    return result

  }, [document, activePartId, version, studio, renderNotation, lyricScale, chordBoxExtra, extMeasureByParentId, freeDrag, rowGrow, melodyBandEverywhere])

  const tonicByMeasureId = useMemo(() => {
    const map = new Map<string, string>()
    // A rendered system interleaves parts. Resolve each part in musical order,
    // including offscreen bars and local key changes in extension voices.
    for (const part of document.partsList()) {
      let fifths = document.score.fifths
      const parent = part.extensionParent ? document.getPart(part.extensionParent) : undefined
      part.measures.forEach((measure, index) => {
        fifths = measure.keyChange ?? parent?.measures[index]?.keyChange ?? fifths
        map.set(measure.id, KEY_BY_FIFTHS[fifths] || document.score.tonic)
      })
    }
    return map
  }, [document, version])
  const keyboardMeasureId = inputCursor?.measureId ?? (selected ? document.noteMeasure(selected.id)?.id : undefined)
  const keyboardTonic = tonicByMeasureId.get(keyboardMeasureId ?? '') ?? document.score.tonic

  const jianpuSharedLayouts = useMemo(() => {
    void version
    const map = new Map<string, ReturnType<typeof beatSharedLayout>>()
    if (renderNotation !== 'jianpu' && !mixedPartRows().length) return map
    for (const placed of layout) {
      const extMeasure = extMeasureByParentId.get(placed.id)
      if (!extMeasure || !sharedLayoutEligible(placed, extMeasure)) continue
      const beats = Math.max(1, Math.round(measureBeatsOf(placed, document.score.beats)))
      map.set(placed.id, beatSharedLayout([placed.notes, extMeasure.notes], beats, placed.unitX, placed.beatGap))
    }
    return map

  }, [document, version, layout, extMeasureByParentId, renderNotation])

  // Align simultaneous onsets in compound meters. Durations are measured
  // in quarter notes, while the notated beat spans three eighths.
  const compoundOffsets = useMemo(() => {
    const result = new Map<string, number[]>()
    const columns = new Map<string, Placed[]>()
    for (const m of layout) {
      const meter = metersById.get(m.id)
      if (!meter || beatLayout(meter.beats, meter.beatType).unit !== 1.5 || m.free || m.splitChild ||
          jianpuSharedLayouts.has(m.id) || graceExtraOf(m)) continue
      const key = m.line + '/' + m.number + '/' + m.x
      const list = columns.get(key) || []
      list.push(m)
      columns.set(key, list)
    }
    for (const bars of columns.values()) {
      const times = bars.map(m => {
        let t = 0
        return m.notes.map(n => {
          const onset = Math.round(t * 1e6) / 1e6
          t += layoutBeatsOf(n)
          return onset
        })
      })
      const onsets = [...new Set(times.flat())].sort((a,b) => a - b)
      if (!onsets.length) continue
      const lead = bars[0].leadX || (bars.some(m => meterChanges.has(m.id)) ? 10 : 0)
      const weights = onsets.map((t, i) => {
        const end = onsets[i+1] ?? measureBeats(bars[0])
        return Math.max(0.72, Math.sqrt(Math.max(0, end - t))) + (end % 1.5 === 0 ? 0.28 : 0)
      })
      const unit = Math.max(0, bars[0].width - STUDIO_NOTE_PAD - lead) / weights.reduce((a,b) => a+b, 0)
      const offsets = new Map<number, number>()
      let x = STUDIO_NOTE_PAD + lead
      onsets.forEach((t, i) => {
        offsets.set(t,x)
        x += weights[i] * unit
      })
      bars.forEach((bar,i) => result.set(bar.id,times[i].map(t => offsets.get(t)!)))
    }
    return result
  }, [layout, metersById, meterChanges, jianpuSharedLayouts])
  const offsetsOfPlaced = (measure: Placed): number[] => {
    const compound = compoundOffsets.get(measure.id)
    if (compound) return compound
    const leadX = measure.leadX || 0
    const shared = jianpuSharedLayouts.get(measure.id)
    return shared
      ? shared.offsets[0].map(x => x + leadX)
      : noteXOffsets(measure.notes, measure.unitX, measure.beatGap, measureBeats(measure), leadX)
  }

  type JianpuExtRow = {
    key: string
    partId: string
    parent: Placed
    parentNumber: string
    measure: EditorMeasure
    y: number
    offsets: number[]
    extraLineOffsets: number[][]
    hasContent: boolean
  }

  const jianpuExtRows = useMemo<JianpuExtRow[]>(() => {
    void version
    if (renderNotation !== 'jianpu' || mixedPartRows().length) return []
    const rows: JianpuExtRow[] = []
    const lineLyrics = new Map<number, boolean>()
    for (const measure of layout) {
      lineLyrics.set(measure.y, (lineLyrics.get(measure.y) || false) || measure.notes.some(note => !!note.lyric))
    }
    const parts = document.partsList().filter(part => part.visible && part.melodyKind === 'extension')
    for (const part of parts) {
      const parent = document.getPart(part.extensionParent)
      if (!parent || !parent.visible || parent.notation !== 'jianpu') continue
      part.measures.forEach((extMeasure, index) => {
        const parentMeasure = parent.measures[index]
        if (!parentMeasure) return
        const placed = layout.find(item => item.id === parentMeasure.id)
        if (!placed) return
        const shared = jianpuSharedLayouts.get(placed.id)
        const beats = measureBeatsOf(extMeasure, document.score.beats)
        const offsets = shared
          ? shared.offsets[1]
          : columnLayout(extMeasure.notes, placed.unitX, placed.beatGap, beats).xs
        const extraLineOffsets = shared
          ? shared.extraLineOffsets[1]
          : extMeasure.notes.map(() => [] as number[])
        const hasLyric = lineLyrics.get(placed.y) || false
        rows.push({
          key: `${part.id}-${extMeasure.id}`,
          partId: part.id,
          parent: placed,
          parentNumber: String(parentMeasure.number),
          measure: extMeasure,
          y: placed.y + (hasLyric ? EXT_OFFSET_LYRIC : EXT_OFFSET_PLAIN),
          offsets,
          extraLineOffsets,
          hasContent: extMeasure.notes.some(note => !note.chordHolder),
        })
      })
    }
    return rows

  }, [document, version, layout, renderNotation, jianpuSharedLayouts])

  const stackedRenderParts = stackedJianpuParts()
  const stackLines = new Map<number, Set<number>>()
  if (studio && stackedRenderParts.length >= 2) {
    for (const measure of layout) {
      if (measure.line === undefined) continue
      const positions = stackLines.get(measure.line) ?? new Set<number>()
      positions.add(measure.y)
      stackLines.set(measure.line, positions)
    }
  }
  const stackBraceRows = (() => {
    const rows: { x: number; top: number; bottom: number }[] = []
    for (const positions of stackLines.values()) {
      const chunk = Array.from(positions).sort((a, b) => a - b)
      if (chunk.length) {
        const lineStart = layout.filter(item => item.y === chunk[0])
        const firstX = lineStart.length ? Math.min(...lineStart.map(item => item.x)) : STUDIO_SIDE_INDENT
        rows.push({
          x: Math.max(6, firstX - 11),

          top: chunk[0] - JIANPU_BRACKET.inkHeight - JIANPU_BRACKET.heightAboveInk,
          bottom: chunk[chunk.length - 1] + JIANPU_BRACKET.heightBelowBase,
        })
      }
    }
    return rows
  })()

  const staffRenderParts = stackedStaffParts()
  const staffRenderGroups = renderNotation === 'staff' && studio && staffRenderParts.length >= 2
    ? staffRenderParts.map(part => {
        const ids = new Set(part.measures.map(measure => measure.id))
        return { part, measures: layout.filter(measure => ids.has(measure.id)) }
      }).filter(group => group.measures.length > 0)
    : []
  const staffGrandSystems = (() => {
    if (!studio || staffRenderGroups.length < 2) return [] as { top: Placed[]; bottom: Placed[] }[]
    const topMeasures = staffRenderGroups[0].measures
    const bottomMeasures = staffRenderGroups[staffRenderGroups.length - 1].measures
    const gapOffset = GRAND_STAFF_GAP * (staffRenderGroups.length - 1)
    const systems: { top: Placed[]; bottom: Placed[] }[] = []
    topMeasures.forEach(measure => {
      const last = systems[systems.length - 1]
      if (last && Math.abs(last.top[0].y - measure.y) < 1) last.top.push(measure)
      else systems.push({ top: [measure], bottom: [] })
    })
    systems.forEach(system => {
      const targetY = system.top[0].y + gapOffset
      system.bottom = system.top.map(topMeasure => bottomMeasures.find(m => Math.abs(m.y - targetY) < 1 && Math.abs(m.x - topMeasure.x) < 0.5)).filter((m): m is Placed => Boolean(m))
    })
    return systems
  })()
  const GRAND_BRACE_LOCAL = 'M15 0 Q4 6 8 24 Q13 43 1 50 Q13 57 8 76 Q4 94 15 100 Q6 90 12 72 Q17 56 6 50 Q17 44 12 28 Q6 10 15 0Z'

  const mixedRows = mixedPartRows()
  const mixedMode = mixedRows.length > 0
  // Keep a single background behind all staves of the same system.
  const systemBands = useMemo(() => {
    if (!studio || chordScore || !document.score.style.lineOverrides.some(rule => rule.background)) return []
    const rows = new Map<number, { number: string; top: number; bottom: number }>()
    for (const m of layout) {
      if (m.free || m.line === undefined) continue
      const row = rows.get(m.line) || { number: String(m.number), top: m.y, bottom: m.y }
      row.top = Math.min(row.top, m.y)
      row.bottom = Math.max(row.bottom, m.y)
      rows.set(m.line, row)
    }
    const systems = Array.from(rows.values()).sort((a,b) => a.top - b.top)
    return systems.flatMap((row,i) => {
      const fill = document.score.style.lineOverrides.find(rule => String(rule.measureNumber) === row.number)?.background
      if (!fill) return []
      const prev = systems[i-1], next = systems[i+1]
      const bottom = row.bottom + (renderNotation === 'tab' ? 90 : 50)
      const top = row.top - 34
      const y = prev ? Math.max(top, (prev.bottom + row.top)/2) : top
      const end = next ? Math.min(bottom,(next.top + row.bottom)/2) : bottom
      return [{ y, height: Math.max(0,end-y), fill }]
    })
  }, [layout, studio, chordScore, document, version, renderNotation])
  const jianpuLayout = mixedMode ? layout.filter(measure => measure.row?.notation === 'jianpu') : layout

  const ranges = new Map<string, SlideEnd>()
  const slideTargets = new Set<string>()
  const spanEnds = new Map<string, { x: number; y: number; left: number; right: number; target: EditorNote }>()
  if (studio && (renderNotation === 'jianpu' || mixedMode) && !chordScore) {
    const placed = new Map(jianpuLayout.map(m => [m.id, m]))
    for (const part of document.partsList()) {
      if (part.measures.some(m => m.notes.some(n => n.hairpinSteps))) {
        const rows = part.measures.flatMap(m => placed.get(m.id) ?? [])
        const points = new Map<string, number>()
        for (const row of rows) {
          const offsets = offsetsOfPlaced(row)
          row.notes.forEach((n, i) => points.set(n.id, row.x + offsets[i]))
        }
        rangedHairpins(rows, points).forEach((v, k) => ranges.set(k, v))
      }
      const waiting = new Map<number, { id: string; right: number; slide: boolean }>()
      for (const m of part.measures) {
        const row = placed.get(m.id)
        if (!row || !m.notes.length) { waiting.clear(); continue }
        let offsets: number[] | undefined
        m.notes.forEach((n, i) => {
          const start = waiting.get(n.voice)
          if (start && n.kind !== 'rest') {
            offsets ??= offsetsOfPlaced(row)
            if (start.slide) slideTargets.add(n.id)
            spanEnds.set(start.id, { x: row.x + offsets[i], y: row.y, left: row.x - 10, right: start.right, target: n })
          }
          if (n.kind !== 'rest' && n.ornaments.some(id => SLIDE_MARKS.has(id) || HAIRPIN_MARKS.has(id))) {
            waiting.set(n.voice, { id: n.id, right: row.x + row.width - 12, slide: n.ornaments.some(id => SLIDE_MARKS.has(id)) })
          } else waiting.delete(n.voice)
        })
      }
    }
  }
  const mixedStaffViews = mixedMode
    ? mixedRows.filter(row => row.notation === 'staff').map(row => ({
        row,
        measures: layout.filter(measure => measure.row?.key === row.key),
      }))
    : []
  const mixedSystems = (() => {
    if (!mixedMode || !studio) return [] as { rows: { row: MixedRowPlan; measures: Placed[] }[] }[]
    const rowChunks = mixedRows.map(row => {
      const chunks: Placed[][] = []
      layout.filter(measure => measure.row?.key === row.key).forEach(measure => {
        const last = chunks[chunks.length - 1]
        if (last && Math.abs(last[0].y - measure.y) < 1) last.push(measure)
        else chunks.push([measure])
      })
      return chunks
    })
    const systemCount = Math.max(0, ...rowChunks.map(chunks => chunks.length))
    return Array.from({ length: systemCount }, (_, systemIndex) => ({
      rows: mixedRows.map((row, rowIndex) => ({
        row,
        measures: rowChunks[rowIndex]?.[systemIndex] || [],
      })).filter(entry => entry.measures.length > 0),
    }))
  })()

  const mixedSystemColumns = (system: { rows: { row: MixedRowPlan; measures: Placed[] }[] }) => {
    if (!system.rows.length) return null
    const lastMeasures = system.rows.map(entry => entry.measures[entry.measures.length - 1])
    const left = Math.min(...system.rows.flatMap(entry => entry.measures.slice(0, 1).map(m => entry.row.notation === 'jianpu' ? m.x - 12 : m.x)))
    const right = Math.max(...lastMeasures.map((m, index) => system.rows[index].row.notation === 'jianpu' ? m.x + m.width - 12 : m.x + m.width))
    return { left, right, topRow: system.rows[0].measures[0], bottomRow: lastMeasures[lastMeasures.length - 1] }
  }

  const freePartsVisible = renderNotation === 'jianpu' && studio && !mixedMode
    ? document.partsList().filter(part => part.melodyKind === 'free' && part.notation === 'jianpu' && partInActiveScope(part))
    : []
  const splitGroups = (() => {
    if (!studio || renderNotation !== 'jianpu' || mixedMode) return [] as {
      key: string; parentId: string; start: number; end: number; children: EditorPart[]
      segments: { x: number; top: number; bottom: number }[]
    }[]
    const children = document.partsList().filter(part => !!part.splitParent && part.visible && partInActiveScope(part) && part.splitRange)
    const groups = new Map<string, EditorPart[]>()
    children.forEach(part => {
      const range = part.splitRange!
      const key = `${part.splitParent}:${range.start}:${range.end}`
      const list = groups.get(key) || []
      list.push(part)
      groups.set(key, list)
    })
    const result: { key: string; parentId: string; start: number; end: number; children: EditorPart[]; segments: { x: number; top: number; bottom: number }[] }[] = []
    for (const [key, rawChildren] of groups) {
      const parentId = rawChildren[0].splitParent || ''
      const range = rawChildren[0].splitRange!
      const parent = document.getPart(parentId)
      if (!parent) continue
      const rangeIds = new Set(parent.measures.slice(Math.max(0, range.start), Math.min(parent.measures.length, range.end + 1)).map(m => m.id))
      const placedList = layout.filter(m => rangeIds.has(m.id))
      if (!placedList.length) continue

      const byY = new Map<number, Placed[]>()
      placedList.forEach(m => {
        const list = byY.get(m.y) || []
        list.push(m)
        byY.set(m.y, list)
      })
      const sortedChildren = [...rawChildren].sort((a, b) => (a.splitOrder || 0) - (b.splitOrder || 0))
      const segments = [...byY.entries()].sort((a, b) => a[0] - b[0]).map(([y, list]) => {
        const xFirst = Math.min(...list.map(m => m.x))
        const hasLyric = list.some(m => m.notes.some(n => !!n.lyric))
        const base = hasLyric ? SPLIT_ROW_BASE_LYRIC : SPLIT_ROW_BASE
        return {
          x: Math.max(6, xFirst - 11),
          top: y - 24,
          bottom: y + base + Math.max(0, sortedChildren.length - 1) * SPLIT_ROW_STEP + 14,
        }
      })
      result.push({ key, parentId, start: range.start, end: range.end, children: sortedChildren, segments })
    }
    return result
  })()

  const melodyLayer = useMemo<{ partId: string; measures: Placed[] }[]>(() => {
    void version
    if (renderNotation !== 'tab') return []
    const layerParts = document.partsList().filter(part => part.visible
      && part.melodyKind === 'extension'
      && (activePartId === null || activePartId === 'all' || part.id === activePartId || part.extensionParent === activePartId))
    return layerParts.map(part => {
      const parent = document.getPart(part.extensionParent)
      if (!parent) return null
      const placed = part.measures.map((measure, index) => {
        const parentMeasure = parent.measures[index]
        const anchor = parentMeasure ? layout.find(item => item.id === parentMeasure.id) : undefined
        if (!anchor) return null
        return {
          ...measure,
          x: anchor.x, y: anchor.y + MELODY_DROP, width: anchor.width,
          beatWidth: anchor.beatWidth, unitX: anchor.unitX, beatGap: anchor.beatGap,
        }
      }).filter((measure): measure is Placed => Boolean(measure))
      return placed.length ? { partId: part.id, measures: placed } : null
    }).filter((layer): layer is { partId: string; measures: Placed[] } => Boolean(layer))
  }, [document, version, layout, renderNotation, activePartId])

  const melodyHasLyrics = melodyLayer.some(layer => layer.measures.some(m => m.notes.some(note => note.lyric || note.lyricLines.length)))
  const melodyLyricLines = Math.max(1, document.score.lyricLineCount,
    ...melodyLayer.flatMap(layer => layer.measures.flatMap(m => m.notes.map(note => note.lyricLines.length))))
  const showMelodyLyricBand = studio && !previewMode && melodyLayer.length > 0 && (toolTab === 'text' || melodyHasLyrics)

  const melodyRowsWithContent = useMemo(() => {
    const rows = new Set<number>()
    for (const layer of melodyLayer) for (const item of layer.measures) {
      if (item.notes.some(note => note.kind === 'note' || note.lyric || note.lyricLines.length)) rows.add(item.y)
    }
    return rows
  }, [melodyLayer])
  const melodyBandDrawnAt = (y: number) => melodyBandEverywhere || melodyRowsWithContent.has(y)

  const measureTargetId = (selectedId ? document.noteMeasure(selectedId)?.id : undefined) || inputCursor?.measureId || document.measuresList()[0]?.id || null
  const [measureBarPos, setMeasureBarPos] = useState<{ left: number; top: number } | null>(null)
  const scoreSvgRef = useRef<SVGSVGElement | null>(null)
  const ownsKeyboard = useRef<boolean | null>(null)
  useEffect(() => {
    const activate = (event: Event) => {
      const root = scoreSvgRef.current?.closest('.editor-card')
      ownsKeyboard.current = !!root?.contains(event.target as Node)
    }
    window.addEventListener('pointerdown', activate, true)
    window.addEventListener('focusin', activate, true)
    return () => {
      window.removeEventListener('pointerdown', activate, true)
      window.removeEventListener('focusin', activate, true)
    }
  }, [])
  const acceptsShortcut = (event: KeyboardEvent) => {
    const root = scoreSvgRef.current?.closest('.editor-card')
    const target = event.target
    if (!root || root.closest('[inert]') || event.defaultPrevented || event.isComposing || event.keyCode === 229) return false
    if (target instanceof HTMLElement && target.isContentEditable) return false
    if (target instanceof Element && target !== window.document.body) return root.contains(target)
    return ownsKeyboard.current ?? (window.document.querySelectorAll('.editor-card').length === 1)
  }

  const zoomContainer = useRef<HTMLDivElement | null>(null)
  const [fitScale, setFitScale] = useState(1)
  const [readZoom, setReadZoom] = useState(1)

  const canvasZoom = studio && previewMode ? fitScale * readZoom : previewZoom
  useLayoutEffect(() => {
    const el = zoomContainer.current
    if (!el || !studio || !previewMode) return
    const fit = () => setFitScale(Math.min(1, Math.max(1, el.clientWidth - 20) / 1040))
    fit()
    const observer = new ResizeObserver(fit)
    observer.observe(el)
    return () => observer.disconnect()
  }, [studio, previewMode])
  useEffect(() => {
    const recompute = () => {
      if (!studio || toolTab !== 'measure' || previewMode) {
        // Avoid queuing a passive update on every keystroke when the bar is already closed.
        if (measureBarPos !== null) setMeasureBarPos(null)
        return
      }
      const svg = scoreSvgRef.current
      const target = layout.find(measure => measure.id === measureTargetId)
      if (!svg || !target) { setMeasureBarPos(null); return }
      const box = svg.getBoundingClientRect()
      const scale = box.width / 1140

      setMeasureBarPos({ left: box.left + (target.x - 12) * scale, top: box.top + (target.y - 26) * scale - 45 })
    }
    recompute()
    window.addEventListener('resize', recompute)
    return () => window.removeEventListener('resize', recompute)
  }, [studio, toolTab, previewMode, measureTargetId, layout])

  useLayoutEffect(() => {
    const svg = scoreSvgRef.current
    if (!svg || (renderNotation !== 'jianpu' && !mixedMode)) return
    spreadOrnaments(svg)
    let cancelled = false
    void window.document.fonts?.ready.then(() => { if (!cancelled) spreadOrnaments(svg) })
    return () => { cancelled = true }
  }, [document, version, layout, renderNotation, lyricScale, chordBoxExtra, activePartId, mixedMode])

  const rowGapGuard = useRef<{ deps: unknown[]; trail: number[][]; passes: number; frozen: boolean }>({ deps: [], trail: [], passes: 0, frozen: false })
  useLayoutEffect(() => {
    const svg = scoreSvgRef.current
    if (!svg || !studio) { if (rowGrow.length) setRowGrow([]); return }

    const inputs: unknown[] = [document, version, renderNotation, lyricScale, chordBoxExtra, activePartId, mixedMode, melodyBandEverywhere]
    if (rowGapGuard.current.deps.length !== inputs.length || rowGapGuard.current.deps.some((item, i) => item !== inputs[i])) {
      rowGapGuard.current = { deps: inputs, trail: [], passes: 0, frozen: false }
    }
    const sameRows = (a: number[], b: number[]) => a.length === b.length && a.every((value, i) => Math.abs(value - b[i]) <= 0.26)
    let cancelled = false
    const measure = () => {
      if (cancelled || rowGapGuard.current.frozen) return
      const placed: RowGapPlaced[] = layout.map(item => (item.free ? { id: item.id, y: item.y, skip: true } : { id: item.id, y: item.y, line: item.line }))

      for (const layer of melodyLayer) for (const item of layer.measures) placed.push({ id: item.id, y: item.y })

      const reserve = melodyLayer.flatMap(layer => {
        const seen = new Set<number>()
        return layer.measures.filter(item => !seen.has(item.y) && seen.add(item.y) && (melodyBandEverywhere || melodyRowsWithContent.has(item.y))).map(item => ({
          id: item.id, top: item.y + MELODY_LYRIC_TOP,
          bottom: item.y + MELODY_LYRIC_TOP + (Math.max(1, melodyLyricLines) - 1) * MELODY_LYRIC_STEP + MELODY_LYRIC_H,
        }))
      })
      const next = measureRowGrowth(svg, { placed, prevExtra: rowGrow, reserve, gap: STUDIO_ROW_GAP + lineExtra })
      if (!next) { rowGapGuard.current.trail = []; return }
      const guard = rowGapGuard.current
      const loopAt = guard.trail.findIndex(state => sameRows(state, next))
      if (loopAt >= 0) {
        const states = [...guard.trail.slice(loopAt), rowGrow]
        const safest = states[0].map((_, i) => Math.max(...states.map(state => state[i] || 0)))
        guard.frozen = true
        if (!sameRows(safest, rowGrow)) setRowGrow(safest)
        return
      }
      guard.passes += 1
      if (guard.passes > 24) { guard.frozen = true; return }
      guard.trail.push(rowGrow)
      if (guard.trail.length > 6) guard.trail.shift()
      setRowGrow(next)
    }
    measure()
    void window.document.fonts?.ready.then(() => { if (!cancelled) measure() })
    return () => { cancelled = true }
  }, [document, version, lineExtra, layout, melodyLayer, melodyRowsWithContent, melodyBandEverywhere, melodyLyricLines, renderNotation, lyricScale, chordBoxExtra, activePartId, mixedMode, rowGrow, previewMode, studio])

  const tabStandby = !studio || renderNotation !== 'tab' || showRhythmPanel ? null
    : inputMode === 'midi' ? 'MIDI 输入 · 连接设备后弹奏即可录入；点上方「吉他 / 钢琴 / 键盘」切回屏幕输入'
      : toolTab === 'chord' ? '和弦编辑中 · 底部让给和弦编辑器，点「音符」页签回到指板'
        : null

  const rhythmMissingChordBeat = (() => {
    const target = document.measuresList().find(measure => measure.id === measureTargetId)
    if (!target || target.notes.some(note => note.chordSymbol)) return null
    const beatOf = (index: number) => Math.floor(target.notes.slice(0, index).reduce((sum, item) => sum + heldBeatsOf(item), 0) + 1e-6)
    const selectedIndex = selectedId ? target.notes.findIndex(note => note.id === selectedId) : -1
    const slot = selectedIndex >= 0 ? beatOf(selectedIndex)
      : inputCursor && inputCursor.measureId === target.id ? inputCursor.slot
        : 0
    return Math.min(Math.max(1, slot + 1), Math.max(1, document.score.beats))
  })()

  const lineBreaks = layout.reduce((count, measure, index) => count + (index > 0 && measure.y < layout[index - 1].y ? 1 : 0), 0)
  const fontStyle = (key: 'title' | 'subtitle' | 'note' | 'lyric' | 'chord' | 'header' | 'annotation') => {
    const font = document.score.style.fonts[key]
    return font ? {
      fontFamily: font.family, fontSize: font.size,
      fontWeight: font.weight, fill: font.color, fontStyle: font.italic ? 'italic' as const : undefined,
    } : undefined
  }
  const lineMarkRows = Math.max(1, document.score.lyricLineCount, ...document.allNotes().map(note => note.lyricLines.length))
  const pageCount = 1 + lineBreaks
  const lastResetIndex = layout.reduce((last, measure, index) => index > 0 && measure.y < layout[index - 1].y ? index : last, 0)
  const lastPageY = layout.slice(lastResetIndex).map(measure => measure.y)
  const linesOnLastPage = lastPageY.length ? new Set(lastPageY).size : 1
  const pageHeight = pageCount === 1 ? Math.max(studio ? 640 : 280, linesOnLastPage * (studio ? 86 : 140) + (studio ? 300 : 120)) : 6 * 140 + 120

  const layoutMaxY = layout.reduce((max, item) => Math.max(max, item.y), 0) || 410

  const lastMelodyBandDrawn = melodyLayer.some(layer => layer.measures.some(item => item.y - MELODY_DROP === layoutMaxY && melodyBandDrawnAt(item.y)))
  const svgHeight = studio

    ? Math.max(640, layoutMaxY + 200,
      layoutMaxY + (melodyLayer.length && lastMelodyBandDrawn ? MELODY_DROP + melodyLyricBlockHeight(melodyLyricLines) + 110 : 0))
    : pageCount === 1 ? pageHeight : (pageCount - 1) * pageHeight + linesOnLastPage * 140 + 120
  const issues = document.validate()

  const studioScoreHeadLeft = renderNotation === 'tab'
    ? STUDIO_SIDE_INDENT
    : Math.max(6, STUDIO_SIDE_INDENT - 11)

  const setFreeMelody = () => {
    const selectedNote = selectedId ? document.getNote(selectedId) : undefined
    const selectedPartId = selectedNote
      ? document.noteMeasure(selectedNote.id)?.id
      : undefined
    const selectedPart = selectedPartId
      ? document.partsList().find(p => p.measures.some(m => m.id === selectedPartId))
      : undefined

    const part = (activePartId && activePartId !== 'all' ? document.getPart(activePartId) : undefined)
      || (selectedPart && selectedPart.melodyKind !== 'extension' && !selectedPart.splitParent ? selectedPart : undefined)
      || document.partsList().find(p => p.visible && p.melodyKind === 'normal' && !p.splitParent)
      || document.partsList().find(p => p.visible && p.melodyKind === 'free')
    if (!part) return
    if (part.melodyKind === 'free') {
      run(document.setMelodyKind(part.id, 'normal'))
      setFreeSelectedId(null)
      setFreeDragMode(false)
      setStatus('已取消自由旋律')
      return
    }
    const first = layout.find(m => m.id.startsWith(`${part.id}-m`))
    const isDefaultPos = part.freePosition.x === 40 && part.freePosition.y === 40
    run(isDefaultPos && first
      ? document.setFreeMelody(part.id, first.x + 6, first.y - 76)
      : document.setMelodyKind(part.id, 'free'))
    setFreeSelectedId(part.id)
    setFreeDragMode(false)
    setStatus('已设为自由旋律（可拖动位置 / 设置字号颜色 / 复制）')
  }

  const splitVoiceHere = () => {
    if (previewMode) return
    if (renderNotation !== 'jianpu' || chordScore || (!percussionKind && document.score.scoreType !== 'jianpu')) {
      setStatus('当前谱式不支持拆分声部（仅标准简谱）')
      return
    }
    const targetId = (selected ? document.noteMeasure(selected.id)?.id : undefined) || inputCursor?.measureId || currentMeasureId() || document.measuresList()[0]?.id
    const measure = targetId ? document.measuresList().find(m => m.id === targetId) : undefined
    if (!measure) { setStatus('请先选中要拆分的小节'); return }
    const parent = document.partsList().find(part => part.measures.some(m => m.id === measure.id))
    if (!parent || parent.melodyKind !== 'normal' || parent.splitParent || parent.notation !== 'jianpu') {
      setStatus('请先选中简谱主声部里的小节')
      return
    }
    const idx = parent.measures.findIndex(m => m.id === measure.id)
    const existing = document.partsList().filter(part => part.splitParent === parent.id && part.splitRange
      && idx >= part.splitRange.start && idx <= part.splitRange.end)
    if (existing.length >= 2) { setStatus('每段最多可拆分为三个声部'); return }
    const range = existing[0]?.splitRange || { start: idx, end: idx }
    run(document.addSplitVoice(parent.id, range.start, range.end, existing.length ? `拆分声部 ${existing.length + 1}` : '拆分声部'))
    setStatus('已拆分声部：在下方声部点拍录第二声部，左侧浮条可设置/取消拆分')
  }

  const openSplitSettings = (parentId: string, start: number, end: number, anchorEl?: Element | null) => {
    setSplitTarget({ parentId, start, end })
    setSplitRangeStart(start + 1)
    setSplitRangeEnd(end + 1)
    openPopup('split', anchorEl || null)
  }

  const refresh = () => setVersion(v => v + 1)

  const run = (command: Parameters<History['execute']>[0]) => {
    setVerification('')
    history.execute(command)
    refresh()
  }

  const startFreeDrag = (event: ReactPointerEvent<SVGElement>, part: EditorPart) => {
    if (previewMode) return
    const svg = scoreSvgRef.current
    if (!svg) return
    event.stopPropagation()
    event.preventDefault()
    const scale = svg.getBoundingClientRect().width / 1140
    const startX = event.clientX
    const startY = event.clientY
    const origin = part.freePosition
    setFreeSelectedId(part.id)
    setFreeDrag({ partId: part.id, dx: 0, dy: 0 })
    const onMove = (ev: PointerEvent) => {
      const dx = (ev.clientX - startX) / scale
      const dy = (ev.clientY - startY) / scale
      setFreeDrag({ partId: part.id, dx, dy })
    }
    const onUp = (ev: PointerEvent) => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onUp)
      const dx = (ev.clientX - startX) / scale
      const dy = (ev.clientY - startY) / scale
      setFreeDrag(null)
      if (Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5) {
        const nx = Math.round(origin.x + dx)
        const ny = Math.round(origin.y + dy)
        run(document.setFreeMelody(part.id, nx, ny))
        setStatus(`自由旋律位置：x=${nx} y=${ny}`)
      }
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onUp)
  }

  const select = (note: EditorNote, shift = false) => {
    if (previewMode) return

    setSelectedDash(null)
    setOrnamentMenu(null)

    setTermSelection(null)

    setInputCursor(null)

    setGraceCursor(prev => (prev && prev.noteId !== note.id ? null : prev))

    if (renderNotation === 'staff') setVoiceLayer(Math.max(1, Math.min(4, note.voice || 1)))

    setShowChordPanel(false)
    if (toolTab === 'chord') setToolTab('basic')
    if (shift || multiSelect) {
      const initial = !selectedIds.length && selectedId && selectedId !== note.id ? [selectedId] : selectedIds
      const ids = initial.includes(note.id) ? initial.filter(id => id !== note.id) : [...initial, note.id]
      setSelectedIds(ids)
      setSelectedId(ids.at(-1) ?? null)
    } else {
      clearMultiSelect()
      setSelectedId(note.id)
    }
    if (allowed('play.single') && inputPreview) void playNote(document.soundingMidiOf(note), 0.3)
  }

  const clearOctaveShiftRun = (noteId: string) => {
    const note = document.getNote(noteId)
    const measure = note ? document.noteMeasure(noteId) : undefined
    if (!note || !measure || !note.octaveShift) return
    const shift = note.octaveShift
    let start = measure.notes.findIndex(n => n.id === noteId)
    if (start < 0) return
    while (start > 0) {
      const prev = measure.notes[start - 1]
      if (!prev.octaveShift || prev.octaveShift.type !== shift.type || prev.octaveShift.size !== shift.size) break
      start -= 1
    }
    run(document.setOctaveShift(measure.notes[start].id, null))
    setStatus(shift.type === 'up' ? '已删除 8va 八度线' : '已删除 8vb 八度线')
  }

  const effectiveSelectedIds = selectedIds.length ? selectedIds.filter(id => document.getNote(id)) : (selected ? [selected.id] : [])

  const activeDash = selectedDash && selectedId && selectedDash.noteId === selectedId ? selectedDash : null

  const selectDash = (note: EditorNote, index: number) => {
    if (previewMode) return
    setSelectedDash(null) // 先清再置，确保同一根再点仍是选中态且触发重绘
    setOrnamentMenu(null)
    setTermSelection(null)
    setInputCursor(null)
    setGraceCursor(null)
    setShowChordPanel(false)
    if (toolTab === 'chord') setToolTab('basic')
    clearMultiSelect()
    setSelectedId(note.id)
    setSelectedDash({ noteId: note.id, index })
    setStatus('已选中增时线 · 删除键删掉这一根，按 - 再加一根')
  }

  const handleCopy = () => {
    if (!allowed('edit.clipboard')) return
    const notes = effectiveSelectedIds.map(id => document.getNote(id)).filter((n): n is EditorNote => !!n)
    if (!notes.length) return
    setClipboard(notes.map(n => JSON.parse(JSON.stringify(n))))
    setStatus(`已复制 ${notes.length} 个音符`)
  }

  const handlePaste = () => {
    if (!allowed('edit.clipboard') || !clipboard.length) return
    const measureId = document.noteMeasure(selectedId || '')?.id || document.measuresList()[0]?.id
    if (!measureId) return
    const cmd = document.pasteNotes(clipboard, measureId, selectedId || undefined)
    run(cmd)
    if (cmd.resultId) setSelectedId(cmd.resultId)
    setStatus(`已粘贴 ${clipboard.length} 个音符`)
  }

  const handleDeleteSelected = () => {

    if (graceCursor) {
      const target = document.getNote(graceCursor.noteId)
      const grace = target?.grace.find(g => g.id === graceCursor.graceId)
      if (target && grace) {
        run(document.removeGrace(target.id, grace.id))
        setGraceCursor(null)
        setStatus('已删除这颗倚音')
        return
      }
      setGraceCursor(null)
    }
    if (activeDash) {
      const target = document.getNote(activeDash.noteId)
      if (target && target.extraLines > 0) {
        run(document.setExtraLines(target.id, target.extraLines - 1))
        setSelectedDash(null)
        setSelectedId(target.id)
        setStatus('已删除 1 根增时线')
        return
      }
      setSelectedDash(null)
    }
    const ids = effectiveSelectedIds
    if (!ids.length) return
    run(document.deleteNotes(ids))
    clearMultiSelect()
    setSelectedId(null)
    setStatus(`已删除 ${ids.length} 个音符`)
  }

  const applyRhythm = (template: RhythmTemplate) => {
    const measureId = document.noteMeasure(selectedId || '')?.id || document.measuresList()[0]?.id
    if (!measureId) return
    const measure = document.measuresList().find(m => m.id === measureId)
    if (!measure) return
    if (measure.notes.length) run(document.deleteNotes(measure.notes.map(n => n.id)))
    const divisions = document.score.divisions
    const tuning = document.score.guitar.tuning
    const stringCount = tuning.length || 6
    const beatCount = measure.timeChange?.beats || document.score.beats || 4

    const actualStrings = (hit: RhythmTemplate['hits'][number]) => {
      if (template.lines === 6) return hit.strings
      return hit.strings.length >= 4
        ? Array.from({ length: stringCount }, (_, i) => i + 1)
        : hit.strings.map(s => Math.min(stringCount, Math.max(1, s + (stringCount - 4))))
    }

    const chordMark = measure.notes.find(n => n.chordMark && n.chordSymbol)?.chordMark
    const chordFingering = chordMark ? chordShape(chordMark.root, chordMark.quality, stringCount) : null
    const bassString = (() => {
      if (!chordFingering) return stringCount
      const [frets, , baseFret] = chordFingering
      let bestPitch = Number.POSITIVE_INFINITY
      let bestString = stringCount
      frets.forEach((fret, index) => {
        if (fret < 0) return
        const pitch = (tuning[index] ?? 0) + (fret > 0 ? fret + baseFret - 1 : 0)
        if (pitch < bestPitch) { bestPitch = pitch; bestString = stringCount - index }
      })
      return bestString
    })()

    const hits = template.hits.filter(hit => hit.beat < beatCount - 1e-6)
    const typeOf = (beats: number): NoteType => beats >= 4 ? 'whole' : beats >= 2 ? 'half' : beats >= 1 ? 'quarter' : beats >= 0.5 ? 'eighth' : '16th'
    const notes: EditorNote[] = hits.map((hit, index) => {
      const next = hits[index + 1]

      const span = next ? next.beat - hit.beat : Math.max(0.25, beatCount - hit.beat)
      const strings = hit.label === '低音' ? [bassString] : actualStrings(hit)
      const low = Math.max(...strings)
      const high = Math.min(...strings)
      const pitch = midiToStepAlterOctave(tuning[stringCount - low] ?? 40)

      const doublePitch = strings.length === 2 ? midiToStepAlterOctave(tuning[stringCount - high] ?? 40) : null
      const source = measure.notes[index]
      return {
        id: `rh${index}`, kind: 'note' as const, step: pitch.step,
        alter: pitch.alter, accidentalDisplay: (pitch.alter !== 0 ? '' : '') as EditorNote['accidentalDisplay'],
        octave: pitch.octave,
        duration: Math.max(1, Math.round(divisions * span)), divisions,
        type: typeOf(span), dots: 0, lyric: source?.lyricLines[index] || '',
        chord: doublePitch ? [{ step: doublePitch.step, alter: doublePitch.alter, octave: doublePitch.octave }] : [],
        tuplet: null, grace: [], ornaments: [], neighborTones: null, connections: [],
        chordSymbol: index === 0 ? (document.measuresList().find(m => m.id === measureId)?.notes[0]?.chordSymbol || '') : '',
        chordMark: null, lyricLines: [],
        stem: null, beam: null, voice: 1, octaveShift: null,
        string: low, fret: 0, fingering: null, stroke: hit.direction,

        strokeSpan: strings.length > 2 ? { from: low, to: high } : null,
        extraLines: 0, repeatSource: -1, chordPlaceholder: false, chordHolder: false,
      }
    })
    const cmd = document.pasteNotes(notes, measureId)
    run(cmd)
    if (cmd.resultId) setSelectedId(cmd.resultId)
    setShowRhythmPanel(false)
    setStatus(`已应用节奏型「${template.name}」（${hits.length} 个拨弦）`)
  }

  const saveCurrentRhythm = (name: string, category: 'strum' | 'arpeggio') => {
    const measureId = document.noteMeasure(selectedId || '')?.id || document.measuresList()[0]?.id
    const measure = document.measuresList().find(m => m.id === measureId)
    if (!measure) { setStatus('没有可保存的小节'); return }
    let walked = 0
    const hits = measure.notes.filter(note => note.kind === 'note').map(note => {
      const beat = walked
      walked += durationBeats(note)
      const span = note.strokeSpan
      return {
        beat,
        strings: span ? [Math.max(span.from, span.to), Math.min(span.from, span.to)] : [note.string ?? 1],
        direction: (note.stroke === 'up' ? 'up' : 'down') as 'up' | 'down',
        label: note.stroke === 'up' ? '上扫' : '下扫',

        span: span ? { from: span.from, to: span.to } : undefined,
      }
    })
    if (!hits.length) { setStatus('当前小节还没有音，先把节奏录出来再存模版'); return }
    const template: RhythmTemplate = {
      id: `custom-${Date.now()}`, name,
      meter: `${measure.timeChange?.beats || document.score.beats}/${measure.timeChange?.beatType || document.score.beatType}`,
      category, hits,

      lines: document.score.guitar.tuning.length === 6 ? 6 : 4,
    }
    const next = [...loadCustomRhythms(), template]
    saveCustomRhythms(next)
    setStatus(`已保存节奏模版「${name}」（${hits.length} 个拨弦）`)
  }

  const updateDynamic = (patch: Partial<DynamicScoreState> | ((p: DynamicScoreState) => DynamicScoreState)) => {
    const next = typeof patch === 'function' ? patch(dynamic) : { ...dynamic, ...patch }
    setDynamic(next)
    run(document.setDynamic(next))
  }

  const handleAudioUpload = async (files: FileList | null) => {
    if (!files || !files.length) return
    const added: typeof dynamic.tracks = []
    for (const file of Array.from(files)) {
      if (file.size > 30 * 1024 * 1024) { setStatus(`${file.name} 超过 30MB 限制`); continue }
      try {
        const decoded = await decodeAudioFile(file)
        added.push({
          id: `tr${Date.now()}${added.length}`, name: file.name.replace(/\.[^.]+$/, ''),
          offsetSec: 0, muted: false, solo: false, volume: 80,
          waveform: decoded.waveform, sourceUrl: decoded.sourceUrl,
          clips: [{ id: `clip${Date.now()}`, trackId: `tr${Date.now()}${added.length}`, startSec: 0, endSec: decoded.durationSec, positionSec: 0 }],
        })
      } catch { setStatus(`${file.name} 解码失败`) }
    }
    if (added.length) {
      updateDynamic(p => ({ ...p, tracks: [...p.tracks, ...added] }))
      setStatus(`已载入 ${added.length} 条音频（真实波形）`)
    }
  }

  const splitClip = (trackId: string) => {
    const track = dynamic.tracks.find(t => t.id === trackId)
    if (!track || !track.clips.length) return
    updateDynamic(p => ({
      ...p,
      tracks: p.tracks.map(t => {
        if (t.id !== trackId) return t
        const clips = t.clips.flatMap(clip => {
          const splitAt = cursorPosRef.current
          if (splitAt <= clip.startSec || splitAt >= clip.endSec) return [clip]
          return [
            { ...clip, endSec: splitAt },
            { ...clip, id: `clip${Date.now()}`, startSec: splitAt, positionSec: clip.positionSec + (splitAt - clip.startSec) },
          ]
        })
        return { ...t, clips }
      }),
    }))
    setStatus(`已在 ${formatTime(cursorPosRef.current)} 处分割片段`)
  }

  const deleteClipAtCursor = (trackId: string) => {
    updateDynamic(p => ({
      ...p,
      tracks: p.tracks.map(track => track.id === trackId
        ? { ...track, clips: track.clips.filter(clip => cursorPosRef.current < clip.startSec || cursorPosRef.current > clip.endSec) }
        : track),
    }))
    setStatus(`已删除定位线所在片段（${formatTime(cursorPosRef.current)}）`)
  }

  const resetClips = () => {
    updateDynamic(p => ({
      ...p,
      tracks: p.tracks.map(track => ({
        ...track,
        clips: track.waveform.length
          ? [{ id: `clip${Date.now()}`, trackId: track.id, startSec: 0, endSec: 30, positionSec: 0 }]
          : [],
      })),
    }))
    setStatus('已重置所有音轨片段为初始组织')
  }

  const batchOrnament = (name: string) => {
    for (const id of effectiveSelectedIds) {
      const note = document.getNote(id)
      if (note) history.execute(document.toggleOrnament(id, name))
    }
    refresh()
    setStatus(`已批量添加 ${name}（${effectiveSelectedIds.length} 个）`)
  }

  const activeNotation = () => {
    const part = activePartId && activePartId !== 'all'
      ? document.getPart(activePartId)
      : document.partsList().find(p => p.melodyKind === 'normal')
    return part?.notation
  }
  const syncNotation = (before?: NotationType) => {
    const next = activeNotation()
    if (next && next !== before) setRenderNotation(next)
  }
  const handleUndo = () => {
    if (!allowed('edit.undo')) return
    const before = activeNotation()
    if (history.undo()) { syncNotation(before); setVerification(''); refresh(); setStatus('已撤销') }
  }
  const handleRedo = () => {
    if (!allowed('edit.undo')) return
    const before = activeNotation()
    if (history.redo()) { syncNotation(before); setVerification(''); refresh(); setStatus('已重做') }
  }

  const findSvg = () => scoreSvgRef.current

  const normalizedAbRange = (): PreviewAbRange => {
    const count = Math.max(1, previewMeasureInfo.measureCount)
    const start = Math.max(1, Math.min(previewAbRange.start, count))
    const end = Math.max(start, Math.min(previewAbRange.end, count))
    return { start, end }
  }

  const startPlaybackAt = async (
    startBeatValue: number,
    waitFrames: boolean,
    override?: { repeatMode?: PreviewRepeatMode; abRange?: PreviewAbRange; metronome?: boolean },
  ) => {
    if (!allowed('play.full')) return
    const volumes = Object.fromEntries(document.partsList().map(p => [p.id, p.volume]))
    const inPreview = studio && previewMode
    const count = previewMeasureInfo.measureCount
    const ab = override?.abRange ?? normalizedAbRange()
    const repeatMode = override?.repeatMode ?? previewRepeatMode
    let nextLoop = loop
    let nextLoopRange: { startBeat: number; endBeat: number } | null = dynamic.loopRange
    let startBeat = 0
    if (inPreview) {
      const total = previewMeasureInfo.totalBeats
      startBeat = Math.max(0, Math.min(startBeatValue, Math.max(0, total - 1e-6)))
      if (repeatMode === 'all' && total > 0) {
        nextLoop = true
        nextLoopRange = { startBeat: 0, endBeat: total }
      } else if (repeatMode === 'ab' && total > 0) {
        const starts = previewMeasureInfo.measureStarts
        const loopStart = starts[ab.start - 1] ?? 0
        const loopEnd = ab.end < count ? (starts[ab.end] ?? total) : total
        nextLoop = true
        nextLoopRange = { startBeat: loopStart, endBeat: Math.max(loopStart + 0.25, loopEnd) }
      } else {
        nextLoop = false
        nextLoopRange = null
      }
    }
    if (!inPreview) setStatus('播放中')
    setPlaying(true)

    if (waitFrames) {
      await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))
    }
    await playback.start(document, {
      bpm, loop: nextLoop, metronome: override?.metronome ?? metronome, volumes, countIn, transpose: playTranspose,
      ...(inPreview ? { startBeat } : { startMeasure }),
      instruments: document.score.playback.instruments,
      tracks: dynamic.tracks, loopRange: nextLoopRange,
      onNotes: ids => highlightPlayingNotes(ids),
      onBeatSlot: slot => highlightChordBeat(slot),
      onEnd: () => {
        setPlaying(false)
        highlightPlayingNotes(null)
        if (inPreview) setPreviewStartBeat(0)
        else setStatus('播放结束')
      },
    })
  }

  const handlePlay = async () => {
    if (!allowed('play.full')) return
    if (playing) {
      await playback.stop()
      setPlaying(false)
      highlightPlayingNotes(null)
      if (studio && previewMode) setPreviewStartBeat(0)
      else setStatus('已停止')
      return
    }
    await startPlaybackAt(studio && previewMode ? previewStartBeat : 0, true)
  }

  const handlePreviewRestart = async () => {
    if (!allowed('play.full')) return
    highlightPlayingNotes(null)
    setPreviewStartBeat(0)
    await startPlaybackAt(0, !playing)
  }

  const handlePreviewSeek = async (beat: number) => {
    const total = previewMeasureInfo.totalBeats
    const clamped = Math.max(0, Math.min(beat, total))
    setPreviewStartBeat(clamped)
    if (playing) await startPlaybackAt(clamped, false)
  }

  const handleTogglePreviewRepeat = (mode: 'all' | 'ab') => {
    const next: PreviewRepeatMode = previewRepeatMode === mode ? 'off' : mode
    const nextAb = next === 'ab'
      ? { start: 1, end: Math.max(1, previewMeasureInfo.measureCount) }
      : normalizedAbRange()
    setPreviewRepeatMode(next)
    if (next === 'ab') setPreviewAbRange(nextAb)
    if (playing && studio && previewMode) {
      const total = previewMeasureInfo.totalBeats
      const fromAb = next === 'ab'
      const abStartBeat = previewMeasureInfo.measureStarts[nextAb.start - 1] ?? 0
      const nextStart = fromAb ? abStartBeat : Math.max(0, Math.min(playback.getPositionBeats(), Math.max(0, total - 1e-6)))
      setPreviewStartBeat(nextStart)
      void startPlaybackAt(nextStart, false, { repeatMode: next, abRange: nextAb })
    }
  }

  const handlePreviewMetronome = () => {
    const next = !metronome
    setMetronome(next)
    if (playing && studio && previewMode) {
      void startPlaybackAt(playback.getPositionBeats(), false, { metronome: next })
    }
  }

  const enterPreview = () => {
    if (playing) {
      void playback.stop()
      setPlaying(false)
      highlightPlayingNotes(null)
    }
    setPreviewStartBeat(0)
    setPreviewRepeatMode('off')
    setSelectedId(null)
    clearMultiSelect()
    setInputCursor(null)
    setTermSelection(null)
    setGraceCursor(null)
    setOrnamentMenu(null)
    setMeasureBarPos(null)
    setShowChordPanel(false)
    setStudioPopup(null)
    setShowShare(false)
    closePanel()
    setStatus('')
    setReadZoom(1)
    setPreviewMode(true)
  }

  const exitPreview = () => {
    if (readOnly) {handleClose(); return}
    if (playing) {
      void playback.stop()
      setPlaying(false)
      highlightPlayingNotes(null)
    }
    setPreviewStartBeat(0)
    setShowShare(false)
    setPreviewMode(false)
  }

  const firstEmptyMeasureFrom = (startId?: string, createAtEnd = true): string | undefined => {

    const stackParts = stackedJianpuParts()
    const staffGrandParts = stackedStaffParts()
    const mixedPartsAll: EditorPart[] = []
    mixedPartRows().forEach(row => { if (!mixedPartsAll.includes(row.part)) mixedPartsAll.push(row.part) })
    const startPart = startId ? document.partsList().find(part => part.measures.some(m => m.id === startId)) : undefined
    const stackScoped = startPart && stackParts.length >= 2 && stackParts.some(part => part.id === startPart.id) ? startPart : undefined
    const grandScoped = startPart && staffGrandParts.length >= 2 && staffGrandParts.some(part => part.id === startPart.id) ? startPart : undefined
    const mixedScoped = startPart && mixedPartsAll.length >= 1 && mixedPartsAll.some(part => part.id === startPart.id) ? startPart : undefined
    const freeScoped = startPart && startPart.melodyKind === 'free' ? startPart : undefined
    const splitScoped = startPart && startPart.splitParent ? startPart : undefined

    const tabParent = renderNotation === 'tab' && startPart
      ? document.partsList().find(p => p.notation === 'tab' && (p.id === startPart.id || p.id === startPart.extensionParent))
      : undefined
    const scopedPart = stackScoped || grandScoped || mixedScoped || freeScoped || splitScoped || (tabParent && startPart)
    const alignedParts = stackScoped ? stackParts : grandScoped ? staffGrandParts : mixedScoped ? mixedPartsAll : []
    const list = scopedPart ? scopedPart.measures : document.measuresList()
    if (!list.length) return undefined
    let index = Math.max(0, list.findIndex(m => m.id === startId))
    for (let guard = 0; guard < 256; guard++) {
      if (splitScoped) {

        const range = splitScoped.splitRange
        if (!range || index > range.end || index < range.start) return undefined
      }
      const measure = list[index]
      if (!measure) break
      const beats = metersById.get(measure.id)?.beats || measure.timeChange?.beats || document.score.beats || 4

      const cut = beatLayout(beats, metersById.get(measure.id)?.beatType || measure.timeChange?.beatType || document.score.beatType || 4)
      const capacity = cut.count * cut.unit

      const used = measure.notes.reduce((s, n) => {
        if (renderNotation === 'staff' && (n.voice || 1) !== voiceLayer) return s
        return s + heldBeatsOf(n)
      }, 0)
      if (chordScore) {

        if (used < capacity - 1e-6 || measure.notes.some(n => n.kind === 'rest')) return measure.id
      } else if (used < capacity - 1e-6) return measure.id
      if (!list[index + 1]) {

        if (!createAtEnd) return undefined

        if (mixedScoped || splitScoped) return undefined
        if (tabParent && startPart) {
          const indexAfterEnd = startPart.measures.length
          const linked = document.partsList().filter(p => p.id === tabParent.id || p.extensionParent === tabParent.id)
          const commands: Parameters<History['execute']>[0][] = []
          run({
            label: '指板与旋律同步续行',
            execute: () => {
              if (commands.length) { commands.forEach(command => command.execute()); return }
              for (const part of linked) {
                const missing = indexAfterEnd + 4 - part.measures.length
                for (let n = 0; n < missing; n++) {
                  const anchor = part.measures.at(-1)?.id
                  if (!anchor) break
                  const command = document.insertMeasure(anchor)
                  command.execute()
                  commands.push(command)
                }
              }
            },
            undo: () => [...commands].reverse().forEach(command => command.undo()),
          })
          return startPart.measures[indexAfterEnd]?.id
        }
        if (scopedPart && alignedParts.length >= 2) {
          const added = new Map<string, string[]>()
          for (const part of alignedParts) {
            const lastId = part.measures[part.measures.length - 1]?.id
            if (!lastId) continue
            added.set(part.id, appendMeasures(lastId, 4))
          }
          return added.get(scopedPart.id)?.[0]
        }
        return appendMeasures(measure.id, 4)[0]
      }
      index += 1
    }
    return undefined
  }

  const ensureRestAtBeat = (measureId: string, slot: number, voice: number): string | undefined => {
    const measure = document.measuresList().find(m => m.id === measureId)
    if (!measure) return undefined
    const layout = beatLayout(metersById.get(measure.id)?.beats || measure.timeChange?.beats || document.score.beats || 4,
      metersById.get(measure.id)?.beatType || measure.timeChange?.beatType || document.score.beatType || 4)
    const slotPos = slot * layout.unit
    const voiceNotes = measure.notes.filter(n => (n.voice || 1) === voice)
    let afterId: string | undefined
    let used = 0
    for (const note of voiceNotes) {
      if (used + heldBeatsOf(note) > slotPos + 1e-6) break
      afterId = note.id
      used += heldBeatsOf(note)
    }

    if (used > slotPos + 1e-6) return undefined
    const beatUnit = layout.unit
    const padTypes: NoteType[] = beatUnit >= 1.5 ? ['quarter', 'eighth'] : [beatUnit <= 0.5 ? 'eighth' : 'quarter']
    let atStart = !afterId
    const pad = (type: NoteType) => {
      const command = document.insertNote(measureId, afterId, { step: '', alter: 0, octave: 4, type }, atStart, 'rest', voice, null, true)
      run(command)
      afterId = command.resultId
      atStart = false
      return command.resultId
    }

    for (let filled = used; filled < slotPos - 1e-6; filled += beatUnit) padTypes.forEach(pad)

    let firstId: string | undefined
    for (const padType of padTypes) {
      const id = pad(padType)
      if (!firstId) firstId = id
    }
    return firstId
  }

  const tabMeasureForCursor = (): string | undefined => {
    const measureId = inputCursor?.measureId
    if (!measureId) return undefined
    const part = document.partsList().find(candidate => candidate.measures.some(m => m.id === measureId))
    if (!part || part.notation === 'tab') return undefined
    const index = part.measures.findIndex(m => m.id === measureId)
    const tabPart = document.partsList().find(candidate => candidate.visible && candidate.notation === 'tab')
    return tabPart?.measures[index]?.id
  }

  const melodyMeasureForCursor = (): string | undefined => {
    const measureId = inputCursor?.measureId
    if (!measureId) return undefined
    const part = document.partsList().find(candidate => candidate.measures.some(m => m.id === measureId))
    if (!part || part.melodyKind === 'extension') return undefined
    const index = part.measures.findIndex(m => m.id === measureId)
    const layerPart = document.partsList().find(candidate => candidate.visible
      && candidate.melodyKind === 'extension' && candidate.extensionParent === part.id)
    return layerPart?.measures[index]?.id
  }

  const inputLayout = (beats: number, beatType: number) =>
    chordScore ? { count: beats, unit: 4 / beatType } : beatLayout(beats, beatType)

  const inputNote = (step: string, alter: number, octave: number, duration: NoteType = inputDuration, kind: 'note' | 'rest' = 'note', position?: { string: number; fret: number } | null, stroke?: { direction: 'down' | 'up'; span: { from: number; to: number } } | null, target?: { measureId: string; slot: number; pos?: number }, keepCursor?: boolean) => {

    const cursor = target ?? inputCursor
    const startId = (position ? tabMeasureForCursor() : undefined)
      || cursor?.measureId
      || (selected ? document.noteMeasure(selected.id)?.id : undefined)

    const cursorMeasure = cursor ? document.measuresList().find(m => m.id === cursor.measureId) : undefined
    const cursorLayout = cursorMeasure
      ? inputLayout(metersById.get(cursorMeasure.id)?.beats || cursorMeasure.timeChange?.beats || document.score.beats || 4,
        metersById.get(cursorMeasure.id)?.beatType || cursorMeasure.timeChange?.beatType || document.score.beatType || 4)
      : undefined
    const cursorSlotPos = cursorMeasure && cursorLayout && cursor ? (cursor.pos ?? cursor.slot * cursorLayout.unit) : undefined
    const restStartsAtCursor = (() => {
      if (!cursorMeasure || cursorSlotPos === undefined) return false
      let walked = 0
      for (const note of cursorMeasure.notes) {
        if (renderNotation === 'staff' && note.voice !== voiceLayer) continue
        if (Math.abs(walked - cursorSlotPos) < 1e-6) return note.kind === 'rest'
        walked += heldBeatsOf(note)
      }
      return false
    })()

    const measureId = restStartsAtCursor && cursorMeasure ? cursorMeasure.id : firstEmptyMeasureFrom(startId)
    if (!measureId) return
    const measure = document.measuresList().find(m => m.id === measureId)
    if (!measure) return

    const layout = inputLayout(metersById.get(measure.id)?.beats || measure.timeChange?.beats || document.score.beats || 4,
      metersById.get(measure.id)?.beatType || measure.timeChange?.beatType || document.score.beatType || 4)
    const capacity = layout.count * layout.unit
    const beats = layout.count

    const firstRest = chordScore ? measure.notes.findIndex(n => n.kind === 'rest') : -1
    const emptyPos = firstRest < 0 ? undefined : measure.notes.slice(0, firstRest).reduce((sum, n) => sum + heldBeats(n), 0)
    const slot = cursor && cursor.measureId === measureId ? cursor.slot
      : emptyPos === undefined ? undefined : Math.floor(emptyPos / layout.unit)

    const slotPos = cursor && cursor.measureId === measureId
      ? (cursor.pos ?? cursor.slot * layout.unit)
      : emptyPos
    let voiceNotes = renderNotation === 'staff'
      ? measure.notes.filter(n => (n.voice || 1) === voiceLayer)
      : measure.notes

    let replaceRestId: string | undefined
    let carriedChord: NonNullable<EditorNote['chordMark']> | null = null
    if (slotPos !== undefined) {
      let walked = 0
      const restAtSlot = voiceNotes.find(voiceNote => {
        const at = Math.abs(walked - slotPos) < 1e-6
        walked += heldBeatsOf(voiceNote)
        return at && voiceNote.kind === 'rest'
      })
      if (restAtSlot && (restAtSlot.tuplet || (chordScore && kind === 'note'))) {

        replaceRestId = restAtSlot.id
      } else if (restAtSlot) {
        if (restAtSlot.chordMark?.root || restAtSlot.chordMark?.bass || restAtSlot.chordMark?.mark) {
          carriedChord = { ...restAtSlot.chordMark }
        }
        run(document.deleteNote(restAtSlot.id))
        voiceNotes = voiceNotes.filter(voiceNote => voiceNote.id !== restAtSlot.id)
      }
    }
    let afterId: string | undefined
    let atStart = false
    let voiceUsed = 0
    if (slot === undefined) {
      afterId = voiceNotes[voiceNotes.length - 1]?.id
      atStart = !afterId
    } else {
      for (const voiceNote of voiceNotes) {
        if (voiceUsed + heldBeatsOf(voiceNote) > slotPos! + 1e-6) break
        afterId = voiceNote.id
        voiceUsed += heldBeatsOf(voiceNote)
      }
      atStart = !afterId && slotPos! < 1e-6

      if (slotPos! > voiceUsed + 1e-6) {

        const beatUnit = layout.unit
        const padTypes: NoteType[] = beatUnit >= 1.5 ? ['quarter', 'eighth']
          : [beatUnit <= 0.5 ? 'eighth' : 'quarter']
        for (let filled = voiceUsed; filled < slotPos! - 1e-6; filled += beatUnit) {
          for (const padType of padTypes) {
            const pad = document.insertNote(measureId, afterId, { step: '', alter: 0, octave: 4, type: padType }, atStart, 'rest', voiceLayer, null, renderNotation === 'tab')
            run(pad)
            afterId = pad.resultId
            atStart = false
          }
        }
      }
    }
    let command: Parameters<History['execute']>[0]
    try {
      if (replaceRestId && chordScore && !document.getNote(replaceRestId)?.tuplet) {
        command = document.fillChordRest(replaceRestId, { step, alter, octave, type: duration })
      } else if (replaceRestId) {
        const edit = kind === 'rest' ? document.setNoteKind(replaceRestId, 'rest')
          : document.setPitch(replaceRestId, step, alter, octave, position)
        command = { ...edit, resultId: replaceRestId }
      } else {
        command = document.insertNote(measureId, afterId, { step, alter, octave, type: duration }, atStart, kind, voiceLayer, position)
      }
    } catch (error) {
      setStatus((error as Error).message)
      return
    }
    run(command)
    const newId = command.resultId

    if (newId && carriedChord) run(document.setChordMark(newId, carriedChord.mark ? { mark: carriedChord.mark } : carriedChord))
    if (newId) lastInsertedRef.current = newId

    if (newId && stroke) run(document.setStroke(newId, stroke.direction, stroke.span))
    if (newId) {
      const note = document.getNote(newId)
      if (note && note.kind !== 'rest' && inputPreview) void playNote(document.soundingMidiOf(note), 0.3)
    }

    setSelectedId(null)
    clearMultiSelect()
    const measureNow = document.measuresList().find(m => m.id === measureId)
    const usedNow = measureNow?.notes.reduce((s, n) => {
      if (renderNotation === 'staff' && (n.voice || 1) !== voiceLayer) return s
      return s + heldBeatsOf(n)
    }, 0) || 0

    let newEnd = usedNow
    if (measureNow) {
      let walked = 0
      for (const note of measureNow.notes) {
        if (renderNotation === 'staff' && (note.voice || 1) !== voiceLayer) continue
        walked += heldBeatsOf(note)
        if (note.id === newId) { newEnd = walked; break }
      }
    }

    const chordMelodyFull = chordScore && !!measureNow && !measureNow.notes.some(n => n.kind === 'rest') && usedNow >= capacity - 1e-6
    const nextId = (chordScore ? chordMelodyFull : usedNow >= capacity - 1e-6 && (!replaceRestId || newEnd >= capacity - 1e-6)) ? firstEmptyMeasureFrom(measureId, false) : undefined
    const cursorId = nextId || measureId
    const cursorSlot = nextId ? 0 : Math.min(beats - 1, Math.floor(newEnd / layout.unit))

    if (keepCursor) {
      setInputCursor({
        measureId,
        slot: slot ?? Math.min(beats - 1, Math.floor(newEnd / layout.unit)),
        ...(slotPos !== undefined ? { pos: slotPos } : {}),
      })
      if (newId) setSelectedId(newId)
    } else {
      entryCursor.current = nextId ? { measureId: cursorId, slot: 0 } : { measureId: cursorId, slot: cursorSlot, pos: newEnd }
      setInputCursor(entryCursor.current)
    }
    const hint = keepCursor ? '· 多音：继续弹就叠在这一拍' : nextId ? '· 已换下一小节' : newEnd >= capacity - 1e-6 ? '· 本小节已满' : `· 第 ${Math.floor(newEnd / layout.unit) + 1} 拍`

    const layerTag = voiceLayer === 1 ? '' : ` → ${VOICE_LAYERS.find(l => l.voice === voiceLayer)?.label || ''}`
    setStatus(kind === 'rest' ? `已录入休止符${layerTag} ${hint}` : `已录入 ${step}${alter > 0 ? '#' : alter < 0 ? 'b' : ''}${octave}${layerTag} ${hint}`)
    return newId
  }

  const advanceAfterEdit = () => {
    const notes = document.allNotes()
    const index = selectedId ? notes.findIndex(n => n.id === selectedId) : -1
    const next = index >= 0 ? notes[index + 1] : undefined
    clearMultiSelect()
    if (next) {
      setSelectedId(next.id)
      return
    }
    setSelectedId(null)
    const list = document.measuresList()
    const measure = (index >= 0 ? document.noteMeasure(notes[index].id) : null) || list[list.length - 1]
    if (!measure) return

    const targetId = firstEmptyMeasureFrom(measure.id, false) || measure.id
    const target = document.measuresList().find(m => m.id === targetId) || measure
    const layout = beatLayout(target.timeChange?.beats || document.score.beats || 4,
      target.timeChange?.beatType || document.score.beatType || 4)
    const used = target.notes.reduce((s, n) => s + heldBeatsOf(n), 0)
    setInputCursor({ measureId: targetId, slot: Math.min(layout.count - 1, Math.floor(used / layout.unit)) })
  }

  const applyDots = (dots: number) => {
    if (!selected) return setStatus('请先选中要添加附点的音符')
    run(document.setDots(selected.id, dots))
    setStatus(dots ? '已添加附点' : '已取消附点')
    advanceAfterEdit()
  }

  const inputVirtualNote = (step: string, alter: number, octave: number, multi = false) => {
    if (graceCursor) {

      const target = document.getNote(graceCursor.noteId)
      const grace = target?.grace.find(g => g.id === graceCursor.graceId) || target?.grace.find(g => g.pending)
      if (target && grace) {
        run(document.setGracePitch(target.id, grace.id, step, alter, octave))
        setGraceCursor(null)
        setStatus(`倚音音高 ${step}${alter > 0 ? '#' : alter < 0 ? 'b' : ''}${octave}`)
        return
      }
      setGraceCursor(null)
    }

    if (renderNotation === 'tab' && selected) {
      const ownedPart = document.partsList().find(candidate => candidate.measures.some(m => m.id === document.noteMeasure(selected.id)?.id))
      if (ownedPart && ownedPart.melodyKind !== 'extension') {
        setStatus('六线谱的音高由弦品决定 · 先在旋律行点一拍，再弹钢琴往旋律层写音')
        return
      }
    }
    if (renderNotation === 'tab' && !selected) {
      // On a blank vocal TAB, route the first keyboard note to the same melody as subsequent notes.
      const melodyId = inputCursor ? melodyMeasureForCursor() : document.partsList().find(part =>
        part.visible && part.melodyKind === 'extension' && part.extensionParent === document.partsList()[0]?.id
      )?.measures[0]?.id
      if (melodyId) {
        inputNote(step, alter, octave, inputDuration, 'note', null, null, { measureId: melodyId, slot: inputCursor?.slot ?? 0 })
        return
      }
    }

  if (multi) {
    const target = chordTargetNote()
    const pitch = { step, alter, octave }
    if (target && target.kind === 'note') {
      const on = target.chord.some(tone => tone.step === step && tone.alter === alter && tone.octave === octave)
      run(document.toggleChordPitch(target.id, pitch))
      setStatus(`多音：本拍已${on ? '取消' : '叠加'} ${step}${alter > 0 ? '#' : alter < 0 ? 'b' : ''}${octave}`)
      return
    }
    inputNote(step, alter, octave, inputDuration, 'note', null, null, undefined, true)
    return
  }

  if (selected && (!inputCursor || renderNotation === 'tab')) {
      run(document.setPitch(selected.id, step, alter, octave))
      setStatus(`已改音高 ${step}${alter > 0 ? '#' : alter < 0 ? 'b' : ''}${octave}`)
      const note = document.getNote(selected.id)
      if (note && note.kind !== 'rest' && inputPreview) void playNote(document.soundingMidiOf(note), 0.3)
      advanceAfterEdit()
      return
    }
    inputNote(step, alter, octave)
  }

  const adjustSelectedGrace = (patch: { alter?: number; octave?: number }) => {
    if (!graceCursor) return false
    const target = document.getNote(graceCursor.noteId)
    const grace = target?.grace.find(g => g.id === graceCursor.graceId)
    if (!target || !grace) return false
    const alter = Math.max(-2, Math.min(2, grace.alter + (patch.alter || 0)))
    const octave = Math.max(0, Math.min(9, grace.octave + (patch.octave || 0)))
    run(document.setGracePitch(target.id, grace.id, grace.step, alter, octave))
    setStatus('已修改倚音音高')
    return true
  }

  const shiftPitch = (direction: -1 | 1, octave = false) => {
    if (adjustSelectedGrace(octave ? { octave: direction } : { alter: direction })) return
    if (!selected) return setStatus('请先选中要调整音高的音符')
    run(octave ? document.changeOctaveDot(selected.id, direction) : document.changeSemitone(selected.id, direction))
  }

  const toggleGraceWithCursor = (position: 'before' | 'after') => {
    if (!selected) return setStatus('请先选中要添加倚音的主音')
    const had = selected.grace.some(g => g.position === position)
    run(document.toggleGrace(selected.id, position))
    if (had) { setGraceCursor(null); return }
    const note = document.getNote(selected.id)

    const grace = note?.grace.find(g => g.position === position && g.pending)
      || note?.grace.find(g => g.position === position)

    setGraceCursor({ noteId: selected.id, graceId: grace?.id || '' })
    setStatus(position === 'before' ? '已在音符前插入倚音空位 · 弹一个键写入音高' : '已在音符后插入倚音空位 · 弹一个键写入音高')
  }

  const applyRest = () => {
    if (selected) {
      const wasRest = selected.kind === 'rest'
      run(document.toggleRest(selected.id))
      setStatus(wasRest ? '已取消休止符' : '已改为休止符')
      advanceAfterEdit()
      return
    }
    inputNote('', 0, 4, inputDuration, 'rest')
  }

  const applyDuration = (type: NoteType) => {
    setInputDuration(type)

    if (selected) {
      run(document.setDuration(selected.id, type, selected.dots > 0 ? selected.dots : 0))
      advanceAfterEdit()
    }
  }

  const focusLyricInput = () => {
    if (!selected) { setStatus('请先点选一个音符，再输入歌词'); return }
    setStudioLyricMode(true)
    setTimeout(() => lyricRef.current?.focus(), 0)
  }

  const addLyricRow = () => {
    if (renderNotation === 'staff') {
      setToolTab('text')
      run(document.addLyricLine())
      setStatus('已加一行歌词 · 直接在谱表下方那一行里打字')
      return
    }

    run(document.addLyricLine())
    setToolTab('text')

    if (selected) focusLyricInput()
    setStatus('已加一行歌词 · 在歌词带里接着打字')
  }

  const inputDegree = (degree: number) => {
    const { step, alter } = degreeToStep(degree, keyboardTonic)
    const crossedC = 'CDEFGAB'.indexOf(keyboardTonic[0]) + degree - 1 >= 7
    inputVirtualNote(step, alter, keyboardOctave + (crossedC ? 1 : 0))
  }

  const toggleLineConnection = () => {
    if (effectiveSelectedIds.length > 1) {
      if (effectiveSelectedIds.length !== 2) return setStatus('请只选连线起点和终点')
      try {
        run(document.toggleConnectionRange(effectiveSelectedIds[0], effectiveSelectedIds[1]))
        clearMultiSelect()
      } catch (error) { setStatus((error as Error).message) }
      return
    }
    if (!selected) return setStatus('请先选中连线的起始音符')

    const existing = selected.connections.find(c => c.role === 'start') ?? selected.connections[0]
    if (existing) return run(document.toggleConnection(selected.id, existing.type))
    const measure = document.noteMeasure(selected.id)
    const bars = measure && document.partsList().find(p => p.measures.includes(measure))?.measures
    if (!measure || !bars || selected.kind === 'rest') return setStatus('请选择有音高的起始音符')
    const voice = (n: EditorNote) => n.voice === selected.voice
    const tail = measure.notes.slice(measure.notes.findIndex(n => n.id === selected.id) + 1).filter(voice)
    for (let i = bars.indexOf(measure) + 1; !tail.some(n => n.kind !== 'rest') && i < bars.length; i++) {
      const notes = bars[i].notes.filter(voice)
      if (!notes.length) break
      tail.push(...notes)
    }
    if (!tail.some(n => n.kind !== 'rest')) return setStatus('同声部缺少连线终点')
    const samePitch = tail[0].kind !== 'rest' && document.midiOf(tail[0]) === document.midiOf(selected)
    run(document.toggleConnection(selected.id, samePitch ? 'tie' : 'slur'))
  }

  const addExtraLine = () => {
    if (selected) {
      const nextCount = Math.min(4, selected.extraLines + 1)
      run(document.setExtraLines(selected.id, nextCount))
      if (activeDash) setSelectedDash({ noteId: selected.id, index: Math.max(0, nextCount - 1) })
      return
    }
    if (!inputCursor) return setStatus('请先输入或选中要延长的音符')
    const measure = document.measuresList().find(m => m.id === inputCursor.measureId)
    const last = measure?.notes.at(-1)
    if (!measure || !last) return setStatus('请先输入或选中要延长的音符')
    run(document.setExtraLines(last.id, last.extraLines + 1))
    const layout = beatLayout(measure.timeChange?.beats || document.score.beats || 4,
      measure.timeChange?.beatType || document.score.beatType || 4)
    setInputCursor({ measureId: measure.id, slot: Math.min(layout.count - 1, inputCursor.slot + 1) })
    setStatus('已录入增时线')
  }

  const moveSelection = (delta: number) => {
    const notes = document.allNotes()
    const index = notes.findIndex(note => note.id === selectedId)
    const next = notes[index + delta]
    if (next) setSelectedId(next.id)
  }

  const moveToNextMeasure = () => {
    const id = selected ? document.noteMeasure(selected.id)?.id : inputCursor?.measureId
    const measures = document.partsList().find(part => part.measures.some(m => m.id === id))?.measures || document.measuresList()
    const next = measures[measures.findIndex(m => m.id === id) + 1]
    if (!next) return
    clearMultiSelect()
    setSelectedId(next.notes[0]?.id ?? null)
    setInputCursor(next.notes.length ? null : { measureId: next.id, slot: 0 })

  }

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if (!acceptsShortcut(event)) return
      if (event.key === 'Escape' && studioPopup && !event.defaultPrevented) {
        event.preventDefault()
        setStudioPopup(null)
        return
      }
      if (event.key === 'Escape' && panel && !event.defaultPrevented) {
        event.preventDefault()
        closePanel()
        return
      }
      const target = event.target as HTMLElement
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return

      if (event.defaultPrevented) return
      const action = resolveKey(event.key, keyboardConfig, {
        ctrl: event.ctrlKey, meta: event.metaKey, shift: event.shiftKey,
      })
      if (previewMode && !['play', 'play-from-start', 'save', 'escape'].includes(action.type)) return
      // A fresh keyboard entry leaves the caret just after the new note.
      // Let postfix shortcuts edit it only while that caret is still there.
      const last = lastInsertedRef.current ? document.getNote(lastInsertedRef.current) : undefined
      const bar = last && document.noteMeasure(last.id)
      const trailing = inputCursor && inputCursor === entryCursor.current && last && (last.tuplet || bar?.notes.at(-1)?.id === last.id)
        ? last : undefined
      const targetNote = selected ?? trailing
      switch (action.type) {
        case 'degree': event.preventDefault(); inputDegree(Number(action.value)); break
        case 'sharp': event.preventDefault(); if (adjustSelectedGrace({ alter: defaultAccidental === '#' ? 1 : -1 })) break; if (targetNote) run(document.changeSemitone(targetNote.id, defaultAccidental === '#' ? 1 : -1)); break
        case 'flat': event.preventDefault(); if (adjustSelectedGrace({ alter: -1 })) break; if (targetNote) run(document.changeSemitone(targetNote.id, -1)); break
        case 'octave-up': event.preventDefault(); if (adjustSelectedGrace({ octave: 1 })) break; if (targetNote) run(document.changeOctaveDot(targetNote.id, 1)); break
        case 'octave-down': event.preventDefault(); if (adjustSelectedGrace({ octave: -1 })) break; if (targetNote) run(document.changeOctaveDot(targetNote.id, -1)); break
        case 'duration': event.preventDefault(); setInputDuration(action.value as NoteType); break
        case 'rest': event.preventDefault(); applyRest(); break
        case 'dot': {
          event.preventDefault()
          if (selected) applyDots(selected.dots >= 3 ? 0 : selected.dots + 1)
          else if (trailing && bar && bar.notes.at(-1)?.id === trailing.id && inputCursor) {
            run(document.setDots(trailing.id, trailing.dots >= 3 ? 0 : trailing.dots + 1))
            const pos = bar.notes.filter(n => n.voice === trailing.voice).reduce((sum,n) => sum + heldBeatsOf(n),0)
            const meter = metersById.get(bar.id) || document.score
            const cut = inputLayout(meter.beats, meter.beatType)
            const next = pos >= cut.count * cut.unit - 1e-6 ? firstEmptyMeasureFrom(bar.id, false) : undefined
            entryCursor.current = next ? { measureId: next, slot: 0 } :
              { measureId: bar.id, slot: Math.min(cut.count - 1, Math.floor(pos / cut.unit)), pos }
            setInputCursor(entryCursor.current)
          }
          break
        }
        case 'line': event.preventDefault(); addExtraLine(); break
        case 'accidental-toggle': event.preventDefault(); setDefaultAccidental(a => {
          const next = a === '#' ? 'b' : '#'
          setStatus(`默认升降符号：${next}`)
          return next
        }); break
        case 'play': event.preventDefault(); void handlePlay(); break
        case 'play-from-start': event.preventDefault(); if (studio && previewMode) { void handlePreviewRestart() } else { setStartMeasure(1); void handlePlay() } break
        case 'copy': event.preventDefault(); handleCopy(); break
        case 'paste': event.preventDefault(); handlePaste(); break
        case 'save': event.preventDefault(); if (readOnly) handleExport(); else handleSave(); break
        case 'undo': event.preventDefault(); handleUndo(); break
        case 'redo': event.preventDefault(); handleRedo(); break
        case 'nav-next': event.preventDefault(); moveSelection(1); break
        case 'nav-prev': event.preventDefault(); moveSelection(-1); break
        case 'nav-measure': event.preventDefault(); moveToNextMeasure(); break
        case 'delete': event.preventDefault(); handleDeleteSelected(); break
        case 'escape': setStatus(''); clearMultiSelect(); setSelectedDash(null); setInputCursor(null); break
        default: break
      }
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  })

  const handlePng = async () => {
    const svg = findSvg()
    if (!svg) { setStatus('PNG 导出失败：没找到谱面'); return }
    try { await exportPng(svg, document.score.title); setStatus('已导出 PNG 图片') }
    catch (error) { setStatus(`PNG 导出失败：${(error as Error).message}`) }
  }

  const pageCuts = () => {

    const breaks = new Set(document.score.style.lineOverrides.filter(line => line.pageBreak).map(line => String(line.measureNumber)))
    // A break belongs to the whole system, even when its first bar occurs
    // once per part. Never split between the treble and bass staves.
    // These labels live outside the measure group. Keep their actual ink
    // on the same page as the system, even with custom fonts and zoom.
    const labelTops = new Map<string, number>()
    findSvg()?.querySelectorAll<SVGGraphicsElement>('[data-system-label]').forEach(node => {
      const id = node.getAttribute('data-system-label')!
      labelTops.set(id, Math.min(labelTops.get(id) ?? Infinity, node.getBBox().y))
    })
    const systems = new Map<string, { top: number; bottom: number; labelTop: number; pageBreak: boolean }>()
    for (const measure of layout) {
      const key = measure.line == null ? 'y' + measure.y : 'row' + measure.line
      const row = systems.get(key) ?? { top: measure.y, bottom: measure.y, labelTop: Infinity, pageBreak: false }
      row.labelTop = Math.min(row.labelTop, labelTops.get(measure.id) ?? Infinity)
      row.top = Math.min(row.top, measure.y)
      row.bottom = Math.max(row.bottom, measure.y)
      row.pageBreak ||= breaks.has(String(measure.number))
      systems.set(key, row)
    }
    const cuts: number[] = []
    const rows = [...systems.values()].sort((a, b) => a.top - b.top)
    rows.forEach((row, i) => {
      if (i && row.pageBreak && row.top > rows[i - 1].bottom + 1) {
        const previous = rows[i - 1].bottom
        const midpoint = (previous + row.top) / 2
        cuts.push(Math.round(Math.min(midpoint, Math.max(previous + 12, row.labelTop - 8))))
      }
    })
    return cuts
  }

  const handlePrint = async () => {
    try { await exportPrint(document, findSvg(), pageCuts()) }
    catch (error) { setStatus(`打印失败：${(error as Error).message}`) }
  }

  const handlePdf = async () => {
    const svg = findSvg()
    if (!svg) return
    try { const pages = await exportPdf(svg, document, pageCuts()); setStatus(`已导出 PDF（${pages} 页）`) }
    catch (error) { setStatus(`PDF 导出失败：${(error as Error).message}`) }
  }

  const handlePreviewExport = (kind: 'musicxml' | 'midi' | 'png' | 'pdf' | 'wav' | 'print') => {
    switch (kind) {
      case 'musicxml':
        if (!allowed('score.export.musicxml')) { setStatus('当前套餐不含 MusicXML 导出'); return }
        downloadXml(document.toXML(), `${document.score.title || 'score'}.musicxml`)
        setStatus('已导出 MusicXML')
        break
      case 'midi': exportMidi(document); setStatus('已导出 MIDI'); break
      case 'png': void handlePng(); break
      case 'pdf': void handlePdf(); break
      case 'wav': exportAudioWav(document, bpm); setStatus('已导出 WAV 音频'); break
      case 'print': void handlePrint(); break
      default: break
    }
  }

  const handleStyle = (patch: Parameters<ScoreDocument['setStyle']>[0]) => {
    setVerification('')
    history.execute(document.setStyle(patch))
    refresh()
  }

  const handleExport = () => {
    if (!allowed('score.export.musicxml')) return
    const xml = document.toXML()
    setExportedXml(xml)
    downloadXml(xml, `${document.score.title || 'score'}.musicxml`)
    setStatus(`已导出 MusicXML（${xml.length} 字符）`)
  }

  const pendingSave = useRef(false)
  const [saving, setSaving] = useState(false)
  const mounted = useRef(false)
  useEffect(() => {
    mounted.current = true
    return () => { mounted.current = false }
  }, [])
  const leave = async (next?: () => void) => {
    if (pendingSave.current) {
      setStatus('正在保存，请稍后重试')
      return
    }
    if (onSave && !readOnly) {
      pendingSave.current = true
      try {
        const snapshot = document.toXML()
        const result = onSave(snapshot)
        if (result && typeof result.then === 'function') {
          setSaving(true)
          await result
          if (!mounted.current) return
          if (document.toXML() !== snapshot) {
            setStatus('保存期间又有修改，请再次保存')
            return
          }
        }
        if (!next) setStatus('已保存')
      } catch (error) {
        setStatus('保存失败，请重试。' + String(error))
        return
      } finally {
        pendingSave.current = false
        if (mounted.current) setSaving(false)
      }
    }
    next?.()
  }
  const handleSave = () => {
    if (!onSave) return handleExport()
    void leave()
  }
  const handleClose = () => leave(onClose)

  const closePreview = () => {
    if (playing) {
      void playback.stop()
      setPlaying(false)
      highlightPlayingNotes(null)
    }
    setPreviewStartBeat(0)
    setShowShare(false)
    setPreviewMode(false)
    handleClose()
  }

  const handleSlotClick = (measureId: string, slotIndex: number) => {
    if (!allowed('note.pitch')) return

    setSelectedId(null)
    clearMultiSelect()
    setInputCursor({ measureId, slot: slotIndex })
    setTermSelection(null)
    setGraceCursor(null)

    setShowChordPanel(false)
    if (toolTab === 'chord') setToolTab('basic')
    setStatus(`光标已到第 ${slotIndex + 1} 拍 · 按 A–G 连续录入`)
  }

  const handleVerify = () => {
    const xml = document.toXML()
    try {
      const reloaded = ScoreDocument.fromXML(xml)
      const before = document.allNotes()
      const after = reloaded.allNotes()
      if (before.length !== after.length) {
        setVerification(`❌ 往返失败：音符数 ${before.length} → ${after.length}`)
        return
      }
      const describe = (note: EditorNote) => [
        note.kind, note.step, note.alter, note.octave, note.type, note.dots,
        note.lyric, note.lyricLines.join('|'), note.chordSymbol,
        note.tuplet ? `${note.tuplet.actual}/${note.tuplet.normal}` : '-',
        note.grace.length, note.ornaments.join(','),
        Object.entries(note.ornamentStyles || {}).sort(([a], [b]) => a.localeCompare(b))
          .map(([name, style]) => `${name}=${style.size ?? 1}/${style.color ?? ''}`).join('|'),
        note.chord.map(t => `${t.step}${t.alter}@${t.octave}`).join(','),
      ].join(':')
      const mismatches = before.flatMap((note, index) => describe(note) === describe(after[index]) ? [] : [`第${index + 1}音 ${describe(note)} → ${describe(after[index])}`])
      const mBefore = document.measuresList()
      const mAfter = reloaded.measuresList()
      const fieldMismatch = mBefore.flatMap((m, i) => {
        const a = mAfter[i]
        if (!a) return [`第${i + 1}小节丢失`]
        const diff: string[] = []
        if (m.repeatCount !== a.repeatCount) diff.push(`重复次数 ${m.repeatCount}→${a.repeatCount}`)
        if (m.tempoBpm !== a.tempoBpm) diff.push(`速度 ${m.tempoBpm}→${a.tempoBpm}`)
        if (m.keyChange !== a.keyChange) diff.push(`调号 ${m.keyChange}→${a.keyChange}`)
        if ((m.timeChange?.beats || 0) !== (a.timeChange?.beats || 0)) diff.push(`拍号 ${m.timeChange?.beats}→${a.timeChange?.beats}`)
        return diff.map(d => `第${i + 1}小节 ${d}`)
      })
      const allIssues = [...mismatches, ...fieldMismatch]
      setVerification(allIssues.length === 0
        ? `✅ 往返验证通过：${before.length}/${after.length} 个音符的音高、时值、歌词、多音、连音、倚音、装饰音、和弦一致；调号/拍号/速度/重复次数一致`
        : `❌ 往返不一致（${allIssues.length} 处）：${allIssues.slice(0, 3).join('；')}`)
    } catch (error) {
      setVerification(`❌ 重新导入失败：${(error as Error).message}`)
    }
  }

  const handleImportFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    if (!file) return
    if (file.size > 8_000_000) {
      setStatus('导入文件超过 8 MB，请先拆分乐谱')
      event.target.value = ''
      return
    }
    try {
      const xml = /\.(mid|midi)$/i.test(file.name)
        ? midiFileToXml(await file.arrayBuffer())
        : /\.mxl$/i.test(file.name)
          ? await mxlFileToXml(await file.arrayBuffer())
          : /\.(gp|gpx|gp3|gp4|gp5)$/i.test(file.name)
            ? (await import('./gpImport.js')).gpFileToXml(await file.arrayBuffer())
            : await file.text()
      const next = ScoreDocument.fromXML(xml)
      if (onImport) {
        await leave(() => onImport(next.toXML()))
        event.target.value = ''
        return
      }
      await leave(() => {
        clearMultiSelect()
        setDocument(next)
        setRenderNotation(next.partsList()[0].notation)
        setActivePartId("all")
        setInputCursor(null)
        setSelectedId(next.allNotes()[0]?.id ?? null)
        history.clear()
        setStatus(`已导入 ${file.name}：${next.allNotes().length} 个音符，调号 1=${next.score.tonic}，拍号 ${next.score.beats}/${next.score.beatType}`)
        setVerification('')
      })
    } catch (error) {
      setStatus(`导入失败：${(error as Error).message}`)
    }
    event.target.value = ''
  }

  const handleNewBlank = () => {
    const next = ScoreDocument.fromXML(newScoreXml('jianpu'))
    setDocument(next)
    setSelectedId(next.allNotes()[0]?.id ?? null)
    clearMultiSelect()
    setInputCursor(null)
    setActivePartId('all')
    setRenderNotation('jianpu')
    history.clear()
    setStatus('已新建空白谱：0 个音符，可直接开始输入')
    setVerification('')
  }

  const symbol_GLYPHS = new Set(Object.values(TOOL_ICON_GLYPHS))
  const iconClass = (icon: string, textIcon = false) => `tool-icon${symbol_GLYPHS.has(icon) ? ' tool-icon-symbol' : ''}${textIcon ? ' mark-text-icon' : ''}`

  const toolButton = (label: string, id: Parameters<FeatureConfig['isEnabled']>[0], onClick: () => void, active = false) => {
    const icon = STUDIO_ICONS[label]
    return (
      <button key={`${label}-${id}`} className={active ? 'active' : ''} disabled={!allowed(id) || (!selected && !NO_SELECTION_ACTIONS.has(id))} title={allowed(id) ? '' : features.decide(id, entitlements).hint} onClick={onClick}>{studio && icon ? <><span className={iconClass(icon)}>{icon}</span><span className="tool-text">{label}</span></> : label}</button>
    )
  }

  type ToolClick = (event?: ReactMouseEvent<HTMLButtonElement>) => void
  const studioToolButton = (icon: string, label: string, title: string, onClick: ToolClick, active = false, keyId?: string, textIcon = false, art?: MarkArt) => {
    const symbol = symbol_GLYPHS.has(icon)
    return (
      <button key={keyId || label} aria-label={label} className={`${active ? 'active' : ''}${symbol ? ' tool-symbol-btn' : ''}`.trim()} title={title} onClick={onClick}>

        {art
          ? <span className="tool-art"><MarkArtIcon art={art} height={30} /></span>
          : <span className={iconClass(icon, textIcon)} style={icon === TOOL_ICON_GLYPHS.restStaff ? {fontFamily: "VoxScoreSymbols"} : undefined}>{icon}</span>}<span className="tool-text">{label}</span>
      </button>
    )
  }

  const durationToolButton = (type: NoteType, lines: number, label: string, title: string) => (
    <button key={label} className={`studio-duration-option${inputDuration === type ? ' active' : ''}`} title={title}
      onClick={() => applyDuration(type)}>
      <span className="duration-glyph" aria-hidden="true">
        <span className="duration-glyph-number">1</span>
        <span className="duration-glyph-underlines">
          {Array.from({ length: lines }, (_, index) => <i key={index} />)}
        </span>
      </span>
      <span className="tool-text">{label}</span>
    </button>
  )

  const staffDurationGlyph: Partial<Record<NoteType, string>> = {
    whole: '\ue1d2', half: '\ue1d3', quarter: '\ue1d5', eighth: '\ue1d7',
    '16th': '\ue1d9', '32nd': '\ue1db', '64th': '\ue1dd',
  }
  const staffDurationButton = (type: NoteType, label: string, title: string) => (
    <button key={label} className={`studio-duration-option${inputDuration === type ? ' active' : ''}`} title={title}
      onClick={() => applyDuration(type)}>
      <span className="duration-glyph duration-glyph-staff" aria-hidden="true">
        {staffDurationGlyph[type] || '¼'}
      </span>
      <span className="tool-text">{label}</span>
    </button>
  )

  const applySelectedAccidental = (value: '#' | 'b' | 'natural' | '##' | 'bb') => {
    if (!selected) return setStatus('请先选中要添加变音记号的音符')
    run(document.setAccidental(selected.id, selected.accidentalDisplay === value ? '' : value))
  }
  const sGroup = (tab: string, items: [string, string, string, ToolClick, boolean?][]) => (
    <div className="studio-tool-group" data-studio-tab={tab}>
      {items.map(([icon, label, title, onClick, active]) => studioToolButton(icon, label, title, onClick, !!active, undefined, !symbol_GLYPHS.has(icon)))}
    </div>
  )

  const sSep = (tab: string) => <span className="studio-tool-sep" data-studio-tab={tab} aria-hidden="true" />

  const instrumentMarkKey = document.score.guitar.instrument === 'bass'
    ? 'bass'
    : document.score.guitar.instrument === 'ukulele' ? 'ukulele' : 'guitar'

  const isTabSong = renderNotation === 'tab' && document.partsList().some(part => part.melodyKind === 'extension')
  const panelType = document.score.scoreType
  const panelGroups = useMemo(() => MARK_GROUPS.map(group => {
    if (group.key === 'common' && !tools.pitched) {
      return { ...group, items: group.items.filter(item => !pitchedOrnaments.has(item.id)) }
    }
    if (group.key === 'guzheng' && renderNotation !== 'jianpu') {
      return { ...group, items: group.items.filter(item => item.id !== 'gz31')
        .map(item => item.id === 'gz32' ? { ...item, label: '花指' } : item) }
    }
    const order = panelOrder[group.key === 'guitar' && panelType === 'electric' ? 'electric' : group.key]
    if (!order) return group
    const rank = (id: string) => order.includes(id) ? order.indexOf(id) : order.length
    return { ...group, items: [...group.items].sort((a, b) => rank(a.id) - rank(b.id)) }
  }), [renderNotation, panelType, tools.pitched])
  const visibleMarkGroups = panelGroups.filter(group => tools.groups.has(group.key))
  const activeMarkGroup = visibleMarkGroups.find(group => group.key === markGroup) || visibleMarkGroups[0]

  useEffect(() => {
    if (effectiveToolTab !== 'mark') return
    setMarkGroup(renderNotation === 'tab' ? instrumentMarkKey : 'common')
  }, [effectiveToolTab, renderNotation, instrumentMarkKey])

  useEffect(() => {
    const el = markItemsRef.current
    if (!el || effectiveToolTab !== 'mark') return
    const COL = 48
    const GAP = 10
    const compute = () => {
      const width = el.clientWidth
      if (!width) return
      const maxCols = Math.max(1, Math.floor((width + GAP) / (COL + GAP)))
      const total = activeMarkGroup.items.length
      const rows = Math.max(1, Math.ceil(total / maxCols))
      const cols = Math.max(1, Math.ceil(total / rows))
      setMarkGrid(prev => (prev.cols === cols && prev.rows === rows ? prev : { cols, rows }))
    }
    compute()
    const observer = new ResizeObserver(compute)
    observer.observe(el)
    return () => observer.disconnect()
  }, [activeMarkGroup, effectiveToolTab])

  const currentMeasureId = () => document.noteMeasure(selected?.id || '')?.id || inputCursor?.measureId || document.measuresList()[0]?.id
  const changeAtCaret = () => {
    const id = currentMeasureId()
    // When a row is full the next row is created lazily on input.
    // Apply a confirmed meter/key change at the same position as the next note.
    if (selected || !inputCursor?.pos || inputCursor !== entryCursor.current || !id) return id
    const next = firstEmptyMeasureFrom(id)
    if (next && next !== id) setInputCursor({ measureId: next, slot: 0 })
    return next || id
  }


  const chordTargetNote = (): EditorNote | undefined => {
    if (selected) return selected
    const measure = (inputCursor ? document.measuresList().find(m => m.id === inputCursor.measureId) : undefined) || document.measuresList()[0]
    if (!measure || !measure.notes.length) return undefined
    if (chordScore && inputCursor && inputCursor.measureId === measure.id) {

      let acc = 0
      for (const note of measure.notes) {
        const held = heldBeatsOf(note) * (measure.timeChange?.beatType || document.score.beatType) / 4
        if (inputCursor.slot >= acc - 1e-6 && inputCursor.slot < acc + held - 1e-6) return document.getNote(note.id) || note
        acc += held
      }
      return undefined
    }
    const layout = beatLayout(measure.timeChange?.beats || document.score.beats || 4,
      measure.timeChange?.beatType || document.score.beatType || 4)
    const pos = inputCursor && inputCursor.measureId === measure.id
      ? (inputCursor.pos ?? inputCursor.slot * layout.unit)
      : 0
    let acc = 0
    for (const note of measure.notes) {
      if (pos < acc + heldBeatsOf(note) - 1e-6) return document.getNote(note.id) || note
      acc += heldBeatsOf(note)
    }
    return undefined
  }

  const chordPopup = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const el = chordPopup.current
    if (!showChordPanel || !el) return
    const fit = () => {
      const x = chordAnchor ? chordAnchor.x - 6 : (window.innerWidth - el.offsetWidth) / 2
      el.style.left = Math.max(8, Math.min(x, window.innerWidth - el.offsetWidth - 8)) + 'px'
      el.style.top = Math.max(8, Math.min(chordAnchor?.y ?? 170, window.innerHeight - el.offsetHeight - 8)) + 'px'
    }
    fit()
    const observer = new ResizeObserver(fit)
    observer.observe(el)
    window.addEventListener('resize', fit)
    return () => { observer.disconnect(); window.removeEventListener('resize', fit) }
  }, [showChordPanel, chordAnchor])
  const chordAnchorFromScore = (): { x: number; y: number } | null => {
    const root = scoreSvgRef.current?.closest<HTMLElement>('.editor-card')
    if (!root) return null
    const frame = inputCursor
      ? root.querySelector(`svg [data-chord-measure="${inputCursor.measureId}"][data-chord-beat="${inputCursor.slot}"]`)
      : null
    if (frame) {
      const rect = frame.getBoundingClientRect()
      if (rect.width || rect.height) {
        return { x: rect.left + rect.width / 2, y: Math.min(rect.bottom + 10, window.innerHeight - 220) }
      }
    }
    const el = root.querySelector('svg .score-note.selected')
      || root.querySelector('svg .staff-placeholder.active')
      || root.querySelector('svg .tab-slot-cursor')
      || root.querySelector('svg .studio-input-cursor')
      || root.querySelector('svg .staff-placeholder')
      || root.querySelector('svg .empty-beat')
      || root.querySelector('svg .score-note')
    if (!el) return null
    const rect = el.getBoundingClientRect()
    if (!rect.width && !rect.height) return null
    const rowRect = el.parentElement?.tagName === 'g' ? el.parentElement.getBoundingClientRect() : rect
    const bottom = Math.max(rowRect.bottom, rect.bottom)
    return { x: rect.left + rect.width / 2, y: Math.min(bottom + 10, window.innerHeight - 220) }
  }

  useEffect(() => {
    if (!showChordPanel) return
    const anchor = chordAnchorFromScore()
    if (anchor) setChordAnchor(anchor)

  }, [showChordPanel, inputCursor?.measureId, inputCursor?.slot, version, renderNotation])

  const ensureChordTargetId = (): string | undefined => {
    const existing = chordTargetNote()
    if (existing) return existing.id
    const measure = (inputCursor ? document.measuresList().find(m => m.id === inputCursor.measureId) : undefined) || document.measuresList()[0]
    if (!measure) return undefined
    const meter = measure.timeChange || { beats: document.score.beats, beatType: document.score.beatType }
    const span = meter.beats * (4 / meter.beatType)

    if (measure.notes.length) {
      const slot = inputCursor && inputCursor.measureId === measure.id ? inputCursor.slot : 0
      const beatUnit = span / Math.max(1, meter.beats)
      const target = slot * beatUnit
      let used = measure.notes.reduce((sum, note) => sum + durationBeats(note), 0)
      let afterId: string | undefined = measure.notes[measure.notes.length - 1]?.id
      while (used < target - 1e-6) {
        const step = Math.min(1, target - used)
        const padType: NoteType = step >= 1 ? 'quarter' : 'eighth'
        const pad = document.insertNote(measure.id, afterId, { step: 'C', alter: 0, octave: 4, type: padType }, !afterId, 'rest', 1, null, true)
        run(pad)
        afterId = pad.resultId
        used += step
      }
      const holder = document.insertNote(measure.id, afterId, { step: 'C', alter: 0, octave: 4, type: 'quarter' }, !afterId, 'rest', 1, null, true)
      run(holder)
      return holder.resultId
    }

    if (meter.beatType === 4 && Number.isInteger(span)) {
      const commands: Parameters<History['execute']>[0][] = []
      let afterId: string | undefined
      for (let i = 0; i < span; i++) {

        const insert = document.insertNote(measure.id, afterId, { step: 'C', alter: 0, octave: 4, type: 'quarter' }, i === 0, 'rest', 1, null, true)
        commands.push(insert)
        afterId = insert.resultId
      }
      run({
        label: '补齐休止符',
        execute: () => commands.forEach(command => command.execute()),
        undo: () => [...commands].reverse().forEach(command => command.undo()),
      })
      return chordTargetNote()?.id
    }
    const type: NoteType = span >= 4 ? 'whole' : span >= 2 ? 'half' : 'quarter'
    const insert = document.insertNote(measure.id, undefined, { step: 'C', alter: 0, octave: 4, type }, true, 'rest', 1, null, true)
    run(insert)
    const id = insert.resultId
    if (!id) return undefined
    if (type === 'half' && span === 3) run(document.setDuration(id, 'half', 1))
    return id
  }

  const advanceChordTarget = () => {
    if (!inputCursor) return
    const part = document.partsList().find(candidate => candidate.measures.some(measure => measure.id === inputCursor.measureId))
    if (!part) return
    const index = part.measures.findIndex(measure => measure.id === inputCursor.measureId)
    const measure = part.measures[index]
    const beats = measure?.timeChange?.beats || document.score.beats || 4
    const cellCount = beats
    setSelectedId(null)
    clearMultiSelect()
    if (inputCursor.slot + 1 < cellCount) {
      setInputCursor({ measureId: inputCursor.measureId, slot: inputCursor.slot + 1 })
      return
    }
    const next = part.measures[index + 1]
    if (next) setInputCursor({ measureId: next.id, slot: 0 })
  }

  const showWarning = (message: string) => setWarning({ message, id: ++warningIdSeq })

  const applyMotifRepetition = () => {
    const measure = document.measuresList().find(m => m.id === currentMeasureId())
    if (!measure || measure.notes.length < 2) { showWarning(MOTIF_WARNING); return }
    type Beat = { ids: string[]; pattern: string[]; total: number }
    const beats: Beat[] = []
    let current: Beat | null = null
    for (const note of measure.notes) {
      if (!current) current = { ids: [], pattern: [], total: 0 }
      current.ids.push(note.id)
      current.pattern.push(`${note.type}:${note.dots}`)
      current.total += durationBeats(note)
      if (current.total >= 1 - 1e-6) { beats.push(current); current = null }
    }
    if (current) beats.push(current)
    const index = selected ? beats.findIndex(b => b.ids.includes(selected.id)) : beats.length - 1
    const beat = beats[index]
    const previous = index > 0 ? beats[index - 1] : null
    const complete = (b: Beat | null) => !!b && Math.abs(b.total - 1) < 1e-6

    const isMotif = (b: Beat | null) => !!b && b.pattern.length >= 2
    const equal = !!previous && !!beat && previous.pattern.length === beat.pattern.length
      && previous.pattern.join('|') === beat.pattern.join('|')
    if (!complete(previous) || !complete(beat) || !isMotif(previous) || !isMotif(beat) || !equal) { showWarning(MOTIF_WARNING); return }
    run(document.setRepetition(measure.id, { kind: 'motif', source: index + 1 }))
    setStatus(`已添加音型重复 //（第 ${index + 1} 拍）`)
  }

  const actionsBlock = (
    <div className="editor-actions sf-files" aria-label="文件菜单" role="group" hidden={studio && panel !== 'file'}
      onClick={e => {if ((e.target as HTMLElement).closest('button')) closePanel()}}>
      <button onClick={() => leave(onNew ?? handleNewBlank)}>新建曲谱</button>
          <button onClick={() => fileRef.current?.click()}>导入乐谱文件</button>
          <input ref={fileRef} type="file" accept=".xml,.musicxml,.mxl,.mid,.midi,.gp,.gpx,.gp3,.gp4,.gp5" hidden onChange={handleImportFile} />
      <div className="sf-menu-label">导出格式</div>
      <div className="sf-formats">
          {toolButton('MusicXML', 'score.export.musicxml', handleExport)}
          {toolButton('MIDI', 'score.export.midi', () => exportMidi(document))}
          {toolButton('PNG', 'style.custom', () => { void handlePng() })}
          {toolButton('PDF', 'score.export.pdf', () => { void handlePdf() })}
          {toolButton('WAV', 'score.export.midi', () => { exportAudioWav(document, bpm); setStatus('已导出 WAV 音频') })}
      </div>
      <button onClick={handlePrint}>打印谱面</button>
      {activePartId && activePartId !== 'all' && <button onClick={() => exportPart(document, activePartId)}>导出当前声部</button>}
      <button onClick={() => setShowShare(true)}>本地分享</button>
    </div>
  )

  const previewAbNormalized: PreviewAbRange = (() => {
    const count = Math.max(1, previewMeasureInfo.measureCount)
    const start = Math.max(1, Math.min(previewAbRange.start, count))
    const end = Math.max(start, Math.min(previewAbRange.end, count))
    return { start, end }
  })()

  const renderStaffScore = (measures: Placed[], opts: { key: string; primary: boolean; grand: boolean; mixed?: boolean; hideBars?: boolean }) => (
    <StaffScore lyricFontStyle={lyricFont} verseGap={verseGap} chordGap={chordGap} key={opts.key} measures={measures}
      numberFrequency={document.score.style.measureNumberFrequency}
      showMeasureNumbers={opts.grand || opts.mixed ? false : undefined}
      hideBarlines={opts.grand ? true : opts.hideBars || undefined}
      soundingMeasures={opts.grand ? new Set(staffRenderGroups.flatMap(group =>
        group.measures.filter(m => m.notes.length).map(m => m.number))) : undefined}
      pedalStaffOffset={opts.grand && opts.primary && document.score.scoreType === 'grand' && staffRenderGroups.length === 2
        ? GRAND_STAFF_GAP : 0}
      slursAbove={opts.grand || !!opts.mixed}

      onChordPick={previewMode ? undefined : pickChordAt}
      activeChord={showChordPanel && inputCursor ? { measureId: inputCursor.measureId, slot: inputCursor.slot } : null}

      lyricBand={studio && !previewMode && toolTab === 'text' && opts.primary ? {
        lines: Math.max(document.score.lyricLineCount, 0, ...document.allNotes().map(note => note.lyricLines.length)),
        onCommit: (noteId, line, value) => run(document.setLyricLine(noteId, line, value)),

        onCommitSlot: (measureId, voice, beat, line, value) => {
          const id = ensureRestAtBeat(measureId, beat, voice)
          if (id) {
            run(document.setLyricLine(id, line, value))
            setStatus('已在这一拍补上休止符并写入歌词')
          }
        },
        onDeleteLine: line => {
          run(document.removeLyricLine(line))
          setStatus(`已删除第 ${line + 1} 行歌词`)
        },
      } : null}
      selectedId={selectedId} selectedIds={selectedIds} beats={document.score.beats} beatType={document.score.beatType} fifths={document.score.fifths} percussionKind={percussionKind} inputCursor={inputCursor} inputVoice={voiceLayer} termSelection={termSelection} measureTargetId={studio && !previewMode && toolTab === 'measure' ? measureTargetId : null} onSlotClick={previewMode ? undefined : handleSlotClick} onOctaveDelete={previewMode ? undefined : clearOctaveShiftRun} onRepeatTermSelect={previewMode ? undefined : (measureId, kind) => {

        const same = termSelection?.measureId === measureId && termSelection.kind === kind
        setTermSelection(same ? null : { measureId, kind })
        if (!same) setStatus('已选中反复术语 · 点它左上角的红 ✗ 删除')
      }} onRepeatTermDelete={previewMode ? undefined : (measureId, kind) => {
        const label = REPEAT_TERMS.find(t => t.kind === kind)?.label || '术语'
        run(document.removeRepeatTerm(measureId, kind as never))
        setTermSelection(null)
        setStatus(`已删除「${label}」`)
      }} onKeyChange={previewMode ? undefined : (measureId, nextFifths, allParts) => {
        const list = document.measuresList()
        const index = list.findIndex(m => m.id === measureId)
        if (index < 0) return

        const targets = allParts
          ? document.partsList().map(part => part.measures[index]).filter(Boolean)
          : [list[index]]
        if (nextFifths === null) {
          targets.forEach(m => run(document.clearMeasureKey(m.id)))
          setStatus('已移除本小节调号，沿用之前的调号')
        } else {
          targets.forEach(m => run(document.setMeasureKey(m.id, nextFifths)))
          setStatus(`已设 ${nextFifths > 0 ? `${nextFifths} 个升号` : `${Math.abs(nextFifths)} 个降号`}${allParts ? '（所有声部）' : ''}`)
        }
      }} onSelect={(note, shift) => {

        if (graceCursor) setGraceCursor(null)
        select(note, shift)
      }}
      onClefChange={previewMode ? undefined : (id, clef) => {
        run(document.setClef(id, clef))
        setStatus(!clef || clef.sign === 'none' ? '已移除本小节谱号' : '已修改谱号')
      }}
      onTimeChange={previewMode ? undefined : (id, nextBeats, nextBeatType) => {
        const firstId = document.measuresList()[0]?.id
        run(id === firstId ? document.setTime(nextBeats, nextBeatType) : document.setMeasureTime(id, nextBeats, nextBeatType))
        setStatus(`已修改拍号 ${nextBeats}/${nextBeatType}`)
      }}
      onFreeTimeChange={previewMode ? undefined : (id, free) => {
        run(document.setFreeTime(id, free))
        setStatus(free ? '已切换为自由拍' : '已恢复固定拍号')
      }} graceCursor={graceCursor} onGraceSlotClick={previewMode ? undefined : (noteId, graceId) => {

        setGraceCursor({ noteId, graceId })
        setStatus('已选中倚音空位 · 弹一个键写入它的音高')
      }} onGraceSelect={previewMode ? undefined : (noteId, graceId) => {

        clearMultiSelect()
        setSelectedId(noteId)
        setInputCursor(null)
        setGraceCursor({ noteId, graceId })
        setStatus('已选中倚音 · 弹一个键改写它的音高（删除键只删这颗倚音）')
      }} />
  )

  return (
    <section data-folded={folded} className={`editor-card ${studio ? 'editor-studio' : ''} ${studio && previewMode ? 'studio-previewing' : ''} ${studio && renderNotation === 'tab' ? 'editor-tab' : ''} ${studio && inputMode === 'keyboard' ? 'editor-keyboard' : ''} ${studio && renderNotation !== 'tab' && (inputMode === 'piano' || inputMode === 'keyboard' || (percussionKind !== null && inputMode !== 'off')) ? 'editor-bottom-kbd' : ''}`}>
      {studio ? (
        previewMode ? (
          <PreviewToolbar
            document={document}
            playing={playing}
            metronome={metronome}
            zoom={readZoom}
            repeatMode={previewRepeatMode}
            abRange={previewAbNormalized}
            measureCount={previewMeasureInfo.measureCount}
            measureStarts={previewMeasureInfo.measureStarts}
            totalBeats={previewMeasureInfo.totalBeats}
            startBeat={previewStartBeat}
            getPositionBeat={() => playback.getPositionBeats()}
            onPlayPause={() => { void handlePlay() }}
            onRestart={() => { void handlePreviewRestart() }}
            onMetronome={handlePreviewMetronome}
            onClose={closePreview}
            onEdit={readOnly ? undefined : exitPreview}
            onShare={() => setShowShare(true)}
            onExport={handlePreviewExport}
            onZoomIn={() => setReadZoom(z => Math.min(2, Math.round((z + 0.1) * 10) / 10))}
            onZoomOut={() => setReadZoom(z => Math.max(0.5, Math.round((z - 0.1) * 10) / 10))}
            onFullscreen={() => {
              if (window.document.fullscreenElement) void window.document.exitFullscreen().catch(() => {})
              else {
                const request = window.document.documentElement.requestFullscreen?.()
                if (request) void request.catch(() => setStatus('当前环境不允许进入全屏'))
              }
            }}
            onChordDisplay={document.allNotes().some(note => note.chordMark?.root || note.chordMark?.bass) ? () => run(document.setScoreInfo({ chordDisplay: document.score.chordDisplay === 'named' ? 'degree' : 'named' })) : undefined}
            onSeek={beat => { void handlePreviewSeek(beat) }}
            onToggleRepeat={handleTogglePreviewRepeat}
            onAbRangeChange={range => setPreviewAbRange(range)}
            onPartVisible={(partId, visible) => run(document.setPartVisible(partId, visible))}
            onPartVolume={(partId, volume) => run(document.setPartVolume(partId, volume))}
            onSetKey={fifths => run(document.setKey(fifths))}
            onNotationOctave={delta => { if (delta !== 0) run(document.transposeScore(delta)) }}
            playTranspose={playTranspose}
            onPlayOctave={octaves => setPlayTranspose(octaves * 12)}
          />
        ) : (
        <div className="studio-topbar">
          <div className="sf-project">
            <button className="studio-back" onClick={handleClose} title="返回"><StudioIcon name="back"/></button>
            <span className="studio-brand"><i aria-hidden="true"><b/><b/><b/></i>VoxSplit Score</span>
            <button title="菜单" aria-expanded={panel==="file"} aria-label="文件菜单，导入与导出" className="sf-file-menu" onClick={() => togglePanel('file')}>
              <StudioIcon name="menu"/><span>{document.score.title || '未命名乐谱'}</span><StudioIcon name="down"/>
            </button>
          </div>
          <div className="sf-transport">
            <button title="返回谱首" onClick={() => {
              if (playing) void handlePlay()
              setPreviewStartBeat(0)
              setSelectedId(null)
              clearMultiSelect()
              const first = document.measuresList()[0]
              if (first) setInputCursor({ measureId: first.id, slot: 0 })
              scoreSvgRef.current?.closest('.score-zoom')?.scrollTo(0, 0)
            }}><StudioIcon name="first"/></button>
            <button className="sf-play" title={playing ? '停止' : '播放'} onClick={() => {void handlePlay()}} disabled={!allowed('play.full')}><StudioIcon name={playing?'stop':'play'}/></button>
            <button title={metronome ? '关闭节拍器' : '打开节拍器'} aria-pressed={metronome} onClick={() => setMetronome(v => !v)}><StudioIcon name="metro"/></button>
            <button className="sf-tempo" title="设置速度" onClick={e=>openTempoPopup(e.currentTarget)}>♩ = {tempoDisplayBpm(document.score.bpm,document.score.beatType)}</button>
          </div>
          <div className="sf-actions">
            <button title="设置" aria-label="设置" aria-expanded={panel==='score'} onClick={()=>togglePanel('score')}><StudioIcon name="settings"/><span>设置</span></button>
            <button className="studio-preview" aria-label="预览" title="预览" onClick={enterPreview}><StudioIcon name="eye"/><span>预览</span></button>
            <button title="保存" disabled={saving} className="sf-save" aria-label="保存" onClick={handleSave}><StudioIcon name="save"/><span>{saving ? "保存中" : "保存"}</span></button>
          </div>
          <div className="sf-edit-actions" aria-label="编辑与排版">
            <button title="撤销" onClick={handleUndo} disabled={!allowed('edit.undo') || !history.canUndo}><StudioIcon name="undo"/></button>
            <button title="重做" onClick={handleRedo} disabled={!allowed('edit.undo') || !history.canRedo}><StudioIcon name="redo"/></button>
            <i/>
            <button title="多选" aria-pressed={multiSelect} disabled={!multiSelect && !document.allNotes().length}
              onClick={() => {
                if (multiSelect) clearMultiSelect()
                else {
                  setMultiSelect(true)
                  setSelectedIds(effectiveSelectedIds)
                  setStatus('点击音符可加入或移出选择，再点多选退出')
                }
              }}><StudioIcon name="select"/><span>{multiSelect ? `已选 ${effectiveSelectedIds.length}` : '多选'}</span></button>
            <button title="复制" disabled={!allowed('edit.clipboard') || !effectiveSelectedIds.length} onClick={handleCopy}><StudioIcon name="copy"/></button>
            <button title="粘贴" disabled={!allowed('edit.clipboard') || !clipboard.length} onClick={handlePaste}><StudioIcon name="paste"/></button>
            <button title="删除" disabled={!effectiveSelectedIds.length && !graceCursor && !activeDash} onClick={handleDeleteSelected}><StudioIcon name="delete"/></button>
            <i/>
            <button title="布局" aria-expanded={panel==="layout"} disabled={!allowed('style.custom')} onClick={() => togglePanel('layout')}><StudioIcon name="layout"/><span>排版</span></button>
            <i/>
            <button title="缩小" disabled={previewZoom <= Math.min(.5, (window.innerWidth - 20)/1040)} onClick={()=>setPreviewZoom(z=>Math.max(Math.min(.5, (window.innerWidth - 20)/1040),Math.round((z-.1)*10)/10))}><StudioIcon name="minus"/></button>
            <button title={previewZoom === 1 ? '适应宽度' : '恢复原始大小'} className="sf-zoom" onClick={() => {
              const available = (zoomContainer.current?.clientWidth ?? 1040) - 20
              setPreviewZoom(z => z === 1 ? Math.min(2, available / 1040) : 1)
            }}>{Math.round(previewZoom*100)}%</button>
            <button title="放大" disabled={previewZoom >= 2} onClick={()=>setPreviewZoom(z=>Math.min(2,Math.round((z+.1)*10)/10))}><StudioIcon name="plus"/></button>
          </div>
        </div>
        )
      ) : (
        <div className="editor-head">
          <div>
            <h2>乐谱编辑器</h2>
            <p className="editor-sub">校对与排版 · 简谱 / 五线谱 / 六线谱</p>
          </div>
          <button onClick={handleClose}>关闭编辑器</button>
        </div>
      )}

      {!compat.supported && <p className="editor-status bad">⚠ {compat.summary}：{compat.unsupported.filter(c => ['dom', 'xmlParser', 'svg'].includes(c.id)).map(c => c.message).join('；')}</p>}
      {issues.length > 0 && <p className="editor-status bad">节拍校验：{issues.slice(0, 5).map(i => i.message).join('；')}</p>}

      {studio && <>
        {panel === 'file' && <div className="sf-menu-underlay" onClick={closePanel} />}
        {actionsBlock}
        <aside className={`studio-drawer ${studioSettingsOpen ? 'open' : ''}`} inert={!studioSettingsOpen} aria-label={panel==='layout'?'排版':'曲谱设置'}>
          <div className="studio-drawer-head"><strong>{panel==='layout'?'排版':'曲谱设置'}</strong>
            <button aria-label="关闭" onClick={closePanel}>×</button>
          </div>
          <div className="sf-settings" hidden={panel==='layout'}>
            <div className="score-global">
        <label>曲谱标题 <input value={document.score.title} onChange={e => run(document.setScoreInfo({ title: e.target.value }))} placeholder="曲谱名称" /></label>
        <label>副标题 <input value={document.score.subtitle} onChange={e => run(document.setScoreInfo({ subtitle: e.target.value }))} placeholder="可选" /></label>
        <label>作者 <input value={document.score.author} onChange={e => run(document.setScoreInfo({ author: e.target.value }))} placeholder="多行署名用 / 分隔" /></label>
        <label><input type="checkbox" checked={document.score.authorAlign === 'right'} onChange={e => run(document.setScoreInfo({ authorAlign: e.target.checked ? 'right' : 'left' }))} /> 作者右对齐</label>
        {tools.pitched && <label>调号
          <select value={document.score.fifths} onChange={e => run(document.setKey(Number(e.target.value)))}>
            {KEY_NAMES.map((name, index) => <option key={index - 7} value={index - 7}>1={name}</option>)}
          </select>
        </label>}
        <label>拍号
          <select value={`${document.score.beats}/${document.score.beatType}`} onChange={e => {
            const [beats, beatType] = e.target.value.split('/').map(Number)
            run(document.setTime(beats, beatType))
          }}>
            {['2/4', '3/4', '4/4', '6/8', '3/8', '12/8'].map(value => <option key={value} value={value}>{value}</option>)}
          </select>
        </label>
        <label>和弦显示
          <select value={document.score.chordDisplay} onChange={e => run(document.setScoreInfo({ chordDisplay: e.target.value as 'named' | 'degree' }))}>
            <option value="named">音名</option><option value="degree">级数</option>
          </select>
        </label>
</div>
<details className="sf-section"><summary>谱头显示</summary><div className="sf-section-body">        <div className="advanced-row">
          {renderNotation === 'jianpu' && !chordScore && !mixedMode && <>
            <label>速度表情 <input maxLength={16} placeholder="优美 亲切地" value={document.score.headerDisplay.expression || ''}
              onChange={e => run(document.setHeaderDisplay({ expression: e.target.value }))} /></label>
            <label><input type="checkbox" checked={!!document.score.headerDisplay.showMeterChanges}
              onChange={e => run(document.setHeaderDisplay({ showMeterChanges: e.target.checked }))} /> 谱头列出变拍</label>
          </>}
          {!chordScore && !percussionKind && renderNotation !== 'tab' && <label>
            <input type="checkbox" checked={!!document.partsList()[0]?.measures[0]?.pickup}
              onChange={e => run(document.setPickup(e.target.checked))} /> 首小节弱起
          </label>}
          {!tools.staff && !unpitched && <label><input type="checkbox" checked={document.score.headerDisplay.showKey} onChange={e => run(document.setHeaderDisplay({ showKey: e.target.checked }))} /> 显示调号</label>}
          {!tools.staff && <label><input type="checkbox" checked={document.score.headerDisplay.showTime} onChange={e => run(document.setHeaderDisplay({ showTime: e.target.checked }))} /> 显示拍号</label>}
          <label><input type="checkbox" checked={document.score.headerDisplay.showTempo} onChange={e => run(document.setHeaderDisplay({ showTempo: e.target.checked }))} /> 显示速度</label>
        </div>
</div></details>
      {renderNotation === 'tab' && (
<details className="sf-section"><summary>指板与调弦</summary><div className="sf-section-body"><div className="tab-settings">          <label>乐器
            <select value={document.score.guitar.instrument} onChange={e => run(document.setInstrument(e.target.value as typeof document.score.guitar.instrument))}>
              {Object.values(INSTRUMENTS).map(item => <option key={item.key} value={item.key}>{item.label}</option>)}
            </select>
          </label>
          <label>对照显示
            <select value={document.score.guitar.compare === 'jianpu' ? 'jianpu' : 'none'} onChange={e => run(document.setGuitar({ compare: e.target.value as 'none' | 'jianpu' }))}>
              <option value="none">不显示</option><option value="jianpu">简谱</option>
            </select>
          </label>
          <label><input type="checkbox" checked={document.score.guitar.showFretNumbers} onChange={e => run(document.setGuitar({ showFretNumbers: e.target.checked }))} /> 显示品位数字</label>
          <label><input type="checkbox" checked={document.score.guitar.chordBoxEveryBeat} onChange={e => run(document.setGuitar({ chordBoxEveryBeat: e.target.checked }))} /> 每拍显示和弦框</label>
          <label>调弦（MIDI 音高，最低弦到 1 弦）
            <input key={document.score.guitar.tuning.join(',')} defaultValue={document.score.guitar.tuning.join(',')} onBlur={e => {
              const tuning = e.target.value.split(/[,，]/).map(v => v.trim() ? Number(v) : NaN)
              const current = document.score.guitar.tuning
              if (tuning.length !== current.length || tuning.some(n => !Number.isInteger(n) || n < 0 || n > 127)) {
                e.target.value = current.join(',')
                setStatus(`请填写 ${current.length} 个 0 到 127 的整数，用逗号分隔`)
              } else if (tuning.join() !== current.join()) run(document.setGuitar({ tuning }))
            }}/>
          </label>
        </div>
</div></details>
      )}
      {allowed('voice.multipart') && (
<details className="sf-section"><summary>声部与谱式</summary><div className="sf-section-body">        <div className="part-panel">
          <div className="part-tabs">
            <button className={activePartId === 'all' ? 'active' : ''} onClick={() => {
              setActivePartId('all')
              setRenderNotation(document.partsList().find(p => p.melodyKind === 'normal')?.notation ?? renderNotation)
            }}>全部声部</button>
            {document.partsList().map(part => (
              <button key={part.id} className={activePartId === part.id ? 'active' : ''} onClick={() => { setActivePartId(part.id); setRenderNotation(part.notation); setSelectedId(part.measures.flatMap(m => m.notes)[0]?.id ?? null) }}>
                {part.name} <small>{{jianpu:'简谱',staff:'五线谱',tab:'TAB'}[part.notation]}</small>
              </button>
            ))}
            <button title="新增一个并排声部（与现有声部按小节对齐）" onClick={() => {
              const source = document.partsList().find(part => part.melodyKind === 'normal' && part.notation === renderNotation)
                || document.partsList().find(part => part.melodyKind === 'normal')
                || document.partsList()[0]
              if (!source) return
              const nextSerial = document.partsList().length + 1
              run(document.addPart(`声部 ${nextSerial}`, renderNotation, source.id))
              setActivePartId('all')
              setStatus(`已添加声部 ${nextSerial}（并排显示）`)
            }}>+ 添加声部</button>
          </div>

          <div className="part-tabs" style={{ marginTop: 6 }}>
            <span className="editor-sub" style={{ alignSelf: 'center' }}>谱面视图</span>
            {(['jianpu', 'staff', 'tab'] as NotationType[]).map(n => (
              <button key={n} className={renderNotation === n ? 'active' : ''} onClick={() => {
                setRenderNotation(n)

                const targets = (activePartId && activePartId !== 'all' ? [activePartId] : document.partsList().map(part => part.id))
                  .filter(id => document.getPart(id)?.melodyKind !== 'extension')
                targets.forEach(id => run(document.setPartNotation(id, n)))
              }}>{n === 'jianpu' ? '简谱' : n === 'staff' ? '五线谱' : '六线谱'}</button>
            ))}
          </div>
          {activePartId && activePartId !== 'all' && document.getPart(activePartId) && (
            <div className="part-props">
              <label>名称 <input value={document.getPart(activePartId)?.name || ''} onChange={e => run(document.setPartName(activePartId, e.target.value))} /></label>
              {document.getPart(activePartId)?.notation === 'jianpu' && document.partsList().length > 1 &&
                <label>隐藏小节 <input key={activePartId + ':' + document.getPart(activePartId)?.localHiddenMeasures?.join(',')}
                  type="text" placeholder="如 1-4,9" title="全部声部视图中隐藏指定小节，整行隐藏时收起该声部"
                  defaultValue={document.getPart(activePartId)?.localHiddenMeasures?.join(',') || ''}
                  onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur() }}
                  onBlur={e => {
                    const el = e.currentTarget
                    const part = document.getPart(activePartId)!
                    const numbers = new Set<number>()
                    for (const token of el.value.trim().split(/[,，、\s]+/).filter(Boolean)) {
                      const range = token.match(/^(\d+)(?:-(\d+))?$/)
                      const from = Number(range?.[1]), to = Number(range?.[2] ?? from)
                      if (!range || from < 1 || to < from || to > part.measures.length) {
                        el.value = part.localHiddenMeasures?.join(',') || ''
                        return setStatus('请填写有效小节号，例如 1-4,6')
                      }
                      for (let i = from; i <= to; i++) numbers.add(i)
                    }
                    if ([...numbers].join(',') !== (part.localHiddenMeasures || []).join(','))
                      run(document.setPartLocalHidden(activePartId, [...numbers]))
                  }} /></label>}
              <label>乐器 <input value={document.getPart(activePartId)?.instrument || ''} placeholder="如 Piano" onChange={e => run(document.setPartInstrument(activePartId, e.target.value))} /></label>
              <label>音量 <input type="number" min={0} max={100} value={document.getPart(activePartId)?.volume ?? 80} onChange={e => run(document.setPartVolume(activePartId, Number(e.target.value)))} /></label>
              {document.getPart(activePartId)?.notation === 'staff' && document.partsList().filter(p => p.notation === 'staff').length > 1 && <>
                <label>分组 <input value={document.getPart(activePartId)?.group || ''} onChange={e => run(document.setPartGroup(activePartId, e.target.value))} /></label>
                <label>排序 <input type="number" value={document.getPart(activePartId)?.order ?? 0} onChange={e => run(document.setPartOrder(activePartId, Number(e.target.value)))} /></label>
                <label>连谱号 <select value={document.getPart(activePartId)?.bracket || 'none'} onChange={e => run(document.setPartBracket(activePartId, e.target.value as 'brace' | 'bracket' | 'none'))}><option value="none">无</option><option value="brace">花连谱号</option><option value="bracket">直连谱号</option></select></label>
              </>}
              <label><input type="checkbox" checked={document.getPart(activePartId)?.showName ?? true} onChange={e => run(document.setPartShowName(activePartId, e.target.checked))} /> 谱面显示名称</label>
              <label><input type="checkbox" checked={document.getPart(activePartId)?.visible ?? true} onChange={e => run(document.setPartVisible(activePartId, e.target.checked))} /> 显示</label>
              <label>谱式 <select value={document.getPart(activePartId)?.notation || 'jianpu'} onChange={e => {
                const next = e.target.value as NotationType
                run(document.setPartNotation(activePartId, next))

                setRenderNotation(next)
              }}>
                <option value="jianpu">简谱</option><option value="staff">五线谱</option><option value="tab">六线谱</option>
              </select></label>
            </div>
          )}
          {allowed('view.mixedNotation') && activePartId && activePartId !== 'all' && (() => {
            const activePart = document.getPart(activePartId)
            const compareOptions: NotationType[] = activePart?.notation === 'jianpu' ? ['staff'] : activePart?.notation === 'staff' ? ['jianpu'] : []
            if (!compareOptions.length) return null
            const currentCompare = activePart?.compareNotation && compareOptions.includes(activePart.compareNotation) ? activePart.compareNotation : null
            return (
              <div className="part-props">
                <label>对照谱视图 <select value={currentCompare || ''} onChange={e => {
                  const next = (e.target.value || null) as NotationType | null
                  run(document.setPartCompareNotation(activePartId, next))
                }}>
                  <option value="">关闭</option>
                  {compareOptions.map(option => <option key={option} value={option}>{option === 'jianpu' ? '简谱' : '五线谱'}</option>)}
                </select></label>
                {currentCompare && <label>对照谱八度
                  <select value={activePart?.compareOctave ?? 0} onChange={e => run(document.setPartCompareOctave(activePartId, Number(e.target.value) as -1 | 0 | 1))}>
                    <option value="-1">低 8 度</option><option value="0">同度</option><option value="1">高 8 度</option>
                  </select>
                </label>}
                {currentCompare && <span className="editor-sub">当前声部同时显示 {activePart?.notation === 'jianpu' ? '简谱' : '五线谱'} + {currentCompare === 'jianpu' ? '简谱' : '五线谱'}（同一份音符，不额外发声）</span>}
              </div>
            )
          })()}
        </div>
</div></details>
      )}
      <details className="annotation-panel">
        <summary>标注管理</summary>
        <div className="annotation-add">
          <select data-ann="kind"><option value="section">段落名</option><option value="performance">演奏提示</option><option value="instrument">乐器提示</option><option value="free">自由文本</option></select>
          <input data-ann="text" placeholder="标注文字，如「副歌 · 渐强」" />
          <input data-ann="measure" type="number" min={0} placeholder="小节" title="0=不绑定小节" />
          <button onClick={() => {
            const kind = (scoreSvgRef.current?.closest('.editor-card')?.querySelector('[data-ann=kind]') as HTMLSelectElement)?.value as 'section' | 'performance' | 'instrument' | 'free'
            const text = (scoreSvgRef.current?.closest('.editor-card')?.querySelector('[data-ann=text]') as HTMLInputElement)?.value || ''
            const measure = Number((scoreSvgRef.current?.closest('.editor-card')?.querySelector('[data-ann=measure]') as HTMLInputElement)?.value || 0)
            if (!text.trim()) return
            run(document.addAnnotation(text.trim(), kind, measure))
            setStatus('已添加标注')
          }}>+ 添加</button>
        </div>
        {document.score.annotations.map(annotation => (
          <div key={annotation.id} className="annotation-row">
            <span className="annotation-kind">{annotation.kind === 'section' ? '段落' : annotation.kind === 'performance' ? '演奏' : annotation.kind === 'instrument' ? '乐器' : '自由'}</span>
            <input value={annotation.text} onChange={e => run(document.updateAnnotation(annotation.id, { text: e.target.value }))} />
            <label>小节 <input type="number" min={0} value={annotation.measureNumber} onChange={e => run(document.updateAnnotation(annotation.id, { measureNumber: Number(e.target.value) }))} /></label>
            {annotation.kind === 'free' && <>
              <label>X <input type="number" value={annotation.x} onChange={e => run(document.updateAnnotation(annotation.id, { x: Number(e.target.value) }))} /></label>
              <label>Y <input type="number" value={annotation.y} onChange={e => run(document.updateAnnotation(annotation.id, { y: Number(e.target.value) }))} /></label>
            </>}
            <button onClick={() => run(document.removeAnnotation(annotation.id))}>删除</button>
          </div>
        ))}
        {document.score.annotations.length === 0 && <p className="editor-sub">小节填 0 时，标注不绑定小节。</p>}
      </details>
      <AdvancedPanel chordTarget={chordScore && inputCursor ? chordTargetNote() : selected} tools={tools} document={document} run={run} selected={selected} setStatus={setStatus} verification={verification} onVerify={handleVerify} />
<details className="sf-section"><summary>转换谱种</summary><div className="sf-section-body">      <div className="score-global score-convert">
        <label>转换为
          <select value={convertTarget} onChange={e => setConvertTarget(e.target.value as typeof convertTarget)}>
            <option value="jianpu">简谱</option>
            <option value="functional">功能简谱</option>
            <option value="chord">和弦谱</option>
            <option value="guitar-finger">吉他指弹谱</option>
            <option value="guitar-song">吉他弹唱谱</option>
          </select>
        </label>
        <button onClick={() => {
          try {
            run(document.convertScoreType(convertTarget))
            setRenderNotation(convertTarget === 'guitar-finger' || convertTarget === 'guitar-song' ? 'tab' : 'jianpu')
            setActivePartId('all')
            setSelectedId(null)
            const label = { jianpu: '简谱', functional: '功能简谱', chord: '和弦谱', 'guitar-finger': '吉他指弹谱', 'guitar-song': '吉他弹唱谱' }[convertTarget]
            setStatus(`已整谱转换为${label}`)
          } catch (error) {
            setStatus(`整谱转换失败：${(error as Error).message}`)
          }
        }}>应用转换</button>
      </div>
</div></details>
</div>
          {allowed('style.custom') && <div className="style-panel" hidden={panel!=='layout'}>
            <nav className="sf-layout-tabs">{(['页面','字体','分行','水印'] as const).map(name=>
              <button key={name} aria-pressed={layoutTab===name} onClick={()=>setLayoutTab(name)}>{name}</button>)}</nav>
            <div className="part-props" hidden={layoutTab!=='页面'}>
            <label>PDF 纸张 <select value={document.score.style.paper} onChange={e => handleStyle({ paper: e.target.value as 'A4' | 'Letter' })}><option value="A4">A4</option><option value="Letter">Letter</option></select></label>
            <label>页面背景 <input type="color" value={document.score.style.pageBackground || '#ffffff'} onChange={e => handleStyle({ pageBackground: e.target.value })} /></label>
            <label>每行小节（0 为自动） <input type="number" min={0} max={8} value={document.score.style.measuresPerLine} onChange={e => handleStyle({ measuresPerLine: Number(e.target.value) })} /></label>
            <label>行距 <input type="number" min={0.8} max={2} step={0.1} value={document.score.style.lineSpacing} onChange={e => handleStyle({ lineSpacing: Number(e.target.value) })} /></label>
            <label><input type="checkbox" checked={document.score.style.showPageNumber} onChange={e => handleStyle({ showPageNumber: e.target.checked })} /> PDF / 打印页码</label>
            <label><input type="checkbox" checked={document.score.style.lastLineRagged} onChange={e => handleStyle({ lastLineRagged: e.target.checked })} /> 末行不铺满</label>
<details><summary>小节编号</summary><div className="sf-spacing">            <label>小节序号 <select value={document.score.style.measureNumberFrequency} onChange={e => handleStyle({ measureNumberFrequency: Number(e.target.value) })}><option value={0}>不显示</option><option value={1}>每行</option><option value={2}>每小节</option><option value={5}>每5小节</option></select></label>
            <label>序号形式 <select value={document.score.style.measureNumberForm} onChange={e => handleStyle({ measureNumberForm: e.target.value as 'plain' | 'bracket' | 'boxed' })}><option value="plain">数字</option><option value="bracket">〔数字〕</option><option value="boxed">带框</option></select></label>
</div></details>
<details><summary>间距</summary><div className="sf-spacing">            <label>声部间距 <input type="number" value={document.score.style.partSpacing} onChange={e => handleStyle({ partSpacing: Number(e.target.value) })} /></label>
            <label>歌词间距 <input type="number" value={document.score.style.lyricGap} onChange={e => handleStyle({ lyricGap: Number(e.target.value) })} /></label>
            <label>和弦间距 <input type="number" value={document.score.style.chordGap} onChange={e => handleStyle({ chordGap: Number(e.target.value) })} /></label>
            <label>谱头间距 <input type="number" value={document.score.style.headerGap} onChange={e => handleStyle({ headerGap: Number(e.target.value) })} /></label>
</div></details>
          </div>
          <div hidden={layoutTab!=="字体"} className="style-fonts">
            {(['title', 'subtitle', 'note', 'lyric', 'header'] as const).filter(key => key !== 'note' || tools.rhythmNote).map(key => {
              const font = document.score.style.fonts[key]

              const fontDefaultSize = { title: 34, subtitle: 21, note: 22, lyric: 14, header: 20, chord: 16, annotation: 16 }[key]
              return (
                <div key={key} className="style-font-row">
                  <span>{{ title:'标题', subtitle:'副标题', note:'音符', lyric:'歌词', chord:'和弦', header:'谱头', annotation:'注释' }[key]}</span>
                  <select value={font?.family || 'sans-serif'} onChange={e => handleStyle({ fonts: { ...document.score.style.fonts, [key]: { family: e.target.value, size: font?.size || fontDefaultSize, weight: font?.weight || 'normal', color: font?.color || '#000000' } } })} title={`${key} 字体`}>
                    {['sans-serif', 'serif', 'monospace', 'Arial', 'Times New Roman', '宋体', '黑体'].map(f => <option key={f} value={f}>{f}</option>)}
                  </select>
                  <input type="color" value={font?.color || '#000000'} onChange={e => handleStyle({ fonts: { ...document.score.style.fonts, [key]: { family: font?.family || 'sans-serif', size: font?.size || fontDefaultSize, weight: font?.weight || 'normal', color: e.target.value } } })} title={`${key} 颜色`} />
                  <input type="number" min={8} max={72} value={font?.size || fontDefaultSize} onChange={e => handleStyle({ fonts: { ...document.score.style.fonts, [key]: { family: font?.family || 'sans-serif', size: Number(e.target.value), weight: font?.weight || 'normal', color: font?.color || '#000000' } } })} title={`${key} 字号`} />
                  <select value={font?.weight || 'normal'} onChange={e => handleStyle({ fonts: { ...document.score.style.fonts, [key]: { family: font?.family || 'sans-serif', size: font?.size || fontDefaultSize, weight: e.target.value as 'normal' | 'bold', color: font?.color || '#000000' } } })}><option value="normal">常规</option><option value="bold">粗体</option></select>
                </div>
              )
            })}
          </div>
          <div hidden={layoutTab!=="分行"} className="style-lines">
            {document.score.style.lineOverrides.map((line, index) => (
              <div key={index} className="style-line-row">

                <label>起始小节<input type="number" min={1} value={Number(line.measureNumber) || 1} onChange={e => {
                  const overrides = [...document.score.style.lineOverrides]
                  overrides[index] = { ...line, measureNumber: String(Math.max(1, Number(e.target.value) || 1)) }
                  handleStyle({ lineOverrides: overrides })
                }} /></label>
                <label>行内排版<select value={line.layout} onChange={e => {
                  const overrides = [...document.score.style.lineOverrides]
                  overrides[index] = { ...line, layout: e.target.value as 'follow' | 'auto' | 'equal' }
                  handleStyle({ lineOverrides: overrides })
                }}><option value="follow">跟随全局</option><option value="auto">自适应</option><option value="equal">等分</option></select></label>
                <label><input type="checkbox" checked={line.pageBreak} onChange={e => {
                  const overrides = [...document.score.style.lineOverrides]
                  overrides[index] = { ...line, pageBreak: e.target.checked }
                  handleStyle({ lineOverrides: overrides })
                }} /> 分页</label>

                <label>行背景 <input type="color" value={line.background || '#ffffff'} onChange={e => {
                  const overrides = [...document.score.style.lineOverrides]
                  overrides[index] = { ...line, background: e.target.value }
                  handleStyle({ lineOverrides: overrides })
                }} /></label>
                {line.background && <button title="清除行背景" onClick={() => {
                  const overrides = [...document.score.style.lineOverrides]
                  const next = { ...line }
                  delete next.background
                  overrides[index] = next
                  handleStyle({ lineOverrides: overrides })
                }}>无背景</button>}
                {Array.from({ length: lineMarkRows }, (_, li) => (
                  <label key={li}>行{li + 1}前缀 <input style={{ width: 42 }} value={line.lyricMarks?.[li] || ''} placeholder="如 1,2" onChange={e => {
                    const overrides = [...document.score.style.lineOverrides]
                    const marks = { ...(line.lyricMarks || {}) }
                    if (e.target.value) marks[li] = e.target.value
                    else delete marks[li]
                    overrides[index] = Object.keys(marks).length ? { ...line, lyricMarks: marks } : (() => { const next = { ...line }; delete next.lyricMarks; return next })()
                    handleStyle({ lineOverrides: overrides })
                  }} /></label>
                ))}
                <button onClick={() => handleStyle({ lineOverrides: document.score.style.lineOverrides.filter((_, i) => i !== index) })}>×</button>
              </div>
            ))}
            <button onClick={() => {
              const first = document.measuresList()[0]
              handleStyle({ lineOverrides: [...document.score.style.lineOverrides, {
                measureNumber: String(first?.number || 1), layout: 'follow', lyricMode: 'follow',
                measuresPerLine: 0, afterSpacing: 0, partSpacing: 0, indent: 0, pageBreak: false,
              }] })
            }}>+ 添加分行规则</button>
          </div>
<div className="part-props" hidden={layoutTab!=='水印'}>
            <label>水印 <input value={document.score.style.watermark} placeholder="无" onChange={e => handleStyle({ watermark: e.target.value })} /></label>
<label>水印图片地址<input placeholder="HTTPS 图片地址" value={document.score.style.watermarkImage || ''} onChange={e=>handleStyle({watermarkImage:e.target.value})}/></label>
            {watermarkUrl && !embeddedWatermark && <button type="button" onClick={() => {
              if(showWatermark){setApprovedImage(null);return}
              try {
                const url = new URL(watermarkUrl)
                if(url.protocol!=='https:' || url.username || url.password) throw Error()
                setApprovedImage({owner:document,url:watermarkUrl})
              } catch {setStatus('请输入有效的 HTTPS 图片地址')}
            }}>{showWatermark ? '停止加载外部水印' : '本次允许加载外部水印'}</button>}
            <label>水印透明度 <input type="number" min={0} max={100} value={document.score.style.watermarkOpacity} onChange={e => handleStyle({ watermarkOpacity: Number(e.target.value) })} /></label>
            <label>水印角度 <input type="number" min={-90} max={90} value={document.score.style.watermarkAngle} onChange={e => handleStyle({ watermarkAngle: Number(e.target.value) })} /></label>
            <label><input type="checkbox" checked={document.score.style.watermarkTiled} onChange={e => handleStyle({ watermarkTiled: e.target.checked })} /> 水印平铺</label>
          </div>
</div>}
        </aside>
      </>}



      <div className="toolbar-tabs" role="tablist" aria-label="编辑工具分类">
        {(studio ? studioTabs : coreTabs).map(([key, label]) => (
          <button key={key} role="tab" aria-selected={effectiveToolTab === key} className={effectiveToolTab === key ? 'active' : ''} onClick={(event) => {
            setToolTab(key)
            setShowChordPanel(false)
            setShowRhythmPanel(false)
            setShowFretboard(false)
            setStudioPopup(null)
            setQuickInput(null)
            closePanel()

            if (studio && key === 'measure' && !selectedId && !inputCursor) {
              const first = document.measuresList()[0]
              if (first) setInputCursor({ measureId: first.id, slot: 0 })
            }

            if (studio && key === 'chord') {

              const fromScore = chordAnchorFromScore()
              if (fromScore) setChordAnchor(fromScore)
              else {
                const rect = event.currentTarget.getBoundingClientRect()
                const bar = scoreSvgRef.current?.closest('.editor-card')?.querySelector('.editor-toolbar')?.getBoundingClientRect()
                setChordAnchor({ x: rect.left + rect.width / 2, y: (bar?.bottom ?? rect.bottom) + 6 })
              }
              setShowChordPanel(true)
              setStatus('和弦编辑器已打开 · 点候选写入当前拍')
            }
          }}>{studio && key !== 'edit' && key !== 'notation' && <StudioIcon name={key}/>} {label}</button>
        ))}
      </div>

      <div ref={ribbon} className="editor-toolbar" data-tool-tab={effectiveToolTab}>
        {studio && <RibbonScroll/>}
        <div className="tool-group core-tool-group">
          <span className="tool-label">音高（简谱）</span>
          {[1, 2, 3, 4, 5, 6, 7].map(degree => toolButton(String(degree), 'note.pitch', () => { if (selected) run(document.setDegree(selected.id, degree)); if (selected) void playNote(document.soundingMidiOf(selected), 0.25) }, view?.degree === degree))}
          {studio && <>
            <span className="tool-inline-sep" />
            {([['whole', '1', '1/1'], ['half', '1', '1/2'], ['quarter', '1', '1/4'], ['eighth', '1_', '1/8'], ['16th', '1__', '1/16'], ['32nd', '1___', '1/32'], ['64th', '1____', '1/64']] as const).map(([value, icon, label]) => (
              <button key={value} className={inputDuration === value ? 'active' : ''} title={TYPES.find(t => t.value === value)?.label || value}
                onClick={() => setInputDuration(value)}>
                <span className="tool-icon">{icon}</span><span className="tool-text">{label}</span>
              </button>
            ))}
            {toolButton('·', 'note.dot', () => { applyDots(selected?.dots ? 0 : 1) }, !!selected?.dots)}
            {toolButton('𝄽', 'note.rest', applyRest, selected?.kind === 'rest')}
          </>}
        </div>
        <div className="tool-group core-tool-group">
          <span className="tool-label">半音 / 八度</span>
          {toolButton('♯ 半音', 'note.pitch', () => { if (selected) run(document.changeSemitone(selected.id, 1)) })}
          {toolButton('♭ 半音', 'note.pitch', () => { if (selected) run(document.changeSemitone(selected.id, -1)) })}
          {toolButton('高八度点', 'note.pitch', () => { if (selected) run(document.changeOctaveDot(selected.id, 1)) })}
          {toolButton('低八度点', 'note.pitch', () => { if (selected) run(document.changeOctaveDot(selected.id, -1)) })}
        </div>
        <div className="tool-group core-tool-group">
          <span className="tool-label">录入</span>
          {toolButton('虚拟钢琴', 'note.pitch', () => setInputMode(mode => (mode === 'piano' ? (renderNotation === 'tab' ? 'keyboard' : 'off') : 'piano')), inputMode === 'piano')}
          {toolButton('MIDI', 'note.pitch', () => setInputMode(mode => (mode === 'midi' ? (renderNotation === 'tab' ? 'guitar' : 'piano') : 'midi')), inputMode === 'midi')}
          {toolButton('输入试听', 'note.input', () => setInputPreview(v => !v), inputPreview)}
          {toolButton('辅助键盘', 'note.input', () => setShowAux(v => !v), showAux)}
          {!studio && <select value={inputDuration} onChange={e => setInputDuration(e.target.value as NoteType)} title="录入时值（键盘 1-5）">
            {TYPES.map(type => <option key={type.value} value={type.value}>{type.label}</option>)}
          </select>}
          {studio
            ? studioToolButton('⌨', '快捷键', '键盘快捷键', () => setShowShortcuts(true))
            : <button title="键盘快捷键" onClick={() => setShowShortcuts(true)}>快捷键</button>}
        </div>
        <div className="tool-group core-tool-group">
          <span className="tool-label">时值</span>
          <select
            value={selected?.type || 'quarter'}
            disabled={!selected || !allowed('note.duration')}
            onChange={event => { if (selected) run(document.setDuration(selected.id, event.target.value as NoteType, 0)) }}
          >
            {TYPES.map(type => <option key={type.value} value={type.value}>{type.label}</option>)}
          </select>
          {toolButton('附点', 'note.dot', () => { applyDots(selected?.dots ? 0 : 1) }, !!selected?.dots)}
          {toolButton('休止符', 'note.rest', applyRest, selected?.kind === 'rest')}
        </div>
        <div className="tool-group core-tool-group">
          <span className="tool-label">歌词</span>
          {studio && studioToolButton('文', '智能歌词', '智能歌词', (e) => openPopup('lyric', e?.currentTarget))}
          <LyricField
            inputRef={lyricRef}
            className={studio && studioLyricMode ? 'studio-lyric-input-active' : ''}
            value={selected?.lyric || ''}
            disabled={!selected || !allowed('lyric.basic')}
            placeholder="选中音符后输入"
            onChangeDone={text => { if (selected) run(document.setLyricSpill(selected.id, 0, text)) }}
            onEscape={() => setStudioLyricMode(false)}
          />
          <LyricField
            value={selected?.lyricLines[1] || ''}
            disabled={!selected || !allowed('lyric.multiline')}
            placeholder="第二行歌词"
            title={allowed('lyric.multiline') ? '' : features.decide('lyric.multiline', entitlements).hint}
            onChangeDone={text => { if (selected) run(document.setLyricSpill(selected.id, 1, text)) }}
          />
        </div>
        <div className="tool-group core-tool-group">
          <span className="tool-label">连线</span>
          {toolButton('同音连线', 'note.tie', () => { if (selected) run(document.toggleConnection(selected.id, 'tie')) }, !!selected?.connections.some(c => c.type === 'tie'))}
          {toolButton('连音线', 'note.slur', () => { if (selected) run(document.toggleConnection(selected.id, 'slur')) }, !!selected?.connections.some(c => c.type === 'slur'))}
          {toolButton('还原号', 'note.accidental', () => applySelectedAccidental('natural'), selected?.accidentalDisplay === 'natural')}
          {toolButton('重升', 'note.accidental', () => applySelectedAccidental('##'), selected?.accidentalDisplay === '##')}
          {toolButton('重降', 'note.accidental', () => applySelectedAccidental('bb'), selected?.accidentalDisplay === 'bb')}
        </div>
        <div className="tool-group core-tool-group">
          <span className="tool-label">记谱扩展</span>
          {studio && studioToolButton('♬', '旋律', '拓展旋律', (e) => openPopup('melody', e?.currentTarget))}
          {studio ? (
            studioToolButton('3', '多连音', '多连音', (e) => openPopup('tuplet', e?.currentTarget))
          ) : (
          <select
            value={selected?.tuplet ? `${selected.tuplet.actual}/${selected.tuplet.normal}` : ''}
            onChange={e => {
              if (!selected) return
              const [a, b] = e.target.value.split('/').map(Number)
              run(a && b ? document.setTupletRatio(selected.id, a, b) : document.setTupletRatio(selected.id, 0, 0))
            }}
            title="多连音比例"
          >
            <option value="">无连音</option>
            {TUPLET_RATIOS.map(([a, b]) => (
              <option key={`${a}/${b}`} value={`${a}/${b}`}>{a}代{b}</option>
            ))}
          </select>
          )}
          {toolButton('前倚音', 'note.grace', () => { toggleGraceWithCursor('before') }, !!selected?.grace.some(g => g.position === 'before'))}
          {toolButton('后倚音', 'note.grace', () => { toggleGraceWithCursor('after') }, !!selected?.grace.some(g => g.position === 'after'))}
          {toolButton('颤音', 'note.ornament', () => { if (selected) run(document.toggleOrnament(selected.id, 'trill')) }, !!selected?.ornaments.includes('trill'))}
          {toolButton('顿音', 'note.ornament', () => { if (selected) run(document.toggleOrnament(selected.id, 'staccato')) }, !!selected?.ornaments.includes('staccato'))}
          {toolButton('波音', 'note.ornament', () => { if (selected) run(document.toggleOrnament(selected.id, 'mordent')) }, !!selected?.ornaments.includes('mordent'))}
          {toolButton('回音', 'note.ornament', () => { if (selected) run(document.toggleOrnament(selected.id, 'turn')) }, !!selected?.ornaments.includes('turn'))}
        </div>
        <div className="tool-group core-tool-group">
          <span className="tool-label">附点/增时线</span>
          <select
            value={selected?.dots ?? 0}
            onChange={e => applyDots(Number(e.target.value))}
          >
            <option value={0}>无附点</option><option value={1}>单附点</option><option value={2}>双附点</option><option value={3}>三附点</option>
          </select>
          {toolButton('+增时线', 'note.duration', () => { if (selected) run(document.setExtraLines(selected.id, selected.extraLines + 1)) })}
          {selected?.extraLines ? <small className="tool-hint">{selected.extraLines} 条</small> : null}
        </div>
        <div className="tool-group core-tool-group">
          <span className="tool-label">临音</span>
          <select
            value={selected?.neighborTones?.upper || ''}
            onChange={e => { if (selected) run(document.setNeighborTones(selected.id, e.target.value as typeof selected.accidentalDisplay, selected?.neighborTones?.lower || '')) }}
            title="上方临音变音记号"
          >
            <option value="">上临音：无</option><option value="#">♯</option><option value="b">♭</option><option value="natural">还原</option>
          </select>
          <select
            value={selected?.neighborTones?.lower || ''}
            onChange={e => { if (selected) run(document.setNeighborTones(selected.id, selected?.neighborTones?.upper || '', e.target.value as typeof selected.accidentalDisplay)) }}
            title="下方临音变音记号"
          >
            <option value="">下临音：无</option><option value="#">♯</option><option value="b">♭</option><option value="natural">还原</option>
          </select>
        </div>
        <div className="tool-group core-tool-group">
          <span className="tool-label">多音 / 和弦</span>
          {[1, 3, 5].map(degree => toolButton(`+${degree}`, 'note.chord', () => { if (selected) run(document.toggleChordTone(selected.id, degree)) }, selected ? selected.chord.some(t => t.step === ['C', 'D', 'E', 'F', 'G', 'A', 'B'][degree - 1]) : false))}
          <input
            value={selected?.chordSymbol || ''}
            disabled={!selected || !allowed('note.chord')}
            placeholder="和弦名 C/Am"
            title={allowed('note.chord') ? '' : features.decide('note.chord', entitlements).hint}
            onChange={event => { if (selected) run(document.setChordSymbol(selected.id, event.target.value)) }}
          />
          {toolButton('和弦编辑器', 'chord.advanced', () => openPanel('chord'))}
        </div>
        <div className="tool-group core-tool-group">
          <span className="tool-label">小节结构</span>
          {studio && studioToolButton('K⁺', '转调', '曲中变调', (e) => openPopup('key', e?.currentTarget))}
          {studio && studioToolButton('4/4', '变拍', '曲中变拍', (e) => openPopup('meter', e?.currentTarget))}
          {studio && studioToolButton('𝄋', '反复术语', '反复术语', (e) => { setRepeatMeasureId(null); openPopup('repeat', e?.currentTarget) })}
          {studio && studioToolButton('♩=', '变速', '变速', (e) => openTempoPopup(e?.currentTarget))}
          {studio && studioToolButton('×N', '×N', '多次重复', (e) => openPopup('repeatcount', e?.currentTarget))}
          {studio ? (
            <div className="studio-barline-btns">
              {([['single', '｜', '单线'], ['double', '‖', '双线'], ['final', '𝄀', '终止'], ['repeat-left', '𝄆', '反复起'], ['repeat-right', '𝄇', '反复止'], ['repeat-both', '𝄆𝄇', '反复双']] as const).map(([value, icon, label]) => {
                const mid = document.noteMeasure(selected?.id || '')?.id || document.measuresList()[0]?.id
                const active = mid && document.measuresList().find(m => m.id === mid)?.barline?.style === value
                return studioToolButton(icon, label, `小节线：${label}`, () => { if (mid) run(document.setBarline(mid, value)) }, !!active)
              })}
            </div>
          ) : (
          <select
            value={document.noteMeasure(selected?.id || '')?.barline?.style || 'none'}
            onChange={e => {
              const id = document.noteMeasure(selected?.id || '')?.id || document.measuresList()[0]?.id
              if (id) run(document.setBarline(id, e.target.value as Parameters<ScoreDocument['setBarline']>[1]))
            }}
            title="小节线类型"
          >
            <option value="none">无</option><option value="single">单线</option><option value="double">双线</option>
            <option value="final">终止线</option><option value="repeat-left">反复开始</option><option value="repeat-right">反复结束</option>
            <option value="repeat-both">反复开始+结束</option>
          </select>
          )}
          {toolButton('房号1', 'measure.structure', () => {
            const id = document.noteMeasure(selected?.id || '')?.id || document.measuresList()[0]?.id
            if (id) {
              run(document.setEnding(id, { label: '1.', length: 1, stop: false, closed: true }))
              openEndingPopup(id)
            }
          })}
          {toolButton('房号2', 'measure.structure', () => {
            const id = document.noteMeasure(selected?.id || '')?.id || document.measuresList()[0]?.id
            if (id) {
              run(document.setEnding(id, { label: '2.', length: 1, stop: false, closed: true }))
              openEndingPopup(id)
            }
          })}
          <select
            value=""
            onChange={e => {
              if (!e.target.value) return
              const id = document.noteMeasure(selected?.id || '')?.id || document.measuresList()[0]?.id
              if (id) run(document.setRepeatTerm(id, e.target.value as Parameters<ScoreDocument['setRepeatTerm']>[1]))
            }}
            title="反复术语"
          >
            <option value="">+反复术语</option>
            <option value="segno">Segno 记号</option><option value="skip">Skip 跳过</option>
            <option value="coda">Coda 尾声</option><option value="ds">D.S. 从记号反复</option>
            <option value="dc">D.C. 从头反复</option><option value="fine">Fine 结束</option>
            <option value="dc-fine">D.C. al Fine</option><option value="dc-coda">D.C. al Coda</option>
          </select>
          {toolButton('清反复术语', 'measure.repeat', () => {
            const id = document.noteMeasure(selected?.id || '')?.id || document.measuresList()[0]?.id
            if (id) run(document.clearRepeatTerms(id))
          })}
          {toolButton('散拍', 'measure.repeat', () => {
            const id = document.noteMeasure(selected?.id || '')?.id || document.measuresList()[0]?.id
            const m = id ? document.measuresList().find(x => x.id === id) : null
            if (id) run(document.setRubato(id, !m?.rubato))
          })}
          <input
            type="number" min={20} max={300} placeholder={`速度(${tempoSymbolOf(document.score.beatType).glyph})`}
            title="该小节速度变化"
            onChange={e => {
              const id = document.noteMeasure(selected?.id || '')?.id || document.measuresList()[0]?.id
              if (!id || !e.target.value) return
              const factor = tempoSymbolOf(document.score.beatType).factor
              run(document.setTempoBpm(id, Math.round((Number(e.target.value) / factor) * 100) / 100))
            }}
          />
          <select
            value=""
            onChange={e => {
              if (!e.target.value) return
              const id = document.noteMeasure(selected?.id || '')?.id || document.measuresList()[0]?.id
              const [kind, source] = e.target.value.split(':')
              if (id) run(document.setRepetition(id, { kind: kind as 'motif' | 'one-bar' | 'two-bar', source: Number(source) }))
            }}
            title="内容复制型反复"
          >
            <option value="">+小节反复</option>
            <option value="motif:1">音型重复前1拍</option>
            <option value="one-bar:1">一小节反复（前一小节）</option>
            <option value="two-bar:2">两小节反复（前两小节）</option>
          </select>
        </div>
        <div className="tool-group core-tool-group">
          <span className="tool-label">五线谱</span>
          {toolButton('符干↑', 'note.pitch', () => { if (selected) run(document.setStem(selected.id, 'up')) }, selected?.stem === 'up')}
          {toolButton('符干↓', 'note.pitch', () => { if (selected) run(document.setStem(selected.id, 'down')) }, selected?.stem === 'down')}
          {toolButton('层1', 'voice.multipart', () => { if (selected) run(document.setVoice(selected.id, 1)) }, selected?.voice === 1)}
          {toolButton('层2', 'voice.multipart', () => { if (selected) run(document.setVoice(selected.id, 2)) }, selected?.voice === 2)}
          {toolButton('层3', 'voice.multipart', () => { if (selected) run(document.setVoice(selected.id, 3)) }, selected?.voice === 3)}
          {toolButton('层4', 'voice.multipart', () => { if (selected) run(document.setVoice(selected.id, 4)) }, selected?.voice === 4)}
          {toolButton('8va', 'note.pitch', () => { if (selected) run(document.setOctaveShift(selected.id, selected.octaveShift ? null : { type: 'up', size: 8 })) }, !!selected?.octaveShift)}
          {toolButton('8vb', 'note.pitch', () => { if (selected) run(document.setOctaveShift(selected.id, selected.octaveShift ? null : { type: 'down', size: 8 })) }, !!selected?.octaveShift)}
          <select
            value={clefCode(document.noteMeasure(selected?.id || '')?.clef)}
            disabled={!selected}
            title="当前小节谱号"
            onChange={e => {
              const id = document.noteMeasure(selected?.id || '')?.id
              const option = CLEF_OPTIONS.find(o => o.value === e.target.value)
              if (id) run(document.setClef(id, option ? { ...option.clef } : null))
            }}
          >
            <option value="">沿用前谱号</option>
            {CLEF_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        </div>
        <div className="tool-group core-tool-group">
          <span className="tool-label">六线谱</span>
          <select value={selected?.string ?? ''} disabled={!selected} title="弦号" onChange={e => { if (selected) run(document.setFret(selected.id, Number(e.target.value), selected.fret ?? 0)) }}>
            <option value="">弦</option>
            {Array.from({ length: document.score.guitar.tuning.length }, (_, i) => <option key={i} value={i + 1}>{i + 1}弦</option>)}
          </select>
          <select value={selected?.fret ?? ''} disabled={!selected} title="品位" onChange={e => { if (selected) run(document.setFret(selected.id, selected.string ?? 1, Number(e.target.value))) }}>
            <option value="">品位</option>
            {Array.from({ length: 13 }, (_, i) => <option key={i} value={i}>{i}</option>)}
          </select>
          {toolButton('↓拨', 'note.pitch', () => { if (selected) run(document.setStroke(selected.id, 'down')) }, selected?.stroke === 'down')}
          {toolButton('↑拨', 'note.pitch', () => { if (selected) run(document.setStroke(selected.id, 'up')) }, selected?.stroke === 'up')}
          {toolButton('指板输入', 'note.pitch', () => {

            if (renderNotation === 'tab') { setInputMode('guitar'); return }
            if (showFretboard) setShowFretboard(false)
            else openPanel('fretboard')
          }, renderNotation === 'tab' ? inputMode === 'guitar' : showFretboard)}
          {toolButton('节奏型', 'guitar.rhythm', () => openPanel('rhythm'))}
          <select
            value={document.noteMeasure(selected?.id || '')?.capo ?? 0}
            disabled={!selected}
            title="变调夹"
            onChange={e => { const id = document.noteMeasure(selected?.id || '')?.id; if (id) run(document.setCapo(id, Number(e.target.value))) }}
          >
            {Array.from({ length: 13 }, (_, i) => <option key={i} value={i}>{i === 0 ? '无Capo' : `Capo ${i}`}</option>)}
          </select>
        </div>
        <div className="tool-group core-tool-group">
          <span className="tool-label">结构</span>
          {toolButton('+ 音符', 'note.pitch', () => {
            const measureId = document.noteMeasure(selected?.id || '')?.id || document.measuresList()[0]?.id
            if (!measureId) return
            const command = document.insertNote(measureId, selected?.id)
            run(command)
            setSelectedId(command.resultId ?? null)
          })}
          {toolButton('- 删除', 'note.pitch', () => { if (selected) { const remaining = document.allNotes().filter(n => n.id !== selected.id); run(document.deleteNote(selected.id)); setSelectedId(remaining[0]?.id ?? null) } })}
        </div>
        <div className="tool-group core-tool-group">
          <span className="tool-label">多选/剪贴板</span>
          {toolButton('复制', 'edit.clipboard', handleCopy)}
          {toolButton('粘贴', 'edit.clipboard', handlePaste)}
          {toolButton('删除所选', 'edit.clipboard', handleDeleteSelected)}
          {toolButton('批量颤音', 'edit.clipboard', () => batchOrnament('trill'))}
          {toolButton('批量顿音', 'edit.clipboard', () => batchOrnament('staccato'))}
          {selectedIds.length > 0 && <small className="tool-hint">已选 {selectedIds.length} 个</small>}
        </div>
        <div className="tool-group core-tool-group">
          <span className="tool-label">历史</span>
          {toolButton('撤销', 'edit.undo', handleUndo)}
          {toolButton('重做', 'edit.undo', handleRedo)}
        </div>
        {studio && <>
          <div className="studio-tool-group studio-duration-group" data-studio-tab="basic">
            {renderNotation === 'staff' ? <>
              {staffDurationButton('whole', '全音符', '全音符 4 拍')}
              {staffDurationButton('half', '1/2', '二分音符 2 拍')}
              {staffDurationButton('quarter', '1/4', '四分音符')}
              {staffDurationButton('eighth', '1/8', '八分音符')}
              {staffDurationButton('16th', '1/16', '十六分音符')}
              {staffDurationButton('32nd', '1/32', '三十二分音符')}
              {staffDurationButton('64th', '1/64', '六十四分音符')}
            </> : <>
              {durationToolButton('quarter', 0, '1/4', '四分音符')}
              {durationToolButton('eighth', 1, '1/8', '八分音符')}
              {durationToolButton('16th', 2, '1/16', '十六分音符')}
              {durationToolButton('32nd', 3, '1/32', '三十二分音符')}
              {durationToolButton('64th', 4, '1/64', '六十四分音符')}
            </>}

            {tools.rhythmNote && studioToolButton(TOOL_ICON_GLYPHS.notex, '节奏音符', '节奏音符', () => {
              if (!selected || selected.kind === 'rest') return setStatus('请先选中一个非休止音符')
              run(document.setNoteKind(selected.id, selected.kind === 'rhythm' ? 'note' : 'rhythm'))
            }, selected?.kind === 'rhythm')}
          </div>

          {sSep('basic')}
          {sGroup('basic', [
            [TOOL_ICON_GLYPHS.dot, '附点', '附点', () => { applyDots(selected?.dots ? 0 : 1) }, !!selected?.dots],

            [renderNotation === 'staff' ? TOOL_ICON_GLYPHS.restStaff : TOOL_ICON_GLYPHS.rest, '休止符', '休止符', applyRest, selected?.kind === 'rest'],

            ...(renderNotation === 'staff' ? [] : [
              [TOOL_ICON_GLYPHS.sustain, '延音', '增时线', () => addExtraLine()] as [string, string, string, () => void],
            ]),
            [TOOL_ICON_GLYPHS.tuplet, '多连音', '多连音', (e) => openPopup('tuplet', e?.currentTarget)],
            [TOOL_ICON_GLYPHS.tie, '连线', '连音线', () => toggleLineConnection(), !!selected?.connections.some(c => c.type === 'tie' || c.type === 'slur')],
            ...(renderNotation === 'jianpu' || (renderNotation === 'staff' && !percussionKind) ? [
              ['叠', '叠音', '叠音：在当前音上方/下方叠写第二个音', (e: ReactMouseEvent<HTMLButtonElement>) => openPopup('stack', e?.currentTarget), !!selected?.chord.length] as [string, string, string, ToolClick, boolean],
            ] : []),

            ...(renderNotation === 'staff' ? [
              [TOOL_ICON_GLYPHS.staffBeamOff, '取消连杠', '取消符杠（拆开这一拍的连杠）', () => {
                if (!selected) return setStatus('请先选中要拆开连杠的音符')

                run(selected.beam ? document.setBeam(selected.id, null) : document.clearBeam(selected.id))
              }, !!selected?.beam] as [string, string, string, () => void, boolean],
              [TOOL_ICON_GLYPHS.staffBeamDir, '连杠方向', '符杠/符干方向', (e: ReactMouseEvent<HTMLButtonElement>) => openPopup('stem', e?.currentTarget)] as [string, string, string, ToolClick],
            ] : []),
            [TOOL_ICON_GLYPHS.motif, '音型重复', '音型重复', () => applyMotifRepetition()],

            ...(isTabSong && !document.score.guitar.showFretNumbers && selected?.string ?
              [[TOOL_ICON_GLYPHS.showFret, '单音品位', '单音品位', () => run(document.setFretVisible(selected.id, !selected.fretVisible)), !!selected.fretVisible] as [string, string, string, () => void, boolean]] : []),
            ...(isTabSong ? [[TOOL_ICON_GLYPHS.showFret, '显示品位', '显示品位（关=×）', () => run(document.setGuitar({ showFretNumbers: !document.score.guitar.showFretNumbers })), document.score.guitar.showFretNumbers] as [string, string, string, () => void, boolean]] : []),
          ])}
          {renderNotation === 'staff' && sSep('basic')}
          {renderNotation === 'staff' && sGroup('basic', [

            ...(percussionKind ? [] : [
              [TOOL_ICON_GLYPHS.clef, '谱号', '谱号', (e) => openPopup('clef', e?.currentTarget)] as [string, string, string, ToolClick],
              [TOOL_ICON_GLYPHS.keySig, '调号', '调号', (e) => openPopup('key', e?.currentTarget)] as [string, string, string, ToolClick],
            ]),
            [TOOL_ICON_GLYPHS.voices, '声部层', '声部层', (e) => openPopup('voice', e?.currentTarget)],
          ])}

          {renderNotation !== 'tab' && !percussionKind && sSep('basic')}
          {renderNotation !== 'tab' && !percussionKind && sGroup('basic', [
            [TOOL_ICON_GLYPHS.sharp, '升调', '升号', () => applySelectedAccidental('#'), selected?.accidentalDisplay === '#'],
            [TOOL_ICON_GLYPHS.flat, '降调', '降号', () => applySelectedAccidental('b'), selected?.accidentalDisplay === 'b'],
            [TOOL_ICON_GLYPHS.natural, '还原', '还原号', () => applySelectedAccidental('natural'), selected?.accidentalDisplay === 'natural'],
            [TOOL_ICON_GLYPHS.doubleSharp, '重升', '重升号', () => applySelectedAccidental('##'), selected?.accidentalDisplay === '##'],
            [TOOL_ICON_GLYPHS.doubleFlat, '重降', '重降号', () => applySelectedAccidental('bb'), selected?.accidentalDisplay === 'bb'],

            ...(renderNotation === 'staff' ? [
              [TOOL_ICON_GLYPHS.octave8va, '高八度', '标 8va（高八度演奏）；再点一次删除', () => {
                if (!selected) return setStatus('请先选中要添加八度线的音符')
                if (selected.octaveShift?.type === 'up') { clearOctaveShiftRun(selected.id); return }
                run(document.setOctaveShift(selected.id, { type: 'up', size: 8 }))
                setStatus('已标 8va（高八度演奏）')
              }, selected?.octaveShift?.type === 'up'] as [string, string, string, () => void, boolean],
              [TOOL_ICON_GLYPHS.octave8vb, '低八度', '标 8vb（低八度演奏）；再点一次删除', () => {
                if (!selected) return setStatus('请先选中要添加八度线的音符')
                if (selected.octaveShift?.type === 'down') { clearOctaveShiftRun(selected.id); return }
                run(document.setOctaveShift(selected.id, { type: 'down', size: 8 }))
                setStatus('已标 8vb（低八度演奏）')
              }, selected?.octaveShift?.type === 'down'] as [string, string, string, () => void, boolean],
            ] : []),
          ])}
          {sSep('basic')}
          {sGroup('basic', [

            ...(percussionKind === 'drum-kit' ? [] : [
              [TOOL_ICON_GLYPHS.graceBefore, '前倚音', '前倚音', () => { toggleGraceWithCursor('before') }, !!selected?.grace.some(g => g.position === 'before')] as [string, string, string, () => void, boolean],
              [TOOL_ICON_GLYPHS.graceAfter, '后倚音', '后倚音', () => { toggleGraceWithCursor('after') }, !!selected?.grace.some(g => g.position === 'after')] as [string, string, string, () => void, boolean],
            ]),

            ...(percussionKind ? [] : [

              ...(renderNotation === 'staff' ? [] : [
                [TOOL_ICON_GLYPHS.keyChange, '转调', '曲中变调', (e: ReactMouseEvent<HTMLButtonElement>) => openPopup('key', e?.currentTarget)] as [string, string, string, ToolClick],
              ]),
              [TOOL_ICON_GLYPHS.keyDown, '降半音', '降半音', () => shiftPitch(-1)] as [string, string, string, () => void],
              [TOOL_ICON_GLYPHS.keyUp, '升半音', '升半音', () => shiftPitch(1)] as [string, string, string, () => void],
              [TOOL_ICON_GLYPHS.keyDown8, '降八度', '降八度', () => shiftPitch(-1, true)] as [string, string, string, () => void],
              [TOOL_ICON_GLYPHS.keyUp8, '升八度', '升八度', () => shiftPitch(1, true)] as [string, string, string, () => void],
            ]),
          ])}
          {sGroup('measure', [
            ...(renderNotation === 'staff' ? [[TOOL_ICON_GLYPHS.barDashed, '虚小节线', '虚小节线（虚线）', () => { const id = currentMeasureId(); if (id) run(document.setBarline(id, 'dashed')) }] as [string, string, string, () => void]] : []),
            [TOOL_ICON_GLYPHS.barLine, '小节线', '小节线', () => { const id = currentMeasureId(); if (id) run(document.setBarline(id, 'single')) }] as [string, string, string, () => void],
            [TOOL_ICON_GLYPHS.barLoopStart, '重复开始', '反复开始', () => { const id = currentMeasureId(); if (id) run(document.setBarline(id, 'repeat-left')) }],
            [TOOL_ICON_GLYPHS.barPart, '段落线', '段落双线', () => { const id = currentMeasureId(); if (id) run(document.setBarline(id, 'double')) }],
            [TOOL_ICON_GLYPHS.barLoopEnd, '重复结束', '反复结束', () => { const id = currentMeasureId(); if (id) run(document.setBarline(id, 'repeat-right')) }],
            [TOOL_ICON_GLYPHS.barStop, '结束', '终止线', () => { const id = currentMeasureId(); if (id) run(document.setBarline(id, 'final')) }],
          ])}
          {sSep('measure')}
          {sGroup('measure', [
            [TOOL_ICON_GLYPHS.barBeat, '变拍', '曲中变拍', (e) => openPopup('meter', e?.currentTarget)],
            [TOOL_ICON_GLYPHS.barBpm, '变速', '变速', (e) => openTempoPopup(e?.currentTarget)],
          ])}
          {sSep('measure')}
          {sGroup('measure', [
            [TOOL_ICON_GLYPHS.repeatTerm, '反复术语', '反复术语', (e) => { setRepeatMeasureId(null); openPopup('repeat', e?.currentTarget) }],
            [TOOL_ICON_GLYPHS.repeatHouse, '重复房子', '房号', () => {
              const id = currentMeasureId()
              if (!id) return

              if (!document.measuresList().find(m => m.id === id)?.ending) {
                run(document.setEnding(id, { label: '1.', length: 1, stop: false, closed: true }))
              }
              openEndingPopup(id)
            }],
            [TOOL_ICON_GLYPHS.loopX2, '多次重复', '多次重复', (e) => openPopup('repeatcount', e?.currentTarget)],
            [TOOL_ICON_GLYPHS.repeat1, '单斜杠', '单斜杠', () => { const id = currentMeasureId(); if (id) run(document.setBarline(id, 'slash')) }],
            [TOOL_ICON_GLYPHS.repeat2, '双斜杆', '双斜杠', () => { const id = currentMeasureId(); if (id) run(document.setBarline(id, 'slash-double')) }],
            chordScore ? [TOOL_ICON_GLYPHS.skip, '跳过小节', '切换跳过小节', () => {
              const measure = document.measuresList().find(m => m.id === currentMeasureId())
              if (measure) run(document.setChordSkip(measure.id, !measure.chordSkip))
            }] : [TOOL_ICON_GLYPHS.skip, '小节休止', '小节休止', restCurrentMeasure],
          ])}
          {sSep('measure')}
          {sGroup('measure', [
            [TOOL_ICON_GLYPHS.addBar, '插入小节', '插入小节', () => { const id = currentMeasureId(); if (id) run(document.insertMeasure(id, 'before')) }],
            [TOOL_ICON_GLYPHS.deleteBar, '删除小节', '删除小节', () => {

              const id = (selected ? document.noteMeasure(selected.id)?.id : undefined) || inputCursor?.measureId
              if (!id) { setStatus('先点一下要删除的小节（点空拍也算选中）'); showWarning('请先选中要删除的小节'); return }
              if (document.measuresList().length <= 1) { setStatus('只剩一个小节，不能再删'); showWarning('至少保留一个小节'); return }
              run(document.deleteMeasure(id))
            }],
            [TOOL_ICON_GLYPHS.nextLine, '换行', '在此小节前换行', addLineBreakHere],
            [TOOL_ICON_GLYPHS.prevLine, '上移', '声部上移', moveMeasureUp],
            [TOOL_ICON_GLYPHS.resetLine, '重置行', '重置行设置', resetLineHere],
          ])}

          {(() => {
            const target = chordTargetNote()
            const current = target?.chordMark?.root
              ? chordTextOf({ ...target.chordMark, display: document.score.chordDisplay }, document.score.tonic)
              : ''
            const chip: [string, string, string, ToolClick, boolean?][] = current
              ? [[current, '当前和弦', '编辑当前和弦', () => openPanel('chord')]]
              : []
            if (chordScore) chip.push([TOOL_ICON_GLYPHS.keyChange, '转调', '曲中变调', e => openPopup('key', e?.currentTarget)])
            return sGroup('chord', [...chip,
              ['—', '延音', '和弦延音', () => { const id = ensureChordTargetId(); if (id) run(document.setChordMark(id, { mark: 'sustain' })) }],
              ['\\', renderNotation === 'tab' ? '空和弦' : '休止符', '空和弦（谱面写 \\，表示这一拍不弹和弦）', () => { const id = ensureChordTargetId(); if (id) run(document.setChordMark(id, { mark: 'rest' })) }],

              ['⌫', '清空和弦', '清除当前拍的和弦标记', () => { const id = chordTargetNote()?.id; if (id) run(document.setChordSymbol(id, '')); else setStatus('当前拍没有可清除的和弦') }],
            ])
          })()}

          {sGroup('text', [
            [TOOL_ICON_GLYPHS.lyricAdd, '歌词', renderNotation === 'staff' ? '加一行歌词（在谱表下方直接输入）' : '歌词', addLyricRow],
            ...(chordScore ? [['A', '段落', '编辑段落名和底色', (event) => {
              const measure = layout.find(m => m.id === currentMeasureId())
              if (measure) editSection(Number(measure.number), event?.currentTarget)
            }] as [string, string, string, ToolClick]] : []),
            [TOOL_ICON_GLYPHS.lyricAdd, '智能歌词', '智能歌词', (e) => openPopup('lyric', e?.currentTarget)],
            [TOOL_ICON_GLYPHS.markIcon, '标注', '文字标注', () => setQuickInput({ kind: 'annotation', label: '文字标注', value: '' })],
            [TOOL_ICON_GLYPHS.markIcon, '文本段落', '文本段落', () => setQuickInput({ kind: 'textpara', label: '文本段落', value: '' })],
          ])}

          {toolTab === 'text' && renderNotation === 'jianpu' && !chordScore && <div className="studio-lyric-inputs">
            {!unpitched && <LyricField placeholder="演唱提示" title="每段歌词前的演唱提示，如女领、合"
              value={selected?.lyricCue || ''} disabled={!selected}
              onChangeDone={text => { if (selected) run(document.setLyricCue(selected.id, text)) }} />}
            {Array.from({ length: Math.max(1, selected?.lyricLines.length || 0) }, (_, li) => (
              <LyricField key={li} placeholder={li === 0 ? '歌词 1' : `歌词 ${li + 1}`}
                value={selected?.lyricLines[li] || ''} disabled={!selected}
                onChangeDone={text => { if (selected) run(document.setLyricSpill(selected.id, li, text)) }} />
            ))}
          </div>}
          {sGroup('extra', [
            [TOOL_ICON_GLYPHS.lyricAdd, '旋律', '拓展旋律', (e) => openPopup('melody', e?.currentTarget)],
            [TOOL_ICON_GLYPHS.addBar, '自由旋律', '自由旋律', setFreeMelody],

            ...(renderNotation === 'jianpu' && !chordScore && (percussionKind || document.score.scoreType === 'jianpu')
              ? [[TOOL_ICON_GLYPHS.addBar, '拆分声部', '拆分声部', splitVoiceHere] as [string, string, string, () => void]]
              : []),
          ])}
          {chordScore && toolTab === 'color' && <div className="chord-color-tools">
            <span>小节底色</span>
            {['#ffb5ad', '#ffcf95', '#ffe8a1', '#b9eabb', '#96e3dd', '#a5cdff', '#c8b7fa', '#ffbbe3', ''].map((color, index) =>
              <button key={color} type="button" aria-label={['红色','橙色','黄色','绿色','青色','蓝色','紫色','粉色','清除底色'][index]}
                style={{ backgroundColor: color || 'white' }} onClick={() => {
                  const id = inputCursor?.measureId || currentMeasureId() || document.measuresList()[0]?.id
                  if (id) run(document.setChordColor(id, color))
                }}>{color ? '' : '×'}</button>)}
          </div>}
          <div className="studio-tool-group studio-mark-group" data-studio-tab="mark">
            <div className="studio-mark-groups">
              {visibleMarkGroups.map(group => (
                <button key={group.key} className={`studio-mark-group-tab${markGroup === group.key ? ' active' : ''}`}
                  title={`${group.name}记号`} onClick={() => setMarkGroup(group.key)}>{group.key === 'guitar' && document.score.scoreType === 'electric' ? '电吉他' : group.name}</button>
              ))}
            </div>
            <div className="studio-mark-items" ref={markItemsRef}
              style={markGrid.cols
                ? {
                  gridTemplateColumns: `repeat(${markGrid.cols}, 48px)`,
                  gridTemplateRows: `repeat(${markGrid.rows}, 48px)`,
                  gridAutoFlow: 'row',
                }
                : undefined}>
              {activeMarkGroup.items.map(item => studioToolButton(
                item.glyph || item.text || item.label.slice(0, 1),
                item.label,
                item.label,
                () => {
                  if ((item.id === 'dy11' || item.id === 'dy12') && selectedIds.length > 1) {
                    const chosen = new Set(selectedIds)
                    for (const part of document.partsList()) {
                      const notes = part.measures.flatMap(m => m.notes).filter(n => n.kind !== 'rest')
                      const first = notes.find(n => chosen.has(n.id))
                      if (!first) continue
                      const voice = notes.filter(n => n.voice === first.voice)
                      const indices = voice.flatMap((n, i) => chosen.has(n.id) ? [i] : [])
                      if (indices.length !== chosen.size) break
                      run(document.setHairpin(first.id, item.id, indices[indices.length - 1] - indices[0]))
                      clearMultiSelect()
                      setSelectedId(first.id)
                      return
                    }
                    setStatus('请选择同一声部的起止音符')
                    return
                  }
                  if (!selected) return
                  const note = selected
                  if (note.ornaments.includes(item.id)) {
                    run(document.toggleOrnament(note.id, item.id))
                    return
                  }

                  if (ARTICULATION_IDS.has(item.id) && note.string != null && note.fret != null) {
                    const part = document.partsList().find(p => p.measures.some(m => m.notes.includes(note)))
                    const voice = part?.measures.flatMap(m => m.notes.filter(n => n.voice === note.voice)) ?? []
                    const next = voice[voice.indexOf(note) + 1]
                    if (next?.kind === 'note' && next.string === note.string && next.fret === note.fret) {
                      setStatus('相邻两音同弦同品，无法显示连奏。请选择同弦不同品的音符。')
                      return
                    }
                  }
                  const articulationVictim = ARTICULATION_IDS.has(item.id)
                    ? note.ornaments.find(id => ARTICULATION_IDS.has(id) && id !== item.id)
                    : undefined
                  if (articulationVictim) {
                    run(document.replaceOrnament(note.id, articulationVictim, item.id))
                    return
                  }

                  const victim = note.ornaments.find(ornamentId => {
                    const rule = MARK_RULE[ornamentId]
                    return !!rule && item.type !== 0 && rule.group === activeMarkGroup.key
                      && rule.slot === item.slot && rule.type === item.type
                  })
                  run(victim
                    ? document.replaceOrnament(note.id, victim, item.id)
                    : document.toggleOrnament(note.id, item.id))
                },
                !!selected?.ornaments.includes(item.id),
                item.id,
                !item.glyph,
                item.art,
              ))}
            </div>
          </div>
        </>}
        {studio && <RibbonScroll end/>}
      </div>

      {percussionKind && (
        <PercussionPads kind={percussionKind}
          visible={studio && inputMode !== 'off' && !lyricsMode && !previewMode}
          partName={document.partsList().find(p => p.measures.some(m => m.id === inputCursor?.measureId || m.notes.some(n => n.id === selectedId)))?.name ?? document.partsList()[0]?.name}
          onPad={(step, alter, octave) => inputVirtualNote(step, alter, octave)} />
      )}
      <VirtualKeyboard

        visible={(inputMode === 'piano' || inputMode === 'keyboard') && !percussionKind && (renderNotation !== 'tab' || studio) && !lyricsMode}
        fullWidth={studio && inputMode === 'piano'}
        mode={inputMode === 'keyboard' ? 'keyboard' : 'piano'}
        octave={keyboardOctave}
        tonic={keyboardTonic}
        labelMode={renderNotation === 'staff' ? 'name' : 'degree'}
        onOctaveChange={setKeyboardOctave}
        onNote={inputVirtualNote}
        onSettings={() => setShowStudioShortcuts(true)}
      />
      <MidiInput
        enabled={inputMode === 'midi'}
        studio={studio}
        onNote={midi => {
          const { step, alter, octave } = midiToStepAlterOctave(midi)
          inputVirtualNote(step, alter, octave)
        }}
      />
      {showChordPanel && (() => {

        const chordNote = chordTargetNote()

        return (
          <div className="chord-anchor" ref={chordPopup}>
            <ChordPanel acceptsShortcut={acceptsShortcut}
              chord={chordNote?.chordMark || null}
              tonic={tonicByMeasureId.get(chordNote ? document.noteMeasure(chordNote.id)?.id ?? '' : '') ?? keyboardTonic}
              display={document.score.chordDisplay}
              onChange={patch => {
                const id = chordNote?.id || ensureChordTargetId()
                if (id) run(document.setChordMark(id, patch))
              }}
              onCommit={advanceChordTarget}
              onDelete={() => { const id = chordNote?.id; if (id) run(document.setChordSymbol(id, '')) }}
              onClose={() => setShowChordPanel(false)}
            />
          </div>
        )
      })()}
      {studio && renderNotation === 'tab' && tabStandby && !lyricsMode && (

        <div className="tab-input-standby" aria-label="底部输入面板状态">
          <span>{tabStandby}</span>
        </div>
      )}
      <Fretboard

        visible={!showRhythmPanel && toolTab !== 'chord' && !lyricsMode
          && (renderNotation === 'tab' ? inputMode === 'guitar' || inputMode === 'off' : showFretboard)}
        hideClose={studio && renderNotation === 'tab'}
        onRhythm={() => openPanel('rhythm')}
        tuning={document.score.guitar.tuning}
        label={INSTRUMENTS[document.score.guitar.instrument]?.label ?? '吉他'}
        multi={fretMulti}
        followChord={fretFollowChord}
        strum={fretStrum}
        onToggleMulti={() => setFretMulti(value => { if (!value) setFretFollowChord(false); return !value })}
        onToggleFollow={() => setFretFollowChord(value => { if (!value) setFretMulti(false); return !value })}
        onToggleStrum={() => {
          setFretStrum(!fretStrum)
          setStatus(fretStrum ? '已关闭扫弦：点击指板输入单音' : '扫弦：点击输入单音，按住某弦上下拖到另一根弦 = 扫弦')
        }}
        rhythmLabel={document.score.guitar.instrument === 'bass' ? '贝斯音型' : '节奏型'}
        onClose={() => setShowFretboard(false)}
        onPick={(string, fret) => {
          const tuning = document.score.guitar.tuning
          const pitch = midiToStepAlterOctave((tuning[tuning.length - string] ?? 40) + fret)
          if (graceCursor) {
            const grace = document.getNote(graceCursor.noteId)?.grace.find(g => g.id === graceCursor.graceId || g.pending)
            if (grace) {
              run(document.setGracePitch(graceCursor.noteId, grace.id, pitch.step, pitch.alter, pitch.octave, string))
              setGraceCursor(null)
              setStatus(`倚音已写到 ${string} 弦 ${fret} 品`)
              return
            }
          }

          if (fretMulti) {
            const target = chordTargetNote()
            if (target && target.kind === 'note') {
              if (target.step === pitch.step && target.alter === pitch.alter && target.octave === pitch.octave) {
                setStatus('多音：这一格就是基准音，换别的弦/品叠加（再点同一格可取消）')
                return
              }

              const alreadyHad = target.chord.some(t => t.step === pitch.step && t.alter === pitch.alter && t.octave === pitch.octave)
              run(document.toggleChordPitch(target.id, pitch))
              setStatus(`多音：本拍已${alreadyHad ? '取消' : '叠加'} ${pitch.step}${pitch.alter > 0 ? '#' : pitch.alter < 0 ? 'b' : ''}${pitch.octave}`)
              return
            }
            const cursorBefore = inputCursor
            const id = inputNote(pitch.step, pitch.alter, pitch.octave, inputDuration, 'note', { string, fret })
            if (id) {
              lastInsertedRef.current = id
              setSelectedId(id)

              if (cursorBefore) setInputCursor(cursorBefore)
              setStatus('多音：已在本拍落基准音，继续点其它弦叠加')
            } else {
              setStatus('多音：这一拍放不下新音符，先清一下本拍或换个空拍')
            }
            return
          }

          if (fretFollowChord) {
            const measureId = inputCursor?.measureId || (selected ? document.noteMeasure(selected.id)?.id : undefined)
            const measure = measureId ? document.measuresList().find(m => m.id === measureId) : undefined
            const symbol = [...(measure?.notes || [])].reverse().find(n => n.chordSymbol)?.chordSymbol || ''
            const shapeName = symbol.split('/')[0]
            const shape = CHORD_FINGERINGS[shapeName]
            if (!shape || tuning.length !== 6) {
              setStatus(`跟随和弦需要小节里已有和弦名（当前只支持 6 弦吉他常用开放和弦${shapeName ? `，${shapeName} 没收录` : ''}）`)
              return
            }
            const entries = [...shape]
              .map((digit, index) => ({ string: 6 - index, fret: digit === 'x' ? -1 : Number(digit) }))
              .filter(entry => entry.fret >= 0)
            const base = entries.reduce((low, entry) => (entry.string > low.string ? entry : low), entries[0])
            const basePitch = midiToStepAlterOctave(tuning[tuning.length - base.string] + base.fret)
            const id = inputNote(basePitch.step, basePitch.alter, basePitch.octave, inputDuration, 'note', { string: base.string, fret: base.fret })
            if (!id) return
            for (const entry of entries) {
              if (entry.string === base.string) continue
              const tone = midiToStepAlterOctave(tuning[tuning.length - entry.string] + entry.fret)
              run(document.toggleChordPitch(id, { step: tone.step, alter: tone.alter, octave: tone.octave }))
            }
            setSelectedId(id)
            setStatus(`跟随和弦：按 ${shapeName} 铺了 ${entries.length} 个音`)
            return
          }

          if (selected) {
            run(document.setFret(selected.id, string, fret))
            setStatus(`已把选中音符改到 ${string} 弦 ${fret} 品`)
            return
          }

          inputNote(pitch.step, pitch.alter, pitch.octave, inputDuration, 'note', { string, fret })
          setStatus(`已在 ${string} 弦 ${fret} 品录入 ${pitch.step}${pitch.alter > 0 ? '#' : pitch.alter < 0 ? 'b' : ''}${pitch.octave}`)
        }}
        onStrum={(from, to, direction) => {
          if (selected) {
            run(document.setStroke(selected.id, direction, { from, to }))
            setStatus(`已给选中音符标记 ${Math.max(from, to)}→${Math.min(from, to)} 弦${direction === 'up' ? '上' : '下'}扫`)
            return
          }

          const tuning = document.score.guitar.tuning
          const pitch = midiToStepAlterOctave(tuning[tuning.length - from] ?? 40)
          inputNote(pitch.step, pitch.alter, pitch.octave, inputDuration, 'note', { string: from, fret: 0 }, { direction, span: { from, to } })
          setStatus(`已录入 ${Math.max(from, to)}→${Math.min(from, to)} 弦${direction === 'up' ? '上' : '下'}扫`)
        }}
      />
      {tools.tab && showRhythmPanel && (
        <RhythmPanel
          meter={`${document.score.beats}/${document.score.beatType}`}
          instrument={document.score.guitar.instrument}
          missingChordBeat={rhythmMissingChordBeat}
          onApply={applyRhythm}
          onSaveCurrent={saveCurrentRhythm}
          onClose={() => setShowRhythmPanel(false)}
        />
      )}
      {showShare && (
        <SharePanel
          title={document.score.title}
          xml={document.toXML()}
          onClose={() => setShowShare(false)}
        />
      )}
      {showShortcuts && (
        <ShortcutPanel
          onClose={() => setShowShortcuts(false)}
          onApply={config => setKeyboardConfig(config)}
        />
      )}
      {showKeyCheat && (
        <KeyCheatPanel config={keyboardConfig} />
      )}
      {studio && showStudioShortcuts && (
        <StudioShortcutDialog
          config={keyboardConfig}
          onClose={() => setShowStudioShortcuts(false)}
          onApply={config => setKeyboardConfig(config)}
        />
      )}
      <div className="editor-info">
        {selected && view ? (
          <span>
            已选：第 {document.measuresList().findIndex(m => m.notes.some(n => n.id === selected.id)) + 1} 小节 · 音 <strong>{selected.kind === 'rest' ? '休止符' : Number.isFinite(view.degree) ? view.degree : '—'}</strong>
            {view.accidental && <strong>{view.accidental}</strong>}
            {view.octaveDot > 0 && <span> · 高 {view.octaveDot} 个八度</span>}
            {view.octaveDot < 0 && <span> · 低 {-view.octaveDot} 个八度</span>}
            {' · '}{selected.type === 'whole' ? '全音符' : selected.type === 'half' ? '二分音符' : selected.type === 'quarter' ? '四分音符' : selected.type === 'eighth' ? '八分音符' : selected.type === '16th' ? '十六分音符' : selected.type === '32nd' ? '三十二分音符' : '六十四分音符'}
            {selected.dots ? ' · 附点' : ''}
            {selected.chordSymbol && ` · 和弦 ${selected.chordSymbol}`}
            {selected.lyric && ` · 歌词「${selected.lyric}」`}
          </span>
        ) : <span>点击谱面上的音符开始编辑</span>}
      </div>

      {allowed('play.full') && (
        <div className="play-bar">
          <button className={playing ? 'active' : ''} onClick={() => { void handlePlay() }}>{playing ? '停止' : '播放全谱'}</button>
          <label>速度 <input type="range" min={40} max={200} value={tempoDisplayBpm(bpm, document.score.beatType)} onChange={e => { const v = Number(e.target.value) / tempoSymbolOf(document.score.beatType).factor; setBpm(v); playback.setBpm(v) }} /> {tempoSymbolOf(document.score.beatType).glyph} {tempoDisplayBpm(bpm, document.score.beatType)} BPM</label>
          <label><input type="checkbox" checked={loop} onChange={e => setLoop(e.target.checked)} /> 循环</label>
          <label><input type="checkbox" checked={metronome} onChange={e => setMetronome(e.target.checked)} /> 节拍器</label>
          <label>预备拍 <input type="number" min={0} max={2} value={countIn} onChange={e => setCountIn(Number(e.target.value))} /> 小节</label>
          <label>移调 <input type="number" min={-12} max={12} value={playTranspose} onChange={e => setPlayTranspose(Number(e.target.value))} /> 半音</label>
          <label>从第 <input type="number" min={1} max={document.measuresList().length} value={startMeasure} onChange={e => setStartMeasure(Number(e.target.value))} /> 小节</label>
          <span ref={playCursorRef} className="play-cursor" />
        </div>
      )}

      {allowed('dynamicScore') && (
        <details className="dynamic-panel">
          <summary>动态谱（6 步制作 / 音轨 / 波形 / 光标 / 片段工具）</summary>
          <div className="dynamic-steps">
            {['文本谱完成', '切动态谱', '上传配乐并定位', '调音量/M/S', '选模式/比例/光标/水印', '保存导出'].map((label, index) => (
              <button key={label} className={dynamic.step === index ? 'active' : ''} onClick={() => updateDynamic({ step: index })}>{index + 1}. {label}</button>
            ))}
          </div>
          <div className="part-props">
            <label>画面 <select value={dynamic.mode} onChange={e => updateDynamic({ mode: e.target.value as 'scroll' | 'paper' })}><option value="scroll">横向滚动</option><option value="paper">纸张排版</option></select></label>
            <label>视频比例 <select value={dynamic.videoRatio} onChange={e => updateDynamic({ videoRatio: e.target.value })}><option value="original">原始</option><option value="16:9">16:9</option><option value="9:16">9:16</option><option value="4:3">4:3</option><option value="3:4">3:4</option><option value="1:1">1:1</option></select></label>
            <label>光标颜色 <input type="color" value={dynamic.cursorColor} onChange={e => updateDynamic({ cursorColor: e.target.value })} /></label>
            <label>光标粗细 <input type="number" min={1} max={8} value={dynamic.cursorWidth} onChange={e => updateDynamic({ cursorWidth: Number(e.target.value) })} /></label>
            <label><input type="checkbox" checked={dynamic.highlightMeasure} onChange={e => updateDynamic({ highlightMeasure: e.target.checked })} /> 小节高亮</label>
            <label>小节背景色 <input type="color" value={dynamic.measureBackground || '#ffffff'} onChange={e => updateDynamic({ measureBackground: e.target.value })} /></label>
            <label>水印 <input value={dynamic.watermark} placeholder="无" onChange={e => updateDynamic({ watermark: e.target.value })} /></label>
            <label>循环区间 第<input type="number" min={1} value={dynamic.loopRange?.startBeat || 1} onChange={e => updateDynamic({ loopRange: { startBeat: Number(e.target.value), endBeat: dynamic.loopRange?.endBeat || 8 } })} /> 至 <input type="number" min={1} value={dynamic.loopRange?.endBeat || 8} onChange={e => updateDynamic({ loopRange: { startBeat: dynamic.loopRange?.startBeat || 1, endBeat: Number(e.target.value) } })} /> 拍</label>
            <button onClick={() => audioInputRef.current?.click()}>+ 上传音频</button>
            <input ref={audioInputRef} type="file" accept="audio/*" multiple hidden onChange={e => { void handleAudioUpload(e.target.files); e.target.value = '' }} />
          </div>
          <div className="timeline-controls">
            <label>定位线 <input type="range" min={0} max={30} step={0.1} value={cursorPos} onChange={e => moveCursor(Number(e.target.value))} /> {formatTime(cursorPos)}</label>
          </div>
          {dynamic.tracks.map(track => (
            <div key={track.id} className="track-row">
              <span className="track-name">{track.name}{track.sourceUrl && <small> ✓真实音频</small>}</span>
              <svg width={200} height={24} className="track-wave" aria-label={`${track.name} 波形`} onClick={e => {
                const rect = e.currentTarget.getBoundingClientRect()
                moveCursor(((e.clientX - rect.left) / rect.width) * 30)
              }}>
                {track.waveform.map((v, i) => <line key={i} x1={i * (200 / track.waveform.length)} x2={i * (200 / track.waveform.length)} y1={12 - v * 10} y2={12 + v * 10} stroke={track.muted ? '#cbd5e1' : '#64748b'} strokeWidth={1} />)}
                <line x1={(cursorPos / 30) * 200} x2={(cursorPos / 30) * 200} y1={0} y2={24} stroke="#ef4444" strokeWidth={1} />
              </svg>
              <label>音量 <input type="range" min={0} max={100} value={track.volume} onChange={e => updateDynamic(p => ({ ...p, tracks: p.tracks.map(t => t.id === track.id ? { ...t, volume: Number(e.target.value) } : t) }))} /></label>
              <label>偏移 <input type="number" step={0.1} value={track.offsetSec} onChange={e => updateDynamic(p => ({ ...p, tracks: p.tracks.map(t => t.id === track.id ? { ...t, offsetSec: Number(e.target.value) } : t) }))} /></label>
              <label><input type="checkbox" checked={track.muted} onChange={e => updateDynamic(p => ({ ...p, tracks: p.tracks.map(t => t.id === track.id ? { ...t, muted: e.target.checked } : t) }))} /> 静音</label>
              <label><input type="checkbox" checked={track.solo} onChange={e => updateDynamic(p => ({ ...p, tracks: p.tracks.map(t => t.id === track.id ? { ...t, solo: e.target.checked } : t) }))} /> 独奏</label>
              <button onClick={() => splitClip(track.id)}>分割</button>
              <button onClick={() => deleteClipAtCursor(track.id)}>删除片段</button>
              <button onClick={resetClips}>重置片段</button>
              <button onClick={() => updateDynamic(p => ({ ...p, tracks: p.tracks.filter(t => t.id !== track.id) }))}>删除音轨</button>
            </div>
          ))}
          {dynamic.tracks.length === 0 && <p className="editor-sub">上传音频后可对齐波形、分割片段与播放光标（视频导出按决策不做）</p>}
        </details>
      )}

      <div className="view-switch">
        <span className="tool-label">谱面视图</span>
        {(['jianpu', 'staff', 'tab'] as NotationType[]).map(n => (
          <button key={n} className={renderNotation === n ? 'active' : ''} onClick={() => setRenderNotation(n)}>
            {n === 'jianpu' ? '简谱' : n === 'staff' ? '五线谱' : '六线谱'}
          </button>
        ))}
      </div>

      {showAux && (
        <div className="aux-keyboard" style={{ left: auxPos.x, top: auxPos.y }}
          onPointerDown={event => {
            if ((event.target as HTMLElement).tagName === 'BUTTON') return
            dragRef.current = { x: event.clientX, y: event.clientY, originX: auxPos.x, originY: auxPos.y }
            event.currentTarget.setPointerCapture(event.pointerId)
          }}
          onPointerMove={event => {
            const drag = dragRef.current
            if (!drag) return
            setAuxPos({ x: Math.max(0, drag.originX + event.clientX - drag.x), y: Math.max(0, drag.originY + event.clientY - drag.y) })
          }}
          onPointerUp={() => { dragRef.current = null }}
        >
          <strong>辅助键盘</strong>
          <button onClick={() => {
            const notes = document.allNotes()
            const index = notes.findIndex(note => note.id === selectedId)
            const next = notes[index + 1]
            if (next) setSelectedId(next.id)
          }} title="后移（→）">后移</button>
          <button onClick={() => {
            const notes = document.allNotes()
            const index = notes.findIndex(note => note.id === selectedId)
            const previous = notes[index - 1]
            if (previous) setSelectedId(previous.id)
          }} title="前移（←）">前移</button>
          <button onClick={() => {
            const currentMeasure = selected ? document.noteMeasure(selected.id) : null
            const measures = document.measuresList()
            const index = currentMeasure ? measures.findIndex(measure => measure.id === currentMeasure.id) : -1
            const next = measures[index + 1]
            const note = next?.notes[0]
            if (note) setSelectedId(note.id)
          }} title="下小节（Tab）">下小节</button>
          <button onClick={handleDeleteSelected} title="删除（⌫）">删除</button>
          <small>拖动标题可移动</small>
        </div>
      )}

      <div className={`preview-bar ${previewMode ? 'active' : ''}`}>
        <button onClick={() => setPreviewMode(value => !value)}>{previewMode ? '退出预览' : '进入预览（只读）'}</button>
        <label>缩放 <input type="range" min={0.5} max={2} step={0.1} value={previewZoom} onChange={e => setPreviewZoom(Number(e.target.value))} /> {Math.round(previewZoom * 100)}%</label>
        <button onClick={() => setPreviewZoom(1)}>100%</button>
        <button onClick={() => {
          if (window.document.fullscreenElement) void window.document.exitFullscreen()
          else void window.document.documentElement.requestFullscreen?.()
        }}>全屏</button>
        <span className="editor-sub">只读检查排版效果</span>
      </div>

      <div className="score-zoom" ref={zoomContainer}>
      <div className="score-zoom-frame" style={{
        width: (studio ? 1040 : 1140) * canvasZoom,
        height: svgHeight * (studio ? 1040 / 1140 : 1) * canvasZoom,
      }}>
      <div className="score-canvas" style={{ transform: `scale(${canvasZoom})`, transformOrigin: 'top left' }}>
        <svg ref={scoreSvgRef}
          data-empty-melody={melodyLayer.length && melodyLayer.every(layer => layer.measures.every(m => !m.notes.length)) ? 'true' : undefined}
          onClickCapture={event => {
          if (previewMode || !(event.target instanceof Element)) return
          const endingId = event.target.closest<SVGElement>('[data-ending-id]')?.dataset.endingId
          if (endingId) { event.stopPropagation(); openEndingPopup(endingId); return }
          const mark = event.target.closest<SVGElement>('[data-mark]')
          const noteId = mark?.closest<SVGElement>('[data-note-id]')?.dataset.noteId
          if (!noteId || !mark?.dataset.mark) return
          const index = document.getNote(noteId)?.ornaments.indexOf(mark.dataset.mark) ?? -1
          if (index < 0) return
          event.stopPropagation()
          setSelectedId(null)
          clearMultiSelect()
          setOrnamentMenu({ noteId, index, x: event.clientX, y: event.clientY })
        }} width={1140} height={svgHeight} viewBox={`0 0 1140 ${svgHeight}`} role="img" aria-label={`${previewMode ? '预览' : '可编辑'}${renderNotation === 'staff' ? '五线谱' : renderNotation === 'tab' ? '六线谱' : '简谱'}`}
          style={{ backgroundColor: document.score.style.pageBackground || 'transparent' }}>
          {showWatermark && <defs>
            <pattern id="watermark-tile" width="180" height="120" patternUnits="userSpaceOnUse">
              <image href={watermarkUrl} width="180" height="120" opacity={document.score.style.watermarkOpacity / 100} />
            </pattern>
          </defs>}
          <defs>
            {Object.values(ACCIDENTAL_GLYPHS).map(glyph => (
              <symbol key={glyph.id} id={glyph.id} viewBox={glyph.viewBox} overflow="visible" strokeLinejoin="round">
                <path d={glyph.d} />
              </symbol>
            ))}
          </defs>
          {systemBands.map(({y,height,fill}) => <rect className="score-system-band" key={y}
            x={16} y={y} width={1108} height={height} fill={fill} pointerEvents="none" />)}
          {Array.from({ length: pageCount - 1 }, (_, page) => (
            <line key={`page-break-${page}`} className="page-break" x1={0} x2={1140} y1={(page + 1) * pageHeight - 24} y2={(page + 1) * pageHeight - 24} />
          ))}

          {!studio && document.score.style.showPageNumber && Array.from({ length: pageCount }, (_, page) => (
            <text key={`page-${page}`} x={570} y={(page + 1) * pageHeight - 8} textAnchor="middle"
              style={document.score.style.pageNumberFont ? {
                fontFamily: document.score.style.pageNumberFont.family,
                fontSize: document.score.style.pageNumberFont.size,
                fontWeight: document.score.style.pageNumberFont.weight,
                fill: document.score.style.pageNumberFont.color,
              } : undefined}>
              {page + 1}
            </text>
          ))}
          {showWatermark && (document.score.style.watermarkTiled
            ? <rect x={0} y={0} width={1140} height={svgHeight} fill="url(#watermark-tile)" style={{ pointerEvents: 'none' }} />
            : <image href={watermarkUrl} x={420} y={svgHeight / 2 - 60} width={300} height={120}
                opacity={document.score.style.watermarkOpacity / 100}
                transform={`rotate(${document.score.style.watermarkAngle} 570 ${svgHeight / 2})`} style={{ pointerEvents: 'none' }} />)}
          {titleRows.main.map((line, index) => <text key={`title-${index}`} className="sheet-title" x={570}
            y={studio ? STUDIO_TITLE_Y + index * titleStep : 32 + index * titleStep} textAnchor="middle"
            style={{ ...(studio ? { fontSize: 34, fontWeight: 400, fill: '#101010' } : {}), ...fontStyle('title') }}>{line}</text>)}
          {titleRows.sub.map((line, index) => <text key={`subtitle-${index}`} className="sheet-subtitle" x={570}
            y={studio ? STUDIO_TITLE_Y + subOffset + index * subStep : 54 + index * subStep} textAnchor="middle"
            style={{ ...(studio ? { fontSize: 21, fontWeight: 400, fill: '#2d2d2d' } : {}), ...fontStyle('subtitle') }}>{line}</text>)}
          {!studio && document.score.author && <text className="sheet-author" x={document.score.authorAlign === 'right' ? 1090 : 54} y={78}
            textAnchor={document.score.authorAlign === 'right' ? 'end' : 'start'} style={fontStyle('header')}>{document.score.author}</text>}
          {studio && document.score.author && (() => {

            const lines = titleRows.authors
            const alignRight = document.score.authorAlign === 'right'
            const authorX = alignRight ? 1069 : studioScoreHeadLeft

            const authorY = STUDIO_AUTHOR_Y
            return <g className="studio-head-author">
              {lines.map((line, index) => <text key={index} x={authorX} y={authorY + index * authorStep}
                textAnchor={alignRight ? 'end' : 'start'} style={fontStyle('header')}>{line}</text>)}
            </g>
          })()}
          {studio && (() => {

            const headLeft = studioScoreHeadLeft
            const display = document.score.headerDisplay

            if (chordScore) {
              const headBpm = document.measuresList()[0]?.tempoBpm ?? document.score.bpm
              const tonic = document.score.tonic
              const beats = document.measuresList()[0]?.timeChange?.beats || document.score.beats
              const beatType = document.measuresList()[0]?.timeChange?.beatType || document.score.beatType
              return <g className="studio-score-head chord-head">
                {display.showKey && !unpitched && <text x={headLeft} y={STUDIO_HEAD_TONIC_Y} className="studio-head-tonic">{tonic}调</text>}
                {display.showTime && <text x={headLeft + 50} y={STUDIO_HEAD_TONIC_Y} className="studio-head-meter-inline">{beats}/{beatType}</text>}
                {display.showTempo && <text x={headLeft} y={STUDIO_HEAD_TEMPO_Y} className="studio-head-tempo">{tempoSymbolOf(beatType).glyph} = {tempoDisplayBpm(headBpm, beatType)}</text>}
              </g>
            }

            if (renderNotation === 'staff' && !mixedMode) {
              const first = layout[0]

              const headBpm = document.measuresList()[0]?.tempoBpm ?? document.score.bpm
              const headBeatType = document.measuresList()[0]?.timeChange?.beatType || document.score.beatType
              const tempoGlyph = tempoSymbolOf(headBeatType).glyph
              const headDisplayBpm = tempoDisplayBpm(headBpm, headBeatType)
              return <g className="studio-score-head">
                {display.showTempo && (staffRenderGroups.length >= 2 && first

                  ? <text x={first.x + 48.9} y={first.y - 68} className="studio-head-tempo staff-head-tempo">{tempoGlyph} = {headDisplayBpm}</text>
                  : <text x={first ? first.x + (staffRenderGroups.length >= 2 ? 21 : 0) : headLeft} y={first ? first.y - (staffRenderGroups.length >= 2 ? 52 : 62) : 152} className="studio-head-tempo">{tempoGlyph}= {headDisplayBpm}</text>)}
              </g>
            }

            const headBpm = document.measuresList()[0]?.tempoBpm ?? document.score.bpm

            const tonic = document.score.tonic
            const beats = document.measuresList()[0]?.timeChange?.beats || document.score.beats
            const beatType = document.measuresList()[0]?.timeChange?.beatType || document.score.beatType

            const meterWidth = 14
            const meterLeft = headLeft + (display.showKey && !unpitched ? 53.4 : 0)
            const meterCx = meterLeft + meterWidth / 2
            return <g className={`studio-score-head${renderNotation === 'tab' ? ' tab-score-head' : ''}`}>
              {display.showKey && !unpitched && <text x={headLeft} y={STUDIO_HEAD_TONIC_Y} className="studio-head-tonic">
                <tspan>1</tspan><tspan dx={2.8}>=</tspan><tspan dx={2.8}>{tonic}</tspan>
              </text>}
              {display.showTime && !mixedMode && Array.from(new Map([
                { beats, beatType },
                ...(display.showMeterChanges ? document.measuresList().flatMap(m => m.timeChange ? [m.timeChange] : []) : []),
              ].map(m => [m.beats + '/' + m.beatType, m])).values()).map((meter, i) =>
                <g key={i} transform={`translate(${i * 26} 0)`}>
                <text x={0} y={0} textAnchor="middle" className="studio-head-meter"
                  transform={`translate(${meterCx} ${STUDIO_HEAD_METER_TOP}) scale(1 0.72)`}>{meter.beats}</text>
                <line className="studio-head-meter-line" x1={meterLeft} y1={STUDIO_HEAD_METER_LINE_Y} x2={meterLeft + meterWidth} y2={STUDIO_HEAD_METER_LINE_Y} />
                <text x={0} y={0} textAnchor="middle" className="studio-head-meter"
                  transform={`translate(${meterCx} ${STUDIO_HEAD_METER_BOTTOM}) scale(1 0.72)`}>{meter.beatType}</text>
              </g>)}
              {(display.showTempo || display.expression) && <text x={headLeft} y={STUDIO_HEAD_TEMPO_Y} className="studio-head-tempo">
                {display.showTempo && <tspan>{tempoSymbolOf(beatType).glyph} = {tempoDisplayBpm(headBpm, beatType)}</tspan>}
                {display.expression && <tspan dx={display.showTempo ? 12 : 0}>{display.expression}</tspan>}
              </text>}
            </g>
          })()}

          {studio && document.allNotes().length === 0 && document.score.annotations.length === 0
            && <g className="studio-text-placeholders" onClick={() => { setToolTab('text'); setQuickInput({ kind: 'textpara', label: '文本段落', value: '' }) }}>
            <rect className="studio-text-hotzone" x={Math.max(2, studioScoreHeadLeft - 8)} y={176} width={260} height={48} fill="transparent" />
            <text x={studioScoreHeadLeft} y={194} className="studio-placeholder-text">请输入文本</text>
            <text x={studioScoreHeadLeft} y={216} className="studio-placeholder-text">请输入文本</text>
          </g>}
          {renderNotation === 'staff' && !mixedMode && (staffRenderGroups.length >= 2
            ? staffRenderGroups.map((group, groupIndex) => renderStaffScore(group.measures, {
                key: `grand-staff-${group.part.id}`,
                primary: groupIndex === 0,
                grand: true,
              }))
            : renderStaffScore(layout, { key: 'staff', primary: true, grand: false }))}
          {mixedMode && mixedStaffViews.map(view => renderStaffScore(view.measures, {
            key: `mixed-staff-${view.row.key}`,
            primary: false,
            grand: false,
            mixed: true,
            hideBars: view.row.groupBrace,
          }))}
          {mixedMode && studio && mixedSystems.length > 0 && (() => {

            const timeSigText = (value: number) => String(value).split('').map(ch => {
              const digit = Number(ch)
              return Number.isFinite(digit) ? String.fromCharCode(0xE080 + digit) : ch
            }).join('')
            const firstMeter = {
              beats: document.measuresList()[0]?.timeChange?.beats || document.score.beats || 4,
              beatType: document.measuresList()[0]?.timeChange?.beatType || document.score.beatType || 4,
            }
            return <g className="staff-grand-overlay mixed-overlay">
              {mixedSystems.map((system, systemIndex) => {
                const cols = mixedSystemColumns(system)
                if (!cols) return null
                const runs: { a: number; b: number }[] = []
                for (let i = 0; i < system.rows.length;) {
                  let j = i + 1
                  while (j < system.rows.length && system.rows[j].row.part.group === system.rows[i].row.part.group) j += 1
                  runs.push({ a: i, b: j - 1 })
                  i = j
                }
                return <g key={`mixed-system-${systemIndex}`}>
                  {runs.map(run => {
                    const firstEntry = system.rows[run.a]
                    const lastEntry = system.rows[run.b]
                    const rowCount = run.b - run.a + 1
                    const allStaff = system.rows.slice(run.a, run.b + 1).every(entry => entry.row.notation === 'staff')
                    const isBrace = rowCount >= 2 && allStaff && system.rows.slice(run.a, run.b + 1).some(entry => entry.row.part.bracket === 'brace')
                    const firstY = firstEntry.measures[0].y
                    const lastY = lastEntry.measures[0].y
                    const isGroup = rowCount >= 2 || firstEntry.row.role === 'compare' || lastEntry.row.role === 'compare'
                    if (!isGroup) {

                      if (systemIndex !== 0) return null
                      const name = firstEntry.row.part
                      return name.showName ? <text key={`mixed-name-${name.id}`} className="staff-part-name"
                        x={cols.left - 28} y={firstY - (firstEntry.row.notation === 'jianpu' ? 4 : 12)} textAnchor="end">{name.name}</text> : null
                    }
                    if (isBrace) {
                      const braceX = cols.left - 20
                      const topLine = firstY - 36
                      const bottomBase = lastY
                      const height = bottomBase - topLine
                      return <g key={`mixed-group-${run.a}`}>
                        <path className="staff-grand-brace" d={GRAND_BRACE_LOCAL}
                          transform={`translate(${braceX} ${topLine}) scale(${12 / 15} ${height / 100})`} />
                        {systemIndex === 0 && (() => {
                          const names = system.rows.slice(run.a, run.b + 1).map(entry => entry.row.part)
                          const single = names.every(part => part.name === names[0].name)
                          if (single) {
                            return names[0].showName ? <text className="staff-part-name" x={braceX - 10} y={(firstY + lastY) / 2 + 6} textAnchor="end">{names[0].name}</text> : null
                          }
                          return system.rows.slice(run.a, run.b + 1).map(entry => entry.row.part.showName && (
                            <text key={`mixed-name-${entry.row.part.id}`} className="staff-part-name"
                              x={braceX - 10} y={entry.measures[0].y - 12} textAnchor="end">{entry.row.part.name}</text>
                          ))
                        })()}
                        {systemIndex > 0 && run.a === 0 && <text className="staff-measure-number" x={cols.left - 10} y={topLine - 24}>{firstEntry.measures[0].number}</text>}

                        {(() => {
                          const measures = firstEntry.measures
                          const y1 = firstY - 36
                          const y2 = lastY
                          const bounds = [...measures.map(m => m.x), measures[measures.length - 1].x + measures[measures.length - 1].width]
                          const staffBaselines = system.rows.slice(run.a, run.b + 1).map(entry => entry.measures[0].y)
                          return bounds.map((bx, k) => {
                            const leftStyle = k < measures.length ? (measures[k].barline?.style || '') : ''
                            const prevStyle = k > 0 ? (measures[k - 1].barline?.style || '') : ''
                            const forward = leftStyle === 'repeat-left' || leftStyle === 'repeat-both'
                            const backward = prevStyle === 'repeat-right' || prevStyle === 'repeat-both'
                            const repeat = forward && backward ? 'repeat-both' : forward ? 'repeat-left' : backward ? 'repeat-right' : ''
                            const isFinal = prevStyle === 'light-heavy' || prevStyle === 'final'
                            const isDouble = prevStyle === 'double'
                            const bar = (dx: number, width: number, id: string) => (
                              <line key={`mixed-bar-${systemIndex}-${run.a}-${k}-${id}`} className="staff-system-barline"
                                x1={bx + dx} x2={bx + dx} y1={y1} y2={y2} strokeWidth={width} />
                            )
                            const dots = (dxs: number[]) => dxs.flatMap(dx => staffBaselines.flatMap((base, gi) => (
                              [base - 22.5, base - 13.5].map((dy, yi) => (
                                <circle key={`mixed-dot-${systemIndex}-${run.a}-${k}-${gi}-${yi}-${dx}`} className="staff-repeat-dot"
                                  cx={bx + dx} cy={dy} r={1.3} />
                              ))
                            )))
                            if (repeat === 'repeat-left') return <g key={`mixed-rep-${k}`}>{bar(0, 2.8, 't')}{bar(3.6, 1.3, 'n')}{dots([8.2])}</g>
                            if (repeat === 'repeat-right') return <g key={`mixed-rep-${k}`}>{bar(-3.6, 1.3, 'n')}{bar(0, 2.8, 't')}{dots([-8.2])}</g>
                            if (repeat === 'repeat-both') return <g key={`mixed-rep-${k}`}>{bar(-3.6, 1.3, 'n')}{bar(0, 2.8, 't')}{bar(3.6, 1.3, 'n2')}{dots([-8.2, 8.2])}</g>
                            if (isFinal) return <g key={`mixed-fin-${k}`}>{bar(-4, 1.3, 'n')}{bar(0, 5, 'f')}</g>
                            if (isDouble) return <g key={`mixed-dbl-${k}`}>{bar(-3.6, 1.3, 'n')}{bar(0, 1.3, 'n2')}</g>
                            return bar(0, 1.3, 'n')
                          })
                        })()}
                      </g>
                    }

                    const bracketX = cols.left - 16
                    const topBase = firstEntry.measures[0].y
                    const bottomBase = lastEntry.measures[0].y
                    const lineTop = Math.max(8, topBase - (firstEntry.row.notation === 'jianpu' ? 26 : 48))
                    const lineBottom = Math.min(1140, bottomBase + (lastEntry.row.notation === 'jianpu' ? 12 : 10))
                    const hooks = jianpuBracketPaths(bracketX, lineTop, lineBottom)

                    const partNames: { part: EditorPart; y: number; jianpu: boolean }[] = []
                    system.rows.slice(run.a, run.b + 1).forEach((entry, idx) => {
                      if (idx > 0 && system.rows[run.a + idx - 1].row.part.id === entry.row.part.id) return
                      partNames.push({ part: entry.row.part, y: entry.measures[0].y, jianpu: entry.row.notation === 'jianpu' })
                    })
                    return <g key={`mixed-group-${run.a}`}>
                      <g className="jianpu-part-bracket">
                        <line x1={bracketX} x2={bracketX} y1={lineTop} y2={lineBottom} strokeWidth={JIANPU_BRACKET.thickW} />
                        <line x1={bracketX + JIANPU_BRACKET.gap} x2={bracketX + JIANPU_BRACKET.gap} y1={lineTop} y2={lineBottom} strokeWidth={JIANPU_BRACKET.thinW} />
                        <path d={hooks.top} />
                        <path d={hooks.bottom} />
                      </g>
                      {systemIndex === 0 && partNames.map(item => item.part.showName && (
                        <text key={`mixed-name-${item.part.id}`} className="staff-part-name"
                          x={bracketX - 12} y={item.jianpu ? item.y - 4 : item.y - 12} textAnchor="end">{item.part.name}</text>
                      ))}
                      {systemIndex > 0 && run.a === 0 && (
                        <text className="staff-measure-number" x={bracketX + 1} y={lineTop - 8}>{firstEntry.measures[0].number}</text>
                      )}
                    </g>
                  })}

                  {systemIndex === 0 && system.rows.filter(entry => entry.row.notation === 'jianpu').map(entry => {
                    const first = entry.measures[0]
                    const colLeft = first.x - 12
                    const x = colLeft + 17
                    const longMeter = String(firstMeter.beats).length > 1 || String(firstMeter.beatType).length > 1
                    return <g key={`mixed-jp-meter-${entry.row.key}`} className="staff-timesig">
                      <text className="staff-timesig-glyph" x={x} y={first.y - 16} textAnchor="middle"
                        style={{ fontSize: longMeter ? 26 : 32 }}>{timeSigText(firstMeter.beats)}</text>
                      <text className="staff-timesig-glyph" x={x} y={first.y + 6} textAnchor="middle"
                        style={{ fontSize: longMeter ? 26 : 32 }}>{timeSigText(firstMeter.beatType)}</text>
                    </g>
                  })}
                </g>
              })}
            </g>
          })()}
          {renderNotation === 'staff' && staffRenderGroups.length >= 2 && staffGrandSystems.length > 0 && (() => {

            const gapOffset = GRAND_STAFF_GAP * (staffRenderGroups.length - 1)
            const bracket = staffRenderParts[0]?.bracket || 'brace'
            return <g className="staff-grand-overlay">
              {staffGrandSystems.map((system, systemIndex) => {
                const columns = system.top.map((measure, index) => ({
                  top: measure,
                  bottom: system.bottom[index] || { ...measure, y: measure.y + gapOffset },
                }))
                if (!columns.length) return null
                const topLine = columns[0].top.y - 36
                const bottomBaseline = columns[0].top.y + gapOffset
                const last = columns[columns.length - 1].top
                const boundaries = [...columns.map(col => col.top.x), last.x + last.width]
                const staffBaselines = staffRenderGroups.map((_, gi) => columns[0].top.y + gi * GRAND_STAFF_GAP)
                const braceX = columns[0].top.x - 17
                const braceH = bottomBaseline - topLine
                return <g key={`grand-system-${systemIndex}`}>
                  {bracket === 'brace'
                    ? <path className="staff-grand-brace" d={GRAND_BRACE_LOCAL}
                        transform={`translate(${braceX} ${topLine}) scale(${12 / 15} ${braceH / 100})`} />
                    : <>
                        <line className="staff-system-barline" x1={braceX + 12} x2={braceX + 12} y1={topLine} y2={bottomBaseline} strokeWidth={1.6} />
                        <line className="staff-system-barline" x1={braceX + 4} x2={braceX + 12} y1={topLine} y2={topLine} strokeWidth={1.6} />
                        <line className="staff-system-barline" x1={braceX + 4} x2={braceX + 12} y1={bottomBaseline} y2={bottomBaseline} strokeWidth={1.6} />
                      </>}
                  {systemIndex === 0 && staffRenderGroups.map((group, gi) => group.part.showName && (
                    <text key={`grand-part-name-${group.part.id}`} className="staff-part-name"
                      x={columns[0].top.x - 27} y={columns[0].top.y + gi * GRAND_STAFF_GAP - 12} textAnchor="end">
                      {group.part.name}
                    </text>
                  ))}
                  {systemIndex > 0 && (
                    <text className="staff-measure-number" x={columns[0].top.x + 2} y={topLine - 21} textAnchor="middle">
                      {staffRenderGroups[0]?.part.measures[0]?.pickup && staffRenderGroups[0].part.measures[0].number === '1' &&
                        /^\d+$/.test(columns[0].top.number) ? Number(columns[0].top.number) - 1 : columns[0].top.number}
                    </text>
                  )}
                  {boundaries.map((x, k) => {
                    const leftStyle = k < columns.length ? (columns[k].top.barline?.style || '') : ''
                    const prevStyle = k > 0 ? (columns[k - 1].top.barline?.style || '') : ''
                    const forward = leftStyle === 'repeat-left' || leftStyle === 'repeat-both'
                    const backward = prevStyle === 'repeat-right' || prevStyle === 'repeat-both'
                    const repeat = forward && backward ? 'repeat-both' : forward ? 'repeat-left' : backward ? 'repeat-right' : ''
                    const isFinal = prevStyle === 'light-heavy' || prevStyle === 'final'
                    const isDouble = prevStyle === 'double'
                    const barline = (dx: number, width: number, id: string) => (
                      <line key={`grand-bar-${systemIndex}-${k}-${id}`} className="staff-system-barline"
                        x1={x + dx} x2={x + dx} y1={topLine} y2={bottomBaseline} strokeWidth={width} />
                    )
                    const dots = (dxs: number[]) => dxs.flatMap((dx, di) => staffBaselines.flatMap((base, gi) => (
                      [base - 22.5, base - 13.5].map((dy, yi) => (
                        <circle key={`grand-dot-${systemIndex}-${k}-${di}-${gi}-${yi}`} className="staff-repeat-dot"
                          cx={x + dx} cy={dy} r={1.3} />
                      ))
                    )))
                    if (repeat === 'repeat-left') return <g key={`grand-repeat-${systemIndex}-${k}`}>{barline(0, 2.8, 'thick')}{barline(3.6, 1.3, 'thin')}{dots([8.2])}</g>
                    if (repeat === 'repeat-right') return <g key={`grand-repeat-${systemIndex}-${k}`}>{barline(-3.6, 1.3, 'thin')}{barline(0, 2.8, 'thick')}{dots([-8.2])}</g>
                    if (repeat === 'repeat-both') return <g key={`grand-repeat-${systemIndex}-${k}`}>{barline(-3.6, 1.3, 'thin')}{barline(0, 2.8, 'thick')}{barline(3.6, 1.3, 'thin2')}{dots([-8.2, 8.2])}</g>
                    if (isFinal) return <g key={`grand-final-${systemIndex}-${k}`}>{barline(-4, 1.3, 'thin')}{barline(0, 5, 'final')}</g>
                    if (isDouble) return <g key={`grand-double-${systemIndex}-${k}`}>{barline(-3.6, 1.3, 'thin')}{barline(0, 1.3, 'thin2')}</g>
                    return barline(0, 1.3, 'thin')
                  })}
                </g>
              })}
            </g>
          })()}
          {renderNotation === 'tab' && <TabScore lyricFontStyle={lyricFont} verseGap={verseGap} chordGap={chordGap}
            onGracePick={previewMode ? undefined : (noteId, graceId) => {
              setSelectedId(noteId)
              setGraceCursor({ noteId, graceId })
            }}
            measures={layout}
            selectedId={selectedId}
            selectedIds={selectedIds}
            tuning={document.score.guitar.tuning}
            beats={document.score.beats || 4}
            beatType={document.score.beatType || 4}
            showChordFrames={document.score.guitar.chordBoxEveryBeat}
            showJianpu={document.score.guitar.compare === 'jianpu'}
            showFretNumbers={document.score.guitar.showFretNumbers}
            hasMelody={melodyLayer.length > 0}
            numberFrequency={document.score.style.measureNumberFrequency}
            cursor={previewMode ? null : inputCursor}
            chordEditing={toolTab === 'chord'}
            jianpuOf={note => document.toJianpu(note)}
            onPickBeat={previewMode ? undefined : pickChordAt}
            onPickSlot={previewMode ? undefined : (measureId, beat) => {

              setSelectedId(null)
              clearMultiSelect()
              const clickedMeasure = document.measuresList().find(m => m.id === measureId)
              const meterBeats = clickedMeasure?.timeChange?.beats || document.score.beats || 4
              const meterType = clickedMeasure?.timeChange?.beatType || document.score.beatType || 4
              const meterLayout = beatLayout(meterBeats, meterType)
              const pos = beat * (4 / meterType)
              setInputCursor({ measureId, slot: Math.min(meterLayout.count - 1, Math.floor(pos / meterLayout.unit + 1e-6)), pos })

              if (toolTab === 'chord') {
                openPanel('chord')
                setStatus(`已选到第 ${beat + 1} 拍 · 点候选和弦就写到这一拍`)
                return
              }
              setShowChordPanel(false)
              setShowRhythmPanel(false)
              setStatus(`光标在第 ${beat + 1} 拍 · 点底部指板或切钢琴键盘（键盘图标）落音，写完自动跳下一拍`)
            }}
            onSelect={select}
          />}
          {renderNotation === 'tab' && melodyLayer.map(layer => (
            <MelodyLayer key={`melody-${layer.partId}`}
              measures={layer.measures}
              beats={document.score.beats || 4}
              selectedId={selectedId}
              selectedIds={selectedIds}
              jianpuOf={note => document.toJianpu(note)}
              inputCursor={inputCursor}
              bandRows={melodyBandDrawnAt}
              lyricBand={showMelodyLyricBand ? {
                lines: melodyLyricLines,
                onCommit: (noteId, line, value) => run(document.setLyricLine(noteId, line, value)),

                onCommitBeat: (measureId, beat, line, value) => {
                  const owner = document.measuresList().find(m => m.id === measureId)
                  const id = ensureRestAtBeat(measureId, beat, owner?.notes[0]?.voice || 1)
                  if (!id) return
                  run(document.setLyricLine(id, line, value))
                  setStatus('已在这一拍补上休止符并写入歌词')
                },
              } : null}
              onSelect={previewMode ? undefined : select}
              onPickBeat={previewMode ? undefined : (measureId, beat) => {

                setSelectedId(null)
                clearMultiSelect()
                setInputCursor({ measureId, slot: beat })
                setStatus(`旋律层：已选到第 ${beat + 1} 拍`)
              }} />
          ))}

          {studio && (renderNotation === 'jianpu' || mixedMode) && !chordScore && (() => {
            const positions = new Map<string, { x: number; y: number; left: number; right: number }>()
            const noteTonics = new Map<string, string>()
            const order: string[] = []
            jianpuLayout.forEach(m => {
              const offsets = offsetsOfPlaced(m)
              const tonic = tonicByMeasureId.get(m.id)
              m.notes.forEach((n, i) => {
                positions.set(n.id, { x: m.x + offsets[i], y: m.y, left: m.x + (document.score.style.measureNumberFrequency ? 6 : -7), right: m.x + m.width - 12 })
                noteTonics.set(n.id, tonic || document.score.tonic)
                order.push(n.id)
              })
            })
            const arcs: { key: string; d: string }[] = []
            const ties: { key: string; d: string }[] = []
            const voices = new Map<string, string>()
            for (const part of document.partsList()) {
              for (const m of part.measures) for (const n of m.notes) voices.set(n.id, part.id + ':' + n.voice)
            }
            const open = new Map<string, string>()
            const connect = (start: string, end: string, tie: boolean) => {
              const a = positions.get(start), b = positions.get(end)
              if (!a || !b) return
              const ink = (id: string, y: number) => connectionInkTop(y, Math.max(0,
                document.toJianpu(document.getNote(id)!, noteTonics.get(id)).octaveDot)) - 4.2
              const lift = !tie && Math.abs(b.x-a.x) > 115 ? 9 : 0
              const add = (x: number, right: number, y: number) => {
                const d = connectionArcPath(x, right, y - lift)
                const list = tie ? ties : arcs
                if (d) list.push({ key: start + '-' + end + '-' + list.length, d })
              }
              if (a.y === b.y) add(a.x, b.x, Math.min(ink(start, a.y), ink(end, b.y)))
              else {
                // A continuation has one curved endpoint and an open horizontal edge.
                const list = tie ? ties : arcs
                for (const [point, id, dir] of [[a, start, 1], [b, end, -1]] as const) {
                  const x = point.x + dir
                  const y = ink(id, point.y)
                  const edge = dir > 0 ? point.right : point.left
                  const dx = dir * Math.min(18, Math.abs(edge - x) * 0.8)
                  const d = `M ${x} ${y} Q ${x + dx * .35} ${y - 10} ${x + dx} ${y - 10} H ${edge}`
                  list.push({ key: start + '-' + end + '-' + list.length, d })
                }
              }
            }
            const paired = new Set<string>()
            for (const id of order) {
              const note = document.getNote(id)
              if (!note) continue
              for (const c of [...note.connections].sort((a,b) => Number(a.role === 'start') - Number(b.role === 'start'))) {
                const key = voices.get(id) + ':' + c.type + ':' + c.number
                if (c.role === 'start') open.set(key, id)
                else if (c.role === 'stop') {
                  const start = open.get(key)
                  if (start) {
                    connect(start, id, c.type === 'tie')
                    paired.add(start + ':' + c.type)
                  }
                  open.delete(key)
                }
              }
            }
            // Some old projects stored only a start. Never infer the end in another part.
            order.forEach((id, i) => {
              const next = order[i + 1]
              if (!next || voices.get(id) !== voices.get(next)) return
              for (const c of document.getNote(id)?.connections || []) {
                if (c.role === 'start' && !paired.has(id + ':' + c.type)) connect(id, next, c.type === 'tie')
              }
            })
            return (arcs.length || ties.length) ? <g className="studio-slur-layer">
              {ties.map(tie => <path key={tie.key} className="note-tie" d={tie.d} />)}
              {arcs.map(arc => <path key={arc.key} className="note-slur" d={arc.d} />)}
            </g> : null
          })()}
          {studio && (renderNotation === 'jianpu' || mixedMode) && !chordScore && (() => {
            const positions = new Map<string, { x: number; y: number }>()
            const order: string[] = []
            jianpuLayout.forEach(m => {
              const offsets = offsetsOfPlaced(m)
              m.notes.forEach((n, i) => {
                positions.set(n.id, { x: m.x + offsets[i], y: m.y })
                order.push(n.id)
              })
            })
            const groups: { actual: number; normal: number; ids: string[] }[] = []
            let current: { actual: number; normal: number; ids: string[] } | null = null
            let lastId: string | null = null
            for (const id of order) {
              const note = document.getNote(id)
              const tuplet = note?.tuplet
              if (!tuplet || !positions.has(id)) {
                if (current) { groups.push(current); current = null }
                lastId = null
                continue
              }
              const contiguous = current && lastId === order[order.indexOf(id) - 1]
                && current.actual === tuplet.actual && current.normal === tuplet.normal && current.ids.length < current.actual
              if (contiguous && current) current.ids.push(id)
              else {
                if (current) groups.push(current)
                current = { actual: tuplet.actual, normal: tuplet.normal, ids: [id] }
              }
              lastId = id
            }
            if (current) groups.push(current)
            return groups.length ? <g className="studio-tuplet-layer">{groups.map(group => {
              const first = positions.get(group.ids[0])!
              const last = positions.get(group.ids[group.ids.length - 1])!

              const span = Math.max(last.x - first.x, 1)
              const left = span > 1 ? first.x : first.x - STUDIO_CHAR_W / 2
              const sx = span / TUPLET_BRACKET_W
              const sy = TUPLET_VERTICAL_SCALE
              const dots = Math.max(0, ...group.ids.map(id => {
                const note = document.getNote(id)
                return note ? document.toJianpu(note, tonicByMeasureId.get(document.noteMeasure(id)?.id || '')).octaveDot : 0
              }))
              const nodeY = first.y - (TUPLET_TONE_BASELINE_DY - TUPLET_BRACKET_NODE_DY) * sy - dots * 5.3 - 4
              return <g key={group.ids.join('-')}>
                <g transform={`translate(${left} ${nodeY}) scale(${sx} ${sy})`}>
                  <path className="tuplet-bracket" d={TUPLET_BRACKET_LEFT} vectorEffect="non-scaling-stroke" />
                  <path className="tuplet-bracket" d={TUPLET_BRACKET_RIGHT} vectorEffect="non-scaling-stroke" />
                </g>
                <g transform={`translate(${left + TUPLET_BRACKET_LABEL_X * sx} ${nodeY + TUPLET_BRACKET_LABEL_Y * sy})`}>
                  <text className="tuplet-bracket-label" x={0} y={0} textAnchor="middle" dominantBaseline="central" transform="skewX(-10)">{group.actual}</text>
                </g>
              </g>
            })}</g> : null
          })()}
          {stackBraceRows.map((row, bracketIndex) => {
            const lineTop = row.top + JIANPU_BRACKET.padTop
            const lineBottom = row.bottom - JIANPU_BRACKET.padBottom
            const hooks = jianpuBracketPaths(row.x, lineTop, lineBottom)
            return <g key={`part-bracket-${bracketIndex}`} className="jianpu-part-bracket">
              <line x1={row.x} x2={row.x} y1={lineTop} y2={lineBottom} strokeWidth={JIANPU_BRACKET.thickW} />
              <line x1={row.x + JIANPU_BRACKET.gap} x2={row.x + JIANPU_BRACKET.gap} y1={lineTop} y2={lineBottom} strokeWidth={JIANPU_BRACKET.thinW} />
              <path d={hooks.top} />
              <path d={hooks.bottom} />
            </g>
          })}
          {(renderNotation === 'jianpu' || mixedMode) && !chordScore && jianpuLayout.map((measure, measureIndex) => {
            const endingSize = document.score.style.endingFont?.size ?? 13
            const endingY = measure.y + Math.min(-36, (measure.annTop ?? -20) - 14) - endingSize
            const frequency = document.score.style.measureNumberFrequency
            const boxedNumber = document.score.style.measureNumberForm === 'boxed'
            const numberWidth = Math.max(20, String(measure.number).length * 8 + 6)
            const numberX = Math.max(3, measure.x - numberWidth / 2 - 7)
            const numberText = document.score.style.measureNumberForm === 'bracket' ? `〔${measure.number}〕` : measure.number

            const isLineStart = measureIndex > 0 && measure.y > jianpuLayout[measureIndex - 1].y
            const systemYs = measure.line === undefined ? undefined : stackLines.get(measure.line)
            const bracketStart = !!systemYs && !mixedMode && (measureIndex === 0 || isLineStart)
            const meterX = measure.x + (bracketStart ? 11 : -1) +
              (['repeat-left', 'repeat-both'].includes(measure.barline?.style ?? '') ? (bracketStart ? 16 : 10) : 0)
            const isStackTop = !systemYs || measure.y === Math.min(...systemYs)
            const isFreeOrSplit = !!(measure.free || measure.splitChild)
            if (!mixedMode && stackedRenderParts.length > 1 && stackedRenderParts.some(part =>
              part.localHiddenMeasures?.includes(Number(measure.number)) && part.measures.some(m => m.id === measure.id))) return null
            const showNumber = mixedMode || isFreeOrSplit ? false : !isStackTop ? false : frequency === 1 ? isLineStart
              : frequency === 2 || (frequency > 2 && (stackedRenderParts.length >= 2 ? Number(measure.number) : measureIndex + 1) % frequency === 0)
            const noteFontSize = measure.free ? (measure.freeFontSize || STUDIO_NOTE_FONT_SIZE) : STUDIO_NOTE_FONT_SIZE
            const noteColorStyle = measure.free && measure.freeColor ? { fill: measure.freeColor } : fontStyle('note')
            return (
            <g key={measure.id} data-measure-id={measure.id}>
            <MeasureEnding measures={jianpuLayout} index={measureIndex} y={endingY} dx={-12} continuationOnly />
              {!mixedMode && stackedRenderParts.length >= 2 && (measureIndex === 0 || isLineStart) && (() => {
                const part = stackedRenderParts.find(p => p.measures.some(m => m.id === measure.id))
                if (!part?.showName || !part.name) return null
                const width = Math.max(15, measure.x - 27)
                return <text className="staff-part-name" x={measure.x - 24} y={measure.y} textAnchor="end"
                  textLength={part.name.length * 18 > width ? width : undefined} lengthAdjust="spacingAndGlyphs">{part.name}</text>
              })()}

              {studio && !previewMode && toolTab === 'measure' && measureTargetId === measure.id && (
                <rect className="measure-select-bg" x={measure.x - 12} y={measure.y - 26}
                  width={Math.max(20, measure.width)} height={42} />
              )}
              {studio && (() => {
                const beats = measureBeatsOf(measure, document.score.beats || 4)
                const used = measure.notes.reduce((sum, n) => sum + layoutBeatsOf(n), 0)
                const remaining = measure.pickup ? 0 : Math.max(0, Math.ceil(beats - used - 1e-6))
                const columns = jianpuSharedLayouts.get(measure.id)
                  ? { xs: offsetsOfPlaced(measure), end: jianpuSharedLayouts.get(measure.id)!.end + (measure.leadX || 0) }
                  : columnLayout(measure.notes, measure.unitX, measure.beatGap, measureBeats(measure), measure.leadX || 0)
                const startX = measure.x + columns.end

                const emptyStep = 1.5 * measure.unitX + measure.beatGap

                const dashInset = -5.5
                return <>

                  {measure.notes.length === 0 && (
                    <rect className="studio-empty-hit" x={measure.x - 8} y={measure.y - 26}
                      width={Math.max(20, measure.width - 8)} height={44}
                      onClick={() => { if (!previewMode) handleSlotClick(measure.id, 0) }} />
                  )}

                  {Array.from({ length: remaining }, (_, slot) => {

                    const beatSlot = Math.min(beats - 1, Math.floor(used) + slot)

                    return (
                      <g key={`empty-dash-${slot}`} onClick={() => { if (!previewMode) handleSlotClick(measure.id, beatSlot) }}>
                        <line className="studio-empty-dash"
                          x1={startX + slot * emptyStep + dashInset} x2={startX + 11 + slot * emptyStep + dashInset}
                          y1={measure.y + 3} y2={measure.y + 3} />
                        <rect className="studio-empty-hit"
                          x={startX + slot * emptyStep - 15} y={measure.y - 26} width={30} height={42} />
                      </g>
                    )
                  })}

                  {inputCursor?.measureId === measure.id && (() => {
                    const slotIndex = Math.max(0, Math.min(Math.max(0, remaining - 1), inputCursor.slot - Math.floor(used)))
                    return (
                      <rect className="studio-input-cursor" x={startX + slotIndex * emptyStep + dashInset} y={measure.y - 19}
                        width={11} height={22} rx={1} />
                    )
                  })()}
                  {inputCursor?.measureId === measure.id && measure.notes.length < beats && <>
                    {Array.from({ length: beats }, (_, slot) => (
                      <circle key={`slot-${slot}`} className="studio-slot"
                        cx={measure.x + 10 + slot * measure.beatWidth} cy={measure.y + 18} r={6}
                        onClick={() => handleSlotClick(measure.id, slot)} />
                    ))}
                  </>}
                </>
              })()}
              {showNumber && <>
                {boxedNumber && <rect x={numberX} y={measure.y - 39} width={numberWidth} height={18} fill="none" stroke="#64748b" />}
                <text className="measure-number" x={numberX + numberWidth / 2} textAnchor="middle" y={measure.y - 26}>{numberText}</text>
              </>}

              {measure.ending !== null && (() => {
                const ending = measure.ending

                const sameRow = jianpuLayout.slice(measureIndex, measureIndex + ending.length).filter(item => item.y === measure.y)
                const lastSpan = sameRow[sameRow.length - 1] || jianpuLayout[measureIndex]
                const leftX = measure.x - 12
                const rightX = lastSpan ? lastSpan.x + lastSpan.width - 12 : measure.x + measure.width - 12

                const coveredByOuter = ending.stop && jianpuLayout.slice(0, measureIndex).some((item, index) => {
                  if (item.y !== measure.y || !item.ending || item.ending.stop) return false
                  const span = jianpuLayout.slice(index, index + item.ending.length).filter(row => row.y === item.y)
                  const last = span[span.length - 1]
                  const outerRight = last ? last.x + last.width - 12 : item.x + item.width - 12
                  return outerRight >= rightX - 1 && item.x - 10 <= leftX
                })
                return <g className="measure-ending" data-system-label={measure.id}>
                  {!coveredByOuter && <line className="measure-ending-line"
                    x1={leftX} x2={rightX}
                    y1={endingY} y2={endingY} />}

                  {!coveredByOuter && <line className="measure-ending-line"
                    x1={leftX} x2={leftX}
                    y1={endingY} y2={endingY + endingSize + 3} />}
                  {!coveredByOuter && ending.closed && measureIndex + sameRow.length >= Math.min(jianpuLayout.length, measureIndex + ending.length) && <line className="measure-ending-line"
                    x1={rightX} x2={rightX}
                    y1={endingY} y2={endingY + endingSize + 3} />}
                  <text x={leftX + 4} y={endingY + endingSize}
                    style={{
                      fontFamily: document.score.style.endingFont?.family || 'Arial',
                      fontSize: endingSize,
                      fontWeight: document.score.style.endingFont?.weight || 'normal',
                      fill: document.score.style.endingFont?.color || '#3d3d3d',
                      fontStyle: document.score.style.endingFont ? 'normal' : 'italic',
                    }}>{ending.label}</text>
                  {!previewMode && <rect className="measure-ending-hit"
                    x={leftX - 4} y={endingY - 3}
                    width={Math.max(26, rightX - leftX + 8)} height={endingSize + 7}
                    fill="transparent"
                    onPointerDown={event => { event.stopPropagation() }}
                    onClick={event => { event.stopPropagation(); openEndingPopup(measure.id) }} />}
                </g>
              })()}
              {measure.chordSkip && <text className="chord-skip-mark" x={measure.x + measure.width - 30} y={measure.y - 48}>⇥</text>}
              {(() => {
                const keyChoice = measure.keyChange !== null && measure.keyChange !== undefined
                  ? KEY_CHOICES.find(key => key.fifths === measure.keyChange) : undefined
                const keyName = keyChoice && keyChoice.name !== document.score.tonic ? keyChoice.name : ''

                const firstNoteX = measure.x + 8
                const keyLeft = firstNoteX - 6.3
                const keyCenters = [8, 22.9, 35.5, 48]
                const keyChars = ['转', '1', '=', keyName]
                const otherMarks = [measure.rubato ? '散' : ''].filter(Boolean)
                return <>
                  {keyName && <text className="measure-key-change" y={measure.y - 66} textAnchor="middle" dominantBaseline="central">
                    {keyChars.map((ch, i) => <tspan key={i} x={keyLeft + keyCenters[i]}>{ch}</tspan>)}
                  </text>}
                  {otherMarks.length > 0 && <text className="measure-structural-mark" x={firstNoteX} y={measure.y - 72}>{otherMarks.join(' · ')}</text>}
                </>
              })()}
              {!!measure.tempoMark && measureIndex > 0 && (() => {
                const beatType = measure.timeChange?.beatType || document.score.beatType
                const tempoSign = tempoSymbolOf(beatType)
                const displayBpm = tempoDisplayBpm(
                  measure.tempoBpm ?? (Number.parseFloat(measure.tempoMark.replace(/[^0-9.]/g, '')) || 0),
                  beatType,
                )
                return <g className="measure-tempo-mark">
                  {tempoSign.glyph === '♩'
                    ? <>
                      <ellipse cx={measure.x + 30} cy={measure.y - 18} rx={3} ry={2.2} transform={`rotate(-20 ${measure.x + 30} ${measure.y - 18})`} />
                      <line x1={measure.x + 33} y1={measure.y - 18} x2={measure.x + 33} y2={measure.y - 30} />
                    </>
                    : <text className="measure-tempo-text" x={measure.x + 24} y={measure.y - 24}>{tempoSign.glyph}</text>}
                  <text className="measure-tempo-text" x={measure.x + 38} y={measure.y - 24}>= {displayBpm}</text>
                </g>
              })()}
              {measure.repeatTerms.map((term, index) => {

                const ty = measure.y + 24 + index * 14
                const tw = Math.max(26, term.label.length * 6.5 + 10)
                const sel = termSelection?.measureId === measure.id && termSelection.kind === term.kind
                return (
                  <g key={`${term.kind}-${index}`} className={`jianpu-repeat-term${sel ? ' selected' : ''}`}
                    style={studio && !previewMode ? { cursor: 'pointer' } : undefined}
                    onClick={studio && !previewMode ? event => {
                      event.stopPropagation()
                      setTermSelection(sel ? null : { measureId: measure.id, kind: term.kind })
                      if (!sel) setStatus('已选中反复术语 · 点它左上角的红 ✗ 删除')
                    } : undefined}>
                    {sel && <rect className="repeat-term-select-box" x={measure.x + 26} y={ty - 11} width={tw} height={14} rx={2} />}
                    <text className="measure-repeat-term" x={measure.x + 28} y={ty}>{term.label}</text>
                    {sel && <text className="repeat-term-delete" x={measure.x + 18} y={ty - 5}
                      onClick={event => {
                        event.stopPropagation()
                        run(document.removeRepeatTerm(measure.id, term.kind))
                        setTermSelection(null)
                        setStatus(`已删除「${term.label}」`)
                      }}>✕</text>}
                  </g>
                )
              })}

              {!!measure.repeatCount && <text className="measure-repeat-count"
                x={measure.x + measure.width - 30} y={measure.y - 36}>×{measure.repeatCount}</text>}
              {measure.timeChange && meterChanges.has(measure.id) && <g className="measure-meter-mark">
                <text x={meterX} y={measure.y - 10}>{measure.timeChange.beats}</text>
                <line x1={meterX - 6} x2={meterX + 6} y1={measure.y - 7} y2={measure.y - 7} stroke="currentColor" strokeWidth={1.3} />
                <text x={meterX} y={measure.y + 6}>{measure.timeChange.beatType}</text>
              </g>}
              {(() => {
                const offsets = studio ? offsetsOfPlaced(measure) : measure.notes.map((_, i) => i * 64)

                const noteBeatStarts: number[] = []
                for (let ni = 0, acc = 0; ni < measure.notes.length; ni++) {
                  noteBeatStarts.push(acc)
                  acc += heldBeatsOf(measure.notes[ni])
                }
                const groups = studio ? underlineGroups(measure, offsets, measure.x) : []

                const slashCount = measure.barline?.style === 'slash' ? 1 : measure.barline?.style === 'slash-double' ? 2 : 0

                const maxUnderline = Math.max(0, ...measure.notes.map(n =>
                  n.type === 'eighth' ? 1 : n.type === '16th' ? 2 : n.type === '32nd' ? 3 : n.type === '64th' ? 4 : 0))
                const lowDotBase = maxUnderline === 0 ? 12.3 : 4 + (maxUnderline - 1) * 3.4 + 8.3

                const motifBeatIds = (() => {
                  if (measure.repetition?.kind !== 'motif') return [] as string[]
                  const idx = Math.max(0, (measure.repetition.source || 1) - 1)
                  const beats: string[][] = []
                  let cur: string[] = [], sum = 0
                  for (const n of measure.notes) {
                    cur.push(n.id); sum += durationBeats(n)
                    if (sum >= 1 - 1e-6) { beats.push(cur); cur = []; sum = 0 }
                  }
                  if (cur.length) beats.push(cur)
                  return beats[idx] || []
                })()

                const chordFitByNote = (() => {
                  const fontSize = document.score.chordBox.fontSize
                  const items = measure.notes
                    .map((note, index) => ({ note, cx: measure.x + offsets[index], natural: note.chordSymbol ? chordBoxWidthOf(note.chordSymbol, fontSize) : 0 }))
                    .filter(item => item.note.chordSymbol && !motifBeatIds.includes(item.note.id))
                  const fits = new Map<string, { left: number; width: number; scaleX: number; natural: number }>()
                  for (let k = 0; k < items.length; k++) {
                    const cur = items[k]
                    const leftBound = k > 0 ? (items[k - 1].cx + cur.cx) / 2 : -Infinity
                    const rightBound = k + 1 < items.length ? (cur.cx + items[k + 1].cx) / 2 : Infinity
                    const capacity = Number.isFinite(leftBound) && Number.isFinite(rightBound)
                      ? Math.max(0, rightBound - leftBound) : Infinity
                    const width = Math.min(cur.natural, capacity)
                    let left = cur.cx - width / 2
                    if (left < leftBound) left = leftBound
                    if (Number.isFinite(rightBound) && left + width > rightBound) left = rightBound - width
                    fits.set(cur.note.id, { left, width, scaleX: cur.natural > 0 ? width / cur.natural : 1, natural: cur.natural })
                  }
                  return fits
                })()
                return <>
                {motifBeatIds.length > 0 && (() => {
                  const xs = motifBeatIds.map(id => measure.notes.findIndex(n => n.id === id))
                    .filter(i => i >= 0).map(i => measure.x + offsets[i])
                  const cx = (Math.min(...xs) + Math.max(...xs)) / 2
                  return <g className="measure-motif-repeat">
                    <line x1={cx - 9} y1={measure.y + 3} x2={cx - 3} y2={measure.y - 19} />
                    <line x1={cx + 3} y1={measure.y + 3} x2={cx + 9} y2={measure.y - 19} />
                  </g>
                })()}
                {slashCount > 0 && (() => {

                  const cx = measure.x + measure.width / 2 + (slashCount === 1 ? 0 : 0)
                  const ys = measure.y - 20, ye = measure.y + 3
                  return <g className="measure-slash-repeat">
                    {Array.from({ length: slashCount }, (_, i) => {
                      const dx = (i - (slashCount - 1) / 2) * 11
                      return <line key={i} x1={cx + dx - 3.5} y1={ye} x2={cx + dx + 3.5} y2={ys} />
                    })}
                  </g>
                })()}
                {slashCount === 0 && groups.map((g, gi) => (
                  <line key={`ug-${gi}`} className="studio-underline" x1={g.x1} x2={g.x2}
                    y1={measure.y + 4 + g.line * 3.4} y2={measure.y + 4 + g.line * 3.4} />
                ))}
                {slashCount === 0 && measure.notes.map((note, noteIndex) => {

                if (motifBeatIds.includes(note.id)) return null
                const tonic = tonicByMeasureId.get(measure.id)
                const jianpu = document.toJianpu(note, displayTonic(tonic))
                const degreeLabel = percussionKind === 'handpan' ? note.step : jianpu.degree
                const x = measure.x + offsets[noteIndex]
                const y = measure.y

                // Share baselines between the digits, octave dots and their markings.
                let toneBaseline = y
                let upperDots = Math.max(0, jianpu.octaveDot)
                const toneLayout = note.chord.map(tone => {
                  const view = document.toJianpuOfTone(tone, displayTonic(tonic))
                  const lowDots = Math.max(0, -view.octaveDot)
                  toneBaseline -= 16.48 + (lowDots ? 4 + (lowDots - 1) * 5.3 : 0) + upperDots * 5.3
                  upperDots = Math.max(0, view.octaveDot)
                  return { tone, view, toneY: studio ? toneBaseline : y + 8 }
                })
                const stackHeight = studio && toneLayout.length ? y - toneBaseline + upperDots * 5.3 : 0

                const graceSelected = graceCursor?.noteId === note.id
                  && note.grace.some(g => g.id === graceCursor.graceId && !g.pending)
                const underline = note.type === 'eighth' ? 1 : note.type === '16th' ? 2 : note.type === '32nd' ? 3 : note.type === '64th' ? 4 : 0

                const flower = studio && note.kind === 'note' && !note.chord.length && note.ornaments.includes('gz32')
                const padSymbol = flower || padSymbolFor(percussionKind, note)
                const accidentalGlyph = !padSymbol && ACCIDENTAL_GLYPHS[note.accidentalDisplay || jianpu.accidental]
                return (
                  <g key={note.id} data-note-id={note.id} className={`score-note ${selectedId === note.id && !graceSelected ? 'selected' : ''} ${selectedIds.includes(note.id) ? 'multi-selected' : ''} ${note.uncertain ? 'uncertain' : ''}`} onClick={e => {

                    if (graceCursor) setGraceCursor(null)
                    select(note, e.shiftKey)
                  }}>

                    <rect className="note-hit" x={studio ? x - 9.5 : x - 25} y={studio ? y - 19 : y - 38}
                      width={studio ? 19 : 50} height={studio ? 26 : 88} rx={studio ? 2 : 6} />

                    {studio && toolTab !== 'measure' && (selectedId === note.id || selectedIds.includes(note.id))
                      && !graceSelected && !(activeDash?.noteId === note.id) &&
                      <rect className="note-select-box" x={x - 7.5} y={y - 18} width={15} height={23} rx={2} />}
                    {note.chordSymbol && (() => {

                      const chordFontSize = document.score.chordBox.fontSize
                      const chordNaturalW = chordBoxWidthOf(note.chordSymbol, chordFontSize)
                      const fit = chordFitByNote.get(note.id)
                      const chordBoxWidth = chordNaturalW
                      const chordCx = fit ? fit.left + fit.width / 2 : x
                      const chordScaleX = fit ? fit.scaleX : 1

                      const chordBoxH = chordBoxHeightOf(chordFontSize)
                      const chordBoxLift = measure.chordLift || 0
                      const chordBoxTop = y - 31 - chordBoxH - chordBoxLift - stackHeight
                      const chordBaseline = Math.round(chordBoxTop + chordBoxH / 2 + chordFontSize * 0.36)

                      const chordSlot = Math.floor(measure.notes.slice(0, noteIndex)
                        .reduce((sum, item) => sum + heldBeatsOf(item), 0) + 1e-6)
                      const chordActive = showChordPanel && inputCursor?.measureId === measure.id && inputCursor.slot === chordSlot
                      return <g className="note-chord-box" data-chord-measure={measure.id} data-chord-beat={chordSlot}
                        transform={chordScaleX < 1 ? `translate(${chordCx} 0) scale(${chordScaleX} 1) translate(${-chordCx} 0)` : undefined}
                        style={{ cursor: previewMode ? 'default' : 'pointer' }}
                        onClick={event => { event.stopPropagation(); pickChordAt(measure.id, chordSlot, note.chordSymbol) }}>

                        {chordActive && <rect className="note-chord-active" x={chordCx - chordBoxWidth / 2 - 3} y={chordBoxTop - 3}
                          width={chordBoxWidth + 6} height={chordBoxH + 6} rx={4} />}
                        <rect x={chordCx - chordBoxWidth / 2} y={chordBoxTop} width={chordBoxWidth} height={chordBoxH} rx={3}
                          fill={document.score.chordBox.background} stroke={document.score.chordBox.border}
                          strokeWidth={1} strokeDasharray={note.chordPlaceholder ? '4 3' : undefined} />
                        <text className="note-chord" x={chordCx} y={chordBaseline} fill={document.score.chordBox.color}
                          style={{ fontSize: chordFontSize, fontWeight: 400, fontFamily: "'Arial Narrow', Arial, sans-serif" }}>{renderChordLabel(note.chordSymbol)}</text>
                        {!!note.chordMark?.rhythm?.includes('/') && (
                          <text className="note-chord-rhythm" x={chordCx} y={chordBoxTop - 14.25} textAnchor="middle"
                            fill="#000"
                            style={{ fontSize: chordFontSize * 0.6, fontWeight: 400, fontFamily: "'Arial Narrow', Arial, sans-serif" }}>/</text>
                        )}
                      </g>
                    })()}
                    {note.ornaments.length > 0 && (() => {

                      const levelBySlot = new Map<OrnamentSlot, number>()

                      const topDotLift = stackHeight || (!padSymbol && jianpu.octaveDot > 0 ? 5 + 5.3 * (jianpu.octaveDot - 1) : 0)
                      const topClearance = (note.grace.length ? 18 : 0) + (note.tuplet ? 14 : 0) + (note.chordSymbol ? 26 + chordBoxExtra + (measure.chordLift || 0) : 0) + topDotLift
                      return note.ornaments.map((ornament, ornamentIndex) => {
                        const glyph = ORNAMENT_GLYPHS[ornament]
                        const markText = ORNAMENT_TEXTS[ornament]
                        if (!glyph && !markText) return null

                        const slot = ORNAMENT_SLOT[ornament] || 'top'
                        const level = levelBySlot.get(slot) || 0
                        const replacesHead = flower && ornament === 'gz32'
                        if (!replacesHead) levelBySlot.set(slot, level + 1)
                        const stacked = slot === 'top' || slot === 'topRight'
                        const startAnchor = ORNAMENT_START_ANCHOR.has(ornament) || (!!markText && ORNAMENT_LEFT_ANCHOR.has(ornament))
                        const endAnchor = ORNAMENT_END_ANCHOR.has(ornament)
                        const digitCenter = y - 9

                        const padClearance = typeof padSymbol !== 'string' ? 0 : padSymbol.length > 1 ? 8
                          : /[一-鿿～]/.test(padSymbol) ? 6 : 1
                        const sideStep = level * 11 + padClearance +
                          (padClearance > 1 && (ornament === 'arpeggio' || ornament === 'pp30') ? 4 : 0)

                        const isParen = ornament === 'lparen' || ornament === 'rparen'

                        const rollHeight = ornament === 'arpeggio' && stackHeight ? stackHeight + 16 : 0
                        const rollOffset = rollHeight && (accidentalGlyph || toneLayout.some(t => t.view.accidental)) ? 12 : 0
                        const ox = isParen
                          ? (ornament === 'lparen' ? x - 10 - sideStep : x + 10 + sideStep)
                          : endAnchor ? x - 10.4 - sideStep
                          : slot === 'left' || slot === 'bottomLeft' ? x - 11 - sideStep - rollOffset
                          : slot === 'leftFar' ? x - (ornament === 'gz21' ? 11.5 : 15) - sideStep
                          : slot === 'topLeft' ? x - 12
                          : slot === 'right' || slot === 'bottomRight' ? x + (ornament === 'gz17' ? 14 : 10) + sideStep
                          : slot === 'rightFar' ? x + 15 + sideStep
                          : slot === 'topRight' ? x + 14
                          : startAnchor ? x - 6 : x

                        const lyricRows = note.lyric ? Math.max(1, note.lyricLines.length) : note.lyricLines.length
                        const style = note.ornamentStyles?.[ornament] || {}
                        const scale = style.size ?? 1
                        const lower = lowerMarkOffset(lyricRows, padSymbol ? 0 : Math.max(0, -jianpu.octaveDot), lowDotBase, maxUnderline, lyricSize) + (lyricRows ? verseGap : 0)
                        const bottomLaneY = y + lower - (padSymbol && !lyricRows ? 3 : 0) + Math.max(0, scale - 1) * 9
                        const baseOy = slot === 'top' ? digitCenter - 24 - topClearance - (slideTargets.has(note.id) ? 13 : 0)
                          : raisedSlides.has(ornament) ? digitCenter - 8
                          : raisedWaves.has(ornament) ? digitCenter - 5
                          : ornament === 'gz17' ? digitCenter - 1
                          : slot === 'topLeft' ? digitCenter - 10
                          : slot === 'topRight' ? digitCenter - 7
                          : slot === 'bottom' ? bottomLaneY
                          : slot === 'bottomLeft' || slot === 'bottomRight' ? digitCenter + 12
                          : digitCenter + 1.5

                        const oy = replacesHead || isParen ? digitCenter + 1.5
                          : stacked ? baseOy - level * ORNAMENT_STACK_STEP
                          : slot === 'bottom' ? baseOy + level * ORNAMENT_STACK_STEP
                          : baseOy

                        const ornamentSelected = ornamentMenu?.noteId === note.id && ornamentMenu.index === ornamentIndex

                        const ghost = ornament === 'dr1' && percussionKind === 'handpan'
                        const hitW = isParen ? 13 : startAnchor ? 60 : 24
                        const hitX = isParen ? (ornament === 'lparen' ? ox - 13 : ox)
                          : startAnchor ? ox - 4 : endAnchor ? ox - 22 : ox - 12
                        const end = (HAIRPIN_MARKS.has(ornament) && ranges.get(note.id)) || spanEnds.get(note.id)
                        const span = end && (SLIDE_MARKS.has(ornament) || HAIRPIN_MARKS.has(ornament))
                          ? { ...end, slide: SLIDE_MARKS.has(ornament) } : null
                        const isWideText = !!markText && ORNAMENT_START_ANCHOR.has(ornament)
                        return <g key={`orn-${ornamentIndex}`} data-ornament={ornament} className={`note-ornament-wrap ${ornamentSelected ? 'selected' : ''}`} onClick={event => {
                          event.stopPropagation()
                          if (previewMode) return
                          setSelectedId(null)
                          clearMultiSelect()
                          setOrnamentMenu({ noteId: note.id, index: ornamentIndex, x: event.clientX, y: event.clientY })
                        }}>
                          {ornamentSelected && <rect className="note-ornament-select" ref={fitOrnamentSelectBox} x={ox - 5} y={oy - 11} width={10} height={22} rx={2} />}
                          {!span && !ghost && <rect x={rollHeight ? ox - 5 : hitX} y={oy - (rollHeight ? rollHeight - 8 : 12)} width={rollHeight ? 10 : hitW} height={rollHeight || 24} fill="transparent" />}
                          {rollHeight ? <path className="note-ornament" data-mark="arpeggio"
                            d={`M${ox} ${oy + 8} ` + Array.from({ length: Math.round(rollHeight / 5) }, (_, i) =>
                              `q${(i % 2 ? 4 : -4) * scale} -2.5 0 -5`).join(' ')}
                            style={{ fill: 'none', stroke: style.color || '#1d1d1d', strokeWidth: 1.5 * scale }} />
                            : MARK_BY_ID[ornament]?.art
                            ? <path className={replacesHead ? 'note-ornament flower-head' : 'note-ornament'} d={MARK_BY_ID[ornament].art?.path}
                                transform={`translate(${ox} ${oy}) scale(${scale * 0.88}) translate(-12 -12)`}
                                style={{ fill: 'none', stroke: style.color || '#1d1d1d', strokeWidth: 1.8, strokeLinejoin: 'round' }} />
                            : ghost
                            ? <g fill="none" stroke={style.color || '#1d1d1d'} strokeWidth={1.6 * scale}>
                                {[-1, 1].map(side => {
                                  const edge = x + side * (side < 0 && accidentalGlyph ? 24 : 10)
                                  return <path key={side} d={`M${edge} ${y - 20} q${side * 7} 11 0 22`} />
                                })}
                              </g>
                            : span ? <ConnectingMark id={ornament} x={x} y={y} end={span}
                            lane={span.slide ? y - 23 - topClearance - level * ORNAMENT_STACK_STEP : oy}
                            color={style.color || '#1d1d1d'} scale={scale} />
                            : ornament === 'gzPick'
                            ? <path d="M -6.5 -5 H -4 L 0 2 L 4 -5 H 6.5 L 0 6 Z"
                              transform={`translate(${ox} ${oy}) scale(${scale})`} fill={style.color || '#1d1d1d'} />
                            : ornament === 'gz15'
                            ? <line x1={noteIndex ? measure.x + offsets[noteIndex - 1] + 12 : x - 9}
                              x2={x + 9} y1={oy} y2={oy} strokeDasharray={`${3 * scale} ${2 * scale}`}
                              stroke={style.color || '#1d1d1d'} strokeWidth={1.3 * scale} />
                            : glyph
                            ? <text className={replacesHead ? 'note-ornament flower-head' : 'note-ornament'} x={ox} y={oy}
                              dominantBaseline="central"
                              textAnchor={isParen ? (ornament === 'lparen' ? 'end' : 'start') : startAnchor ? 'start' : endAnchor ? 'end' : 'middle'}

                              textLength={isParen ? 12 : ornament === 'gz1' || ornament === 'gz28' ? 18 * scale * 0.93 : undefined}
                              lengthAdjust="spacingAndGlyphs"
                              style={{ fontSize: (isParen ? 19 : 18) * scale, ...(style.color ? { fill: style.color } : {}) }}>{glyph}</text>
                            : <text className="note-ornament note-ornament-text" x={ox} y={oy}
                              dominantBaseline="central" textAnchor={startAnchor ? 'start' : endAnchor ? 'end' : 'middle'}
                              style={{ fontSize: (isWideText ? 11 : /^(hp|dr1[23]|djMute)/.test(ornament) ? 16 : 13) * scale,
                                ...(['dr14', 'dr15'].includes(ornament) ? { fontStyle: 'italic', fontFamily: 'Cardo, serif', fontWeight: 400 } : {}),
                                ...(style.color ? { fill: style.color } : {}) }}>{markText}</text>}
                        </g>
                      })
                    })()}
                    {note.grace.length > 0 && (() => {

                      const s = 1.8

                      const graceGroup = (side: 'before' | 'after', graceId: string) => {
                        const active = graceCursor?.noteId === note.id && graceCursor.graceId === graceId
                        const gc = active ? '#1565ef' : '#111827'
                        return (
                          <g key={`grace-${graceId}`} className={`jianpu-grace${active ? ' selected' : ''}`}
                            transform={`translate(${side === 'before' ? x - 21 : x + 11.8} ${y - 43}) scale(${s})`}
                            style={{ cursor: previewMode ? undefined : 'pointer' }}
                            onClick={event => {
                              event.stopPropagation()
                              if (previewMode) return
                              clearMultiSelect()
                              setSelectedId(note.id)
                              setInputCursor(null)
                              setGraceCursor({ noteId: note.id, graceId })
                              setStatus('已选中倚音 · 弹一个键改写它的音高（删除键只删这颗倚音）')
                            }}>
                            {active && <rect x={-0.7} y={10.2} width={6.6} height={6.2} rx={0.5} fill="rgba(21,101,239,0.28)" />}
                            {[0.9, 2.55, 4.2].map(cx => (
                              <circle key={`dot-${cx}`} cx={cx} cy={11.7} r={0.52} fill={gc} />
                            ))}
                            <line className="grace-beam" x1={0} x2={5.1} y1={13.2} y2={13.2} stroke={gc} strokeWidth={0.8} />
                            <line className="grace-beam" x1={0} x2={5.1} y1={14.5} y2={14.5} stroke={gc} strokeWidth={0.8} />
                            <path d={side === 'before' ? GRACE_TAIL_BEFORE : GRACE_TAIL_AFTER} fill="none" stroke={gc} strokeWidth={0.8} />

                            <rect x={-0.9} y={9.6} width={6.9} height={6.6} fill="transparent" />
                          </g>
                        )
                      }

                      const pendingBefore = note.grace.find(g => g.pending && g.position === 'before')
                      const pendingAfter = note.grace.find(g => g.pending && g.position === 'after')
                      const slotRect = (side: 'before' | 'after', graceId: string) => (
                        <rect key={`grace-slot-${graceId}`} className="jianpu-grace-slot"
                          x={side === 'before' ? x - 26 : x + 14} y={y - 40} width={12} height={24} rx={1}
                          style={{

                            fill: graceCursor?.noteId === note.id
                              && (graceCursor.graceId === graceId || !graceCursor.graceId)
                              ? 'rgba(21,101,239,0.5)' : 'rgba(21,101,239,0.28)',
                            pointerEvents: previewMode ? 'none' : 'all',
                            cursor: 'pointer',
                          }}
                          onClick={event => {
                            event.stopPropagation()
                            if (previewMode) return
                            setSelectedId(note.id)
                            setGraceCursor({ noteId: note.id, graceId })
                            setStatus('已选中倚音空位 · 弹一个键写入它的音高')
                          }} />
                      )
                      const doneBefore = note.grace.find(g => g.position === 'before' && !g.pending)
                      const doneAfter = note.grace.find(g => g.position === 'after' && !g.pending)
                      return <>
                        {doneBefore && graceGroup('before', doneBefore.id)}
                        {doneAfter && graceGroup('after', doneAfter.id)}
                        {pendingBefore && slotRect('before', pendingBefore.id)}
                        {pendingAfter && slotRect('after', pendingAfter.id)}
                      </>
                    })()}
                    {note.chordHolder ? (

                      <line className="note-extra-line chord-holder-dash" x1={x - 6} x2={x + 6} y1={y - 8} y2={y - 8}
                        style={studio ? { strokeWidth: 2.4 } : undefined} />
                    ) : studio && note.kind === 'rest' && measure.notes.length === 1 && note.type === 'whole'
                      ? (() => {

                        const leftLineX = measure.x - 12
                        const rightLineX = measure.x + measure.width - 12
                        const span = rightLineX - leftLineX

                        const thick = Math.max(4, Math.min(10, span * 0.034))
                        const capHalf = span * 0.045
                        const left = leftLineX + span * 0.15
                        const right = rightLineX - span * 0.15

                        return <g className="studio-rest-bar">
                          <line x1={left} x2={right} y1={y - 3} y2={y - 3} style={{ strokeWidth: thick }} />
                          <line x1={left} x2={left} y1={y - 3 - capHalf} y2={y - 3 + capHalf} style={{ strokeWidth: thick / 2 }} />
                          <line x1={right} x2={right} y1={y - 3 - capHalf} y2={y - 3 + capHalf} style={{ strokeWidth: thick / 2 }} />
                        </g>
                      })()
                      : flower ? null
                      : studio && note.kind === 'note' && accidentalGlyph
                      ? <>
                        <use href={`#${accidentalGlyph.id}`} className="note-accidental-glyph"
                          x={x - 12 - accidentalGlyph.size / 2} y={y - 10 - accidentalGlyph.size / 2}
                          width={accidentalGlyph.size} height={accidentalGlyph.size} />
                        <text className="note-degree"
                          x={studio && note.chord.length ? 0 : x} y={studio && note.chord.length ? 0 : y}
                          transform={studio && note.chord.length ? `translate(${x} ${y}) scale(1 0.7)` : undefined}
                          style={{ fontSize: noteFontSize, ...noteColorStyle }}>{degreeLabel}</text>
                      </>
                      : <text className="note-degree"
                      x={studio && note.chord.length ? 0 : x} y={studio && note.chord.length ? 0 : y}
                      transform={studio && note.chord.length ? `translate(${x} ${y}) scale(1 0.7)` : undefined}
                      style={studio ? {

                        fontSize: noteFontSize,
                        ...noteColorStyle,
                      } : undefined}>{note.kind === 'rest' ? '0' : note.kind === 'rhythm' ? 'X' : padSymbol || `${jianpu.accidental}${degreeLabel}`}</text>}
                    {(() => {

                      const autoDashCount = note.kind === 'rest' ? 0
                        : (note.type === 'half' || note.type === 'whole' ? Math.max(0, Math.round(durationBeats(note)) - 1) : 0)
                      const manualCount = note.extraLines || 0
                      const total = autoDashCount + manualCount
                      if (!total) return null
                      const step = studio ? Math.max(16, measure.unitX * 1.5) : 26
                      const beatsOfMeasure = measureBeats(measure)
                      const lastBeat = Math.max(0, beatsOfMeasure - 1)
                      const noteBeatStart = Math.min(lastBeat, Math.floor((noteBeatStarts[noteIndex] || 0) + 1e-6))
                      const beatAt = (offsetBeats: number) => Math.min(lastBeat,
                        Math.floor((noteBeatStarts[noteIndex] || 0) + offsetBeats + 1e-6))

                      const dashStroke = studio ? { strokeWidth: 2.4 } : undefined
                      return Array.from({ length: total }, (_, li) => {
                        if (li < autoDashCount || !studio) {
                          const beat = li + 1
                          const gapCount = Math.max(0, beatAt(beat) - noteBeatStart)
                          const sharedX = jianpuSharedLayouts.get(measure.id)?.extraLineOffsets[0][noteIndex]?.[li]
                          const dashX = studio && sharedX != null ? measure.x + sharedX + (measure.leadX || 0) - 6 : studio
                            ? x + beat * numberedUnits(note) / durationBeats(note) * measure.unitX + gapCount * measure.beatGap - 6
                            : x + 16 + li * step
                          return <line key={`extra-${li}`} className="note-extra-line" x1={dashX}
                            x2={dashX + (studio ? 12 : 22)} y1={y - 8} y2={y - 8} style={dashStroke} />
                        }

                        const k = li - autoDashCount
                        const crossed = Math.max(0, beatAt(durationBeats(note) + k) - noteBeatStart)
                        const cx = x + (numberedUnits(note) + k * 1.5) * measure.unitX + crossed * measure.beatGap
                        const selected = activeDash?.noteId === note.id && activeDash.index === k
                        return <g key={`extra-${li}`} className={`note-extra-line-wrap${selected ? ' selected' : ''}`}
                          onClick={event => { event.stopPropagation(); selectDash(note, k) }}>
                          <rect className="note-extra-line-hit" x={cx - 11} y={y - 19} width={22} height={22} />
                          {selected && <rect className="note-extra-line-select" x={cx - 8} y={y - 17} width={16} height={16} rx={2} />}
                          <line className="note-extra-line" x1={cx - 6} x2={cx + 6} y1={y - 8} y2={y - 8} style={dashStroke} />
                        </g>
                      })
                    })()}
                    {!studio && note.connections.some(c => c.type === 'tie') && <path className="note-tie" d={`M ${x - 6} ${y - 24} Q ${x} ${y - 30} ${x + 8} ${y - 24}`} />}
                    {toneLayout.map(({ view, tone, toneY }, ci) => {
                        const toneAccidental = studio ? ACCIDENTAL_GLYPHS[view.accidental] : undefined
                        const toneX = studio ? x : x + 6 + ci * 9
                        return <g key={ci}>
                          {toneAccidental && (

                            <use href={`#${toneAccidental.id}`} className="note-accidental-glyph"
                              x={0} y={0} width={toneAccidental.size * 1.1} height={toneAccidental.size * 1.1}
                              transform={`translate(${x - 14.78} ${toneY - 11.33}) scale(1 0.7)`} />
                          )}
                          <text className="note-chord-tone"
                            x={studio ? 0 : toneX} y={studio ? 0 : toneY}
                            transform={studio ? `translate(${toneX} ${toneY}) scale(1 0.7)` : undefined}
                            style={studio ? { fontSize: STUDIO_NOTE_FONT_SIZE } : undefined}>{percussionKind === 'handpan' ? tone.step : view.degree}</text>
                          {studio && Array.from({ length: Math.abs(view.octaveDot) }, (_, dot) => (
                            <circle key={dot} cx={x} r={2}
                              cy={view.octaveDot > 0 ? toneY - 13.5 - dot * 5.3 : toneY + 3.35 + dot * 5.3} />
                          ))}
                        </g>
                    })}
                    {!studio && note.tuplet && <text className="note-tuplet" x={x + 20} y={y - 24}>{note.tuplet.actual}</text>}
                    {Array.from({ length: padSymbol ? 0 : Math.abs(jianpu.octaveDot) }, (_, dot) => {

                      const chordBase = studio && note.chord.length > 0
                      return <circle key={dot} cx={x + (studio ? 0 : 14)}
                        cy={jianpu.octaveDot > 0
                          ? (studio ? (chordBase ? y - 17 : y - 22) - dot * 5.3 : y - 14 - dot * 6)
                          : (studio ? y + (chordBase ? 6.6 : lowDotBase) + dot * 5.3 : y + 9 + dot * 6)}
                        r={studio ? 2 : 2.2} />
                    })}
                    {!studio && Array.from({ length: underline }, (_, line) => (
                      <line key={line} x1={x - 14} x2={x + 14} y1={y + 11 + line * 4} y2={y + 11 + line * 4} />
                    ))}
                    {!(studio && (note.type === 'half' || note.type === 'whole')) && Array.from({ length: note.dots }, (_, dot) => (

                      <circle key={dot} className="duration-dot" cx={x + (studio ? 8.5 : 18)} cy={studio ? y - 1 + dot * 7 : y - 5 - dot * 6} r={studio ? 1.6 : 2.5} />
                    ))}
                    {studio && note.lyricCue && Array.from({ length: Math.max(1, note.lyricLines.length) }, (_, line) => {
                      const gap = noteIndex ? x - measure.x - offsets[noteIndex - 1] : x - 5
                      const width = Math.max(8, Math.min(lyricSize * Array.from(note.lyricCue!).length, gap - lyricSize - 6))
                      return <text key={'cue-' + line} className="lyric-cue" x={x - lyricSize * .8} textAnchor="end"
                        textLength={width} lengthAdjust="spacingAndGlyphs" style={{ fill: '#713e12', fontFamily: 'serif', fontSize: lyricSize }}
                        y={y + verseGap + lyricStart(lyricSize) + line * lyricStep(lyricSize)}>{note.lyricCue}</text>
                    })}
                    {Array.from({ length: Math.max(1, note.lyricLines.length) }, (_, line) =>
                      <LyricText key={line} extra={line > 0} x={x}
                        y={y + (studio ? verseGap + lyricStart(lyricSize) + line * lyricStep(lyricSize) : 40 + line * 16)}
                        width={lyricWidth(offsets[noteIndex], offsets[noteIndex - 1], offsets[noteIndex + 1], measure.width / Math.max(1, measure.notes.length))}
                        minX={measure.x - 8}
                        size={studio ? lyricSize : 15} font={lyricFont} text={line ? note.lyricLines[line] : note.lyric || ''} />)}
                  </g>
                )
                })}</>
              })()}
              {(() => {
                const used = measure.notes.reduce((sum, note) => sum + heldBeatsOf(note), 0)
                const expected = document.score.beats * (4 / document.score.beatType)
                const remaining = Math.round((expected - used) * 4) / 4
                if (remaining <= 0) return null
                return Array.from({ length: Math.min(8, Math.ceil(remaining)) }, (_, index) => (
                  <circle key={`empty-${index}`} className="empty-beat" cx={measure.x + measure.width - 26 - index * 9} cy={measure.y} r={3} />
                ))
              })()}

              {(() => {
                const style = measure.barline?.style || 'none'
                const y1 = studio ? measure.y - 20 : measure.y - 30
                const y2 = studio ? measure.y + 8 : measure.y + 30
                const endX = measure.x + measure.width - 12
                const lineStartX = Math.max(6, measure.x - 11)
                const isLineStart = studio && (measureIndex === 0 || measure.y > jianpuLayout[measureIndex - 1].y)

                const startRepeat = style === 'repeat-left' || style === 'repeat-both'
                const startSingle = style === 'single-left'
                const hasStartStyle = startSingle || startRepeat
                const startX = lineStartX + (bracketStart ? 18 : 0)
                const endRepeat = style === 'repeat-right' || style === 'repeat-both'
                const endFinal = style === 'final' || style === 'light-heavy'
                const next = jianpuLayout[measureIndex + 1]
                const nextHasLeading = !!next && next.y === measure.y &&
                  ['single-left', 'repeat-left', 'repeat-both'].includes(next.barline?.style || 'none')
                return <>

                  {isLineStart && !hasStartStyle && !systemYs && !mixedMode && !isFreeOrSplit && <line className="barline" x1={lineStartX} x2={lineStartX} y1={y1} y2={y2} />}
                  {startSingle && <line className="barline" x1={startX} x2={startX} y1={y1} y2={y2} />}
                  {startRepeat && <>
                    <line className="barline barline-thick" x1={startX} x2={startX} y1={y1} y2={y2} />
                    <line className="barline" x1={startX + 4} x2={startX + 4} y1={y1} y2={y2} />
                    <circle className="repeat-dot" cx={startX + 9} cy={measure.y - 7} r={1.2} />
                    <circle className="repeat-dot" cx={startX + 9} cy={measure.y + 3} r={1.2} />
                  </>}
                  {endRepeat && <>
                    <circle className="repeat-dot" cx={endX - 9} cy={measure.y - 7} r={1.2} />
                    <circle className="repeat-dot" cx={endX - 9} cy={measure.y + 3} r={1.2} />
                  </>}
                  {(endRepeat || endFinal || style === 'double') &&
                    <line className="barline" x1={endX - 4} x2={endX - 4} y1={y1} y2={y2} />}
                  {!nextHasLeading && <line className={endRepeat || endFinal ? 'barline barline-thick' : 'barline'}
                    x1={endX} x2={endX} y1={y1} y2={y2} />}
                </>
              })()}
            </g>
            )
          })}
          {chordScore && jianpuLayout.length > 0 && <ChordScore
            measures={jianpuLayout}
            document={document}
            selectedId={selectedId} selectedIds={selectedIds} multiSelect={multiSelect}
            inputCursor={previewMode ? null : inputCursor}
            activeChord={showChordPanel && inputCursor ? { measureId: inputCursor.measureId, slot: inputCursor.slot } : null}
            lyricEditing={studio && !previewMode && toolTab === 'text'}
            previewMode={previewMode}
            onPickBeat={(measureId, beat, symbol, note) => {

              if (chordScore && toolTab !== 'chord') {
                clearMultiSelect()
                setSelectedId(note ? note.id : null)
                setInputCursor({ measureId, slot: beat })
                setShowChordPanel(false)
                setStatus(`第 ${beat + 1} 拍 · 按 1–7 或弹钢琴录入旋律`)
                return
              }
              pickChordAt(measureId, beat, symbol)
            }}
            onCommitLyric={(noteId, line, value) => run(document.setLyricLine(noteId, line, value))}
            onSelectNote={(note, shift) => select(note, shift)}
          />}

{renderNotation === 'jianpu' && !chordScore && !mixedMode && jianpuExtRows.filter(row => row.hasContent).map(row => {
            const { measure: extMeasure, parent: anchor, y, offsets, extraLineOffsets, parentNumber } = row
            const tonic = tonicByMeasureId.get(anchor.id)
            const groups = underlineGroups(extMeasure, offsets, anchor.x)
            const extAnns = document.score.annotations.filter(a => a.placement === 'extension' && Number(parentNumber) === a.measureNumber)
            const contentOffsets = extMeasure.notes.map((note, idx) => note.chordHolder ? null : offsets[idx]).filter((value): value is number => value !== null)
            const firstOffset = contentOffsets.length ? Math.min(...contentOffsets) : offsets[0] || 0
            const maxUnderline = Math.max(0, ...extMeasure.notes.map(n =>
              n.type === 'eighth' ? 1 : n.type === '16th' ? 2 : n.type === '32nd' ? 3 : n.type === '64th' ? 4 : 0))
            const lowDotBase = maxUnderline === 0 ? 10.5 : 3.2 + (maxUnderline - 1) * 2.8 + 7
            return <g key={row.key} className="jianpu-ext-row" data-ext-measure={parentNumber}>
              {groups.map((g, gi) => (
                <line key={`xug-${gi}`} className="studio-underline" x1={g.x1} x2={g.x2}
                  y1={y + 3.2 + g.line * 2.8} y2={y + 3.2 + g.line * 2.8} style={{ strokeWidth: 1.5 }} />
              ))}
              {extMeasure.notes.map((note, i) => {
                if (note.chordHolder) return null
                const x = anchor.x + offsets[i]
                const view = document.toJianpu(note, displayTonic(tonic))
                const accidentalGlyph = ACCIDENTAL_GLYPHS[note.accidentalDisplay || view.accidental]
                const extraXs = extraLineOffsets[i] || []
                return <g key={note.id} className="score-note ext-note" data-ext-note-id={note.id}>
                  {note.kind === 'rest' ? (
                    <text className="note-degree ext-degree" x={x} y={y} style={{ fontSize: EXT_NOTE_FONT_SIZE }}>0</text>
                  ) : <>
                    {accidentalGlyph && (
                      <use href={`#${accidentalGlyph.id}`} className="note-accidental-glyph"
                        x={x - 9 - accidentalGlyph.size * 0.39} y={y - 8 - accidentalGlyph.size * 0.39}
                        width={accidentalGlyph.size * 0.78} height={accidentalGlyph.size * 0.78} />
                    )}
                    <text className="note-degree ext-degree" x={x} y={y} style={{ fontSize: EXT_NOTE_FONT_SIZE }}>{view.degree}</text>
                  </>}
                  {extraXs.map((cx, k) => (
                    <line key={`xl-${k}`} className="note-extra-line" x1={anchor.x + cx - 5} x2={anchor.x + cx + 5}
                      y1={y - 6.5} y2={y - 6.5} style={{ strokeWidth: 2 }} />
                  ))}
                  {note.dots > 0 && Array.from({ length: note.dots }, (_, dot) => (
                    <circle key={`xdot-${dot}`} className="duration-dot" cx={x + 6.5} cy={y - 1 + dot * 5.5} r={1.4} />
                  ))}
                  {note.kind === 'note' && Array.from({ length: Math.abs(view.octaveDot) }, (_, dot) => (
                    <circle key={`xod-${dot}`} cx={x}
                      cy={view.octaveDot > 0 ? y - 15 - dot * 4.6 : y + lowDotBase + dot * 4.6} r={1.8} />
                  ))}
                </g>
              })}
              {extAnns.map(annotation => (
                <text key={annotation.id} className={`score-annotation ${annotation.kind} ext-annotation`}
                  x={anchor.x + firstOffset - 36} y={y - 2}
                  style={annotation.font ? {
                    fontFamily: annotation.font.family, fontSize: annotation.font.size,
                    fontWeight: annotation.font.weight, fill: annotation.font.color,
                    fontStyle: annotation.font.italic === false ? 'normal' : annotation.font.italic ? 'italic' : undefined,
                  } : undefined}>
                  {annotation.text}
                </text>
              ))}
            </g>
          })}

          {studio && (() => {
            const last = [...layout].reverse().find(item => !item.free && !item.splitChild) || layout[layout.length - 1]
            if (!last) return null
            const w = 220, h = 42

            const y = last.y + (chordScore
              ? 38 + Math.max(0, document.score.lyricLineCount - 1) * 22 + 30

              : melodyLayer.length
                ? (lastMelodyBandDrawn ? MELODY_DROP + melodyLyricBlockHeight(melodyLyricLines) + 46 : MELODY_DROP + 58)
                : 58)
            return <g className="studio-add-line" onClick={addEmptyLine}>
              <rect x={570 - w / 2} y={y} width={w} height={h} rx={4} />
              <text x={570} y={y + h / 2 + 5} textAnchor="middle">新增一行</text>
            </g>
          })()}
        {document.score.parts.filter(part => (part.melodyKind !== 'normal' || part.compareOctave !== 0)

          && !melodyLayer.some(layer => layer.partId === part.id)
          && !(renderNotation === 'jianpu' && (part.melodyKind === 'extension' || part.melodyKind === 'free'))).map(part => {
          const first = layout.find(measure => measure.id.startsWith(`${part.id}-m`))
          const x = part.melodyKind === 'free' ? part.freePosition.x : (first ? first.x + 6 : 40)
          const y = part.melodyKind === 'free' ? part.freePosition.y : (first ? first.y - 76 : 36)
          const label = part.melodyKind === 'free' ? '自由旋律' : part.melodyKind === 'extension' ? `拓展旋律→${part.extensionParent || '主声部'}` : ''
          const octave = part.compareOctave === 0 ? '' : ` · 对照${part.compareOctave > 0 ? '高' : '低'}8度`
          return (
            <text key={`melody-${part.id}`} className="melody-label" x={x} y={y}>
              {`${label}${octave}`}
            </text>
          )
        })}

        {freePartsVisible.map(part => {
          const style = part.freeStyle || { fontSize: 22, color: '#4f46e5' }
          const origin = part.freePosition
          const drag = freeDrag && freeDrag.partId === part.id
            ? { x: origin.x + freeDrag.dx, y: origin.y + freeDrag.dy }
            : origin
          const x0 = Math.max(6, drag.x)
          const y0 = Math.max(20, drag.y)
          const ownIds = new Set(part.measures.map(m => m.id))
          const placedFree = layout.filter(m => m.free && ownIds.has(m.id))
          const blockW = Math.max(140, ...placedFree.map(m => m.x + m.width - x0))
          const blockH = Math.max(64, ...placedFree.map(m => m.y + 30 - y0))
          const selectedFree = freeSelectedId === part.id
          const barY = y0 >= 42 ? y0 - 34 : y0 + blockH + 8
          const barX = Math.min(x0, 1140 - 216)
          return <g key={`free-${part.id}`} className={`free-melody-overlay${selectedFree ? ' selected' : ''}`}>
            {freeDragMode && !previewMode && (
              <rect className="free-melody-drag-hit" x={x0 - 8} y={y0 - 2} width={blockW + 16} height={blockH + 8}
                onPointerDown={event => startFreeDrag(event, part)}
                onClick={event => { event.stopPropagation(); setFreeSelectedId(part.id) }} />
            )}
            <text className="free-melody-label" x={x0} y={y0 + 14} style={{ fill: style.color }}
              onClick={event => { event.stopPropagation(); if (!previewMode) setFreeSelectedId(part.id) }}
              onPointerDown={event => { if (!previewMode) startFreeDrag(event, part) }}>自由旋律</text>
            {selectedFree && !previewMode && <>
              <rect className="free-melody-box" x={x0 - 6} y={y0 - 2} width={blockW + 12} height={blockH + 8} rx={4} />
              <g className="free-melody-bar" onClick={event => event.stopPropagation()}>
                <rect x={barX} y={barY} width={208} height={26} rx={5} />
                <g className="free-melody-bar-btn" onClick={event => { event.stopPropagation(); openPopup('freemelody', event.currentTarget as Element) }}>
                  <text x={barX + 10} y={barY + 17}>设置</text>
                </g>
                <g className="free-melody-bar-btn" onClick={event => { event.stopPropagation(); setFreeDragMode(mode => !mode) }}>
                  <text x={barX + 46} y={barY + 17}>{freeDragMode ? '取消拖动' : '拖动'}</text>
                </g>
                <g className="free-melody-bar-btn" onClick={event => {
                  event.stopPropagation()
                  const command = document.duplicateFreeMelody(part.id)
                  run(command)
                  if (command.resultId) setFreeSelectedId(command.resultId)
                  setFreeDragMode(false)
                  setStatus('已复制自由旋律（在旁边创建副本）')
                }}>
                  <text x={barX + 122} y={barY + 17}>复制</text>
                </g>
                <g className="free-melody-bar-btn danger" onClick={event => {
                  event.stopPropagation()
                  run(document.setMelodyKind(part.id, 'normal'))
                  setFreeSelectedId(null)
                  setFreeDragMode(false)
                  setStatus('已取消自由旋律')
                }}>
                  <text x={barX + 156} y={barY + 17}>取消自由</text>
                </g>
              </g>
            </>}
          </g>
        })}

        {splitGroups.map(group => (
          <g key={`split-${group.key}`} className="split-voice-overlay">
            {group.segments.map((segment, segmentIndex) => {
              const barY = segment.top >= 38 ? segment.top - 32 : segment.bottom + 8
              const barX = Math.min(segment.x + 4, 1140 - 144)
              return <g key={segmentIndex}>
                <line className="split-voice-bracket" x1={segment.x} x2={segment.x} y1={segment.top + 7} y2={segment.bottom - 7} />
                <path className="split-voice-arrow" d={`M${segment.x - 4} ${segment.top + 8} L${segment.x} ${segment.top} L${segment.x + 4} ${segment.top + 8}`} />
                <path className="split-voice-arrow" d={`M${segment.x - 4} ${segment.bottom - 8} L${segment.x} ${segment.bottom} L${segment.x + 4} ${segment.bottom - 8}`} />
                {segmentIndex === 0 && !previewMode && (
                  <g className="split-voice-bar" onClick={event => event.stopPropagation()}>
                    <rect x={barX} y={barY} width={132} height={26} rx={5} />
                    <g className="split-voice-bar-btn" onClick={event => {
                      event.stopPropagation()
                      openSplitSettings(group.parentId, group.start, group.end, event.currentTarget as Element)
                    }}>
                      <text x={barX + 12} y={barY + 17}>设置</text>
                    </g>
                    <g className="split-voice-bar-btn danger" onClick={event => {
                      event.stopPropagation()
                      run(document.removeSplitGroup(group.parentId, group.start, group.end))
                      setSplitTarget(null)
                      setStudioPopup(current => current === 'split' ? null : current)
                      setStatus('已取消拆分')
                    }}>
                      <text x={barX + 50} y={barY + 17}>取消拆分</text>
                    </g>
                  </g>
                )}
              </g>
            })}
          </g>
        ))}
        {document.score.annotations.length > 0 && (() => {

          const kindOrder: Record<string, number> = { section: 0, instrument: 1, performance: 2, free: 3 }
          const endingRows = new Set(jianpuLayout.filter(m => m.ending).map(m => m.y))
          const rowsByMeasure = new Map<number, number>()
          return [...document.score.annotations]
            .filter(annotation => annotation.placement !== 'extension')
            .sort((a, b) => (kindOrder[a.kind] ?? 9) - (kindOrder[b.kind] ?? 9))
            .map(annotation => {
              const bound = annotation.measureNumber > 0
                ? layout.find(m => Number(m.number) === annotation.measureNumber)
                : null
              const row = bound ? (rowsByMeasure.get(annotation.measureNumber) || 0) : 0
              if (bound) rowsByMeasure.set(annotation.measureNumber, row + 1)

              if (chordScore && bound) {
                const chordH = sheetChordHeight(document.score.chordBox.fontSize)
                const fontSize = annotation.font?.size ?? 15
                const y = bound.y - chordH / 2 - 35 - row
                const x = bound.x
                rowsByMeasure.set(annotation.measureNumber, row + Math.max(26, fontSize + 10))
                if (annotation.sectionColor !== undefined) {
                  const width = Math.min(bound.width - 4, Math.max(32, Array.from(annotation.text).length * fontSize + 12))
                  return <g key={annotation.id} className="chord-section" data-section-measure={annotation.measureNumber}
                    style={{ cursor: previewMode ? 'default' : 'pointer' }}
                    onClick={event => {
                      if (previewMode) return
                      event.stopPropagation()
                      editSection(annotation.measureNumber, event.currentTarget)
                    }}>
                    <rect x={x} y={y - fontSize - 2} width={width} height={fontSize + 8} rx={2} fill={annotation.sectionColor} />
                    <text x={x + width / 2} y={y} textAnchor="middle" fill="#222" fontSize={fontSize}
                      textLength={Array.from(annotation.text).length * fontSize > width - 8 ? width - 8 : undefined}
                      lengthAdjust="spacingAndGlyphs">{annotation.text}</text>
                  </g>
                }
                return (
                  <text key={annotation.id} className={`score-annotation ${annotation.kind} chord-annotation`} x={x} y={y}
                    style={{
                      fontSize,
                      fontFamily: annotation.font?.family || "'Songti SC', 'SimSun', serif",
                      fontWeight: annotation.font?.weight || 400,
                      fill: annotation.font?.color || '#3d3d3d',
                      fontStyle: annotation.font?.italic ? 'italic' : 'normal',
                    }}>
                    {annotation.text}
                  </text>
                )
              }
              const x = bound
                ? bound.x + (renderNotation === 'jianpu' && annotation.kind === 'instrument' ? 24 : 10)
                : annotation.x
              const fontSize = annotation.font?.size ?? (annotation.kind === 'section' ? 16 : 13)

              const baseY = bound
                ? (renderNotation === 'jianpu' && bound.annTop !== undefined
                  ? bound.y + bound.annTop - STUDIO_ANNOTATION_GAP - fontSize * 0.22
                  : bound.y - (renderNotation === 'jianpu' ? (annotation.font ? 72 : 58) : 92))
                : annotation.y
              const aboveEnding = bound && renderNotation === 'jianpu' && endingRows.has(bound.y)
              const y = (aboveEnding
                ? bound.y + Math.min(-36, (bound.annTop ?? -20) - 14) - (document.score.style.endingFont?.size ?? 13) - 7
                : baseY) - row * 22
              return (
                <text key={annotation.id} className={`score-annotation ${annotation.kind}`} data-system-label={bound?.id} x={x} y={y}
                  style={annotation.font ? {
                    fontFamily: annotation.font.family, fontSize: annotation.font.size,
                    fontWeight: annotation.font.weight, fill: annotation.font.color,
                    fontStyle: annotation.font.italic === false ? 'normal' : annotation.font.italic ? 'italic' : undefined,
                  } : undefined}>
                  {annotation.text}
                </text>
              )
            })
        })()}
        {document.score.style.watermark && (
          <text x={570} y={svgHeight / 2} textAnchor="middle" dominantBaseline="middle"
            fill="#94a3b8" fillOpacity={document.score.style.watermarkOpacity / 100}
            fontSize={48} transform={`rotate(${document.score.style.watermarkAngle} 570 ${svgHeight / 2})`}
            style={{ pointerEvents: 'none' }}>
            {document.score.style.watermark}
          </text>
        )}
        {dynamic.watermark && (
          <text x={570} y={svgHeight / 2 + 40} textAnchor="middle" fill="#ef4444" fillOpacity={0.35}
            fontSize={20} style={{ pointerEvents: 'none' }}>{dynamic.watermark}</text>
        )}
        </svg>
      </div>
      </div>
      </div>

      {!studio && actionsBlock}

      {status && <p className="editor-status">{status}</p>}
      {studio && status && <div key={status} role="status" className="studio-status-toast">{status}</div>}
      {warning && <div key={warning.id} className="studio-warning-toast" role="alert">{warning.message}</div>}
      {verification && <p className={`editor-status ${verification.startsWith('✅') ? 'ok' : 'bad'}`}>{verification}</p>}
      {exportedXml && (
        <details className="editor-xml">
          <summary>查看导出的 MusicXML</summary>
          <pre>{exportedXml}</pre>
        </details>
      )}

      {studio && !previewMode && !lyricsMode && (

        <div className="studio-floating-bar">
          <div className="sfb-icons"><strong>输入方式</strong>
            {renderNotation === 'tab' && !cursorOnMelody && (
              <button className={inputMode === 'guitar' ? 'active' : ''} onClick={() => {setFolded(false); setInputMode('guitar')}} title={INSTRUMENTS[document.score.guitar.instrument].label+'指板输入'}>
                <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><rect x="2" y="7" width="20" height="12" rx="1.5" fill="none" stroke="currentColor" strokeWidth="1.6"/><path d="M2 11h20M2 15h20M9 7v12M15 7v12" stroke="currentColor" strokeWidth="1.1"/></svg>
              <span>指板</span></button>
            )}
            {!(renderNotation === 'tab' && cursorOnTab) && (
              <button className={inputMode === 'piano' ? 'active' : ''} onClick={() => {setFolded(false); setInputMode('piano')}} title={percussionKind ? '鼓垫输入' : '钢琴键盘（88 键全宽）'}>
                <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><rect x="2" y="5" width="20" height="14" rx="1.5" fill="none" stroke="currentColor" strokeWidth="1.6"/><path d="M8 5v9M14 5v9" stroke="currentColor" strokeWidth="1.4"/><path d="M6 5v6h3V5M12 5v6h3V5" fill="currentColor"/></svg>
              <span>{percussionKind ? '鼓垫' : '钢琴'}</span></button>
            )}
            {!percussionKind && <button className={inputMode === 'keyboard' ? 'active' : ''} onClick={() => {setFolded(false); setInputMode('keyboard')}} title="电脑键盘（键帽标字母）">
              <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><rect x="2" y="6" width="20" height="12" rx="2" fill="none" stroke="currentColor" strokeWidth="1.6"/><path d="M6 10h1.6M10 10h1.6M14 10h1.6M18 10h1.4M5 14h3M11 14h3M17 14h2" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/></svg>
            <span>电脑键盘</span></button>}
            <button className={inputMode === 'midi' ? 'active' : ''} onClick={() => {setFolded(false); setInputMode('midi')}} title="MIDI 外部设备输入">
              <svg viewBox="0 0 24 24" width="22" height="20" aria-hidden="true"><rect x="2" y="7" width="20" height="11" rx="2" fill="none" stroke="currentColor" strokeWidth="1.6"/><text x="12" y="14.8" textAnchor="middle" fontSize="6.4" fontWeight="700" fill="currentColor">MIDI</text></svg>
            <span>MIDI</span></button>
            {renderNotation !== 'tab' && !percussionKind && (
              <button className={showKeyCheat ? 'active' : ''} onClick={() => setShowKeyCheat(v => !v)} title="键位速查面板">
                <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><rect x="3" y="6" width="18" height="12" rx="2" fill="none" stroke="currentColor" strokeWidth="1.6"/><path d="M7 10h.01M12 10h.01M17 10h.01M7 14h.01M12 14h.01M17 14h.01" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round"/></svg>
              <span>键位表</span></button>
            )}
            <button onClick={() => setShowStudioShortcuts(true)} title="快捷键设置">
              <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><rect x="7" y="7" width="10" height="10" rx="1.5" fill="none" stroke="currentColor" strokeWidth="1.6"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"/><path d="M12 2l-2 2M12 2l2 2M12 22l-2-2M12 22l2-2M2 12l2-2M2 12l2 2M22 12l-2-2M22 12l-2 2" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" fill="none"/></svg>
            <span>快捷键</span></button>
          </div>
          <span className="sf-position">{selected ? '第 '+document.noteMeasure(selected.id)?.number+' 小节' : inputCursor ? '第 '+(document.measuresList().find(m=>m.id===inputCursor.measureId)?.number ?? 1)+' 小节' : ''}</span>
          <button className="sf-fold" aria-expanded={!folded} title={folded?'展开输入区':'收起输入区'} onClick={()=>setFolded(v=>!v)}><StudioIcon name={folded?'up':'down'}/>{folded?'展开':'收起'}</button>
        </div>
      )}


      {studio && studioPopup === 'tuplet' && (
        <PopupPanel anchor={popupAnchor} title={`添加 ${DURATION_NUM[selected?.type ?? inputDuration] || '4'} 分多连音`} onClose={() => setStudioPopup(null)}>
          <div className="popup-tuplet-grid">
            {TUPLET_RATIOS.map(([a, b]) => (
              <button key={`${a}/${b}`} title={`${a}代${b}`}
                className={selected?.tuplet?.actual === a && selected?.tuplet?.normal === b ? 'active' : ''}
                onClick={() => {
                  if (selected) run(document.expandTuplet(selected.id, a, b))
                  else {
                    const id = currentMeasureId()
                    const measure = document.measuresList().find(m => m.id === id)
                    if (!measure) return
                    const meter = measure.timeChange || document.score
                    const { unit } = inputLayout(meter.beats, meter.beatType)
                    const pos = inputCursor ? inputCursor.pos ?? inputCursor.slot * unit : 0
                    try {
                      run(document.reserveTuplet(measure.id, pos, voiceLayer, inputDuration, a, b))
                      setInputCursor({ measureId: measure.id, slot: Math.floor(pos / unit), pos })
                      setStatus(`已放置 ${a} 连音休止符，可逐个录入`)
                    } catch (error) {
                      setStatus((error as Error).message)
                    }
                  }
                  setStudioPopup(null)
                }}>
                <span className="popup-tuplet-mark">⌒{a}</span>
                <span className="popup-tuplet-tip">{a}代{b}</span>
              </button>
            ))}
          </div>
        </PopupPanel>
      )}

      {studio && studioPopup === 'stack' && (() => {
        const stackMatches = selected ? selected.chord.some(tone => {
          const view = document.toJianpuOfTone(tone, keyboardTonic)
          return view.degree === stackDegree && view.octaveDot === stackOctaveDot && (view.accidental || '') === stackAccidental
        }) : false
        const preview = `${stackAccidental}${stackDegree}`
        return (
          <PopupPanel anchor={popupAnchor} title="叠音（上下叠写第二个音）" onClose={() => setStudioPopup(null)}>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', padding: 12 }}>
              <label style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
                音级
                <select value={stackDegree} onChange={e => setStackDegree(Number(e.target.value))}>
                  {[1, 2, 3, 4, 5, 6, 7].map(degree => <option key={degree} value={degree}>{degree}</option>)}
                </select>
              </label>
              <label style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
                八度
                <select value={stackOctaveDot} onChange={e => setStackOctaveDot(Number(e.target.value))}>
                  <option value={-2}>低两个八度</option>
                  <option value={-1}>低八度</option>
                  <option value={0}>中音</option>
                  <option value={1}>高八度</option>
                  <option value={2}>高两个八度</option>
                </select>
              </label>
              <label style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
                变音
                <select value={stackAccidental} onChange={e => setStackAccidental(e.target.value as '' | '#' | 'b')}>
                  <option value="">无</option>
                  <option value="#">♯</option>
                  <option value="b">♭</option>
                </select>
              </label>
              <button disabled={!selected} onClick={() => {
                if (!selected) return
                run(document.toggleChordDegree(selected.id, stackDegree, stackOctaveDot, stackAccidental))
                setStatus(`叠音 ${preview}${stackOctaveDot > 0 ? '（高八度）' : stackOctaveDot < 0 ? '（低八度）' : ''} 已${stackMatches ? '取消' : '叠加'}`)
              }}>{stackMatches ? '取消这个叠音' : '叠加这个音'}</button>
              {!selected && <span className="editor-sub">先点选一个音符</span>}
              {selected && selected.chord.length > 0 && (
                <span className="editor-sub">
                  当前叠音：{selected.chord.map(tone => {
                    const view = document.toJianpuOfTone(tone, keyboardTonic)
                    const dots = view.octaveDot > 0 ? '·'.repeat(view.octaveDot) + '高' : view.octaveDot < 0 ? '低' + '·'.repeat(-view.octaveDot) : ''
                    return `${view.accidental}${view.degree}${dots ? `(${dots})` : ''}`
                  }).join('、')}
                </span>
              )}
            </div>
          </PopupPanel>
        )
      })()}

      {studio && studioPopup === 'key' && (
        <PopupPanel anchor={popupAnchor} title={renderNotation === 'staff' ? '调号' : '转调'} onClose={() => setStudioPopup(null)}
          panelClassName={renderNotation === 'staff' ? 'popup-panel-key' : undefined}>
          <div className="popup-key-grid">
            {(renderNotation === 'staff' ? STAFF_KEY_CHOICES : KEY_CHOICES.map(k => k.fifths)).map(fifths => {
              const measureId = currentMeasureId()
              const current = measureId ? document.measuresList().find(m => m.id === measureId)?.keyChange : null
              const info = KEY_CHOICES.find(k => k.fifths === fifths)
              return (
                <button key={fifths} title={info?.name}
                  className={measureId && current === fifths ? 'active' : ''}

                  onClick={() => {
                    const target = changeAtCaret()
                    if (!target) return
                    run(target === measureId && current === fifths ? document.clearMeasureKey(target) : document.setMeasureKey(target, fifths))
                    setStudioPopup(null)
                  }}>
                  {renderNotation === 'staff'

                    ? <i className="key-sig-icon" aria-hidden="true">{keySigGlyph(fifths)}</i>
                    : <strong>{info?.name}</strong>}
                </button>
              )
            })}
          </div>
        </PopupPanel>
      )}

      {studio && studioPopup === 'clef' && (
        <PopupPanel anchor={popupAnchor} title="谱号" onClose={() => setStudioPopup(null)}>
          <div className="popup-clef-grid">
            {CLEF_CHOICES.map(choice => {
              const measureId = currentMeasureId()
              const current = measureId ? document.measuresList().find(m => m.id === measureId)?.clef : null
              const active = !!current && current.sign === choice.clef.sign
                && (current.line || 0) === (choice.clef.line || 0)
                && (current.clefOctaveChange || 0) === (choice.clef.clefOctaveChange || 0)
              return (
                <button key={choice.label} type="button" title={choice.label}
                  className={active ? 'active' : ''}
                  onClick={() => {
                    if (!measureId) return
                    run(document.setClef(measureId, choice.clef))
                    setStatus(`已修改谱号：${choice.label}`)
                    setStudioPopup(null)
                  }}>
                  <span className="popup-clef-glyph">{choice.glyph}</span>
                  {!!choice.octave && <i className={`popup-clef-8 ${choice.octave > 0 ? 'up' : 'down'}`}>8</i>}
                </button>
              )
            })}
          </div>
        </PopupPanel>
      )}

      {studio && studioPopup === 'voice' && (
        <PopupPanel anchor={popupAnchor} title="声部层" onClose={() => setStudioPopup(null)}>

          <div className="popup-voice-list" role="radiogroup" aria-label="声部层">
            {VOICE_LAYERS.map(layer => {

              const activeVoice = (selected?.voice ?? voiceLayer) === layer.voice
              const measureId = currentMeasureId()
              const measure = measureId ? document.measuresList().find(m => m.id === measureId) : undefined
              const layerNotes = measure ? measure.notes.filter(n => (n.voice || 1) === layer.voice) : []
              const isEmpty = layer.voice > 1 && layerNotes.length === 0
              return (
                <div key={layer.voice}
                  className={`popup-voice-row${activeVoice ? ' active' : ''}${isEmpty ? ' is-empty' : ''}`}>
                  <button type="button" role="radio" aria-checked={activeVoice} className="popup-voice-main"
                    onClick={() => {

                      setVoiceLayer(layer.voice)
                      if (selected) {
                        run(document.setVoice(selected.id, layer.voice))
                        setStatus(`已把选中音符移到${layer.label} · 想继续录入就点谱面空拍再按键（选中状态下按键是改这个音的音高）`)
                      } else {

                        setStatus('')
                      }
                      setStudioPopup(null)
                    }}>
                    <span className="popup-voice-label"><i style={{ backgroundColor: layer.color }} />{layer.label}</span>
                    <span className="popup-voice-radio"
                      style={activeVoice ? { backgroundColor: layer.color, borderColor: layer.color } : { borderColor: layer.color }} />
                  </button>
                  {layer.voice > 1 && layerNotes.length > 0 && (
                    <button type="button" className="popup-voice-delete"
                      title="清空本小节此层" aria-label={`清空本小节${layer.label}`}
                      onClick={() => {
                        const ids = layerNotes.map(n => n.id)
                        if (selected && ids.includes(selected.id)) setSelectedId(null)
                        run(document.deleteNotes(ids))
                        setVoiceLayer(layer.voice)
                        setStatus(`已清空本小节${layer.label}`)
                      }}>删除</button>
                  )}
                </div>
              )
            })}
          </div>
        </PopupPanel>
      )}

      {studio && studioPopup === 'stem' && (
        <PopupPanel anchor={popupAnchor} title="连杠方向" onClose={() => setStudioPopup(null)}>
          <div className="popup-stem-grid">
            <button type="button" title="符干向上"
              className={selected?.stem === 'up' ? 'active' : ''}
              onClick={() => {
                if (!selected) return
                run(document.setStem(selected.id, 'up'))
                setStatus('符杠/符干向上')
                setStudioPopup(null)
              }}>↑ 向上</button>
            <button type="button" title="符干向下"
              className={selected?.stem === 'down' ? 'active' : ''}
              onClick={() => {
                if (!selected) return
                run(document.setStem(selected.id, 'down'))
                setStatus('符杠/符干向下')
                setStudioPopup(null)
              }}>↓ 向下</button>
          </div>
        </PopupPanel>
      )}

      {studio && studioPopup === 'meter' && (
        <PopupPanel anchor={popupAnchor} title="变拍" onClose={() => setStudioPopup(null)}
          footer={<button className="popup-primary" disabled={!pendingMeter} onClick={() => {
            const id = changeAtCaret()
            if (!id || !pendingMeter) return
            const [beats, beatType] = pendingMeter
            try { run(document.changeMeterRange(id, beats, beatType, meterToEnd)) }
            catch (error) { showWarning((error as Error).message); return }
            setStatus(`已设 ${beats}/${beatType}（${meterToEnd ? '持续到结尾' : '仅当前小节'}）`)
            setStudioPopup(null)
          }}>添加</button>}>
          <div className="popup-grid popup-grid-meter">
            {METER_CHOICES.map(([beats, beatType]) => (
              <button key={`${beats}/${beatType}`} title={`${beats}/${beatType}`}
                aria-pressed={pendingMeter?.[0] === beats && pendingMeter[1] === beatType}
                className={pendingMeter?.[0] === beats && pendingMeter[1] === beatType ? 'active' : ''}
                onClick={() => setPendingMeter([beats, beatType])}>
                <strong className="popup-meter-num">{beats}</strong>
                <span className="popup-meter-den">{beatType}</span>
              </button>
            ))}
          </div>
          <div className="popup-radios">
            <label><input type="radio" name="meter-scope" checked={meterToEnd} onChange={() => setMeterToEnd(true)} /> 持续到结尾</label>
            <label><input type="radio" name="meter-scope" checked={!meterToEnd} onChange={() => setMeterToEnd(false)} /> 只变一小节</label>
          </div>
        </PopupPanel>
      )}

      {studio && studioPopup === 'repeat' && (
        <PopupPanel anchor={popupAnchor} title="术语反复记号" onClose={() => { setStudioPopup(null); setRepeatMeasureId(null) }}>
          <div className="popup-repeat-grid">
            {REPEAT_TERMS.map((term, index) => {

              const measureId = repeatMeasureId || currentMeasureId()
              const active = !!measureId && document.measuresList().find(m => m.id === measureId)?.repeatTerms.some(t => t.kind === term.kind)
              return (
                <button key={term.kind} className={`${active ? 'active' : ''}${index >= 6 ? ' wide' : ''}`.trim()} title={term.label}
                  onClick={() => {
                    if (!measureId) return

                    if (active) {
                      run(document.removeRepeatTerm(measureId, term.kind))
                      setStatus(`已删除「${term.label}」`)
                    } else {
                      run(document.setRepeatTerm(measureId, term.kind))
                      setStatus(`已添加「${term.label}」`)
                    }
                    setStudioPopup(null)
                  }}>
                  <span className="popup-repeat-icon">{REPEAT_ICONS[term.label] || 'Segno'}</span>
                  <span className="popup-repeat-label">{term.label}</span>
                </button>
              )
            })}
          </div>
          <p className="popup-hint">加在当前小节；蓝色方块表示已有该术语，再点一次就删掉</p>
        </PopupPanel>
      )}

      {studio && studioPopup === 'lyric' && (
        <PopupPanel anchor={popupAnchor} title="智能歌词" onClose={() => setStudioPopup(null)}
          footer={<button className="popup-primary" onClick={() => {
            if (!smartLyricText.trim()) { setStatus('请先粘贴歌词文字'); return }
            run(document.smartLyricMatch(smartLyricText, smartLyricClear, selected?.id))
            setStatus(`歌词匹配完成，请核对谱面`)
            setStudioPopup(null)
          }}>自动匹配输入</button>}>
          <label className="popup-check"><input type="checkbox" checked={smartLyricClear} onChange={e => setSmartLyricClear(e.target.checked)} /> 清空当前声部本声层的歌词</label>
          <textarea className="popup-textarea" rows={4} value={smartLyricText} placeholder="粘贴整段歌词，自动逐字匹配到音符"
            onChange={e => setSmartLyricText(e.target.value)} />
          <p className="popup-hint">从当前选中位置匹配，同音连线、小连线内算一个字，跳过休止符。新增歌词行，保留现有歌词，不足留空，多余忽略。</p>
        </PopupPanel>
      )}

      {studio && studioPopup === 'freemelody' && (() => {
        const freePart = freeSelectedId ? document.getPart(freeSelectedId) : undefined
        if (!freePart || freePart.melodyKind !== 'free') return null
        const style = freePart.freeStyle || { fontSize: 22, color: '#4f46e5' }
        return (
          <PopupPanel anchor={popupAnchor} title="自由旋律设置" onClose={() => setStudioPopup(null)}>
            <div className="popup-inline popup-split-row">
              <span>字号</span>
              <input type="number" min={10} max={64} value={style.fontSize}
                onChange={event => run(document.setFreeMelodyStyle(freePart.id, { fontSize: Number(event.target.value) || 22 }))} />
            </div>
            <div className="popup-inline popup-split-row">
              <span>颜色</span>
              <input type="color" value={style.color}
                onChange={event => run(document.setFreeMelodyStyle(freePart.id, { color: event.target.value }))} />
            </div>
            <p className="popup-hint">自由旋律不跟小节对齐：点「自由旋律」标签拖动，或用浮条「拖动」后拖整块。</p>
          </PopupPanel>
        )
      })()}
      {studio && studioPopup === 'split' && splitTarget && (() => {
        const parent = document.getPart(splitTarget.parentId)
        const maxMeasure = Math.max(1, parent?.measures.length || 1)
        return (
          <PopupPanel anchor={popupAnchor} title="拆分声部设置" onClose={() => setStudioPopup(null)}>
            <div className="popup-inline popup-split-row">
              <span>起始小节</span>
              <input type="number" min={1} max={maxMeasure} value={splitRangeStart}
                onChange={event => setSplitRangeStart(Number(event.target.value) || 1)} />
            </div>
            <div className="popup-inline popup-split-row">
              <span>结束小节</span>
              <input type="number" min={1} max={maxMeasure} value={splitRangeEnd}
                onChange={event => setSplitRangeEnd(Number(event.target.value) || 1)} />
            </div>
            <p className="popup-hint">拆分声部只在这段小节显示，段落结束后自动并回上方主声部。</p>
            <div className="popup-actions">
              <button className="popup-primary" onClick={() => {
                const sIdx = Math.max(1, Math.min(maxMeasure, Math.min(splitRangeStart, splitRangeEnd))) - 1
                const eIdx = Math.max(1, Math.min(maxMeasure, Math.max(splitRangeStart, splitRangeEnd))) - 1
                if (sIdx !== splitTarget.start || eIdx !== splitTarget.end) {
                  run(document.setSplitGroupRange(splitTarget.parentId, splitTarget.start, splitTarget.end, sIdx, eIdx))
                }
                setSplitTarget({ parentId: splitTarget.parentId, start: sIdx, end: eIdx })
                setSplitRangeStart(sIdx + 1)
                setSplitRangeEnd(eIdx + 1)
                setStatus(`拆分范围：第 ${sIdx + 1}–${eIdx + 1} 小节`)
                setStudioPopup(null)
              }}>应用</button>
            </div>
          </PopupPanel>
        )
      })()}
      {studio && studioPopup === 'melody' && (
        <PopupPanel anchor={popupAnchor} title="旋律" onClose={() => setStudioPopup(null)}>
          <div className="popup-melody-pos">
            <span>位置</span>
            <div className="popup-seg">
              <button className={melodyPosition === 'above' ? 'active' : ''} onClick={() => setMelodyPosition('above')}>声部上方</button>
              <button className={melodyPosition === 'below' ? 'active' : ''} onClick={() => setMelodyPosition('below')}>声部下方</button>
            </div>
          </div>
          <div className="popup-melody-row">
            <span>拓展</span>
            <input type="number" min={1} max={128} value={melodyBars}
              onChange={e => setMelodyBars(Number(e.target.value) || 1)} />
            <span>小节</span>
            <button className="popup-primary" onClick={() => {
              const source = document.partsList()[0]?.id
              if (!source) return
              const cmd = document.addMelodyPart('extension', source, `拓展旋律（${melodyBars}小节）`)
              run(cmd)
              if (cmd.resultId) run(document.setExtensionParent(cmd.resultId, source, melodyPosition))
              setStatus(`已拓展 ${melodyBars} 小节`); setStudioPopup(null)
            }}>＋ 添加</button>
          </div>
          <div className="popup-melody-row">
            <span>拓展到结尾</span>
            <button className="popup-primary" onClick={() => {
              const source = document.partsList()[0]?.id
              if (!source) return
              const cmd = document.addMelodyPart('extension', source, '拓展旋律（整段）')
              run(cmd)
              if (cmd.resultId) run(document.setExtensionParent(cmd.resultId, source, melodyPosition))
              setStatus('已拓展到结尾'); setStudioPopup(null)
            }}>＋ 添加</button>
          </div>
        </PopupPanel>
      )}

      {studio && studioPopup === 'tempo' && (() => {
        const target = selected ? document.noteMeasure(selected.id) : document.measuresList()[0]
        const meter = target?.timeChange || { beats: document.score.beats, beatType: document.score.beatType }
        const { glyph: tempoGlyph, factor: tempoFactor } = tempoSymbolOf(meter.beatType)
        return (
          <PopupPanel anchor={popupAnchor} title="变速" onClose={() => setStudioPopup(null)}
            footer={<button className="popup-primary" onClick={() => {
              const id = target?.id ?? document.measuresList()[0]?.id
              if (!id) return

              const quarterBpm = Math.round((tempoInput / tempoFactor) * 100) / 100
              run(document.setTempoBpm(id, quarterBpm))
              setStatus(`已添加 ${tempoGlyph}=${tempoInput}`); setStudioPopup(null)
            }}>＋ 添加</button>}>
            <div className="popup-tempo-row">
              <span className="popup-tempo-sign">{tempoGlyph}</span>
              <span>=</span>
              <input type="number" min={40} max={220} value={tempoInput}
                onChange={e => setTempoInput(Number(e.target.value) || 120)} />
              <input className="popup-tempo-slider" type="range" min={40} max={220} value={tempoInput}
                onChange={e => setTempoInput(Number(e.target.value) || 120)} />
            </div>
          </PopupPanel>
        )
      })()}

      {studio && studioPopup === 'repeatcount' && (
        <PopupPanel anchor={popupAnchor} title="多次重复" onClose={() => setStudioPopup(null)}
          footer={<button className="popup-primary" onClick={() => {
            const id = selected ? document.noteMeasure(selected.id)?.id : document.measuresList()[0]?.id
            if (!id) return
            run(document.setRepeatCount(id, repeatCountInput))
            setStatus(`已设 ×${repeatCountInput}`); setStudioPopup(null)
          }}>确认</button>}>
          <div className="popup-repeatcount-row">
            <span>×</span>
            <input type="number" min={2} max={99} value={repeatCountInput}
              onChange={e => setRepeatCountInput(Number(e.target.value) || 2)} />
          </div>
        </PopupPanel>
      )}
      {studio && studioPopup === 'ending' && endingTarget && (
        <PopupPanel anchor={popupAnchor} title="重复房子设置" onClose={() => setStudioPopup(null)}
          footer={<button className="popup-danger" onClick={() => { run(document.setEnding(endingTarget, null)); setStatus('已删除房号'); setStudioPopup(null) }}>删除</button>}>
          <div className="popup-ending-row">
            <span className="popup-ending-label">长度</span>
            <div className="popup-stepper">
              <button onClick={() => { const next = Math.max(1, endingLength - 1); setEndingLength(next); commitEnding({ length: next }) }}>−</button>
              <input type="number" min={1} max={64} value={endingLength}
                onChange={e => { const next = Math.max(1, Math.min(64, Number(e.target.value) || 1)); setEndingLength(next); commitEnding({ length: next }) }} />
              <button onClick={() => { const next = Math.min(64, endingLength + 1); setEndingLength(next); commitEnding({ length: next }) }}>+</button>
            </div>
            <span className="popup-ending-unit">小节</span>
          </div>

          <div className="popup-ending-row">
            <span className="popup-ending-label">房号</span>
            <input className="popup-ending-input" value={endingStop ? '' : endingLabel}
              disabled={endingStop}
              onChange={e => setEndingLabel(e.target.value)}
              onBlur={() => { if (!endingStop) commitEnding({ label: endingLabel }) }}
              onKeyDown={e => { if (e.key === 'Enter' && !endingStop) commitEnding({ label: endingLabel }) }} />
          </div>
          {!endingStop && <p className="popup-hint popup-ending-hint">输入 1、或 1-5（第1至5遍都走这里）；多个房号用逗号分隔。</p>}
          <label className="popup-check">
            <input type="checkbox" checked={endingStop}
              onChange={e => { const next = e.target.checked; setEndingStop(next); commitEnding({ stop: next }) }} /> 结束句
          </label>
          {endingStop && <p className="popup-hint popup-ending-hint">首次经过时跳过，D.S. 或 D.C. 回跳后演奏，到句末结束。</p>}
          <div className="popup-ending-row">
            <span className="popup-ending-label">结尾封口</span>
            <button type="button" role="switch" aria-checked={endingClosed}
              className={`popup-switch ${endingClosed ? 'on' : ''}`}
              onClick={() => { const next = !endingClosed; setEndingClosed(next); commitEnding({ closed: next }) }}>
              <span className="popup-switch-knob" />
            </button>
          </div>
        </PopupPanel>
      )}
      {studio && quickInput && (
        <PopupPanel anchor={popupAnchor} title={quickInput.label} onClose={() => setQuickInput(null)}
          footer={<>
            {quickInput.annotationId && <button className="section-delete" onClick={() => {
              if (quickInput.annotationId) run(document.removeAnnotation(quickInput.annotationId))
              setQuickInput(null)
            }}>删除段落</button>}
            <button className="popup-primary" onClick={applyQuickInput}>确定</button>
          </>}>
          <input autoFocus className="quick-input-field" value={quickInput.value}
            placeholder="输入文字…"
            onChange={e => setQuickInput({ ...quickInput, value: e.target.value })}
            onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) applyQuickInput() }} />
          {quickInput.kind === 'section' && <div className="section-colors">
            {SECTION_COLORS.map((color, index) => <button key={color} type="button"
              aria-label={['无底色','灰色','橙色','黄色','绿色','青色','蓝色','紫色','粉色'][index]}
              aria-pressed={color === quickInput.sectionColor} style={{ backgroundColor: color }}
              onClick={() => setQuickInput({ ...quickInput, sectionColor: color })}>{index === 0 ? '∕' : ''}</button>)}
          </div>}
        </PopupPanel>
      )}
      {studio && toolTab === 'measure' && !previewMode && measureBarPos && (
        <div className="measure-option-bar" style={{ left: measureBarPos.left, top: measureBarPos.top }}>
          <button onClick={handleCopy}>复制</button>
          <button onClick={handlePaste}>粘贴</button>
          <button onClick={() => {
            const target = document.measuresList().find(measure => measure.id === measureTargetId)
            if (!target) { setStatus('先点一下要操作的小节'); return }
            if (!target.notes.length) { setStatus(`第 ${target.number} 小节还没有音符`); return }
            const ids = target.notes.map(note => note.id)
            const allIn = ids.every(id => selectedIds.includes(id))
            setSelectedIds(allIn ? selectedIds.filter(id => !ids.includes(id)) : Array.from(new Set([...selectedIds, ...ids])))
            setStatus(allIn ? `已取消选中第 ${target.number} 小节` : `已选中第 ${target.number} 小节全部 ${ids.length} 个音`)
          }}>多选</button>
          <button onClick={() => {
            const target = document.measuresList().find(measure => measure.id === measureTargetId)
            if (target) {
              const has = document.score.style.lineOverrides.some(line => line.measureNumber === String(target.number))
              if (!has) handleStyle({ lineOverrides: [...document.score.style.lineOverrides, {
                measureNumber: String(target.number), layout: 'follow', lyricMode: 'follow',
                measuresPerLine: 0, afterSpacing: 0, partSpacing: 0, indent: 0, pageBreak: false,
              }] })
            }
            togglePanel('layout', true)
            setStatus('已打开分行设置')
          }}>行设置</button>
        </div>
      )}
      {ornamentMenu && (() => {
        const target = document.allNotes().find(item => item.id === ornamentMenu.noteId)
        const name = target?.ornaments[ornamentMenu.index]
        if (!target || !name) return null
        const slot = ORNAMENT_SLOT[name] || 'top'
        const sameSlot = target.ornaments
          .map((item, index) => ({ item, index, slot: ORNAMENT_SLOT[item] || 'top' }))
          .filter(entry => entry.slot === slot)
        const pos = sameSlot.findIndex(entry => entry.index === ornamentMenu.index)

        const upTarget = pos >= 0 && pos < sameSlot.length - 1 ? sameSlot[pos + 1].index : null
        const downTarget = pos > 0 ? sameSlot[pos - 1].index : null
        const style = target.ornamentStyles?.[name] || {}
        const size = style.size ?? 1
        const color = style.color || '#1d1d1d'
        const applyStyle = (patch: { size?: number; color?: string } | null) => {
          run(document.setOrnamentStyle(target.id, ornamentMenu.index, patch))
        }
        const closeMenu = () => setOrnamentMenu(null)

        const menuLeft = Math.min(Math.max(8, ornamentMenu.x - 20), window.innerWidth - 248)
        const menuTop = Math.max(8, ornamentMenu.y - 218)
        return (
          <div className="ornament-menu"
            style={{ left: menuLeft, top: menuTop }}
            onPointerDown={event => event.stopPropagation()} onClick={event => event.stopPropagation()}>
            <div className="ornament-menu-head">
              <strong>{ORNAMENT_LABELS[name] || name}</strong><span>第 {pos + 1} 层</span>
              <button onClick={closeMenu} aria-label="关闭">×</button>
            </div>
            <div className="ornament-menu-actions">
              <button disabled={upTarget === null} onClick={() => { run(document.moveOrnament(target.id, ornamentMenu.index, upTarget!)); closeMenu() }}>上移 (↑)</button>
              <button disabled={downTarget === null} onClick={() => { run(document.moveOrnament(target.id, ornamentMenu.index, downTarget!)); closeMenu() }}>下移 (↓)</button>
              <button className="danger" onClick={() => { run(document.removeOrnament(target.id, ornamentMenu.index)); closeMenu() }}>删除</button>
            </div>
            <label className="ornament-menu-row">大小
              <input type="range" min={0.6} max={1.4} step={0.1} value={size}
                onChange={event => applyStyle({ ...style, size: Number(event.target.value) })} />
              <span>{size.toFixed(1)}×</span>
            </label>
            <label className="ornament-menu-row">颜色
              <input type="color" value={color} onChange={event => applyStyle({ ...style, color: event.target.value })} />
              <button onClick={() => applyStyle(null)}>恢复默认样式</button>
            </label>
            <div className="ornament-menu-tip">上移 / 下移只换同一个音上多个记号的上下叠放顺序，不改音高。</div>
          </div>
        )
      })()}
    </section>
  )
}
