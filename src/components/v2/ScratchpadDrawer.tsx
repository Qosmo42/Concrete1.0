import { StickyNote, X } from 'lucide-react'
import React, { useEffect, useState } from 'react'
import { vaultIO } from '../../lib/storage'
import { useVaultStore } from '../../store/useVaultStore'

interface ScratchpadDrawerProps {
  open: boolean
  onClose: () => void
}

export const ScratchpadDrawer: React.FC<ScratchpadDrawerProps> = ({ open, onClose }) => {
  const vaultPath = useVaultStore((s) => s.vaultPath)
  const [text, setText] = useState('')
  const [saved, setSaved] = useState(true)

  useEffect(() => {
    if (!open || !vaultPath) return
    void vaultIO
      .readFile(vaultPath, 'notes/scratchpad.md')
      .then((content) => setText(content))
      .catch(() => setText('# Author Scratchpad\n\n'))
  }, [open, vaultPath])

  useEffect(() => {
    if (!open || !vaultPath || saved) return
    const id = setTimeout(() => {
      void vaultIO.writeFile(vaultPath, 'notes/scratchpad.md', text).then(() => setSaved(true))
    }, 500)
    return () => clearTimeout(id)
  }, [open, vaultPath, text, saved])

  if (!open) return null

  return (
    <div
      style={{
        position: 'fixed',
        right: 16,
        bottom: 42,
        width: 340,
        height: 360,
        zIndex: 900,
        background: 'var(--color-surface)',
        border: '1px solid var(--color-cinnabar)',
        borderRadius: 10,
        boxShadow: '0 16px 40px rgba(0,0,0,0.5)',
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
      }}
    >
      <div style={{ padding: '0.5rem 0.75rem', borderBottom: '1px solid var(--color-border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <span style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 700 }}>
          <StickyNote size={13} color="var(--color-cinnabar)" /> Scratchpad (Alt+N)
        </span>
        <span style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 10, color: saved ? 'var(--color-jade)' : 'var(--color-amber)' }}>
          {saved ? 'Saved' : 'Saving…'}
          <button type="button" onClick={onClose} style={{ background: 'none', border: 'none', color: 'var(--color-ink-muted)', cursor: 'pointer', padding: 0 }}>
            <X size={13} />
          </button>
        </span>
      </div>
      <textarea
        value={text}
        onChange={(e) => {
          setText(e.target.value)
          setSaved(false)
        }}
        placeholder="Jot sudden plot ideas, dialogue sparks, or reminders…"
        style={{
          flex: 1,
          background: 'var(--color-background)',
          color: 'var(--color-ink)',
          border: 'none',
          padding: '0.75rem',
          fontSize: 12.5,
          fontFamily: 'var(--font-mono)',
          lineHeight: 1.55,
          resize: 'none',
          outline: 'none',
        }}
      />
    </div>
  )
}
