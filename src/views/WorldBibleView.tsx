import { BookOpen, Copy, Eye, EyeOff, Pencil, Plus, Trash2 } from 'lucide-react'
import React, { useMemo, useState } from 'react'
import { PowerCalculatorWidget } from '../components/v2/CraftWidgets'
import { studioDialog } from '../components/ui/useStudioDialog'
import { findLinkedMentions } from '../lib/links'
import { computeLoreCompletion } from '../lib/v2/diagnostics'
import { LORE_TEMPLATES } from '../lib/v2/templates'
import {
  getCategoryMeta,
  LORE_CATEGORIES,
  type LoreCategory,
  type LorePanel,
  type LorePanelKind,
} from '../lib/types'
import { useVaultStore } from '../store/useVaultStore'

const PANEL_TEMPLATES: Array<{ kind: LorePanelKind; label: string; defaults: Record<string, string | number> }> = [
  { kind: 'traits', label: 'Core Psychology & Flaws', defaults: { desire: '', fear: '', lie: '', truth: '' } },
  { kind: 'sliders', label: 'Disposition Sliders', defaults: { 'Ruthless vs Merciful': 50, 'Cautious vs Reckless': 50 } },
  { kind: 'interview', label: 'Bibisco Deep Interview', defaults: { physical: '', sociological: '', psychological: '', evolution: '' } },
  { kind: 'progression', label: 'Cultivation / Realm Ladder', defaults: { 'Stage 1': '', 'Stage 2': '', 'Stage 3': '' } },
  { kind: 'rules', label: 'Magic Rules Matrix', defaults: { source: '', cost: '', limitation: '' } },
  { kind: 'quotes', label: 'Voice & Quotes', defaults: { quote: '' } },
]

export const WorldBibleView: React.FC = () => {
  const loreCards = useVaultStore((s) => s.loreCards)
  const scenes = useVaultStore((s) => s.scenes)
  const activeLorePath = useVaultStore((s) => s.activeLorePath)
  const setActiveLore = useVaultStore((s) => s.setActiveLore)
  const createLoreCard = useVaultStore((s) => s.createLoreCard)
  const updateLoreCard = useVaultStore((s) => s.updateLoreCard)
  const deleteLoreCard = useVaultStore((s) => s.deleteLoreCard)
  const openFileInTab = useVaultStore((s) => s.openFileInTab)

  const [selectedCat, setSelectedCat] = useState<LoreCategory | 'all'>('all')
  const [search, setSearch] = useState('')
  const [wikiMode, setWikiMode] = useState(false)
  const [showSecrets, setShowSecrets] = useState(true)
  const [newInfoKey, setNewInfoKey] = useState('')
  const [newInfoVal, setNewInfoVal] = useState('')
  const [newSecret, setNewSecret] = useState('')

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return loreCards.filter((c) => {
      if (selectedCat !== 'all' && c.category !== selectedCat) return false
      if (!q) return true
      return (
        c.frontmatter.name.toLowerCase().includes(q) ||
        (c.frontmatter.role || '').toLowerCase().includes(q) ||
        c.body.toLowerCase().includes(q)
      )
    })
  }, [loreCards, selectedCat, search])

  const active = loreCards.find((c) => c.path === activeLorePath) || filtered[0] || loreCards[0]
  const mentions = useMemo(() => (active ? findLinkedMentions(active, scenes) : []), [active, scenes])

  const handleCreate = async () => {
    const cat: LoreCategory = selectedCat === 'all' ? 'characters' : selectedCat
    const res = await studioDialog.form({
      title: `New ${getCategoryMeta(cat).singular}`,
      confirmText: 'Create Card',
      fields: [
        { key: 'name', label: 'Name', placeholder: `Enter ${getCategoryMeta(cat).singular.toLowerCase()} name…`, required: true },
        { key: 'role', label: 'Role / Archetype (Optional)', placeholder: 'e.g. Protagonist, Sect Elder' },
      ],
    })
    if (!res) return
    const card = await createLoreCard(cat, res.name.trim())
    if (res.role?.trim()) {
      await updateLoreCard(card.path, { ...card.frontmatter, role: res.role.trim() }, card.body)
    }
    setActiveLore(card.path, false)
  }

  const updateFm = (patch: Partial<typeof active.frontmatter>) => {
    if (!active) return
    void updateLoreCard(active.path, { ...active.frontmatter, ...patch }, active.body)
  }

  const addPanel = (tpl: (typeof PANEL_TEMPLATES)[number]) => {
    if (!active) return
    const panel: LorePanel = {
      id: `${tpl.kind}-${Date.now()}`,
      title: tpl.label,
      kind: tpl.kind,
      data: { ...tpl.defaults },
    }
    updateFm({ panels: [...(active.frontmatter.panels || []), panel] })
  }

  // Hierarchy breadcrumb
  const breadcrumbs = useMemo(() => {
    if (!active) return []
    const chain = [active]
    let parentPath = active.frontmatter.parent
    let guard = 0
    while (parentPath && guard < 5) {
      const p = loreCards.find((c) => c.path === parentPath)
      if (!p) break
      chain.unshift(p)
      parentPath = p.frontmatter.parent
      guard++
    }
    return chain
  }, [active, loreCards])

  return (
    <div style={{ display: 'flex', height: '100%', overflow: 'hidden' }}>
      {/* Categories + List */}
      <div style={{ width: 290, flexShrink: 0, borderRight: '1px solid var(--color-border)', display: 'flex', flexDirection: 'column', background: 'var(--color-surface)' }}>
        <div style={{ padding: '0.75rem', borderBottom: '1px solid var(--color-border)', display: 'flex', flexDirection: 'column', gap: 6 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <strong style={{ fontSize: 13 }}>World Bible</strong>
            <button type="button" className="btn-cinnabar" style={{ padding: '3px 8px', fontSize: 11 }} onClick={() => void handleCreate()}>
              <Plus size={12} /> New
            </button>
          </div>
          <input className="cinnabar-input" placeholder="Search lore…" value={search} onChange={(e) => setSearch(e.target.value)} style={{ fontSize: 12 }} />
          <select
            className="cinnabar-select"
            style={{ fontSize: 11 }}
            defaultValue=""
            onChange={async (e) => {
              const tpl = LORE_TEMPLATES.find((t) => t.id === e.target.value)
              e.target.value = ''
              if (!tpl) return
              const name = await studioDialog.prompt(`New ${tpl.name}`, 'Card name', '', `Enter ${tpl.name.toLowerCase()} name…`)
              if (!name) return
              const card = await createLoreCard(tpl.category, name, tpl.body)
              await updateLoreCard(card.path, { ...card.frontmatter, infobox: { ...tpl.infobox } }, tpl.body)
              setActiveLore(card.path, false)
            }}
          >
            <option value="">+ From Template…</option>
            {LORE_TEMPLATES.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 3 }}>
            <button
              type="button"
              onClick={() => setSelectedCat('all')}
              style={{
                fontSize: 10,
                padding: '2px 6px',
                borderRadius: 4,
                border: 'none',
                cursor: 'pointer',
                background: selectedCat === 'all' ? 'var(--color-cinnabar)' : 'var(--color-surface-hover)',
                color: selectedCat === 'all' ? '#fff' : 'var(--color-ink-muted)',
              }}
            >
              All ({loreCards.length})
            </button>
            {LORE_CATEGORIES.map((cat) => {
              const cnt = loreCards.filter((c) => c.category === cat.id).length
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setSelectedCat(cat.id)}
                  style={{
                    fontSize: 10,
                    padding: '2px 6px',
                    borderRadius: 4,
                    border: 'none',
                    cursor: 'pointer',
                    background: selectedCat === cat.id ? cat.color : 'var(--color-surface-hover)',
                    color: selectedCat === cat.id ? '#fff' : 'var(--color-ink-muted)',
                  }}
                >
                  {cat.short} {cnt}
                </button>
              )
            })}
          </div>
        </div>

        <div style={{ flex: 1, overflowY: 'auto', padding: '0.4rem' }}>
          {filtered.map((card) => {
            const meta = getCategoryMeta(card.category)
            const isActive = active?.path === card.path
            return (
              <div
                key={card.path}
                onClick={() => setActiveLore(card.path, false)}
                style={{
                  padding: '0.5rem 0.65rem',
                  borderRadius: 6,
                  cursor: 'pointer',
                  marginBottom: 2,
                  background: isActive ? 'rgba(220,76,46,0.14)' : 'transparent',
                  borderLeft: `3px solid ${isActive ? meta.color : 'transparent'}`,
                }}
              >
                <div style={{ fontSize: 13, fontWeight: 600 }}>{card.frontmatter.name}</div>
                <div style={{ fontSize: 10.5, color: 'var(--color-ink-muted)', display: 'flex', justifyContent: 'space-between' }}>
                  <span>
                    <span style={{ color: meta.color }}>{meta.singular}</span>
                    {card.frontmatter.role ? ` · ${card.frontmatter.role}` : ''}
                  </span>
                  <span style={{ opacity: 0.7 }}>{computeLoreCompletion(card)}%</span>
                </div>
              </div>
            )
          })}
        </div>
      </div>

      {/* Main Editor / Encyclopedia Reader */}
      <div style={{ flex: 1, overflowY: 'auto', padding: '1.75rem 2.25rem' }}>
        {!active ? (
          <div style={{ color: 'var(--color-ink-muted)', fontSize: 14 }}>Create a Lore Card to begin building your world.</div>
        ) : (
          <div style={{ maxWidth: 920, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
            {/* Top Bar */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11, color: 'var(--color-ink-muted)' }}>
                {breadcrumbs.map((b, i) => (
                  <React.Fragment key={b.path}>
                    {i > 0 && <span>/</span>}
                    <button
                      type="button"
                      onClick={() => setActiveLore(b.path, false)}
                      style={{ background: 'none', border: 'none', color: i === breadcrumbs.length - 1 ? getCategoryMeta(active.category).color : 'var(--color-ink-muted)', cursor: 'pointer', fontWeight: i === breadcrumbs.length - 1 ? 700 : 400, padding: 0 }}
                    >
                      {b.frontmatter.name}
                    </button>
                  </React.Fragment>
                ))}
              </div>

              <div style={{ display: 'flex', gap: 6 }}>
                <button
                  type="button"
                  className="btn-ghost"
                  title="Copy Markdown summary (secrets excluded)"
                  onClick={() => {
                    const info = Object.entries(active.frontmatter.infobox || {}).map(([k, v]) => `- **${k}:** ${v}`).join('\n')
                    const md = `# ${active.frontmatter.name}\n${active.frontmatter.role ? `*${active.frontmatter.role}*\n` : ''}\n${info ? `${info}\n\n` : ''}${active.body}`
                    void navigator.clipboard?.writeText(md)
                    studioDialog.notify('Copied summary', `${active.frontmatter.name} (secrets excluded)`, 'success')
                  }}
                >
                  <Copy size={12} /> Copy
                </button>
                <button type="button" className="btn-ghost" onClick={() => setWikiMode((v) => !v)}>
                  {wikiMode ? <><Pencil size={12} /> Studio Edit</> : <><BookOpen size={12} /> Wiki Reader</>}
                </button>
                <button type="button" className="btn-ghost" onClick={() => setShowSecrets((v) => !v)} title="Toggle author secrets">
                  {showSecrets ? <Eye size={12} /> : <EyeOff size={12} />}
                </button>
                <button
                  type="button"
                  className="btn-ghost"
                  onClick={async () => {
                    const ok = await studioDialog.confirm(
                      'Delete Lore Card',
                      `Delete "${active.frontmatter.name}" from your World Bible?`,
                      { confirmText: 'Delete', destructive: true },
                    )
                    if (ok) void deleteLoreCard(active.path)
                  }}
                >
                  <Trash2 size={12} />
                </button>
              </div>
            </div>

            {wikiMode ? (
              /* World Anvil Encyclopedia Reader View */
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 270px', gap: '1.75rem', alignItems: 'start' }}>
                <div>
                  <h1 style={{ margin: '0 0 0.25rem', fontSize: 32, fontFamily: 'var(--font-serif)' }}>{active.frontmatter.name}</h1>
                  <div style={{ fontSize: 13, color: 'var(--color-ink-muted)', marginBottom: '1.5rem' }}>
                    {active.frontmatter.role}
                  </div>
                  <div style={{ fontFamily: 'var(--font-serif)', fontSize: 16.5, lineHeight: 1.85, whiteSpace: 'pre-wrap' }}>
                    {active.body}
                  </div>
                  {(active.frontmatter.panels || []).map((panel) => (
                    <div key={panel.id} style={{ marginTop: '1.5rem', background: 'var(--color-surface)', border: '1px solid var(--color-border)', borderRadius: 8, padding: '1rem' }}>
                      <h3 style={{ margin: '0 0 0.6rem', fontSize: 14, color: 'var(--color-cinnabar)' }}>{panel.title}</h3>
                      {Object.entries(panel.data).map(([k, v]) => (
                        <div key={k} style={{ marginBottom: 8, fontSize: 13 }}>
                          <strong style={{ color: 'var(--color-ink-muted)', textTransform: 'capitalize' }}>{k}: </strong>
                          {panel.kind === 'sliders' && typeof v === 'number' ? (
                            <span>{v} / 100</span>
                          ) : (
                            <span>{String(v)}</span>
                          )}
                        </div>
                      ))}
                    </div>
                  ))}
                  {showSecrets && (active.frontmatter.secrets || []).length > 0 && (
                    <div style={{ marginTop: '1.5rem', borderLeft: '3px solid var(--color-cinnabar)', background: 'rgba(220,76,46,0.08)', padding: '0.9rem 1rem', borderRadius: '0 8px 8px 0' }}>
                      <div style={{ fontSize: 10, fontWeight: 700, color: 'var(--color-cinnabar)', letterSpacing: '0.08em', marginBottom: 6 }}>AUTHOR SECRETS</div>
                      {active.frontmatter.secrets!.map((s, i) => (
                        <div key={i} style={{ fontSize: 13, marginBottom: 4 }}>{s}</div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Right Infobox */}
                <aside style={{ background: 'var(--color-surface)', border: '1px solid var(--color-border)', borderRadius: 10, padding: '1rem' }}>
                  <div style={{ fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em', color: getCategoryMeta(active.category).color, marginBottom: 6 }}>
                    {getCategoryMeta(active.category).singular} Infobox
                  </div>
                  {Object.entries(active.frontmatter.infobox || {}).map(([k, v]) => (
                    <div key={k} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, padding: '5px 0', borderBottom: '1px solid var(--color-border)', fontSize: 12 }}>
                      <span style={{ color: 'var(--color-ink-muted)' }}>{k}</span>
                      <span style={{ textAlign: 'right', fontWeight: 500 }}>{String(v)}</span>
                    </div>
                  ))}
                  {mentions.length > 0 && (
                    <div style={{ marginTop: 14 }}>
                      <div style={{ fontSize: 10, fontWeight: 700, textTransform: 'uppercase', color: 'var(--color-ink-muted)', marginBottom: 6 }}>
                        Appears In ({mentions.length})
                      </div>
                      {mentions.map((m) => (
                        <button
                          key={m.scenePath}
                          type="button"
                          onClick={() => openFileInTab('scene', m.scenePath, m.sceneTitle)}
                          style={{ display: 'block', width: '100%', textAlign: 'left', background: 'none', border: 'none', color: 'var(--color-cinnabar)', fontSize: 12, padding: '2px 0', cursor: 'pointer' }}
                        >
                          {m.sceneTitle} (×{m.occurrences})
                        </button>
                      ))}
                    </div>
                  )}
                </aside>
              </div>
            ) : (
              /* Campfire Modular Studio Edit View */
              <div style={{ display: 'flex', flexDirection: 'column', gap: '1.1rem' }}>
                <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 1fr', gap: 10 }}>
                  <div>
                    <label style={{ fontSize: 10, textTransform: 'uppercase', color: 'var(--color-ink-muted)' }}>Name</label>
                    <input className="cinnabar-input" style={{ width: '100%', fontSize: 16, fontWeight: 700 }} value={active.frontmatter.name} onChange={(e) => updateFm({ name: e.target.value })} />
                  </div>
                  <div>
                    <label style={{ fontSize: 10, textTransform: 'uppercase', color: 'var(--color-ink-muted)' }}>Role / Archetype</label>
                    <input className="cinnabar-input" style={{ width: '100%' }} value={active.frontmatter.role || ''} onChange={(e) => updateFm({ role: e.target.value })} />
                  </div>
                  <div>
                    <label style={{ fontSize: 10, textTransform: 'uppercase', color: 'var(--color-ink-muted)' }}>Birth Tick (Ages)</label>
                    <input
                      type="number"
                      className="cinnabar-input"
                      style={{ width: '100%' }}
                      placeholder="3940201"
                      value={active.frontmatter.birth_tick ?? ''}
                      onChange={(e) => updateFm({ birth_tick: e.target.value ? Number(e.target.value) : undefined })}
                    />
                  </div>
                </div>

                {/* Aliases + Parent */}
                <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: 10 }}>
                  <div>
                    <label style={{ fontSize: 10, textTransform: 'uppercase', color: 'var(--color-ink-muted)' }}>Aliases (comma separated)</label>
                    <input
                      className="cinnabar-input"
                      style={{ width: '100%' }}
                      value={(active.frontmatter.aliases || []).join(', ')}
                      onChange={(e) => updateFm({ aliases: e.target.value.split(',').map((s) => s.trim()).filter(Boolean) })}
                    />
                  </div>
                  <div>
                    <label style={{ fontSize: 10, textTransform: 'uppercase', color: 'var(--color-ink-muted)' }}>Hierarchy Parent</label>
                    <select className="cinnabar-select" style={{ width: '100%' }} value={active.frontmatter.parent || ''} onChange={(e) => updateFm({ parent: e.target.value })}>
                      <option value="">None (Root)</option>
                      {loreCards.filter((c) => c.path !== active.path).map((c) => (
                        <option key={c.path} value={c.path}>{c.frontmatter.name}</option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Infobox Editor */}
                <section style={{ background: 'var(--color-surface)', border: '1px solid var(--color-border)', borderRadius: 10, padding: '0.9rem' }}>
                  <div style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.07em', color: 'var(--color-ink-muted)', marginBottom: 8 }}>
                    Infobox Fields
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 8 }}>
                    {Object.entries(active.frontmatter.infobox || {}).map(([k, v]) => (
                      <div key={k} style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                        <span style={{ width: 140, fontSize: 12, color: 'var(--color-ink-muted)' }}>{k}</span>
                        <input
                          className="cinnabar-input"
                          style={{ flex: 1, fontSize: 12 }}
                          value={String(v)}
                          onChange={(e) => updateFm({ infobox: { ...(active.frontmatter.infobox || {}), [k]: e.target.value } })}
                        />
                        <button
                          type="button"
                          className="btn-ghost"
                          style={{ padding: '2px 6px' }}
                          onClick={() => {
                            const next = { ...(active.frontmatter.infobox || {}) }
                            delete next[k]
                            updateFm({ infobox: next })
                          }}
                        >
                          ×
                        </button>
                      </div>
                    ))}
                  </div>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <input className="cinnabar-input" placeholder="Key (e.g., Realm)" value={newInfoKey} onChange={(e) => setNewInfoKey(e.target.value)} style={{ width: 150, fontSize: 12 }} />
                    <input className="cinnabar-input" placeholder="Value" value={newInfoVal} onChange={(e) => setNewInfoVal(e.target.value)} style={{ flex: 1, fontSize: 12 }} />
                    <button
                      type="button"
                      className="btn-ghost"
                      onClick={() => {
                        if (!newInfoKey.trim()) return
                        updateFm({ infobox: { ...(active.frontmatter.infobox || {}), [newInfoKey.trim()]: newInfoVal } })
                        setNewInfoKey('')
                        setNewInfoVal('')
                      }}
                    >
                      + Field
                    </button>
                  </div>
                </section>

                {/* Freeform Lore Body */}
                <div>
                  <label style={{ display: 'block', fontSize: 10, textTransform: 'uppercase', color: 'var(--color-ink-muted)', marginBottom: 4 }}>Lore Article (Markdown + [[WikiLinks]])</label>
                  <textarea
                    rows={8}
                    className="cinnabar-textarea"
                    style={{ width: '100%', fontFamily: 'var(--font-serif)', fontSize: 15, lineHeight: 1.7 }}
                    value={active.body}
                    onChange={(e) => void updateLoreCard(active.path, active.frontmatter, e.target.value)}
                  />
                </div>

                {/* Modular Campfire / Bibisco Panels */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 6 }}>
                    <strong style={{ fontSize: 12, textTransform: 'uppercase', letterSpacing: '0.07em', color: 'var(--color-ink-muted)' }}>
                      Modular Panels
                    </strong>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                      {PANEL_TEMPLATES.map((tpl) => (
                        <button key={tpl.kind} type="button" className="btn-ghost" style={{ fontSize: 10.5, padding: '2px 7px' }} onClick={() => addPanel(tpl)}>
                          + {tpl.label.split(' ')[0]}
                        </button>
                      ))}
                    </div>
                  </div>

                  {(active.frontmatter.panels || []).map((panel, pIdx) => (
                    <section key={panel.id} style={{ background: 'var(--color-surface)', border: '1px solid var(--color-border)', borderRadius: 10, padding: '0.9rem' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                        <strong style={{ fontSize: 13, color: 'var(--color-cinnabar)' }}>{panel.title}</strong>
                        <div style={{ display: 'flex', gap: 4 }}>
                          {pIdx > 0 && (
                            <button
                              type="button"
                              className="btn-ghost"
                              style={{ padding: '2px 6px', fontSize: 10 }}
                              title="Move panel up"
                              onClick={() => {
                                const next = [...(active.frontmatter.panels || [])]
                                ;[next[pIdx - 1], next[pIdx]] = [next[pIdx], next[pIdx - 1]]
                                updateFm({ panels: next })
                              }}
                            >
                              ↑
                            </button>
                          )}
                          {pIdx < (active.frontmatter.panels || []).length - 1 && (
                            <button
                              type="button"
                              className="btn-ghost"
                              style={{ padding: '2px 6px', fontSize: 10 }}
                              title="Move panel down"
                              onClick={() => {
                                const next = [...(active.frontmatter.panels || [])]
                                ;[next[pIdx + 1], next[pIdx]] = [next[pIdx], next[pIdx + 1]]
                                updateFm({ panels: next })
                              }}
                            >
                              ↓
                            </button>
                          )}
                          <button
                            type="button"
                            className="btn-ghost"
                            style={{ padding: '2px 6px', fontSize: 11 }}
                            onClick={() => updateFm({ panels: (active.frontmatter.panels || []).filter((_, i) => i !== pIdx) })}
                          >
                            Remove
                          </button>
                        </div>
                      </div>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                        {Object.entries(panel.data).map(([k, v]) => (
                          <div key={k}>
                            <label style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: 'var(--color-ink-muted)', marginBottom: 3, textTransform: 'capitalize' }}>
                              <span>{k}</span>
                              {panel.kind === 'sliders' && <strong style={{ color: 'var(--color-cinnabar)' }}>{Number(v)} / 100</strong>}
                            </label>
                            {panel.kind === 'sliders' ? (
                              <input
                                type="range"
                                min={0}
                                max={100}
                                value={Number(v)}
                                style={{ width: '100%', accentColor: 'var(--color-cinnabar)' }}
                                onChange={(e) => {
                                  const nextPanels = [...(active.frontmatter.panels || [])]
                                  nextPanels[pIdx] = { ...panel, data: { ...panel.data, [k]: Number(e.target.value) } }
                                  updateFm({ panels: nextPanels })
                                }}
                              />
                            ) : (
                              <input
                                className="cinnabar-input"
                                style={{ width: '100%', fontSize: 12.5 }}
                                value={String(v)}
                                onChange={(e) => {
                                  const nextPanels = [...(active.frontmatter.panels || [])]
                                  nextPanels[pIdx] = { ...panel, data: { ...panel.data, [k]: e.target.value } }
                                  updateFm({ panels: nextPanels })
                                }}
                              />
                            )}
                          </div>
                        ))}
                      </div>
                    </section>
                  ))}
                </div>

                {active.category === 'systems' && <PowerCalculatorWidget />}

                {/* Author Secrets */}
                <section style={{ borderLeft: '3px solid var(--color-cinnabar)', background: 'rgba(220,76,46,0.06)', padding: '0.9rem', borderRadius: '0 8px 8px 0' }}>
                  <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--color-cinnabar)', marginBottom: 6 }}>AUTHOR-ONLY SECRETS (Excluded from Reader / Wiki Exports)</div>
                  {(active.frontmatter.secrets || []).map((sec, idx) => (
                    <div key={idx} style={{ display: 'flex', gap: 6, marginBottom: 6 }}>
                      <input
                        className="cinnabar-input"
                        style={{ flex: 1, fontSize: 12 }}
                        value={sec}
                        onChange={(e) => {
                          const next = [...(active.frontmatter.secrets || [])]
                          next[idx] = e.target.value
                          updateFm({ secrets: next })
                        }}
                      />
                      <button type="button" className="btn-ghost" onClick={() => updateFm({ secrets: (active.frontmatter.secrets || []).filter((_, i) => i !== idx) })}>×</button>
                    </div>
                  ))}
                  <div style={{ display: 'flex', gap: 6 }}>
                    <input className="cinnabar-input" style={{ flex: 1, fontSize: 12 }} placeholder="Add secret twist…" value={newSecret} onChange={(e) => setNewSecret(e.target.value)} />
                    <button
                      type="button"
                      className="btn-cinnabar"
                      onClick={() => {
                        if (!newSecret.trim()) return
                        updateFm({ secrets: [...(active.frontmatter.secrets || []), newSecret.trim()] })
                        setNewSecret('')
                      }}
                    >
                      + Secret
                    </button>
                  </div>
                </section>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
