import { Replace, Search, X } from 'lucide-react'
import React, { useMemo, useState } from 'react'
import { replaceInText, searchVaultScenes } from '../../lib/v2/search'
import { useVaultStore } from '../../store/useVaultStore'
import { studioDialog } from '../ui/useStudioDialog'

interface VaultSearchModalProps {
  open: boolean
  onClose: () => void
}

export const VaultSearchModal: React.FC<VaultSearchModalProps> = ({ open, onClose }) => {
  const scenes = useVaultStore((s) => s.scenes)
  const updateSceneBody = useVaultStore((s) => s.updateSceneBody)
  const flushSceneSave = useVaultStore((s) => s.flushSceneSave)
  const openFileInTab = useVaultStore((s) => s.openFileInTab)

  const [query, setQuery] = useState('')
  const [replacement, setReplacement] = useState('')
  const [caseSensitive, setCaseSensitive] = useState(false)
  const [wholeWord, setWholeWord] = useState(false)
  const [useRegex, setUseRegex] = useState(false)
  const [msg, setMsg] = useState('')

  const hits = useMemo(
    () => searchVaultScenes(scenes, query, { caseSensitive, wholeWord, useRegex }),
    [scenes, query, caseSensitive, wholeWord, useRegex],
  )

  if (!open) return null

  const handleReplaceAll = async () => {
    if (!query || hits.length === 0) return
    const ok = await studioDialog.confirm(
      'Replace Across Vault',
      `Replace ${hits.length} match(es) for "${query}" across manuscript scenes?`,
      { confirmText: 'Replace All', destructive: true },
    )
    if (!ok) return
    const touched = new Set(hits.map((h) => h.scenePath))
    for (const sc of scenes) {
      if (!touched.has(sc.path)) continue
      const next = replaceInText(sc.body, query, replacement, { caseSensitive, wholeWord, useRegex })
      updateSceneBody(sc.path, next)
      await flushSceneSave(sc.path)
    }
    setMsg(`Replaced ${hits.length} match(es) in ${touched.size} scene(s).`)
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Vault Find and Replace"
      onClick={onClose}
      style={{ position: 'fixed', inset: 0, zIndex: 1100, background: 'rgba(0,0,0,0.6)', display: 'flex', alignItems: 'flex-start', justifyContent: 'center', paddingTop: '8vh' }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{ width: 640, maxWidth: 'calc(100vw - 2rem)', maxHeight: '78vh', display: 'flex', flexDirection: 'column', background: 'var(--color-surface)', border: '1px solid var(--color-border)', borderRadius: 12, overflow: 'hidden', boxShadow: '0 24px 60px rgba(0,0,0,0.55)' }}
      >
        <div style={{ padding: '0.75rem 1rem', borderBottom: '1px solid var(--color-border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <strong style={{ fontSize: 13, display: 'flex', alignItems: 'center', gap: 6 }}>
            <Search size={14} color="var(--color-cinnabar)" /> Vault-Wide Find &amp; Replace (Ctrl+Shift+F)
          </strong>
          <button type="button" onClick={onClose} className="btn-ghost" style={{ padding: 3 }}><X size={13} /></button>
        </div>

        <div style={{ padding: '0.85rem 1rem', display: 'flex', flexDirection: 'column', gap: 8, borderBottom: '1px solid var(--color-border)' }}>
          <input className="cinnabar-input" placeholder="Find (supports regex when enabled)…" value={query} onChange={(e) => setQuery(e.target.value)} autoFocus />
          <div style={{ display: 'flex', gap: 8 }}>
            <input className="cinnabar-input" style={{ flex: 1 }} placeholder="Replace with…" value={replacement} onChange={(e) => setReplacement(e.target.value)} />
            <button type="button" className="btn-cinnabar" onClick={() => void handleReplaceAll()}>
              <Replace size={12} /> Replace All ({hits.length})
            </button>
          </div>
          <div style={{ display: 'flex', gap: 14, fontSize: 11.5, color: 'var(--color-ink-muted)' }}>
            <label><input type="checkbox" checked={caseSensitive} onChange={(e) => setCaseSensitive(e.target.checked)} /> Match case</label>
            <label><input type="checkbox" checked={wholeWord} onChange={(e) => setWholeWord(e.target.checked)} /> Whole word</label>
            <label><input type="checkbox" checked={useRegex} onChange={(e) => setUseRegex(e.target.checked)} /> Regex</label>
            {msg && <span style={{ color: 'var(--color-jade)', marginLeft: 'auto' }}>{msg}</span>}
          </div>
        </div>

        <div style={{ flex: 1, overflowY: 'auto', padding: '0.6rem 1rem' }}>
          {query && hits.length === 0 && (
            <div style={{ fontSize: 12, color: 'var(--color-ink-muted)', padding: '1rem 0' }}>No matches found.</div>
          )}
          {hits.map((h, i) => (
            <div
              key={`${h.scenePath}-${h.index}-${i}`}
              onClick={() => {
                openFileInTab('scene', h.scenePath, h.sceneTitle)
                onClose()
              }}
              style={{ padding: '0.5rem 0.65rem', borderRadius: 6, background: 'var(--color-background)', border: '1px solid var(--color-border)', marginBottom: 6, cursor: 'pointer', fontSize: 12 }}
            >
              <div style={{ fontWeight: 600, display: 'flex', justifyContent: 'space-between', marginBottom: 2 }}>
                <span>{h.sceneTitle}</span>
                <span style={{ fontSize: 10, color: 'var(--color-cinnabar)' }}>Line {h.lineNumber}</span>
              </div>
              <div style={{ fontSize: 11, color: 'var(--color-ink-muted)', fontFamily: 'var(--font-mono)' }}>{h.snippet}</div>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
