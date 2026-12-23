import { Camera, Link2, RotateCcw, Sparkles } from 'lucide-react'
import React, { useMemo, useState } from 'react'
import { findLinkedMentions, findUnlinkedMentions, linkSingleMention } from '../lib/links'
import { findEchoWords } from '../lib/v2/diagnostics'
import { getCategoryMeta, type SceneStatus } from '../lib/types'
import { useVaultStore } from '../store/useVaultStore'
import { AutoResizeTextarea } from './ui/AutoResizeTextarea'
import { studioDialog } from './ui/useStudioDialog'

export const RightDrawer: React.FC = () => {
  const rightDrawerTab = useVaultStore((s) => s.rightDrawerTab)
  const setRightDrawerTab = useVaultStore((s) => s.setRightDrawerTab)
  const activeTabPath = useVaultStore((s) => s.activeTabPath)
  const activeLorePath = useVaultStore((s) => s.activeLorePath)
  const scenes = useVaultStore((s) => s.scenes)
  const loreCards = useVaultStore((s) => s.loreCards)
  const strands = useVaultStore((s) => s.strands)
  const snapshots = useVaultStore((s) => s.snapshots)

  const updateSceneFrontmatter = useVaultStore((s) => s.updateSceneFrontmatter)
  const updateSceneBody = useVaultStore((s) => s.updateSceneBody)
  const flushSceneSave = useVaultStore((s) => s.flushSceneSave)
  const setActiveView = useVaultStore((s) => s.setActiveView)
  const openFileInTab = useVaultStore((s) => s.openFileInTab)
  const createSnapshot = useVaultStore((s) => s.createSnapshot)
  const readSnapshotContent = useVaultStore((s) => s.readSnapshotContent)
  const restoreSnapshot = useVaultStore((s) => s.restoreSnapshot)

  const [snapLabel, setSnapLabel] = useState('')
  const [diffText, setDiffText] = useState<string | null>(null)
  const [diffPath, setDiffPath] = useState<string | null>(null)

  const activeScene = scenes.find((s) => s.path === activeTabPath)
  const activeLore = loreCards.find((c) => c.path === activeLorePath) || loreCards[0]
  const characters = loreCards.filter((c) => c.category === 'characters')
  const locations = loreCards.filter((c) => c.category === 'locations')

  const linkedMentions = useMemo(
    () => (activeLore ? findLinkedMentions(activeLore, scenes) : []),
    [activeLore, scenes],
  )
  const unlinkedMentions = useMemo(
    () => (activeLore ? findUnlinkedMentions(activeLore, scenes) : []),
    [activeLore, scenes],
  )
  const sceneSnapshots = useMemo(
    () => (activeScene ? snapshots.filter((sn) => sn.targetPath === activeScene.path) : []),
    [snapshots, activeScene],
  )
  const marginaliaNotes = useMemo(() => {
    if (!activeScene) return []
    const out: Array<{ raw: string; text: string; index: number }> = []
    const re = /%%([\s\S]*?)%%/g
    let m: RegExpExecArray | null
    while ((m = re.exec(activeScene.body)) !== null) {
      out.push({ raw: m[0], text: m[1].trim(), index: m.index })
    }
    return out
  }, [activeScene])
  const echoWords = useMemo(
    () => (activeScene ? findEchoWords(activeScene.body, 3) : []),
    [activeScene],
  )

  const handleLinkOne = async (scenePath: string, index: number, matchedText: string) => {
    if (!activeLore) return
    const target = scenes.find((s) => s.path === scenePath)
    if (!target) return
    const nextBody = linkSingleMention(target.body, index, matchedText, activeLore.frontmatter.name)
    updateSceneBody(scenePath, nextBody)
    await flushSceneSave(scenePath)
  }

  const handleLinkAll = async () => {
    if (!activeLore || unlinkedMentions.length === 0) return
    const byScene = new Map<string, typeof unlinkedMentions>()
    for (const u of unlinkedMentions) {
      const arr = byScene.get(u.scenePath) || []
      arr.push(u)
      byScene.set(u.scenePath, arr)
    }
    for (const [sp, list] of byScene.entries()) {
      const target = scenes.find((s) => s.path === sp)
      if (!target) continue
      let nextBody = target.body
      // Replace from end to start so indices stay valid
      for (const u of [...list].sort((a, b) => b.index - a.index)) {
        nextBody = linkSingleMention(nextBody, u.index, u.matchedText, activeLore.frontmatter.name)
      }
      updateSceneBody(sp, nextBody)
      await flushSceneSave(sp)
    }
  }

  return (
    <aside
      data-tour="right-drawer"
      style={{
        width: '100%',
        background: 'var(--color-surface)',
        borderLeft: '1px solid var(--color-border)',
        display: 'flex',
        flexDirection: 'column',
        height: '100%',
      }}
    >
      {/* Drawer Tabs */}
      <div style={{ display: 'flex', borderBottom: '1px solid var(--color-border)' }}>
        {([
          { id: 'scene', label: 'Scene' },
          { id: 'lore', label: 'Lore' },
          { id: 'mentions', label: 'Links' },
          { id: 'snapshots', label: 'History' },
        ] as const).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setRightDrawerTab(t.id)}
            style={{
              flex: 1,
              padding: '0.6rem 0.25rem',
              border: 'none',
              borderBottom: rightDrawerTab === t.id ? '2px solid var(--color-cinnabar)' : '2px solid transparent',
              background: 'transparent',
              color: rightDrawerTab === t.id ? 'var(--color-ink)' : 'var(--color-ink-muted)',
              fontSize: 11.5,
              fontWeight: rightDrawerTab === t.id ? 600 : 400,
              cursor: 'pointer',
            }}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Tab Body */}
      <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: '0.9rem 0.9rem 2.5rem' }}>
        {rightDrawerTab === 'scene' && (
          activeScene ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.8rem' }}>
              <div>
                <label className="card-label" style={{ display: 'block', fontSize: 10, textTransform: 'uppercase', letterSpacing: '0.07em', color: 'var(--color-ink-muted)', marginBottom: 4 }}>Title</label>
                <input
                  className="cinnabar-input"
                  style={{ width: '100%' }}
                  value={activeScene.frontmatter.title}
                  onChange={(e) => void updateSceneFrontmatter(activeScene.path, { title: e.target.value })}
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <div>
                  <label style={{ display: 'block', fontSize: 10, textTransform: 'uppercase', color: 'var(--color-ink-muted)', marginBottom: 4 }}>Status</label>
                  <select
                    className="cinnabar-select"
                    style={{ width: '100%' }}
                    value={activeScene.frontmatter.status}
                    onChange={(e) => void updateSceneFrontmatter(activeScene.path, { status: e.target.value as SceneStatus })}
                  >
                    <option value="outline">Outline</option>
                    <option value="draft">Draft</option>
                    <option value="revision">Revision</option>
                    <option value="polished">Polished</option>
                  </select>
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: 10, textTransform: 'uppercase', color: 'var(--color-ink-muted)', marginBottom: 4 }}>Word Target</label>
                  <input
                    type="number"
                    className="cinnabar-input"
                    style={{ width: '100%' }}
                    value={activeScene.frontmatter.word_target ?? 2000}
                    onChange={(e) => void updateSceneFrontmatter(activeScene.path, { word_target: Number(e.target.value) || 0 })}
                  />
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <div>
                  <label style={{ display: 'block', fontSize: 10, textTransform: 'uppercase', color: 'var(--color-ink-muted)', marginBottom: 4 }}>POV</label>
                  <select
                    className="cinnabar-select"
                    style={{ width: '100%' }}
                    value={activeScene.frontmatter.pov || ''}
                    onChange={(e) => void updateSceneFrontmatter(activeScene.path, { pov: e.target.value })}
                  >
                    <option value="">Unassigned</option>
                    {characters.map((c) => (
                      <option key={c.path} value={c.path}>{c.frontmatter.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: 10, textTransform: 'uppercase', color: 'var(--color-ink-muted)', marginBottom: 4 }}>Location</label>
                  <select
                    className="cinnabar-select"
                    style={{ width: '100%' }}
                    value={activeScene.frontmatter.location || ''}
                    onChange={(e) => void updateSceneFrontmatter(activeScene.path, { location: e.target.value })}
                  >
                    <option value="">Unassigned</option>
                    {locations.map((l) => (
                      <option key={l.path} value={l.path}>{l.frontmatter.name}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: 10, textTransform: 'uppercase', color: 'var(--color-ink-muted)', marginBottom: 4 }}>In-World Date</label>
                <input
                  className="cinnabar-input"
                  style={{ width: '100%' }}
                  placeholder="AR 412, Frostfall, Day 14"
                  value={activeScene.frontmatter.in_world_date || ''}
                  onChange={(e) => void updateSceneFrontmatter(activeScene.path, { in_world_date: e.target.value })}
                />
              </div>

              {/* Narrative Strands */}
              <div>
                <label style={{ display: 'block', fontSize: 10, textTransform: 'uppercase', color: 'var(--color-ink-muted)', marginBottom: 5 }}>Narrative Strands</label>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
                  {strands.map((st) => {
                    const active = (activeScene.frontmatter.strands || []).includes(st.id)
                    return (
                      <button
                        key={st.id}
                        type="button"
                        onClick={() => {
                          const curr = activeScene.frontmatter.strands || []
                          const next = active ? curr.filter((x) => x !== st.id) : [...curr, st.id]
                          void updateSceneFrontmatter(activeScene.path, { strands: next })
                        }}
                        style={{
                          fontSize: 10.5,
                          padding: '3px 8px',
                          borderRadius: 99,
                          cursor: 'pointer',
                          border: `1px solid ${active ? st.color : 'var(--color-border)'}`,
                          background: active ? `${st.color}26` : 'transparent',
                          color: active ? 'var(--color-ink)' : 'var(--color-ink-muted)',
                        }}
                      >
                        {st.name}
                      </button>
                    )
                  })}
                </div>
              </div>

              {marginaliaNotes.length > 0 && (
                <div style={{ background: 'var(--color-background)', border: '1px solid var(--color-border)', borderLeft: '3px solid var(--color-gold)', borderRadius: 6, padding: '0.55rem 0.7rem' }}>
                  <div style={{ fontSize: 10, fontWeight: 700, textTransform: 'uppercase', color: 'var(--color-gold)', marginBottom: 4 }}>
                    Marginalia Notes ({marginaliaNotes.length})
                  </div>
                  {marginaliaNotes.map((note, idx) => (
                    <div key={`${note.index}-${idx}`} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6, fontSize: 11.5, marginBottom: 3 }}>
                      <span>{note.text || '(empty note)'}</span>
                      <button
                        type="button"
                        onClick={() => {
                          const next = activeScene.body.slice(0, note.index) + activeScene.body.slice(note.index + note.raw.length)
                          updateSceneBody(activeScene.path, next)
                          void flushSceneSave(activeScene.path)
                        }}
                        style={{ background: 'none', border: 'none', color: 'var(--color-ink-muted)', cursor: 'pointer', fontSize: 11 }}
                        title="Remove marginalia note"
                      >
                        ×
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {echoWords.length > 0 && (
                <div style={{ background: 'var(--color-background)', border: '1px solid var(--color-border)', borderRadius: 8, padding: '0.6rem 0.7rem' }}>
                  <div style={{ fontSize: 10, fontWeight: 700, textTransform: 'uppercase', color: 'var(--color-amber)', marginBottom: 4 }}>
                    Echo Words (3+ in paragraph)
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                    {echoWords.slice(0, 10).map((e, i) => (
                      <span key={`${e.word}-${i}`} style={{ fontSize: 10.5, padding: '1px 6px', borderRadius: 4, background: 'var(--color-surface)', border: '1px solid var(--color-border)' }}>
                        {e.word} ×{e.count} (P{e.paragraphIndex})
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {/* Craft Fields */}
              {([
                ['hook', 'Scene Hook / Cliffhanger'],
                ['goal', 'Goal'],
                ['conflict', 'Conflict'],
                ['outcome', 'Outcome (Yes/No, But/And)'],
                ['promise', 'Promise'],
                ['progress', 'Progress'],
                ['payoff', 'Payoff'],
                ['try_fail_cycle', 'Try–Fail Cycle'],
              ] as const).map(([key, label]) => (
                <div key={key}>
                  <label style={{ display: 'block', fontSize: 10, textTransform: 'uppercase', color: 'var(--color-ink-muted)', marginBottom: 3 }}>
                    {label}
                  </label>
                  <AutoResizeTextarea
                    minRows={2}
                    style={{ fontSize: 12 }}
                    value={(activeScene.frontmatter[key] as string) || ''}
                    onChange={(e) => void updateSceneFrontmatter(activeScene.path, { [key]: e.target.value })}
                  />
                </div>
              ))}
            </div>
          ) : (
            <p style={{ fontSize: 12, color: 'var(--color-ink-muted)' }}>Select a scene to inspect its craft metadata.</p>
          )
        )}

        {rightDrawerTab === 'lore' && (
          activeLore ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <span
                  style={{
                    fontSize: 10,
                    fontWeight: 700,
                    textTransform: 'uppercase',
                    letterSpacing: '0.08em',
                    color: getCategoryMeta(activeLore.category).color,
                  }}
                >
                  {getCategoryMeta(activeLore.category).singular}
                </span>
                <button type="button" className="btn-ghost" style={{ fontSize: 10.5, padding: '2px 7px' }} onClick={() => setActiveView('bible')}>
                  Edit in Studio
                </button>
              </div>
              <h3 style={{ margin: 0, fontSize: 18 }}>{activeLore.frontmatter.name}</h3>
              {activeLore.frontmatter.role && (
                <div style={{ fontSize: 12, color: 'var(--color-ink-muted)' }}>{activeLore.frontmatter.role}</div>
              )}
              {activeLore.frontmatter.infobox && Object.keys(activeLore.frontmatter.infobox).length > 0 && (
                <div style={{ background: 'var(--color-background)', border: '1px solid var(--color-border)', borderRadius: 8, padding: '0.6rem 0.75rem', fontSize: 12 }}>
                  {Object.entries(activeLore.frontmatter.infobox).map(([k, v]) => (
                    <div key={k} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, padding: '2px 0' }}>
                      <span style={{ color: 'var(--color-ink-muted)' }}>{k}</span>
                      <span style={{ textAlign: 'right', fontWeight: 500 }}>{String(v)}</span>
                    </div>
                  ))}
                </div>
              )}
              <div style={{ fontSize: 13, lineHeight: 1.65, whiteSpace: 'pre-wrap', fontFamily: 'var(--font-serif)' }}>
                {activeLore.body}
              </div>
              {(activeLore.frontmatter.secrets || []).length > 0 && (
                <div style={{ borderLeft: '3px solid var(--color-cinnabar)', background: 'rgba(220,76,46,0.08)', padding: '0.6rem 0.75rem', fontSize: 12 }}>
                  <div style={{ fontSize: 10, fontWeight: 700, color: 'var(--color-cinnabar)', marginBottom: 4 }}>AUTHOR SECRETS</div>
                  {activeLore.frontmatter.secrets!.map((s, i) => (
                    <div key={i} style={{ marginBottom: 4 }}>{s}</div>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <p style={{ fontSize: 12, color: 'var(--color-ink-muted)' }}>Click any [[WikiLink]] or open a Lore Card.</p>
          )
        )}

        {rightDrawerTab === 'mentions' && (
          activeLore ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div style={{ fontSize: 12, color: 'var(--color-ink-muted)' }}>
                Mentions for <strong style={{ color: 'var(--color-ink)' }}>{activeLore.frontmatter.name}</strong>
              </div>

              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.07em', color: 'var(--color-jade)', marginBottom: 6 }}>
                  <Link2 size={11} /> Linked Mentions ({linkedMentions.length})
                </div>
                {linkedMentions.length === 0 ? (
                  <p style={{ fontSize: 12, color: 'var(--color-ink-muted)' }}>No explicit links yet.</p>
                ) : (
                  linkedMentions.map((m) => (
                    <div
                      key={m.scenePath}
                      onClick={() => openFileInTab('scene', m.scenePath, m.sceneTitle)}
                      style={{
                        padding: '0.5rem 0.6rem',
                        borderRadius: 6,
                        background: 'var(--color-background)',
                        border: '1px solid var(--color-border)',
                        marginBottom: 6,
                        cursor: 'pointer',
                        fontSize: 11.5,
                      }}
                    >
                      <div style={{ fontWeight: 600, marginBottom: 2, display: 'flex', justifyContent: 'space-between' }}>
                        <span>{m.sceneTitle}</span>
                        <span style={{ color: 'var(--color-cinnabar)' }}>×{m.occurrences}</span>
                      </div>
                      <div style={{ color: 'var(--color-ink-muted)', fontSize: 11 }}>{m.snippet}</div>
                    </div>
                  ))
                )}
              </div>

              <div>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.07em', color: 'var(--color-amber)' }}>
                    <Sparkles size={11} /> Unlinked Mentions ({unlinkedMentions.length})
                  </div>
                  {unlinkedMentions.length > 0 && (
                    <button type="button" className="btn-cinnabar" style={{ padding: '1px 7px', fontSize: 10 }} onClick={() => void handleLinkAll()}>
                      Link All
                    </button>
                  )}
                </div>
                {unlinkedMentions.length === 0 ? (
                  <p style={{ fontSize: 12, color: 'var(--color-ink-muted)' }}>All plain-text mentions are linked!</p>
                ) : (
                  unlinkedMentions.slice(0, 20).map((u, idx) => (
                    <div
                      key={`${u.scenePath}-${u.index}-${idx}`}
                      style={{
                        padding: '0.5rem 0.6rem',
                        borderRadius: 6,
                        background: 'var(--color-background)',
                        border: '1px solid var(--color-border)',
                        marginBottom: 6,
                        fontSize: 11.5,
                      }}
                    >
                      <div style={{ fontWeight: 600, marginBottom: 3, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <span>{u.sceneTitle}</span>
                        <button
                          type="button"
                          className="btn-cinnabar"
                          style={{ padding: '1px 7px', fontSize: 10 }}
                          onClick={() => void handleLinkOne(u.scenePath, u.index, u.matchedText)}
                        >
                          Link
                        </button>
                      </div>
                      <div style={{ color: 'var(--color-ink-muted)', fontSize: 11 }}>{u.snippet}</div>
                    </div>
                  ))
                )}
              </div>
            </div>
          ) : (
            <p style={{ fontSize: 12, color: 'var(--color-ink-muted)' }}>Select a Lore Card to scan mentions.</p>
          )
        )}

        {rightDrawerTab === 'snapshots' && (
          activeScene ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
              <div style={{ display: 'flex', gap: 6 }}>
                <input
                  className="cinnabar-input"
                  style={{ flex: 1, fontSize: 12 }}
                  placeholder="Snapshot label..."
                  value={snapLabel}
                  onChange={(e) => setSnapLabel(e.target.value)}
                />
                <button
                  type="button"
                  className="btn-cinnabar"
                  onClick={() => {
                    const label = snapLabel.trim() || `Snapshot ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
                    void createSnapshot(activeScene.path, label)
                    setSnapLabel('')
                    studioDialog.notify('Snapshot saved', label, 'success')
                  }}
                >
                  <Camera size={12} /> Save
                </button>
              </div>
              {sceneSnapshots.length === 0 ? (
                <p style={{ fontSize: 12, color: 'var(--color-ink-muted)' }}>No snapshots saved for this scene yet.</p>
              ) : (
                sceneSnapshots.map((sn) => (
                  <div
                    key={sn.path}
                    style={{
                      padding: '0.55rem 0.65rem',
                      borderRadius: 6,
                      background: 'var(--color-background)',
                      border: '1px solid var(--color-border)',
                      fontSize: 11.5,
                    }}
                  >
                    <div style={{ fontWeight: 600 }}>{sn.label}</div>
                    <div style={{ fontSize: 10, color: 'var(--color-ink-muted)', marginBottom: 6 }}>{sn.createdAt}</div>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <button
                        type="button"
                        className="btn-ghost"
                        style={{ fontSize: 10, padding: '2px 7px' }}
                        onClick={async () => {
                          setDiffPath(sn.path)
                          setDiffText(await readSnapshotContent(sn.path))
                        }}
                      >
                        Inspect
                      </button>
                      <button
                        type="button"
                        className="btn-ghost"
                        style={{ fontSize: 10, padding: '2px 7px' }}
                        onClick={async () => {
                          const ok = await studioDialog.confirm(
                            'Restore Snapshot',
                            `Replace current prose in "${activeScene.frontmatter.title}" with snapshot "${sn.label}"?`,
                            { confirmText: 'Restore', destructive: true },
                          )
                          if (ok) void restoreSnapshot(activeScene.path, sn.path)
                        }}
                      >
                        <RotateCcw size={10} /> Restore
                      </button>
                    </div>
                  </div>
                ))
              )}
              {diffText !== null && diffPath && (
                <div style={{ marginTop: 8, padding: '0.6rem', background: 'var(--color-background)', border: '1px solid var(--color-cinnabar)', borderRadius: 6, fontSize: 11 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                    <strong style={{ color: 'var(--color-cinnabar)' }}>Snapshot Preview</strong>
                    <button type="button" onClick={() => setDiffText(null)} style={{ background: 'none', border: 'none', color: 'var(--color-ink-muted)', cursor: 'pointer' }}>Close</button>
                  </div>
                  <pre style={{ margin: 0, maxHeight: 220, overflowY: 'auto', whiteSpace: 'pre-wrap', fontFamily: 'var(--font-mono)', fontSize: 10.5 }}>
                    {diffText}
                  </pre>
                </div>
              )}
            </div>
          ) : (
            <p style={{ fontSize: 12, color: 'var(--color-ink-muted)' }}>Open a scene to manage snapshots.</p>
          )
        )}
      </div>
    </aside>
  )
}
