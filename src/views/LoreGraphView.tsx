import { forceCenter, forceLink, forceManyBody, forceSimulation, type SimulationNodeDatum } from 'd3-force'
import React, { useEffect, useMemo, useRef, useState } from 'react'
import { extractLinks, resolveLoreCard } from '../lib/links'
import { getCategoryMeta } from '../lib/types'
import { useVaultStore } from '../store/useVaultStore'

interface GraphNode extends SimulationNodeDatum {
  id: string
  label: string
  kind: 'scene' | 'lore'
  color: string
  degree: number
}

export const LoreGraphView: React.FC = () => {
  const scenes = useVaultStore((s) => s.scenes)
  const loreCards = useVaultStore((s) => s.loreCards)
  const openFileInTab = useVaultStore((s) => s.openFileInTab)
  const setActiveLore = useVaultStore((s) => s.setActiveLore)
  const setActiveView = useVaultStore((s) => s.setActiveView)

  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const [showScenes, setShowScenes] = useState(true)
  const [showOrphans, setShowOrphans] = useState(true)
  const [filterText, setFilterText] = useState('')
  const [hovered, setHovered] = useState<string | null>(null)

  const { nodes, links } = useMemo(() => {
    const nodeMap = new Map<string, GraphNode>()
    for (const c of loreCards) {
      nodeMap.set(c.path, {
        id: c.path,
        label: c.frontmatter.name,
        kind: 'lore',
        color: getCategoryMeta(c.category).color,
        degree: 0,
      })
    }
    if (showScenes) {
      for (const s of scenes) {
        nodeMap.set(s.path, {
          id: s.path,
          label: s.frontmatter.title,
          kind: 'scene',
          color: '#9a9aa2',
          degree: 0,
        })
      }
    }

    const edgeList: Array<{ source: string; target: string }> = []
    const allDocs = [
      ...loreCards.map((c) => ({ path: c.path, body: c.body })),
      ...(showScenes ? scenes.map((s) => ({ path: s.path, body: s.body })) : []),
    ]
    for (const doc of allDocs) {
      if (!nodeMap.has(doc.path)) continue
      for (const l of extractLinks(doc.body)) {
        const target = resolveLoreCard(l.target, loreCards)
        if (target && nodeMap.has(target.path) && target.path !== doc.path) {
          edgeList.push({ source: doc.path, target: target.path })
          nodeMap.get(doc.path)!.degree += 1
          nodeMap.get(target.path)!.degree += 1
        }
      }
    }

    const q = filterText.trim().toLowerCase()
    const filteredNodes = [...nodeMap.values()].filter((n) => {
      if (!showOrphans && n.degree === 0) return false
      if (q && !n.label.toLowerCase().includes(q)) return false
      return true
    })
    const validIds = new Set(filteredNodes.map((n) => n.id))
    const filteredLinks = edgeList.filter((e) => validIds.has(e.source) && validIds.has(e.target))

    return { nodes: filteredNodes, links: filteredLinks }
  }, [scenes, loreCards, showScenes, showOrphans, filterText])

  const positionsRef = useRef<GraphNode[]>([])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const width = canvas.parentElement?.clientWidth || 900
    const height = canvas.parentElement?.clientHeight || 600
    canvas.width = width
    canvas.height = height

    const simNodes = nodes.map((n) => ({ ...n }))
    const simLinks = links.map((l) => ({ ...l }))
    positionsRef.current = simNodes

    const sim = forceSimulation(simNodes)
      .force(
        'link',
        forceLink<GraphNode, { source: string; target: string }>(simLinks)
          .id((d) => d.id)
          .distance(105),
      )
      .force('charge', forceManyBody().strength(-240))
      .force('center', forceCenter(width / 2, height / 2))

    const draw = () => {
      ctx.clearRect(0, 0, width, height)
      // Edges
      ctx.strokeStyle = 'rgba(154,154,162,0.28)'
      ctx.lineWidth = 1.2
      for (const l of simLinks as unknown as Array<{ source: GraphNode; target: GraphNode }>) {
        if (typeof l.source !== 'object' || typeof l.target !== 'object') continue
        const isHi = hovered && (l.source.id === hovered || l.target.id === hovered)
        ctx.strokeStyle = isHi ? '#dc4c2e' : 'rgba(154,154,162,0.25)'
        ctx.lineWidth = isHi ? 2 : 1
        ctx.beginPath()
        ctx.moveTo(l.source.x ?? 0, l.source.y ?? 0)
        ctx.lineTo(l.target.x ?? 0, l.target.y ?? 0)
        ctx.stroke()
      }

      // Nodes
      for (const n of simNodes) {
        const r = 6 + Math.min(10, n.degree * 1.4)
        const isHi = hovered === n.id
        ctx.beginPath()
        ctx.arc(n.x ?? 0, n.y ?? 0, isHi ? r + 3 : r, 0, Math.PI * 2)
        ctx.fillStyle = n.color
        ctx.fill()
        if (isHi) {
          ctx.strokeStyle = '#ffffff'
          ctx.lineWidth = 2
          ctx.stroke()
        }
        ctx.fillStyle = '#e8e8ea'
        ctx.font = '11px system-ui, sans-serif'
        ctx.textAlign = 'center'
        ctx.fillText(n.label, n.x ?? 0, (n.y ?? 0) + r + 13)
      }
    }

    sim.on('tick', draw)
    return () => {
      sim.stop()
    }
  }, [nodes, links, hovered])

  const findNodeAt = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current
    if (!canvas) return null
    const rect = canvas.getBoundingClientRect()
    const x = clientX - rect.left
    const y = clientY - rect.top
    for (const n of positionsRef.current) {
      const dx = (n.x ?? 0) - x
      const dy = (n.y ?? 0) - y
      if (Math.hypot(dx, dy) <= 16) return n
    }
    return null
  }

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
      <div style={{ padding: '0.65rem 1.25rem', borderBottom: '1px solid var(--color-border)', background: 'var(--color-surface)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
        <div>
          <strong style={{ fontSize: 13 }}>Force-Directed Lore Graph</strong>
          <span style={{ fontSize: 11, color: 'var(--color-ink-muted)', marginLeft: 10 }}>
            {nodes.length} nodes · {links.length} links · Click any node to open
          </span>
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <input className="cinnabar-input" placeholder="Filter nodes…" value={filterText} onChange={(e) => setFilterText(e.target.value)} style={{ width: 170, fontSize: 12 }} />
          <label style={{ fontSize: 11.5, display: 'flex', alignItems: 'center', gap: 4, color: 'var(--color-ink-muted)' }}>
            <input type="checkbox" checked={showScenes} onChange={(e) => setShowScenes(e.target.checked)} /> Scenes
          </label>
          <label style={{ fontSize: 11.5, display: 'flex', alignItems: 'center', gap: 4, color: 'var(--color-ink-muted)' }}>
            <input type="checkbox" checked={showOrphans} onChange={(e) => setShowOrphans(e.target.checked)} /> Orphans
          </label>
        </div>
      </div>

      <div style={{ flex: 1, position: 'relative', background: 'var(--color-background)' }}>
        <canvas
          ref={canvasRef}
          style={{ width: '100%', height: '100%', display: 'block', cursor: hovered ? 'pointer' : 'grab' }}
          onMouseMove={(e) => {
            const hit = findNodeAt(e.clientX, e.clientY)
            setHovered(hit?.id ?? null)
          }}
          onClick={(e) => {
            const hit = findNodeAt(e.clientX, e.clientY)
            if (!hit) return
            if (hit.kind === 'scene') openFileInTab('scene', hit.id, hit.label)
            else {
              setActiveLore(hit.id, true)
              setActiveView('bible')
            }
          }}
        />
      </div>
    </div>
  )
}
