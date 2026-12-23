import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import { AlertCircle, CheckCircle2, X } from 'lucide-react'
import { PARTNERS, partnerById } from '../config/partners'

/* ---------------- Modal ---------------- */
export function Modal({
  title,
  onClose,
  children,
  footer,
  wide,
}: {
  title: string
  onClose: () => void
  children: ReactNode
  footer?: ReactNode
  wide?: boolean
}) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [onClose])
  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" style={wide ? { width: 'min(820px,100%)' } : undefined} role="dialog" aria-label={title}>
        <header>
          <h2>{title}</h2>
          <button className="btn icon ghost" onClick={onClose} aria-label="Fechar">
            <X size={18} />
          </button>
        </header>
        <div className="body">{children}</div>
        {footer && <footer>{footer}</footer>}
      </div>
    </div>
  )
}

/* ---------------- Campos ---------------- */
export function Field({ label, children, full }: { label: string; children: ReactNode; full?: boolean }) {
  return (
    <label className={`field${full ? ' full' : ''}`}>
      <span>{label}</span>
      {children}
    </label>
  )
}

export function PartnerSelect({
  value,
  onChange,
  allowAll,
  allowNone,
}: {
  value: string | null
  onChange: (v: string | null) => void
  allowAll?: boolean
  allowNone?: boolean
}) {
  return (
    <select value={value ?? ''} onChange={(e) => onChange(e.target.value || null)}>
      {allowNone && <option value="">—</option>}
      {allowAll && <option value="todos">Todos os sócios</option>}
      {PARTNERS.map((p) => (
        <option key={p.id} value={p.id}>
          {p.name}
        </option>
      ))}
    </select>
  )
}

/* ---------------- Avatar ---------------- */
export function Avatar({ id, sm, title }: { id?: string | null; sm?: boolean; title?: string }) {
  if (id === 'todos')
    return (
      <span className={`avatar all${sm ? ' sm' : ''}`} title="Todos os sócios">
        3S
      </span>
    )
  const p = partnerById(id)
  if (!p) return null
  return (
    <span className={`avatar${sm ? ' sm' : ''}`} title={title ?? p.name}>
      {p.initials}
    </span>
  )
}

/* ---------------- Vazio ---------------- */
export function Empty({ icon, title, text, action }: { icon: ReactNode; title: string; text?: string; action?: ReactNode }) {
  return (
    <div className="empty">
      {icon}
      <b>{title}</b>
      {text && <div className="small">{text}</div>}
      {action && <div className="mt">{action}</div>}
    </div>
  )
}

/* ---------------- KPI ---------------- */
export function Kpi({
  icon,
  label,
  value,
  sub,
  highlight,
}: {
  icon: ReactNode
  label: string
  value: ReactNode
  sub?: ReactNode
  highlight?: boolean
}) {
  return (
    <div className={`card kpi${highlight ? ' highlight gold' : ''}`}>
      <div className="label">
        {icon}
        {label}
      </div>
      <div className="value">{value}</div>
      {sub && <div className="sub">{sub}</div>}
    </div>
  )
}

export function Progress({ value, ok }: { value: number; ok?: boolean }) {
  const v = Math.max(0, Math.min(100, value))
  return (
    <div className={`progress${ok ? ' ok' : ''}`} role="progressbar" aria-valuenow={Math.round(v)} aria-valuemin={0} aria-valuemax={100}>
      <i style={{ width: `${v}%` }} />
    </div>
  )
}

/* ---------------- Toast ---------------- */
type Toast = { id: number; kind: 'ok' | 'bad'; text: string }
const ToastCtx = createContext<(text: string, kind?: 'ok' | 'bad') => void>(() => {})
export function ToastProvider({ children }: { children: ReactNode }) {
  const [list, setList] = useState<Toast[]>([])
  const push = useCallback((text: string, kind: 'ok' | 'bad' = 'ok') => {
    const id = Date.now() + Math.random()
    setList((l) => [...l, { id, kind, text }])
    setTimeout(() => setList((l) => l.filter((t) => t.id !== id)), 3200)
  }, [])
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="toasts" aria-live="polite">
        {list.map((t) => (
          <div key={t.id} className={`toast ${t.kind}`}>
            {t.kind === 'ok' ? <CheckCircle2 size={18} /> : <AlertCircle size={18} />}
            {t.text}
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  )
}
export const useToast = () => useContext(ToastCtx)

/** Executa uma ação assíncrona mostrando sucesso/erro. */
export function useRun() {
  const toast = useToast()
  return async (fn: () => Promise<unknown>, ok?: string) => {
    try {
      await fn()
      if (ok) toast(ok)
      return true
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Algo deu errado', 'bad')
      return false
    }
  }
}

/** Atalho de formulário: estado + setter por campo */
export function useForm<T extends object>(initial: T) {
  const [v, setV] = useState<T>(initial)
  const set =
    <K extends keyof T>(k: K) =>
    (val: T[K]) =>
      setV((s) => ({ ...s, [k]: val }))
  const bind = <K extends keyof T>(k: K, kind: 'text' | 'number' = 'text') => ({
    value: (v[k] ?? '') as string | number,
    onChange: (e: { target: { value: string } }) =>
      setV((s) => ({ ...s, [k]: kind === 'number' ? (e.target.value === '' ? 0 : Number(e.target.value)) : e.target.value })),
  })
  return { v, setV, set, bind }
}
