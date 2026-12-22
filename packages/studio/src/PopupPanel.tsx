import { useLayoutEffect, useRef, type ReactNode } from 'react'

interface PopupPanelProps {
  title: string
  onClose: () => void
  children: ReactNode
  footer?: ReactNode

  anchor?: { x: number; y: number } | null

  panelClassName?: string
}

export default function PopupPanel({ title, onClose, children, footer, anchor, panelClassName }: PopupPanelProps) {
  const panelRef = useRef<HTMLDivElement | null>(null)

  useLayoutEffect(() => {
    const el = panelRef.current
    if (!anchor || !el) return
    const position = () => {
      const width = el.offsetWidth
      const height = el.offsetHeight
      const left = Math.min(Math.max(8, anchor.x - width / 2), Math.max(8, window.innerWidth - width - 8))
      const top = Math.min(anchor.y, Math.max(8, window.innerHeight - height - 8))
      el.style.transform = 'none'
      el.style.left = Math.round(left) + 'px'
      el.style.top = Math.round(top) + 'px'
    }
    position()
    window.addEventListener('resize', position)
    return () => window.removeEventListener('resize', position)
  }, [anchor])

  return (
    <div className={`popup-mask${anchor ? ' popup-mask-anchored' : ''}`} onMouseDown={onClose}>
      <div
        role="dialog"
        aria-label={title}
        ref={panelRef}
        className={`popup-panel${anchor ? ' popup-panel-anchored' : ''}${panelClassName ? ` ${panelClassName}` : ''}`}
        style={anchor ? { left: anchor.x, top: anchor.y, transform: 'translateX(-50%)' } : undefined}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="popup-head">
          <strong>{title}</strong>
          <button onClick={onClose} aria-label="关闭">
            ×
          </button>
        </div>
        <div className="popup-body">{children}</div>
        {footer && <div className="popup-foot">{footer}</div>}
      </div>
    </div>
  )
}
