import React, { useEffect, useState } from 'react'
import { THEME_PRESETS } from '../../lib/theme'
import { GENRE_PRESETS } from '../../lib/v3/workspaces'
import { useVaultStore } from '../../store/useVaultStore'
import { useOnboarding } from './useOnboarding'

export const WelcomeWizard: React.FC = () => {
  const wizardOpen = useOnboarding((s) => s.wizardOpen)
  const startTour = useOnboarding((s) => s.startTour)
  const skipTour = useOnboarding((s) => s.skipTour)
  const closeWizard = useOnboarding((s) => s.closeWizard)

  const theme = useVaultStore((s) => s.theme)
  const reducedGlass = useVaultStore((s) => s.reducedGlass)
  const setTheme = useVaultStore((s) => s.setTheme)
  const toggleReducedGlass = useVaultStore((s) => s.toggleReducedGlass)
  const createDemoVault = useVaultStore((s) => s.createDemoVault)
  const setActiveView = useVaultStore((s) => s.setActiveView)
  const updateProjectMeta = useVaultStore((s) => s.updateProjectMeta)

  const [step, setStep] = useState<1 | 2>(1)
  const [genre, setGenre] = useState(GENRE_PRESETS[0])
  const [customGenre, setCustomGenre] = useState('')
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    if (!wizardOpen) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') skipTour()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [wizardOpen, skipTour])

  if (!wizardOpen) return null

  const handleGuidedDemo = async () => {
    setLoading(true)
    try {
      await createDemoVault()
      const finalGenre = genre === 'Other (Custom...)' ? customGenre.trim() || 'Custom' : genre
      await updateProjectMeta({ genre: finalGenre })
      setActiveView('editor')
      closeWizard(true)
      setTimeout(() => startTour(), 200)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Welcome to Cinnabar Studio"
      style={{ position: 'fixed', inset: 0, zIndex: 1000, background: 'var(--color-background)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1.5rem' }}
    >
      <div style={{ width: '100%', maxWidth: 820, background: 'var(--color-surface)', border: '1px solid var(--color-border)', borderRadius: 14, padding: '2rem 2.25rem', display: 'flex', flexDirection: 'column', gap: '1.25rem', boxShadow: '0 24px 64px rgba(0,0,0,0.45)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span style={{ width: 10, height: 10, borderRadius: '50%', background: 'var(--color-cinnabar)' }} />
            <span style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.12em', color: 'var(--color-cinnabar)' }}>
              CINNABAR STUDIO v3.2.1
            </span>
          </div>
          <button type="button" className="btn-ghost" style={{ fontSize: 11 }} onClick={skipTour}>
            Skip to Studio
          </button>
        </div>

        {step === 1 ? (
          <>
            <div>
              <h1 style={{ margin: 0, fontSize: 28, fontFamily: 'var(--font-serif)' }}>Choose how you want to start.</h1>
              <p style={{ margin: '0.35rem 0 0', fontSize: 13.5, color: 'var(--color-ink-muted)' }}>
                100% local-first, offline-first. No accounts, no cloud, no AI rewriting your prose.
              </p>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
              <button
                type="button"
                onClick={() => setStep(2)}
                style={{ textAlign: 'left', padding: '1.25rem', borderRadius: 12, cursor: 'pointer', background: 'rgba(220,76,46,0.1)', border: '2px solid var(--color-cinnabar)', color: 'var(--color-ink)', display: 'flex', flexDirection: 'column', gap: 6 }}
              >
                <span style={{ fontSize: 10, fontWeight: 700, color: 'var(--color-cinnabar)', textTransform: 'uppercase' }}>Recommended</span>
                <strong style={{ fontSize: 17 }}>I&apos;m New — Show Me Around</strong>
                <span style={{ fontSize: 12, color: 'var(--color-ink-muted)' }}>
                  Pick your theme &amp; genre, then launch the interactive sandbox demo with real chapters, maps, and graph.
                </span>
              </button>
              <button
                type="button"
                onClick={skipTour}
                style={{ textAlign: 'left', padding: '1.25rem', borderRadius: 12, cursor: 'pointer', background: 'var(--color-background)', border: '1.5px solid var(--color-border)', color: 'var(--color-ink)', display: 'flex', flexDirection: 'column', gap: 6 }}
              >
                <span style={{ fontSize: 10, fontWeight: 700, color: 'var(--color-ink-muted)', textTransform: 'uppercase' }}>Veteran</span>
                <strong style={{ fontSize: 17 }}>I Know Writing Apps — Skip Tour</strong>
                <span style={{ fontSize: 12, color: 'var(--color-ink-muted)' }}>
                  Go straight into the Home Dashboard to create a new novel or open an existing vault folder.
                </span>
              </button>
            </div>
          </>
        ) : (
          <>
            <div>
              <h1 style={{ margin: 0, fontSize: 24, fontFamily: 'var(--font-serif)' }}>Pick your theme &amp; genre.</h1>
              <p style={{ margin: '0.25rem 0 0', fontSize: 13, color: 'var(--color-ink-muted)' }}>All 8 themes preview live right now.</p>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 8 }}>
              {THEME_PRESETS.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTheme(t.id)}
                  style={{
                    textAlign: 'left',
                    padding: '0.65rem 0.75rem',
                    borderRadius: 8,
                    cursor: 'pointer',
                    background: t.tokens.background,
                    color: t.tokens.ink,
                    border: `2px solid ${theme === t.id ? 'var(--color-cinnabar)' : t.tokens.border}`,
                    fontSize: 11.5,
                    fontWeight: 600,
                  }}
                >
                  {t.label}
                </button>
              ))}
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, alignItems: 'center' }}>
              <select className="cinnabar-select" value={genre} onChange={(e) => setGenre(e.target.value)}>
                {GENRE_PRESETS.map((g) => <option key={g} value={g}>{g}</option>)}
              </select>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12 }}>
                <input type="checkbox" checked={reducedGlass} onChange={toggleReducedGlass} />
                Reduced Glass (Solid Surfaces)
              </label>
            </div>
            {genre === 'Other (Custom...)' && (
              <input className="cinnabar-input" placeholder="Enter custom genre…" value={customGenre} onChange={(e) => setCustomGenre(e.target.value)} />
            )}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <button type="button" className="btn-ghost" onClick={() => setStep(1)}>← Back</button>
              <button type="button" className="btn-cinnabar" disabled={loading} onClick={() => void handleGuidedDemo()}>
                {loading ? 'Preparing Demo…' : 'Launch Guided Demo →'}
              </button>
            </div>
          </>
        )}

        {/* Author Credit Footer */}
        <div style={{ paddingTop: '0.75rem', borderTop: '1px solid var(--color-border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 11, color: 'var(--color-ink-muted)' }}>
          <span>Created by <strong style={{ color: 'var(--color-ink)' }}>Istiak Ahamed</strong></span>
          <a
            href="https://istiakahamed.com"
            target="_blank"
            rel="noreferrer"
            style={{ color: 'var(--color-cinnabar)', textDecoration: 'none', fontWeight: 600 }}
          >
            istiakahamed.com ↗
          </a>
        </div>
      </div>
    </div>
  )
}
