import { motion } from 'framer-motion'
import { useId } from 'react'

interface Option<T extends string> {
  value: T
  label: string
}

interface Props<T extends string> {
  value: T
  options: Option<T>[]
  onChange: (v: T) => void
  label: string
  size?: 'sm' | 'md'
  className?: string
}

/** Selector segmentado: el indicador viaja como una lente de vidrio. */
export function GlassSegmented<T extends string>({ value, options, onChange, label, size = 'md', className = '' }: Props<T>) {
  const id = useId()
  return (
    <div role="radiogroup" aria-label={label} className={`glass refract inline-flex rounded-full p-1 ${className}`}>
      {options.map((o) => {
        const on = o.value === value
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onChange(o.value)}
            className={`relative z-[2] rounded-full font-semibold transition-colors ${size === 'sm' ? 'h-8 px-3 text-xs' : 'h-9 px-4 text-[13px]'} ${on ? 'text-paper' : 'text-ink/70 hover:text-ink'}`}
          >
            {on && (
              <motion.span
                layoutId={`seg-${id}`}
                className="absolute inset-0 rounded-full bg-ink shadow-[inset_0_1px_0_rgb(255_255_255/0.3),0_4px_14px_-4px_rgb(0_0_0/0.6)]"
                transition={{ type: 'spring', stiffness: 480, damping: 32 }}
              />
            )}
            <span className="relative whitespace-nowrap">{o.label}</span>
          </button>
        )
      })}
    </div>
  )
}
