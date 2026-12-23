import { Volume2, VolumeX } from 'lucide-react'
import React, { useState } from 'react'
import { ambientAudio, type AmbientChannel } from '../../lib/v318/ambientAudio'

const CHANNELS: Array<{ id: AmbientChannel; label: string }> = [
  { id: 'rain', label: 'Gentle Rain' },
  { id: 'wind', label: 'Mountain Wind' },
  { id: 'hearth', label: 'Warm Hearth' },
  { id: 'brush', label: 'Soft Brush' },
]

export const AmbientMixerPopover: React.FC = () => {
  const [open, setOpen] = useState(false)
  const [vols, setVols] = useState<Record<AmbientChannel, number>>({ rain: 0, wind: 0, hearth: 0, brush: 0 })
  const activeAny = Object.values(vols).some((v) => v > 0)

  return (
    <div style={{ position: 'relative' }}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="btn-ghost"
        style={{ padding: '2px 7px', fontSize: 11, borderColor: activeAny ? 'var(--color-cinnabar)' : undefined }}
        title="Offline Ambient Soundscape Mixer"
      >
        {activeAny ? <Volume2 size={11} color="var(--color-cinnabar)" /> : <VolumeX size={11} />}
      </button>
      {open && (
        <div
          style={{
            position: 'absolute',
            right: 0,
            top: '120%',
            width: 220,
            background: 'var(--color-surface)',
            border: '1px solid var(--color-border)',
            borderRadius: 8,
            padding: '0.75rem',
            boxShadow: '0 14px 36px rgba(0,0,0,0.45)',
            zIndex: 800,
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 11, fontWeight: 700 }}>
            <span>Offline Soundscape</span>
            <button
              type="button"
              onClick={() => {
                ambientAudio.stopAll()
                setVols({ rain: 0, wind: 0, hearth: 0, brush: 0 })
              }}
              style={{ background: 'none', border: 'none', color: 'var(--color-cinnabar)', cursor: 'pointer', fontSize: 10 }}
            >
              Mute All
            </button>
          </div>
          {CHANNELS.map((ch) => (
            <label key={ch.id} style={{ display: 'flex', flexDirection: 'column', gap: 2, fontSize: 11, color: 'var(--color-ink-muted)' }}>
              <span style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span>{ch.label}</span>
                <span>{Math.round(vols[ch.id] * 100)}%</span>
              </span>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={vols[ch.id]}
                style={{ accentColor: 'var(--color-cinnabar)' }}
                onChange={(e) => {
                  const v = Number(e.target.value)
                  setVols((prev) => ({ ...prev, [ch.id]: v }))
                  ambientAudio.setVolume(ch.id, v)
                }}
              />
            </label>
          ))}
        </div>
      )}
    </div>
  )
}
