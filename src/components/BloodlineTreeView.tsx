import React, { useMemo } from 'react'
import { getCategoryMeta } from '../lib/types'
import { useVaultStore } from '../store/useVaultStore'

/**
 * Genealogical Bloodline & Faction/Location Hierarchy Tree View (v3.1.8 Phase 04)
 * Auto-derived from `parent` YAML fields and `bloodline` relationship edges.
 */
export const BloodlineTreeView: React.FC = () => {
  const loreCards = useVaultStore((s) => s.loreCards)
  const relationships = useVaultStore((s) => s.relationships)
  const setActiveLore = useVaultStore((s) => s.setActiveLore)
  const setActiveView = useVaultStore((s) => s.setActiveView)

  const roots = useMemo(() => {
    const childSet = new Set<string>()
    for (const c of loreCards) {
      if (c.frontmatter.parent) childSet.add(c.path)
    }
    for (const e of relationships.edges) {
      if (e.kind === 'bloodline' || e.kind === 'master-disciple') {
        childSet.add(e.target)
      }
    }
    return loreCards.filter((c) => !childSet.has(c.path))
  }, [loreCards, relationships.edges])

  const getChildren = (parentPath: string) => {
    const byParent = loreCards.filter((c) => c.frontmatter.parent === parentPath)
    const byEdge = relationships.edges
      .filter((e) => e.source === parentPath && (e.kind === 'bloodline' || e.kind === 'master-disciple'))
      .map((e) => loreCards.find((c) => c.path === e.target))
      .filter((c): c is NonNullable<typeof c> => Boolean(c))
    const seen = new Set<string>()
    return [...byParent, ...byEdge].filter((c) => {
      if (seen.has(c.path)) return false
      seen.add(c.path)
      return true
    })
  }

  const renderNode = (path: string, depth = 0): React.ReactNode => {
    if (depth > 5) return null
    const card = loreCards.find((c) => c.path === path)
    if (!card) return null
    const meta = getCategoryMeta(card.category)
    const children = getChildren(card.path)
    return (
      <div key={`${path}-${depth}`} style={{ marginLeft: depth === 0 ? 0 : 28, marginTop: 8 }}>
        <button
          type="button"
          onClick={() => {
            setActiveLore(card.path, true)
            setActiveView('bible')
          }}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 8,
            padding: '0.45rem 0.8rem',
            borderRadius: 8,
            background: 'var(--color-surface)',
            border: `1.5px solid ${meta.color}`,
            color: 'var(--color-ink)',
            cursor: 'pointer',
            fontSize: 12.5,
            fontWeight: 600,
          }}
        >
          <span style={{ fontSize: 10, color: meta.color, textTransform: 'uppercase' }}>{meta.short}</span>
          <span>{card.frontmatter.name}</span>
          {card.frontmatter.role && (
            <span style={{ fontSize: 11, fontWeight: 400, color: 'var(--color-ink-muted)' }}>· {card.frontmatter.role}</span>
          )}
        </button>
        {children.length > 0 && (
          <div style={{ borderLeft: '2px solid var(--color-border)', paddingLeft: 6, marginLeft: 14 }}>
            {children.map((ch) => renderNode(ch.path, depth + 1))}
          </div>
        )}
      </div>
    )
  }

  return (
    <div style={{ flex: 1, overflowY: 'auto', padding: '1.5rem 2rem', background: 'var(--color-background)' }}>
      <h3 style={{ margin: '0 0 0.4rem', fontSize: 16 }}>Bloodline, Sect &amp; Location Hierarchy</h3>
      <p style={{ margin: '0 0 1.2rem', fontSize: 12, color: 'var(--color-ink-muted)' }}>
        Generated automatically from card <code>parent</code> links plus <code>bloodline</code> and <code>master-disciple</code> edges.
      </p>
      {roots.map((r) => renderNode(r.path, 0))}
    </div>
  )
}
