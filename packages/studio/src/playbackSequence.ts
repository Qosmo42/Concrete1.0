import type { EditorNote, EditorPart, MeasureEnding, ScoreDocument } from './bridge.js'
import { heldBeats, KEY_BY_FIFTHS } from './bridge.js'

export interface PlaybackChordEvent {

  beat: number

  beats: number
  measureNumber: number
  bpm?: number

  midi: number[]
  partId: string

  symbol: string
}

export interface SequencedNote {
  note: EditorNote

  beat: number

  beats: number
  measureNumber: number
  bpm?: number

  midi: number
  partId: string

  main: boolean
}

function endingPasses(ending: MeasureEnding, pass: number): boolean {
  if (ending.stop) return pass > 1
  const passes = new Set<number>()
  for (const part of ending.label.replace(/\.$/, '').split(/[,，、\s]+/)) {
    const range = /^(\d+)\s*[-~]\s*(\d+)$/.exec(part)
    if (range) {
      for (let n = Number(range[1]); n <= Number(range[2]); n++) passes.add(n)
      continue
    }
    const single = /^(\d+)/.exec(part)
    if (single) passes.add(Number(single[1]))
  }
  return passes.size === 0 || passes.has(pass)
}

function measureNumberValue(raw: string | number): number {
  return typeof raw === 'number' ? raw : (Number.parseInt(raw, 10) || 0)
}

interface RepeatStack {
  startIndex: number
  times: number
  counter: number
}

interface PlaybackStep {
  measureIndex: number

  copyFromIndex?: number
  measureNumber: number
  bpm?: number
}

interface RawEvent extends SequencedNote {
  tieStart: boolean
}

function chordQualityTones(quality: string): string[] | null {
 const q=quality.replace(/[\[\]]/g,'').replace('maj','M').replace('♭','b').replace('♯','#')
 if(q==='5')return ['1','5']
 const tones=['1',q.includes('sus2')?'2':q.includes('sus')?'4':/^(m|dim|o)/.test(q)?'b3':'3',/dim|^-5|b5|-5|^o/.test(q)?'b5':/aug|#5|[+]5/.test(q)?'#5':'5']
 if(q.includes('6'))tones.push('6')
 if(/7|9|11|13/.test(q)&&!q.includes('add'))tones.push(q.includes('M')?'7':/^(dim|o)7/.test(q)?'bb7':'b7')
 for(const d of ['9','11','13'])if(q.includes(d))tones.push((q.includes('b'+d)?'b':q.includes('#'+d)?'#':'')+d)
 return tones
}
function chordDegreeSemitone(degree: number, accidental = ''): number {
  const base = [0, 2, 4, 5, 7, 9, 11][((degree - 1) % 7 + 7) % 7]
  let alter = 0
  for (const ch of accidental) {
    if (ch === '#' || ch === '♯') alter += 1
    else if (ch === 'b' || ch === '♭') alter -= 1
  }
  return base + alter
}

function chordToneSemitone(token: string): number | null {
  const match = /^([#b♯♭]*)(\d+)$/.exec(token)
  if (!match) return null
  const degree = Number(match[2])
  const base: Record<number, number> = {
    1: 0, 2: 2, 3: 4, 4: 5, 5: 7, 6: 9, 7: 11, 8: 12, 9: 14, 10: 16, 11: 17, 12: 19, 13: 21, 14: 23,
  }
  if (base[degree] === undefined) return null
  let alter = 0
  for (const ch of match[1]) alter += (ch === '#' || ch === '♯') ? 1 : -1
  return base[degree] + alter
}

function chordKeyIndexOfTonic(tonic: string): number {
  const letter = tonic[0] || 'C'
  const semi = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[letter] ?? 0
  let alter = 0
  for (const ch of tonic.slice(1)) {
    if (ch === '#' || ch === '♯') alter += 1
    else if (ch === 'b' || ch === '♭') alter -= 1
  }
  const pc = ((semi + alter) % 12 + 12) % 12
  return 60 + (pc >= 7 ? pc - 12 : pc)
}

const CHORD_LETTER_SEMITONE: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }

function parseAccidental(acc = ''): number {
  let alter = 0
  for (const ch of acc) {
    if (ch === '#' || ch === '♯') alter += 1
    else if (ch === 'b' || ch === '♭') alter -= 1
  }
  return alter
}

function tonicPitchClass(tonic: string): number {
  const letter = (tonic[0] || 'C').toUpperCase()
  const semi = CHORD_LETTER_SEMITONE[letter] ?? 0
  const pc = (((semi + parseAccidental(tonic.slice(1))) % 12) + 12) % 12
  return pc
}

function namedRootSemitone(letter: string, accidental: string, tonic: string): number {
  const pc = ((((CHORD_LETTER_SEMITONE[letter.toUpperCase()] ?? 0) + parseAccidental(accidental)) % 12) + 12) % 12
  return (((pc - tonicPitchClass(tonic)) % 12) + 12) % 12
}

export function chordNotesOf(symbol: string, tonic: string): number[] {
  const raw = (symbol || '').trim()
  if (!raw || raw === '—' || raw === '-' || raw === '0' || raw === '\\') return []
  const keyIndex = chordKeyIndexOfTonic(tonic)
  const baseIndex = keyIndex - 12
  const [chordPart, bassPart] = raw.split('/')
  const degreeRoot = /^([1-7])((?:♯|♭|#|b){1,2})?/.exec(chordPart || '')
  const namedRoot = degreeRoot ? null : /^([A-Ga-g])((?:♯|♭|#|b){1,2})?/.exec(chordPart || '')
  let rootBase = baseIndex
  let quality = chordPart || ''
  if (degreeRoot) {
    rootBase += chordDegreeSemitone(Number(degreeRoot[1]), degreeRoot[2] || '')
    quality = (chordPart || '').slice(degreeRoot[0].length)
  } else if (namedRoot) {
    rootBase += namedRootSemitone(namedRoot[1], namedRoot[2] || '', tonic)
    quality = (chordPart || '').slice(namedRoot[0].length)
  }
  const tones = chordQualityTones(quality)
  if (!tones || tones.length === 0) return []
  const notes = tones.map(token => {
    const semitone = chordToneSemitone(token)
    return semitone === null ? rootBase : rootBase + semitone
  })

  const result = [notes[0], ...notes]
  if (bassPart) {
    const bassDegree = /^([1-7])((?:♯|♭|#|b){1,2})?/.exec(bassPart)
    const bassNamed = bassDegree ? null : /^([A-Ga-g])((?:♯|♭|#|b){1,2})?/.exec(bassPart)
    if (bassDegree) result[0] = baseIndex + chordDegreeSemitone(Number(bassDegree[1]), bassDegree[2] || '')
    else if (bassNamed) result[0] = baseIndex + namedRootSemitone(bassNamed[1], bassNamed[2] || '', tonic)
  }
  return result
}

interface RawChord {
  beat: number
  measureNumber: number
  bpm?: number
  partId: string
  symbol: string
  tonic: string
}

export interface PlaybackBeatSlot {

  beat: number
  measureNumber: number

  measureId: string

  slot: number
}

export function buildPlaybackSequence(score: ScoreDocument): { events: SequencedNote[]; chords: PlaybackChordEvent[]; beatSlots: PlaybackBeatSlot[]; totalBeats: number } {
  const allParts = score.score.parts
  const visibleParts = allParts.filter(part => part.visible)

  const parentOf = (part: EditorPart) => allParts.find(item => item.id === part.extensionParent)
  const normalParts = visibleParts.filter(part => part.melodyKind !== 'extension' || parentOf(part)?.notation === 'tab')
  const parts: EditorPart[] = normalParts.length ? normalParts : (visibleParts.length ? visibleParts : allParts)
  if (parts.length === 0) return { events: [], chords: [], beatSlots: [], totalBeats: 0 }

  const lead = parts[0]
  const measures = lead.measures
  if (measures.length === 0) return { events: [], chords: [], beatSlots: [], totalBeats: 0 }

  const steps: PlaybackStep[] = []
  let index = 0
  let pass = 1
  let visitedDs = false
  let codaIndex = -1
  let segnoIndex = -1
  const repeats: RepeatStack[] = []
  const maxIterations = measures.length * 32

  const bpmOfMeasure = (measureIndex: number): number | undefined => {
    for (const part of parts) {
      const value = part.measures[measureIndex]?.tempoBpm
      if (value !== null && value !== undefined) return value
    }
    return undefined
  }

  for (let iteration = 0; iteration < maxIterations && index < measures.length; iteration++) {
    const measure = measures[index]
    const barline = measure.barline?.style || 'none'
    const terms = measure.repeatTerms.map(t => t.kind)

    if (terms.includes('segno')) segnoIndex = index
    if (terms.includes('coda')) codaIndex = index

    if (measure.ending !== null && !endingPasses(measure.ending, pass)) { index++; continue }

    const repetition = measure.repetition
    let copyFromIndex: number | undefined
    if (repetition && repetition.kind !== 'motif' && index >= repetition.source) {
      const sourceIndex = index - repetition.source
      if (sourceIndex >= 0) copyFromIndex = sourceIndex
    }
    steps.push({
      measureIndex: index,
      copyFromIndex,
      measureNumber: measureNumberValue(measure.number),
      bpm: bpmOfMeasure(index),
    })

    if (barline === 'repeat-right') {
      const start = repeats.length ? repeats[repeats.length - 1].startIndex : 0
      const times = measure.repeatCount ?? measure.barline?.times ?? repeats.at(-1)?.times ?? 2
      if (pass < times) {
        pass++
        index = start
        continue
      }
      repeats.pop()
      pass = 1
    }

    if (barline === 'repeat-left' && repeats.at(-1)?.startIndex !== index) {
      repeats.push({ startIndex: index, times: measure.repeatCount ?? 2, counter: pass })
    }

    if (terms.includes('ds') || terms.includes('ds-fine') || terms.includes('ds-coda')) {
      if (!visitedDs) {
        visitedDs = true
        index = segnoIndex >= 0 ? segnoIndex : 0
        continue
      }
    }
    if (terms.includes('dc')) {
      if (!visitedDs) {
        visitedDs = true
        index = 0
        continue
      }
    }
    if (terms.includes('ds-fine') || (terms.includes('fine') && visitedDs)) {
      break
    }
    if (terms.includes('ds-coda') && visitedDs && codaIndex >= 0) {
      index = codaIndex
      visitedDs = false
      continue
    }

    index++
  }

  const mains = new Map<string, RawEvent[]>()
  const extras: RawEvent[] = []
  for (const part of parts) {
    mains.set(part.id, [])
  }

  const chordPart = parts.find(part => part.measures.some(measure => measure.notes.some(note => !!note.chordSymbol))) || lead
  let chordFifths = score.score.fifths
  const rawChords: RawChord[] = []
  const beatSlots: PlaybackBeatSlot[] = []
  let beat = 0
  for (const step of steps) {
    let stepBeats = 0
    const chordOwn = chordPart.measures[step.measureIndex]
    const chordSource = step.copyFromIndex !== undefined ? chordPart.measures[step.copyFromIndex] : chordOwn
    if (chordSource && chordSource.keyChange !== null && chordSource.keyChange !== undefined) chordFifths = chordSource.keyChange
    else if (chordOwn && chordOwn.keyChange !== null && chordOwn.keyChange !== undefined) chordFifths = chordOwn.keyChange
    const chordTonic = KEY_BY_FIFTHS[chordFifths] || score.score.tonic
    for (const part of parts) {
      const ownMeasure = part.measures[step.measureIndex]
      const source = step.copyFromIndex !== undefined ? part.measures[step.copyFromIndex] : ownMeasure
      if (!source) continue
      const list = mains.get(part.id)!
      let local = 0
      for (const note of source.notes) {
        const length = heldBeats(note)

        if (part === chordPart && note.chordSymbol) {
          rawChords.push({
            beat: beat + local, measureNumber: step.measureNumber, bpm: step.bpm,
            partId: part.id, symbol: note.chordSymbol, tonic: chordTonic,
          })
        }
        if (note.kind === 'note') {
          const midi = score.soundingMidiOf(note)
          const tieStart = note.connections.some(conn => conn.type === 'tie' && conn.role === 'start')
          list.push({
            note, beat: beat + local, beats: length, measureNumber: step.measureNumber,
            bpm: step.bpm, midi, partId: part.id, main: true, tieStart,
          })
          for (const tone of note.chord) {
            const toneMidi = score.pitchMidiOf(tone) - score.octaveShiftSemitones(note.octaveShift)
            extras.push({
              note, beat: beat + local, beats: length, measureNumber: step.measureNumber,
              bpm: step.bpm, midi: toneMidi, partId: part.id, main: false, tieStart: false,
            })
          }
        }
        local += length
      }
      if (local > stepBeats) stepBeats = local
    }
    if (stepBeats <= 0) {

      const sourceMeasure = step.copyFromIndex !== undefined ? measures[step.copyFromIndex] : measures[step.measureIndex]
      const meter = sourceMeasure?.timeChange || { beats: score.score.beats, beatType: score.score.beatType }
      stepBeats = meter.beats * (4 / (meter.beatType || 4))
    }
    const slotCount = Math.max(0, Math.ceil(stepBeats - 1e-6))
    const displayMeasureId = lead.measures[step.measureIndex]?.id || ''
    for (let slot = 0; slot < slotCount; slot++) {
      beatSlots.push({ beat: beat + slot, measureNumber: step.measureNumber, measureId: displayMeasureId, slot })
    }
    beat += stepBeats
  }

  const events: SequencedNote[] = [...extras]
  for (const list of mains.values()) {
    for (let i = 0; i < list.length; i++) {
      const event = list[i]

      while (event.tieStart) {
        const next = list[i + 1]
        if (!next || next.midi !== event.midi || Math.abs(next.beat - (event.beat + event.beats)) > 1e-6) break
        event.beats += next.beats
        event.tieStart = next.tieStart
        i++
      }
      const { tieStart: _tieStart, ...plain } = event
      void _tieStart
      events.push(plain)
    }
  }
  events.sort((a, b) => a.beat - b.beat)

  rawChords.sort((a, b) => a.beat - b.beat)
  const chords: PlaybackChordEvent[] = []
  let previousChordNotes: number[] = []
  for (let i = 0; i < rawChords.length; i++) {
    const current = rawChords[i]
    const nextBeat = i + 1 < rawChords.length ? rawChords[i + 1].beat : beat
    const duration = nextBeat - current.beat
    if (duration <= 1e-6) continue
    const isSustain = current.symbol === '-' || current.symbol === '—'
    const midi = isSustain
      ? previousChordNotes.slice()
      : chordNotesOf(current.symbol, current.tonic)
    previousChordNotes = midi
    if (midi.length === 0) continue
    chords.push({
      beat: current.beat, beats: duration, measureNumber: current.measureNumber,
      bpm: current.bpm, midi, partId: current.partId, symbol: current.symbol,
    })
  }
  return { events, chords, beatSlots, totalBeats: beat }
}

export function runPlaybackSequenceSelfCheck(score: ScoreDocument): { total: number; failed: string[] } {
  const failed: string[] = []
  const check = (name: string, ok: boolean) => { if (!ok) failed.push(name) }

  const base = buildPlaybackSequence(score)
  const hasNotes = score.allNotes().some(note => note.kind === 'note')
  check('基础序列', hasNotes ? base.events.length > 0 : base.events.length === 0)
  check('拍点单调递增', base.events.every((e, i) => i === 0 || e.beat >= base.events[i - 1].beat))
  check('总拍数大于零', base.events.length === 0 || base.totalBeats > 0)

  return { total: 3, failed }
}
