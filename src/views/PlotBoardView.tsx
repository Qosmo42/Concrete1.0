import { Plus, Trash2 } from 'lucide-react'
import React, { useEffect, useState } from 'react'
import { studioDialog } from '../components/ui/useStudioDialog'
import type { BoardNode } from '../lib/types'
import { useVaultStore } from '../store/useVaultStore'
import { CoachmarkBanner } from '../components/onboarding/CoachmarkBanner'

const BEAT_TEMPLATES = {
  'three-act': ['Hook', 'Inciting Incident', 'First Plot Point', 'Midpoint Shift', 'All Is Lost', 'Climax', 'Resolution'],
  'save-the-cat': ['Opening Image', 'Catalyst', 'Debate', 'Break into Two', 'Fun and Games', 'Midpoint', 'Bad Guys Close In', 'Dark Night of the Soul', 'Finale'],
  kishotenketsu: ['Ki (Introduction)', 'Sho (Development)', 'Ten (Twist)', 'Ketsu (Conclusion)'],
  'xianxia-arc': ['Inciting Opportunity', 'Gathering / Training', 'Trial / Tournament', 'Betrayal / Crisis', 'Breakthrough', 'Payoff & Aftermath'],
}

export const PlotBoardView: React.FC = () => {
  const board = useVaultStore((s) => s.board)
  const scenes = useVaultStore((s) => s.scenes)
  const saveBoard = useVaultStore((s) => s.saveBoard)
  const openFileInTab = useVaultStore((s) => s.openFileInTab)

  const [mode, setMode] = useState<'kanban' | 'grid'>('kanban')
  const [newTitle, setNewTitle] = useState('')
  const [draggingId, setDraggingId] = useState<string | null>(null)
  const [overCol, setOverCol] = useState<BoardNode['status'] | null>(null)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && draggingId) {
        setDraggingId(null)
        setOverCol(null)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [draggingId])

  const columns: Array<{ id: BoardNode['status']; label: string; color: string }> = [
    { id: 'todo', label: 'Planned / Todo', color: '#9a9aa2' },
    { id: 'in-progress', label: 'Drafting', color: '#d98a2b' },
    { id: 'done', label: 'Completed', color: '#3b8c6e' },
  ]

  const addNode = async (status: BoardNode['status'] = 'todo') => {
    let title = newTitle.trim()
    if (!title) {
      const res = await studioDialog.prompt('Add Plot Beat', 'Beat or card title', '', 'e.g. Ambush at Jade Gate')
      if (!res) return
      title = res
    }
    const next: BoardNode = {
      id: `beat-${Date.now()}`,
      title,
      status,
    }
    await saveBoard({ ...board, nodes: [...board.nodes, next] })
    setNewTitle('')
  }

  const moveNode = (id: string, status: BoardNode['status']) => {
    void saveBoard({
      ...board,
      nodes: board.nodes.map((n) => (n.id === id ? { ...n, status } : n)),
    })
  }

  const applyTemplate = async (key: keyof typeof BEAT_TEMPLATES) => {
    const ok = await studioDialog.confirm(
      'Apply Beat Template',
      `Append ${BEAT_TEMPLATES[key].length} beats from the "${key}" template to your Plot Board?`,
      { confirmText: 'Append Beats' },
    )
    if (!ok) return
    const extra: BoardNode[] = BEAT_TEMPLATES[key].map((b, i) => ({
      id: `tpl-${key}-${Date.now()}-${i}`,
      title: b,
      beat: b,
      status: 'todo',
    }))
    await saveBoard({ ...board, template: key, nodes: [...board.nodes, ...extra] })
  }

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column', overflow: 'hidden', padding: '1.25rem 1.75rem', gap: '1rem' }}>
      <CoachmarkBanner
        id="plot-coachmark"
        title="Plot Board"
        description="The plot board uses a xianxia-arc template with columns for setup, conflict, resolution, and beyond. Drag nodes to reorganize your narrative arc."
        onDismiss={() => {}}
        autoShow={true}
      />
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
        <div>
          <div style={{ fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.1em', color: 'var(--color-cinnabar)' }}>
            Sanderson Craft Plot Board
          </div>
          <h2 style={{ margin: '0.15rem 0 0', fontSize: 22 }}>Promise / Progress / Payoff &amp; Beat Sheet</h2>
        </div>

        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
          <button type="button" className={mode === 'kanban' ? 'btn-cinnabar' : 'btn-ghost'} onClick={() => setMode('kanban')}>Kanban</button>
          <button type="button" className={mode === 'grid' ? 'btn-cinnabar' : 'btn-ghost'} onClick={() => setMode('grid')}>Story Grid</button>
          <select
            className="cinnabar-select"
            style={{ fontSize: 11.5 }}
            defaultValue=""
            onChange={(e) => {
              if (e.target.value) void applyTemplate(e.target.value as keyof typeof BEAT_TEMPLATES)
              e.target.value = ''
            }}
          >
            <option value="">+ Beat Template…</option>
            <option value="xianxia-arc">Progression Fantasy / Xianxia Arc</option>
            <option value="three-act">Three-Act Structure</option>
            <option value="save-the-cat">Save the Cat</option>
            <option value="kishotenketsu">Kishōtenketsu</option>
          </select>
        </div>
      </div>

      {/* Quick Add */}
      <div style={{ display: 'flex', gap: 8, maxWidth: 520 }}>
        <input
          className="cinnabar-input"
          style={{ flex: 1 }}
          placeholder="Add plot beat or foreshadowing card…"
          value={newTitle}
          onChange={(e) => setNewTitle(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') void addNode('todo') }}
        />
        <button type="button" className="btn-cinnabar" onClick={() => void addNode('todo')}>
          <Plus size={13} /> Add Beat
        </button>
      </div>

      {mode === 'kanban' ? (
        <div style={{ flex: 1, minHeight: 0, display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '1rem', overflow: 'hidden', userSelect: draggingId ? 'none' : undefined }}>
          {columns.map((col) => {
            const items = board.nodes.filter((n) => n.status === col.id)
            const isOver = overCol === col.id
            return (
              <div
                key={col.id}
                onDragOver={(e) => {
                  e.preventDefault()
                  setOverCol(col.id)
                }}
                onDragLeave={() => {
                  if (overCol === col.id) setOverCol(null)
                }}
                onDrop={(e) => {
                  e.preventDefault()
                  const id = draggingId || e.dataTransfer.getData('text/plain')
                  if (id) moveNode(id, col.id)
                  setDraggingId(null)
                  setOverCol(null)
                }}
                style={{
                  background: isOver ? 'rgba(220,76,46,0.06)' : 'var(--color-surface)',
                  border: isOver ? '1.5px dashed var(--color-cinnabar)' : '1px solid var(--color-border)',
                  borderRadius: 10,
                  display: 'flex',
                  flexDirection: 'column',
                  minHeight: 0,
                  overflow: 'hidden',
                  transition: 'border-color 0.15s ease, background 0.15s ease',
                }}
              >
                <div style={{ padding: '0.7rem 0.9rem', borderBottom: '1px solid var(--color-border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontWeight: 700, fontSize: 12.5, display: 'flex', alignItems: 'center', gap: 6 }}>
                    <span style={{ width: 8, height: 8, borderRadius: '50%', background: col.color }} />
                    {col.label}
                  </span>
                  <span style={{ fontSize: 11, color: 'var(--color-ink-muted)' }}>{items.length}</span>
                </div>
                <div style={{ flex: 1, minHeight: 120, overflowY: 'auto', padding: '0.75rem', display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {items.length === 0 && (
                    <div
                      style={{
                        minHeight: 120,
                        border: `1.5px dashed ${isOver ? 'var(--color-cinnabar)' : 'var(--color-border)'}`,
                        borderRadius: 8,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontSize: 11.5,
                        color: isOver ? 'var(--color-cinnabar)' : 'var(--color-ink-muted)',
                      }}
                    >
                      Drop beat card here
                    </div>
                  )}
                  {items.map((node) => {
                    const isDragged = draggingId === node.id
                    return (
                    <div
                      key={node.id}
                      draggable
                      onDragStart={(e) => {
                        e.dataTransfer.setData('text/plain', node.id)
                        e.dataTransfer.effectAllowed = 'move'
                        setDraggingId(node.id)
                      }}
                      onDragEnd={() => {
                        setDraggingId(null)
                        setOverCol(null)
                      }}
                      style={{
                        background: 'var(--color-background)',
                        border: `1px solid ${isDragged ? 'var(--color-cinnabar)' : 'var(--color-border)'}`,
                        borderRadius: 8,
                        padding: '0.7rem 0.8rem',
                        cursor: isDragged ? 'grabbing' : 'grab',
                        fontSize: 12.5,
                        opacity: isDragged ? 0.55 : 1,
                        transform: isDragged ? 'scale(0.98)' : undefined,
                        boxShadow: isDragged ? '0 10px 24px rgba(0,0,0,0.4)' : undefined,
                        transition: 'transform 0.15s ease, opacity 0.15s ease, box-shadow 0.15s ease',
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 6, marginBottom: 4 }}>
                        <strong>{node.title}</strong>
                        <button
                          type="button"
                          onClick={() => void saveBoard({ ...board, nodes: board.nodes.filter((x) => x.id !== node.id) })}
                          style={{ background: 'none', border: 'none', color: 'var(--color-ink-muted)', cursor: 'pointer', padding: 0 }}
                        >
                          <Trash2 size={11} />
                        </button>
                      </div>
                      {node.beat && <div style={{ fontSize: 10.5, color: 'var(--color-cinnabar)', marginBottom: 4 }}>{node.beat}</div>}
                      {node.promise && <div style={{ fontSize: 11, color: 'var(--color-ink-muted)' }}><strong>Promise:</strong> {node.promise}</div>}
                      {node.progress && <div style={{ fontSize: 11, color: 'var(--color-ink-muted)' }}><strong>Progress:</strong> {node.progress}</div>}
                      {node.payoff && <div style={{ fontSize: 11, color: 'var(--color-jade)' }}><strong>Payoff:</strong> {node.payoff}</div>}
                      {node.tryFail && <div style={{ fontSize: 11, color: 'var(--color-amber)' }}><strong>Try–Fail:</strong> {node.tryFail}</div>}
                      {node.scenePath && (
                        <button
                          type="button"
                          onClick={() => openFileInTab('scene', node.scenePath!, node.title)}
                          style={{ marginTop: 6, background: 'none', border: 'none', color: 'var(--color-cinnabar)', fontSize: 11, cursor: 'pointer', padding: 0 }}
                        >
                          Open linked scene →
                        </button>
                      )}
                    </div>
                  )})}
                </div>
              </div>
            )
          })}
        </div>
      ) : (
        /* Story Grid Matrix over real manuscript scenes */
        <div style={{ flex: 1, overflow: 'auto', border: '1px solid var(--color-border)', borderRadius: 10 }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
            <thead>
              <tr style={{ background: 'var(--color-surface)', textAlign: 'left', borderBottom: '1px solid var(--color-border)' }}>
                <th style={{ padding: '0.6rem' }}>Scene</th>
                <th style={{ padding: '0.6rem' }}>Status</th>
                <th style={{ padding: '0.6rem' }}>Goal / Conflict / Outcome</th>
                <th style={{ padding: '0.6rem' }}>Promise</th>
                <th style={{ padding: '0.6rem' }}>Progress</th>
                <th style={{ padding: '0.6rem' }}>Payoff</th>
                <th style={{ padding: '0.6rem' }}>Try–Fail</th>
              </tr>
            </thead>
            <tbody>
              {scenes.map((sc) => (
                <tr key={sc.path} style={{ borderBottom: '1px solid var(--color-border)' }}>
                  <td style={{ padding: '0.55rem 0.6rem', fontWeight: 600 }}>
                    <button
                      type="button"
                      onClick={() => openFileInTab('scene', sc.path, sc.frontmatter.title)}
                      style={{ background: 'none', border: 'none', color: 'var(--color-cinnabar)', cursor: 'pointer', padding: 0, fontWeight: 600 }}
                    >
                      {sc.frontmatter.title}
                    </button>
                    <div style={{ fontSize: 10, color: 'var(--color-ink-muted)' }}>{sc.wordCount}w</div>
                  </td>
                  <td style={{ padding: '0.55rem 0.6rem', textTransform: 'uppercase', fontSize: 10 }}>{sc.frontmatter.status}</td>
                  <td style={{ padding: '0.55rem 0.6rem', color: 'var(--color-ink-muted)' }}>
                    {sc.frontmatter.goal || '—'} / {sc.frontmatter.conflict || '—'} / {sc.frontmatter.outcome || '—'}
                  </td>
                  <td style={{ padding: '0.55rem 0.6rem' }}>{sc.frontmatter.promise || '—'}</td>
                  <td style={{ padding: '0.55rem 0.6rem' }}>{sc.frontmatter.progress || '—'}</td>
                  <td style={{ padding: '0.55rem 0.6rem', color: 'var(--color-jade)' }}>{sc.frontmatter.payoff || '—'}</td>
                  <td style={{ padding: '0.55rem 0.6rem', color: 'var(--color-amber)' }}>{sc.frontmatter.try_fail_cycle || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
