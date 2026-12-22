import { useRef, type RefObject } from 'react'
import { formatNumber, formatSigned } from './format.ts'
import { UNITS, type Rounding, type UnitSetting } from './split.ts'

type Props = {
  ref: RefObject<HTMLDialogElement | null>
  unit: UnitSetting
  rounding: Rounding
  diffs: Record<Rounding, number>
  onUnitChange: (unit: UnitSetting) => void
  onRoundingChange: (rounding: Rounding) => void
}

const ROUNDINGS = [
  ['over', '多めに集める'],
  ['under', '少なめに集める'],
] as const

export function SettingsSheet({
  ref,
  unit,
  rounding,
  diffs,
  onUnitChange,
  onRoundingChange,
}: Props) {
  // シートの中で押して背景で離したときは、閉じない
  const pressedBackdrop = useRef(false)

  return (
    <dialog
      ref={ref}
      className="sheet"
      aria-label="端数の設定"
      onPointerDown={(e) => {
        pressedBackdrop.current = e.target === e.currentTarget
      }}
      onClick={(e) => {
        if (pressedBackdrop.current && e.target === e.currentTarget) {
          e.currentTarget.close()
        }
      }}
    >
      <form method="dialog" className="sheet-body">
        <fieldset className="units">
          <legend>支払い単位</legend>
          {(['auto', ...UNITS] as const).map((option) => (
            <label key={option} className="option">
              <input
                type="radio"
                name="unit"
                checked={unit === option}
                onChange={() => onUnitChange(option)}
              />
              {option === 'auto' ? '自動' : `${formatNumber(option)}円`}
            </label>
          ))}
        </fieldset>
        <fieldset className="roundings">
          <legend>端数</legend>
          {ROUNDINGS.map(([option, label]) => (
            <label key={option} className="option">
              <input
                type="radio"
                name="rounding"
                checked={rounding === option}
                onChange={() => onRoundingChange(option)}
              />
              {label}
              <span className="number">{formatSigned(diffs[option])}円</span>
            </label>
          ))}
        </fieldset>
        <button className="primary">完了</button>
      </form>
    </dialog>
  )
}
