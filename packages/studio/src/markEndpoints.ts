import type { EditorMeasure, EditorNote } from './bridge.js'

const slideIds = new Set(['gzSlide', 'ehSlide', 'ppBend'])
export function isHairpin(id: string) {
  return id === 'dy11' || id === 'dy12'
}
export function isSlide(id: string) {
  return slideIds.has(id)
}

export function markEndpoints(
  measures: (EditorMeasure & { x: number; y: number; width: number })[],
  positions: Map<string, number>,
  connects = isSlide,
) {
  const ends = new Map<string, SlideEnd>()
  const pending = new Map<number, { id: string; right: number; y: number; x: number }>()
  for (const measure of measures) {
    if (!measure.notes.length) pending.clear()
    for (const note of measure.notes) {
      const prev = pending.get(note.voice)
      pending.delete(note.voice)
      const x = positions.get(note.id)
      if (note.kind === 'rest' || x === undefined) continue
      if (prev && (prev.y !== measure.y || x > prev.x + 4)) {
        ends.set(prev.id, { x, y: measure.y, left: measure.x, right: prev.right, target: note, slide: true })
      }
      if (note.ornaments.some((id) => connects(id) || isHairpin(id))) {
        pending.set(note.voice, { id: note.id, right: measure.x + measure.width, y: measure.y, x })
      }
    }
  }
  return ends
}

export type SlideEnd = {
  segments?: number[][]
  x: number
  y: number
  left: number
  right: number
  slide: boolean
  target: EditorNote
}

export function rangedHairpins(
  measures: (EditorMeasure & { x: number; y: number; width: number })[],
  positions: Map<string, number>,
) {
  const ends = new Map<string, SlideEnd>()
  const voices = new Map<number, { note: EditorNote; x: number; row: (typeof measures)[number] }[]>()
  for (const row of measures)
    for (const note of row.notes) {
      const x = positions.get(note.id)
      if (x === undefined || note.kind === 'rest') continue
      const list = voices.get(note.voice) || []
      list.push({ note, x, row })
      voices.set(note.voice, list)
    }
  for (const list of voices.values())
    list.forEach(({ note, row }, index) => {
      if (!note.hairpinSteps || !note.ornaments.some(isHairpin)) return
      const stop = Math.min(list.length - 1, index + note.hairpinSteps)
      if (stop <= index) return
      const last = list[stop]
      const segments: number[][] = []
      for (let j = index; j <= stop; j++) {
        const point = list[j]
        const prev = segments.at(-1)
        const offset = point.row.y - row.y
        const right = j === stop ? point.x : point.row.x + point.row.width - 12
        if (prev && prev[2] === offset) prev[1] = right
        else segments.push([j === index ? point.x : point.row.x, right, offset])
      }
      ends.set(note.id, {
        x: last.x,
        y: last.row.y,
        left: last.row.x,
        right: row.x + row.width - 12,
        target: last.note,
        slide: false,
        segments,
      })
    })
  return ends
}
