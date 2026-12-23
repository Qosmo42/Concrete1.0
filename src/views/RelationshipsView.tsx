import { Background, Controls, MiniMap, ReactFlow, useNodesState, type Connection, type Edge, type Node } from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import { Download, Plus, Trash2 } from 'lucide-react'
import React, { useEffect, useMemo, useState } from 'react'
import { BloodlineTreeView } from '../components/BloodlineTreeView'
import { studioDialog } from '../components/ui/useStudioDialog'
import { saveExportBlob } from '../lib/storage'
import { getCategoryMeta, type RelationKind } from '../lib/types'
import { serializeGraphSvg } from '../lib/v318/nodeRouting'
import { useVaultStore } from '../store/useVaultStore'

const REL_COLOR: Record<RelationKind, string> = {
  ally: '#3b8c6e',
  rival: '#d98a2b',
  'master-disciple': '#c49a3a',
  bloodline: '#dc4c2e',
  secret: '#9a9aa2',
  hostile: '#b83227',
  romantic: '#d45c5c',
  member: '#8f6556',
}

export const RelationshipsView: React.FC = () => {
  const loreCards = useVaultStore((s) => s.loreCards)
  const relationships = useVaultStore((s) => s.relationships)
  const saveRelationships = useVaultStore((s) => s.saveRelationships)
  const setActiveLore = useVaultStore((s) => s.setActiveLore)
  const setActiveView = useVaultStore((s) => s.setActiveView)

  const [kind, setKind] = useState<RelationKind>('rival')
  const [label, setLabel] = useState('')
  const [arcFilter, setArcFilter] = useState('all')
  const [extraNodes, setExtraNodes] = useState<string[]>([])
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null)
  const [subTab, setSubTab] = useState<'web' | 'tree'>('web')
  const [snapGridOn, setSnapGridOn] = useState(true)
  const [ctxMenu, setCtxMenu] = useState<{ x: number; y: number; nodeId: string } | null>(null)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setCtxMenu(null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const visibleEdges = useMemo(
    () => relationships.edges.filter((e) => (arcFilter === 'all' ? true : (e.arc || 'all') === arcFilter)),
    [relationships.edges, arcFilter],
  )

  const nodePaths = useMemo(() => {
    const s = new Set<string>(extraNodes)
    for (const e of visibleEdges) {
      s.add(e.source)
      s.add(e.target)
    }
    if (s.size === 0) {
      loreCards.slice(0, 6).forEach((c) => s.add(c.path))
    }
    return [...s]
  }, [visibleEdges, extraNodes, loreCards])

  const computedNodes: Node[] = useMemo(() => {
    const radius = 210
    return nodePaths.map((path, i) => {
      const card = loreCards.find((c) => c.path === path)
      const angle = (i / Math.max(1, nodePaths.length)) * Math.PI * 2 - Math.PI / 2
      const color = card ? getCategoryMeta(card.category).color : '#9a9aa2'
      return {
        id: path,
        position: { x: 380 + Math.cos(angle) * radius, y: 250 + Math.sin(angle) * radius },
        data: { label: card?.frontmatter.name || path },
        style: {
          background: 'var(--color-surface)',
          border: `2px solid ${color}`,
          color: 'var(--color-ink)',
          borderRadius: 99,
          padding: '8px 16px',
          fontSize: 12.5,
          fontWeight: 600,
          userSelect: 'none' as const,
        },
      }
    })
  }, [nodePaths, loreCards])

  const [nodes, setNodes, onNodesChange] = useNodesState<Node>(computedNodes)

  useEffect(() => {
    setNodes((prev) => {
      const prevMap = new Map(prev.map((n) => [n.id, n.position]))
      return computedNodes.map((n) => ({
        ...n,
        position: prevMap.get(n.id) ?? n.position,
      }))
    })
  }, [computedNodes, setNodes])

  const edges: Edge[] = useMemo(
    () =>
      visibleEdges.map((e) => ({
        id: e.id,
        source: e.source,
        target: e.target,
        label: e.label || e.kind,
        selected: e.id === selectedEdgeId,
        style: { stroke: REL_COLOR[e.kind] || '#dc4c2e', strokeWidth: e.id === selectedEdgeId ? 3 : 2 },
        labelStyle: { fill: '#e8e8ea', fontSize: 10 },
        labelBgStyle: { fill: '#161619' },
      })),
    [visibleEdges, selectedEdgeId],
  )

  // DaVinci-style drag-a-wire from node socket to node socket
  const onConnect = async (conn: Connection) => {
    if (!conn.source || !conn.target || conn.source === conn.target) return
    await saveRelationships([
      ...relationships.edges,
      {
        id: `rel-${Date.now()}`,
        source: conn.source,
        target: conn.target,
        kind,
        label: label.trim() || kind,
        arc: arcFilter === 'all' ? 'vol-01' : arcFilter,
      },
    ])
    setLabel('')
  }

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      <div style={{ padding: '0.65rem 1.25rem', borderBottom: '1px solid var(--color-border)', background: 'var(--color-surface)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
        <div>
          <strong style={{ fontSize: 13 }}>Node-Based Relationship Web</strong>
          <div style={{ display: 'inline-flex', gap: 4, marginLeft: 12 }}>
            <button type="button" className={subTab === 'web' ? 'btn-cinnabar' : 'btn-ghost'} style={{ fontSize: 10.5, padding: '2px 8px' }} onClick={() => setSubTab('web')}>Node Web</button>
            <button type="button" className={subTab === 'tree' ? 'btn-cinnabar' : 'btn-ghost'} style={{ fontSize: 10.5, padding: '2px 8px' }} onClick={() => setSubTab('tree')}>Bloodline Tree</button>
          </div>
        </div>
        <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
          <button
            type="button"
            className={snapGridOn ? 'btn-cinnabar' : 'btn-ghost'}
            style={{ fontSize: 11, minHeight: 28 }}
            onClick={() => setSnapGridOn((v) => !v)}
            title="Toggle 16px snap-to-grid"
          >
            Snap {snapGridOn ? 'ON' : 'OFF'}
          </button>
          <button
            type="button"
            className="btn-ghost"
            style={{ fontSize: 11 }}
            onClick={() => {
              const svg = serializeGraphSvg(
                nodes.map((n) => ({
                  id: n.id,
                  label: String(n.data?.label || n.id),
                  x: Math.round(n.position.x),
                  y: Math.round(n.position.y),
                  color: String((n.style as React.CSSProperties | undefined)?.borderColor || '#dc4c2e'),
                })),
                visibleEdges.map((e) => ({ source: e.source, target: e.target, label: e.label, color: REL_COLOR[e.kind] })),
              )
              void saveExportBlob('relationship-web.svg', svg, 'image/svg+xml;charset=utf-8')
              studioDialog.notify('Exported SVG', 'relationship-web.svg', 'success')
            }}
          >
            <Download size={11} /> SVG
          </button>
          <select className="cinnabar-select" value={arcFilter} onChange={(e) => setArcFilter(e.target.value)} style={{ fontSize: 11.5 }}>
            <option value="all">All Arcs</option>
            <option value="vol-01">Volume I</option>
            <option value="vol-02">Volume II</option>
          </select>
          <select className="cinnabar-select" value={kind} onChange={(e) => setKind(e.target.value as RelationKind)} style={{ fontSize: 11.5 }}>
            {Object.keys(REL_COLOR).map((k) => <option key={k} value={k}>Wire: {k}</option>)}
          </select>
          <input className="cinnabar-input" placeholder="Wire label" value={label} onChange={(e) => setLabel(e.target.value)} style={{ width: 110, fontSize: 11.5 }} />
        </div>
      </div>

      {subTab === 'tree' ? (
        <BloodlineTreeView />
      ) : (
      <div style={{ flex: 1, display: 'flex', minHeight: 0 }}>
        {/* Side Node Palette */}
        <aside style={{ width: 210, borderRight: '1px solid var(--color-border)', background: 'var(--color-surface)', padding: '0.65rem', overflowY: 'auto' }}>
          <div style={{ fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.07em', color: 'var(--color-ink-muted)', marginBottom: 6 }}>
            Entity Palette
          </div>
          {loreCards.map((c) => {
            const onBoard = nodePaths.includes(c.path)
            return (
              <button
                key={c.path}
                type="button"
                disabled={onBoard}
                onClick={() => setExtraNodes((prev) => [...prev, c.path])}
                style={{
                  width: '100%',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '0.35rem 0.5rem',
                  marginBottom: 4,
                  borderRadius: 6,
                  border: '1px solid var(--color-border)',
                  background: onBoard ? 'rgba(220,76,46,0.08)' : 'var(--color-background)',
                  color: 'var(--color-ink)',
                  fontSize: 11.5,
                  cursor: onBoard ? 'default' : 'pointer',
                  opacity: onBoard ? 0.92 : 1,
                }}
              >
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.frontmatter.name}</span>
                {onBoard ? <span style={{ fontSize: 9, color: 'var(--color-jade)', fontWeight: 700 }}>ON</span> : <Plus size={11} />}
              </button>
            )
          })}
        </aside>

        <div style={{ flex: 1, position: 'relative' }} onClick={() => setCtxMenu(null)}>
          <ReactFlow
            nodes={nodes}
            edges={edges}
            onNodesChange={onNodesChange}
            onConnect={(c) => void onConnect(c)}
            onEdgeClick={(_, edge) => setSelectedEdgeId(edge.id)}
            onNodeContextMenu={(e, node) => {
              e.preventDefault()
              setCtxMenu({ x: e.clientX, y: e.clientY, nodeId: node.id })
            }}
            snapToGrid={snapGridOn}
            snapGrid={[16, 16]}
            fitView
          >
            <Background color="#2a2a2f" gap={28} />
            <MiniMap
              nodeColor={(n) => String((n.style as React.CSSProperties | undefined)?.borderColor || '#dc4c2e')}
              maskColor="rgba(13,13,15,0.6)"
              style={{ background: '#161619', border: '1px solid #2a2a2f' }}
            />
            <Controls />
          </ReactFlow>

          {ctxMenu && (
            <div
              onClick={(e) => e.stopPropagation()}
              style={{
                position: 'fixed',
                left: ctxMenu.x,
                top: ctxMenu.y,
                zIndex: 1200,
                minWidth: 170,
                background: 'var(--color-surface)',
                border: '1px solid var(--color-border)',
                borderRadius: 8,
                padding: 4,
                boxShadow: '0 14px 36px rgba(0,0,0,0.55)',
                display: 'flex',
                flexDirection: 'column',
                gap: 2,
              }}
            >
              <button
                type="button"
                className="btn-ghost"
                style={{ justifyContent: 'flex-start', border: 'none', fontSize: 11.5 }}
                onClick={() => {
                  setActiveLore(ctxMenu.nodeId, true)
                  setActiveView('bible')
                  setCtxMenu(null)
                }}
              >
                Open Lore Card
              </button>
              <button
                type="button"
                className="btn-ghost"
                style={{ justifyContent: 'flex-start', border: 'none', fontSize: 11.5 }}
                onClick={() => {
                  void saveRelationships(
                    relationships.edges.filter((ed) => ed.source !== ctxMenu.nodeId && ed.target !== ctxMenu.nodeId),
                  )
                  setCtxMenu(null)
                }}
              >
                Disconnect Wires
              </button>
              <button
                type="button"
                className="btn-ghost"
                style={{ justifyContent: 'flex-start', border: 'none', fontSize: 11.5, color: 'var(--color-crimson)' }}
                onClick={() => {
                  setExtraNodes((prev) => prev.filter((p) => p !== ctxMenu.nodeId))
                  void saveRelationships(
                    relationships.edges.filter((ed) => ed.source !== ctxMenu.nodeId && ed.target !== ctxMenu.nodeId),
                  )
                  setCtxMenu(null)
                }}
              >
                Remove Node
              </button>
            </div>
          )}
        </div>

        {/* Active Edges Inspector */}
        <aside style={{ width: 230, borderLeft: '1px solid var(--color-border)', background: 'var(--color-surface)', padding: '0.75rem', overflowY: 'auto' }}>
          <div style={{ fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.07em', color: 'var(--color-ink-muted)', marginBottom: 8 }}>
            Connections ({visibleEdges.length})
          </div>
          {visibleEdges.map((e) => {
            const sName = loreCards.find((c) => c.path === e.source)?.frontmatter.name || e.source
            const tName = loreCards.find((c) => c.path === e.target)?.frontmatter.name || e.target
            return (
              <div key={e.id} style={{ padding: '0.5rem', borderRadius: 6, background: 'var(--color-background)', border: '1px solid var(--color-border)', borderLeft: `3px solid ${REL_COLOR[e.kind]}`, marginBottom: 6, fontSize: 11.5 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <strong>{e.label}</strong>
                  <button type="button" onClick={() => void saveRelationships(relationships.edges.filter((x) => x.id !== e.id))} style={{ background: 'none', border: 'none', color: 'var(--color-ink-muted)', cursor: 'pointer' }}>
                    <Trash2 size={10} />
                  </button>
                </div>
                <div style={{ color: 'var(--color-ink-muted)', fontSize: 11 }}>{sName} → {tName}</div>
              </div>
            )
          })}
        </aside>
      </div>
      )}
    </div>
  )
}
