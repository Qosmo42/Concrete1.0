import type {
  Accidental, Annotation, BarlineStyle, ChordMark, ChordTone, ClefInfo, DynamicScoreState, EditorMeasure, EditorNote,
  EditorPart, EditorScore, GraceNote, InstrumentKind, JianpuView, MeasureEnding, NotationType, NoteConnection, NoteType, OrnamentStyle,
  PlaybackSettings, RepeatTerm, ValidationIssue,
} from './types.js'
import { isMarkId, assertMarkId, markContainer, markSelector, markId, markTag, migrateMarkNames } from './marks.js'
import { INSTRUMENTS } from './templates.js'
import { chordTextOf, degreeToChordRoot } from './harmony.js'

const DEFAULT_PLAYBACK: PlaybackSettings = { bpm: 100, countIn: 0, instruments: {}, transpose: 0 }

//   `春风`     → 春 / 风（一个汉字一格）
//   `hello`    → hello（英文按整词，不拆字母）
//   `hello world` → hello / world（空格断开）
//   `春，风`   → 春， / 风（标点跟着前一个字）
//   `春风hello` → 春 / 风 / hello
const LYRIC_TOKEN = /[\u3400-\u9fff][\u3000-\u303f\uff00-\uff65\u2018-\u201d\u2026]*|[A-Za-z0-9]+(?:['’.][A-Za-z0-9]+)*|[^\s]/gu

export function tokenizeLyric(text: string): string[] {
  return text.match(LYRIC_TOKEN) || []
}

const DEFAULT_GUITAR = {
  showFretNumbers: true,
  instrument: 'guitar' as InstrumentKind,
  tuning: [40, 45, 50, 55, 59, 64],
  compare: 'none' as const,
  stemPosition: 'note' as const,
  chordBoxEveryBeat: false,
  bigBrace: true,
}

const DEFAULT_CHORD_BOX = { background: '#ffffff', border: '#3d3d3d', fontSize: 15, color: '#3d3d3d' }

const DEFAULT_DYNAMIC_EXTRAS = {
  cursorWidth: 2,
  measureBackground: '',
  videoRatio: '16:9',
  watermark: '',
  watermarkFont: null as null,
  step: 0,
}

function defaultStyle(): EditorScore['style'] {
  return {
    measuresPerLine: 0, fontSize: 26, showPageNumber: true, watermark: '', paper: 'A4', lineSpacing: 1,
    widthMode: 'auto', lastLineRagged: false, lineOverrides: [], fonts: {},
    measureNumberFrequency: 1, measureNumberForm: 'plain', endingFont: null,
    accidentalBold: 0, accidentalGap: 0, partSpacing: 0, lyricGap: 0, chordGap: 0,
    pageMargin: 0, headerGap: 0, headerIndentLeft: 0, headerIndentRight: 0, pageBackground: '',
    watermarkImage: '', watermarkOpacity: 100, watermarkAngle: 0, watermarkTiled: false, pageNumberFont: null,
  }
}

function parseJson<T>(text: string | undefined, fallback: T): T {
  if (!text) return fallback
  try { return JSON.parse(text) as T } catch { return fallback }
}

const STEP_SEMI: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }
const STEP_DIATONIC: Record<string, number> = { C: 0, D: 1, E: 2, F: 3, G: 4, A: 5, B: 6 }
const SCALE_DEGREES = [0, 2, 4, 5, 7, 9, 11]
export const KEY_BY_FIFTHS: Record<number, string> = {
  [-7]: 'Cb', [-6]: 'Gb', [-5]: 'Db', [-4]: 'Ab', [-3]: 'Eb', [-2]: 'Bb', [-1]: 'F',
  0: 'C', 1: 'G', 2: 'D', 3: 'A', 4: 'E', 5: 'B', 6: 'F#', 7: 'C#',
}

// 播放八分音符 0.625s）。内部 bpm 与 MusicXML <sound tempo> 一样恒为「四分音符/分钟」；
// 拍号分母为 8 时谱面用八分音符 ♪ 显示、数值 = 内部 bpm × 2；其余拍号仍用 ♩、数值不变。
export function tempoSymbolOf(beatType: number): { glyph: '♩' | '♪'; factor: number } {
  return beatType === 8 ? { glyph: '♪', factor: 2 } : { glyph: '♩', factor: 1 }
}

export function tempoDisplayBpm(bpm: number, beatType: number): number {
  return Math.round(bpm * tempoSymbolOf(beatType).factor)
}

export function tempoMarkText(bpm: number, beatType: number): string {
  const { glyph } = tempoSymbolOf(beatType)
  return `${glyph}=${tempoDisplayBpm(bpm, beatType)}`
}

const TYPE_BEATS: Record<NoteType, number> = {
  whole: 4, half: 2, quarter: 1, eighth: 0.5, '16th': 0.25, '32nd': 0.125, '64th': 0.0625,
}

export function durationBeats(note: Pick<EditorNote, 'type' | 'dots'>): number {
  return TYPE_BEATS[note.type] * (note.dots === 0 ? 1 : note.dots === 1 ? 1.5 : note.dots === 2 ? 1.75 : 1.875)
}

/** 这个音实际占几拍：基础时值 + 增时线（每根增时线延长一拍）。导出 duration、录入光标都用它。 */
export function heldBeats(note: Pick<EditorNote, 'type' | 'dots' | 'extraLines'> & Partial<Pick<EditorNote, 'tuplet'>>): number {
  const ratio = note.tuplet ? note.tuplet.normal / note.tuplet.actual : 1
  return durationBeats(note) * ratio + (note.extraLines || 0)
}

// 调号里每个字母的默认升降（fifths>0 升号顺序 F C G D A E B，fifths<0 降号顺序 B E A D G C F）。
// 调号已经给出的变化音不需要再画临时记号——1=G 的 7 是 F#，谱面只写 7。
// 起风了 1=G 录出来的 7 被画成 #7，XML 里也多一个 <accidental>sharp</accidental>。
export function keyAlterOf(fifths: number, step: string): number {
  const sharps = ['F', 'C', 'G', 'D', 'A', 'E', 'B']
  const flats = ['B', 'E', 'A', 'D', 'G', 'C', 'F']
  if (fifths > 0) return sharps.slice(0, Math.min(7, fifths)).includes(step) ? 1 : 0
  if (fifths < 0) return flats.slice(0, Math.min(7, -fifths)).includes(step) ? -1 : 0
  return 0
}

/** 临时记号显示：与调号一致 → 不显示；否则按实际 alter 给 # / b / ## / bb，还原成调号外的本位音给 natural。 */
export function accidentalDisplayOf(step: string, alter: number, fifths: number): Accidental {
  if (alter === keyAlterOf(fifths, step)) return ''
  if (alter === 1) return '#'
  if (alter === -1) return 'b'
  if (alter === 2) return '##'
  if (alter === -2) return 'bb'
  if (alter === 0) return 'natural'
  return ''
}

/**
 * 六线谱：把 MIDI 音高换算成「弦号 + 品位」。
 * tuning 按 6 弦→1 弦（低到高）排列，取能按到的最低把位；
 * 原来在六线谱里输入音符不带弦品，渲染器一律按 1 弦 0 品画，音高等于被丢掉。
 */
export function guitarPosition(midi: number, tuning: number[]): { string: number; fret: number } {
  let best: { string: number; fret: number } | null = null
  for (let index = 0; index < tuning.length; index++) {
    const fret = midi - tuning[index]
    if (fret < 0 || fret > 24) continue
    const string = tuning.length - index
    if (!best || fret < best.fret) best = { string, fret }
  }
  if (best) return best
  // 超出吉他音域：贴到最粗/最细弦的空弦或 24 品，至少谱面能显示
  const lowest = tuning[0] ?? 40
  return midi < lowest ? { string: tuning.length, fret: 0 } : { string: 1, fret: 24 }
}

const REPEAT_KINDS: RepeatTerm['kind'][] = ['segno', 'skip', 'coda', 'ds', 'dc', 'fine', 'ds-fine', 'ds-coda', 'dc-fine', 'dc-coda']
const REPEAT_LABEL: Record<RepeatTerm['kind'], string> = {
  segno: 'Segno', skip: 'Skip', coda: 'Coda', ds: 'D.S.', dc: 'D.C.', fine: 'Fine',
  'ds-fine': 'D.S. al Fine', 'ds-coda': 'D.S. al Coda', 'dc-fine': 'D.C. al Fine', 'dc-coda': 'D.C. al Coda',
}

// 房号：number 存原始文字（不带结尾点），data-* 存长度/结束句/结尾封口。
// 兼容旧文档：老格式只有 <ending number="1" type="start">1.</ending>。
function modelEnding(el: Element): MeasureEnding {
  const number = (el.getAttribute('number') || '1').trim()
  const text = (el.textContent || '').trim()
  const stop = el.getAttribute('data-stop') === 'true'
  const rawLabel = (text || `${number}.`).trim()
  // 旧文档只写数字（"1"），谱面统一补上房号点
  const label = stop ? '结束句' : (/\.$/.test(rawLabel) ? rawLabel : `${rawLabel}.`)
  const length = Number.parseInt(el.getAttribute('data-length') || '1', 10) || 1
  return { label, length: Math.max(1, length), stop, closed: el.getAttribute('data-closed') !== 'false' }
}

function modelConnections(el: Element): NoteConnection[] {
  const result: NoteConnection[] = []
  for (const tag of ['tied', 'slur'] as const) {
    for (const node of Array.from(el.getElementsByTagName(tag))) {
      result.push({
        type: tag === 'tied' ? 'tie' : 'slur',
        number: Number.parseInt(node.getAttribute('number') || '1', 10) || 1,
        role: ((node.getAttribute('type') || 'start') === 'end' ? 'stop' : node.getAttribute('type') || 'start') as NoteConnection['role'],
      })
    }
  }
  return result
}

function modelChordMark(directionEl: Element | undefined): ChordMark | null {
  if (!directionEl) return null
  const isHarmony = directionEl.tagName.toLowerCase() === 'harmony'
  // 自己导出的 <harmony> 把扩展字段放在元素自身属性上；旧文档 / 外部文件走下面的兼容分支。
  const wordsEl = isHarmony ? directionEl : (directionEl.getElementsByTagName('words')[0] || directionEl)
  if (isHarmony && !wordsEl.hasAttribute('data-chord-root') && !wordsEl.hasAttribute('data-chord-mark')) {
    const root = harmonyPitchName(directionEl, 'root')
    const bass = harmonyPitchName(directionEl, 'bass')
    if (!root && !bass) return null
    return {
      root, quality: harmonyQualityOf(directionEl), bass,
      display: 'named', rhythm: '', fingering: '', mark: '',
    }
  }
  const root = wordsEl.getAttribute('data-chord-root')
  const mark = (wordsEl.getAttribute('data-chord-mark') || '') as ChordMark['mark']
  if (!root && !mark && !wordsEl.getAttribute('data-chord-bass')) return null
  return {
    root: root || '',
    quality: wordsEl.getAttribute('data-chord-quality') || '',
    bass: wordsEl.getAttribute('data-chord-bass') || '',
    display: (wordsEl.getAttribute('data-chord-display') || 'named') as ChordMark['display'],
    rhythm: wordsEl.getAttribute('data-chord-rhythm') || '',
    fingering: wordsEl.getAttribute('data-chord-fingering') || '',
    mark: mark || '',
  }
}

// 我们的和弦品质 ↔ 标准 MusicXML <kind>。未知品质按 other + text 原样写出。
const HARMONY_KIND: Record<string, { value: string; text?: string }> = {
  '': { value: 'major' },
  m: { value: 'minor' },
  '7': { value: 'dominant' },
  maj7: { value: 'major-seventh' },
  m7: { value: 'minor-seventh' },
  dim: { value: 'diminished' },
  aug: { value: 'augmented' },
  sus2: { value: 'suspended-second' },
  sus4: { value: 'suspended-fourth' },
  add9: { value: 'major', text: 'add9' },
  m7b5: { value: 'half-diminished' },
  dim7: { value: 'diminished-seventh' },
  '9': { value: 'dominant-ninth' },
  '9sus': { value: 'suspended-fourth', text: '9sus' },
  M9: { value: 'major-ninth' },
  m9: { value: 'minor-ninth' },
  '11': { value: 'dominant-11th' },
  '13': { value: 'dominant-13th' },
}
const HARMONY_KIND_VALUES: Record<string, string> = {
  major: '', minor: 'm', dominant: '7', 'major-seventh': 'maj7', 'minor-seventh': 'm7',
  diminished: 'dim', augmented: 'aug', 'suspended-second': 'sus2', 'suspended-fourth': 'sus4',
  'half-diminished': 'm7b5', 'diminished-seventh': 'dim7', 'dominant-ninth': '9',
  'major-ninth': 'M9', 'minor-ninth': 'm9', 'dominant-11th': '11', 'dominant-13th': '13',
}

function harmonyQualityOf(el: Element): string {
  const kindEl = el.getElementsByTagName('kind')[0]
  if (!kindEl) return ''
  const text = (kindEl.getAttribute('text') || '').trim()
  if (text && text in HARMONY_KIND) return text
  const value = (kindEl.textContent || '').trim()
  if (value in HARMONY_KIND_VALUES) return HARMONY_KIND_VALUES[value]
  return text || value
}

function harmonyPitchName(el: Element, side: 'root' | 'bass'): string {
  const step = el.getElementsByTagName(`${side}-step`)[0]?.textContent?.trim() || ''
  if (!step) return ''
  const alter = Number.parseInt(el.getElementsByTagName(`${side}-alter`)[0]?.textContent?.trim() || '0', 10) || 0
  return `${step}${alter > 0 ? '#'.repeat(alter) : alter < 0 ? 'b'.repeat(-alter) : ''}`
}

function parseChordPitch(name: string, tonic: string): { step: string; alter: number } | null {
  const letter = /^([A-G])(#{1,2}|b{1,2})?$/.exec(name)
  if (letter) {
    const acc = letter[2] || ''
    return { step: letter[1], alter: acc.startsWith('#') ? acc.length : acc.startsWith('b') ? -acc.length : 0 }
  }
  const degree = /^([1-7])(#|b)?$/.exec(name)
  if (degree) {
    const resolved = degreeToChordRoot(Number(degree[1]), tonic, degree[2] === '#' ? 1 : degree[2] === 'b' ? -1 : 0)
    return parseChordPitch(resolved, tonic)
  }
  return null
}

function harmonyChordName(el: Element): string {
  const root = harmonyPitchName(el, 'root')
  if (!root) return ''
  const bass = harmonyPitchName(el, 'bass')
  return `${root}${harmonyQualityOf(el)}${bass ? `/${bass}` : ''}`
}

function accidentalXml(value: Accidental): string | null {
  const map: Record<Accidental, string | null> = {
    '': null, '#': 'sharp', b: 'flat', natural: 'natural', '##': 'double-sharp', bb: 'double-flat',
  }
  return map[value]
}

function accidentalSemitone(value: Accidental): number {
  const map: Record<Accidental, number> = { '': 0, '#': 1, b: -1, natural: 0, '##': 2, bb: -2 }
  return map[value]
}

export interface Command {
  label: string
  execute(): void
  undo(): void
  // 插入命令可以返回新实体的 ID。
  resultId?: string
}

export interface HistoryEvent {
  readonly action: 'execute' | 'undo' | 'redo' | 'clear'
  readonly label: string
  readonly depth: number
  readonly canRedo: boolean
}

export class History {
  private listeners = new Set<(event: HistoryEvent) => void>()

  subscribe(listener: (event: HistoryEvent) => void): () => void {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }

  private emit(action: HistoryEvent['action'], label: string) {
    const event = Object.freeze({ action, label, depth: this.depth, canRedo: this.canRedo })
    for (const listener of [...this.listeners]) listener(event)
  }

  private past: Command[] = []
  private future: Command[] = []

  execute(command: Command) {
    command.execute()
    this.past.push(command)
    this.future = []
    this.emit('execute', command.label)
  }

  undo(): boolean {
    const command = this.past.at(-1)
    if (!command) return false
    command.undo()
    this.past.pop()
    this.future.push(command)
    this.emit('undo', command.label)
    return true
  }

  redo(): boolean {
    const command = this.future.at(-1)
    if (!command) return false
    command.execute()
    this.future.pop()
    this.past.push(command)
    this.emit('redo', command.label)
    return true
  }

  get canUndo() { return this.past.length > 0 }
  get canRedo() { return this.future.length > 0 }
  get depth() { return this.past.length }
  clear() {
    this.past = []
    this.future = []
    this.emit('clear', '')
  }
}

function isEmptyRest(n: EditorNote): boolean {
  return n.kind === 'rest' && !n.tuplet && !n.chordMark && !n.chordSymbol && !n.lyric &&
    !n.lyricLines.some(Boolean) && !n.ornaments.length && !n.connections.length && !n.grace.length && !n.extraLines
}

export class ScoreDocument {
  readonly doc: Document
  readonly score: EditorScore
  private elements = new Map<string, Element>()
  private parts = new Map<string, EditorPart>()
  private measures = new Map<string, EditorMeasure>()
  private notes = new Map<string, EditorNote>()
  private sequence = 0

  private constructor(doc: Document, score: EditorScore) {
    this.doc = doc
    this.score = score
  }

  static fromXML(xml: string): ScoreDocument {
    if (typeof DOMParser === 'undefined') throw new Error('ScoreDocument requires a browser XML DOM')
    if (xml.length > 8_000_000) throw new RangeError('XML input exceeds 8M characters')
    if (/<!ENTITY\s/i.test(xml)) throw new Error('XML entity declarations are unsupported')
    const doc = new DOMParser().parseFromString(xml, 'application/xml')
    if (doc.getElementsByTagName('parsererror').length > 0) throw new Error('MusicXML 解析失败：XML 格式不正确')
    return ScoreDocument.fromDocument(doc)
  }

  static fromDocument(doc: Document): ScoreDocument {
    if (doc.documentElement?.tagName !== 'score-partwise') throw new Error('Expected score-partwise MusicXML')
    const partEls = Array.from(doc.getElementsByTagName('part'))
    if (partEls.length === 0) throw new Error('MusicXML 中没有找到 <part>')

    const divisionsText = doc.getElementsByTagName('divisions')[0]?.textContent?.trim()
    const fifthsText = doc.getElementsByTagName('fifths')[0]?.textContent?.trim()
    const divisions = divisionsText ? Number.parseInt(divisionsText, 10) || 1 : 1
    const fifths = fifthsText ? Number.parseInt(fifthsText, 10) || 0 : 0
    const score: EditorScore = {
      title: doc.getElementsByTagName('work-title')[0]?.textContent || doc.getElementsByTagName('movement-title')[0]?.textContent || '未命名乐谱',
      divisions,
      fifths,
      tonic: KEY_BY_FIFTHS[fifths] || 'C',
      beats: Number.parseInt(doc.getElementsByTagName('beats')[0]?.textContent || '4', 10) || 4,
      beatType: Number.parseInt(doc.getElementsByTagName('beat-type')[0]?.textContent || '4', 10) || 4,
      bpm: Number.parseFloat(doc.getElementsByTagName('sound')[0]?.getAttribute('tempo') || '100') || 100,
      subtitle: doc.getElementsByTagName('movement-title')[0]?.textContent || '',
      author: doc.getElementsByTagName('creator')[0]?.textContent || '',
      authorAlign: 'left',
      chordDisplay: 'named',
      parts: [],
      style: defaultStyle(),
      dynamic: null,
      playback: { ...DEFAULT_PLAYBACK },
      annotations: [],
      lyricMode: 'aligned',
      lyricAnnotations: {},
      lyricLineCount: 0,
      guitar: { ...DEFAULT_GUITAR, tuning: [...DEFAULT_GUITAR.tuning] },
      chordBox: { ...DEFAULT_CHORD_BOX },
      headerDisplay: {
        showKey: true, showTime: true, showTempo: true,
        showOnFirstLineOnly: false, guitarTimeAfterClef: false, chordScoreOwnTime: false,
      },
      scoreType: 'jianpu',
    }
    const model = new ScoreDocument(doc, score)
    migrateMarkNames(doc)
    model.loadStyle()
    model.loadExtendedStyle()

    partEls.forEach((partEl, partIndex) => {
      const partId = partEl.getAttribute('id') || `P${partIndex + 1}`
      const scorePart = Array.from(doc.getElementsByTagName('score-part')).find(sp => sp.getAttribute('id') === partId)
      const partName = scorePart?.getElementsByTagName('part-name')[0]?.textContent || `声部 ${partIndex + 1}`
      const instrumentName = scorePart?.getAttribute('data-instrument') || scorePart?.getElementsByTagName('instrument-name')[0]?.textContent || ''
      const volumeText = scorePart?.getElementsByTagName('volume')[0]?.textContent?.trim()
      const part: EditorPart = {
        id: partId,
        name: partName,
        measures: [],
        instrument: instrumentName,
        volume: volumeText ? Math.max(0, Math.min(100, Number.parseInt(volumeText, 10) || 80)) : 80,
        visible: scorePart?.getAttribute('data-visible') !== 'false',
        notation: (scorePart?.getAttribute('data-notation') as EditorPart['notation']) || inferNotation(partEl, instrumentName, partName),
        group: scorePart?.getAttribute('data-group') || '',
        bracket: (scorePart?.getAttribute('data-bracket') as EditorPart['bracket']) || 'none',
        subgroup: scorePart?.getAttribute('data-subgroup') || '',
        order: Number.parseInt(scorePart?.getAttribute('data-order') || String(partIndex), 10) || partIndex,
        showName: scorePart?.getAttribute('data-show-name') !== 'false',
        melodyKind: (scorePart?.getAttribute('data-melody-kind') as EditorPart['melodyKind']) || 'normal',
        localHiddenMeasures: parseJson(scorePart?.getAttribute('data-local-hidden') || '', []),
        compareNotation: (scorePart?.getAttribute('data-compare') as NotationType | null) || null,
        compareOctave: (Number.parseInt(scorePart?.getAttribute('data-compare-octave') || '0', 10) || 0) as -1 | 0 | 1,
        extensionParent: scorePart?.getAttribute('data-extension-parent') || '',
        freePosition: parseJson(scorePart?.getAttribute('data-free-position') || '', { x: 40, y: 40 }),
        freeStyle: parseJson(scorePart?.getAttribute('data-free-style') || '', { fontSize: 22, color: '#4f46e5' }),
        splitParent: scorePart?.getAttribute('data-split-parent') || '',
        splitRange: parseJson(scorePart?.getAttribute('data-split-range') || '', null) as { start: number; end: number } | null,
        splitOrder: Number.parseInt(scorePart?.getAttribute('data-split-order') || '0', 10) || 0,
      }
      score.parts.push(part)
      model.parts.set(part.id, part)

      let activeFifths = score.fifths
      const measureEls = Array.from(partEl.getElementsByTagName('measure'))
      const openEndings = new Map<string, number>()
      measureEls.forEach((measureEl, index) => {
        const measureId = `${partId}-m${index + 1}`
        const styledBars = Array.from(measureEl.children).filter(el => el.tagName.toLowerCase() === 'barline' && el.querySelector('bar-style'))
        const barlineEl = styledBars.find(el => el.getAttribute('location') !== 'left') ?? styledBars[0] ?? measureEl.querySelector('barline') ?? undefined
        const barlineStyle = barlineEl?.getElementsByTagName('bar-style')[0]?.textContent?.trim()
        const repeats = Array.from(measureEl.querySelectorAll('barline > repeat'))
        const repeatEl = repeats.find(el => el.getAttribute('direction') === 'backward') || repeats[0]
        let barline: EditorMeasure['barline'] = null
        if (repeatEl) {
          const direction = repeats.length > 1 ? 'both' : repeatEl.getAttribute('direction')
          barline = {
            style: direction === 'left' || direction === 'forward' ? 'repeat-left' : direction === 'right' || direction === 'backward' ? 'repeat-right' : 'repeat-both',
            times: Number.parseInt(repeatEl.getAttribute('times') || repeatEl.getElementsByTagName('repeat-times')[0]?.textContent || '0', 10) || undefined,
          }
        } else if (barlineStyle) {
          barline = { style: barlineStyle === 'light-light' ? 'double' : barlineStyle === 'regular'
            ? (barlineEl?.getAttribute('location') === 'left' ? 'single-left' : 'single') : barlineStyle as BarlineStyle }
        }
        // 房号可能挂在后面追加的 <barline> 上，不能只看第一个 barline，否则保存后重开会丢房号
        // MusicXML stores the two ends separately. A closing bar must not
        // generate a second numbered bracket, even if it precedes a start in XML.
        const endings = Array.from(measureEl.querySelectorAll('barline > ending'))
        const endingEl = endings.find(e => !['stop', 'discontinue'].includes(e.getAttribute('type') || ''))
        const ending = endingEl ? modelEnding(endingEl) : null
        if (endingEl && !endingEl.hasAttribute('data-length')) openEndings.set(endingEl.getAttribute('number') || '1', index)
        for (const close of endings) {
          const type = close.getAttribute('type')
          if (type !== 'stop' && type !== 'discontinue') continue
          const key = close.getAttribute('number') || '1'
          const start = openEndings.get(key)
          if (start === undefined) continue
          const span = start === index ? ending : part.measures[start]?.ending
          if (span) {
            span.length = index - start + 1
            span.closed = type === 'stop'
          }
          openEndings.delete(key)
        }
        // 变速标记优先读本编辑器自己写的 data-tempo-mark（保存→重开必须还在），
        // 其次兼容外部 MusicXML 的意大利语速度术语。
        const tempoWords = Array.from(measureEl.children)
          .filter(el => el.tagName.toLowerCase() === 'direction')
          .flatMap(el => Array.from(el.getElementsByTagName('words')))
        const tempoMark = (tempoWords.find(el => el.hasAttribute('data-tempo-mark'))?.textContent || '')
          || tempoWords.map(el => el.textContent || '')
            .find(text => /allegro|adagio|andante|presto|largo/i.test(text)) || ''
        const attributes = Array.from(measureEl.children).find(el => el.tagName.toLowerCase() === 'attributes')
        const clefEl = attributes?.getElementsByTagName('clef')[0]
        const clef: ClefInfo | null = clefEl ? {
          sign: (clefEl.getElementsByTagName('sign')[0]?.textContent?.trim() || 'G') as ClefInfo['sign'],
          line: Number.parseInt(clefEl.getElementsByTagName('line')[0]?.textContent?.trim() || '2', 10) || 2,
          clefOctaveChange: clefEl.getElementsByTagName('clef-octave-change')[0]?.textContent
            ? Number.parseInt(clefEl.getElementsByTagName('clef-octave-change')[0].textContent || '0', 10) || undefined
            : undefined,
        } : null
        const pedalMark = Array.from(measureEl.children).some(el => el.tagName.toLowerCase() === 'direction'
          && el.getElementsByTagName('pedal').length > 0)
        const keyFifths = attributes?.getElementsByTagName('fifths')[0]?.textContent?.trim()
        const timeBeats = attributes?.getElementsByTagName('time')[0]?.getElementsByTagName('beats')[0]?.textContent?.trim()
        const timeBeatType = attributes?.getElementsByTagName('time')[0]?.getElementsByTagName('beat-type')[0]?.textContent?.trim()
        const measure: EditorMeasure = {
          id: measureId,
          number: measureEl.getAttribute('number') || String(index + 1),
          notes: [],
          barline,
          ending,
          tempoMark,
          clef,
          keyChange: keyFifths !== undefined && index > 0 ? Number.parseInt(keyFifths, 10) || 0 : null,
          timeChange: timeBeats && index > 0 ? { beats: Number.parseInt(timeBeats, 10) || 4, beatType: Number.parseInt(timeBeatType || '4', 10) || 4 } : null,
          capo: Number.parseInt(attributes?.getElementsByTagName('capo')[0]?.textContent || '0', 10) || 0,
          rubato: measureEl.getAttribute('data-rubato') === 'true',
          freeTime: measureEl.getAttribute('data-free-time') === 'true',
          repeatTerms: model.parseRepeatTerms(measureEl),
          repetition: model.parseRepetition(measureEl),
          tempoBpm: model.parseTempoBpm(measureEl),
          repeatCount: model.parseRepeatCount(measureEl),
          barlineData: model.parseBarlineData(barlineEl),
          chordColor: /^#[a-f0-9]{6}$/i.test(measureEl.getAttribute('data-chord-color') || '') ? measureEl.getAttribute('data-chord-color')! : '',
          chordSkip: measureEl.getAttribute('data-chord-skip') === 'true',
          pickup: measureEl.getAttribute('implicit') === 'yes' || measureEl.getAttribute('data-pickup') === 'true',
          pedal: pedalMark,
        }
        activeFifths = measure.keyChange ?? activeFifths
        part.measures.push(measure)
        model.measures.set(measure.id, measure)
        model.elements.set(measure.id, measureEl)

        let lastMainNote: EditorNote | undefined
        const pendingGraces: { tone: ChordTone & { string?: number }; position: 'before' | 'after'; type: NoteType }[] = []
        for (const noteEl of Array.from(measureEl.children)) {
          if (noteEl.tagName.toLowerCase() !== 'note') continue
          if (noteEl.getElementsByTagName('grace').length > 0) {
            const tone = model.parseChordTone(noteEl.getElementsByTagName('pitch')[0])
            const position = noteEl.getElementsByTagName('grace')[0].getAttribute('slash') === 'yes' ? 'after' : 'before'
            const typeEl = noteEl.getElementsByTagName('type')[0]
            const graceType = (typeEl?.textContent?.trim() as NoteType) || 'eighth'
            const string = Number(noteEl.querySelector('technical > string')?.textContent)
            if (tone) pendingGraces.push({ tone: string > 0 ? { ...tone, string } : tone, position, type: graceType })
            continue
          }
          const note = model.parseNoteElement(noteEl, divisions, KEY_BY_FIFTHS[activeFifths] || score.tonic)
          note.id = `${partId}-${note.id}`
          const allGraces = pendingGraces.splice(0)
          const beforeGraces = allGraces.filter(g => g.position === 'before')
          const afterGraces = allGraces.filter(g => g.position === 'after')
          if (afterGraces.length && lastMainNote) {
            for (const g of afterGraces) lastMainNote.grace.push({
              id: `g${++model.sequence}`, ...g.tone, type: g.type, position: 'after' as const,
            })
          }
          note.grace = beforeGraces.map(g => ({
            id: `g${++model.sequence}`, ...g.tone, type: g.type, position: 'before' as const,
          }))
          if (noteEl.getElementsByTagName('chord').length > 0) {
            const tone = model.parseChordTone(noteEl.getElementsByTagName('pitch')[0])
            if (tone && lastMainNote) {
              const string = Number(noteEl.querySelector('technical > string')?.textContent)
              const fret = Number(noteEl.querySelector('technical > fret')?.textContent)
              if (Number.isInteger(string) && string > 0 && Number.isInteger(fret) && fret >= 0) {
                tone.string = string
                tone.fret = fret
              }
              lastMainNote.chord.push(tone)
            }
            continue
          }
          measure.notes.push(note)
          model.notes.set(note.id, note)
          model.elements.set(note.id, noteEl)
          lastMainNote = note
        }
        // 后倚音写在主音符之后；若它是小节最后一个 <note>，后面没有新的主音符
        // 触发 pendingGraces 出队，必须在这里补挂到最后一个主音符，否则往返会丢。
        if (pendingGraces.length && lastMainNote) {
          for (const g of pendingGraces.filter(item => item.position === 'after')) {
            lastMainNote.grace.push({ id: `g${++model.sequence}`, ...g.tone, type: g.type, position: 'after' })
          }
        }
      })
    })
    // 允许零音符谱：从 0 写谱时只有空小节，后续由键盘/钢琴键录入。
    model.normalizeDivisions()
    return model
  }

  // 低 divisions（空白谱曾是 1）无法表示八分及更短音符：Math.round 会把八分压成四分，
  // 五线谱上就表现为「四个八分各占一拍、只有符尾没有符杠」。打开时统一抬到 8，
  // 并修好历史文档里已经被压扁的音符（duration 恰好等于 1 个 division 的短音符）。
  private normalizeDivisions(min = 8): void {
    const current = this.score.divisions
    if (!Number.isFinite(current) || current <= 0 || current >= min) return
    const next = current * Math.ceil(min / current)
    const scale = next / current
    Array.from(this.doc.getElementsByTagName('divisions')).forEach(el => { el.textContent = String(next) })
    Array.from(this.doc.getElementsByTagName('duration')).forEach(el => {
      const value = Number.parseInt(el.textContent || '', 10)
      if (Number.isFinite(value)) el.textContent = String(Math.round(value * scale))
    })
    this.score.divisions = next
    this.notes.forEach(note => {
      const beats = durationBeats(note)
      const collapsed = !note.tuplet && note.duration === current && beats < 1 - 1e-6
      note.divisions = next
      if (collapsed) {
        note.duration = Math.max(1, Math.round(next * beats))
        const durationEl = this.elements.get(note.id)?.getElementsByTagName('duration')[0]
        if (durationEl) durationEl.textContent = String(note.duration)
      } else {
        note.duration = Math.round(note.duration * scale)
      }
    })
  }

  private parseChordTone(pitch: Element | undefined): ChordTone | null {
    if (!pitch) return null
    const step = pitch.getElementsByTagName('step')[0]?.textContent?.trim() || 'C'
    const alter = Number.parseFloat(pitch.getElementsByTagName('alter')[0]?.textContent?.trim() || '0') || 0
    const octave = Number.parseInt(pitch.getElementsByTagName('octave')[0]?.textContent?.trim() || '4', 10) || 4
    return { step, alter, octave }
  }

  private parseNoteElement(el: Element, divisions: number, tonic = this.score.tonic): EditorNote {
    const rest = el.getElementsByTagName('rest').length > 0
    const pitch = el.getElementsByTagName('pitch')[0]
    const main = this.parseChordTone(pitch)
    const durationText = el.getElementsByTagName('duration')[0]?.textContent?.trim()
    const typeText = el.getElementsByTagName('type')[0]?.textContent?.trim() as NoteType | undefined
    const lyrics = Array.from(el.getElementsByTagName('lyric'))
      .map(node => node.getElementsByTagName('text')[0]?.textContent || '')
    const graceEls = Array.from(el.getElementsByTagName('grace'))
    const grace: GraceNote[] = graceEls.map((graceEl, index) => {
      const tone = this.parseChordTone(el.getElementsByTagName('pitch')[index]) || { step: 'C', alter: 0, octave: 4 }
      return {
        id: `g${++this.sequence}`,
        step: tone.step, alter: tone.alter, octave: tone.octave,
        type: 'eighth',
        position: graceEl.getAttribute('slash') === 'yes' ? 'after' : 'before',
      }
    })
    const timeMod = el.getElementsByTagName('time-modification')[0]
    const tuplet = timeMod ? {
      actual: Number.parseInt(timeMod.getElementsByTagName('actual-notes')[0]?.textContent || '3', 10) || 3,
      normal: Number.parseInt(timeMod.getElementsByTagName('normal-notes')[0]?.textContent || '2', 10) || 2,
    } : null
    const ornamentStyles: Record<string, OrnamentStyle> = Object.create(null)
    let hairpinSteps: number | undefined
    const ornaments: string[] = []
    for (const child of el.querySelectorAll(markSelector)) {
      const name = markId(child)
      if (!isMarkId(name)) continue
      ornaments.push(name)
      if (name === 'dy11' || name === 'dy12') {
        const steps = Number(child.getAttribute('data-steps'))
        if (Number.isSafeInteger(steps) && steps > 0) hairpinSteps = steps
      }
      const size = Number.parseFloat(child.getAttribute('data-size') || '')
      const color = child.getAttribute('data-color') || ''
      if (Number.isFinite(size) || color) {
        ornamentStyles[name] = {
          ...(Number.isFinite(size) ? { size } : {}),
          ...(color ? { color } : {}),
        }
      }
    }
    const children = Array.from(el.parentElement?.children || [])
    const noteIndex = children.indexOf(el)
    let chordSymbolEl: Element | undefined
    for (let i = noteIndex - 1; i >= 0; i -= 1) {
      const node = children[i]
      const tag = node.tagName.toLowerCase()
      if (tag === 'harmony') {
        chordSymbolEl = node
        break
      }
      if (tag !== 'direction') break
      const words = node.getElementsByTagName('words')[0]
      if (!words) continue
      if (words.hasAttribute('data-repeat-term') || words.hasAttribute('data-global-tempo') || words.hasAttribute('data-tempo-mark')) continue
      if (words.hasAttribute('data-chord-root') || node.getAttribute('data-chord-symbol') === '1') {
        chordSymbolEl = node
        break
      }
      if (/^[A-G1-7][#b]?(?:maj|min|m|sus|dim|aug|add)?[0-9]?(?:\/[A-G1-7][#b]?)?$/.test((words.textContent || '').trim())) {
        chordSymbolEl = node
        break
      }
    }
    const chordMark = modelChordMark(chordSymbolEl)
    const chordWords = chordSymbolEl?.getElementsByTagName('words')[0]?.textContent?.trim() || ''
    const chordSymbol = chordWords
      || (chordSymbolEl && chordSymbolEl.tagName.toLowerCase() === 'harmony'
        ? (chordMark?.root ? chordTextOf(chordMark, tonic) : harmonyChordName(chordSymbolEl))
        : '')
    const stemEl = el.getElementsByTagName('stem')[0]
    const beamEl = el.getElementsByTagName('beam')[0]
    const voiceEl = el.getElementsByTagName('voice')[0]
    const octaveShiftEl = el.getElementsByTagName('octave-shift')[0]
    const technical = el.getElementsByTagName('technical')[0]
    return {
      id: `n${++this.sequence}`,
      kind: rest ? 'rest' : (el.getAttribute('data-note-kind') === 'rhythm' ? 'rhythm' : 'note'),
      step: rest ? '' : (main?.step || 'C'),
      alter: rest ? 0 : (main?.alter || 0),
      accidentalDisplay: rest ? '' : (() => {
        const raw = el.getElementsByTagName('accidental')[0]?.textContent?.trim()
        if (!raw) return '' as Accidental
        return (['#', 'b', 'natural', '##', 'bb'] as Accidental[]).find(k => accidentalXml(k) === raw) || '' as Accidental
      })(),
      octave: rest ? 4 : (main?.octave || 4),
      duration: durationText ? Number(durationText) || 0 : 0,
      divisions,
      type: typeText && typeText in TYPE_BEATS ? typeText : inferType(durationText ? Number.parseInt(durationText, 10) : divisions, divisions),
      dots: el.getElementsByTagName('dot').length,
      lyric: lyrics[0] || '',
      chord: [],
      tuplet,
      grace,
      ornaments,
      ornamentStyles, hairpinSteps,
      chordSymbol,
      lyricCue: el.getAttribute('data-lyric-cue') || undefined,
      lyricLines: lyrics,
      stem: stemEl ? (stemEl.textContent?.trim() as 'up' | 'down') : null,
      beam: beamEl ? {
        number: Number.parseInt(beamEl.getAttribute('number') || '1', 10) || 1,
        type: (beamEl.textContent?.trim() || 'begin') as 'begin' | 'continue' | 'end',
      } : null,
      voice: voiceEl ? Number.parseInt(voiceEl.textContent || '1', 10) || 1 : 1,
      octaveShift: octaveShiftEl ? {
        type: (octaveShiftEl.getAttribute('type') || 'up') as 'up' | 'down',
        size: (Number.parseInt(octaveShiftEl.getAttribute('size') || '8', 10) === 15 ? 15 : 8) as 8 | 15,
      } : null,
      string: technical?.getElementsByTagName('string')[0]?.textContent
        ? Number.parseInt(technical.getElementsByTagName('string')[0].textContent || '0', 10) || null : null,
      fretVisible: el.getAttribute('data-fret-visible') === 'true' || undefined,
      fret: technical?.getElementsByTagName('fret')[0]?.textContent
        ? Number.parseInt(technical.getElementsByTagName('fret')[0].textContent || '0', 10) : null,
      fingering: technical?.getElementsByTagName('fingering')[0]?.textContent
        ? Number.parseInt(technical.getElementsByTagName('fingering')[0].textContent || '0', 10) : null,
      stroke: el.getElementsByTagName('arrow')[0]
        ? (el.getElementsByTagName('arrow')[0].getAttribute('direction') === 'up' ? 'up' : 'down')
        : null,

      strokeSpan: (() => {
        const arrow = el.getElementsByTagName('arrow')[0]
        const from = Number.parseInt(arrow?.getAttribute('data-span-from') || '0', 10)
        const to = Number.parseInt(arrow?.getAttribute('data-span-to') || '0', 10)
        return from && to ? { from, to } : null
      })(),
      neighborTones: el.hasAttribute('data-upper-neighbor') || el.hasAttribute('data-lower-neighbor')
        ? {
          upper: (el.getAttribute('data-upper-neighbor') || '') as Accidental,
          lower: (el.getAttribute('data-lower-neighbor') || '') as Accidental,
        }
        : null,
      connections: modelConnections(el),
      chordMark,
      extraLines: Number.parseInt(el.getAttribute('data-extra-lines') || '0', 10) || 0,
      repeatSource: Number.parseInt(el.getAttribute('data-repeat-source') || '-1', 10),
      chordPlaceholder: el.getAttribute('data-chord-placeholder') === 'true',
      chordHolder: el.getAttribute('data-chord-holder') === 'true',
      uncertain: el.getAttribute('data-uncertain') === 'true',
    }
  }

  toXML(): string {
    // 保留编辑时的分数拍。导出时同时提高 divisions、音符和声部位移的精度，
    // 避免每个三连音单独取整，导致整组多占拍或六十四分音符变成零时值。
    let factor = 1
    const gcd = (a: number, b: number): number => b ? gcd(b, a % b) : a
    for (const n of this.notes.values()) {
      if (Number.isInteger(n.duration)) continue
      const bound = 128 * (n.tuplet?.actual || 1)
      for (let d = 2; d <= Math.min(65536, bound); d++) {
        if (Math.abs(n.duration * d - Math.round(n.duration * d)) > 1e-7) continue
        const next = factor * d / gcd(factor, d)
        if (Number.isSafeInteger(next * this.score.divisions)) factor = next
        break
      }
    }
    const output = factor === 1 ? this.doc : this.doc.cloneNode(true) as Document
    if (factor > 1) {
      for (const el of output.querySelectorAll('divisions, duration, offset')) {
        const value = Number(el.textContent) * factor
        if (Number.isFinite(value)) el.textContent = String(Math.abs(value - Math.round(value)) < 1e-7 ? Math.round(value) : value)
      }
    }
    return new XMLSerializer().serializeToString(output)
  }

  private loadStyle() {
    const work = this.doc.getElementsByTagName('work')[0]
    if (!work) return
    const s = this.score.style
    s.measuresPerLine = Number.parseInt(work.getAttribute('data-measures-per-line') || '0', 10) || 0
    s.fontSize = Number.parseInt(work.getAttribute('data-font-size') || '26', 10) || 26
    s.showPageNumber = work.getAttribute('data-show-page-number') !== 'false'
    s.watermark = work.getAttribute('data-watermark') || ''
    s.paper = (work.getAttribute('data-paper') as 'A4' | 'Letter') || 'A4'
    s.lineSpacing = Number.parseFloat(work.getAttribute('data-line-spacing') || '1') || 1
    s.widthMode = (work.getAttribute('data-width-mode') as 'auto' | 'equal') || 'auto'
    s.lastLineRagged = work.getAttribute('data-last-ragged') === 'true'
    s.lineOverrides = parseJson(work.getAttribute('data-line-overrides') || '', [])
    s.fonts = parseJson(work.getAttribute('data-fonts') || '', {})
    s.measureNumberFrequency = Number.parseInt(work.getAttribute('data-measure-number-frequency') || '1', 10) || 0
    s.measureNumberForm = (work.getAttribute('data-measure-number-form') || 'plain') as 'plain' | 'bracket' | 'boxed'
    s.endingFont = parseJson(work.getAttribute('data-ending-font') || '', null)
    s.accidentalBold = Number.parseFloat(work.getAttribute('data-accidental-bold') || '0') || 0
    s.accidentalGap = Number.parseFloat(work.getAttribute('data-accidental-gap') || '0') || 0
    s.partSpacing = Number.parseFloat(work.getAttribute('data-part-spacing') || '0') || 0
    s.lyricGap = Number.parseFloat(work.getAttribute('data-lyric-gap') || '0') || 0
    s.chordGap = Number.parseFloat(work.getAttribute('data-chord-gap') || '0') || 0
    s.pageMargin = Number.parseFloat(work.getAttribute('data-page-margin') || '0') || 0
    s.headerGap = Number.parseFloat(work.getAttribute('data-header-gap') || '0') || 0
    s.headerIndentLeft = Number.parseFloat(work.getAttribute('data-header-indent-left') || '0') || 0
    s.headerIndentRight = Number.parseFloat(work.getAttribute('data-header-indent-right') || '0') || 0
    s.pageBackground = work.getAttribute('data-page-background') || ''
    s.watermarkImage = work.getAttribute('data-watermark-image') || ''
    s.watermarkOpacity = Number.parseFloat(work.getAttribute('data-watermark-opacity') || '100') || 100
    s.watermarkAngle = Number.parseFloat(work.getAttribute('data-watermark-angle') || '0') || 0
    s.watermarkTiled = work.getAttribute('data-watermark-tiled') === 'true'
    s.pageNumberFont = parseJson(work.getAttribute('data-page-number-font') || '', null)

    this.score.title = work.getAttribute('data-title') || this.score.title
    this.score.subtitle = work.getAttribute('data-subtitle') || this.score.subtitle
    this.score.author = work.getAttribute('data-author') || this.score.author
    this.score.authorAlign = (work.getAttribute('data-author-align') || 'left') as 'left' | 'right'
    this.score.chordDisplay = (work.getAttribute('data-chord-display') || 'named') as 'named' | 'degree'
    const storedBpm = Number.parseFloat(work.getAttribute('data-bpm') || '')
    if (storedBpm > 0) this.score.bpm = storedBpm
    this.score.playback = { ...DEFAULT_PLAYBACK, ...parseJson(work.getAttribute('data-playback') || '', {}) }
    this.score.dynamic = parseJson<DynamicScoreState | null>(work.getAttribute('data-dynamic') || '', null)
    if (this.score.dynamic) this.score.dynamic = { ...DEFAULT_DYNAMIC_EXTRAS, ...this.score.dynamic }
    this.score.annotations = parseJson<Annotation[]>(work.getAttribute('data-annotations') || '', [])
    this.score.lyricMode = (work.getAttribute('data-lyric-mode') as EditorScore['lyricMode']) || 'aligned'
    this.score.lyricAnnotations = parseJson(work.getAttribute('data-lyric-annotations') || '', {})
    this.score.lyricLineCount = Number(work.getAttribute('data-lyric-lines') || 0) || 0
    this.score.guitar = { ...DEFAULT_GUITAR, ...parseJson(work.getAttribute('data-guitar') || '', {}) }
    this.score.chordBox = { ...DEFAULT_CHORD_BOX, ...parseJson(work.getAttribute('data-chord-box') || '', {}) }
    this.score.headerDisplay = {
      showKey: true, showTime: true, showTempo: true,
      showOnFirstLineOnly: false, guitarTimeAfterClef: false, chordScoreOwnTime: false,
      ...parseJson(work.getAttribute('data-header-display') || '', {}),
    }
    this.score.scoreType = work.getAttribute('data-score-type') || 'jianpu'
  }


  private loadExtendedStyle() {
    // loadStyle 已包含全部扩展字段，保留此入口供未来扩展
  }

  private parseRepeatTerms(measureEl: Element): RepeatTerm[] {
    const result: RepeatTerm[] = []
    for (const words of Array.from(measureEl.getElementsByTagName('words'))) {
      const kind = words.getAttribute('data-repeat-term') as RepeatTerm['kind'] | null
      if (kind && REPEAT_KINDS.includes(kind) && !result.some(t => t.kind === kind)) {
        result.push({ kind, label: words.getAttribute('data-repeat-label') || REPEAT_LABEL[kind] })
      }
    }
    return result
  }

  private parseRepetition(measureEl: Element): EditorMeasure['repetition'] {
    const raw = measureEl.getAttribute('data-repetition')
    if (!raw) return null
    try {
      const parsed = JSON.parse(raw) as EditorMeasure['repetition']
      if (parsed && ['motif', 'one-bar', 'two-bar'].includes(parsed.kind)) return parsed
    } catch { /* ignore */ }
    return null
  }

  private parseTempoBpm(measureEl: Element): number | null {
    const sound = measureEl.getElementsByTagName('sound')[0]
    const raw = sound?.getAttribute('tempo')
    return raw ? Number.parseFloat(raw) || null : null
  }

  private parseRepeatCount(measureEl: Element): number | null {
    const raw = measureEl.getAttribute('data-repeat-count')
    if (!raw) return null
    const n = Number.parseInt(raw, 10)
    return Number.isFinite(n) && n >= 2 ? n : null
  }

  private parseBarlineData(barlineEl: Element | undefined): Record<string, string> {
    const result: Record<string, string> = {}
    if (!barlineEl) return result
    for (const attr of Array.from(barlineEl.attributes || [])) {
      if (attr.name.startsWith('data-')) result[attr.name] = attr.value
    }
    return result
  }

  setStyle(patch: Partial<EditorScore['style']>): Command {
    const before = { ...this.score.style }
    return {
      label: '修改排版样式',
      execute: () => {
        Object.assign(this.score.style, patch)
        this.saveStyle()
      },
      undo: () => {
        Object.assign(this.score.style, before)
        this.saveStyle()
      },
    }
  }

  private saveStyle() {
    let work = this.doc.getElementsByTagName('work')[0]
    if (!work) {
      work = this.doc.createElement('work')
      this.doc.documentElement?.insertBefore(work, this.doc.documentElement.firstChild)
    }
    const s = this.score.style
    work.setAttribute('data-measures-per-line', String(s.measuresPerLine))
    work.setAttribute('data-font-size', String(s.fontSize))
    work.setAttribute('data-show-page-number', String(s.showPageNumber))
    work.setAttribute('data-watermark', s.watermark)
    work.setAttribute('data-paper', s.paper)
    work.setAttribute('data-line-spacing', String(s.lineSpacing))
    work.setAttribute('data-width-mode', s.widthMode)
    work.setAttribute('data-last-ragged', String(s.lastLineRagged))
    work.setAttribute('data-line-overrides', JSON.stringify(s.lineOverrides))
    work.setAttribute('data-fonts', JSON.stringify(s.fonts))
    work.setAttribute('data-measure-number-frequency', String(s.measureNumberFrequency))
    work.setAttribute('data-measure-number-form', s.measureNumberForm)
    work.setAttribute('data-ending-font', JSON.stringify(s.endingFont))
    work.setAttribute('data-accidental-bold', String(s.accidentalBold))
    work.setAttribute('data-accidental-gap', String(s.accidentalGap))
    work.setAttribute('data-part-spacing', String(s.partSpacing))
    work.setAttribute('data-lyric-gap', String(s.lyricGap))
    work.setAttribute('data-chord-gap', String(s.chordGap))
    work.setAttribute('data-page-margin', String(s.pageMargin))
    work.setAttribute('data-header-gap', String(s.headerGap))
    work.setAttribute('data-header-indent-left', String(s.headerIndentLeft))
    work.setAttribute('data-header-indent-right', String(s.headerIndentRight))
    work.setAttribute('data-page-background', s.pageBackground)
    work.setAttribute('data-watermark-image', s.watermarkImage)
    work.setAttribute('data-watermark-opacity', String(s.watermarkOpacity))
    work.setAttribute('data-watermark-angle', String(s.watermarkAngle))
    work.setAttribute('data-watermark-tiled', String(s.watermarkTiled))
    work.setAttribute('data-page-number-font', JSON.stringify(s.pageNumberFont))
    work.setAttribute('data-title', this.score.title)
    let workTitle = work.getElementsByTagName('work-title')[0]
    if (!workTitle) {
      workTitle = this.doc.createElement('work-title')
      work.appendChild(workTitle)
    }
    workTitle.textContent = this.score.title
    work.setAttribute('data-subtitle', this.score.subtitle)
    work.setAttribute('data-author', this.score.author)
    work.setAttribute('data-author-align', this.score.authorAlign)
    work.setAttribute('data-chord-display', this.score.chordDisplay)
    work.setAttribute('data-bpm', String(this.score.bpm))
    work.setAttribute('data-playback', JSON.stringify(this.score.playback))
    work.setAttribute('data-dynamic', JSON.stringify(this.score.dynamic))
    work.setAttribute('data-annotations', JSON.stringify(this.score.annotations))
    work.setAttribute('data-lyric-mode', this.score.lyricMode)
    work.setAttribute('data-lyric-annotations', JSON.stringify(this.score.lyricAnnotations))
    work.setAttribute('data-lyric-lines', String(this.score.lyricLineCount))
    work.setAttribute('data-guitar', JSON.stringify(this.score.guitar))
    work.setAttribute('data-chord-box', JSON.stringify(this.score.chordBox))
    work.setAttribute('data-header-display', JSON.stringify(this.score.headerDisplay))
    work.setAttribute('data-score-type', this.score.scoreType)
    work.setAttribute('data-mark-format', 'musicxml')
  }

  addAnnotation(text: string, kind: Annotation['kind'] = 'section', measureNumber = 0, x = 40, y = 30, sectionColor?: string): Command {
    const annotation: Annotation = {
      id: `a${Date.now()}${++this.sequence}`,
      kind, text, measureNumber, x, y, font: null, sectionColor,
    }
    return {
      label: '添加标注',
      execute: () => { this.score.annotations.push(annotation); this.saveStyle() },
      undo: () => { this.score.annotations = this.score.annotations.filter(a => a.id !== annotation.id); this.saveStyle() },
    }
  }

  updateAnnotation(id: string, patch: Partial<Annotation>): Command {
    const annotation = this.score.annotations.find(a => a.id === id)
    if (!annotation) throw new Error(`标注 ${id} 不存在`)
    const before = { ...annotation }
    return {
      label: '修改标注',
      execute: () => { Object.assign(annotation, patch); this.saveStyle() },
      undo: () => { Object.assign(annotation, before); this.saveStyle() },
    }
  }

  removeAnnotation(id: string): Command {
    const annotation = this.score.annotations.find(a => a.id === id)
    if (!annotation) throw new Error(`标注 ${id} 不存在`)
    const index = this.score.annotations.indexOf(annotation)
    return {
      label: '删除标注',
      execute: () => { this.score.annotations = this.score.annotations.filter(a => a.id !== id); this.saveStyle() },
      undo: () => { this.score.annotations.splice(index, 0, annotation); this.saveStyle() },
    }
  }

  private writeMeasureExtras(measure: EditorMeasure, current: Element) {
    if (measure.rubato) current.setAttribute('data-rubato', 'true')
    else current.removeAttribute('data-rubato')
    if (measure.freeTime) current.setAttribute('data-free-time', 'true')
    else current.removeAttribute('data-free-time')
    if (measure.repetition) current.setAttribute('data-repetition', JSON.stringify(measure.repetition))
    else current.removeAttribute('data-repetition')
    if (measure.repeatCount !== null) current.setAttribute('data-repeat-count', String(measure.repeatCount))
    else current.removeAttribute('data-repeat-count')
    if (measure.chordColor) current.setAttribute('data-chord-color', measure.chordColor)
    else current.removeAttribute('data-chord-color')
    if (measure.chordSkip) current.setAttribute('data-chord-skip', 'true')
    else current.removeAttribute('data-chord-skip')
    Array.from(current.children).filter(n => n.tagName.toLowerCase() === 'direction' && n.getAttribute('data-repeat-term'))
      .forEach(n => n.remove())
    // 变速标记（♩=90）必须写回 XML，否则保存→重开后标记会消失
    Array.from(current.children).filter(n => n.tagName.toLowerCase() === 'direction' && n.getAttribute('data-tempo-mark'))
      .forEach(n => n.remove())
    if (measure.tempoMark) {
      const direction = this.doc.createElement('direction')
      const directionType = this.doc.createElement('direction-type')
      const words = this.doc.createElement('words')
      words.setAttribute('data-tempo-mark', '1')
      words.textContent = measure.tempoMark
      directionType.appendChild(words)
      direction.appendChild(directionType)
      current.insertBefore(direction, current.firstChild)
    }
    for (const term of measure.repeatTerms) {
      const direction = this.doc.createElement('direction')
      const directionType = this.doc.createElement('direction-type')
      const words = this.doc.createElement('words')
      words.setAttribute('data-repeat-term', term.kind)
      words.setAttribute('data-repeat-label', term.label)
      words.textContent = term.label
      directionType.appendChild(words)
      direction.appendChild(directionType)
      current.insertBefore(direction, current.firstChild)
    }
    Array.from(current.getElementsByTagName('sound')).forEach(n => n.remove())
    if (measure.tempoBpm !== null) {
      const sound = this.doc.createElement('sound')
      sound.setAttribute('tempo', String(measure.tempoBpm))
      current.insertBefore(sound, current.firstChild)
    }
    // 曲中变调/变拍：写回小节内 attributes
    // 首小节的 key/time 是全局设置，由 setKey/setTime 管理，这里跳过避免误删
    const isFirst = measure.number === '1'
    let attrs = Array.from(current.children).find(n => n.tagName.toLowerCase() === 'attributes')
    if (!attrs && !isFirst && (measure.keyChange !== null || measure.timeChange !== null)) {
      attrs = this.doc.createElement('attributes')
      current.insertBefore(attrs, current.firstChild)
    }
    if (attrs && !isFirst) {
    const setChild = (tag: string, text: string | null, parent: Element) => {
      let el = Array.from(parent.children).find(n => n.tagName.toLowerCase() === tag)
      if (text === null) { if (el) el.remove(); return }
      if (!el) { el = this.doc.createElement(tag); parent.appendChild(el) }
      el.textContent = text
    }
    const keyEl = Array.from(attrs.children).find(n => n.tagName.toLowerCase() === 'key')
    if (measure.keyChange === null && keyEl) keyEl.remove()
    if (measure.keyChange !== null) {
      const key = keyEl || this.doc.createElement('key')
      if (!key.parentElement) attrs.appendChild(key)
      setChild('fifths', String(measure.keyChange), key)
    }
    if (measure.timeChange === null) {
      const timeEl = Array.from(attrs.children).find(n => n.tagName.toLowerCase() === 'time')
      if (timeEl) timeEl.remove()
    } else {
      let timeEl = Array.from(attrs.children).find(n => n.tagName.toLowerCase() === 'time')
      if (!timeEl) { timeEl = this.doc.createElement('time'); attrs.appendChild(timeEl) }
      setChild('beats', String(measure.timeChange.beats), timeEl)
      setChild('beat-type', String(measure.timeChange.beatType), timeEl)
    }
    }
  }

  private measureCommand(label: string, id: string, mutate: (measure: EditorMeasure) => void): Command {
    const measure = this.measures.get(id)
    if (!measure) throw new Error(`小节 ${id} 不存在`)
    // 只快照小节属性。撤销后仍须和音符索引共享同一批对象。
    const before = JSON.parse(JSON.stringify({ ...measure, notes: undefined })) as Partial<EditorMeasure>
    return {
      label,
      execute: () => {
        mutate(measure)
        if (measure.keyChange !== before.keyChange) this.rewriteChordSymbols(true)
        const current = this.elements.get(id)
        if (current) this.writeMeasureExtras(measure, current)
      },
      undo: () => {
        const changedKey = measure.keyChange !== before.keyChange
        Object.assign(measure, before)
        if (changedKey) this.rewriteChordSymbols(true)
        const current = this.elements.get(id)
        if (current) this.writeMeasureExtras(measure, current)
      },
    }
  }

  setRepeatTerm(measureId: string, kind: RepeatTerm['kind']): Command {
    return this.measureCommand('设置反复术语', measureId, measure => {
      if (!measure.repeatTerms.some(t => t.kind === kind)) {
        measure.repeatTerms.push({ kind, label: REPEAT_LABEL[kind] })
      }
    })
  }

  clearRepeatTerms(measureId: string): Command {
    return this.measureCommand('清除反复术语', measureId, measure => { measure.repeatTerms = [] })
  }

  removeRepeatTerm(measureId: string, kind: RepeatTerm['kind']): Command {
    return this.measureCommand('删除反复术语', measureId, measure => {
      measure.repeatTerms = measure.repeatTerms.filter(term => term.kind !== kind)
    })
  }

  setRepetition(measureId: string, repetition: EditorMeasure['repetition']): Command {
    return this.measureCommand('设置小节反复', measureId, measure => { measure.repetition = repetition })
  }

  setRepeatCount(measureId: string, count: number | null): Command {
    return this.measureCommand('设置多次重复', measureId, measure => {
      measure.repeatCount = count !== null && count >= 2 ? count : null
    })
  }

  setRubato(measureId: string, rubato: boolean): Command {
    return this.measureCommand('切换散拍', measureId, measure => { measure.rubato = rubato })
  }

  setFreeTime(measureId: string, freeTime: boolean): Command {
    return this.measureCommand('切换自由拍', measureId, measure => { measure.freeTime = freeTime })
  }

  setChordColor(measureId: string, color: string): Command {
    if (color && !/^#[a-f0-9]{6}$/i.test(color)) throw new Error('无效的小节颜色')
    return this.measureCommand('和弦谱小节着色', measureId, measure => { measure.chordColor = color })
  }

  setChordSkip(measureId: string, skip: boolean): Command {
    return this.measureCommand('切换和弦谱跳小节', measureId, measure => { measure.chordSkip = skip })
  }

  setTempoBpm(measureId: string, bpm: number | null): Command {
    const measure = this.measuresList().find(m => m.id === measureId)
    if (!measure) throw new Error(`小节 ${measureId} 不存在`)
    const before = JSON.parse(JSON.stringify(measure)) as EditorMeasure
    // 第 1 小节的显式速度就是整首速度（谱头/播放优先读它）；改它时同步 score.bpm，
    // 避免 data-bpm、导出打印与谱头各说各的。
    const isFirstMeasure = this.score.parts[0]?.measures[0]?.id === measureId
    const beforeGlobalBpm = this.score.bpm
    const apply = (target: EditorMeasure, value: number | null) => {
      target.tempoBpm = value
      const meter = target.timeChange || { beats: this.score.beats, beatType: this.score.beatType }
      target.tempoMark = value === null ? '' : tempoMarkText(value, meter.beatType)
    }
    const sync = () => {
      const current = this.elements.get(measureId)
      if (current) this.writeMeasureExtras(measure, current)
      if (isFirstMeasure) this.saveStyle()
    }
    return {
      label: '修改速度',
      execute: () => {
        apply(measure, bpm)
        if (isFirstMeasure && bpm !== null) this.score.bpm = bpm
        sync()
      },
      undo: () => {
        Object.assign(measure, before)
        if (isFirstMeasure) this.score.bpm = beforeGlobalBpm
        sync()
      },
    }
  }

  private prepareGlobalTempoTargets(): Array<{ sound: Element; created: boolean; previousTempo: string | null; previousPerMinute: string | null }> {
    const targets: Array<{ sound: Element; created: boolean; previousTempo: string | null; previousPerMinute: string | null }> = []
    for (const part of this.score.parts) {
      const measureId = part.measures[0]?.id
      const measureEl = measureId ? this.elements.get(measureId) : undefined
      if (!measureEl) continue
      let sound = measureEl.getElementsByTagName('sound')[0]
      let created = false
      if (!sound) {
        const direction = this.doc.createElement('direction')
        direction.setAttribute('data-global-tempo', '1')
        const directionType = this.doc.createElement('direction-type')
        const metronome = this.doc.createElement('metronome')
        metronome.appendChild(this.setChildText(metronome, 'beat-unit', 'quarter'))
        metronome.appendChild(this.setChildText(metronome, 'per-minute', String(this.score.bpm)))
        directionType.appendChild(metronome)
        direction.appendChild(directionType)
        sound = this.doc.createElement('sound')
        direction.appendChild(sound)
        const firstNote = Array.from(measureEl.children).find(node => node.tagName.toLowerCase() === 'note')
        measureEl.insertBefore(direction, firstNote || null)
        created = true
      }
      targets.push({
        sound,
        created,
        previousTempo: sound.getAttribute('tempo'),
        previousPerMinute: sound.parentElement?.getElementsByTagName('per-minute')[0]?.textContent || null,
      })
    }
    return targets
  }

  private applyGlobalTempo(targets: ReturnType<ScoreDocument['prepareGlobalTempoTargets']>, bpm: number) {
    for (const target of targets) {
      target.sound.setAttribute('tempo', String(bpm))
      const perMinute = target.sound.parentElement?.getElementsByTagName('per-minute')[0]
      if (perMinute) perMinute.textContent = String(bpm)
    }
  }

  private restoreGlobalTempo(targets: ReturnType<ScoreDocument['prepareGlobalTempoTargets']>) {
    for (const target of targets) {
      if (target.created) {
        target.sound.parentElement?.remove()
        continue
      }
      if (target.previousTempo === null) target.sound.removeAttribute('tempo')
      else target.sound.setAttribute('tempo', target.previousTempo)
      const perMinute = target.sound.parentElement?.getElementsByTagName('per-minute')[0]
      if (perMinute) perMinute.textContent = target.previousPerMinute || ''
    }
  }

  setScoreInfo(patch: { title?: string; subtitle?: string; author?: string; authorAlign?: 'left' | 'right'; bpm?: number; chordDisplay?: 'named' | 'degree' }): Command {
    const before = { ...this.score }
    const tempoTargets = patch.bpm !== undefined ? this.prepareGlobalTempoTargets() : []
    // 谱头/播放优先读第 1 小节的显式 tempoBpm：整首速度改动时必须同步这些小节，
    // 否则谱头仍显示旧速度（旋律谱头只认 measuresList()[0].tempoBpm）。
    const tempoFirstMeasures = patch.bpm !== undefined
      ? this.score.parts.flatMap(part => {
        const measure = part.measures[0]
        return measure ? [{ measure, id: measure.id, tempoBpm: measure.tempoBpm, tempoMark: measure.tempoMark }] : []
      })
      : []
    // 切换和弦显示方式时，谱面文字要一起从音名变级数（或反过来），否则面板切了但谱面不动
    const chordBefore = patch.chordDisplay !== undefined
      ? this.allNotes().filter(note => note.chordSymbol).map(note => [note.id, note.chordSymbol, note.chordMark ? { ...note.chordMark } : null] as const)
      : []
    const persistChords = () => {
      for (const note of this.allNotes()) {
        if (!note.chordSymbol && !note.chordMark) continue
        const el = this.elements.get(note.id)
        if (el) this.writeNote(note, el)
      }
    }
    return {
      label: '修改乐谱信息',
      execute: () => {
        Object.assign(this.score, patch)
        this.saveStyle()
        if (patch.chordDisplay !== undefined) {
          this.rewriteChordSymbols()
          // 和弦写法切换必须同步写回 XML（harmony 的 data-chord-display / words 文字），
          // 否则保存重开后谱面又变回旧写法。
          persistChords()
        }
        if (patch.bpm !== undefined) {
          for (const item of tempoFirstMeasures) {
            if (item.tempoBpm === null) continue
            item.measure.tempoBpm = patch.bpm
            const meter = item.measure.timeChange || { beats: this.score.beats, beatType: this.score.beatType }
            item.measure.tempoMark = tempoMarkText(patch.bpm, meter.beatType)
            const el = this.elements.get(item.id)
            if (el) this.writeMeasureExtras(item.measure, el)
          }
          this.applyGlobalTempo(tempoTargets, patch.bpm)
        }
      },
      undo: () => {
        this.score.title = before.title
        this.score.subtitle = before.subtitle
        this.score.author = before.author
        this.score.authorAlign = before.authorAlign
        this.score.bpm = before.bpm
        this.score.chordDisplay = before.chordDisplay
        this.saveStyle()
        for (const [id, symbol, mark] of chordBefore) {
          const note = this.getNote(id)
          if (!note) continue
          note.chordSymbol = symbol
          note.chordMark = mark
          const el = this.elements.get(id)
          if (el) this.writeNote(note, el)
        }
        if (patch.bpm !== undefined) {
          this.restoreGlobalTempo(tempoTargets)
          for (const item of tempoFirstMeasures) {
            item.measure.tempoBpm = item.tempoBpm
            item.measure.tempoMark = item.tempoMark
            const el = this.elements.get(item.id)
            if (el) this.writeMeasureExtras(item.measure, el)
          }
        }
      },
    }
  }

  private fifthsAt(id: string) {
    const target = this.noteMeasure(id)
    for (const part of this.score.parts) {
      let fifths = this.score.fifths
      for (const measure of part.measures) {
        fifths = measure.keyChange ?? fifths
        if (measure === target) return fifths
      }
    }
    return this.score.fifths
  }

  private rewriteChordSymbols(localOnly = false): void {
    for (const part of this.score.parts) {
      let fifths = this.score.fifths
      for (const measure of part.measures) {
        fifths = measure.keyChange ?? fifths
        for (const note of measure.notes) {
          const mark = note.chordMark
          if (!mark || (!mark.root && !mark.bass) || mark.mark) continue
          if (localOnly && mark.display !== 'degree') continue
          if (!localOnly) mark.display = this.score.chordDisplay
          note.chordSymbol = chordTextOf(mark, KEY_BY_FIFTHS[fifths] || this.score.tonic)
        }
      }
    }
  }

  setDynamic(dynamic: DynamicScoreState): Command {
    const before = this.score.dynamic
    return {
      label: '修改动态谱',
      execute: () => { this.score.dynamic = dynamic; this.saveStyle() },
      undo: () => { this.score.dynamic = before; this.saveStyle() },
    }
  }

  setPlayback(patch: Partial<PlaybackSettings>): Command {
    const before = { ...this.score.playback }
    return {
      label: '修改播放设置',
      execute: () => { Object.assign(this.score.playback, patch); this.saveStyle() },
      undo: () => { Object.assign(this.score.playback, before); this.saveStyle() },
    }
  }

  private batch(label: string, commands: Command[]): Command {
    return {
      label,
      execute: () => commands.forEach(command => command.execute()),
      undo: () => [...commands].reverse().forEach(command => command.undo()),
    }
  }

  // ---------- 歌词系统（C01–C10） ----------
  setLyricMode(mode: EditorScore['lyricMode']): Command {
    const before = this.score.lyricMode
    return {
      label: '修改歌词输入方式',
      execute: () => { this.score.lyricMode = mode; this.saveStyle() },
      undo: () => { this.score.lyricMode = before; this.saveStyle() },
    }
  }

  setLyricAnnotation(line: number, text: string): Command {
    const before = { ...this.score.lyricAnnotations }
    return {
      label: '修改歌词标注',
      execute: () => { this.score.lyricAnnotations = { ...before, [line]: text }; this.saveStyle() },
      undo: () => { this.score.lyricAnnotations = before; this.saveStyle() },
    }
  }

  addLyricLine(): Command {
    const notes = this.allNotes()
    // 行数取「谱级行数」和「音符上已有行数」的大者：空谱（一个音都没有）时点歌词
    // 没有音符可以挂行，只能记在谱上，否则带子根本铺不出来。
    const line = Math.max(this.score.lyricLineCount, ...notes.map(note => note.lyricLines.length))
    const before = this.score.lyricLineCount
    const body = this.batch('添加歌词行', notes.map(note => this.setLyricLine(note.id, line, '')))
    return {
      label: '添加歌词行',
      execute: () => { this.score.lyricLineCount = line + 1; body.execute(); this.saveStyle() },
      undo: () => { this.score.lyricLineCount = before; body.undo(); this.saveStyle() },
    }
  }

  removeLyricLine(line: number): Command {
    const commands = this.allNotes()
      .filter(note => note.lyricLines.length > line)
      .map(note => this.batch('移除歌词行', [
        // 后面的行整体上移一行
        ...note.lyricLines.slice(line + 1).map((text, index) => this.setLyricLine(note.id, line + index, text)),
        // 尾部裁掉一行即可。原先是「清空末行 + 把尾部空行 pop 掉」，会连上面本来就有的
        // 空行一起删掉（两行歌词只在第 2 行写了字，删第 2 行时第 1 行整条带子也没了）。
        this.noteCommand('缩短歌词行', note.id, target => {
          target.lyricLines = target.lyricLines.slice(0, Math.max(0, target.lyricLines.length - 1))
          target.lyric = target.lyricLines[0] || ''
        }),
      ]))
    const beforeAnnotation = { ...this.score.lyricAnnotations }
    const beforeCount = this.score.lyricLineCount
    return {
      label: '删除歌词行',
      execute: () => {
        commands.forEach(command => command.execute())
        if (line < beforeCount) this.score.lyricLineCount = Math.max(0, beforeCount - 1)
        const next = { ...beforeAnnotation }
        Object.keys(next).map(Number).filter(n => n >= line).forEach(n => { delete next[n - 1]; delete next[n] })
        Object.keys(beforeAnnotation).map(Number).filter(n => n < line).forEach(n => { next[n] = beforeAnnotation[n] })
        this.score.lyricAnnotations = next
        this.saveStyle()
      },
      undo: () => {
        commands.forEach(command => command.undo())
        this.score.lyricLineCount = beforeCount
        this.score.lyricAnnotations = beforeAnnotation
        this.saveStyle()
      },
    }
  }

  smartLyricMatch(text: string, clearExisting = false, startNoteId?: string): Command {
    const chars = Array.from(text).filter(ch => !/\s/.test(ch))
    const notes = this.allNotes()
    const start = startNoteId ? this.getNote(startNoteId) : notes.find(note => note.kind !== 'rest')
    const part = start && this.score.parts.find(p => p.visible && p.measures.some(m => m.notes.some(n => n.id === start.id)))
    if (!part || !start || !chars.length) return this.batch('智能歌词匹配', [])
    const voice = part.measures.flatMap(m => m.notes).filter(n => n.voice === start.voice)
    const targets: EditorNote[] = []
    const held = new Set<string>()
    let started = false
    for (const note of voice) {
      if (note.id === start.id) started = true
      const continuation = held.size > 0 || note.connections.some(c => c.role !== 'start')
      if (started && !continuation && note.kind !== 'rest') targets.push(note)
      for (const connection of note.connections) {
        const key = connection.type + connection.number
        if (connection.role === 'stop') held.delete(key)
        else held.add(key)
      }
    }
    if (!targets.length) return this.batch('智能歌词匹配', [])
    // Preserve previous verses and avoid allocating empty lines for unused trailing notes.
    let line = 0
    if (!clearExisting) {
      for (const note of voice) note.lyricLines.forEach((word, i) => {
        if (word) line = Math.max(line, i + 1)
      })
    }
    const commands: Command[] = []
    if (clearExisting) {
      for (const note of voice) {
        if (note.lyricLines.some(Boolean)) commands.push(this.noteCommand('清空歌词', note.id, target => {
          target.lyricLines = []
          target.lyric = ''
        }))
      }
    }
    targets.slice(0, chars.length).forEach((note, index) => {
      commands.push(this.setLyricLine(note.id, line, chars[index]))
    })
    return this.batch('智能歌词匹配', commands)
  }

  mergeLyricToPrev(id: string): Command {
    const notes = this.allNotes()
    const index = notes.findIndex(note => note.id === id)
    if (index <= 0) return this.batch('合并歌词', [])
    const current = notes[index]
    const previous = notes[index - 1]
    return this.batch('合并到前一音符', [
      this.setLyric(previous.id, (previous.lyricLines[0] || '') + (current.lyricLines[0] || '')),
      this.setLyric(id, ''),
    ])
  }

  splitLyricNext(id: string): Command {
    const notes = this.allNotes()
    const index = notes.findIndex(note => note.id === id)
    if (index < 0 || index >= notes.length - 1) return this.batch('拆分歌词', [])
    const current = notes[index]
    const next = notes[index + 1]
    const text = current.lyricLines[0] || ''
    if (text.length < 2) return this.batch('拆分歌词', [])
    const head = text.slice(0, -1)
    const tail = text.slice(-1)
    return this.batch('拆分到后一音符', [
      this.setLyric(id, head),
      this.setLyric(next.id, tail + (next.lyricLines[0] || '')),
    ])
  }

  // ---------- 小节与行（B64/B71/C21/C22） ----------
  setMeasureTime(measureId: string, beats: number, beatType: number): Command {
    return this.measureCommand('修改小节拍号', measureId, measure => {
      measure.timeChange = { beats, beatType }
    })
  }

  changeMeterRange(measureId: string, beats: number, beatType: number, toEnd: boolean): Command {
    if (!Number.isInteger(beats) || beats < 1 || beats > 16 || ![2, 4, 8, 16].includes(beatType)) throw new Error('无效拍号')
    const index = this.partsList().map(p => p.measures.findIndex(m => m.id === measureId)).find(i => i >= 0)
    if (index === undefined) throw new Error('找不到目标小节')
    const commands: Command[] = []
    if (index === 0) commands.push(this.setTime(beats, beatType))
    for (const part of this.partsList()) {
      const list = part.measures
      if (!list[index]) continue
      const previous = list.slice(0, index + 1).reverse().find(m => m.timeChange)?.timeChange || this.score
      // 纯和弦谱空拍按分母占时。只调整逐拍休止符，不重写旋律或删除已写入的和弦、歌词。
      if (this.score.scoreType === 'chord') {
        const type: NoteType = beatType === 2 ? 'half' : beatType === 8 ? 'eighth' : beatType === 16 ? '16th' : 'quarter'
        for (const m of list.slice(index, toEnd ? undefined : index + 1)) {
          if (!m.notes.every(n => n.kind === 'rest' && !n.dots && !n.extraLines && !n.tuplet &&
            !n.grace.length && !n.ornaments.length && !n.connections.length && n.voice === 1)) continue
          if (!m.notes.slice(beats).every(isEmptyRest)) throw new Error('缩短拍号会隐藏已输入的内容，请先调整超出的和弦或歌词')
          for (const n of m.notes.slice(0, beats)) {
            if (n.type !== type || n.duration !== n.divisions * 4 / beatType) commands.push(this.setDuration(n.id, type, 0))
          }
          for (const n of m.notes.slice(beats)) commands.push(this.deleteNote(n.id))
          let anchor = m.notes.at(-1)?.id
          for (let slot = m.notes.length; slot < beats; slot++) {
            const cmd = this.insertNote(m.id, anchor, { step: '', alter: 0, octave: 4, type }, !anchor, 'rest')
            commands.push(cmd)
            anchor = cmd.resultId
          }
        }
      }
      if (index > 0) commands.push(this.setMeasureTime(list[index].id, beats, beatType))
      if (toEnd) {
        for (const following of list.slice(index + 1)) {
          commands.push(this.setMeasureTime(following.id, beats, beatType))
        }
      } else if (!list[index + 1] && this.score.scoreType !== 'chord' &&
        (previous.beats !== beats || previous.beatType !== beatType)) {
        // A single-bar override at the end must not leak into the next row.
        const restore = { beats: previous.beats, beatType: previous.beatType }
        const add = this.insertMeasure(list[index].id)
        let reset: Command | undefined
        commands.push(add, {
          label: '恢复原拍号',
          execute: () => {
            reset = this.setMeasureTime(add.resultId!, restore.beats, restore.beatType)
            reset.execute()
          },
          undo: () => reset?.undo(),
        })
      } else if (list[index + 1] && !list[index + 1].timeChange &&
        (previous.beats !== beats || previous.beatType !== beatType)) {
        commands.push(this.setMeasureTime(list[index + 1].id, previous.beats, previous.beatType))
      }
    }
    return this.batch(toEnd ? '变拍持续到结尾' : '只变一小节', commands)
  }

  setMeasureTimeToEnd(measureId: string, beats: number, beatType: number): Command {
    return this.changeMeterRange(measureId, beats, beatType, true)
  }

  setMeasureKey(measureId: string, fifths: number): Command {
    return this.measureCommand('曲中变调', measureId, measure => {
      measure.keyChange = fifths
    })
  }

  clearMeasureKey(measureId: string): Command {
    return this.measureCommand('清除曲中变调', measureId, measure => {
      measure.keyChange = null
    })
  }

  private renumberPart(part: EditorPart) {
    part.measures.forEach((measure, index) => {
      measure.number = String(index + 1)
      this.elements.get(measure.id)?.setAttribute('number', measure.number)
    })
  }

  insertMeasure(anchorMeasureId?: string, where: 'after' | 'before' = 'after'): Command {
    const measureId = anchorMeasureId || this.measuresList()[0]?.id
    const part = this.score.parts.find(candidate => candidate.measures.some(measure => measure.id === measureId))
    const source = this.measures.get(measureId)
    const sourceEl = this.elements.get(measureId)
    if (!part || !source || !sourceEl) throw new Error('找不到插入位置的小节')
    const id = `${part.id}-m${Date.now()}${++this.sequence}`
    const clone = sourceEl.cloneNode(true) as Element
    Array.from(clone.children).forEach(child => {
      const tag = child.tagName.toLowerCase()
      if (['note', 'direction', 'sound', 'barline', 'harmony', 'backup', 'forward', 'print'].includes(tag)) child.remove()
    })
    // 空白小节只继承记谱环境，不沿用弱起、反复或本小节的演奏标记。
    for (const attr of ['implicit', 'data-pickup', 'data-rubato', 'data-free-time', 'data-repetition', 'data-repeat-count', 'data-chord-color', 'data-chord-skip']) {
      clone.removeAttribute(attr)
    }
    clone.setAttribute('number', String(part.measures.length + 1))
    // 克隆源小节的 <attributes> 会带上整首的 key/time。新小节重复声明会被解析器
    // 当成「曲中变调/变拍」（fifths=0 → 谱头冒出 1=C - C），这里直接移除，
    // 内存模型同步置 null，保证导出再导入不会出现假的调号不一致。
    Array.from(clone.getElementsByTagName('key')).forEach(node => node.remove())
    Array.from(clone.getElementsByTagName('time')).forEach(node => node.remove())
    const measure: EditorMeasure = {
      id, number: String(part.measures.length + 1), notes: [], barline: null, ending: null,
      tempoMark: '', clef: source.clef ? { ...source.clef } : null,
      keyChange: null, timeChange: null,
      pickup: false, pedal: false, capo: source.capo, rubato: false, freeTime: false, repeatTerms: [], repetition: null, tempoBpm: null, repeatCount: null, barlineData: {}, chordSkip: false, chordColor: '',
    }
    return {
      label: '插入小节',
      resultId: id,
      execute: () => {

        sourceEl.parentElement?.insertBefore(clone, where === 'before' ? sourceEl : sourceEl.nextSibling)
        part.measures.splice(where === 'before' ? part.measures.indexOf(source) : part.measures.indexOf(source) + 1, 0, measure)
        this.measures.set(id, measure)
        this.elements.set(id, clone)
        this.renumberPart(part)
      },
      undo: () => {
        clone.remove()
        part.measures = part.measures.filter(item => item.id !== id)
        this.measures.delete(id)
        this.elements.delete(id)
        this.renumberPart(part)
      },
    }
  }

  deleteMeasure(measureId: string): Command {
    const part = this.score.parts.find(candidate => candidate.measures.some(measure => measure.id === measureId))
    const measure = this.measures.get(measureId)
    const element = this.elements.get(measureId)
    if (!part || !measure || !element) throw new Error(`小节 ${measureId} 不存在`)
    const index = part.measures.indexOf(measure)
    const parent = element.parentElement
    const next = element.nextSibling
    const noteElements = measure.notes.map(note => this.elements.get(note.id))
    // The first bar owns part-wide XML defaults. Keep explicit changes on the new
    // first bar and carry forward only missing defaults, never events or lyrics.
    const following = index === 0 ? part.measures[1] : undefined
    const successor = following && this.elements.get(following.id)
    const original = following && {
      timeChange: following.timeChange, keyChange: following.keyChange,
      clef: following.clef, tempoBpm: following.tempoBpm,
    }
    const global = { beats: this.score.beats, beatType: this.score.beatType, fifths: this.score.fifths,
      tonic: this.score.tonic, bpm: this.score.bpm }
    const added: Element[] = []
    const carryHeader = () => {
      if (!successor || !following) return
      const source = element.querySelector(':scope > attributes')
      if (source) {
        let attrs = successor.querySelector(':scope > attributes')
        if (!attrs) {
          attrs = this.doc.createElement('attributes')
          successor.insertBefore(attrs, successor.firstChild)
          added.push(attrs)
        }
        for (const name of ['staff-details', 'clef', 'staves', 'time', 'key', 'divisions']) {
          const from = source.querySelector(name)
          if (!from || attrs.querySelector(name)) continue
          const field = from.cloneNode(true) as Element
          attrs.insertBefore(field, attrs.firstChild)
          added.push(field)
        }
      }
      if (!successor.querySelector('sound[tempo]') && element.querySelector('sound[tempo]')) {
        const sound = this.doc.createElement('sound')
        sound.setAttribute('tempo', String(global.bpm))
        successor.insertBefore(sound, successor.querySelector(':scope > note'))
        added.push(sound)
      }
      following.clef ??= measure.clef
      following.tempoBpm ??= measure.tempoBpm
      if (part === this.score.parts[0]) {
        if (following.timeChange) Object.assign(this.score, following.timeChange)
        if (following.keyChange !== null) {
          this.score.fifths = following.keyChange
          this.score.tonic = KEY_BY_FIFTHS[following.keyChange] || 'C'
        }
        if (following.tempoBpm) this.score.bpm = following.tempoBpm
      }
      following.timeChange = null
      following.keyChange = null
    }
    return {
      label: '删除小节',
      execute: () => {
        carryHeader()
        element.remove()
        part.measures.splice(part.measures.indexOf(measure), 1)
        this.measures.delete(measureId)
        this.elements.delete(measureId)
        for (const note of measure.notes) { this.notes.delete(note.id); this.elements.delete(note.id) }
        this.renumberPart(part)
      },
      undo: () => {
        for (const node of added.splice(0)) node.remove()
        if (following && original) {
          Object.assign(following, original)
          if (part === this.score.parts[0]) Object.assign(this.score, global)
        }
        parent?.insertBefore(element, next)
        part.measures.splice(index, 0, measure)
        this.measures.set(measureId, measure)
        this.elements.set(measureId, element)
        measure.notes.forEach((note, noteIndex) => {
          this.notes.set(note.id, note)
          const noteEl = noteElements[noteIndex]
          if (noteEl) this.elements.set(note.id, noteEl)
        })
        this.renumberPart(part)
      },
    }
  }

  updateGrace(id: string, index: number, patch: Partial<GraceNote>): Command {
    return this.noteCommand('修改倚音', id, note => {
      const grace = note.grace[index]
      if (grace) Object.assign(grace, patch)
    })
  }

  setNoteKind(id: string, kind: EditorNote['kind']): Command {
    return this.noteCommand('切换节奏音符', id, note => { note.kind = kind })
  }

  // ---------- 和弦 / 吉他 / 谱头（B82–B93、B30–B42、B16/B58） ----------
  setGuitar(patch: Partial<EditorScore['guitar']>): Command {
    const before = { ...this.score.guitar, tuning: [...this.score.guitar.tuning] }
    return {
      label: '修改六线谱设置',
      execute: () => { this.score.guitar = { ...this.score.guitar, ...patch }; this.saveStyle() },
      undo: () => { this.score.guitar = before; this.saveStyle() },
    }
  }

  /**

   * 弦数变化后原来的 5/6 弦音符会落到谱表外，所以按新定弦把弦品重算一遍，
   * 而不是只改线数让旧数字挂在半空。
   * 另外把还是默认名字的曲谱标题与声部名一起换掉：尤克里里和贝斯都是 4 线，
   * 只换线数的话两者互换在谱面上几乎看不出区别。
   * 用户自己起过的标题/声部名不在默认名单里，不动。
   */
  setInstrument(instrument: InstrumentKind): Command {
    const preset = INSTRUMENTS[instrument]
    const beforeGuitar = { ...this.score.guitar, tuning: [...this.score.guitar.tuning] }
    const beforeTitle = this.score.title
    const beforeNames = this.score.parts
      .filter(part => part.notation === 'tab')
      .map(part => ({ part, name: part.name }))
    const beforeNotes = this.measuresList().flatMap(measure => measure.notes.map(note => ({
      note, string: note.string, fret: note.fret, strokeSpan: note.strokeSpan ? { ...note.strokeSpan } : null,
    })))
    const apply = () => {


      this.score.guitar = { ...this.score.guitar, instrument, tuning: [...preset.tuning], chordBoxEveryBeat: instrument !== 'bass' }
      const strings = this.score.guitar.tuning.length
      for (const { note } of beforeNotes) {
        if (note.kind === 'rest') continue
        const position = guitarPosition(this.midiOf(note), this.score.guitar.tuning)
        note.string = position.string
        note.fret = position.fret
        // 扫弦的弦区也要收进新谱种：6 弦谱的 6→1 扫弦切到 4 弦后不夹紧，箭头会画到谱表外面。
        if (note.strokeSpan) {
          note.strokeSpan = {
            from: Math.max(1, Math.min(strings, note.strokeSpan.from)),
            to: Math.max(1, Math.min(strings, note.strokeSpan.to)),
          }
        }
        // 只改内存不够：toXML 直接序列化 XML DOM，弦品必须写回 <technical>，
        // 否则保存/刷新后数字回到旧谱种的弦位（实测切 6 弦后 A4 又变成 1 弦 0 品）。
        const el = this.elements.get(note.id)
        if (el) this.writeNote(note, el)
      }
      this.renameToInstrument(instrument)
      this.saveStyle()
    }
    return {
      label: `切换谱种为${preset.scoreType}`,
      execute: apply,
      undo: () => {
        this.score.guitar = beforeGuitar
        this.score.title = beforeTitle
        for (const entry of beforeNames) {
          entry.part.name = entry.name
          const scorePart = Array.from(this.doc.getElementsByTagName('score-part'))
            .find(sp => sp.getAttribute('id') === entry.part.id)
          const nameEl = scorePart?.getElementsByTagName('part-name')[0]
          if (nameEl) nameEl.textContent = entry.name
        }
        for (const entry of beforeNotes) {
          entry.note.string = entry.string
          entry.note.fret = entry.fret
          entry.note.strokeSpan = entry.strokeSpan
          const el = this.elements.get(entry.note.id)
          if (el) this.writeNote(entry.note, el)
        }
        this.saveStyle()
      },
    }
  }

  /**

   * 只在名字还是「新建时的默认值」时才改，用户改过的名字保留。
   */
  private renameToInstrument(instrument: InstrumentKind) {
    const hasMelody = this.score.parts.some(part => part.melodyKind !== 'normal')
    const title = instrument === 'guitar'
      ? (hasMelody ? '吉他弹唱谱' : '吉他指弹谱')
      : INSTRUMENTS[instrument].scoreType
    const partName = instrument === 'guitar' ? (hasMelody ? '吉他弹唱' : '吉他') : INSTRUMENTS[instrument].label
    const autoTitles = ['吉他指弹谱', '吉他弹唱谱', '尤克里里谱', '贝斯谱', '五线谱', '简谱', '未命名乐谱', '']
    const autoParts = ['吉他', '吉他弹唱', '尤克里里', '贝斯']
    if (autoTitles.includes(this.score.title)) this.score.title = title
    for (const part of this.score.parts) {
      if (part.notation !== 'tab' || !autoParts.includes(part.name)) continue
      part.name = partName
      const scorePart = Array.from(this.doc.getElementsByTagName('score-part'))
        .find(sp => sp.getAttribute('id') === part.id)
      const nameEl = scorePart?.getElementsByTagName('part-name')[0]
      if (nameEl) nameEl.textContent = partName
    }
  }

  setChordBox(patch: Partial<EditorScore['chordBox']>): Command {
    const before = { ...this.score.chordBox }
    return {
      label: '修改和弦框样式',
      execute: () => { this.score.chordBox = { ...this.score.chordBox, ...patch }; this.saveStyle() },
      undo: () => { this.score.chordBox = before; this.saveStyle() },
    }
  }

  setHeaderDisplay(patch: Partial<EditorScore['headerDisplay']>): Command {
    const before = { ...this.score.headerDisplay }
    return {
      label: '修改谱头显示',
      execute: () => { this.score.headerDisplay = { ...this.score.headerDisplay, ...patch }; this.saveStyle() },
      undo: () => { this.score.headerDisplay = before; this.saveStyle() },
    }
  }

  setScoreType(type: string): Command {
    const before = this.score.scoreType
    return {
      label: '整谱类型转换',
      execute: () => { this.score.scoreType = type; this.saveStyle() },
      undo: () => { this.score.scoreType = before; this.saveStyle() },
    }
  }

  /** 整谱文档替换：用于整谱类型转换（一次切换声部谱式/音符弦品/结构，整体可撤销） */
  private replaceDocumentXml(xml: string) {
    const parsed = new DOMParser().parseFromString(xml, 'application/xml')
    const imported = this.doc.importNode(parsed.documentElement, true)
    this.doc.replaceChild(imported, this.doc.documentElement!)
    const model = ScoreDocument.fromDocument(this.doc)
    // 连同谱级字段一起同步（scoreType / chordDisplay / guitar / style 等）；
    // 原来 syncFrom 只同步声部与小节，整谱转换改过的谱级字段会丢。
    Object.assign(this.score, model.score)
    this.syncFrom(model)
  }

  /**

   * 支持目标：jianpu / functional / chord / guitar-finger / guitar-song。
   * 在独立副本上顺序执行转换命令后一次性替换，整条命令可撤销。
   */
  convertScoreType(target: 'jianpu' | 'functional' | 'chord' | 'guitar-finger' | 'guitar-song'): Command {
    const beforeXml = this.toXML()
    const scratch = ScoreDocument.fromXML(beforeXml)
    const main = scratch.score.parts.find(part => part.melodyKind === 'normal') || scratch.score.parts[0]
    if (!main) throw new Error('没有可转换的声部')
    const isTabTarget = target === 'guitar-finger' || target === 'guitar-song'
    if (!isTabTarget) {
      // 去掉拓展/自由旋律层（吉他弹唱 → 简谱/功能简谱/和弦谱）
      for (const part of [...scratch.score.parts]) {
        if (part.melodyKind !== 'normal' || part.splitParent) scratch.removePart(part.id).execute()
      }
      for (const part of scratch.score.parts) {
        if (part.notation === 'tab' && part.melodyKind === 'normal') {
          // 六线谱 → 简谱/功能简谱/和弦谱：音高以弦品为准反算回来
          const tuning = scratch.score.guitar.tuning
          for (const measure of part.measures) {
            for (const note of measure.notes) {
              if (note.kind !== 'note' || note.string == null || note.fret == null) continue
              const stringIndex = tuning.length - note.string
              const base = tuning[Math.max(0, Math.min(tuning.length - 1, stringIndex))] ?? 40
              const pitch = scratch.pitchFromMidi(base + note.fret)
              scratch.noteCommand('整谱类型转换', note.id, item => {
                item.step = pitch.step
                item.alter = pitch.alter
                item.octave = pitch.octave
                item.accidentalDisplay = accidentalDisplayOf(pitch.step, pitch.alter, scratch.score.fifths)
                item.kind = 'note'
                item.string = null
                item.fret = null
                item.fingering = null
                item.stroke = null
                item.strokeSpan = null
              }).execute()
            }
          }
        }
        if (part.notation !== 'jianpu') scratch.setPartNotation(part.id, 'jianpu').execute()
      }
      scratch.setGuitar({ compare: 'none' }).execute()
      scratch.setScoreType(target === 'functional' ? 'functional' : target === 'chord' ? 'chord' : 'jianpu').execute()
      // 和弦谱有音名（版式1）/级数（版式2）两种写法：转到和弦谱时沿用当前写法，
      // 只有转回功能简谱（级数）/简谱（音名）时才按目标谱种切换。
      if (target !== 'chord') {
        const display = target === 'functional' ? 'degree' : 'named'
        scratch.setScoreInfo({ chordDisplay: display }).execute()
      }
    } else {
      // 目标为六线谱：所有常规声部改 tab，并按实际音高落弦品
      for (const part of scratch.score.parts) {
        if (part.melodyKind !== 'normal') continue
        if (part.notation !== 'tab') scratch.setPartNotation(part.id, 'tab').execute()
        const tuning = scratch.score.guitar.tuning
        for (const measure of part.measures) {
          for (const note of measure.notes) {
            if (note.kind !== 'note') continue
            const position = guitarPosition(scratch.midiOf(note), tuning)
            scratch.setFret(note.id, position.string, position.fret).execute()
          }
        }
      }
      if (target === 'guitar-song') {
        const hasExtension = scratch.score.parts.some(part => part.melodyKind === 'extension' && part.extensionParent === main.id)
        if (!hasExtension) scratch.addMelodyPart('extension', main.id, '旋律', true).execute()
        scratch.setScoreType('guitar-song').execute()
        scratch.setGuitar({ compare: 'none', chordBoxEveryBeat: true }).execute()
      } else {
        for (const part of [...scratch.score.parts]) {
          if (part.melodyKind !== 'normal') scratch.removePart(part.id).execute()
        }
        scratch.setScoreType('guitar-finger').execute()
        scratch.setGuitar({ compare: 'none', chordBoxEveryBeat: false }).execute()
      }
    }
    const afterXml = scratch.toXML()
    return {
      label: '整谱类型转换',
      execute: () => this.replaceDocumentXml(afterXml),
      undo: () => this.replaceDocumentXml(beforeXml),
    }
  }

  transposeScore(semitones: number): Command {
    const notes = this.allNotes().filter(note => note.kind === 'note')
    const commands = notes.map(note => this.noteCommand('整谱移调', note.id, target => {
      const next = this.midiOf(target) + semitones
      const shifted = this.pitchFromMidi(next)
      target.step = shifted.step
      target.alter = shifted.alter
      target.octave = shifted.octave
      // 叠音 / 倚音跟着主音一起移，否则八度变化后叠音还留在原音高。
      target.chord = target.chord.map(tone => ({ ...tone, ...this.pitchFromMidi(this.pitchMidiOf(tone) + semitones) }))
      target.grace = target.grace.map(grace => ({ ...grace, ...this.pitchFromMidi(this.pitchMidiOf(grace) + semitones) }))
      // 六线谱存了弦/品：只改音名不改弦品的话，六线谱上的品位数字不会动（弹唱谱实测 +1 八度只变简谱点）。
      if (target.string != null && target.fret != null) {
        const position = guitarPosition(next, this.score.guitar.tuning)
        target.string = position.string
        target.fret = position.fret
      }
    }))
    return this.batch('整谱移调', commands)
  }

  setNoteUncertain(id: string, uncertain: boolean): Command {
    return this.noteCommand(uncertain ? '标记可疑音符' : '取消可疑标记', id, note => {
      note.uncertain = uncertain
    })
  }

  markUncertainAll(uncertain: boolean): Command {
    const commands = this.allNotes()
      .filter(note => note.kind === 'note' && !!note.uncertain !== uncertain)
      .map(note => this.setNoteUncertain(note.id, uncertain))
    return this.batch(uncertain ? '全部标黄' : '清除全部标黄', commands)
  }

  // 后处理量化：Klangio 不提供量化强度参数，这里按网格吸附已有音符时值。
  // strength=0 不改动，strength=1 完全吸附到网格。
  quantizeScore(gridBeats: number, strength: number): Command {
    const grid = [0.25, 0.5, 1].includes(gridBeats) ? gridBeats : 0.5
    const amount = Math.max(0, Math.min(1, strength || 0))
    if (amount === 0) return { label: '后处理量化', execute: () => {}, undo: () => {} }
    const commands = this.allNotes().map(note => {
      const current = durationBeats(note)
      const snapped = Math.max(grid, Math.round(current / grid) * grid)
      const blended = current + (snapped - current) * amount
      const next = bestNoteDuration(blended)
      if (next.type === note.type && next.dots === note.dots) return null
      return this.noteCommand('后处理量化', note.id, target => {
        target.type = next.type
        target.dots = next.dots
        target.duration = Math.round(target.divisions * heldBeats(target))
      })
    }).filter((command): command is Command => !!command)
    return this.batch('后处理量化', commands)
  }

  setPartLocalHidden(partId: string, measureNumbers: number[]): Command {
    return this.partCommand('局部隐藏声部', partId, part => {
      part.localHiddenMeasures = measureNumbers
    })
  }

  setPartCompareNotation(partId: string, compare: NotationType | null): Command {
    return this.partCommand('修改对照谱', partId, part => { part.compareNotation = compare })
  }

  setPartCompareOctave(partId: string, octave: -1 | 0 | 1): Command {
    return this.partCommand('修改对照谱八度', partId, part => { part.compareOctave = octave })
  }

  setExtensionParent(partId: string, parentId: string, position: 'above' | 'below' = 'above'): Command {
    return this.partCommand('设置拓展旋律归属', partId, part => {
      part.melodyKind = parentId ? 'extension' : 'normal'
      part.extensionParent = parentId
      part.freePosition = { x: part.freePosition.x, y: position === 'above' ? 20 : 120 }
    })
  }

  setFreeMelody(partId: string, x: number, y: number): Command {
    return this.partCommand('设置自由旋律位置', partId, part => {
      part.melodyKind = 'free'
      part.freePosition = { x, y }
      if (!part.freeStyle) part.freeStyle = { fontSize: 22, color: '#4f46e5' }
    })
  }

  // P5：自由旋律样式（字号 / 颜色）
  setFreeMelodyStyle(partId: string, patch: Partial<{ fontSize: number; color: string }>): Command {
    return this.partCommand('修改自由旋律样式', partId, part => {
      const base = part.freeStyle || { fontSize: 22, color: '#4f46e5' }
      const nextSize = patch.fontSize ?? base.fontSize
      part.freeStyle = {
        fontSize: Math.max(10, Math.min(64, Math.round(Number.isFinite(nextSize) ? nextSize : 22))),
        color: patch.color ?? base.color,
      }
    })
  }

  private splitChildrenOf(parentId: string, range?: { start: number; end: number }): EditorPart[] {
    return this.score.parts.filter(part => part.splitParent === parentId
      && (!range || (part.splitRange && part.splitRange.start === range.start && part.splitRange.end === range.end)))
  }

  // P5：拆分声部——在主声部指定小节范围内，紧贴其下方新增一个可独立录入的空白声部。
  addSplitVoice(parentId: string, start: number, end: number, name = '拆分声部'): Command {
    const parent = this.parts.get(parentId)
    if (!parent) throw new Error(`主声部 ${parentId} 不存在`)
    const lo = Math.max(0, Math.min(start, end))
    const hi = Math.max(0, Math.max(start, end))
    const siblings = this.splitChildrenOf(parentId, { start: lo, end: hi })
    const order = siblings.length
    // rebuild() 后 sequence 会回到解析值，同毫秒内连续拆分两次会撞出相同的 partId，这里碰撞时继续递增。
    let partId = `S${Date.now().toString(36)}${++this.sequence}`
    while (this.parts.has(partId) || this.score.parts.some(part => part.id === partId)) {
      partId = `S${Date.now().toString(36)}${++this.sequence}`
    }
    const beforeXml = new XMLSerializer().serializeToString(this.doc)
    const rebuild = (xml: string) => {
      const parsed = new DOMParser().parseFromString(xml, 'application/xml')
      const imported = this.doc.importNode(parsed.documentElement, true)
      this.doc.replaceChild(imported, this.doc.documentElement!)
      const model = ScoreDocument.fromDocument(this.doc)
      this.syncFrom(model)
    }
    return {
      label: '拆分声部',
      resultId: partId,
      execute: () => {
        const partList = this.doc.getElementsByTagName('part-list')[0]
        const parentPartEl = Array.from(this.doc.getElementsByTagName('part')).find(el => el.getAttribute('id') === parentId)
        const parentScorePart = Array.from(this.doc.getElementsByTagName('score-part')).find(el => el.getAttribute('id') === parentId)
        if (!partList || !parentPartEl || !parentScorePart) throw new Error(`主声部 ${parentId} 不存在`)
        const nextPart = parentPartEl.cloneNode(true) as Element
        nextPart.setAttribute('id', partId)
        Array.from(nextPart.getElementsByTagName('measure')).forEach(measureEl => {
          Array.from(measureEl.children).forEach(child => {
            if (child.tagName.toLowerCase() !== 'attributes') child.remove()
          })
        })
        const nextScorePart = parentScorePart.cloneNode(true) as Element
        nextScorePart.setAttribute('id', partId)
        const nameEl = nextScorePart.getElementsByTagName('part-name')[0]
        if (nameEl) nameEl.textContent = name
        else nextScorePart.appendChild(this.setChildText(nextScorePart, 'part-name', name))
        nextScorePart.setAttribute('data-notation', 'jianpu')
        nextScorePart.setAttribute('data-melody-kind', 'normal')
        nextScorePart.setAttribute('data-visible', 'true')
        nextScorePart.removeAttribute('data-extension-parent')
        nextScorePart.removeAttribute('data-compare')
        nextScorePart.removeAttribute('data-compare-octave')
        nextScorePart.removeAttribute('data-free-position')
        nextScorePart.removeAttribute('data-free-style')
        nextScorePart.setAttribute('data-split-parent', parentId)
        nextScorePart.setAttribute('data-split-range', JSON.stringify({ start: lo, end: hi }))
        nextScorePart.setAttribute('data-split-order', String(order))
        partList.appendChild(nextScorePart)
        let anchorEl = parentPartEl
        for (const sibling of siblings) {
          const el = Array.from(this.doc.getElementsByTagName('part')).find(part => part.getAttribute('id') === sibling.id)
          if (el) anchorEl = el
        }
        anchorEl.parentNode?.insertBefore(nextPart, anchorEl.nextSibling)
        rebuild(new XMLSerializer().serializeToString(this.doc))
      },
      undo: () => rebuild(beforeXml),
    }
  }

  setSplitGroupRange(parentId: string, fromStart: number, fromEnd: number, toStart: number, toEnd: number): Command {
    const children = this.splitChildrenOf(parentId, { start: fromStart, end: fromEnd })
    const lo = Math.max(0, Math.min(toStart, toEnd))
    const hi = Math.max(0, Math.max(toStart, toEnd))
    return this.batch('调整拆分范围', children.map(child => this.partCommand('调整拆分范围', child.id, part => {
      part.splitRange = { start: lo, end: hi }
    })))
  }

  removeSplitGroup(parentId: string, start: number, end: number): Command {
    const ids = this.splitChildrenOf(parentId, { start, end }).map(part => part.id)
    if (!ids.length) return { label: '取消拆分', execute: () => {}, undo: () => {} }
    const beforeXml = new XMLSerializer().serializeToString(this.doc)
    const rebuild = (xml: string) => {
      const parsed = new DOMParser().parseFromString(xml, 'application/xml')
      const imported = this.doc.importNode(parsed.documentElement, true)
      this.doc.replaceChild(imported, this.doc.documentElement!)
      this.syncFrom(ScoreDocument.fromDocument(this.doc))
    }
    return {
      label: '取消拆分',
      execute: () => {
        for (const id of ids) {
          Array.from(this.doc.getElementsByTagName('score-part')).filter(el => el.getAttribute('id') === id).forEach(el => el.remove())
          Array.from(this.doc.getElementsByTagName('part')).filter(el => el.getAttribute('id') === id).forEach(el => el.remove())
        }
        rebuild(new XMLSerializer().serializeToString(this.doc))
      },
      undo: () => rebuild(beforeXml),
    }
  }

  // P5：复制自由旋律（在旁边创建副本，位置右下错开，可撤销）
  duplicateFreeMelody(partId: string): Command {
    const source = this.parts.get(partId)
    if (!source || source.melodyKind !== 'free') throw new Error('请先选择自由旋律')
    const partIdNew = `F${Date.now().toString(36)}${++this.sequence}`
    const beforeXml = new XMLSerializer().serializeToString(this.doc)
    const rebuild = (xml: string) => {
      const parsed = new DOMParser().parseFromString(xml, 'application/xml')
      const imported = this.doc.importNode(parsed.documentElement, true)
      this.doc.replaceChild(imported, this.doc.documentElement!)
      this.syncFrom(ScoreDocument.fromDocument(this.doc))
    }
    return {
      label: '复制自由旋律',
      resultId: partIdNew,
      execute: () => {
        const partList = this.doc.getElementsByTagName('part-list')[0]
        const sourcePartEl = Array.from(this.doc.getElementsByTagName('part')).find(el => el.getAttribute('id') === partId)
        const sourceScorePart = Array.from(this.doc.getElementsByTagName('score-part')).find(el => el.getAttribute('id') === partId)
        if (!partList || !sourcePartEl || !sourceScorePart) throw new Error('自由旋律不存在')
        const nextPart = sourcePartEl.cloneNode(true) as Element
        nextPart.setAttribute('id', partIdNew)
        const nextScorePart = sourceScorePart.cloneNode(true) as Element
        nextScorePart.setAttribute('id', partIdNew)
        const nameEl = nextScorePart.getElementsByTagName('part-name')[0]
        if (nameEl) nameEl.textContent = source.name
        nextScorePart.setAttribute('data-melody-kind', 'free')
        nextScorePart.setAttribute('data-notation', 'jianpu')
        nextScorePart.removeAttribute('data-extension-parent')
        nextScorePart.removeAttribute('data-split-parent')
        nextScorePart.removeAttribute('data-split-range')
        nextScorePart.removeAttribute('data-split-order')
        nextScorePart.setAttribute('data-free-position', JSON.stringify({ x: source.freePosition.x + 28, y: source.freePosition.y + 34 }))
        nextScorePart.setAttribute('data-free-style', JSON.stringify(source.freeStyle || { fontSize: 22, color: '#4f46e5' }))
        partList.appendChild(nextScorePart)
        sourcePartEl.parentNode?.insertBefore(nextPart, sourcePartEl.nextSibling)
        rebuild(new XMLSerializer().serializeToString(this.doc))
      },
      undo: () => rebuild(beforeXml),
    }
  }

  // B21：拓展旋律转五线谱层：按音高组织到第 2/3/4 层，并保留原声部名。
  convertExtensionToLayer(partId: string, voice: 2 | 3 | 4): Command {
    const part = this.parts.get(partId)
    if (!part) throw new Error(`声部 ${partId} 不存在`)
    const commands: Command[] = [
      this.partCommand('拓展旋律转层', partId, target => {
        target.notation = 'staff'
        target.melodyKind = 'normal'
        target.extensionParent = ''
      }),
      ...part.measures.flatMap(measure => measure.notes.map(note => this.setVoice(note.id, voice))),
    ]
    return this.batch('拓展旋律转五线谱层', commands)
  }

  setPartBracket(partId: string, bracket: EditorPart['bracket']): Command {
    return this.partCommand('修改连谱号', partId, part => { part.bracket = bracket })
  }

  setPartOrder(partId: string, order: number): Command {
    return this.partCommand('修改声部排序', partId, part => { part.order = order })
  }

  setPartShowName(partId: string, show: boolean): Command {
    return this.partCommand('切换声部名显示', partId, part => { part.showName = show })
  }

  setMelodyKind(partId: string, kind: EditorPart['melodyKind']): Command {
    return this.partCommand('修改旋律类型', partId, part => {
      part.melodyKind = kind
      if (kind === 'free' && !part.freeStyle) part.freeStyle = { fontSize: 22, color: '#4f46e5' }
    })
  }

  setPartSubgroup(partId: string, subgroup: string): Command {
    return this.partCommand('修改子分组', partId, part => { part.subgroup = subgroup })
  }

  getNote(id: string): EditorNote | undefined { return this.notes.get(id) }
  getElement(id: string): Element | undefined { return this.elements.get(id) }
  allNotes(): EditorNote[] {
    // 按谱面实际顺序返回（声部→小节→音符），而非 Map 插入顺序。
    // 插到小节中间/开头的音符必须排在正确位置，否则往返校验与歌词匹配错乱。
    return this.score.parts.filter(p => p.visible).flatMap(part =>
      part.measures.flatMap(measure => measure.notes.map(n => this.notes.get(n.id) || n)))
  }
  measuresList(): EditorMeasure[] { return this.score.parts.flatMap(part => part.measures) }
  noteMeasure(noteId: string): EditorMeasure | undefined {
    return this.measuresList().find(measure => measure.notes.some(n => n.id === noteId))
  }

  validate(): ValidationIssue[] {
    const issues: ValidationIssue[] = []
    for (const measure of this.measuresList()) {
      const meter = measure.timeChange || { beats: this.score.beats, beatType: this.score.beatType }
      const expected = meter.beats * (4 / meter.beatType)
      // 增时线（延音）每根多占一拍，与排版 noteRatioOf 的预留宽保持一致，
      // 否则加了延音的小节会被误判成「拍数刚好」。
      // 多声部：每个声部各有一条节奏线，按最满的那一层判拍（两声部各 4 拍不应算成 8 拍）。
      const beatsByVoice = new Map<number, number>()
      for (const note of measure.notes) {
        const voice = note.voice || 1
        // 三连音等连音按 normal/actual 折算实际占拍
        beatsByVoice.set(voice, (beatsByVoice.get(voice) || 0) + heldBeats(note))
      }
      const beats = Array.from(beatsByVoice.values()).reduce((max, value) => Math.max(max, value), 0)
      if (Math.abs(beats - expected) > 0.001) {
        issues.push({
          measureId: measure.id,
          measureNumber: measure.number,
          beats,
          expectedBeats: expected,
          message: `第 ${measure.number} 小节有 ${beats} 拍，应为 ${expected} 拍`,
        })
      }
    }
    return issues
  }

  midiOf(note: EditorNote): number {
    if (note.kind === 'rest') return 0
    return this.pitchMidiOf(note)
  }

  /** 只按 step/alter/octave 算 MIDI：倚音这种不带 kind 的音高片段也走这里 */
  pitchMidiOf(pitch: { step: string; alter: number; octave: number }): number {
    return STEP_SEMI[pitch.step] + pitch.alter + (pitch.octave + 1) * 12
  }

  octaveShiftSemitones(shift: EditorNote['octaveShift']): number {
    if (!shift) return 0
    return shift.type === 'up' ? -12 : 12
  }

  /** 实际发声的音高：记谱写低了，播放时再由八度线补回来，声高不变 */
  soundingMidiOf(note: EditorNote): number {
    if (note.kind === 'rest') return 0
    return this.midiOf(note) - this.octaveShiftSemitones(note.octaveShift)
  }

  /** 按半音搬动一个音的记谱写位置（八度线、整谱移调、倚音共用） */
  shiftPitchBy(note: { step: string; alter: number; octave: number }, semitones: number) {
    if (!semitones) return
    const next = this.pitchMidiOf(note) + semitones
    const names = this.score.fifths >= 0
      ? ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']
      : ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B']
    const pitchClass = ((next % 12) + 12) % 12
    const name = names[pitchClass]
    note.step = name[0]
    note.alter = name.includes('#') ? 1 : name.includes('b') ? -1 : 0
    note.octave = Math.floor(next / 12) - 1
  }

  toJianpuOfTone(tone: ChordTone, tonic?: string): JianpuView {
    return this.toJianpu({
      id: '', kind: 'note', ...tone, accidentalDisplay: '', neighborTones: null, connections: [],
      duration: 0, divisions: this.score.divisions, type: 'quarter', dots: 0,
      lyric: '', chord: [], tuplet: null, grace: [], ornaments: [], chordSymbol: '', chordMark: null, lyricLines: [],
      stem: null, beam: null, voice: 1, octaveShift: null,
      string: null, fret: null, fingering: null, stroke: null, strokeSpan: null, extraLines: 0, repeatSource: -1, chordPlaceholder: false, chordHolder: false,
    }, tonic)
  }

  toJianpu(note: EditorNote, tonic?: string): JianpuView {
    const keyName = tonic || this.score.tonic
    const tonicStep = keyName[0]
    const diatonic = (STEP_DIATONIC[note.step] - STEP_DIATONIC[tonicStep] + 7) % 7
    const degree = diatonic + 1
    const tonicAlter = keyName.includes('#') ? 1 : keyName.includes('b') ? -1 : 0
    const tonicMidi = STEP_SEMI[tonicStep] + tonicAlter + 60
    const diff = this.midiOf(note) - (tonicMidi + SCALE_DEGREES[diatonic])
    const octaveDot = Math.round(diff / 12)
    const remainder = diff - octaveDot * 12
    return { degree, octaveDot, accidental: remainder > 0 ? '#' : remainder < 0 ? 'b' : '' }
  }

  private setChildText(parent: Element, tag: string, value: string): Element {
    let child = parent.getElementsByTagName(tag)[0]
    if (!child) {
      child = this.doc.createElement(tag)
      parent.appendChild(child)
    }
    child.textContent = value
    return child
  }

  private writeNote(note: EditorNote, el: Element) {
    // 只改已知的四个部位（pitch/rest、duration、type、dot、lyric），
    // 不碰 notations/accidental/tie 等未知子元素，保证装饰音等语义不丢。
    if (note.kind === 'rhythm') el.setAttribute('data-note-kind', 'rhythm')
    else el.removeAttribute('data-note-kind')
    const pitch = el.getElementsByTagName('pitch')[0]
    const rest = el.getElementsByTagName('rest')[0]
    if (note.kind !== 'rest') {
      rest?.remove()
      const target = pitch || (() => {
        const created = this.doc.createElement('pitch')
        el.insertBefore(created, el.getElementsByTagName('duration')[0] || null)
        return created
      })()
      const step = this.setChildText(target, 'step', note.step)
      const alter = this.setChildText(target, 'alter', String(note.alter))
      const octave = this.setChildText(target, 'octave', String(note.octave))
      target.appendChild(step); target.appendChild(alter); target.appendChild(octave)
      Array.from(el.getElementsByTagName('accidental')).forEach(node => node.remove())
      const accXml = accidentalXml(note.accidentalDisplay || '')
      if (accXml) {
        const accidental = this.doc.createElement('accidental')
        accidental.textContent = accXml
        target.appendChild(accidental)
      }
    } else {
      pitch?.remove()
      if (!rest) el.insertBefore(this.doc.createElement('rest'), el.getElementsByTagName('duration')[0] || null)
    }

    note.duration = note.divisions * heldBeats(note)
    this.setChildText(el, 'duration', String(note.duration))
    let type = el.getElementsByTagName('type')[0]
    if (!type) {
      type = this.doc.createElement('type')
      el.insertBefore(type, el.getElementsByTagName('dot')[0] || null)
    }
    type.textContent = note.type
    Array.from(el.getElementsByTagName('dot')).forEach(dot => dot.remove())
    let anchor: Element = type
    for (let i = 0; i < note.dots; i++) {
      const dot = this.doc.createElement('dot')
      el.insertBefore(dot, anchor.nextSibling)
      anchor = dot
    }

    // 多行歌词
    Array.from(el.getElementsByTagName('lyric')).forEach(node => node.remove())
    note.lyricLines.forEach((text, index) => {
      const lyric = this.doc.createElement('lyric')
      lyric.setAttribute('number', String(index + 1))
      lyric.appendChild(this.setChildText(lyric, 'syllabic', 'single'))
      lyric.appendChild(this.setChildText(lyric, 'text', text))
      el.appendChild(lyric)
    })

    // 多连音（如 3 代 2）
    Array.from(el.getElementsByTagName('time-modification')).forEach(node => node.remove())
    if (note.tuplet) {
      const mod = this.doc.createElement('time-modification')
      mod.appendChild(this.setChildText(mod, 'actual-notes', String(note.tuplet.actual)))
      mod.appendChild(this.setChildText(mod, 'normal-notes', String(note.tuplet.normal)))
      const num = this.doc.createElement('normal-type')
      num.textContent = note.type
      mod.appendChild(num)
      el.insertBefore(mod, el.getElementsByTagName('type')[0] || null)
    }

    // 演奏记号 + 连线（保留 notations 下未知子元素）
    const priorMarks = Array.from(el.querySelectorAll(markSelector))
    Array.from(el.getElementsByTagName('notations')).forEach(node => {
      Array.from(node.children).forEach(child => {
        if (['ornaments', 'articulations', 'tied', 'slur', 'fermata', 'arpeggiate'].includes(child.tagName.toLowerCase())) child.remove()
      })
    })
    let notationsEl = el.getElementsByTagName('notations')[0]
    if (note.ornaments.length > 0 || note.connections.length > 0) {
      if (!notationsEl) { notationsEl = this.doc.createElement('notations'); el.appendChild(notationsEl) }
      if (note.ornaments.length > 0) {
        let group: Element | undefined
        for (const name of note.ornaments) {
          const tag = markTag(name)
          const i = priorMarks.findIndex(child => child.tagName === tag)
          const child = i < 0 ? this.doc.createElement(tag) : priorMarks.splice(i, 1)[0]
          const container = child.parentElement?.tagName === 'articulations' ? 'articulations' : markContainer(tag)
          if (container === 'notations') group = notationsEl
          else if (!group || group.tagName !== container) {
            group = this.doc.createElement(container)
            notationsEl.appendChild(group)
          }
          for (const key of ['data-size', 'data-color', 'data-steps']) child.removeAttribute(key)
          if (note.hairpinSteps && (name === 'dy11' || name === 'dy12')) child.setAttribute('data-steps', String(note.hairpinSteps))
          const style = note.ornamentStyles?.[name]
          if (style?.size && style.size !== 1) child.setAttribute('data-size', String(style.size))
          if (style?.color) child.setAttribute('data-color', style.color)
          group.appendChild(child)
        }
      }
      for (const conn of note.connections) {
        const node = this.doc.createElement(conn.type === 'tie' ? 'tied' : 'slur')
        node.setAttribute('type', conn.role)
        node.setAttribute('number', String(conn.number))
        notationsEl.appendChild(node)
      }
    }

    // 五线谱：符干 / 符杠 / 声部层 / 八度线
    Array.from(el.getElementsByTagName('stem')).forEach(node => node.remove())
    if (note.stem) el.appendChild(this.setChildText(el, 'stem', note.stem))
    Array.from(el.getElementsByTagName('beam')).forEach(node => node.remove())
    if (note.beam) {
      const beam = this.doc.createElement('beam')
      beam.setAttribute('number', String(note.beam.number))
      beam.textContent = note.beam.type
      el.appendChild(beam)
    }
    Array.from(el.getElementsByTagName('voice')).forEach(node => node.remove())
    this.setChildText(el, 'voice', String(note.voice))
    Array.from(el.getElementsByTagName('octave-shift')).forEach(node => node.remove())
    if (note.octaveShift) {
      const shift = this.doc.createElement('octave-shift')
      shift.setAttribute('type', note.octaveShift.type)
      shift.setAttribute('size', String(note.octaveShift.size))
      el.appendChild(shift)
    }

    // 六线谱：弦号/品位/指法（notations > technical）与拨弦方向（arrow）
    // 只摘掉 technical / arrow 两个子节点：原来整块删 <notations>，会把同一节点里的 ornaments 一起删掉，
    // 结果六线谱上挂的记号刷新后就没了。
    Array.from(el.getElementsByTagName('notations')).forEach(node => {
      Array.from(node.children).forEach(child => {
        const tag = child.tagName.toLowerCase()
        if (tag === 'technical' || tag === 'arrow') child.remove()
      })
    })
    if (note.lyricCue) el.setAttribute('data-lyric-cue', note.lyricCue)
    else el.removeAttribute('data-lyric-cue')
    if (note.fretVisible) el.setAttribute('data-fret-visible', 'true')
    else el.removeAttribute('data-fret-visible')
    if (note.string !== null || note.fret !== null || note.fingering !== null || note.stroke) {
      let notations = el.getElementsByTagName('notations')[0]
      if (!notations) { notations = this.doc.createElement('notations'); el.appendChild(notations) }
      if (note.string !== null || note.fret !== null || note.fingering !== null) {
        const technical = this.doc.createElement('technical')
        if (note.string !== null) technical.appendChild(this.setChildText(technical, 'string', String(note.string)))
        if (note.fret !== null) technical.appendChild(this.setChildText(technical, 'fret', String(note.fret)))
        if (note.fingering !== null) technical.appendChild(this.setChildText(technical, 'fingering', String(note.fingering)))
        notations.appendChild(technical)
      }
      if (note.stroke) {
        const arrow = this.doc.createElement('arrow')
        arrow.setAttribute('direction', note.stroke)
        if (note.strokeSpan) {
          arrow.setAttribute('data-span-from', String(note.strokeSpan.from))
          arrow.setAttribute('data-span-to', String(note.strokeSpan.to))
        }
        notations.appendChild(arrow)
      }
    }

    // 多音（chord）：只清掉紧随本音符的旧 chord <note>，不能删同小节其他音符的多音。
    const isNoteNode = (node: ChildNode | null): node is Element =>
      !!node && node.nodeType === 1 && (node as Element).tagName.toLowerCase() === 'note'
    const isAfterGrace = (node: Element) => {
      const grace = node.getElementsByTagName('grace')[0]
      return !!grace && grace.getAttribute('slash') === 'yes'
    }
    const isBeforeGrace = (node: Element) => {
      const grace = node.getElementsByTagName('grace')[0]
      return !!grace && grace.getAttribute('slash') !== 'yes'
    }
    let nextNode = el.nextSibling
    while (isNoteNode(nextNode) && nextNode.getElementsByTagName('chord').length > 0) {
      const following = nextNode.nextSibling
      nextNode.remove()
      nextNode = following
    }
    // 逐颗按 note.chord 的顺序往后接：原来每次插到 el.nextSibling 之前会把叠音顺序倒过来，
    // 导出再重开后三音叠写（如「3/1/6」）上下位置会翻转。
    let chordAfter: ChildNode = el
    for (const tone of note.chord) {
      const chordEl = this.doc.createElement('note')
      chordEl.appendChild(this.doc.createElement('chord'))
      const p = this.doc.createElement('pitch')
      p.appendChild(this.setChildText(p, 'step', tone.step))
      p.appendChild(this.setChildText(p, 'alter', String(tone.alter)))
      p.appendChild(this.setChildText(p, 'octave', String(tone.octave)))
      chordEl.appendChild(p)
      chordEl.appendChild(this.doc.createElement('duration')).textContent = String(note.divisions * heldBeats(note))
      chordEl.appendChild(this.doc.createElement('type')).textContent = note.type
      if (tone.string != null && tone.fret != null) {
        const technical = chordEl.appendChild(this.doc.createElement('notations')).appendChild(this.doc.createElement('technical'))
        this.setChildText(technical, 'string', String(tone.string))
        this.setChildText(technical, 'fret', String(tone.fret))
      }
      el.parentElement?.insertBefore(chordEl, chordAfter.nextSibling)
      chordAfter = chordEl
    }

    // 倚音：只清掉本音符自己的前置/后置 grace <note>。
    // 前置 grace 紧邻 el 之前且无 slash；后置 grace 紧邻 el 之后且 slash=yes。
    // 直接删同小节所有 grace 会把别的音符的倚音一起抹掉。
    let prevNode = el.previousSibling
    while (isNoteNode(prevNode) && isBeforeGrace(prevNode)) {
      const preceding = prevNode.previousSibling
      prevNode.remove()
      prevNode = preceding
    }
    nextNode = el.nextSibling
    while (isNoteNode(nextNode) && isAfterGrace(nextNode)) {
      const following = nextNode.nextSibling
      nextNode.remove()
      nextNode = following
    }
    for (const grace of note.grace) {
      // 还没定音的空位（pending）只是编辑器里的待办，不能把占位的 C4 当成真倚音写进谱里
      if (grace.pending) continue
      const graceEl = this.doc.createElement('note')
      const graceTag = this.doc.createElement('grace')
      if (grace.position === 'after') graceTag.setAttribute('slash', 'yes')
      graceEl.appendChild(graceTag)
      const p = this.doc.createElement('pitch')
      p.appendChild(this.setChildText(p, 'step', grace.step))
      p.appendChild(this.setChildText(p, 'alter', String(grace.alter)))
      p.appendChild(this.setChildText(p, 'octave', String(grace.octave)))
      graceEl.appendChild(p)
      graceEl.appendChild(this.doc.createElement('duration')).textContent = String(Math.round(note.divisions * (grace.type === '16th' ? 0.25 : grace.type === 'quarter' ? 1 : 0.5)))
      graceEl.appendChild(this.doc.createElement('type')).textContent = grace.type
      if (grace.string) {
        const open = this.score.guitar.tuning.at(-grace.string)
        const fret = this.pitchMidiOf(grace) - (open ?? Infinity)
        if (fret >= 0 && fret <= 24) {
          const tech = graceEl.appendChild(this.doc.createElement('notations')).appendChild(this.doc.createElement('technical'))
          tech.appendChild(this.setChildText(tech, 'string', String(grace.string)))
          tech.appendChild(this.setChildText(tech, 'fret', String(fret)))
        }
      }
      if (grace.position === 'after') el.parentElement?.insertBefore(graceEl, el.nextSibling)
      else el.parentElement?.insertBefore(graceEl, el)
    }

    // 和弦标记（标准 <harmony>；延音/空和弦等非和弦记号仍用 direction + words），插在当前音符前
    // 只清理紧贴本音符的旧和弦节点，不能清同小节其它音符的和弦
    for (let k = 0; k < 2; k++) {
      const prev = el.previousElementSibling
      const prevTag = prev?.tagName.toLowerCase()
      if (prev && (prevTag === 'harmony' || (prevTag === 'direction' && prev.getAttribute('data-chord-symbol') === '1'))) prev.remove()
      else break
    }
    if (note.chordSymbol || note.chordMark) {
      const mark = note.chordMark
      if (mark && mark.root && !mark.mark) {
        // 标准 MusicXML <harmony>：外部软件（MuseScore/Finale 等）能读到根音/品质/低音；
        // 扩展字段（音名/级数写法、节奏型、指法）继续以 data-chord-* 挂在 harmony 上保证无损往返。
        const harmony = this.doc.createElement('harmony')
        harmony.setAttribute('placement', 'above')
        harmony.setAttribute('data-chord-root', mark.root)
        harmony.setAttribute('data-chord-quality', mark.quality)
        harmony.setAttribute('data-chord-bass', mark.bass)
        harmony.setAttribute('data-chord-display', mark.display)
        harmony.setAttribute('data-chord-rhythm', mark.rhythm)
        harmony.setAttribute('data-chord-fingering', mark.fingering)
        const appendPitch = (side: 'root' | 'bass', name: string) => {
          const pitch = parseChordPitch(name, this.score.tonic)
          if (!pitch) return
          const box = this.doc.createElement(side)
          box.appendChild(this.setChildText(box, `${side}-step`, pitch.step))
          if (pitch.alter) box.appendChild(this.setChildText(box, `${side}-alter`, String(pitch.alter)))
          harmony.appendChild(box)
        }
        appendPitch('root', mark.root)
        const kindDef = HARMONY_KIND[mark.quality] || { value: 'other', text: mark.quality }
        const kindEl = this.doc.createElement('kind')
        kindEl.textContent = kindDef.value
        if (kindDef.text) kindEl.setAttribute('text', kindDef.text)
        harmony.appendChild(kindEl)
        if (mark.bass) appendPitch('bass', mark.bass)
        el.parentElement?.insertBefore(harmony, el)
      } else {
        const direction = this.doc.createElement('direction')
        direction.setAttribute('placement', 'above')
        direction.setAttribute('data-chord-symbol', '1')
        const type = this.doc.createElement('direction-type')
        const words = this.doc.createElement('words')
        words.textContent = note.chordSymbol
        if (mark) {
          words.setAttribute('data-chord-root', mark.root)
          words.setAttribute('data-chord-quality', mark.quality)
          words.setAttribute('data-chord-bass', mark.bass)
          words.setAttribute('data-chord-display', mark.display)
          words.setAttribute('data-chord-rhythm', mark.rhythm)
          words.setAttribute('data-chord-fingering', mark.fingering)
          if (mark.mark) words.setAttribute('data-chord-mark', mark.mark)
        }
        type.appendChild(words)
        direction.appendChild(type)
        el.parentElement?.insertBefore(direction, el)
      }
    }
    el.setAttribute('data-extra-lines', String(note.extraLines))
    if (note.repeatSource >= 0) el.setAttribute('data-repeat-source', String(note.repeatSource))
    else el.removeAttribute('data-repeat-source')
    if (note.chordPlaceholder) el.setAttribute('data-chord-placeholder', 'true')
    else el.removeAttribute('data-chord-placeholder')
    if (note.chordHolder) el.setAttribute('data-chord-holder', 'true')
    else el.removeAttribute('data-chord-holder')
    if (note.uncertain) el.setAttribute('data-uncertain', 'true')
    else el.removeAttribute('data-uncertain')
    if (note.neighborTones) {
      el.setAttribute('data-upper-neighbor', note.neighborTones.upper)
      el.setAttribute('data-lower-neighbor', note.neighborTones.lower)
    } else {
      el.removeAttribute('data-upper-neighbor')
      el.removeAttribute('data-lower-neighbor')
    }
  }

  private noteCommand(label: string, id: string, mutate: (note: EditorNote) => void): Command {
    const note = this.notes.get(id)
    const el = this.elements.get(id)
    if (!note || !el) throw new Error(`音符 ${id} 不存在`)
    // 深拷贝：原来 { ...note } 会和 note 共用 lyricLines / ornaments 等数组，
    // 命令一改数组，快照跟着变，撤销等于没撤销（实测删歌词行后 ↶ 只回了行数、字没了）。
    const before = JSON.parse(JSON.stringify(note)) as EditorNote
    const beforeHTML = el.outerHTML
    const isChordMarkerNode = (node: Element | null): node is Element => !!node && (
      node.tagName.toLowerCase() === 'harmony'
      || (node.tagName.toLowerCase() === 'direction' && node.getAttribute('data-chord-symbol') === '1')
    )
    const isGraceNode = (node: Element | null): node is Element => !!node
      && node.tagName.toLowerCase() === 'note' && node.getElementsByTagName('grace').length > 0
    const isAfterGraceNode = (node: Element | null): node is Element => {
      if (!isGraceNode(node)) return false
      return node.getElementsByTagName('grace')[0].getAttribute('slash') === 'yes'
    }
    const isChordToneNode = (node: Element | null): node is Element => !!node
      && node.tagName.toLowerCase() === 'note' && node.getElementsByTagName('chord').length > 0
    // 记下改之前紧贴本音符的和弦标记（兄弟节点，不在 outerHTML 里）：undo 时 writeNote 已经
    // 把它们摘掉了，恢复音符后要把这些标记原样插回去。
    const beforeMarkersHTML: string[] = []
    for (let prev = el.previousElementSibling; isChordMarkerNode(prev); prev = prev.previousElementSibling) {
      beforeMarkersHTML.unshift(prev.outerHTML)
    }
    return {
      label,
      execute: () => {
        mutate(note)
        // 撤销会替换 DOM 节点，必须每次从映射取当前节点，不能用闭包里的旧引用。
        const current = this.elements.get(id)
        if (current) this.writeNote(note, current)
      },
      undo: () => {
        // JSON omits unset optional fields. Clear fields introduced by this command
        // and keep the snapshot immutable across repeated undo/redo cycles.
        for (const key of Object.keys(note)) {
          if (!Object.prototype.hasOwnProperty.call(before, key)) Reflect.deleteProperty(note, key)
        }
        Object.assign(note, JSON.parse(JSON.stringify(before)))
        const parsed = new DOMParser().parseFromString(beforeHTML, 'application/xml').documentElement
        const restored = this.doc.importNode(parsed, true)
        const current = this.elements.get(id)
        const parent = current?.parentElement
        // 只清理紧贴本音符、由 writeNote 插入的兄弟节点，不能把整小节所有 harmony/grace 都删掉
        // （撤销一个音的附点/八度会连带抹掉同小节其它拍的和弦，导出后和弦丢失）。
        let prevNode = current?.previousElementSibling || null
        while (isChordMarkerNode(prevNode) || (isGraceNode(prevNode) && !isAfterGraceNode(prevNode))) {
          const preceding = prevNode.previousElementSibling
          prevNode.remove()
          prevNode = preceding
        }
        let nextNode = current?.nextElementSibling || null
        while (isAfterGraceNode(nextNode) || isChordToneNode(nextNode)) {
          const following = nextNode.nextElementSibling
          nextNode.remove()
          nextNode = following
        }
        current?.replaceWith(restored)
        this.elements.set(id, restored)
        if (parent) {
          for (const html of beforeMarkersHTML) {
            const marker = this.doc.importNode(new DOMParser().parseFromString(html, 'application/xml').documentElement, true)
            parent.insertBefore(marker, restored)
          }
        }
      },
    }
  }

  private pitchFromMidi(midi: number): ChordTone {
    const preferSharp = this.score.fifths >= 0
    const pc = ((midi % 12) + 12) % 12
    const octave = Math.floor(midi / 12) - 1
    const sharp = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']
    const flat = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B']
    const name = (preferSharp ? sharp : flat)[pc]
    return { step: name[0], alter: name.includes('#') ? 1 : name.includes('b') ? -1 : 0, octave }
  }

  private setPitchFromMidi(note: EditorNote, midi: number) {
    const pitch = this.pitchFromMidi(midi)
    Object.assign(note, pitch)
    note.accidentalDisplay = accidentalDisplayOf(pitch.step, pitch.alter, this.score.fifths)
    note.kind = 'note'
  }

  private tonicMidi(): number {
    const alter = this.score.tonic.includes('#') ? 1 : this.score.tonic.includes('b') ? -1 : 0
    return STEP_SEMI[this.score.tonic[0]] + alter + 60
  }

  private midiFromView(view: JianpuView): number {
    const acc = view.accidental === '#' ? 1 : view.accidental === 'b' ? -1 : 0
    return this.tonicMidi() + SCALE_DEGREES[view.degree - 1] + acc + view.octaveDot * 12
  }

  private viewPitch(note: EditorNote, view: JianpuView) {
    this.setPitchFromMidi(note, this.midiFromView(view))
  }

  setDegree(id: string, degree: number): Command {
    return this.noteCommand(`音高改为 ${degree}`, id, note => {
      if (note.kind === 'rest') this.setPitchFromMidi(note, this.tonicMidi())
      this.viewPitch(note, { ...this.toJianpu(note), degree })
    })
  }

  setPitch(id: string, step: string, alter: number, octave: number, position?: { string: number; fret: number } | null): Command {
    return this.noteCommand(`音高改为 ${step}${alter > 0 ? '#' : alter < 0 ? 'b' : ''}${octave}`, id, note => {
      note.kind = 'note'
      note.step = step
      note.alter = alter
      note.octave = octave
      if (position) { note.string = position.string; note.fret = position.fret }
      note.accidentalDisplay = accidentalDisplayOf(step, alter, this.fifthsAt(id))
    })
  }

  private shiftTabPitch(note: EditorNote, delta: number): boolean {
    if (note.string == null || note.fret == null) return false
    const tuning = this.score.guitar.tuning
    const midi = this.midiOf(note) + delta
    const fret = note.fret + delta
    const pos = fret >= 0 && fret <= 24 ? { string: note.string, fret } : guitarPosition(midi, tuning)
    // 优先留在原弦。超出指板时保留原音，避免音高和品位不一致。
    if (tuning[tuning.length - pos.string] + pos.fret !== midi) return true
    const pitch = this.pitchFromMidi(midi)
    Object.assign(note, pitch, pos)
    note.accidentalDisplay = accidentalDisplayOf(pitch.step, pitch.alter, this.score.fifths)
    return true
  }

  changeSemitone(id: string, delta: number): Command {
    return this.noteCommand('升降半音', id, note => {
      if (note.kind === 'rest') return
      if (this.shiftTabPitch(note, delta)) return

      // 不走 MIDI 反推音名，避免 G#/Ab 这类等音异名把 6 改写成 #5。
      const next = Math.max(-2, Math.min(2, note.alter + delta))
      if (next === note.alter) return
      note.alter = next
      note.accidentalDisplay = next === 2 ? '##' : next === 1 ? '#' : next === -1 ? 'b' : next === -2 ? 'bb' : ''
    })
  }

  changeOctaveDot(id: string, delta: number): Command {
    return this.noteCommand('升降八度', id, note => {
      if (note.kind === 'rest') return
      if (this.shiftTabPitch(note, delta * 12)) return
      const view = this.toJianpu(note)

      const next = Math.max(-4, Math.min(4, view.octaveDot + delta))
      if (next === view.octaveDot) return
      this.viewPitch(note, { ...view, octaveDot: next })
    })
  }

  setDuration(id: string, type: NoteType, dots: number): Command {
    return this.noteCommand('修改时值', id, note => {
      note.type = type
      note.dots = dots
      note.duration = Math.round(note.divisions * heldBeats(note))
    })
  }

  toggleRest(id: string): Command {
    return this.noteCommand('切换休止符', id, note => {
      if (note.kind === 'rest') this.setPitchFromMidi(note, this.tonicMidi())
      else { note.kind = 'rest'; note.step = ''; note.alter = 0; note.octave = 4 }
    })
  }

  setLyricCue(id: string, text: string): Command {
    return this.noteCommand('修改演唱提示', id, note => { note.lyricCue = text.trim() || undefined })
  }

  setLyric(id: string, text: string): Command {
    return this.noteCommand('修改歌词', id, note => {
      note.lyric = text
      note.lyricLines[0] = text
    })
  }

  setLyricLine(id: string, line: number, text: string): Command {
    return this.noteCommand('修改歌词行', id, note => {
      while (note.lyricLines.length <= line) note.lyricLines.push('')
      note.lyricLines[line] = text
      note.lyric = note.lyricLines[0] || ''
    })
  }

  // 给某一格输入歌词：按「一格一个词」切开，多出来的往右挤，右边原有歌词整体右移，
  // 谱末（全曲最后一个音符）之后放不下的直接丢掉。工具栏输入框 / 简谱视图输入框都走这里。
  setLyricSpill(id: string, line: number, text: string): Command {
    const notes = this.allNotes()
    const start = notes.findIndex(note => note.id === id)
    if (start < 0) return this.batch('修改歌词', [])
    const tokens = tokenizeLyric(text)
    if (!tokens.length) return this.setLyricLine(id, line, '')
    const read = (note: EditorNote) => (line === 0 ? (note.lyric || '') : (note.lyricLines[line] || ''))
    const before = notes.map(read)
    const merged = [...before.slice(0, start), ...tokens, ...before.slice(start + 1)].slice(0, notes.length)
    return this.batch('修改歌词', merged
      .map((value, index) => (before[index] !== value ? this.setLyricLine(notes[index].id, line, value) : null))
      .filter((command): command is Command => command !== null))
  }

  toggleTuplet(id: string, actual: number, normal: number): Command {
    return this.noteCommand('切换多连音', id, note => {
      note.tuplet = note.tuplet ? null : { actual, normal }
    })
  }

  setHairpin(id: string, name: 'dy11' | 'dy12', steps: number): Command {
    return this.noteCommand('设置渐强渐弱范围', id, note => {
      const old = note.ornaments.find(k => k === 'dy11' || k === 'dy12')
      if (old && old !== name && note.ornamentStyles?.[old]) {
        note.ornamentStyles = { ...note.ornamentStyles, [name]: note.ornamentStyles[old] }
        delete note.ornamentStyles[old]
      }
      note.ornaments = old ? note.ornaments.map(k => k === old ? name : k) : [...note.ornaments, name]
      note.hairpinSteps = steps
    })
  }

  toggleOrnament(id: string, name: string): Command {
    assertMarkId(name)
    return this.noteCommand('切换演奏记号', id, note => {
      if (name === 'dy11' || name === 'dy12') delete note.hairpinSteps
      note.ornaments = note.ornaments.includes(name)
        ? note.ornaments.filter(item => item !== name)
        : [...note.ornaments, name]
    })
  }

  // 再加第二个时就地替换（保留原来的叠放层次与样式），而不是并排叠两个。
  replaceOrnament(id: string, from: string, to: string): Command {
    assertMarkId(to)
    return this.noteCommand('替换演奏记号', id, note => {
      note.ornaments = note.ornaments.map(item => (item === from ? to : item))
      if (note.ornamentStyles?.[from]) {
        const styles = { ...note.ornamentStyles }
        styles[to] = styles[from]
        delete styles[from]
        note.ornamentStyles = styles
      }
    })
  }

  removeOrnament(id: string, index: number): Command {
    return this.noteCommand('删除演奏记号', id, note => {
      if (index < 0 || index >= note.ornaments.length) return
      const name = note.ornaments[index]
      if (name === 'dy11' || name === 'dy12') delete note.hairpinSteps
      note.ornaments = note.ornaments.filter((_, i) => i !== index)
      if (note.ornamentStyles?.[name]) {
        const styles = { ...note.ornamentStyles }
        delete styles[name]
        note.ornamentStyles = styles
      }
    })
  }

  moveOrnament(id: string, from: number, to: number): Command {
    return this.noteCommand('调整记号叠放顺序', id, note => {
      if (from < 0 || to < 0 || from >= note.ornaments.length || to >= note.ornaments.length) return
      const next = [...note.ornaments]
      ;[next[from], next[to]] = [next[to], next[from]]
      note.ornaments = next
    })
  }

  setOrnamentStyle(id: string, index: number, style: OrnamentStyle | null): Command {
    return this.noteCommand('修改记号样式', id, note => {
      const name = note.ornaments[index]
      if (!name) return
      const styles = { ...(note.ornamentStyles || {}) }
      if (style) styles[name] = style
      else delete styles[name]
      note.ornamentStyles = styles
    })
  }

  setChordSymbol(id: string, symbol: string): Command {
    return this.noteCommand('修改和弦标记', id, note => {
      note.chordSymbol = symbol
      if (!symbol) note.chordMark = null
      else if (note.chordMark?.mark) note.chordMark = { ...note.chordMark, mark: '' }
    })
  }

  setChordPlaceholder(id: string, placeholder: boolean): Command {
    return this.noteCommand('切换和弦占位', id, note => { note.chordPlaceholder = placeholder })
  }

  /** 标记「只为挂和弦补出来的占位休止」：六线谱不画它的休止符 */
  setChordHolder(id: string, holder: boolean): Command {
    return this.noteCommand('标记和弦占位休止', id, note => { note.chordHolder = holder })
  }

  setAccidental(id: string, value: Accidental): Command {
    return this.noteCommand('修改变音记号', id, note => {
      note.accidentalDisplay = value
      note.alter = accidentalSemitone(value)
    })
  }

  setAccidentalDisplay(id: string, value: Accidental): Command {
    return this.noteCommand('修改变音显示', id, note => { note.accidentalDisplay = value })
  }

  // A09：小节内同音级同八度继承，跨音级/八度/小节不继承，后续音取消时显示还原号。
  applyAccidentalInheritance(): Command {
    const commands: Command[] = []
    for (const part of this.score.parts) {
      let fifths = this.score.fifths
      for (const measure of part.measures) {
        fifths = measure.keyChange ?? fifths
        const active = new Map<string, number>()
        for (const note of measure.notes) {
          if (note.kind === 'rest') continue
          const key = `${note.step}${note.octave}`
          const previous = active.get(key)
          const expected = previous ?? keyAlterOf(fifths, note.step)
          const display: Accidental = note.alter === expected ? '' : note.alter === 0 ? 'natural' : note.alter === 1 ? '#' : note.alter === -1 ? 'b' : note.alter === 2 ? '##' : 'bb'
          commands.push(this.setAccidentalDisplay(note.id, display))
          active.set(key, note.alter)
        }
      }
    }
    return this.batch('应用变音效力继承', commands)
  }

  // 和弦谱的旋律覆盖预置空拍。短于一格时补休止，长于一格时仅合并空白拍。
  fillChordRest(id: string, pitch: Pick<EditorNote, 'step' | 'alter' | 'octave' | 'type'>): Command {
    const measure = this.noteMeasure(id)
    const note = this.getNote(id)
    if (!measure || note?.kind !== 'rest' || note.tuplet) throw new Error('请先选择和弦谱空拍')
    const required = durationBeats({ type: pitch.type, dots: 0 })
    let covered = heldBeats(note)
    const commands: Command[] = [this.noteCommand('录入旋律', id, n => {
      Object.assign(n, pitch)
      n.kind = 'note'
      n.dots = 0
      n.extraLines = 0
      n.accidentalDisplay = accidentalDisplayOf(pitch.step, pitch.alter, this.score.fifths)
    })]
    for (const next of measure.notes.slice(measure.notes.indexOf(note) + 1)) {
      if (covered >= required - 1e-6) break
      if (!isEmptyRest(next) || next.voice !== note.voice) throw new Error('后续拍已有内容，请缩短时值')
      commands.push(this.deleteNote(next.id))
      covered += heldBeats(next)
    }
    const meter = measure.timeChange || this.score
    const total = measure.notes.reduce((sum, n) => sum + heldBeats(n), 0)
    if (covered < required && total + required - covered > meter.beats * 4 / meter.beatType + 1e-6) {
      throw new Error('剩余时值不足，请缩短音符时值')
    }
    let remaining = covered - required
    let anchor = id
    for (const type of ['quarter', 'eighth', '16th', '32nd', '64th'] as NoteType[]) {
      while (remaining >= TYPE_BEATS[type] - 1e-6) {
        const pad = this.insertNote(measure.id, anchor, { step: '', alter: 0, octave: 4, type }, false, 'rest', note.voice)
        commands.push(pad)
        anchor = pad.resultId!
        remaining -= TYPE_BEATS[type]
      }
    }
    if (remaining > 1e-6) throw new Error('无法用普通休止符补齐')
    return { ...this.batch('和弦谱录入旋律', commands), resultId: id }
  }

  // 空拍先落一组可保存的休止符，随后按光标逐个换成实际音高。
  reserveTuplet(measureId: string, start: number, voice: number, type: NoteType, actual: number, normal: number): Command {
    const measure = this.measures.get(measureId)
    if (!measure || !Number.isFinite(start) || start < 0 || !Number.isInteger(actual) || actual < 2 || actual > 32 || !Number.isInteger(normal) || normal < 1) throw new Error('无效的多连音')
    const meter = measure.timeChange || this.score
    const end = start + durationBeats({ type, dots: 0 }) * normal
    if (end > meter.beats * 4 / meter.beatType + 1e-6) throw new Error('本小节剩余时值不足，请缩短音符时值或换到下一小节')
    const notes = measure.notes.filter(n => n.voice === voice)
    const commands: Command[] = []
    let anchor: string | undefined
    let used = 0
    for (const note of notes) {
      if (used >= start - 1e-6) break
      used += heldBeats(note)
      anchor = note.id
    }
    if (used > start + 1e-6) throw new Error('请选中要转换的音符，或选择空拍')
    // 只替换新建和弦谱中的空白占位，保留其余拍上的歌词、和弦或已有旋律。
    const offset = anchor ? notes.findIndex(n => n.id === anchor) + 1 : 0
    const placeholders = notes.slice(offset)
    let covered = used
    for (const note of placeholders) {
      if (covered >= end - 1e-6) break
      if (this.score.scoreType !== 'chord' || !isEmptyRest(note) || Math.abs(heldBeats(note) - 4 / meter.beatType) > 1e-6 || note.dots || note.extraLines) throw new Error('该位置已有内容，请先选择目标音符')
      covered += heldBeats(note)
      commands.push(this.deleteNote(note.id))
    }
    const insert = (duration: NoteType, grouped: boolean) => {
      const cmd = this.insertNote(measureId, anchor, { step: '', alter: 0, octave: 4, type: duration }, !anchor,
        'rest', voice, null, false, grouped ? { actual, normal, dots: 0 } : undefined)
      commands.push(cmd)
      anchor = cmd.resultId
    }
    const pad = (length: number) => {
      for (const duration of ['quarter', 'eighth', '16th', '32nd', '64th'] as NoteType[]) {
        while (length >= TYPE_BEATS[duration] - 1e-6) {
          insert(duration, false)
          length -= TYPE_BEATS[duration]
        }
      }
      if (length > 1e-6) throw new Error('当前位置无法用普通休止符补齐')
    }
    pad(start - used)
    for (let i = 0; i < actual; i++) insert(type, true)
    pad(covered - end)
    return this.batch('空拍添加多连音', commands)
  }

  expandTuplet(id: string, actual: number, normal: number): Command {
    const source = this.getNote(id)
    const measure = this.noteMeasure(id)
    if (!source || !measure || !Number.isInteger(actual) || actual < 2 || actual > 32 || !Number.isInteger(normal) || normal < 1) throw new Error('无效的多连音')
    const commands: Command[] = [this.setTupletRatio(id, actual, normal)]
    const pos = source.string != null && source.fret != null ? { string: source.string, fret: source.fret } : null
    let anchor = id
    for (let i = 1; i < actual; i++) {
      const cmd = this.insertNote(measure.id, anchor, source, false, source.kind, source.voice, pos, false,
        { actual, normal, dots: source.dots })
      commands.push(cmd)
      anchor = cmd.resultId!
    }
    return this.batch('添加多连音', commands)
  }

  setTupletRatio(id: string, actual: number, normal: number): Command {
    return this.noteCommand('修改连音比例', id, note => {
      note.tuplet = actual > 0 && normal > 0 ? { actual, normal } : null
    })
  }

  setDots(id: string, dots: number): Command {
    return this.noteCommand('修改附点', id, note => {
      const next = Math.max(0, Math.min(3, Math.round(dots)))
      const previous = note.dots || 0
      if (next === previous) return
      // 附点不只是画个圆点：时值要跟着变（附点 = 原值 × 1.5，双附点 × 1.75，三附点 × 1.875）。
      // 用「新倍率 / 旧倍率」按比例缩放，连音（tuplet）音符的 2/3、3/2 比例不会被抹平。
      const factor = (count: number) => 2 - Math.pow(2, -count)
      const scaled = note.duration * (factor(next) / factor(previous))
      note.dots = next
      note.duration = Math.max(1, Math.round(scaled))
    })
  }

  // Only follow one voice within one part. A blank bar is a break in the line.
  setPickup(enabled: boolean): Command {
    const first = this.score.parts.flatMap(p => p.measures.slice(0, 1))
    const apply = (m: EditorMeasure, value: boolean) => {
      m.pickup = value
      const el = this.elements.get(m.id)
      el?.removeAttribute('data-pickup')
      if (value) el?.setAttribute('implicit', 'yes')
      else el?.removeAttribute('implicit')
    }
    const before = first.map(m => !!m.pickup)
    return {
      label: '首小节弱起',
      execute: () => first.forEach(m => apply(m, enabled)),
      undo: () => first.forEach((m, i) => apply(m, before[i])),
    }
  }

  setFretVisible(id: string, enabled: boolean): Command {
    return this.noteCommand('单音品位', id, note => { note.fretVisible = enabled || undefined })
  }

  toggleConnectionRange(first: string, last: string): Command {
    const a = this.notes.get(first)
    const b = this.notes.get(last)
    const part = this.score.parts.find(p => p.measures.some(m => m.notes.some(n => n.id === first)))
    if (!a || !b || !part || a === b || a.kind === 'rest' || b.kind === 'rest' || a.voice !== b.voice)
      throw new Error('请选择同声部同声层的两个音符')
    const line = part.measures.flatMap(m => m.notes.filter(n => n.voice === a.voice))
    if (!line.includes(b)) throw new Error('连线不能跨声部')
    const left = Math.min(line.indexOf(a), line.indexOf(b))
    const right = Math.max(line.indexOf(a), line.indexOf(b))
    const type = right === left + 1 && this.midiOf(a) === this.midiOf(b) ? 'tie' : 'slur'
    const span = line.slice(left, right + 1)
    const existing = line[left].connections.find(c => c.type === type && c.role === 'start' &&
      line[right].connections.some(d => d.type === type && d.number === c.number && d.role === 'stop') &&
      !span.slice(1, -1).some(n => n.connections.some(d => d.type === type && d.number === c.number)))
    const used = new Set<number>()
    for (const n of line.slice(0, left)) for (const c of n.connections.filter(c => c.type === type)
      .sort((a,b) => Number(a.role === 'start') - Number(b.role === 'start'))) {
      if (c.role === 'start') used.add(c.number)
      else used.delete(c.number)
    }
    for (const n of span) for (const c of n.connections) if (c.type === type) used.add(c.number)
    let number = existing?.number ?? 1
    if (!existing) while (used.has(number)) number++
    const change = (id: string, role: NoteConnection['role']) => this.noteCommand('指定连线端点', id, n => {
      if (existing) n.connections = n.connections.filter(c => c.type !== type || c.role !== role || c.number !== number)
      else n.connections.push({ type, number, role })
    })
    return this.batch('指定连线端点', [change(line[left].id, 'start'), change(line[right].id, 'stop')])
  }

  toggleConnection(id: string, type: NoteConnection['type']): Command {
    const note = this.notes.get(id)
    if (!note) throw new Error(`音符 ${id} 不存在`)
    const label = type === 'tie' ? '切换同音连线' : '切换连音线'
    const measure = this.noteMeasure(id)
    const bars = measure && this.score.parts.find(p => p.measures.includes(measure))?.measures
    if (!bars || !measure || note.kind === 'rest') return this.batch(label, [])
    const own = note.connections.find(c => c.type === type && c.role === 'start')
      ?? note.connections.find(c => c.type === type)
    const step = own?.role === 'stop' ? -1 : 1
    const otherRole = step === 1 ? 'stop' : 'start'
    const number = own?.number ?? 1
    const matches = (c: NoteConnection) => c.type === type && c.number === number
    const partner = () => {
      for (let b = bars.indexOf(measure); b >= 0 && b < bars.length; b += step) {
        const line = bars[b].notes.filter(n => n.voice === note.voice)
        if (!line.length) break
        const first = bars[b] === measure ? line.findIndex(n => n.id === id) + step : step > 0 ? 0 : line.length - 1
        for (let k = first; k >= 0 && k < line.length; k += step) {
          const n = line[k]
          if (own) {
            if (n.connections.some(c => matches(c) && c.role === otherRole)) return n
            if (n.connections.some(matches)) return
          } else {
            if (type === 'tie' && (n.kind === 'rest' || this.midiOf(n) !== this.midiOf(note))) return
            if (n.kind !== 'rest') return n
          }
        }
      }
    }
    const target = partner()
    if (!own && (!target || target.connections.some(c => matches(c) && c.role === 'stop'))) {
      return this.batch(label, [])
    }
    // A middle note can end one tie and start another. Keep the other endpoint intact.
    const change = (key: string, role: NoteConnection['role']) => this.noteCommand(label, key, n => {
      if (own) n.connections = n.connections.filter(c => !(matches(c) && c.role === role))
      else n.connections = [...n.connections, { type, number, role }]
    })
    const commands = [change(id, own?.role ?? 'start')]
    if (target) commands.push(change(target.id, otherRole))
    return this.batch(label, commands)
  }

  setNeighborTones(id: string, upper: Accidental, lower: Accidental): Command {
    return this.noteCommand('设置临音', id, note => {
      note.neighborTones = upper === '' && lower === '' ? null : { upper, lower }
    })
  }

  setChordMark(id: string, patch: Partial<ChordMark>): Command {
    return this.noteCommand('修改结构化和弦', id, note => {
      const base: ChordMark = note.chordMark || { root: '', quality: '', bass: '', display: 'named', rhythm: '', fingering: '', mark: '' }
      const next: ChordMark = { ...base, ...patch }
      // 写法（音名/级数）以整谱「和弦显示」为准：面板只传根音/品质/低音，没传 display 时跟随整谱，
      // 否则功能简谱写出来的和弦在 XML 里仍记成 named（P12）。
      if (patch.display === undefined) next.display = this.score.chordDisplay
      // 重新选和弦根音/品质时，自动取消延音/休止标记
      if (patch.root !== undefined || patch.quality !== undefined || patch.bass !== undefined) next.mark = ''
      note.chordMark = next
      if (next.mark) {
        note.chordSymbol = next.mark === 'sustain' ? '-' : '\\'
        note.chordMark.root = ''
        note.chordMark.quality = ''
        note.chordMark.bass = ''
      } else if (next.root || next.bass) {
        note.chordSymbol = chordTextOf({ ...next, display: this.score.chordDisplay }, KEY_BY_FIFTHS[this.fifthsAt(id)] || this.score.tonic)
      } else note.chordSymbol = ''
    })
  }

  setExtraLines(id: string, count: number): Command {
    return this.noteCommand('修改增时线', id, note => {
      note.extraLines = Math.max(0, Math.min(4, Math.round(count)))
      note.duration = Math.round(note.divisions * heldBeats(note))
    })
  }

  toggleGrace(id: string, position: 'before' | 'after'): Command {
    return this.noteCommand('切换倚音', id, note => {
      const existing = note.grace.find(g => g.position === position)
      if (existing) note.grace = note.grace.filter(g => g.id !== existing.id)
      else {

        // 谱面不会冒出任何符号；再点空位 + 弹琴键才写入音高、画出带斜杠的小符头。

        note.grace.push({
          id: `g${++this.sequence}`,
          step: 'C', alter: 0, octave: 4, type: 'eighth', position,
          pending: true,
        })
      }
    })
  }

  setGracePitch(noteId: string, graceId: string, step: string, alter: number, octave: number, stringNumber?: number): Command {
    return this.noteCommand('修改倚音音高', noteId, note => {
      const grace = note.grace.find(g => g.id === graceId)
      if (!grace) return
      grace.step = step
      grace.alter = alter
      grace.octave = octave
      if (stringNumber) grace.string = stringNumber
      grace.pending = false
    })
  }

  /** 只删指定的那一颗倚音（选中倚音后按删除 = 删这颗，不是删主音符） */
  removeGrace(noteId: string, graceId: string): Command {
    return this.noteCommand('删除倚音', noteId, note => {
      note.grace = note.grace.filter(g => g.id !== graceId)
    })
  }

  /** 六线谱多音：按「具体音高」叠加/取消一个同时发声的音（指板多音输入用）。 */
  toggleChordPitch(id: string, tone: ChordTone): Command {
    return this.noteCommand('切换多音', id, note => {
      const same = (t: ChordTone) => t.step === tone.step && t.alter === tone.alter && t.octave === tone.octave
      note.chord = note.chord.some(same) ? note.chord.filter(t => !same(t)) : [...note.chord, tone]
    })
  }

  toggleChordTone(id: string, degree: number): Command {
    return this.noteCommand('切换多音', id, note => {
      const semitone = SCALE_DEGREES[degree - 1]
      const targetMidi = this.tonicMidi() + semitone
      const preferSharp = this.score.fifths >= 0
      const pc = ((targetMidi % 12) + 12) % 12
      const names = preferSharp
        ? ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']
        : ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B']
      const name = names[pc]
      const tone: ChordTone = {
        step: name[0], alter: name.includes('#') ? 1 : name.includes('b') ? -1 : 0,
        octave: Math.floor(targetMidi / 12) - 1,
      }
      const exists = note.chord.some(t => t.step === tone.step && t.alter === tone.alter && t.octave === tone.octave)
      note.chord = exists
        ? note.chord.filter(t => !(t.step === tone.step && t.alter === tone.alter && t.octave === tone.octave))
        : [...note.chord, tone]
    })
  }

  /** 简谱任意叠音：按「级数 + 八度点 + 变音」叠加/取消一个同时发声的音（如 2/6、#1/6、1/4）。 */
  toggleChordDegree(id: string, degree: number, octaveDot = 0, accidental: '' | '#' | 'b' = ''): Command {
    return this.noteCommand('切换叠音', id, note => {
      const fifths = this.fifthsAt(id)
      const tonic = KEY_BY_FIFTHS[fifths] || this.score.tonic
      const index = STEP_DIATONIC[tonic[0]] + Math.max(1, Math.min(7, degree)) - 1
      const step = 'CDEFGAB'[index % 7]
      const alter = keyAlterOf(fifths, step) + (accidental === '#' ? 1 : accidental === 'b' ? -1 : 0)
      const tone = { step, alter, octave: 4 + octaveDot + Math.floor(index / 7) }
      const same = (t: ChordTone) => t.step === tone.step && t.alter === tone.alter && t.octave === tone.octave
      note.chord = note.chord.some(same) ? note.chord.filter(t => !same(t)) : [...note.chord, tone]
    })
  }

  setBarline(measureId: string, style: BarlineStyle): Command {
    const measure = this.measures.get(measureId)
    const measureEl = this.elements.get(measureId)
    if (!measure || !measureEl) throw new Error(`小节 ${measureId} 不存在`)
    const before = measure.barline
    const prior = Array.from(measureEl.children).filter(el => el.tagName === 'barline')
    const added: Element[] = []
    return {
      label: '修改小节线',
      execute: () => {
        prior.forEach(el => el.remove())
        added.length = 0
        measure.barline = { style }
        const create = (location: 'left' | 'right') => {
          const bar = this.doc.createElement('barline')
          bar.setAttribute('location', location)
          if (location === 'left') measureEl.insertBefore(bar, measureEl.firstChild)
          else measureEl.appendChild(bar)
          added.push(bar)
          return bar
        }
        for (const location of ['left', 'right'] as const) {
          const repeats = style === 'repeat-both' || style === `repeat-${location}`
          const draw = !style.startsWith('repeat') && style !== 'single' && location === (style === 'single-left' ? 'left' : 'right')
          const endings = prior.filter(el => (el.getAttribute('location') || 'right') === location)
            .flatMap(el => Array.from(el.getElementsByTagName('ending')))
          if (!draw && !repeats && !endings.length) continue
          const bar = create(location)
          if (draw) {
            const xmlStyle = style === 'final' ? 'light-heavy' : style === 'double' ? 'light-light' : style === 'single-left' ? 'regular' : style
            bar.appendChild(this.setChildText(bar, 'bar-style', xmlStyle))
          }
          endings.forEach(ending => bar.appendChild(ending.cloneNode(true)))
          if (repeats) {
            const repeat = this.doc.createElement('repeat')
            repeat.setAttribute('direction', location === 'left' ? 'forward' : 'backward')
            if (location === 'right' && before?.times) repeat.setAttribute('times', String(before.times))
            bar.appendChild(repeat)
          }
        }
      },
      undo: () => {
        added.forEach(el => el.remove())
        measure.barline = before
        for (const el of prior) {
          if (el.getAttribute('location') === 'left') measureEl.insertBefore(el, measureEl.firstChild)
          else measureEl.appendChild(el)
        }
      },
    }
  }

  setEnding(measureId: string, next: { label?: string; length?: number; stop?: boolean; closed?: boolean } | null): Command {
    const measure = this.measures.get(measureId)
    const measureEl = this.elements.get(measureId)
    if (!measure || !measureEl) throw new Error(`小节 ${measureId} 不存在`)
    const before = measure.ending
    const oldEl = Array.from(measureEl.getElementsByTagName('ending'))[0]
    const oldParent = oldEl?.parentElement || null
    const stop = !!next?.stop
    const length = Math.max(1, Math.min(64, Math.round(next?.length ?? 1)))
    const closed = next?.closed !== false
    const rawLabel = (next?.label || '1').trim() || '1'
    const label = stop ? '结束句' : rawLabel.endsWith('.') ? rawLabel : `${rawLabel}.`
    // 房号要挂在小节线里（MusicXML 结构），已有 barline 就复用，避免一次保存多出一条空 barline
    let createdBarline: Element | null = null
    return {
      label: '修改房号',
      execute: () => {
        oldEl?.remove()
        if (!next) {
          measure.ending = null
          return
        }
        measure.ending = { label, length, stop, closed }
        let barline = Array.from(measureEl.children).find(el => el.tagName.toLowerCase() === 'barline')
        if (!barline) {
          barline = this.doc.createElement('barline')
          barline.setAttribute('location', 'right')
          measureEl.appendChild(barline)
          createdBarline = barline
        }
        // 清掉以前每次改房号残留的空 barline（没 bar-style/repeat/ending 的）
        Array.from(measureEl.children)
          .filter(el => el.tagName.toLowerCase() === 'barline' && el !== barline && el.children.length === 0)
          .forEach(el => el.remove())
        const ending = this.doc.createElement('ending')
        ending.setAttribute('number', stop ? '结束句' : label.replace(/\.$/, ''))
        ending.setAttribute('type', stop ? 'stop' : 'start')
        if (length > 1) ending.setAttribute('data-length', String(length))
        if (stop) ending.setAttribute('data-stop', 'true')
        if (!closed) ending.setAttribute('data-closed', 'false')
        ending.textContent = label
        barline.appendChild(ending)
      },
      undo: () => {
        Array.from(measureEl.getElementsByTagName('ending')).forEach(el => el.remove())
        if (createdBarline && createdBarline.parentElement === measureEl) createdBarline.remove()
        createdBarline = null
        measure.ending = before
        if (oldEl) (oldParent || measureEl).appendChild(oldEl)
      },
    }
  }

  setStem(id: string, stem: EditorNote['stem']): Command {
    return this.noteCommand('修改符干方向', id, note => { note.stem = stem })
  }

  setBeam(id: string, beam: EditorNote['beam']): Command {
    return this.noteCommand('修改符杠', id, note => { note.beam = beam })
  }

  // 取消连杠：给这个音符一个独占的 beam 编号，谱面渲染时既不并进自动分组，自己也不够 2 个音符成组
  clearBeam(id: string): Command {
    return this.noteCommand('取消连杠', id, note => {
      const measure = this.noteMeasure(id)
      const max = measure ? measure.notes.reduce((m, n) => Math.max(m, n.beam?.number || 0), 0) : 0
      note.beam = { number: max + 1, type: 'begin' }
    })
  }

  setVoice(id: string, voice: number): Command {
    return this.noteCommand('修改声部层', id, note => { note.voice = Math.max(1, Math.min(4, voice)) })
  }

  setOctaveShift(id: string, shift: EditorNote['octaveShift']): Command {

    // 全部记谱搬低一个八度（8vb 则搬高），虚线括号也一直画到小节线，不是只罩住一个音。
    // 因为括号覆盖到哪里，哪些音就按八度演奏，语义必须与括号长度一致，否则谱面是错的。
    const measure = this.noteMeasure(id)
    const index = measure ? measure.notes.findIndex(n => n.id === id) : -1
    if (!measure || index < 0) return this.noteCommand('修改八度线', id, () => {})
    const commands = measure.notes.slice(index).map(target => {
      // noteCommand 的快照是浅拷贝，倚音数组是同一个引用，撤销时必须自己把倚音音高一起还原
      const graceBefore = target.grace.map(g => ({ step: g.step, alter: g.alter, octave: g.octave }))
      const command = this.noteCommand('修改八度线', target.id, note => {
        const before = this.octaveShiftSemitones(note.octaveShift)
        const after = this.octaveShiftSemitones(shift)
        if (after !== before && note.kind !== 'rest') {
          this.shiftPitchBy(note, after - before)
          note.accidentalDisplay = accidentalDisplayOf(note.step, note.alter, this.score.fifths)

          for (const grace of note.grace) this.shiftPitchBy(grace, after - before)
        }
        note.octaveShift = shift
      })
      return {
        label: command.label,
        execute: () => command.execute(),
        undo: () => {
          command.undo()
          target.grace.forEach((grace, i) => { if (graceBefore[i]) Object.assign(grace, graceBefore[i]) })
        },
      }
    })
    return this.batch('修改八度线', commands)
  }

  setFret(id: string, stringNumber: number, fret: number): Command {
    const tuning = this.score.guitar.tuning
    const strings = tuning.length || 6
    return this.noteCommand('修改弦位', id, note => {
      const nextString = Math.max(1, Math.min(strings, stringNumber))
      const nextFret = Math.max(0, Math.min(24, fret))
      note.string = nextString
      note.fret = nextFret
      // 改弦位必须同步音高：原来只改 string/fret，导出 pitch 还是旧音高，
      // 选中音符点指板换把位后播放/导出与谱面数字对不上。
      const midi = (tuning[tuning.length - nextString] ?? 40) + nextFret
      this.setPitchFromMidi(note, midi)
      note.string = nextString
      note.fret = nextFret
    })
  }

  setStroke(id: string, stroke: EditorNote['stroke'], span: { from: number; to: number } | null = null): Command {
    return this.noteCommand('修改拨弦方向', id, note => { note.stroke = stroke; note.strokeSpan = span })
  }

  setCapo(measureId: string, capo: number): Command {
    const measure = this.measures.get(measureId)
    const measureEl = this.elements.get(measureId)
    if (!measure || !measureEl) throw new Error(`小节 ${measureId} 不存在`)
    const before = measure.capo
    let attributes = Array.from(measureEl.children).find(el => el.tagName.toLowerCase() === 'attributes')
    return {
      label: '修改变调夹',
      execute: () => {
        measure.capo = Math.max(0, Math.min(12, capo))
        if (!attributes) {
          attributes = this.doc.createElement('attributes')
          measureEl.insertBefore(attributes, measureEl.firstChild)
        }
        let capoEl = attributes.getElementsByTagName('capo')[0]
        if (!capoEl) { capoEl = this.doc.createElement('capo'); attributes.appendChild(capoEl) }
        capoEl.textContent = String(measure.capo)
      },
      undo: () => {
        measure.capo = before
        const capoEl = attributes?.getElementsByTagName('capo')[0]
        if (capoEl) capoEl.textContent = String(before)
      },
    }
  }

  setClef(measureId: string, clef: ClefInfo | null): Command {
    const measure = this.measures.get(measureId)
    const measureEl = this.elements.get(measureId)
    if (!measure || !measureEl) throw new Error(`小节 ${measureId} 不存在`)
    const before = measure.clef
    let attributes = Array.from(measureEl.children).find(el => el.tagName.toLowerCase() === 'attributes')
    const createdAttributes = !attributes
    const beforeHTML = attributes?.outerHTML || ''
    return {
      label: '修改谱号',
      execute: () => {
        measure.clef = clef
        if (!attributes) {
          attributes = this.doc.createElement('attributes')
          measureEl.insertBefore(attributes, measureEl.firstChild)
        }
        attributes.getElementsByTagName('clef')[0]?.remove()
        if (!clef) {
          if (createdAttributes && attributes.childNodes.length === 0) attributes.remove()
          return
        }
        const clefEl = this.doc.createElement('clef')
        clefEl.appendChild(this.setChildText(clefEl, 'sign', clef.sign))
        clefEl.appendChild(this.setChildText(clefEl, 'line', String(clef.line)))
        if (clef.clefOctaveChange) clefEl.appendChild(this.setChildText(clefEl, 'clef-octave-change', String(clef.clefOctaveChange)))
        attributes.appendChild(clefEl)
      },
      undo: () => {
        measure.clef = before
        if (attributes) {
          if (beforeHTML) {
            const parsed = new DOMParser().parseFromString(beforeHTML, 'application/xml').documentElement
            attributes.replaceWith(this.doc.importNode(parsed, true))
          } else {
            attributes.getElementsByTagName('clef')[0]?.remove()
            if (createdAttributes && attributes.childNodes.length === 0) attributes.remove()
          }
        }
      },
    }
  }

  private firstMeasureAttributes(): { measureEl: Element; attributes: Element | null; html: string }[] {
    return this.score.parts.flatMap(part => {
      const first = part.measures[0]
      const measureEl = first ? this.elements.get(first.id) : null
      if (!measureEl) return []
      const attributes = Array.from(measureEl.children).find(el => el.tagName.toLowerCase() === 'attributes') || null
      return [{ measureEl, attributes, html: attributes?.outerHTML || '' }]
    })
  }

  private setFirstAttributes(targets: ReturnType<ScoreDocument['firstMeasureAttributes']>, build: (attributes: Element) => void, restore: () => void) {
    for (const target of targets) {
      if (!target.attributes) {
        target.attributes = this.doc.createElement('attributes')
        target.measureEl.insertBefore(target.attributes, target.measureEl.firstChild)
      }
      build(target.attributes)
    }
    restore()
  }

  setKey(fifths: number): Command {
    const next = Math.max(-7, Math.min(7, Math.round(fifths)))
    const beforeFifths = this.score.fifths
    const beforeTonic = this.score.tonic
    const beforeTonicMidi = this.tonicMidi()
    const targets = this.firstMeasureAttributes()

    const pitchSnapshots = Array.from(this.notes.values())
      .filter(note => note.kind === 'note')
      .map(note => ({
        id: note.id,
        view: this.toJianpu(note),
        chordViews: note.chord.map(tone => this.toJianpuOfTone(tone)),
        grace: note.grace.map(grace => ({ ...grace })),
      }))
    const noteCommands = pitchSnapshots.map(snapshot => this.noteCommand('修改调号', snapshot.id, note => {
      this.viewPitch(note, snapshot.view)
      note.chord = snapshot.chordViews.map(view => this.pitchFromMidi(this.midiFromView(view)))
      const delta = this.tonicMidi() - beforeTonicMidi
      if (delta) {
        note.grace = note.grace.map((grace, index) => {
          const old = snapshot.grace[index] || grace
          const midi = STEP_SEMI[old.step] + old.alter + (old.octave + 1) * 12 + delta
          return { ...old, ...this.pitchFromMidi(midi) }
        })
      }
    }))
    return {
      label: '修改调号',
      execute: () => {
        this.setFirstAttributes(targets, attributes => {
          let keyEl = Array.from(attributes.children).find(el => el.tagName.toLowerCase() === 'key')
          if (!keyEl) { keyEl = this.doc.createElement('key'); attributes.insertBefore(keyEl, attributes.firstChild) }
          let fifthsEl = keyEl.getElementsByTagName('fifths')[0]
          if (!fifthsEl) { fifthsEl = this.doc.createElement('fifths'); keyEl.appendChild(fifthsEl) }
          fifthsEl.textContent = String(next)
        }, () => {
          this.score.fifths = next
          this.score.tonic = KEY_BY_FIFTHS[next] || 'C'
        })
        noteCommands.forEach(command => command.execute())
      },
      undo: () => {
        noteCommands.slice().reverse().forEach(command => command.undo())
        this.score.fifths = beforeFifths
        this.score.tonic = beforeTonic
        for (const target of targets) {
          const current = target.attributes
          if (!current) continue
          if (target.html) {
            const parsed = new DOMParser().parseFromString(target.html, 'application/xml').documentElement
            const restored = this.doc.importNode(parsed, true) as Element
            current.replaceWith(restored)
            target.attributes = restored
          } else {
            current.remove()
            target.attributes = null
          }
        }
      },
    }
  }

  setTime(beats: number, beatType: number): Command {
    const nextBeats = Math.max(1, Math.min(16, Math.round(beats)))
    const nextBeatType = [2, 4, 8, 16].includes(beatType) ? beatType : 4
    const beforeBeats = this.score.beats
    const beforeBeatType = this.score.beatType
    const targets = this.firstMeasureAttributes()
    return {
      label: '修改拍号',
      execute: () => this.setFirstAttributes(targets, attributes => {
        let timeEl = Array.from(attributes.children).find(el => el.tagName.toLowerCase() === 'time')
        if (!timeEl) { timeEl = this.doc.createElement('time'); attributes.appendChild(timeEl) }
        let beatsEl = timeEl.getElementsByTagName('beats')[0]
        if (!beatsEl) { beatsEl = this.doc.createElement('beats'); timeEl.appendChild(beatsEl) }
        beatsEl.textContent = String(nextBeats)
        let typeEl = timeEl.getElementsByTagName('beat-type')[0]
        if (!typeEl) { typeEl = this.doc.createElement('beat-type'); timeEl.appendChild(typeEl) }
        typeEl.textContent = String(nextBeatType)
      }, () => {
        this.score.beats = nextBeats
        this.score.beatType = nextBeatType
      }),
      undo: () => {
        this.score.beats = beforeBeats
        this.score.beatType = beforeBeatType
        for (const target of targets) {
          const current = target.attributes
          if (!current) continue
          if (target.html) {
            const parsed = new DOMParser().parseFromString(target.html, 'application/xml').documentElement
            const restored = this.doc.importNode(parsed, true) as Element
            current.replaceWith(restored)
            target.attributes = restored
          } else {
            current.remove()
            target.attributes = null
          }
        }
      },
    }
  }

  partsList(): EditorPart[] { return this.score.parts }

  getPart(id: string): EditorPart | undefined { return this.parts.get(id) }

  private syncFrom(model: ScoreDocument) {
    this.score.parts.splice(0, this.score.parts.length, ...model.score.parts)
    this.parts.clear(); model.parts.forEach((value, key) => this.parts.set(key, value))
    this.measures.clear(); model.measures.forEach((value, key) => this.measures.set(key, value))
    this.notes.clear(); model.notes.forEach((value, key) => this.notes.set(key, value))
    this.elements.clear(); model.elements.forEach((value, key) => this.elements.set(key, value))
    this.sequence = model.sequence
  }

  // B51/B52：从现有声部派生拓展旋律或自由旋律，作为独立可编辑声部。
  addMelodyPart(kind: 'extension' | 'free', sourcePartId: string, name: string, blank = false): Command {
    const sourcePart = this.parts.get(sourcePartId)
    if (!sourcePart) throw new Error(`源声部 ${sourcePartId} 不存在`)
    const partId = `M${Date.now().toString(36)}${++this.sequence}`
    const beforeXml = new XMLSerializer().serializeToString(this.doc)
    const rebuild = (xml: string) => {
      const parsed = new DOMParser().parseFromString(xml, 'application/xml')
      const imported = this.doc.importNode(parsed.documentElement, true)
      this.doc.replaceChild(imported, this.doc.documentElement!)
      const model = ScoreDocument.fromDocument(this.doc)
      this.syncFrom(model)
    }
    return {
      label: kind === 'extension' ? '新增拓展旋律' : '新增自由旋律',
      resultId: partId,
      execute: () => {
        const partList = this.doc.getElementsByTagName('part-list')[0]
        const sourcePartEl = Array.from(this.doc.getElementsByTagName('part')).find(part => part.getAttribute('id') === sourcePartId)
        const sourceScorePart = Array.from(this.doc.getElementsByTagName('score-part')).find(part => part.getAttribute('id') === sourcePartId)
        if (!partList || !sourcePartEl || !sourceScorePart) throw new Error(`源声部 ${sourcePartId} 不存在`)
        const nextPart = sourcePartEl.cloneNode(true) as Element
        nextPart.setAttribute('id', partId)
        if (blank) {
          // 空白旋律层：保留每个小节的 attributes（调号/拍号/小节数），清掉音符
          Array.from(nextPart.getElementsByTagName('measure')).forEach(measureEl => {
            Array.from(measureEl.children).forEach(child => {
              if (child.tagName.toLowerCase() !== 'attributes') child.remove()
            })
          })
        }
        const nextScorePart = sourceScorePart.cloneNode(true) as Element
        nextScorePart.setAttribute('id', partId)
        const nameEl = nextScorePart.getElementsByTagName('part-name')[0]
        if (nameEl) nameEl.textContent = name
        else {
          const created = this.doc.createElement('part-name')
          created.textContent = name
          nextScorePart.appendChild(created)
        }
        nextScorePart.setAttribute('data-melody-kind', kind)
        nextScorePart.setAttribute('data-notation', blank ? 'jianpu' : sourcePart.notation)
        if (kind === 'extension') {
          nextScorePart.setAttribute('data-extension-parent', sourcePartId)
          nextScorePart.setAttribute('data-free-position', JSON.stringify({ x: 40, y: 20 }))
        } else {
          nextScorePart.removeAttribute('data-extension-parent')
          nextScorePart.setAttribute('data-free-position', JSON.stringify({ x: 40, y: 120 }))
          nextScorePart.setAttribute('data-free-style', JSON.stringify({ fontSize: 22, color: '#4f46e5' }))
        }
        partList.appendChild(nextScorePart)
        sourcePartEl.parentNode?.insertBefore(nextPart, sourcePartEl.nextSibling)
        rebuild(new XMLSerializer().serializeToString(this.doc))
      },
      undo: () => rebuild(beforeXml),
    }
  }

  // 删除一个非主声部（整谱转换 弹唱→指弹 去掉旋律层、或声部管理删除）
  removePart(partId: string): Command {
    const part = this.parts.get(partId)
    if (!part) throw new Error(`声部 ${partId} 不存在`)
    if (this.score.parts.filter(p => p.melodyKind === 'normal').length <= 1 && part.melodyKind === 'normal') {
      throw new Error('不能删除最后一个常规声部')
    }
    const beforeXml = new XMLSerializer().serializeToString(this.doc)
    const rebuild = (xml: string) => {
      const parsed = new DOMParser().parseFromString(xml, 'application/xml')
      const imported = this.doc.importNode(parsed.documentElement, true)
      this.doc.replaceChild(imported, this.doc.documentElement!)
      const model = ScoreDocument.fromDocument(this.doc)
      this.syncFrom(model)
    }
    return {
      label: '删除声部',
      execute: () => {
        Array.from(this.doc.getElementsByTagName('score-part'))
          .filter(el => el.getAttribute('id') === partId)
          .forEach(el => el.remove())
        Array.from(this.doc.getElementsByTagName('part'))
          .filter(el => el.getAttribute('id') === partId)
          .forEach(el => el.remove())
        rebuild(new XMLSerializer().serializeToString(this.doc))
      },
      undo: () => rebuild(beforeXml),
    }
  }

  // 新增一个独立的常规声部（如简谱伴奏行）：复制参照声部的空小节骨架（保留 attributes），
  // 清掉音符，和小节数对齐后挂到 part-list 末尾。
  addPart(name = '声部', notation: EditorPart['notation'] = 'jianpu', sourcePartId?: string): Command {
    const sourcePart = (sourcePartId ? this.parts.get(sourcePartId) : undefined)
      || this.score.parts.find(part => part.melodyKind === 'normal')
      || this.score.parts[0]
    if (!sourcePart) throw new Error('没有可参照的声部')
    const used = new Set(this.score.parts.map(part => part.id))
    let serial = this.score.parts.length + 1
    while (used.has(`P${serial}`)) serial += 1
    const partId = `P${serial}`
    const beforeXml = new XMLSerializer().serializeToString(this.doc)
    const rebuild = (xml: string) => {
      const parsed = new DOMParser().parseFromString(xml, 'application/xml')
      const imported = this.doc.importNode(parsed.documentElement, true)
      this.doc.replaceChild(imported, this.doc.documentElement!)
      this.syncFrom(ScoreDocument.fromDocument(this.doc))
    }
    return {
      label: '添加声部',
      resultId: partId,
      execute: () => {
        const partList = this.doc.getElementsByTagName('part-list')[0]
        const sourcePartEl = Array.from(this.doc.getElementsByTagName('part')).find(part => part.getAttribute('id') === sourcePart.id)
        if (!partList || !sourcePartEl) throw new Error(`源声部 ${sourcePart.id} 不存在`)
        const nextPart = sourcePartEl.cloneNode(true) as Element
        nextPart.setAttribute('id', partId)
        Array.from(nextPart.getElementsByTagName('measure')).forEach(measureEl => {
          Array.from(measureEl.children).forEach(child => {
            if (child.tagName.toLowerCase() !== 'attributes') child.remove()
          })
        })
        const nextScorePart = this.doc.createElement('score-part')
        nextScorePart.setAttribute('id', partId)
        nextScorePart.appendChild(this.setChildText(nextScorePart, 'part-name', name))
        nextScorePart.setAttribute('data-notation', notation)
        nextScorePart.setAttribute('data-visible', 'true')
        nextScorePart.setAttribute('data-group', sourcePart.group || '')
        nextScorePart.setAttribute('data-bracket', 'brace')
        nextScorePart.setAttribute('data-subgroup', '')
        nextScorePart.setAttribute('data-order', String(this.score.parts.length))
        nextScorePart.setAttribute('data-show-name', 'true')
        nextScorePart.setAttribute('data-melody-kind', 'normal')
        partList.appendChild(nextScorePart)
        // 新声部追加到谱面末尾（原来插在源声部后面：连续添加 3 个声部会变成「源、第3、第2、第1」倒序）。
        const allParts = Array.from(this.doc.getElementsByTagName('part'))
        const lastPartEl = allParts[allParts.length - 1] || sourcePartEl
        lastPartEl.parentNode?.insertBefore(nextPart, lastPartEl.nextSibling)
        rebuild(new XMLSerializer().serializeToString(this.doc))
      },
      undo: () => rebuild(beforeXml),
    }
  }

  private partCommand(label: string, partId: string, mutate: (part: EditorPart) => void): Command {
    const part = this.parts.get(partId)
    if (!part) throw new Error(`声部 ${partId} 不存在`)
    const scorePart = Array.from(this.doc.getElementsByTagName('score-part'))
      .find(sp => sp.getAttribute('id') === partId)
    if (!scorePart) return { label, execute: () => mutate(part), undo: () => {} }
    const beforeHTML = scorePart.outerHTML
    const before = { ...part }
    return {
      label,
      execute: () => {
        mutate(part)
        const pitchEl = scorePart.getElementsByTagName('part-name')[0]
        if (pitchEl) pitchEl.textContent = part.name
        let volumeEl = scorePart.getElementsByTagName('volume')[0]
        if (!volumeEl) {
          volumeEl = this.doc.createElement('volume')
          scorePart.appendChild(volumeEl)
        }
        volumeEl.textContent = String(part.volume)
        scorePart.setAttribute('data-instrument', part.instrument)
        scorePart.setAttribute('data-visible', String(part.visible))
        scorePart.setAttribute('data-notation', part.notation)
        scorePart.setAttribute('data-group', part.group)
        if (part.bracket !== 'none') scorePart.setAttribute('data-bracket', part.bracket)
        else scorePart.removeAttribute('data-bracket')
        scorePart.setAttribute('data-subgroup', part.subgroup)
        scorePart.setAttribute('data-order', String(part.order))
        scorePart.setAttribute('data-show-name', String(part.showName))
        scorePart.setAttribute('data-melody-kind', part.melodyKind)
        scorePart.setAttribute('data-local-hidden', JSON.stringify(part.localHiddenMeasures || []))
        if (part.compareNotation) scorePart.setAttribute('data-compare', part.compareNotation)
        else scorePart.removeAttribute('data-compare')
        scorePart.setAttribute('data-compare-octave', String(part.compareOctave))
        if (part.extensionParent) scorePart.setAttribute('data-extension-parent', part.extensionParent)
        else scorePart.removeAttribute('data-extension-parent')
        scorePart.setAttribute('data-free-position', JSON.stringify(part.freePosition))
        scorePart.setAttribute('data-free-style', JSON.stringify(part.freeStyle || { fontSize: 22, color: '#4f46e5' }))
        if (part.splitParent) scorePart.setAttribute('data-split-parent', part.splitParent)
        else scorePart.removeAttribute('data-split-parent')
        if (part.splitRange) scorePart.setAttribute('data-split-range', JSON.stringify(part.splitRange))
        else scorePart.removeAttribute('data-split-range')
        if (part.splitOrder) scorePart.setAttribute('data-split-order', String(part.splitOrder))
        else scorePart.removeAttribute('data-split-order')
      },
      undo: () => {
        Object.assign(part, before)
        const parsed = new DOMParser().parseFromString(beforeHTML, 'application/xml').documentElement
        const restored = this.doc.importNode(parsed, true)
        scorePart.replaceWith(restored)
      },
    }
  }

  setPartName(partId: string, name: string): Command {
    return this.partCommand('重命名声部', partId, part => { part.name = name })
  }

  setPartInstrument(partId: string, instrument: string): Command {
    return this.partCommand('修改乐器', partId, part => { part.instrument = instrument })
  }

  setPartVolume(partId: string, volume: number): Command {
    return this.partCommand('修改音量', partId, part => { part.volume = Math.max(0, Math.min(100, volume)) })
  }

  setPartVisible(partId: string, visible: boolean): Command {
    return this.partCommand('切换声部显示', partId, part => { part.visible = visible })
  }

  /**

   * 原来这里顺带把 chordDisplay 改成「五线谱=级数、简谱=音名」并重写全部和弦文字，
   * 切视图是看谱方式，
   * 不该动谱面内容；要改写法请走 setScoreInfo({ chordDisplay })。
   */
  setPartNotation(partId: string, notation: 'jianpu' | 'staff' | 'tab'): Command {
    return this.partCommand('切换声部谱式', partId, part => { part.notation = notation })
  }

  setPartGroup(partId: string, group: string): Command {
    return this.partCommand('修改分组', partId, part => { part.group = group })
  }

  insertNote(measureId: string, afterId?: string, pitch?: { step: string; alter: number; octave: number; type?: NoteType }, atStart = false, kind: EditorNote['kind'] = 'note', voice = 1, position?: { string: number; fret: number } | null, chordHolder = false, group?: { actual: number; normal: number; dots: number }): Command {
    const measure = this.measures.get(measureId)
    const measureEl = this.elements.get(measureId)
    if (!measure || !measureEl) throw new Error(`小节 ${measureId} 不存在`)
    const type = pitch?.type || 'quarter'
    const duration = Math.round(this.score.divisions * (type === 'whole' ? 4 : type === 'half' ? 2 : type === 'quarter' ? 1 : type === 'eighth' ? 0.5 : type === '16th' ? 0.25 : type === '32nd' ? 0.125 : 0.0625))
    const note: EditorNote = {
      id: `${measureId}-n${++this.sequence}`,
      kind, step: kind === 'rest' ? '' : (pitch?.step || this.score.tonic[0]), alter: kind === 'rest' ? 0 : (pitch?.alter || 0),
      accidentalDisplay: kind === 'rest' ? '' : accidentalDisplayOf(pitch?.step || this.score.tonic[0], pitch?.alter || 0, this.score.fifths), octave: kind === 'rest' ? 4 : (pitch?.octave ?? 4),
      duration, divisions: this.score.divisions,
      type, dots: 0, lyric: '',
      chord: [], tuplet: null, grace: [], ornaments: [], neighborTones: null, connections: [],
      chordSymbol: '', chordMark: null, lyricLines: [],
      stem: null, beam: null, voice, octaveShift: null,
      string: null, fret: null, fingering: null, stroke: null, strokeSpan: null, extraLines: 0, repeatSource: -1, chordPlaceholder: false, chordHolder,
    }
    if (group) {
      note.tuplet = { actual: group.actual, normal: group.normal }
      note.dots = group.dots
    }
    // 六线谱声部：插入的音符直接落到具体弦品上（否则渲染器一律按 1 弦 0 品画，音高等于被丢掉）。
    // 指板点选的弦品要原样落下去，不能再按「最低把位」重算一遍。
    const tabPart = kind === 'note' ? this.partsList().find(part => part.measures.some(m => m.id === measureId)) : undefined
    if (tabPart?.notation === 'tab') {
      const strings = this.score.guitar.tuning.length || 6
      if (position) {
        note.string = Math.max(1, Math.min(strings, position.string))
        note.fret = Math.max(0, Math.min(24, position.fret))
      } else {
        const auto = guitarPosition(this.midiOf(note), this.score.guitar.tuning)
        note.string = auto.string
        note.fret = auto.fret
      }
    }
    const el = this.doc.createElement('note')
    return {
      label: kind === 'rest' ? '插入休止符' : '插入音符',
      resultId: note.id,
      execute: () => {
        this.elements.set(note.id, el)
        this.writeNote(note, el)
        const anchor = afterId ? this.elements.get(afterId) : undefined
        if (atStart) {
          const firstNote = Array.from(measureEl.children).find(n => n.tagName.toLowerCase() === 'note')
          measureEl.insertBefore(el, firstNote || null)
          measure.notes.unshift(note)
        } else {
          // 多音音符的 <chord/> 兄弟节点必须跟在本音后面。插在 anchor 的正后方会把它们挤到新音后面，
          // 之后 writeNote 清理「紧随本音之后的旧 chord 节点」时就会把上一个音的多音删掉（实测跟随和弦后丢音）。
          let ref = anchor?.nextSibling || null
          while (ref && ref.nodeType === 1) {
            const node = ref as Element
            if (node.tagName.toLowerCase() !== 'note' || !node.getElementsByTagName('chord').length) break
            ref = ref.nextSibling
          }
          measureEl.insertBefore(el, ref)
          const index = afterId ? measure.notes.findIndex(n => n.id === afterId) : -1
          measure.notes.splice(index >= 0 ? index + 1 : measure.notes.length, 0, note)
        }
        this.notes.set(note.id, note)
      },
      undo: () => {
        this.elements.get(note.id)?.remove()
        this.elements.delete(note.id)
        measure.notes = measure.notes.filter(n => n.id !== note.id)
        this.notes.delete(note.id)
      },
    }
  }

  deleteNote(id: string): Command {
    const note = this.notes.get(id)
    const el = this.elements.get(id)
    const measure = this.noteMeasure(id)
    if (!note || !el || !measure) throw new Error(`音符 ${id} 不存在`)
    const index = measure.notes.findIndex(n => n.id === id)
    const parent = el.parentNode
    const nextSibling = el.nextSibling
    const nextNoteId = measure.notes[index + 1] ? this.elements.get(measure.notes[index + 1].id) : undefined
    // 和弦标记（<harmony> / direction[data-chord-symbol]）是写在音符前的兄弟节点：
    // 删音符时一起摘掉，撤销时按原顺序插回，否则会留下没有音符的孤儿和弦。
    const chordMarkers: Element[] = []
    const isMarker = (node: Element | null): node is Element => !!node && (
      node.tagName.toLowerCase() === 'harmony'
      || (node.tagName.toLowerCase() === 'direction' && node.getAttribute('data-chord-symbol') === '1')
    )
    for (let prev = el.previousElementSibling; isMarker(prev); prev = prev.previousElementSibling) {
      chordMarkers.unshift(prev)
    }
    return {
      label: '删除音符',
      execute: () => {
        chordMarkers.forEach(marker => marker.remove())
        el.remove()
        measure.notes = measure.notes.filter(n => n.id !== id)
        this.notes.delete(id)
      },
      undo: () => {
        const anchor = nextSibling?.isConnected ? nextSibling : (nextNoteId?.isConnected ? nextNoteId : null)
        parent?.insertBefore(el, anchor)
        chordMarkers.forEach(marker => parent?.insertBefore(marker, el))
        measure.notes.splice(index, 0, note)
        this.notes.set(id, note)
      },
    }
  }

  deleteNotes(ids: string[]): Command {
    const cmds = ids.filter(id => this.notes.has(id) && this.elements.has(id)).map(id => this.deleteNote(id))
    return {
      label: `删除 ${cmds.length} 个音符`,
      execute: () => cmds.forEach(c => c.execute()),
      undo: () => [...cmds].reverse().forEach(c => c.undo()),
    }
  }

  pasteNotes(data: EditorNote[], measureId: string, afterId?: string): Command {
    const measure = this.measures.get(measureId)
    const measureEl = this.elements.get(measureId)
    if (!measure || !measureEl) throw new Error(`小节 ${measureId} 不存在`)
    const copies: { note: EditorNote; el: Element }[] = data.map(source => {
      const note: EditorNote = JSON.parse(JSON.stringify(source))
      note.id = `${measureId}-p${++this.sequence}`
      const el = this.doc.createElement('note')
      return { note, el }
    })
    return {
      label: `粘贴 ${copies.length} 个音符`,
      resultId: copies[0]?.note.id,
      execute: () => {
        const anchor = afterId ? this.elements.get(afterId) : undefined
        let insertPoint = anchor?.nextSibling || null
        const index = afterId ? measure.notes.findIndex(n => n.id === afterId) : -1
        let insertIndex = index >= 0 ? index + 1 : measure.notes.length
        for (const copy of copies) {
          this.writeNote(copy.note, copy.el)
          measureEl.insertBefore(copy.el, insertPoint)
          insertPoint = copy.el.nextSibling
          measure.notes.splice(insertIndex++, 0, copy.note)
          this.notes.set(copy.note.id, copy.note)
          this.elements.set(copy.note.id, copy.el)
        }
      },
      undo: () => {
        for (const copy of copies) {
          copy.el.remove()
          measure.notes = measure.notes.filter(n => n.id !== copy.note.id)
          this.notes.delete(copy.note.id)
          this.elements.delete(copy.note.id)
        }
      },
    }
  }
}

// 声部谱式推断：part-name（人声/钢琴/吉他）比 instrument-name 更可靠——
// 简谱谱的 score-part 只有 `<part-name>人声</part-name>`，没有 instrument-name，
// 只按 instrumentName 判断会落到「有 <clef> 就算五线谱」，把新建简谱画成五线谱。
function inferNotation(partEl: Element, instrumentName: string, partName = ''): 'jianpu' | 'staff' | 'tab' {
  const label = `${partName} ${instrumentName}`.toLowerCase()
  const text = `${label} ${partEl.textContent || ''}`.toLowerCase()
  if (/guitar|吉他|tab/.test(text)) return 'tab'
  if (/人声|vocal|voice|sing/.test(label)) return 'jianpu'
  if (/piano|violin|treble|bass|钢琴|小提琴/.test(label)) return 'staff'
  if (partEl.getElementsByTagName('clef').length > 0) return 'staff'
  return 'jianpu'
}

function inferType(duration: number, divisions: number): NoteType {
  const beats = duration / Math.max(1, divisions)
  const entries: [NoteType, number][] = [['whole', 4], ['half', 2], ['quarter', 1], ['eighth', 0.5], ['16th', 0.25], ['32nd', 0.125], ['64th', 0.0625]]
  for (const [type, value] of entries) if (beats >= value * 0.9) return type
  return '64th'
}

function bestNoteDuration(beats: number): { type: NoteType; dots: number } {
  let best: { type: NoteType; dots: number; diff: number } = { type: 'quarter', dots: 0, diff: Number.POSITIVE_INFINITY }
  for (const type of Object.keys(TYPE_BEATS) as NoteType[]) {
    for (let dots = 0; dots <= 3; dots += 1) {
      const factor = dots === 0 ? 1 : dots === 1 ? 1.5 : dots === 2 ? 1.75 : 1.875
      const diff = Math.abs(TYPE_BEATS[type] * factor - beats)
      if (diff < best.diff) best = { type, dots, diff }
    }
  }
  return { type: best.type, dots: best.dots }
}
