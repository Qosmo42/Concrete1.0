import type { RefObject } from 'react'
import { PRESETS, type Preset } from './groups.ts'
import { CircleIcon, CompanyIcon, LabIcon, PlusIcon } from './icons.tsx'

const ICONS = { company: CompanyIcon, lab: LabIcon, circle: CircleIcon }

type Props = {
  ref: RefObject<HTMLDivElement | null>
  onPick: (preset: Preset) => void
  onScratch: () => void
}

export function PresetPicker({ ref, onPick, onScratch }: Props) {
  return (
    <div ref={ref} className="presets" role="group" aria-labelledby="presets">
      <p id="presets" className="presets-label">
        どんな集まり？
      </p>
      {PRESETS.map((preset, index) => {
        const Icon = ICONS[preset.id]
        return (
          <button
            key={preset.id}
            type="button"
            className="preset"
            aria-label={`${preset.label}（${preset.groups.join('、')}）`}
            style={{ '--i': index }}
            onClick={() => onPick(preset)}
          >
            {/* 登場時に跳ねる枠と、ホバーで跳ねるアイコンを分け、互いの動きを打ち消さない */}
            <span className="preset-icon">
              <Icon />
            </span>
            {preset.label}
          </button>
        )
      })}
      <button type="button" className="scratch" onClick={onScratch}>
        <PlusIcon />
        自分で設定
      </button>
    </div>
  )
}
