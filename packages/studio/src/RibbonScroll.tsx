import { useLayoutEffect, useRef } from 'react'
import StudioIcon from './StudioIcon.js'

// Zero-width sticky slots keep the measured overflow independent of button visibility.
export default function RibbonScroll({ end = false }: { end?: boolean }) {
  const slot = useRef<HTMLSpanElement>(null)
  useLayoutEffect(() => {
    const node = slot.current
    const bar = node?.parentElement
    if (!node || !bar) return
    const refresh = () => {
      const left = end ? bar.scrollWidth - bar.clientWidth - bar.scrollLeft : bar.scrollLeft
      node.style.visibility = left > 2 ? 'visible' : 'hidden'
    }
    const observer = new ResizeObserver(refresh)
    observer.observe(bar)
    for (const group of bar.querySelectorAll('.studio-tool-group')) observer.observe(group)
    bar.addEventListener('scroll', refresh)
    refresh()
    return () => {
      observer.disconnect()
      bar.removeEventListener('scroll', refresh)
    }
  }, [end])
  return (
    <span ref={slot} className={end ? 'sf-scroll end' : 'sf-scroll'}>
      <button
        type="button"
        title={end ? '查看右侧工具' : '查看左侧工具'}
        onClick={() => {
          const bar = slot.current?.parentElement
          if (bar) bar.scrollBy({ left: (end ? 1 : -1) * (bar.clientWidth - 90), behavior: 'instant' })
        }}
      >
        <StudioIcon name={end ? 'next' : 'back'} />
      </button>
    </span>
  )
}
