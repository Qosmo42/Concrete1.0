import { useRef, type PointerEvent } from 'react'
import type { Cell, OpenCell } from './ChainInspector.tsx'
import { positionAtX } from './chainLayout.ts'

type Touch = {
  pointer: number, cell: Cell, start: number, x: number, last: number | null,
}

// Taps and horizontal drags update the same equation. Stay on the original
// row while dragging and leave the walkthrough at its existing round.
export function useChainScrub(left: number, tipX: number, select: OpenCell, tap: OpenCell, pause: () => void) {
  const drag = useRef<Touch | null>(null)
  function begin(e: PointerEvent<SVGGElement>, cell: Cell, start: number) {
    if (!e.isPrimary || e.button !== 0) return
    const svg = e.currentTarget.ownerSVGElement!
    svg.setPointerCapture(e.pointerId)
    drag.current = { pointer:e.pointerId, cell, start, x:e.clientX, last:null }
    pause()
    if (e.pointerType !== 'touch') svg.focus({preventScroll:true})
  }
  function move(e: PointerEvent<SVGSVGElement>) {
    const d = drag.current
    if (!d || d.pointer !== e.pointerId) return false
    if (d.last === null && Math.abs(e.clientX-d.x) < 3) return true
    const x = e.clientX - e.currentTarget.getBoundingClientRect().left
    const position = positionAtX(x, left, tipX, d.start)
    if (position !== d.last) {
      d.last = position
      select({ chain:d.cell.chain, position })
    }
    return true
  }
  function finish(e: PointerEvent<SVGSVGElement>) {
    const d = drag.current
    if (!d || d.pointer !== e.pointerId) return
    if (e.type === 'pointerup') {
      move(e)
      if (d.last === null) tap(d.cell)
    }
    drag.current = null
  }
  return { begin, move, finish }
}
