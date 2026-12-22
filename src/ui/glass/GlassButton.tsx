import { forwardRef, type ButtonHTMLAttributes, type PointerEvent, type ReactNode } from 'react'
import { motion, type HTMLMotionProps } from 'framer-motion'

type Variant = 'glass' | 'ink' | 'dark' | 'clear'
type Size = 'sm' | 'md' | 'lg' | 'icon' | 'icon-sm'

export interface GlassButtonProps extends Omit<HTMLMotionProps<'button'>, 'children'> {
  variant?: Variant
  size?: Size
  active?: boolean
  children?: ReactNode
  type?: ButtonHTMLAttributes<HTMLButtonElement>['type']
}

const sizes: Record<Size, string> = {
  sm: 'h-9 px-4 text-[13px] gap-1.5',
  md: 'h-11 px-5 text-sm gap-2',
  lg: 'h-14 px-7 text-base gap-2.5',
  icon: 'h-11 w-11',
  'icon-sm': 'h-9 w-9',
}

const variants: Record<Variant, string> = {
  glass: 'glass refract text-ink',
  dark: 'glass glass-dark refract',
  ink: 'bg-ink text-paper shadow-[inset_0_1px_0_rgb(255_255_255/0.25),0_8px_24px_-8px_rgb(0_0_0/0.5)]',
  clear: 'text-ink hover:bg-black/5',
}

/** Glare que sigue al dedo o al mouse, como en el vidrio de Apple. */
const trackGlare = (e: PointerEvent<HTMLButtonElement>) => {
  const r = e.currentTarget.getBoundingClientRect()
  e.currentTarget.style.setProperty('--mx', `${((e.clientX - r.left) / r.width) * 100}%`)
  e.currentTarget.style.setProperty('--my', `${((e.clientY - r.top) / r.height) * 100}%`)
}

export const GlassButton = forwardRef<HTMLButtonElement, GlassButtonProps>(function GlassButton(
  { variant = 'glass', size = 'md', active, className = '', children, type = 'button', onPointerMove, disabled, ...rest },
  ref,
) {
  return (
    <motion.button
      ref={ref}
      type={type}
      disabled={disabled}
      onPointerMove={(e) => {
        trackGlare(e)
        onPointerMove?.(e)
      }}
      whileHover={disabled ? undefined : { scale: 1.035 }}
      whileTap={disabled ? undefined : { scaleX: 1.06, scaleY: 0.92 }}
      transition={{ type: 'spring', stiffness: 520, damping: 22, mass: 0.6 }}
      className={[
        'relative inline-flex shrink-0 select-none items-center justify-center rounded-full font-semibold',
        'transition-[background-color,color,opacity] duration-200 disabled:cursor-not-allowed disabled:opacity-40',
        sizes[size],
        variants[variant],
        active ? 'ring-2 ring-ink/80' : '',
        className,
      ].join(' ')}
      {...rest}
    >
      <span className="relative z-[2] inline-flex items-center gap-[inherit]">{children}</span>
    </motion.button>
  )
})
