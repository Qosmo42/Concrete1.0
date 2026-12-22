import { useEffect, useRef, type CSSProperties, type ReactNode } from 'react'

export function cx(...xs: (string | false | null | undefined)[]) {
  return xs.filter(Boolean).join(' ')
}

export function Card({ children, className, onClick }: { children: ReactNode; className?: string; onClick?: () => void }) {
  return (
    <div
      onClick={onClick}
      className={cx(
        'rounded-2xl bg-white/95 dark:bg-slate-900/80 dark:backdrop-blur shadow-card ring-1 ring-black/5 dark:ring-white/10',
        onClick && 'cursor-pointer hover:ring-brand-300 transition',
        className,
      )}
    >
      {children}
    </div>
  )
}

export function Button({
  children, onClick, variant = 'primary', className, disabled, type = 'button', title,
}: {
  children: ReactNode
  onClick?: () => void
  variant?: 'primary' | 'ghost' | 'soft' | 'danger' | 'outline'
  className?: string
  disabled?: boolean
  type?: 'button' | 'submit'
  title?: string
}) {
  const v = {
    primary: 'btn3d bg-gradient-to-b from-brand-600 to-brand-800 text-white',
    soft: 'btn3d flat-edge bg-brand-50 text-brand-800 hover:bg-brand-100 dark:bg-brand-950 dark:text-brand-200',
    ghost: 'text-slate-600 hover:bg-slate-100 active:scale-95 dark:text-slate-300 dark:hover:bg-slate-800',
    outline: 'btn3d flat-edge bg-white ring-1 ring-slate-300 dark:bg-slate-900 dark:ring-slate-600 hover:bg-slate-50 dark:hover:bg-slate-800',
    danger: 'btn3d bg-gradient-to-b from-rose-500 to-rose-700 text-white',
  }[variant]
  return (
    <button
      type={type}
      title={title}
      disabled={disabled}
      onClick={onClick}
      className={cx('inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition disabled:opacity-40 disabled:cursor-not-allowed', v, className)}
    >
      {children}
    </button>
  )
}

export function Chip({ active, children, onClick }: { active?: boolean; children: ReactNode; onClick?: () => void }) {
  return (
    <button
      onClick={onClick}
      className={cx(
        'whitespace-nowrap rounded-full px-3 py-1.5 text-xs font-semibold ring-1 transition active:scale-95',
        active
          ? 'bg-brand-700 text-white ring-brand-700'
          : 'bg-white text-slate-700 ring-slate-200 hover:ring-brand-300 dark:bg-slate-900 dark:text-slate-200 dark:ring-slate-700',
      )}
    >
      {children}
    </button>
  )
}

export function Pill({ children, tone = 'slate' }: { children: ReactNode; tone?: 'slate' | 'brand' | 'amber' | 'emerald' | 'rose' | 'sky' }) {
  const t = {
    slate: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
    brand: 'bg-brand-100 text-brand-800 dark:bg-brand-950 dark:text-brand-200',
    amber: 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-200',
    emerald: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200',
    rose: 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-200',
    sky: 'bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-200',
  }[tone]
  return <span className={cx('inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold', t)}>{children}</span>
}

export function Bar({ value, tone = 'brand' }: { value: number; tone?: 'brand' | 'emerald' | 'amber' }) {
  const c = { brand: 'bg-brand-600', emerald: 'bg-emerald-500', amber: 'bg-amber-500' }[tone]
  return (
    <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
      <div className={cx('h-full rounded-full transition-all', c)} style={{ width: `${Math.max(0, Math.min(100, value))}%` }} />
    </div>
  )
}

export function Modal({ open, onClose, title, children, wide }: { open: boolean; onClose: () => void; title: string; children: ReactNode; wide?: boolean }) {
  useEffect(() => {
    if (!open) return
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [open, onClose])
  if (!open) return null
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-0 sm:items-center sm:p-6" onClick={onClose}>
      <div
        onClick={(e) => e.stopPropagation()}
        className={cx('max-h-[90vh] w-full overflow-auto rounded-t-3xl bg-white p-5 shadow-2xl dark:bg-slate-900 sm:rounded-3xl', wide ? 'sm:max-w-3xl' : 'sm:max-w-lg')}
      >
        <div className="mb-4 flex items-center justify-between gap-3">
          <h3 className="text-lg font-bold">{title}</h3>
          <button onClick={onClose} className="rounded-full p-2 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800" aria-label="Close">
            ✕
          </button>
        </div>
        {children}
      </div>
    </div>
  )
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="rounded-2xl border-2 border-dashed border-slate-200 p-8 text-center dark:border-slate-700">
      <p className="font-semibold text-slate-700 dark:text-slate-200">{title}</p>
      {children && <div className="mt-2 text-sm text-slate-500">{children}</div>}
    </div>
  )
}

export function Spinner({ label = 'Loading…' }: { label?: string }) {
  return (
    <div className="flex items-center gap-3 p-6 text-slate-500">
      <span className="h-5 w-5 animate-spin rounded-full border-2 border-brand-600 border-t-transparent" />
      {label}
    </div>
  )
}

export function SectionTitle({ children, right }: { children: ReactNode; right?: ReactNode }) {
  return (
    <div className="mb-3 mt-6 flex items-end justify-between gap-3">
      <h2 className="text-base font-bold tracking-tight text-slate-900 dark:text-white">{children}</h2>
      {right}
    </div>
  )
}

/** Renders text, using the Tamil font stack when the text is Tamil. */
export function Txt({ children, className }: { children: string; className?: string }) {
  const ta = /[\u0B80-\u0BFF]/.test(children)
  return <span className={cx(ta && 'font-tamil leading-loose', className)}>{children}</span>
}

/** A tile that tilts toward the pointer in 3D and sinks when pressed. */
export function Tile({
  children, href, onClick, className, style,
}: { children: ReactNode; href?: string; onClick?: () => void; className?: string; style?: CSSProperties }) {
  const ref = useRef<HTMLAnchorElement & HTMLButtonElement>(null)
  const move = (e: React.PointerEvent) => {
    const el = ref.current
    if (!el) return
    const r = el.getBoundingClientRect()
    const x = (e.clientX - r.left) / r.width
    const y = (e.clientY - r.top) / r.height
    el.style.setProperty('--ry', `${(x - 0.5) * 16}deg`)
    el.style.setProperty('--rx', `${(0.5 - y) * 14}deg`)
    el.style.setProperty('--mx', `${x * 100}%`)
    el.style.setProperty('--my', `${y * 100}%`)
  }
  const reset = () => {
    const el = ref.current
    if (!el) return
    el.style.setProperty('--rx', '0deg')
    el.style.setProperty('--ry', '0deg')
    el.style.setProperty('--s', '1')
  }
  const down = () => ref.current?.style.setProperty('--s', '0.95')
  const up = () => ref.current?.style.setProperty('--s', '1')
  const cls = cx('tile3d block rounded-2xl text-left shadow-card', className)
  const handlers = { onPointerMove: move, onPointerLeave: reset, onPointerDown: down, onPointerUp: up, onPointerCancel: reset }
  if (href)
    return <a ref={ref} href={href} className={cls} style={style} {...handlers}>{children}</a>
  return <button ref={ref} type="button" onClick={onClick} className={cls} style={style} {...handlers}>{children}</button>
}

/** Circular progress ring. */
export function Ring({ value, size = 56, stroke = 6, label, tone = '#fbbf24' }: { value: number; size?: number; stroke?: number; label?: ReactNode; tone?: string }) {
  const r = (size - stroke) / 2
  const c = 2 * Math.PI * r
  const v = Math.max(0, Math.min(100, value))
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} stroke="currentColor" strokeOpacity={0.18} strokeWidth={stroke} fill="none" />
        <circle cx={size / 2} cy={size / 2} r={r} stroke={tone} strokeWidth={stroke} fill="none" strokeLinecap="round"
          strokeDasharray={c} strokeDashoffset={c * (1 - v / 100)} style={{ transition: 'stroke-dashoffset .8s cubic-bezier(.2,.8,.2,1)' }} />
      </svg>
      <div className="absolute inset-0 flex items-center justify-center text-xs font-extrabold">{label ?? `${Math.round(v)}%`}</div>
    </div>
  )
}
