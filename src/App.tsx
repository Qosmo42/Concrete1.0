import { Columns2, PanelLeft, PanelRight, Search, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { CodeEditorPane } from './components/CodeEditorPane'
import { CommandPalette } from './components/CommandPalette'
import { HelpShortcutsModal } from './components/onboarding/HelpShortcutsModal'
import { SpotlightTour } from './components/onboarding/SpotlightTour'
import { WelcomeWizard } from './components/onboarding/WelcomeWizard'
import { ScratchpadDrawer } from './components/v2/ScratchpadDrawer'
import { VaultSearchModal } from './components/v2/VaultSearchModal'
import { BottomDockPanel } from './components/v3/BottomDockPanel'
import { HomeDashboard } from './components/v3/HomeDashboard'
import { TopMenuBar } from './components/v3/TopMenuBar'
import { StudioDialogHost, studioDialog } from './components/ui/useStudioDialog'
import { StudioErrorBoundary } from './components/ui/StudioErrorBoundary'
import { checkForUpdates } from './lib/updater'
import { loadCustomWorkspaces, saveCustomWorkspaces, type WorkspacePreset } from './lib/v3/workspaces'
import { RightDrawer } from './components/RightDrawer'
import { SidebarTree } from './components/SidebarTree'
import { useVaultStore } from './store/useVaultStore'
import { AnalyticsView } from './views/AnalyticsView'
import { ArchitectureView } from './views/ArchitectureView'
import { ExportView } from './views/ExportView'
import { LoreGraphView } from './views/LoreGraphView'
import { MapsView } from './views/MapsView'
import { PlotBoardView } from './views/PlotBoardView'
import { RelationshipsView } from './views/RelationshipsView'
import { SpatialCanvasView } from './views/SpatialCanvasView'
import { TimelineView } from './views/TimelineView'
import { WorldBibleView } from './views/WorldBibleView'

export function App() {
  const initApp = useVaultStore((s) => s.initApp)
  const isLoading = useVaultStore((s) => s.isLoading)
  const error = useVaultStore((s) => s.error)
  const activeView = useVaultStore((s) => s.activeView)
  const tabs = useVaultStore((s) => s.tabs)
  const activeTabPath = useVaultStore((s) => s.activeTabPath)
  const splitTabPath = useVaultStore((s) => s.splitTabPath)
  const scenes = useVaultStore((s) => s.scenes)
  const leftSidebarOpen = useVaultStore((s) => s.leftSidebarOpen)
  const rightDrawerOpen = useVaultStore((s) => s.rightDrawerOpen)
  const focusMode = useVaultStore((s) => s.focusMode)

  const openFileInTab = useVaultStore((s) => s.openFileInTab)
  const closeTab = useVaultStore((s) => s.closeTab)
  const setSplitTab = useVaultStore((s) => s.setSplitTab)
  const toggleLeftSidebar = useVaultStore((s) => s.toggleLeftSidebar)
  const toggleRightDrawer = useVaultStore((s) => s.toggleRightDrawer)
  const toggleFocusMode = useVaultStore((s) => s.toggleFocusMode)
  const setCommandPaletteOpen = useVaultStore((s) => s.setCommandPaletteOpen)
  const setQuickSwitcherOpen = useVaultStore((s) => s.setQuickSwitcherOpen)
  const setActiveView = useVaultStore((s) => s.setActiveView)
  const setRightDrawerTab = useVaultStore((s) => s.setRightDrawerTab)

  const [scratchpadOpen, setScratchpadOpen] = useState(false)
  const [searchOpen, setSearchOpen] = useState(false)
  const [bottomDockOpen, setBottomDockOpen] = useState(false)
  const [leftWidth, setLeftWidth] = useState(268)
  const [rightWidth, setRightWidth] = useState(316)

  const startResize = (side: 'left' | 'right', e: React.MouseEvent) => {
    e.preventDefault()
    const startX = e.clientX
    const startW = side === 'left' ? leftWidth : rightWidth
    const onMove = (ev: MouseEvent) => {
      const dx = ev.clientX - startX
      if (side === 'left') setLeftWidth(Math.max(190, Math.min(420, startW + dx)))
      else setRightWidth(Math.max(240, Math.min(500, startW - dx)))
    }
    const onUp = () => {
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
    }
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
  }
  // Mandatory v3.2.1 requirement: cold launch ALWAYS opens Home Dashboard first by default
  const [homeOpen, setHomeOpen] = useState(() => {
    if (typeof window === 'undefined') return true
    return window.localStorage.getItem('cinnabar:startupBehavior') !== 'last'
  })
  const [activeWorkspaceId, setActiveWorkspaceId] = useState('drafting')
  const [customWorkspaces, setCustomWorkspaces] = useState<WorkspacePreset[]>(() => loadCustomWorkspaces())

  const applyWorkspace = (ws: WorkspacePreset) => {
    setActiveWorkspaceId(ws.id)
    setHomeOpen(false)
    setActiveView(ws.defaultView)
    setRightDrawerTab(ws.drawerTab)
    if (useVaultStore.getState().leftSidebarOpen !== ws.leftOpen) toggleLeftSidebar()
    if (useVaultStore.getState().rightDrawerOpen !== ws.rightOpen) toggleRightDrawer()
  }

  const handleSaveWorkspace = async () => {
    const name = await studioDialog.prompt('Save Workspace', 'Workspace name', '', 'e.g. Revision Pass')
    if (!name) return
    const st = useVaultStore.getState()
    const ws: WorkspacePreset = {
      id: `custom-${Date.now()}`,
      name,
      leftOpen: st.leftSidebarOpen,
      rightOpen: st.rightDrawerOpen,
      defaultView: st.activeView,
      drawerTab: st.rightDrawerTab,
      custom: true,
    }
    const next = [...customWorkspaces, ws]
    setCustomWorkspaces(next)
    saveCustomWorkspaces(next)
    setActiveWorkspaceId(ws.id)
    studioDialog.notify('Workspace saved', name, 'success')
  }

  useEffect(() => {
    void initApp()
    void checkForUpdates(true)
  }, [initApp])

  // Global keyboard shortcuts (Obsidian-style)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey
      if (mod && (e.key.toLowerCase() === 'p' || e.key.toLowerCase() === 'k')) {
        e.preventDefault()
        setCommandPaletteOpen(true)
      } else if (mod && e.key.toLowerCase() === 'o') {
        e.preventDefault()
        setQuickSwitcherOpen(true)
      } else if (mod && e.shiftKey && e.key.toLowerCase() === 'f') {
        e.preventDefault()
        setSearchOpen(true)
      } else if (mod && e.key.toLowerCase() === 'j') {
        e.preventDefault()
        setBottomDockOpen((v) => !v)
      } else if (e.altKey && e.key.toLowerCase() === 'n') {
        e.preventDefault()
        setScratchpadOpen((v) => !v)
      } else if (e.key === 'F11') {
        e.preventDefault()
        toggleFocusMode()
      } else if (e.key === 'Escape' && focusMode) {
        toggleFocusMode()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [setCommandPaletteOpen, setQuickSwitcherOpen, toggleFocusMode, focusMode])

  const activeScene = scenes.find((s) => s.path === activeTabPath) || scenes[0]
  const splitScene = splitTabPath ? scenes.find((s) => s.path === splitTabPath) : null

  const renderMainContent = () => {
    switch (activeView) {
      case 'architecture':
        return <ArchitectureView />
      case 'bible':
        return <WorldBibleView />
      case 'graph':
        return <LoreGraphView />
      case 'relationships':
        return <RelationshipsView />
      case 'maps':
        return <MapsView />
      case 'timeline':
        return <TimelineView />
      case 'canvas':
        return <SpatialCanvasView />
      case 'plot':
        return <PlotBoardView />
      case 'analytics':
        return <AnalyticsView />
      case 'export':
        return <ExportView />
      case 'editor':
      default:
        return (
          <div style={{ display: 'flex', flexDirection: 'column', height: '100%', minWidth: 0 }}>
            {/* Multi-Tab Bar */}
            {!focusMode && (
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  background: 'var(--color-surface)',
                  borderBottom: '1px solid var(--color-border)',
                  overflowX: 'auto',
                  minHeight: 34,
                }}
              >
                <div style={{ display: 'flex', flex: 1, minWidth: 0 }}>
                  {tabs.map((tab) => {
                    const active = tab.path === activeTabPath
                    return (
                      <div
                        key={tab.path}
                        onClick={() => openFileInTab(tab.kind, tab.path, tab.title)}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 6,
                          padding: '0.42rem 0.8rem',
                          fontSize: 12,
                          cursor: 'pointer',
                          whiteSpace: 'nowrap',
                          background: active ? 'var(--color-background)' : 'transparent',
                          color: active ? 'var(--color-ink)' : 'var(--color-ink-muted)',
                          borderRight: '1px solid var(--color-border)',
                          borderTop: active ? '2px solid var(--color-cinnabar)' : '2px solid transparent',
                        }}
                      >
                        <span>{tab.title}</span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation()
                            closeTab(tab.path)
                          }}
                          style={{ background: 'none', border: 'none', color: 'inherit', cursor: 'pointer', padding: 0, opacity: 0.65 }}
                        >
                          <X size={11} />
                        </button>
                      </div>
                    )
                  })}
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 4, padding: '0 0.5rem' }}>
                  {scenes.length >= 2 && (
                    <button
                      type="button"
                      onClick={() => {
                        if (splitTabPath) setSplitTab(null)
                        else {
                          const other = scenes.find((s) => s.path !== activeScene?.path)
                          if (other) setSplitTab(other.path)
                        }
                      }}
                      className="btn-ghost"
                      style={{ padding: '2px 6px', borderColor: splitTabPath ? 'var(--color-cinnabar)' : undefined }}
                      title="Toggle split-pane editor"
                    >
                      <Columns2 size={12} />
                    </button>
                  )}
                  <button
                    type="button"
                    data-tour="command-palette-trigger"
                    onClick={() => setCommandPaletteOpen(true)}
                    className="btn-ghost"
                    style={{ padding: '2px 7px', fontSize: 10.5 }}
                    title="Command Palette (Ctrl+P)"
                  >
                    <Search size={11} /> Ctrl+P
                  </button>
                </div>
              </div>
            )}

            {/* Split / Single Editor */}
            <div style={{ flex: 1, display: 'flex', minHeight: 0, minWidth: 0 }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                {activeScene ? (
                  <CodeEditorPane scene={activeScene} />
                ) : (
                  <div style={{ padding: '3rem', textAlign: 'center', color: 'var(--color-ink-muted)', fontSize: 14 }}>
                    Select or create a scene in the Manuscript tree to start writing.
                  </div>
                )}
              </div>
              {splitScene && (
                <div style={{ flex: 1, minWidth: 0, borderLeft: '1px solid var(--color-border)' }}>
                  <CodeEditorPane scene={splitScene} isSplit onCloseSplit={() => setSplitTab(null)} />
                </div>
              )}
            </div>
          </div>
        )
    }
  }

  if (isLoading && scenes.length === 0) {
    return (
      <div style={{ height: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'var(--color-background)', color: 'var(--color-ink-muted)', fontSize: 14 }}>
        Opening Cinnabar Studio…
      </div>
    )
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', width: '100vw', height: '100vh', overflow: 'hidden', background: 'var(--color-background)', color: 'var(--color-ink)' }}>
      {!focusMode && (
        <TopMenuBar
          homeOpen={homeOpen}
          activeWorkspaceId={activeWorkspaceId}
          customWorkspaces={customWorkspaces}
          onApplyWorkspace={applyWorkspace}
          onSaveWorkspace={() => void handleSaveWorkspace()}
          onOpenHome={() => setHomeOpen(true)}
          onOpenSearch={() => setSearchOpen(true)}
          onToggleScratchpad={() => setScratchpadOpen((v) => !v)}
        />
      )}

      {homeOpen ? (
        <HomeDashboard onEnterStudio={() => setHomeOpen(false)} />
      ) : (
        <div style={{ display: 'flex', flex: 1, minHeight: 0, overflow: 'hidden' }}>
      {!focusMode && leftSidebarOpen && (
        <>
          <div style={{ width: leftWidth, flexShrink: 0, display: 'flex', minHeight: 0 }}>
            <SidebarTree />
          </div>
          <div
            role="separator"
            aria-orientation="vertical"
            title="Drag to resize sidebar (double-click to reset)"
            onMouseDown={(e) => startResize('left', e)}
            onDoubleClick={() => setLeftWidth(268)}
            style={{ width: 4, cursor: 'col-resize', background: 'transparent', flexShrink: 0 }}
          />
        </>
      )}

      <main style={{ flex: 1, minWidth: 0, minHeight: 0, overflow: 'hidden', display: 'flex', flexDirection: 'column', position: 'relative' }}>
        {error && (
          <div style={{ background: 'rgba(184,50,39,0.2)', borderBottom: '1px solid var(--color-crimson)', padding: '0.35rem 1rem', fontSize: 12, color: 'var(--color-ink)' }}>
            {error}
          </div>
        )}
        <div style={{ flex: 1, minHeight: 0, overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
          <StudioErrorBoundary viewName={activeView}>
            {renderMainContent()}
          </StudioErrorBoundary>
        </div>
        {!focusMode && (
          <BottomDockPanel open={bottomDockOpen} height={160} onClose={() => setBottomDockOpen(false)} />
        )}

        {/* Subtle sidebar toggle buttons in bottom corners */}
        {!focusMode && (
          <>
            <button
              type="button"
              onClick={toggleLeftSidebar}
              title="Toggle Left Sidebar"
              style={{
                position: 'absolute',
                left: 8,
                bottom: 34,
                zIndex: 20,
                background: 'var(--color-surface)',
                border: '1px solid var(--color-border)',
                color: 'var(--color-ink-muted)',
                borderRadius: 5,
                padding: 4,
                cursor: 'pointer',
                opacity: 0.75,
              }}
            >
              <PanelLeft size={13} />
            </button>
            <button
              type="button"
              onClick={toggleRightDrawer}
              title="Toggle Right Drawer"
              style={{
                position: 'absolute',
                right: 8,
                bottom: 34,
                zIndex: 20,
                background: 'var(--color-surface)',
                border: '1px solid var(--color-border)',
                color: 'var(--color-ink-muted)',
                borderRadius: 5,
                padding: 4,
                cursor: 'pointer',
                opacity: 0.75,
              }}
            >
              <PanelRight size={13} />
            </button>
          </>
        )}
      </main>

      {!focusMode && rightDrawerOpen && (
        <>
          <div
            role="separator"
            aria-orientation="vertical"
            title="Drag to resize inspector (double-click to reset)"
            onMouseDown={(e) => startResize('right', e)}
            onDoubleClick={() => setRightWidth(316)}
            style={{ width: 4, cursor: 'col-resize', background: 'transparent', flexShrink: 0 }}
          />
          <div style={{ width: rightWidth, flexShrink: 0, display: 'flex', minHeight: 0 }}>
            <RightDrawer />
          </div>
        </>
      )}
        </div>
      )}
      <CommandPalette />
      <WelcomeWizard />
      <SpotlightTour />
      <HelpShortcutsModal />
      <ScratchpadDrawer open={scratchpadOpen} onClose={() => setScratchpadOpen(false)} />
      <VaultSearchModal open={searchOpen} onClose={() => setSearchOpen(false)} />
      <StudioDialogHost />
    </div>
  )
}

export default App
