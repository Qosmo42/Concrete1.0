// 用指针事件做拖动，鼠标和触屏都能用
export function drag(e, onMove, onEnd) {
  const stop = (ev, ok) => {
    removeEventListener('pointermove', m); removeEventListener('pointerup', up); removeEventListener('pointercancel', no)
    onEnd(ev, ok)
  }
  const mine = ev => ev.pointerId === e.pointerId
  const m = ev => mine(ev) && onMove(ev), up = ev => mine(ev) && stop(ev, true), no = ev => mine(ev) && stop(ev, false)
  addEventListener('pointermove', m); addEventListener('pointerup', up); addEventListener('pointercancel', no)
}

// 拖一个 AI 标签。没拖动就松手算点击，不触发 onDrop
export function dragChip(e, chip, { hover, onDrop }) {
  e.preventDefault()
  const ghost = chip.cloneNode(true)
  let moved = false
  ghost.classList.add('ghost')
  ghost.querySelector('input')?.remove()
  drag(e, ev => {
    moved ||= Math.hypot(ev.clientX - e.clientX, ev.clientY - e.clientY) > 5
    if (!moved) return
    if (!ghost.isConnected) document.body.append(ghost)
    ghost.style.transform = `translate(${ev.clientX + 8}px,${ev.clientY + 8}px)`
    hover(document.elementFromPoint(ev.clientX, ev.clientY))
  }, (ev, ok) => {
    ghost.remove(); hover(null)
    if (ok && moved) onDrop(document.elementFromPoint(ev.clientX, ev.clientY), ev)
  })
}
