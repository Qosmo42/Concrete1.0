import { useId, type ReactNode } from 'react'

interface SliderProps {
  label: string
  value: number
  min: number
  max: number
  step?: number
  format?: (v: number) => string
  /** Se llama al empezar a arrastrar: guarda un punto de deshacer. */
  onStart?: () => void
  onChange: (v: number) => void
}

export function Slider({ label, value, min, max, step = 0.01, format, onStart, onChange }: SliderProps) {
  const id = useId()
  const fill = ((value - min) / (max - min)) * 100
  return (
    <div className="grid min-w-0 gap-0.5">
      <div className="flex items-baseline justify-between text-[12px]">
        <label htmlFor={id} className="font-medium text-ink/70">
          {label}
        </label>
        <output htmlFor={id} className="tabular-nums font-semibold">
          {format ? format(value) : value.toFixed(2)}
        </output>
      </div>
      <input
        id={id}
        type="range"
        className="range"
        min={min}
        max={max}
        step={step}
        value={value}
        style={{ ['--fill' as string]: `${fill}%` }}
        onPointerDown={onStart}
        onKeyDown={(e) => e.key.startsWith('Arrow') && onStart?.()}
        onChange={(e) => onChange(parseFloat(e.target.value))}
      />
    </div>
  )
}

interface ColorFieldProps {
  label: string
  value: string
  swatches: string[]
  onChange: (hex: string) => void
}

/** Selector de color propio: muestras rápidas + selector nativo + hexadecimal. */
export function ColorField({ label, value, swatches, onChange }: ColorFieldProps) {
  const id = useId()
  return (
    <fieldset className="grid gap-2">
      <legend className="mb-1 text-[12px] font-medium text-ink/70">{label}</legend>
      <div className="flex flex-wrap gap-1.5">
        {swatches.map((c) => (
          <button
            key={c}
            type="button"
            aria-label={`Color ${c}`}
            aria-pressed={c.toLowerCase() === value.toLowerCase()}
            onClick={() => onChange(c)}
            className="h-7 w-7 rounded-full shadow-[inset_0_0_0_1px_rgb(0_0_0/0.15)] transition-transform duration-200 ease-[var(--ease-spring)] hover:scale-110 aria-pressed:ring-2 aria-pressed:ring-ink aria-pressed:ring-offset-2 aria-pressed:ring-offset-white/60"
            style={{ background: c }}
          />
        ))}
        <label htmlFor={id} className="relative h-7 w-7 cursor-pointer overflow-hidden rounded-full shadow-[inset_0_0_0_1px_rgb(0_0_0/0.15)]" style={{ background: 'conic-gradient(#f00,#ff0,#0f0,#0ff,#00f,#f0f,#f00)' }} title="Otro color">
          <span className="sr-only">Elegir otro color</span>
          <input id={id} type="color" value={value} onChange={(e) => onChange(e.target.value)} className="absolute inset-0 cursor-pointer opacity-0" />
        </label>
      </div>
      <input
        aria-label={`${label} en hexadecimal`}
        value={value}
        onChange={(e) => /^#[0-9a-f]{6}$/i.test(e.target.value) && onChange(e.target.value)}
        className="h-8 w-28 rounded-lg bg-white/60 px-2 font-mono text-xs uppercase shadow-[inset_0_0_0_1px_rgb(0_0_0/0.1)]"
        maxLength={7}
      />
    </fieldset>
  )
}

export function Section({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }) {
  return (
    <section className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3">
      <div className="flex items-center justify-between">
        <h3 className="text-[13px] font-bold">{title}</h3>
        {action}
      </div>
      {children}
    </section>
  )
}

export function Select({ label, value, options, onChange }: { label: string; value: string; options: { id: string; label: string; hint?: string }[]; onChange: (v: string) => void }) {
  const id = useId()
  return (
    <div className="grid min-w-0 gap-1">
      <label htmlFor={id} className="text-[12px] font-medium text-ink/70">
        {label}
      </label>
      <select id={id} value={value} onChange={(e) => onChange(e.target.value)} className="h-10 w-full min-w-0 rounded-xl bg-white/70 px-3 text-sm font-medium shadow-[inset_0_0_0_1px_rgb(0_0_0/0.1)]">
        {options.map((o) => (
          <option key={o.id} value={o.id}>
            {o.label}
          </option>
        ))}
      </select>
    </div>
  )
}
