import { type ReactNode, useEffect, useRef } from 'react'

/** shadcn/ui 风格的极简组件集（暗色令牌驱动） */

export function Button({
  children,
  onClick,
  variant = 'ghost',
  disabled,
  className = '',
  title,
}: {
  children: ReactNode
  onClick?: () => void
  variant?: 'primary' | 'ghost' | 'danger'
  disabled?: boolean
  className?: string
  title?: string
}) {
  const styles: Record<string, string> = {
    primary: 'bg-accent text-accent-ink hover:brightness-110 font-semibold',
    ghost: 'bg-surface2 border border-bd text-fg2 hover:text-fg hover:border-bd2',
    danger: 'border border-delete/40 bg-delete/10 text-delete hover:brightness-125 font-semibold',
  }
  return (
    <button
      title={title}
      disabled={disabled}
      onClick={onClick}
      className={`inline-flex h-8 items-center gap-1.5 rounded-lg px-3.5 text-[12.5px] font-medium transition active:translate-y-px disabled:cursor-not-allowed disabled:opacity-55 ${styles[variant]} ${className}`}
    >
      {children}
    </button>
  )
}

const METHOD_COLOR: Record<string, string> = {
  get: 'text-get bg-get/10 shadow-[inset_0_0_0_1px_rgba(90,169,255,.25)]',
  post: 'text-post bg-post/10 shadow-[inset_0_0_0_1px_rgba(70,212,126,.25)]',
  put: 'text-put bg-put/10 shadow-[inset_0_0_0_1px_rgba(255,180,84,.25)]',
  patch: 'text-patch bg-patch/10 shadow-[inset_0_0_0_1px_rgba(181,140,255,.25)]',
  delete: 'text-delete bg-delete/10 shadow-[inset_0_0_0_1px_rgba(255,111,111,.25)]',
}

export function MethodBadge({ method, className = '' }: { method: string; className?: string }) {
  const m = method.toLowerCase()
  return (
    <span className={`inline-block rounded px-1.5 py-1 text-center font-mono text-[11px] font-semibold tracking-[.07em] ${METHOD_COLOR[m] ?? 'text-fg3 bg-surface3'} ${className}`}>
      {method.toUpperCase()}
    </span>
  )
}

export function Chip({ active, onClick, children }: { active?: boolean; onClick?: () => void; children: ReactNode }) {
  return (
    <button
      aria-pressed={active}
      onClick={onClick}
      className={`rounded border px-2 py-1.5 font-mono text-[11px] font-semibold tracking-[.07em] transition ${
        active ? 'border-bd2 bg-surface3 text-fg' : 'border-bd text-fg3 hover:text-fg2'
      }`}
    >
      {children}
    </button>
  )
}

export function Switch({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label?: string }) {
  return (
    <button
      aria-pressed={on}
      aria-label={label ?? '开关'}
      onClick={() => onChange(!on)}
      className={`relative h-6 w-[38px] rounded-full border transition ${on ? 'border-transparent bg-accent' : 'border-bd2 bg-surface3'}`}
    >
      <span
        className={`absolute left-[3px] top-[4px] h-[16px] w-[16px] rounded-full transition-transform ${on ? 'translate-x-[14px] bg-accent-ink' : 'bg-fg2'}`}
      />
    </button>
  )
}

export function Tabs<T extends string>({ tabs, value, onChange }: { tabs: { key: T; label: string }[]; value: T; onChange: (k: T) => void }) {
  return (
    <div role="tablist" className="mb-4 flex gap-0.5 border-b border-bd">
      {tabs.map((t) => (
        <button
          key={t.key}
          role="tab"
          aria-selected={value === t.key}
          onClick={() => onChange(t.key)}
          className={`-mb-px rounded-t-md border-b-2 px-3 py-2 text-[12.5px] font-medium transition ${
            value === t.key ? 'border-accent text-fg' : 'border-transparent text-fg3 hover:text-fg2'
          }`}
        >
          {t.label}
        </button>
      ))}
    </div>
  )
}

export function Panel({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`rounded-[14px] border border-bd bg-surface ${className}`}>{children}</div>
}

export function SectionLabel({ children }: { children: ReactNode }) {
  return <div className="mb-2.5 text-[12px] font-semibold uppercase tracking-[.08em] text-fg3">{children}</div>
}

export function Input(props: React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      {...props}
      className={`h-8 w-full rounded-lg border border-bd bg-surface2 px-3 text-[12.5px] placeholder:text-fg3 focus:border-bd2 focus:outline-none ${props.className ?? ''}`}
    />
  )
}

export function Select(props: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      {...props}
      className={`h-8 rounded-lg border border-bd bg-surface2 px-2.5 text-[12.5px] focus:border-bd2 focus:outline-none ${props.className ?? ''}`}
    />
  )
}

export function StatusPill({ status }: { status: number | string }) {
  const ok = typeof status === 'number' && status >= 200 && status < 300
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-1 font-mono text-[12px] font-semibold ${
        ok ? 'border-post/30 bg-post/10 text-post' : 'border-delete/30 bg-delete/10 text-delete'
      }`}
    >
      {status} {ok ? 'OK' : ''}
    </span>
  )
}

export function Toasts({ items }: { items: { id: number; text: string; err?: boolean }[] }) {
  return (
    <div role="status" aria-live="polite" className="fixed bottom-4 right-4 z-50 flex flex-col gap-2">
      {items.map((t) => (
        <div key={t.id} className={`flex items-center gap-2 rounded-[10px] border border-bd2 bg-surface3 px-3.5 py-2.5 text-[12.5px] shadow-[0_10px_28px_var(--shadow)] ${t.err ? 'text-delete' : ''}`}>
          {t.text}
        </div>
      ))}
    </div>
  )
}

export function Modal({ open, title, children, onClose }: { open: boolean; title: string; children: ReactNode; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (open) ref.current?.focus()
  }, [open])
  if (!open) return null
  return (
    <div
      className="fixed inset-0 z-[100] grid place-items-center bg-[rgba(4,6,8,.6)]"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div role="alertdialog" aria-modal aria-label={title} tabIndex={-1} ref={ref} className="w-[440px] max-w-[90vw] rounded-2xl border border-bd2 bg-surface2 p-5 shadow-[0_24px_64px_rgba(0,0,0,.55)] outline-none">
        <h2 className="mb-2 text-[14.5px] font-semibold">{title}</h2>
        {children}
      </div>
    </div>
  )
}

export function Spinner({ className = '' }: { className?: string }) {
  return (
    <svg className={`h-3.5 w-3.5 animate-spin ${className}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden>
      <path d="M12 3a9 9 0 1 1-9 9" />
    </svg>
  )
}

export function EmptyState({ title, desc, action }: { title: string; desc?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center px-4 py-10 text-center">
      <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" className="mb-2.5 text-fg3" aria-hidden>
        <circle cx="11" cy="11" r="7" />
        <path d="m20 20-3.8-3.8M8.2 11h5.6" />
      </svg>
      <div className="font-semibold text-fg">{title}</div>
      {desc ? <div className="mt-1 text-fg2">{desc}</div> : null}
      {action ? <div className="mt-3.5">{action}</div> : null}
    </div>
  )
}
