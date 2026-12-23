import React, { useMemo } from 'react'
import { computeLineDiff } from '../../lib/v318/diff'
import { StudioModal } from './StudioModal'

interface ConflictDiffModalProps {
  open: boolean
  filePath: string
  localText: string
  diskText: string
  onKeepLocal: () => void
  onLoadDisk: () => void
  onClose: () => void
}

export const ConflictDiffModal: React.FC<ConflictDiffModalProps> = ({
  open,
  filePath,
  localText,
  diskText,
  onKeepLocal,
  onLoadDisk,
  onClose,
}) => {
  const diff = useMemo(() => computeLineDiff(diskText, localText), [diskText, localText])

  return (
    <StudioModal
      open={open}
      title="External Edit Conflict Detected"
      subtitle={filePath}
      maxWidth={680}
      onClose={onClose}
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
        <div
          style={{
            maxHeight: 300,
            overflowY: 'auto',
            background: 'var(--color-background)',
            border: '1px solid var(--color-border)',
            borderRadius: 6,
            padding: '0.6rem',
            fontFamily: 'var(--font-mono)',
            fontSize: 11.5,
          }}
        >
          {diff.map((line, i) => (
            <div
              key={i}
              style={{
                padding: '1px 6px',
                whiteSpace: 'pre-wrap',
                background:
                  line.kind === 'add'
                    ? 'rgba(59,140,110,0.18)'
                    : line.kind === 'del'
                      ? 'rgba(184,50,39,0.2)'
                      : 'transparent',
                color:
                  line.kind === 'add'
                    ? 'var(--color-jade)'
                    : line.kind === 'del'
                      ? 'var(--color-crimson)'
                      : 'var(--color-ink-muted)',
              }}
            >
              {line.kind === 'add' ? '+ ' : line.kind === 'del' ? '- ' : '  '}
              {line.text}
            </div>
          ))}
        </div>
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
          <button type="button" className="btn-ghost" onClick={onLoadDisk}>Load Disk Version</button>
          <button type="button" className="btn-cinnabar" onClick={onKeepLocal}>Keep My Edits</button>
        </div>
      </div>
    </StudioModal>
  )
}
