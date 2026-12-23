import React from 'react'
import { COACHMARK_TIPS } from './tourSteps'
import { useOnboarding } from './useOnboarding'

interface CoachmarkBannerProps {
  tipId?: string
  id?: string
  title?: string
  message?: string
  description?: string
  autoShow?: boolean
  onDismiss?: () => void
}

export const CoachmarkBanner: React.FC<CoachmarkBannerProps> = ({
  tipId,
  id,
  title,
  message,
  description,
  onDismiss,
}) => {
  const key = tipId || id || 'default'
  const dismissedTips = useOnboarding((s) => s.dismissedTips)
  const dismissTip = useOnboarding((s) => s.dismissTip)

  if (dismissedTips.includes(key)) return null
  const text = message || description || COACHMARK_TIPS[key]
  if (!text) return null

  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: '0.75rem',
        padding: '0.45rem 0.9rem',
        fontSize: 12,
        color: 'var(--color-ink)',
        background: 'rgba(220,76,46,0.09)',
        borderBottom: '1px solid var(--color-border)',
        borderLeft: '3px solid var(--color-cinnabar)',
      }}
    >
      <span>
        {title ? <strong style={{ marginRight: 6 }}>{title}:</strong> : null}
        {text}
      </span>
      <button
        type="button"
        onClick={() => {
          dismissTip(key)
          onDismiss?.()
        }}
        className="btn-ghost"
        style={{ padding: '2px 8px', fontSize: 11, flexShrink: 0 }}
      >
        Got it
      </button>
    </div>
  )
}
