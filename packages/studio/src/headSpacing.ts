import type { EditorNote } from './bridge.js'
import { HEAD_MARKS } from './markCatalog.js'

export function staffMarkSide(id: string) {
  if (id === 'rparen') return 'right'
  if (id === 'lparen' || id === 'arpeggio') return 'left'
  return HEAD_MARKS.get(id)?.side
}

export function spaceHeadMarks(
  items: { note: EditorNote; x: number; start: number }[],
  left: number,
  right: number,
  fretOf?: (note: EditorNote) => number,
  beats: { start: number; x: number }[] = [],
) {
  if (!items.some(({ note }) => note.ornaments.some((id) => (fretOf ? HEAD_MARKS.has(id) : staffMarkSide(id))))) return
  const columns = new Map<number, { x: number; left: number; right: number; limit: number }>()
  for (const { note, x, start } of items) {
    const column = columns.get(start) ?? { x, left: 0, right: 0, limit: right }
    const { before, after } = margins(note, fretOf?.(note))
    column.left = Math.max(column.left, before)
    column.right = Math.max(column.right, after)
    columns.set(start, column)
  }
  for (const beat of beats) {
    if (!columns.has(beat.start)) columns.set(beat.start, { x: beat.x, left: 8, right: 8, limit: right })
  }
  const ordered = [...columns.values()].sort((a, b) => a.x - b.x)
  const total = ordered.reduce((n, c) => n + c.left + c.right, 0)
  const scale = Math.min(1, Math.max(0, right - left) / total)
  let edge = right
  for (let i = ordered.length - 1; i >= 0; i--) {
    const c = ordered[i]
    c.limit = edge - c.right * scale
    edge = c.limit - c.left * scale
  }
  edge = left
  for (const c of ordered) {
    c.x = Math.min(c.limit, Math.max(c.x, edge + c.left * scale))
    edge = c.x + c.right * scale
  }
  for (const item of [...items, ...beats]) item.x = columns.get(item.start)!.x
}

function margins(note: EditorNote, fret?: number) {
  const half = fret !== undefined && fret >= 10 ? 12 : 8
  let before =
    fret === undefined && (note.accidentalDisplay || note.alter || note.chord.some((t) => t.alter)) ? 24 : half
  let after = fret === undefined && note.dots ? 16 : half
  for (const id of note.ornaments) {
    const side = fret === undefined ? staffMarkSide(id) : HEAD_MARKS.get(id)?.side
    const size = note.ornamentStyles?.[id]?.size ?? 1
    const space = (fret !== undefined ? 19 : 17) * size + 2
    if (side === 'left') before += space
    if (side === 'right') after += space
  }

  return { before, after }
}

export function tabMarkWidth(notes: EditorNote[]) {
  if (!notes.some((n) => n.ornaments.some((id) => HEAD_MARKS.has(id)))) return 0
  return notes.reduce((sum, n) => {
    const { before, after } = margins(n, n.fret ?? 0)
    return sum + before + after
  }, 6)
}
