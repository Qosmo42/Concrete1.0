import React, { useEffect, useState } from 'react'
import { useVaultStore } from '../../store/useVaultStore'
import { TOUR_STEPS } from './tourSteps'
import { useOnboarding } from './useOnboarding'

export const SpotlightTour: React.FC = () => {
  const tourOpen = useOnboarding((s) => s.tourOpen)
  const stepIndex = useOnboarding((s) => s.tourStepIndex)
  const setTourStep = useOnboarding((s) => s.setTourStep)
  const finishTour = useOnboarding((s) => s.finishTour)
  const skipTour = useOnboarding((s) => s.skipTour)

  const setActiveView = useVaultStore((s) => s.setActiveView)
  const setRightDrawerTab = useVaultStore((s) => s.setRightDrawerTab)

  const [rect, setRect] = useState<DOMRect | null>(null)
  const step = TOUR_STEPS[stepIndex]

  useEffect(() => {
    if (!tourOpen || !step) return
    if (step.view) setActiveView(step.view)
    if (step.drawerTab) setRightDrawerTab(step.drawerTab)

    const measure = () => {
      const el = document.querySelector(`[data-tour="${step.target}"]`)
      if (el) {
        setRect(el.getBoundingClientRect())
      } else {
        setRect(null)
      }
    }

    const timer = setTimeout(measure, 120)
    window.addEventListener('resize', measure)
    return () => {
      clearTimeout(timer)
      window.removeEventListener('resize', measure)
    }
  }, [tourOpen, step, setActiveView, setRightDrawerTab])

  useEffect(() => {
    if (!tourOpen) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') skipTour()
      else if (e.key === 'ArrowRight' || e.key === 'Enter') {
        if (stepIndex < TOUR_STEPS.length - 1) setTourStep(stepIndex + 1)
        else finishTour()
      } else if (e.key === 'ArrowLeft' && stepIndex > 0) {
        setTourStep(stepIndex - 1)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [tourOpen, stepIndex, setTourStep, finishTour, skipTour])

  if (!tourOpen || !step) return null

  // Compute safe popover position that stays inside viewport
  const cardW = 360
  const pad = 16
  let popoverStyle: React.CSSProperties = {
    position: 'fixed',
    left: '50%',
    top: '50%',
    transform: 'translate(-50%, -50%)',
    width: cardW,
  }

  if (rect) {
    const spaceRight = window.innerWidth - rect.right
    const spaceLeft = rect.left
    if (spaceRight >= cardW + pad * 2) {
      popoverStyle = {
        position: 'fixed',
        left: Math.min(rect.right + pad, window.innerWidth - cardW - pad),
        top: Math.max(pad, Math.min(rect.top, window.innerHeight - 250)),
        width: cardW,
      }
    } else if (spaceLeft >= cardW + pad * 2) {
      popoverStyle = {
        position: 'fixed',
        left: Math.max(pad, rect.left - cardW - pad),
        top: Math.max(pad, Math.min(rect.top, window.innerHeight - 250)),
        width: cardW,
      }
    } else {
      popoverStyle = {
        position: 'fixed',
        left: Math.max(pad, Math.min(rect.left, window.innerWidth - cardW - pad)),
        top: Math.min(rect.bottom + pad, window.innerHeight - 250),
        width: cardW,
      }
    }
  }

  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 1200, pointerEvents: 'auto' }}>
      {/* Scrim / Spotlight cutout */}
      {rect ? (
        <div
          style={{
            position: 'fixed',
            left: rect.left - 4,
            top: rect.top - 4,
            width: rect.width + 8,
            height: rect.height + 8,
            borderRadius: 8,
            border: '2px solid var(--color-cinnabar)',
            boxShadow: '0 0 0 9999px rgba(0,0,0,0.62)',
            pointerEvents: 'none',
          }}
        />
      ) : (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.62)' }} />
      )}

      {/* Tour Popover */}
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Step ${stepIndex + 1} of ${TOUR_STEPS.length}: ${step.title}`}
        style={{
          ...popoverStyle,
          background: 'var(--color-surface)',
          border: '1px solid var(--color-cinnabar)',
          borderRadius: 12,
          padding: '1.1rem 1.25rem',
          boxShadow: '0 20px 50px rgba(0,0,0,0.55)',
          color: 'var(--color-ink)',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.65rem',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 10.5, fontWeight: 700, letterSpacing: '0.08em', color: 'var(--color-cinnabar)' }}>
          <span>STEP {stepIndex + 1} OF {TOUR_STEPS.length}</span>
          <button type="button" onClick={skipTour} style={{ background: 'none', border: 'none', color: 'var(--color-ink-muted)', cursor: 'pointer', fontSize: 11 }}>
            Skip tour
          </button>
        </div>

        <h3 style={{ margin: 0, fontSize: 16 }}>{step.title}</h3>
        <p style={{ margin: 0, fontSize: 12.5, lineHeight: 1.55, color: 'var(--color-ink-muted)' }}>{step.description}</p>
        <div style={{ fontSize: 11.5, color: 'var(--color-ink)', background: 'rgba(220,76,46,0.08)', borderLeft: '2px solid var(--color-cinnabar)', padding: '0.4rem 0.6rem', borderRadius: '0 4px 4px 0' }}>
          {step.tip}
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 4 }}>
          <div style={{ display: 'flex', gap: 4 }}>
            {TOUR_STEPS.map((s, i) => (
              <span key={s.id} style={{ width: i === stepIndex ? 14 : 6, height: 5, borderRadius: 99, background: i === stepIndex ? 'var(--color-cinnabar)' : 'var(--color-border)' }} />
            ))}
          </div>
          <div style={{ display: 'flex', gap: 6 }}>
            {stepIndex > 0 && (
              <button type="button" className="btn-ghost" style={{ fontSize: 11.5, padding: '0.28rem 0.65rem' }} onClick={() => setTourStep(stepIndex - 1)}>
                ← Back
              </button>
            )}
            <button
              type="button"
              className="btn-cinnabar"
              style={{ fontSize: 11.5, padding: '0.3rem 0.75rem' }}
              onClick={() => (stepIndex < TOUR_STEPS.length - 1 ? setTourStep(stepIndex + 1) : finishTour())}
            >
              {stepIndex < TOUR_STEPS.length - 1 ? 'Next →' : 'Finish Tour'}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
