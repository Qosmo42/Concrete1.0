import { X } from 'lucide-react'
import React, { useEffect } from 'react'

interface StudioModalProps {
  open: boolean
  title: string
  subtitle?: string
  onClose: () => void
  maxWidth?: number
  preventBackdropClose?: boolean
  children: React.ReactNode
}

export const StudioModal: React.FC<StudioModalProps> = ({
  open,
  title,
  subtitle,
  onClose,
  maxWidth = 460,
  preventBackdropClose = false,
  children,
}) => {
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        onClose()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  if (!open) return null

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={() => {
        if (!preventBackdropClose) onClose()
      }}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 2200,
        background: 'rgba(0, 0, 0, 0.62)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '1rem',
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%',
          maxWidth,
          background: 'var(--color-surface)',
          border: '1px solid var(--color-border)',
          borderRadius: 12,
          boxShadow: '0 24px 64px rgba(0, 0, 0, 0.5)',
          color: 'var(--color-ink)',
          overflow: 'hidden',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '0.85rem 1.1rem',
            borderBottom: '1px solid var(--color-border)',
          }}
        >
          <div>
            <h3 style={{ margin: 0, fontSize: 15, fontWeight: 700 }}>{title}</h3>
            {subtitle && (
              <div style={{ fontSize: 11.5, color: 'var(--color-ink-muted)', marginTop: 2 }}>{subtitle}</div>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="btn-ghost"
            style={{ padding: 4 }}
            aria-label="Close dialog"
          >
            <X size={14} />
          </button>
        </div>
        <div style={{ padding: '1rem 1.1rem' }}>{children}</div>
      </div>
    </div>
  )
}
