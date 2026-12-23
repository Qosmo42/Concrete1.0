import { X } from 'lucide-react'
import React, { useEffect } from 'react'
import { useOnboarding } from './useOnboarding'

export const HelpShortcutsModal: React.FC = () => {
  const helpOpen = useOnboarding((s) => s.helpOpen)
  const setHelpOpen = useOnboarding((s) => s.setHelpOpen)
  const startTour = useOnboarding((s) => s.startTour)
  const reopenWizard = useOnboarding((s) => s.reopenWizard)

  useEffect(() => {
    if (!helpOpen) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setHelpOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [helpOpen, setHelpOpen])

  if (!helpOpen) return null

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Help and keyboard shortcuts"
      onClick={() => setHelpOpen(false)}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 1300,
        background: 'rgba(0,0,0,0.65)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '1.5rem',
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%',
          maxWidth: 660,
          maxHeight: '85vh',
          overflowY: 'auto',
          background: 'var(--color-surface)',
          border: '1px solid var(--color-border)',
          borderRadius: 12,
          padding: '1.5rem',
          display: 'flex',
          flexDirection: 'column',
          gap: '1.1rem',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h2 style={{ margin: 0, fontSize: 18 }}>Help, Shortcuts &amp; Vault Guide</h2>
          <button type="button" onClick={() => setHelpOpen(false)} className="btn-ghost" style={{ padding: 4 }}>
            <X size={14} />
          </button>
        </div>

        <div style={{ display: 'flex', gap: 8 }}>
          <button type="button" className="btn-cinnabar" onClick={startTour}>Replay Spotlight Tour</button>
          <button type="button" className="btn-ghost" onClick={reopenWizard}>Open Welcome Wizard</button>
        </div>

        <section>
          <h3 style={{ margin: '0 0 0.5rem', fontSize: 12, textTransform: 'uppercase', letterSpacing: '0.07em', color: 'var(--color-cinnabar)' }}>Keyboard Shortcuts</h3>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6, fontSize: 12 }}>
            {[
              ['Ctrl+P / Ctrl+K', 'Command Palette'],
              ['Ctrl+O', 'Quick File Switcher'],
              ['Ctrl+S', 'Force Save Scene'],
              ['Ctrl+Shift+L', 'Create Lore Card from Selection'],
              ['F11', 'Toggle Focus Mode'],
              ['Esc', 'Exit Focus / Close Modal'],
            ].map(([k, v]) => (
              <div key={k} style={{ display: 'flex', justifyContent: 'space-between', padding: '0.4rem 0.6rem', background: 'var(--color-background)', border: '1px solid var(--color-border)', borderRadius: 6 }}>
                <code style={{ color: 'var(--color-cinnabar)' }}>{k}</code>
                <span style={{ color: 'var(--color-ink-muted)' }}>{v}</span>
              </div>
            ))}
          </div>
        </section>

        <section>
          <h3 style={{ margin: '0 0 0.5rem', fontSize: 12, textTransform: 'uppercase', letterSpacing: '0.07em', color: 'var(--color-cinnabar)' }}>Markdown &amp; Linking Syntax</h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12 }}>
            {[
              ['[[Wei Lin]]', 'WikiLink to any Lore Card'],
              ['[[Wei Lin|Junior Brother]]', 'WikiLink with custom alias'],
              ['{@bible/characters/wei-lin.md}', 'Canonical path mention'],
              [':::secret ... :::', 'Author-only secret (stripped in Reader & Wiki exports)'],
            ].map(([s, d]) => (
              <div key={s} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '0.35rem 0.6rem', background: 'var(--color-background)', border: '1px solid var(--color-border)', borderRadius: 6 }}>
                <code>{s}</code>
                <span style={{ color: 'var(--color-ink-muted)' }}>{d}</span>
              </div>
            ))}
          </div>
        </section>

        <section>
          <h3 style={{ margin: '0 0 0.5rem', fontSize: 12, textTransform: 'uppercase', letterSpacing: '0.07em', color: 'var(--color-cinnabar)' }}>Vault Folder Map</h3>
          <pre style={{ margin: 0, padding: '0.75rem', background: 'var(--color-background)', border: '1px solid var(--color-border)', borderRadius: 6, fontSize: 11.5, color: 'var(--color-ink-muted)', overflowX: 'auto' }}>
{`project.json        # Title, premise, fabula, target words
manuscript/         # Volumes → Chapters → Scenes (.md + _order.json)
bible/              # 10 lore modules (characters, locations, factions…)
plot/               # board.json, strands.json, timelines.json, relationships.json
maps/               # Interactive pin-drop maps (*.map.json)
canvases/           # Infinite spatial boards (*.canvas.json)
snapshots/          # Saved historical scene snapshots`}
          </pre>
        </section>

        <section style={{ paddingTop: '0.75rem', borderTop: '1px solid var(--color-border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12 }}>
          <div>
            <strong style={{ color: 'var(--color-ink)' }}>Credits — Istiak Ahamed</strong>
            <div style={{ fontSize: 11, color: 'var(--color-ink-muted)' }}>Cinnabar Studio v3.2.1 · Local-first, offline-first, open-source writing studio</div>
          </div>
          <a
            href="https://istiakahamed.com"
            target="_blank"
            rel="noreferrer"
            style={{ color: 'var(--color-cinnabar)', textDecoration: 'none', fontWeight: 600 }}
          >
            istiakahamed.com ↗
          </a>
        </section>
      </div>
    </div>
  )
}
