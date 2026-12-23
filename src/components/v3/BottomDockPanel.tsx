import { X } from 'lucide-react'
import React, { useMemo } from 'react'
import { computeReadability } from '../../lib/v2/diagnostics'
import { useVaultStore } from '../../store/useVaultStore'

interface BottomDockPanelProps {
  open: boolean
  height: number
  onClose: () => void
}

export const BottomDockPanel: React.FC<BottomDockPanelProps> = ({ open, height, onClose }) => {
  const scenes = useVaultStore((s) => s.scenes)
  const openFileInTab = useVaultStore((s) => s.openFileInTab)

  const readability = useMemo(() => computeReadability(scenes), [scenes])
  const totalWords = useMemo(() => scenes.reduce((sum, s) => sum + s.wordCount, 0), [scenes])

  if (!open) return null

  return (
    <div
      style={{
        height,
        flexShrink: 0,
        background: 'var(--color-surface)',
        borderTop: '1px solid var(--color-border)',
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
      }}
    >
      <div style={{ padding: '0.35rem 0.85rem', borderBottom: '1px solid var(--color-border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 11 }}>
        <span style={{ fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.07em', color: 'var(--color-cinnabar)' }}>
          Bottom Dock — Live Diagnostics &amp; Outline
        </span>
        <button type="button" onClick={onClose} className="btn-ghost" style={{ padding: '1px 5px' }} aria-label="Close bottom dock">
          <X size={11} />
        </button>
      </div>
      <div style={{ flex: 1, overflowY: 'auto', padding: '0.6rem 0.85rem', display: 'flex', gap: '1.25rem', fontSize: 11.5 }}>
        <div style={{ minWidth: 190, display: 'flex', flexDirection: 'column', gap: 4 }}>
          <strong style={{ color: 'var(--color-ink-muted)', fontSize: 10, textTransform: 'uppercase' }}>Manuscript</strong>
          <span>Total words: <strong>{totalWords.toLocaleString()}</strong></span>
          <span>Reading Ease: <strong>{readability.fleschReadingEase}</strong></span>
          <span>Grade Level: <strong>{readability.fleschKincaidGrade}</strong></span>
          <span>Adverbs: <strong>{readability.adverbCount}</strong> · Passive: <strong>{readability.passiveVoiceCount}</strong></span>
        </div>
        <div style={{ flex: 1, overflowX: 'auto', display: 'flex', gap: 8, alignItems: 'flex-start' }}>
          {scenes.map((sc) => (
            <button
              key={sc.path}
              type="button"
              onClick={() => openFileInTab('scene', sc.path, sc.frontmatter.title)}
              style={{
                flexShrink: 0,
                width: 170,
                textAlign: 'left',
                padding: '0.45rem 0.6rem',
                borderRadius: 6,
                background: 'var(--color-background)',
                border: '1px solid var(--color-border)',
                color: 'var(--color-ink)',
                cursor: 'pointer',
                fontSize: 11,
              }}
            >
              <div style={{ fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{sc.frontmatter.title}</div>
              <div style={{ fontSize: 10, color: 'var(--color-ink-muted)' }}>{sc.wordCount}w · {sc.frontmatter.status}</div>
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}
