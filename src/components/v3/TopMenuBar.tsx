import { Minus, Search, Square, X } from 'lucide-react'
import React, { useState } from 'react'
import { isTauriRuntime, pickVaultFolder } from '../../lib/storage'
import { THEME_PRESETS } from '../../lib/theme'
import { checkForUpdates } from '../../lib/updater'
import { BUILTIN_WORKSPACES, type WorkspacePreset } from '../../lib/v3/workspaces'
import { useVaultStore } from '../../store/useVaultStore'
import { useOnboarding } from '../onboarding/useOnboarding'

interface TopMenuBarProps {
  homeOpen?: boolean
  activeWorkspaceId: string
  customWorkspaces: WorkspacePreset[]
  onApplyWorkspace: (ws: WorkspacePreset) => void
  onSaveWorkspace: () => void
  onOpenHome: () => void
  onOpenSearch: () => void
  onToggleScratchpad: () => void
}

export const TopMenuBar: React.FC<TopMenuBarProps> = ({
  homeOpen = false,
  activeWorkspaceId,
  customWorkspaces,
  onApplyWorkspace,
  onSaveWorkspace,
  onOpenHome,
  onOpenSearch,
  onToggleScratchpad,
}) => {
  const project = useVaultStore((s) => s.project)
  const saveStatus = useVaultStore((s) => s.saveStatus)
  const setActiveView = useVaultStore((s) => s.setActiveView)
  const toggleFocusMode = useVaultStore((s) => s.toggleFocusMode)
  const toggleTypewriterMode = useVaultStore((s) => s.toggleTypewriterMode)
  const toggleLeftSidebar = useVaultStore((s) => s.toggleLeftSidebar)
  const toggleRightDrawer = useVaultStore((s) => s.toggleRightDrawer)
  const setTheme = useVaultStore((s) => s.setTheme)
  const setCommandPaletteOpen = useVaultStore((s) => s.setCommandPaletteOpen)
  const openVault = useVaultStore((s) => s.openVault)
  const setHelpOpen = useOnboarding((s) => s.setHelpOpen)
  const startTour = useOnboarding((s) => s.startTour)

  const [openMenu, setOpenMenu] = useState<string | null>(null)
  const allWorkspaces = [...BUILTIN_WORKSPACES, ...customWorkspaces]

  const winAction = async (action: 'minimize' | 'maximize' | 'close') => {
    if (!isTauriRuntime()) return
    const { getCurrentWindow } = await import('@tauri-apps/api/window')
    const win = getCurrentWindow()
    if (action === 'minimize') await win.minimize()
    else if (action === 'maximize') await win.toggleMaximize()
    else await win.close()
  }

  const menus: Record<string, Array<{ label: string; action: () => void }>> = {
    File: [
      { label: 'Home Dashboard', action: onOpenHome },
      { label: 'Open Novel Folder…', action: () => void pickVaultFolder().then((p) => p && openVault(p, true)) },
      { label: 'Export & Backup Studio', action: () => setActiveView('export') },
      { label: 'Story Architecture', action: () => setActiveView('architecture') },
    ],
    Edit: [
      { label: 'Vault Find & Replace (Ctrl+Shift+F)', action: onOpenSearch },
      { label: 'Toggle Scratchpad (Alt+N)', action: onToggleScratchpad },
    ],
    View: [
      { label: 'Focus Mode (F11)', action: toggleFocusMode },
      { label: 'Typewriter Scrolling', action: toggleTypewriterMode },
      { label: 'Toggle Left Sidebar', action: toggleLeftSidebar },
      { label: 'Toggle Right Drawer', action: toggleRightDrawer },
      ...THEME_PRESETS.map((t) => ({ label: `Theme: ${t.label}`, action: () => setTheme(t.id) })),
    ],
    Workspace: [
      ...allWorkspaces.map((ws) => ({ label: ws.name, action: () => onApplyWorkspace(ws) })),
      { label: '+ Save Current Workspace…', action: onSaveWorkspace },
    ],
    Export: [
      { label: 'Open Export Compiler', action: () => setActiveView('export') },
    ],
    Window: [
      { label: 'Minimize', action: () => void winAction('minimize') },
      { label: 'Toggle Maximize', action: () => void winAction('maximize') },
      { label: 'Close Window', action: () => void winAction('close') },
    ],
    Help: [
      { label: 'Replay Spotlight Tour', action: startTour },
      { label: 'Keyboard Shortcuts & Syntax', action: () => setHelpOpen(true) },
      { label: 'Check for Updates…', action: () => void checkForUpdates(false) },
    ],
  }

  return (
    <header
      data-tauri-drag-region
      onMouseLeave={() => setOpenMenu(null)}
      style={{
        height: 34,
        flexShrink: 0,
        background: 'var(--color-surface)',
        borderBottom: '1px solid var(--color-border)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        padding: '0 0 0 0.65rem',
        fontSize: 11.5,
        userSelect: 'none',
        position: 'relative',
        zIndex: 800,
      }}
    >
      {/* Left: Brand Seal + Menus */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
        <button
          type="button"
          onClick={onOpenHome}
          title="Return to Home Dashboard"
          style={{ display: 'flex', alignItems: 'center', gap: 6, background: 'none', border: 'none', cursor: 'pointer', color: 'var(--color-ink)', fontWeight: 700, padding: '0 8px 0 2px', fontSize: 11.5 }}
        >
          <img src="/cinnabar-mark.png" alt="Cinnabar" width={16} height={16} style={{ width: 16, height: 16, objectFit: 'contain' }} />
          Cinnabar
        </button>

        {Object.keys(menus).map((name) => (
          <div key={name} style={{ position: 'relative' }}>
            <button
              type="button"
              onClick={() => setOpenMenu((m) => (m === name ? null : name))}
              style={{
                background: openMenu === name ? 'var(--color-surface-hover)' : 'transparent',
                border: 'none',
                color: openMenu === name ? 'var(--color-ink)' : 'var(--color-ink-muted)',
                padding: '4px 8px',
                borderRadius: 4,
                fontSize: 11.5,
                cursor: 'pointer',
              }}
            >
              {name}
            </button>
            {openMenu === name && (
              <div
                style={{
                  position: 'absolute',
                  top: '100%',
                  left: 0,
                  minWidth: 210,
                  background: 'var(--color-surface)',
                  border: '1px solid var(--color-border)',
                  borderRadius: 6,
                  boxShadow: '0 14px 36px rgba(0,0,0,0.45)',
                  padding: '4px',
                  zIndex: 900,
                }}
              >
                {menus[name].map((item) => (
                  <button
                    key={item.label}
                    type="button"
                    onClick={() => {
                      setOpenMenu(null)
                      item.action()
                    }}
                    style={{
                      display: 'block',
                      width: '100%',
                      textAlign: 'left',
                      background: 'none',
                      border: 'none',
                      color: 'var(--color-ink)',
                      padding: '5px 9px',
                      borderRadius: 4,
                      fontSize: 11.5,
                      cursor: 'pointer',
                    }}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Center: Project + Quick Search */}
      <button
        type="button"
        onClick={() => setCommandPaletteOpen(true)}
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          background: 'var(--color-background)',
          border: '1px solid var(--color-border)',
          color: 'var(--color-ink-muted)',
          borderRadius: 5,
          padding: '2px 10px',
          fontSize: 11,
          cursor: 'pointer',
          minWidth: 220,
          justifyContent: 'center',
        }}
      >
        <Search size={11} />
        <span>{homeOpen ? 'Cinnabar Studio — Home' : `${project?.title || 'Untitled Novel'} — Search (Ctrl+P)`}</span>
      </button>

      {/* Right: Workspace Pills + Status + Native Window Controls */}
      <div style={{ display: 'flex', alignItems: 'center', height: '100%' }}>
        {!homeOpen && (
          <div style={{ display: 'flex', gap: 2, marginRight: 8 }}>
            {BUILTIN_WORKSPACES.map((ws) => (
              <button
                key={ws.id}
                type="button"
                onClick={() => onApplyWorkspace(ws)}
                style={{
                  background: activeWorkspaceId === ws.id ? 'rgba(220,76,46,0.16)' : 'transparent',
                  color: activeWorkspaceId === ws.id ? 'var(--color-cinnabar)' : 'var(--color-ink-muted)',
                  border: 'none',
                  borderRadius: 4,
                  padding: '2px 6px',
                  fontSize: 10.5,
                  fontWeight: activeWorkspaceId === ws.id ? 600 : 400,
                  cursor: 'pointer',
                }}
              >
                {ws.name}
              </button>
            ))}
          </div>
        )}

        <span
          title={`Autosave: ${saveStatus}`}
          style={{ width: 7, height: 7, borderRadius: '50%', marginRight: 8, background: saveStatus === 'saved' ? 'var(--color-jade)' : saveStatus === 'error' ? 'var(--color-crimson)' : 'var(--color-amber)' }}
        />

        <button type="button" onClick={() => void winAction('minimize')} title="Minimize" style={{ width: 38, height: '100%', background: 'none', border: 'none', color: 'var(--color-ink-muted)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <Minus size={12} />
        </button>
        <button type="button" onClick={() => void winAction('maximize')} title="Maximize" style={{ width: 38, height: '100%', background: 'none', border: 'none', color: 'var(--color-ink-muted)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <Square size={10} />
        </button>
        <button type="button" onClick={() => void winAction('close')} title="Close" style={{ width: 40, height: '100%', background: 'none', border: 'none', color: 'var(--color-ink-muted)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <X size={13} />
        </button>
      </div>
    </header>
  )
}
