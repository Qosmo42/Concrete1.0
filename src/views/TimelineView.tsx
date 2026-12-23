import { Plus, Trash2 } from 'lucide-react'
import React, { useMemo, useState } from 'react'
import { calculateAgeAtTick } from '../lib/links'
import { useVaultStore } from '../store/useVaultStore'

export const TimelineView: React.FC = () => {
  const timeline = useVaultStore((s) => s.timeline)
  const calendars = useVaultStore((s) => s.calendars)
  const loreCards = useVaultStore((s) => s.loreCards)
  const saveTimeline = useVaultStore((s) => s.saveTimeline)
  const openFileInTab = useVaultStore((s) => s.openFileInTab)

  const [title, setTitle] = useState('')
  const [dateLabel, setDateLabel] = useState('AR 412, Deepwinter')
  const [tick, setTick] = useState(4120401)
  const [trackId, setTrackId] = useState(timeline.tracks[0]?.id || 'main')
  const [desc, setDesc] = useState('')

  const sortedEvents = useMemo(
    () => [...timeline.events].sort((a, b) => a.tick - b.tick),
    [timeline.events],
  )
  const charsWithBirth = useMemo(
    () => loreCards.filter((c) => c.category === 'characters' && c.frontmatter.birth_tick !== undefined),
    [loreCards],
  )

  const cal = calendars[0]

  const handleAdd = async () => {
    if (!title.trim()) return
    await saveTimeline({
      ...timeline,
      events: [
        ...timeline.events,
        {
          id: `ev-${Date.now()}`,
          trackId: trackId || timeline.tracks[0]?.id || 'main',
          title: title.trim(),
          tick: Number(tick) || 0,
          dateLabel: dateLabel.trim() || String(tick),
          description: desc.trim(),
        },
      ],
    })
    setTitle('')
    setDesc('')
  }

  return (
    <div style={{ height: '100%', overflowY: 'auto', padding: '1.75rem 2.25rem' }}>
      <div style={{ maxWidth: 960, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', flexWrap: 'wrap', gap: 10 }}>
          <div>
            <div style={{ fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.1em', color: 'var(--color-cinnabar)' }}>
              Multi-Track Chronology
            </div>
            <h1 style={{ margin: '0.2rem 0 0', fontSize: 24 }}>
              Timeline &amp; Custom Calendar {cal ? `(${cal.name})` : ''}
            </h1>
          </div>
          {cal && (
            <div style={{ fontSize: 11, color: 'var(--color-ink-muted)', background: 'var(--color-surface)', border: '1px solid var(--color-border)', padding: '0.4rem 0.7rem', borderRadius: 6 }}>
              Era: <strong>{cal.eraName}</strong> · {cal.months.length} months · {cal.daysPerWeek}-day week
            </div>
          )}
        </div>

        {/* Add Event */}
        <div style={{ background: 'var(--color-surface)', border: '1px solid var(--color-border)', borderRadius: 10, padding: '0.9rem', display: 'grid', gridTemplateColumns: '2fr 1.2fr 1fr 1fr auto', gap: 8, alignItems: 'center' }}>
          <input className="cinnabar-input" placeholder="Event title…" value={title} onChange={(e) => setTitle(e.target.value)} />
          <input className="cinnabar-input" placeholder="Display date" value={dateLabel} onChange={(e) => setDateLabel(e.target.value)} />
          <input type="number" className="cinnabar-input" placeholder="Tick (4120401)" value={tick} onChange={(e) => setTick(Number(e.target.value))} />
          <select className="cinnabar-select" value={trackId} onChange={(e) => setTrackId(e.target.value)}>
            {timeline.tracks.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
          <button type="button" className="btn-cinnabar" onClick={() => void handleAdd()}>
            <Plus size={12} /> Add
          </button>
        </div>

        {/* Chronological Track List */}
        <div style={{ position: 'relative', paddingLeft: 26, borderLeft: '2px solid var(--color-border)', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          {sortedEvents.map((ev) => {
            const track = timeline.tracks.find((t) => t.id === ev.trackId)
            const color = track?.color || '#dc4c2e'
            return (
              <div
                key={ev.id}
                style={{
                  position: 'relative',
                  background: 'var(--color-surface)',
                  border: '1px solid var(--color-border)',
                  borderLeft: `4px solid ${color}`,
                  borderRadius: 8,
                  padding: '0.9rem 1rem',
                }}
              >
                <span style={{ position: 'absolute', left: -34, top: 18, width: 12, height: 12, borderRadius: '50%', background: color, border: '2px solid var(--color-background)' }} />
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <span style={{ fontSize: 11, fontWeight: 700, color }}>{ev.dateLabel}</span>
                    <span style={{ fontSize: 10, color: 'var(--color-ink-muted)', textTransform: 'uppercase' }}>{track?.name}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => void saveTimeline({ ...timeline, events: timeline.events.filter((x) => x.id !== ev.id) })}
                    style={{ background: 'none', border: 'none', color: 'var(--color-ink-muted)', cursor: 'pointer' }}
                  >
                    <Trash2 size={12} />
                  </button>
                </div>
                <h3 style={{ margin: '0 0 4px', fontSize: 15 }}>{ev.title}</h3>
                {ev.description && <p style={{ margin: '0 0 8px', fontSize: 12.5, color: 'var(--color-ink-muted)' }}>{ev.description}</p>}

                {/* Auto-calculated Character Ages */}
                {charsWithBirth.length > 0 && (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 6 }}>
                    {charsWithBirth.map((ch) => {
                      const age = calculateAgeAtTick(ch.frontmatter.birth_tick, ev.tick)
                      if (age === null || age < 0) return null
                      return (
                        <span key={ch.path} style={{ fontSize: 10.5, padding: '2px 7px', borderRadius: 99, background: 'var(--color-background)', border: '1px solid var(--color-border)', color: 'var(--color-ink-muted)' }}>
                          {ch.frontmatter.name}: <strong style={{ color: 'var(--color-ink)' }}>{age} yrs</strong>
                        </span>
                      )
                    })}
                  </div>
                )}

                {ev.scenePath && (
                  <button
                    type="button"
                    onClick={() => openFileInTab('scene', ev.scenePath, ev.title)}
                    style={{ marginTop: 8, background: 'none', border: 'none', color: 'var(--color-cinnabar)', fontSize: 11.5, cursor: 'pointer', padding: 0 }}
                  >
                    Open linked scene →
                  </button>
                )}
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}