import { Plus, Trash2 } from 'lucide-react'
import React, { useState } from 'react'
import { GenreSelector } from '../components/ui/GenreSelector'
import { slugify } from '../lib/links'
import { useVaultStore } from '../store/useVaultStore'

const STRAND_COLORS = ['#dc4c2e', '#c49a3a', '#3b8c6e', '#d98a2b', '#b83227', '#8f6556']

export const ArchitectureView: React.FC = () => {
  const project = useVaultStore((s) => s.project)
  const strands = useVaultStore((s) => s.strands)
  const updateProjectMeta = useVaultStore((s) => s.updateProjectMeta)
  const saveStrands = useVaultStore((s) => s.saveStrands)

  const [newStrand, setNewStrand] = useState('')
  const [newTheme, setNewTheme] = useState('')

  if (!project) return null

  const handleAddStrand = async () => {
    const name = newStrand.trim()
    if (!name) return
    const color = STRAND_COLORS[strands.length % STRAND_COLORS.length]
    await saveStrands([...strands, { id: slugify(name), name, color, description: '' }])
    setNewStrand('')
  }

  return (
    <div style={{ height: '100%', overflowY: 'auto', padding: '2rem 2.5rem' }}>
      <div style={{ maxWidth: 880, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
        <div>
          <div style={{ fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.1em', color: 'var(--color-cinnabar)' }}>
            Novel Architecture
          </div>
          <h1 style={{ margin: '0.2rem 0 0', fontSize: 26 }}>Story Foundation &amp; Narrative Strands</h1>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: '1rem' }}>
          <div>
            <label style={{ display: 'block', fontSize: 11, color: 'var(--color-ink-muted)', marginBottom: 4 }}>Title</label>
            <input
              className="cinnabar-input"
              style={{ width: '100%' }}
              value={project.title}
              onChange={(e) => void updateProjectMeta({ title: e.target.value })}
            />
          </div>
          <div>
            <label style={{ display: 'block', fontSize: 11, color: 'var(--color-ink-muted)', marginBottom: 4 }}>Target Word Count</label>
            <input
              type="number"
              className="cinnabar-input"
              style={{ width: '100%' }}
              value={project.targetWordCount ?? 80000}
              onChange={(e) => void updateProjectMeta({ targetWordCount: Number(e.target.value) || 0 })}
            />
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
          <div>
            <label style={{ display: 'block', fontSize: 11, color: 'var(--color-ink-muted)', marginBottom: 4 }}>Author</label>
            <input
              className="cinnabar-input"
              style={{ width: '100%' }}
              value={project.author}
              onChange={(e) => void updateProjectMeta({ author: e.target.value })}
            />
          </div>
          <div>
            <label style={{ display: 'block', fontSize: 11, color: 'var(--color-ink-muted)', marginBottom: 4 }}>Genre</label>
            <GenreSelector
              value={project.genre}
              onChange={(val) => void updateProjectMeta({ genre: val })}
            />
          </div>
        </div>

        <div>
          <label style={{ display: 'block', fontSize: 11, fontWeight: 600, color: 'var(--color-ink-muted)', marginBottom: 4 }}>
            Premise (One-Sentence Hook)
          </label>
          <textarea
            rows={2}
            className="cinnabar-textarea"
            style={{ width: '100%', fontFamily: 'var(--font-serif)', fontSize: 15 }}
            value={project.premise || ''}
            onChange={(e) => void updateProjectMeta({ premise: e.target.value })}
          />
        </div>

        <div>
          <label style={{ display: 'block', fontSize: 11, fontWeight: 600, color: 'var(--color-ink-muted)', marginBottom: 4 }}>
            Fabula (Full Chronological Arc Summary)
          </label>
          <textarea
            rows={5}
            className="cinnabar-textarea"
            style={{ width: '100%', fontFamily: 'var(--font-serif)', fontSize: 14.5, lineHeight: 1.65 }}
            value={project.fabula || ''}
            onChange={(e) => void updateProjectMeta({ fabula: e.target.value })}
          />
        </div>

        <div>
          <label style={{ display: 'block', fontSize: 11, fontWeight: 600, color: 'var(--color-ink-muted)', marginBottom: 4 }}>
            Setting &amp; Era Overview
          </label>
          <textarea
            rows={3}
            className="cinnabar-textarea"
            style={{ width: '100%', fontSize: 14 }}
            value={project.setting || ''}
            onChange={(e) => void updateProjectMeta({ setting: e.target.value })}
          />
        </div>

        {/* Core Themes */}
        <section style={{ background: 'var(--color-surface)', border: '1px solid var(--color-border)', borderRadius: 10, padding: '1rem' }}>
          <h3 style={{ margin: '0 0 0.6rem', fontSize: 14 }}>Core Themes</h3>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 10 }}>
            {(project.themes || []).map((t, idx) => (
              <span
                key={idx}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '4px 10px',
                  borderRadius: 99,
                  background: 'var(--color-background)',
                  border: '1px solid var(--color-border)',
                  fontSize: 12,
                }}
              >
                {t}
                <button
                  type="button"
                  onClick={() => void updateProjectMeta({ themes: (project.themes || []).filter((_, i) => i !== idx) })}
                  style={{ background: 'none', border: 'none', color: 'var(--color-ink-muted)', cursor: 'pointer', padding: 0 }}
                >
                  ×
                </button>
              </span>
            ))}
          </div>
          <div style={{ display: 'flex', gap: 6 }}>
            <input
              className="cinnabar-input"
              style={{ flex: 1 }}
              placeholder="Add theme (e.g., Memory vs. Empire)"
              value={newTheme}
              onChange={(e) => setNewTheme(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && newTheme.trim()) {
                  void updateProjectMeta({ themes: [...(project.themes || []), newTheme.trim()] })
                  setNewTheme('')
                }
              }}
            />
            <button
              type="button"
              className="btn-cinnabar"
              onClick={() => {
                if (newTheme.trim()) {
                  void updateProjectMeta({ themes: [...(project.themes || []), newTheme.trim()] })
                  setNewTheme('')
                }
              }}
            >
              <Plus size={13} /> Add
            </button>
          </div>
        </section>

        {/* Narrative Strands */}
        <section style={{ background: 'var(--color-surface)', border: '1px solid var(--color-border)', borderRadius: 10, padding: '1rem' }}>
          <h3 style={{ margin: '0 0 0.75rem', fontSize: 14 }}>Narrative Strands (Plotlines)</h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 12 }}>
            {strands.map((st, idx) => (
              <div
                key={st.id}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10,
                  padding: '0.6rem 0.75rem',
                  borderRadius: 8,
                  background: 'var(--color-background)',
                  border: '1px solid var(--color-border)',
                  borderLeft: `4px solid ${st.color}`,
                }}
              >
                <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <input
                    className="cinnabar-input"
                    style={{ fontWeight: 600, fontSize: 13 }}
                    value={st.name}
                    onChange={(e) => {
                      const next = [...strands]
                      next[idx] = { ...st, name: e.target.value }
                      void saveStrands(next)
                    }}
                  />
                  <input
                    className="cinnabar-input"
                    style={{ fontSize: 12 }}
                    placeholder="Strand summary…"
                    value={st.description}
                    onChange={(e) => {
                      const next = [...strands]
                      next[idx] = { ...st, description: e.target.value }
                      void saveStrands(next)
                    }}
                  />
                </div>
                <button
                  type="button"
                  onClick={() => void saveStrands(strands.filter((x) => x.id !== st.id))}
                  className="btn-ghost"
                  style={{ padding: '0.35rem' }}
                  title="Delete strand"
                >
                  <Trash2 size={13} />
                </button>
              </div>
            ))}
          </div>
          <div style={{ display: 'flex', gap: 6 }}>
            <input
              className="cinnabar-input"
              style={{ flex: 1 }}
              placeholder="New strand name (e.g., Romance, Sect Politics)"
              value={newStrand}
              onChange={(e) => setNewStrand(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') void handleAddStrand() }}
            />
            <button type="button" className="btn-cinnabar" onClick={() => void handleAddStrand()}>
              <Plus size={13} /> Add Strand
            </button>
          </div>
        </section>
      </div>
    </div>
  )
}
