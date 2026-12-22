import {
  useEffect,
  useEffectEvent,
  useState,
  type KeyboardEvent,
  type PointerEvent,
} from 'react'
import { flushSync } from 'react-dom'

type Drag = {
  items: readonly unknown[]
  pointerId: number
  from: number
  to: number
  startY: number
  offset: number
  rowHeight: number
  phase: 'moving' | 'settling'
}

export const SETTLE_MS = 160

const clamp = (value: number, min: number, max: number) =>
  Math.min(Math.max(value, min), max)

/** 高さの揃ったリストを、つまみのドラッグか上下キーで並べ替える */
export function useDragReorder(
  items: readonly unknown[],
  onMove: (from: number, to: number) => void,
) {
  const [state, setDrag] = useState<Drag | null>(null)
  // 途中で行が増減したら、ずれた位置に動かさないよう並べ替えをやめる
  const drag = state?.items === items ? state : null
  const lastIndex = items.length - 1

  const settle = useEffectEvent(({ from, to }: Drag) => {
    setDrag(null)
    if (from !== to) onMove(from, to)
  })

  useEffect(() => {
    if (drag?.phase !== 'settling') return
    const timer = setTimeout(() => settle(drag), SETTLE_MS)
    return () => clearTimeout(timer)
  }, [drag])

  const start = (e: PointerEvent, index: number) => {
    if (drag || e.button !== 0) return
    e.currentTarget.setPointerCapture(e.pointerId)
    setDrag({
      items,
      pointerId: e.pointerId,
      from: index,
      to: index,
      startY: e.clientY,
      offset: 0,
      rowHeight: e.currentTarget.closest('li')!.offsetHeight,
      phase: 'moving',
    })
  }

  const move = (e: PointerEvent) => {
    if (drag?.phase !== 'moving' || e.pointerId !== drag.pointerId) return
    const { from, rowHeight, startY } = drag
    const offset = clamp(
      e.clientY - startY,
      -from * rowHeight,
      (lastIndex - from) * rowHeight,
    )
    setDrag({ ...drag, offset, to: from + Math.round(offset / rowHeight) })
  }

  const end = (e: PointerEvent) => {
    if (drag?.phase !== 'moving' || e.pointerId !== drag.pointerId) return
    // 操作が中断されたら元の位置に戻す
    const to = e.type === 'pointercancel' ? drag.from : drag.to
    const offset = (to - drag.from) * drag.rowHeight
    setDrag({ ...drag, to, offset, phase: 'settling' })
  }

  const moveByKey = (e: KeyboardEvent<HTMLElement>, index: number) => {
    const step = { ArrowUp: -1, ArrowDown: 1 }[e.key]
    if (!step || drag) return
    e.preventDefault()
    const to = clamp(index + step, 0, lastIndex)
    if (to === index) return
    const grip = e.currentTarget
    flushSync(() => onMove(index, to))
    grip.focus()
  }

  const offsetOf = (index: number) => {
    if (!drag) return 0
    const { from, to, offset, rowHeight } = drag
    if (index === from) return offset
    if (index > from && index <= to) return -rowHeight
    if (index < from && index >= to) return rowHeight
    return 0
  }

  return {
    sorting: drag !== null,
    phaseOf: (index: number) => (index === drag?.from ? drag.phase : undefined),
    offsetOf,
    gripProps: (index: number) => ({
      onPointerDown: (e: PointerEvent) => start(e, index),
      onPointerMove: move,
      onPointerUp: end,
      onPointerCancel: end,
      onKeyDown: (e: KeyboardEvent<HTMLElement>) => moveByKey(e, index),
    }),
  }
}
