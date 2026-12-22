// A fresh collision map for each layout pass, scoped to one staff.
export function createMarkPlacement(alignLeft: (id: string) => boolean) {
  const occupied = new Map<string, { left: number; right: number; low: number; high: number }[]>()
  return function reserve(
    row: number,
    side: 'top' | 'bottom',
    x: number,
    distance: number,
    height: number,
    mark: { id: string; text: string; size: number },
  ) {
    const key = row + side
    const boxes = occupied.get(key) ?? []
    const widths: Record<string, number> = { accelerando: 52, a_tempo: 66, ritardando: 31, dy13: 53, dy14: 41 }
    const width = (widths[mark.id] ?? Math.max(19, mark.text.length * 10)) * mark.size
    const left = x - (alignLeft(mark.id) ? 8 : width / 2)
    const right = left + width
    // A fallback font can extend beyond the em box before web fonts settle.
    const gap = 4
    let low = distance
    for (const box of boxes) {
      if (left < box.right + 2 && right + 2 > box.left && low + height + gap > box.low && low < box.high + gap) {
        low = box.high + gap
      }
    }
    boxes.push({ left, right, low, high: low + height })
    boxes.sort((a, b) => a.low - b.low)
    occupied.set(key, boxes)
    return low
  }
}
