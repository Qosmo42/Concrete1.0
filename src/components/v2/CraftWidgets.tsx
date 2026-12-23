import React, { useMemo, useState } from 'react'
import { compareRealms, DEFAULT_REALM_TIERS } from '../../lib/v2/templates'
import { useVaultStore } from '../../store/useVaultStore'

export const PowerCalculatorWidget: React.FC = () => {
  const [tierA, setTierA] = useState(1)
  const [tierB, setTierB] = useState(3)
  const cmp = useMemo(() => compareRealms(tierA, tierB), [tierA, tierB])

  return (
    <div style={{ background: 'var(--color-surface)', border: '1px solid var(--color-border)', borderRadius: 10, padding: '0.9rem' }}>
      <div style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.07em', color: 'var(--color-cinnabar)', marginBottom: 8 }}>
        Cultivation / Power-Scaling Calculator
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr auto 1fr', gap: 8, alignItems: 'center', marginBottom: 8 }}>
        <select className="cinnabar-select" value={tierA} onChange={(e) => setTierA(Number(e.target.value))}>
          {DEFAULT_REALM_TIERS.map((t, i) => <option key={t.name} value={i}>{t.name}</option>)}
        </select>
        <span style={{ fontSize: 11, color: 'var(--color-ink-muted)' }}>vs</span>
        <select className="cinnabar-select" value={tierB} onChange={(e) => setTierB(Number(e.target.value))}>
          {DEFAULT_REALM_TIERS.map((t, i) => <option key={t.name} value={i}>{t.name}</option>)}
        </select>
      </div>
      <div style={{ fontSize: 12, color: 'var(--color-ink-muted)' }}>
        Power ratio: <strong style={{ color: 'var(--color-ink)' }}>{cmp.ratio}×</strong> · Lifespan delta:{' '}
        <strong style={{ color: cmp.lifespanDelta >= 0 ? 'var(--color-jade)' : 'var(--color-amber)' }}>
          {cmp.lifespanDelta >= 0 ? `+${cmp.lifespanDelta}` : cmp.lifespanDelta} yrs
        </strong>
      </div>
    </div>
  )
}

export const ForeshadowingPanel: React.FC = () => {
  const scenes = useVaultStore((s) => s.scenes)
  const openFileInTab = useVaultStore((s) => s.openFileInTab)

  const items = scenes.filter((s) => s.frontmatter.promise?.trim() || s.frontmatter.payoff?.trim())
  if (items.length === 0) return null

  return (
    <div style={{ background: 'var(--color-surface)', border: '1px solid var(--color-border)', borderRadius: 10, padding: '0.9rem' }}>
      <div style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.07em', color: 'var(--color-cinnabar)', marginBottom: 8 }}>
        Foreshadowing &amp; Chekhov&apos;s Gun Tracker ({items.length})
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        {items.map((sc) => {
          const paid = Boolean(sc.frontmatter.payoff?.trim())
          return (
            <div key={sc.path} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, padding: '0.45rem 0.6rem', background: 'var(--color-background)', borderRadius: 6, border: '1px solid var(--color-border)', fontSize: 12 }}>
              <div style={{ minWidth: 0 }}>
                <button
                  type="button"
                  onClick={() => openFileInTab('scene', sc.path, sc.frontmatter.title)}
                  style={{ background: 'none', border: 'none', color: 'var(--color-cinnabar)', fontWeight: 600, cursor: 'pointer', padding: 0 }}
                >
                  {sc.frontmatter.title}
                </button>
                <div style={{ fontSize: 11, color: 'var(--color-ink-muted)' }}>
                  {sc.frontmatter.promise ? `Promise: ${sc.frontmatter.promise}` : ''}
                  {sc.frontmatter.payoff ? ` · Payoff: ${sc.frontmatter.payoff}` : ''}
                </div>
              </div>
              <span style={{ fontSize: 10, fontWeight: 700, color: paid ? 'var(--color-jade)' : 'var(--color-amber)', flexShrink: 0 }}>
                {paid ? 'PAID' : 'OPEN'}
              </span>
            </div>
          )
        })}
      </div>
    </div>
  )
}
