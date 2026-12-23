import React, { useMemo, useState } from 'react'
import { ForeshadowingPanel } from '../components/v2/CraftWidgets'
import { computeAnalytics } from '../lib/analytics'
import { computeCoAppearanceMatrix, computeReadability, detectTimelineConflicts } from '../lib/v2/diagnostics'
import { useVaultStore } from '../store/useVaultStore'

export const AnalyticsView: React.FC = () => {
  const project = useVaultStore((s) => s.project)
  const vaultPath = useVaultStore((s) => s.vaultPath)
  const scenes = useVaultStore((s) => s.scenes)
  const loreCards = useVaultStore((s) => s.loreCards)
  const strands = useVaultStore((s) => s.strands)
  const stats = useVaultStore((s) => s.stats)
  const lastSavedAt = useVaultStore((s) => s.lastSavedAt)
  const openFileInTab = useVaultStore((s) => s.openFileInTab)

  // Stable primitive signature so expensive scans never re-run on unrelated renders
  const totalRawWords = useMemo(
    () => scenes.reduce((sum, s) => sum + (Number.isFinite(s.wordCount) ? s.wordCount : 0), 0),
    [scenes],
  )
  const analyticsKey = `${vaultPath || 'demo'}::${scenes.length}::${totalRawWords}::${loreCards.length}::${strands.length}::${lastSavedAt || 0}`

  const { data, readability, conflicts, coChars, coMatrix } = useMemo(() => {
    const analyticsData = computeAnalytics(scenes, loreCards, strands)
    const readReport = computeReadability(scenes)
    const timelineConflicts = detectTimelineConflicts(scenes, loreCards)
    const chars = loreCards.filter((c) => c.category === 'characters')
    const matrix = computeCoAppearanceMatrix(scenes, chars)
    return {
      data: analyticsData,
      readability: readReport,
      conflicts: timelineConflicts,
      coChars: chars,
      coMatrix: matrix,
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [analyticsKey])

  const [deadlineDate, setDeadlineDate] = useState('')
  const [mountNow] = useState(() => Date.now())
  const target = Math.max(1, project?.targetWordCount || 80000)
  const remainingWords = Math.max(0, target - data.totalWords)
  const daysUntil = deadlineDate ? Math.max(1, Math.ceil((new Date(deadlineDate).getTime() - mountNow) / 86400000)) : null
  const dailyPace = daysUntil ? Math.ceil(remainingWords / daysUntil) : null
  const pct = Math.min(100, Math.round((data.totalWords / target) * 100))

  // Last 14 days velocity
  const recentDays = useMemo(() => {
    const dailyWords = stats?.dailyWords || {}
    const out: Array<{ date: string; words: number }> = []
    for (let i = 13; i >= 0; i--) {
      const d = new Date(mountNow - i * 86400000).toISOString().slice(0, 10)
      out.push({ date: d, words: dailyWords[d] || 0 })
    }
    return out
  }, [stats?.dailyWords, mountNow])
  const maxDayWords = Math.max(100, ...recentDays.map((d) => d.words))

  return (
    <div style={{ height: '100%', minHeight: 0, overflowY: 'auto', padding: '1.75rem 2.25rem' }}>
      <div style={{ maxWidth: 1020, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
        <div>
          <div style={{ fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.1em', color: 'var(--color-cinnabar)' }}>
            Bibisco Craft Diagnostics
          </div>
          <h1 style={{ margin: '0.2rem 0 0', fontSize: 24 }}>Manuscript Analytics &amp; Prose Radar</h1>
        </div>

        {scenes.length === 0 && (
          <div style={{ background: 'var(--color-surface)', border: '1px solid var(--color-border)', borderRadius: 10, padding: '1.1rem', fontSize: 13, color: 'var(--color-ink-muted)' }}>
            No scenes in this vault yet. Add a chapter and scene in the Manuscript sidebar to populate live analytics.
          </div>
        )}

        {/* KPI Cards */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '0.9rem' }}>
          <div style={{ background: 'var(--color-surface)', border: '1px solid var(--color-border)', borderRadius: 10, padding: '1rem' }}>
            <div style={{ fontSize: 10.5, color: 'var(--color-ink-muted)', textTransform: 'uppercase' }}>Total Words</div>
            <div style={{ fontSize: 26, fontWeight: 700, margin: '4px 0' }}>{data.totalWords.toLocaleString()}</div>
            <div style={{ fontSize: 11, color: 'var(--color-cinnabar)' }}>{pct}% of {target.toLocaleString()}</div>
          </div>
          <div style={{ background: 'var(--color-surface)', border: '1px solid var(--color-border)', borderRadius: 10, padding: '1rem' }}>
            <div style={{ fontSize: 10.5, color: 'var(--color-ink-muted)', textTransform: 'uppercase' }}>Avg Sentence</div>
            <div style={{ fontSize: 26, fontWeight: 700, margin: '4px 0' }}>{data.prose.avgSentenceLength}w</div>
            <div style={{ fontSize: 11, color: 'var(--color-ink-muted)' }}>{data.prose.totalSentences} sentences</div>
          </div>
          <div style={{ background: 'var(--color-surface)', border: '1px solid var(--color-border)', borderRadius: 10, padding: '1rem' }}>
            <div style={{ fontSize: 10.5, color: 'var(--color-ink-muted)', textTransform: 'uppercase' }}>Dialogue Ratio</div>
            <div style={{ fontSize: 26, fontWeight: 700, margin: '4px 0' }}>{data.prose.dialogueRatio}%</div>
            <div style={{ fontSize: 11, color: 'var(--color-ink-muted)' }}>Quoted speech share</div>
          </div>
          <div style={{ background: 'var(--color-surface)', border: '1px solid var(--color-border)', borderRadius: 10, padding: '1rem' }}>
            <div style={{ fontSize: 10.5, color: 'var(--color-ink-muted)', textTransform: 'uppercase' }}>Scenes / Lore</div>
            <div style={{ fontSize: 26, fontWeight: 700, margin: '4px 0' }}>{scenes.length} / {loreCards.length}</div>
            <div style={{ fontSize: 11, color: 'var(--color-jade)' }}>{data.byStatus.polished.scenes} polished</div>
          </div>
        </div>

        {/* Daily Velocity */}
        <section style={{ background: 'var(--color-surface)', border: '1px solid var(--color-border)', borderRadius: 10, padding: '1rem' }}>
          <h3 style={{ margin: '0 0 0.8rem', fontSize: 13.5 }}>14-Day Writing Velocity</h3>
          <div style={{ display: 'flex', alignItems: 'flex-end', gap: 6, height: 110 }}>
            {recentDays.map((d) => (
              <div key={d.date} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4 }}>
                <div
                  title={`${d.date}: ${d.words} words`}
                  style={{
                    width: '100%',
                    height: Math.max(4, Math.round((d.words / maxDayWords) * 84)),
                    borderRadius: 4,
                    background: d.words > 0 ? 'var(--color-cinnabar)' : 'var(--color-border)',
                  }}
                />
                <span style={{ fontSize: 9, color: 'var(--color-ink-muted)' }}>{d.date.slice(8)}</span>
              </div>
            ))}
          </div>
        </section>

        {/* POV + Strands */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
          <section style={{ background: 'var(--color-surface)', border: '1px solid var(--color-border)', borderRadius: 10, padding: '1rem' }}>
            <h3 style={{ margin: '0 0 0.75rem', fontSize: 13.5 }}>POV Distribution</h3>
            {data.byPov.length === 0 ? (
              <p style={{ fontSize: 12, color: 'var(--color-ink-muted)', margin: 0 }}>No scenes yet.</p>
            ) : (
              data.byPov.map((p) => {
                const wPct = data.totalWords ? Math.round((p.words / data.totalWords) * 100) : 0
                return (
                  <div key={p.pov} style={{ marginBottom: 8 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 3 }}>
                      <span>{p.pov}</span>
                      <span style={{ color: 'var(--color-ink-muted)' }}>{p.words}w ({wPct}%)</span>
                    </div>
                    <div style={{ height: 6, borderRadius: 3, background: 'var(--color-border)', overflow: 'hidden' }}>
                      <div style={{ width: `${wPct}%`, height: '100%', background: 'var(--color-cinnabar)' }} />
                    </div>
                  </div>
                )
              })
            )}
          </section>

          <section style={{ background: 'var(--color-surface)', border: '1px solid var(--color-border)', borderRadius: 10, padding: '1rem' }}>
            <h3 style={{ margin: '0 0 0.75rem', fontSize: 13.5 }}>Narrative Strand Coverage</h3>
            {data.byStrand.length === 0 ? (
              <p style={{ fontSize: 12, color: 'var(--color-ink-muted)', margin: 0 }}>No narrative strands defined.</p>
            ) : (
              data.byStrand.map((s) => {
                const sPct = scenes.length ? Math.round((s.scenes / scenes.length) * 100) : 0
                return (
                  <div key={s.strand.id} style={{ marginBottom: 8 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 3 }}>
                      <span>{s.strand.name}</span>
                      <span style={{ color: 'var(--color-ink-muted)' }}>{s.scenes} scenes ({sPct}%)</span>
                    </div>
                    <div style={{ height: 6, borderRadius: 3, background: 'var(--color-border)', overflow: 'hidden' }}>
                      <div style={{ width: `${sPct}%`, height: '100%', background: s.strand.color }} />
                    </div>
                  </div>
                )
              })
            )}
          </section>
        </div>

        {/* Character × Scene Appearance Heatmap */}
        {data.characterMatrix.characters.length > 0 && data.characterMatrix.scenes.length > 0 && (
          <section style={{ background: 'var(--color-surface)', border: '1px solid var(--color-border)', borderRadius: 10, padding: '1rem', overflowX: 'auto' }}>
            <h3 style={{ margin: '0 0 0.75rem', fontSize: 13.5 }}>Character Appearance Matrix</h3>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 11.5 }}>
              <thead>
                <tr>
                  <th style={{ textAlign: 'left', padding: '0.4rem', color: 'var(--color-ink-muted)' }}>Character</th>
                  {data.characterMatrix.scenes.map((sc, i) => (
                    <th key={sc.path} title={sc.frontmatter?.title || sc.path} style={{ padding: '0.4rem', color: 'var(--color-ink-muted)' }}>
                      S{i + 1}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data.characterMatrix.characters.map((ch, rIdx) => (
                  <tr key={ch.path} style={{ borderTop: '1px solid var(--color-border)' }}>
                    <td style={{ padding: '0.45rem', fontWeight: 600 }}>{ch.frontmatter?.name || ch.path}</td>
                    {(data.characterMatrix.counts[rIdx] || []).map((cnt, cIdx) => {
                      const scTitle = data.characterMatrix.scenes[cIdx]?.frontmatter?.title || `Scene ${cIdx + 1}`
                      return (
                        <td key={cIdx} style={{ padding: '0.35rem', textAlign: 'center' }}>
                          <span
                            title={`${ch.frontmatter?.name || ch.path} in ${scTitle}: ${cnt}`}
                            style={{
                              display: 'inline-block',
                              width: 20,
                              height: 20,
                              lineHeight: '20px',
                              borderRadius: 4,
                              fontSize: 10,
                              background: cnt === 0 ? 'var(--color-background)' : `rgba(220,76,46,${Math.min(1, 0.25 + cnt * 0.25)})`,
                              color: cnt === 0 ? 'transparent' : '#fff',
                            }}
                          >
                            {cnt}
                          </span>
                        </td>
                      )
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        )}

        {/* Crutch Word Radar */}
        <section style={{ background: 'var(--color-surface)', border: '1px solid var(--color-border)', borderRadius: 10, padding: '1rem' }}>
          <h3 style={{ margin: '0 0 0.7rem', fontSize: 13.5 }}>Crutch-Word &amp; Echo Radar (Local, Zero AI)</h3>
          {data.prose.crutchCounts.length === 0 ? (
            <p style={{ fontSize: 12, color: 'var(--color-jade)', margin: 0 }}>No overused crutch words detected.</p>
          ) : (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {data.prose.crutchCounts.map((item) => (
                <button
                  key={item.word}
                  type="button"
                  onClick={() => item.topScenePath && openFileInTab('scene', item.topScenePath, item.word)}
                  className="btn-ghost"
                  style={{ fontSize: 11.5, minHeight: 28 }}
                >
                  <strong>{item.word}</strong> ×{item.count}
                </button>
              ))}
            </div>
          )}
        </section>

        {/* Readability & Filter-Word Radar (v2) */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
          <section style={{ background: 'var(--color-surface)', border: '1px solid var(--color-border)', borderRadius: 10, padding: '1rem' }}>
            <h3 style={{ margin: '0 0 0.65rem', fontSize: 13.5 }}>Readability &amp; Style Metrics</h3>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, fontSize: 12 }}>
              <div style={{ padding: '0.5rem', background: 'var(--color-background)', borderRadius: 6 }}>
                <div style={{ color: 'var(--color-ink-muted)', fontSize: 10 }}>Flesch Reading Ease</div>
                <strong style={{ fontSize: 18 }}>{readability.fleschReadingEase}</strong>
              </div>
              <div style={{ padding: '0.5rem', background: 'var(--color-background)', borderRadius: 6 }}>
                <div style={{ color: 'var(--color-ink-muted)', fontSize: 10 }}>Grade Level</div>
                <strong style={{ fontSize: 18 }}>{readability.fleschKincaidGrade}</strong>
              </div>
              <div style={{ padding: '0.5rem', background: 'var(--color-background)', borderRadius: 6 }}>
                <div style={{ color: 'var(--color-ink-muted)', fontSize: 10 }}>Adverbs (-ly)</div>
                <strong style={{ fontSize: 18 }}>{readability.adverbCount}</strong>
              </div>
              <div style={{ padding: '0.5rem', background: 'var(--color-background)', borderRadius: 6 }}>
                <div style={{ color: 'var(--color-ink-muted)', fontSize: 10 }}>Passive Voice Hits</div>
                <strong style={{ fontSize: 18 }}>{readability.passiveVoiceCount}</strong>
              </div>
            </div>
          </section>

          <section style={{ background: 'var(--color-surface)', border: '1px solid var(--color-border)', borderRadius: 10, padding: '1rem' }}>
            <h3 style={{ margin: '0 0 0.65rem', fontSize: 13.5 }}>Filter-Word Radar &amp; Deadline Planner</h3>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, marginBottom: 10 }}>
              {readability.filterWordTotals.map((fw) => (
                <button key={fw.word} type="button" className="btn-ghost" style={{ fontSize: 11, padding: '2px 8px', minHeight: 28 }} onClick={() => fw.topScenePath && openFileInTab('scene', fw.topScenePath, fw.word)}>
                  {fw.word} ×{fw.count}
                </button>
              ))}
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12 }}>
              <span style={{ color: 'var(--color-ink-muted)' }}>Launch date:</span>
              <input type="date" className="cinnabar-input" value={deadlineDate} onChange={(e) => setDeadlineDate(e.target.value)} style={{ fontSize: 11 }} />
              {dailyPace !== null && (
                <span style={{ color: 'var(--color-cinnabar)', fontWeight: 600 }}>{dailyPace.toLocaleString()} w/day</span>
              )}
            </div>
          </section>
        </div>

        {/* Pacing & Tension Curve SVG */}
        {scenes.length >= 2 && (
          <section style={{ background: 'var(--color-surface)', border: '1px solid var(--color-border)', borderRadius: 10, padding: '1rem' }}>
            <h3 style={{ margin: '0 0 0.75rem', fontSize: 13.5 }}>Pacing &amp; Word-Intensity Curve</h3>
            <svg viewBox="0 0 600 100" style={{ width: '100%', height: 100, display: 'block' }}>
              {(() => {
                const maxW = Math.max(100, ...scenes.map((s) => s.wordCount || 0))
                const pts = scenes.map((s, i) => {
                  const x = Math.round((i / (scenes.length - 1)) * 580 + 10)
                  const y = Math.round(90 - ((s.wordCount || 0) / maxW) * 76)
                  return `${x},${y}`
                })
                return (
                  <>
                    <polyline points={pts.join(' ')} fill="none" stroke="#dc4c2e" strokeWidth="2.5" />
                    {scenes.map((s, i) => {
                      const x = Math.round((i / (scenes.length - 1)) * 580 + 10)
                      const y = Math.round(90 - ((s.wordCount || 0) / maxW) * 76)
                      return <circle key={s.path} cx={x} cy={y} r="4" fill="#c49a3a"><title>{s.frontmatter?.title || s.path}: {s.wordCount}w</title></circle>
                    })}
                  </>
                )
              })()}
            </svg>
          </section>
        )}

        {/* Foreshadowing Tracker + Timeline Conflicts */}
        <ForeshadowingPanel />
        {conflicts.length > 0 && (
          <section style={{ background: 'rgba(184,50,39,0.12)', border: '1px solid var(--color-crimson)', borderRadius: 10, padding: '0.9rem', fontSize: 12 }}>
            <strong>Timeline Conflict Warning ({conflicts.length})</strong>
            {conflicts.map((c, i) => (
              <div key={i} style={{ marginTop: 4 }}>
                {c.characterName} appears in {c.locations.length} different locations on tick {c.tick}.
              </div>
            ))}
          </section>
        )}

        {/* Character Co-Appearance Density Matrix */}
        {coChars.length >= 2 && (
          <section style={{ background: 'var(--color-surface)', border: '1px solid var(--color-border)', borderRadius: 10, padding: '1rem', overflowX: 'auto' }}>
            <h3 style={{ margin: '0 0 0.65rem', fontSize: 13.5 }}>Character Relationship Density Matrix</h3>
            <table style={{ borderCollapse: 'collapse', fontSize: 11 }}>
              <thead>
                <tr>
                  <th style={{ padding: '0.35rem', textAlign: 'left', color: 'var(--color-ink-muted)' }} />
                  {coChars.map((c) => <th key={c.path} style={{ padding: '0.35rem', color: 'var(--color-ink-muted)' }}>{(c.frontmatter?.name || c.path).split(' ')[0]}</th>)}
                </tr>
              </thead>
              <tbody>
                {coChars.map((c, r) => (
                  <tr key={c.path} style={{ borderTop: '1px solid var(--color-border)' }}>
                    <td style={{ padding: '0.35rem', fontWeight: 600 }}>{c.frontmatter?.name || c.path}</td>
                    {(coMatrix[r] || []).map((v, col) => (
                      <td key={col} style={{ padding: '0.35rem', textAlign: 'center', color: r === col ? 'var(--color-border)' : v > 0 ? 'var(--color-cinnabar)' : 'var(--color-ink-muted)' }}>
                        {r === col ? '—' : v}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        )}
      </div>
    </div>
  )
}
