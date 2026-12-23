import {
  BarChart3,
  BookOpen,
  ChevronDown,
  ChevronRight,
  Clock,
  Compass,
  Download,
  FileText,
  FolderOpen,
  GitBranch,
  HelpCircle,
  Layers,
  LayoutGrid,
  Map as MapIcon,
  Network,
  Plus,
  Search,
  Trash2,
  Users,
} from 'lucide-react'
import React, { useCallback, useEffect, useRef, useState } from 'react'
import { pickVaultFolder } from '../lib/storage'
import { LORE_CATEGORIES, type ActiveView, type ManuscriptOrder, type SceneStatus } from '../lib/types'
import { useVaultStore } from '../store/useVaultStore'
import { useOnboarding } from './onboarding/useOnboarding'
import { studioDialog } from './ui/useStudioDialog'

const STATUS_COLOR: Record<SceneStatus, string> = {
  outline: '#6e6e78',
  draft: '#d98a2b',
  revision: '#dc4c2e',
  polished: '#3b8c6e',
}

export const SidebarTree: React.FC = () => {
  const project = useVaultStore((s) => s.project)
  const runtimeMode = useVaultStore((s) => s.runtimeMode)
  const order = useVaultStore((s) => s.order)
  const scenes = useVaultStore((s) => s.scenes)
  const loreCards = useVaultStore((s) => s.loreCards)
  const activeView = useVaultStore((s) => s.activeView)
  const activeTabPath = useVaultStore((s) => s.activeTabPath)
  const reducedGlass = useVaultStore((s) => s.reducedGlass)

  const setActiveView = useVaultStore((s) => s.setActiveView)
  const openFileInTab = useVaultStore((s) => s.openFileInTab)
  const openVault = useVaultStore((s) => s.openVault)
  const createVolume = useVaultStore((s) => s.createVolume)
  const createChapter = useVaultStore((s) => s.createChapter)
  const createScene = useVaultStore((s) => s.createScene)
  const deleteScene = useVaultStore((s) => s.deleteScene)
  const saveOrder = useVaultStore((s) => s.saveOrder)
  const toggleReducedGlass = useVaultStore((s) => s.toggleReducedGlass)
  const setQuickSwitcherOpen = useVaultStore((s) => s.setQuickSwitcherOpen)
  const setHelpOpen = useOnboarding((s) => s.setHelpOpen)

  const [collapsedVols, setCollapsedVols] = useState<Record<string, boolean>>({})
  const [collapsedChs, setCollapsedChs] = useState<Record<string, boolean>>({})
  const [draggingScene, setDraggingScene] = useState<string | null>(null)
  const [dropTarget, setDropTarget] = useState<{ volId: string; chId: string; scenePath?: string; pos: 'before' | 'after' | 'inside' } | null>(null)
  const [lastOrderUndo, setLastOrderUndo] = useState<{ prev: ManuscriptOrder; label: string } | null>(null)
  const expandTimerRef = useRef<number | null>(null)

  const clearExpandTimer = () => {
    if (expandTimerRef.current !== null) {
      window.clearTimeout(expandTimerRef.current)
      expandTimerRef.current = null
    }
  }

  const moveSceneInOrder = useCallback(
    async (scenePath: string, targetVolId: string, targetChId: string, refScenePath?: string, pos: 'before' | 'after' | 'inside' = 'inside') => {
      if (refScenePath && refScenePath === scenePath) return
      const prevOrder: ManuscriptOrder = JSON.parse(JSON.stringify(order))
      const stripped: ManuscriptOrder = {
        volumes: order.volumes.map((v) => ({
          ...v,
          chapters: v.chapters.map((c) => ({
            ...c,
            scenes: c.scenes.filter((p) => p !== scenePath),
          })),
        })),
      }
      const next: ManuscriptOrder = {
        volumes: stripped.volumes.map((v) =>
          v.id !== targetVolId
            ? v
            : {
                ...v,
                chapters: v.chapters.map((c) => {
                  if (c.id !== targetChId) return c
                  const list = [...c.scenes]
                  if (pos === 'inside' || !refScenePath) {
                    list.push(scenePath)
                  } else {
                    const idx = list.indexOf(refScenePath)
                    const insertAt = idx === -1 ? list.length : pos === 'before' ? idx : idx + 1
                    list.splice(insertAt, 0, scenePath)
                  }
                  return { ...c, scenes: list }
                }),
              },
        ),
      }
      await saveOrder(next)
      const movedTitle = scenes.find((s) => s.path === scenePath)?.frontmatter.title || 'Scene'
      setLastOrderUndo({ prev: prevOrder, label: movedTitle })
      studioDialog.notify('Moved Scene', `"${movedTitle}" reordered — use Undo in Manuscript header to revert.`, 'info')
    },
    [order, saveOrder, scenes],
  )

  // Alt+Up / Alt+Down keyboard reordering + Escape to cancel active drag
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && draggingScene) {
        clearExpandTimer()
        setDraggingScene(null)
        setDropTarget(null)
        return
      }
      if (!e.altKey || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') || !activeTabPath) return
      for (const vol of order.volumes) {
        for (const ch of vol.chapters) {
          const idx = ch.scenes.indexOf(activeTabPath)
          if (idx === -1) continue
          const swapIdx = e.key === 'ArrowUp' ? idx - 1 : idx + 1
          if (swapIdx < 0 || swapIdx >= ch.scenes.length) return
          e.preventDefault()
          const targetPath = ch.scenes[swapIdx]
          void moveSceneInOrder(activeTabPath, vol.id, ch.id, targetPath, e.key === 'ArrowUp' ? 'before' : 'after')
          return
        }
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [activeTabPath, draggingScene, moveSceneInOrder, order.volumes])

  const sceneMap = new Map(scenes.map((s) => [s.path, s]))
  const totalWords = scenes.reduce((sum, s) => sum + s.wordCount, 0)

  const handleOpenFolder = async () => {
    const picked = await pickVaultFolder()
    if (picked) await openVault(picked, true)
  }

  const navItems: Array<{ id: ActiveView; label: string; icon: React.ReactNode }> = [
    { id: 'editor', label: 'Manuscript', icon: <FileText size={14} /> },
    { id: 'architecture', label: 'Story Architecture', icon: <Compass size={14} /> },
    { id: 'bible', label: 'World Bible', icon: <BookOpen size={14} /> },
    { id: 'plot', label: 'Plot Board', icon: <LayoutGrid size={14} /> },
    { id: 'canvas', label: 'Spatial Canvas', icon: <Layers size={14} /> },
    { id: 'graph', label: 'Lore Graph', icon: <Network size={14} /> },
    { id: 'relationships', label: 'Relationships', icon: <Users size={14} /> },
    { id: 'maps', label: 'World Maps', icon: <MapIcon size={14} /> },
    { id: 'timeline', label: 'Timelines', icon: <Clock size={14} /> },
    { id: 'analytics', label: 'Analytics', icon: <BarChart3 size={14} /> },
    { id: 'export', label: 'Export & Git', icon: <Download size={14} /> },
  ]

  return (
    <aside
      data-tour="sidebar-manuscript"
      style={{
        width: '100%',
        background: 'var(--color-surface)',
        borderRight: '1px solid var(--color-border)',
        display: 'flex',
        flexDirection: 'column',
        height: '100%',
      }}
    >
      {/* Brand / Project Header */}
      <div style={{ padding: '0.85rem 0.9rem', borderBottom: '1px solid var(--color-border)' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <span style={{ width: 9, height: 9, borderRadius: '50%', background: 'var(--color-cinnabar)', display: 'inline-block' }} />
            <span style={{ fontWeight: 700, fontSize: 13, letterSpacing: '0.03em' }}>
              {project?.title || 'Cinnabar Studio'}
            </span>
          </div>
          <span
            style={{
              fontSize: 9,
              fontWeight: 700,
              letterSpacing: '0.06em',
              padding: '2px 5px',
              borderRadius: 4,
              background: 'var(--color-surface-hover)',
              color: runtimeMode === 'tauri' ? 'var(--color-jade)' : 'var(--color-amber)',
            }}
          >
            {runtimeMode === 'tauri' ? 'DISK' : 'DEMO'}
          </span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 11, color: 'var(--color-ink-muted)', marginBottom: 8 }}>
          <span>{totalWords.toLocaleString()} words</span>
          <span>{loreCards.length} lore cards</span>
        </div>

        <div style={{ display: 'flex', gap: 6 }}>
          <button type="button" onClick={() => setQuickSwitcherOpen(true)} className="btn-ghost" style={{ flex: 1, justifyContent: 'center', fontSize: 11, padding: '0.3rem 0.5rem' }}>
            <Search size={12} /> Jump (Ctrl+O)
          </button>
          {runtimeMode === 'tauri' && (
            <button type="button" onClick={() => void handleOpenFolder()} className="btn-ghost" style={{ padding: '0.3rem 0.45rem' }} title="Open Novel Folder">
              <FolderOpen size={12} />
            </button>
          )}
        </div>
      </div>

      {/* Studio Views Navigation */}
      <div data-tour="nav-visual-views" style={{ padding: '0.5rem', borderBottom: '1px solid var(--color-border)', display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 2 }}>
        {navItems.map((item) => {
          const active = activeView === item.id
          return (
            <button
              key={item.id}
              type="button"
              data-tour={item.id === 'bible' ? 'nav-world-bible' : item.id === 'export' ? 'nav-export' : undefined}
              onClick={() => setActiveView(item.id)}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                padding: '0.34rem 0.5rem',
                borderRadius: 5,
                border: 'none',
                cursor: 'pointer',
                fontSize: 11.5,
                fontWeight: active ? 600 : 400,
                textAlign: 'left',
                background: active ? 'rgba(220,76,46,0.14)' : 'transparent',
                color: active ? 'var(--color-cinnabar)' : 'var(--color-ink-muted)',
              }}
            >
              {item.icon}
              <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{item.label}</span>
            </button>
          )
        })}
      </div>

      {/* Scrollable Manuscript Tree & Lore Summary */}
      <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: '0.6rem 0.5rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0.2rem 0.4rem 0.4rem', gap: 6 }}>
          <span style={{ fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em', color: 'var(--color-ink-muted)' }}>
            Manuscript
          </span>
          <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
            {lastOrderUndo && (
              <button
                type="button"
                className="btn-ghost"
                style={{ fontSize: 10, padding: '1px 6px', minHeight: 22, color: 'var(--color-cinnabar)' }}
                onClick={async () => {
                  await saveOrder(lastOrderUndo.prev)
                  setLastOrderUndo(null)
                  studioDialog.notify('Undo Move', 'Restored previous scene order.', 'success')
                }}
                title={`Undo moving "${lastOrderUndo.label}"`}
              >
                Undo
              </button>
            )}
            <button
              type="button"
              onClick={async () => {
                const title = await studioDialog.prompt('New Volume', 'Volume title', `Volume ${order.volumes.length + 1}`)
                if (title) void createVolume(title)
              }}
              style={{ background: 'none', border: 'none', color: 'var(--color-ink-muted)', cursor: 'pointer', padding: 4 }}
              title="New Volume"
            >
              <Plus size={13} />
            </button>
          </div>
        </div>

        {order.volumes.map((vol) => {
          const vCollapsed = collapsedVols[vol.id]
          return (
            <div key={vol.id} style={{ marginBottom: 6 }}>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '0.28rem 0.35rem',
                  borderRadius: 5,
                  cursor: 'pointer',
                  fontSize: 12,
                  fontWeight: 600,
                  color: 'var(--color-ink)',
                }}
                onClick={() => setCollapsedVols((s) => ({ ...s, [vol.id]: !s[vol.id] }))}
              >
                <span style={{ display: 'flex', alignItems: 'center', gap: 4, minWidth: 0 }}>
                  {vCollapsed ? <ChevronRight size={13} /> : <ChevronDown size={13} />}
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{vol.title}</span>
                </span>
                <button
                  type="button"
                  onClick={async (e) => {
                    e.stopPropagation()
                    const t = await studioDialog.prompt('New Chapter', 'Chapter title', `Chapter ${vol.chapters.length + 1}`)
                    if (t) void createChapter(vol.id, t)
                  }}
                  style={{ background: 'none', border: 'none', color: 'var(--color-ink-muted)', cursor: 'pointer', padding: 2 }}
                  title="Add Chapter"
                >
                  <Plus size={12} />
                </button>
              </div>

              {!vCollapsed && (
                <div style={{ paddingLeft: 10 }}>
                  {vol.chapters.map((ch) => {
                    const cCollapsed = collapsedChs[ch.id]
                    const chWords = ch.scenes.reduce((sum, p) => sum + (sceneMap.get(p)?.wordCount || 0), 0)
                    const isChapterDrop = dropTarget?.volId === vol.id && dropTarget?.chId === ch.id && dropTarget?.pos === 'inside'
                    return (
                      <div key={ch.id} style={{ marginBottom: 4 }}>
                        <div
                          onDragOver={(e) => {
                            if (!draggingScene) return
                            e.preventDefault()
                            setDropTarget({ volId: vol.id, chId: ch.id, pos: 'inside' })
                            if (cCollapsed && expandTimerRef.current === null) {
                              expandTimerRef.current = window.setTimeout(() => {
                                setCollapsedChs((s) => ({ ...s, [ch.id]: false }))
                                expandTimerRef.current = null
                              }, 500)
                            }
                          }}
                          onDragLeave={() => {
                            clearExpandTimer()
                          }}
                          onDrop={(e) => {
                            e.preventDefault()
                            clearExpandTimer()
                            const path = draggingScene || e.dataTransfer.getData('text/plain')
                            if (path) void moveSceneInOrder(path, vol.id, ch.id, undefined, 'inside')
                            setDraggingScene(null)
                            setDropTarget(null)
                          }}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            padding: '0.28rem 0.35rem',
                            borderRadius: 5,
                            cursor: 'pointer',
                            fontSize: 11.5,
                            color: isChapterDrop ? 'var(--color-cinnabar)' : 'var(--color-ink-muted)',
                            background: isChapterDrop ? 'rgba(220,76,46,0.12)' : 'transparent',
                            outline: isChapterDrop ? '1px dashed var(--color-cinnabar)' : 'none',
                          }}
                          onClick={() => setCollapsedChs((s) => ({ ...s, [ch.id]: !s[ch.id] }))}
                        >
                          <span style={{ display: 'flex', alignItems: 'center', gap: 4, minWidth: 0 }}>
                            {cCollapsed ? <ChevronRight size={11} /> : <ChevronDown size={11} />}
                            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{ch.title}</span>
                          </span>
                          <span style={{ display: 'flex', alignItems: 'center', gap: 4, flexShrink: 0 }}>
                            <span style={{ fontSize: 10, opacity: 0.7 }}>{chWords}</span>
                            <button
                              type="button"
                              onClick={async (e) => {
                                e.stopPropagation()
                                const t = await studioDialog.prompt('New Scene', 'Scene title', 'Untitled Scene')
                                if (t) void createScene(vol.id, ch.id, t)
                              }}
                              style={{ background: 'none', border: 'none', color: 'var(--color-ink-muted)', cursor: 'pointer', padding: 1 }}
                              title="Add Scene"
                            >
                              <Plus size={11} />
                            </button>
                          </span>
                        </div>

                        {!cCollapsed && (
                          <div style={{ paddingLeft: 12 }}>
                            {ch.scenes.map((sPath) => {
                              const sc = sceneMap.get(sPath)
                              if (!sc) return null
                              const active = activeTabPath === sc.path && activeView === 'editor'
                              const showBefore = dropTarget?.scenePath === sc.path && dropTarget?.pos === 'before'
                              const showAfter = dropTarget?.scenePath === sc.path && dropTarget?.pos === 'after'
                              const isDragging = draggingScene === sc.path
                              return (
                                <React.Fragment key={sc.path}>
                                  {showBefore && <div className="dnd-drop-line" />}
                                  <div
                                    draggable
                                    onDragStart={(e) => {
                                      e.dataTransfer.setData('text/plain', sc.path)
                                      e.dataTransfer.effectAllowed = 'move'
                                      setDraggingScene(sc.path)
                                    }}
                                    onDragEnd={() => {
                                      clearExpandTimer()
                                      setDraggingScene(null)
                                      setDropTarget(null)
                                    }}
                                    onDragOver={(e) => {
                                      if (!draggingScene || draggingScene === sc.path) return
                                      e.preventDefault()
                                      const rect = e.currentTarget.getBoundingClientRect()
                                      const pos = e.clientY < rect.top + rect.height / 2 ? 'before' : 'after'
                                      setDropTarget({ volId: vol.id, chId: ch.id, scenePath: sc.path, pos })
                                    }}
                                    onDrop={(e) => {
                                      e.preventDefault()
                                      e.stopPropagation()
                                      clearExpandTimer()
                                      const path = draggingScene || e.dataTransfer.getData('text/plain')
                                      const pos = dropTarget?.scenePath === sc.path ? dropTarget.pos : 'after'
                                      if (path && path !== sc.path) void moveSceneInOrder(path, vol.id, ch.id, sc.path, pos)
                                      setDraggingScene(null)
                                      setDropTarget(null)
                                    }}
                                    onClick={(e) => openFileInTab('scene', sc.path, sc.frontmatter.title, e.ctrlKey || e.metaKey)}
                                    title={`${sc.frontmatter.title} — Drag to reorder or press Alt+Up / Alt+Down`}
                                    style={{
                                      display: 'flex',
                                      alignItems: 'center',
                                      justifyContent: 'space-between',
                                      padding: '0.32rem 0.45rem',
                                      minHeight: 28,
                                      borderRadius: 5,
                                      cursor: isDragging ? 'grabbing' : 'pointer',
                                      fontSize: 12,
                                      userSelect: draggingScene ? 'none' : undefined,
                                      opacity: isDragging ? 0.45 : 1,
                                      background: active ? 'rgba(220,76,46,0.14)' : 'transparent',
                                      color: active ? 'var(--color-ink)' : 'var(--color-ink-muted)',
                                      borderLeft: active ? '2px solid var(--color-cinnabar)' : '2px solid transparent',
                                    }}
                                  >
                                    <span style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
                                      <span
                                        style={{
                                          width: 6,
                                          height: 6,
                                          borderRadius: '50%',
                                          background: STATUS_COLOR[sc.frontmatter.status] || '#6e6e78',
                                          flexShrink: 0,
                                        }}
                                        title={sc.frontmatter.status}
                                      />
                                      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                        {sc.frontmatter.title}
                                      </span>
                                    </span>
                                    <span style={{ display: 'flex', alignItems: 'center', gap: 4, flexShrink: 0 }}>
                                      <span style={{ fontSize: 10, opacity: 0.6 }}>{sc.wordCount}</span>
                                      <button
                                        type="button"
                                        onClick={async (e) => {
                                          e.stopPropagation()
                                          const ok = await studioDialog.confirm(
                                            'Delete Scene',
                                            `Delete scene "${sc.frontmatter.title}"? This removes the Markdown file from disk.`,
                                            { confirmText: 'Delete', destructive: true },
                                          )
                                          if (ok) void deleteScene(sc.path)
                                        }}
                                        style={{ background: 'none', border: 'none', color: 'var(--color-ink-muted)', cursor: 'pointer', opacity: 0.5, padding: 2 }}
                                        title="Delete scene"
                                      >
                                        <Trash2 size={10} />
                                      </button>
                                    </span>
                                  </div>
                                  {showAfter && <div className="dnd-drop-line" />}
                                </React.Fragment>
                              )
                            })}
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          )
        })}

        {/* World Bible Quick Counts */}
        <div style={{ marginTop: 14, paddingTop: 10, borderTop: '1px solid var(--color-border)' }}>
          <div style={{ fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em', color: 'var(--color-ink-muted)', padding: '0 0.4rem 0.35rem' }}>
            Story Bible
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 2 }}>
            {LORE_CATEGORIES.map((cat) => {
              const count = loreCards.filter((c) => c.category === cat.id).length
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setActiveView('bible')}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    background: 'none',
                    border: 'none',
                    padding: '0.24rem 0.4rem',
                    borderRadius: 4,
                    cursor: 'pointer',
                    color: 'var(--color-ink-muted)',
                    fontSize: 11,
                  }}
                >
                  <span style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                    <span style={{ width: 6, height: 6, borderRadius: '50%', background: cat.color }} />
                    {cat.label}
                  </span>
                  <span style={{ opacity: 0.65 }}>{count}</span>
                </button>
              )
            })}
          </div>
        </div>
      </div>

      {/* Footer Utility Bar (Theme lives in TopMenuBar -> View & Home -> Settings) */}
      <div style={{ padding: '0.5rem 0.7rem', borderTop: '1px solid var(--color-border)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
        <span style={{ fontSize: 10.5, color: 'var(--color-ink-muted)', fontFamily: 'var(--font-mono)' }}>
          {runtimeMode === 'tauri' ? '● LOCAL DISK' : '● SANDBOX'}
        </span>
        <div style={{ display: 'flex', gap: 4 }}>
          <button
            type="button"
            onClick={toggleReducedGlass}
            className="btn-ghost"
            style={{ padding: '0.28rem 0.45rem', fontSize: 10, borderColor: reducedGlass ? 'var(--color-cinnabar)' : undefined }}
            title="Toggle reduced glass"
          >
            <GitBranch size={11} />
          </button>
          <button
            type="button"
            onClick={() => setHelpOpen(true)}
            className="btn-ghost"
            style={{ padding: '0.28rem 0.45rem', fontSize: 10 }}
            title="Help, Shortcuts & Replay Tour"
          >
            <HelpCircle size={11} />
          </button>
        </div>
      </div>
    </aside>
  )
}
