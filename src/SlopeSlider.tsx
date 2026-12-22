type Props = {
  value: number
  valueText: string
  topLabel: string
  disabled?: boolean
  onChange: (value: number) => void
}

const BARS = 25

export function SlopeSlider({
  value,
  valueText,
  topLabel,
  disabled,
  onChange,
}: Props) {
  return (
    <>
      <div className="slope-track">
        <div className="slope-bars" aria-hidden="true">
          {Array.from({ length: BARS }, (_, i) => {
            const position = i / (BARS - 1)
            return (
              <i
                key={i}
                data-on={position * 100 <= value || undefined}
                style={{ height: `${20 + position * 80}%` }}
              />
            )
          })}
        </div>
        <input
          type="range"
          min={0}
          max={100}
          aria-label="傾斜"
          aria-valuetext={valueText || undefined}
          value={value}
          disabled={disabled}
          onChange={(e) => onChange(Number(e.currentTarget.value))}
        />
      </div>
      <div className="slope-ends" aria-hidden="true">
        <span>平等</span>
        <span>{topLabel}のみ</span>
      </div>
    </>
  )
}
