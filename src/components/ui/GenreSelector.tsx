import React from 'react'
import { GENRE_PRESETS } from '../../lib/v3/workspaces'

interface GenreSelectorProps {
  value: string
  onChange: (value: string) => void
  style?: React.CSSProperties
}

export const GenreSelector: React.FC<GenreSelectorProps> = ({ value, onChange, style }) => {
  const isPreset = GENRE_PRESETS.slice(0, -1).includes(value)
  const selectValue = isPreset ? value : 'Other (Custom...)'

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6, ...style }}>
      <select
        className="cinnabar-select"
        style={{ width: '100%' }}
        value={selectValue}
        onChange={(e) => {
          if (e.target.value === 'Other (Custom...)') {
            if (isPreset) onChange('')
          } else {
            onChange(e.target.value)
          }
        }}
      >
        {GENRE_PRESETS.map((g) => (
          <option key={g} value={g}>{g}</option>
        ))}
      </select>
      {selectValue === 'Other (Custom...)' && (
        <input
          className="cinnabar-input"
          style={{ width: '100%' }}
          placeholder="Type your custom genre…"
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
      )}
    </div>
  )
}
