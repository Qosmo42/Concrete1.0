import React, { useEffect, useState } from 'react'
import { create } from 'zustand'
import { StudioModal } from './StudioModal'

export type ToastTone = 'info' | 'success' | 'warning' | 'error'

export interface ToastItem {
  id: string
  title: string
  message?: string
  tone: ToastTone
}

export interface PromptField {
  key: string
  label: string
  type?: 'text' | 'textarea' | 'select'
  placeholder?: string
  defaultValue?: string
  required?: boolean
  options?: Array<{ value: string; label: string }>
}

interface ActivePrompt {
  title: string
  subtitle?: string
  confirmText: string
  fields: PromptField[]
  resolve: (values: Record<string, string> | null) => void
}

interface ActiveConfirm {
  title: string
  message: string
  confirmText: string
  cancelText: string
  destructive?: boolean
  resolve: (accepted: boolean) => void
}

interface DialogStore {
  promptState: ActivePrompt | null
  confirmState: ActiveConfirm | null
  toasts: ToastItem[]
  openPrompt: (opts: Omit<ActivePrompt, 'resolve' | 'confirmText'> & { confirmText?: string }) => Promise<Record<string, string> | null>
  openConfirm: (opts: Omit<ActiveConfirm, 'resolve' | 'confirmText' | 'cancelText'> & { confirmText?: string; cancelText?: string }) => Promise<boolean>
  closePrompt: (result: Record<string, string> | null) => void
  closeConfirm: (accepted: boolean) => void
  notify: (title: string, message?: string, tone?: ToastTone) => void
  dismissToast: (id: string) => void
}

export const useDialogStore = create<DialogStore>((set, get) => ({
  promptState: null,
  confirmState: null,
  toasts: [],

  openPrompt: (opts) =>
    new Promise((resolve) => {
      set({
        promptState: {
          title: opts.title,
          subtitle: opts.subtitle,
          confirmText: opts.confirmText || 'Save',
          fields: opts.fields,
          resolve,
        },
      })
    }),

  openConfirm: (opts) =>
    new Promise((resolve) => {
      set({
        confirmState: {
          title: opts.title,
          message: opts.message,
          confirmText: opts.confirmText || 'Confirm',
          cancelText: opts.cancelText || 'Cancel',
          destructive: opts.destructive,
          resolve,
        },
      })
    }),

  closePrompt: (result) => {
    const cur = get().promptState
    set({ promptState: null })
    cur?.resolve(result)
  },

  closeConfirm: (accepted) => {
    const cur = get().confirmState
    set({ confirmState: null })
    cur?.resolve(accepted)
  },

  notify: (title, message, tone = 'info') => {
    const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
    set((s) => ({ toasts: [...s.toasts.slice(-3), { id, title, message, tone }] }))
    setTimeout(() => {
      get().dismissToast(id)
    }, 3600)
  },

  dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
}))

export const studioDialog = {
  prompt: (title: string, label: string, defaultValue = '', placeholder = '') =>
    useDialogStore
      .getState()
      .openPrompt({
        title,
        fields: [{ key: 'value', label, defaultValue, placeholder, required: true }],
      })
      .then((res) => (res ? res.value.trim() : null)),
  form: (opts: { title: string; subtitle?: string; confirmText?: string; fields: PromptField[] }) =>
    useDialogStore.getState().openPrompt(opts),
  confirm: (title: string, message: string, opts?: { confirmText?: string; destructive?: boolean }) =>
    useDialogStore.getState().openConfirm({ title, message, ...opts }),
  notify: (title: string, message?: string, tone: ToastTone = 'info') =>
    useDialogStore.getState().notify(title, message, tone),
}

const TONE_COLOR: Record<ToastTone, string> = {
  info: 'var(--color-cinnabar)',
  success: 'var(--color-jade)',
  warning: 'var(--color-amber)',
  error: 'var(--color-crimson)',
}

export const StudioDialogHost: React.FC = () => {
  const promptState = useDialogStore((s) => s.promptState)
  const confirmState = useDialogStore((s) => s.confirmState)
  const toasts = useDialogStore((s) => s.toasts)
  const closePrompt = useDialogStore((s) => s.closePrompt)
  const closeConfirm = useDialogStore((s) => s.closeConfirm)
  const dismissToast = useDialogStore((s) => s.dismissToast)

  const [values, setValues] = useState<Record<string, string>>({})

  useEffect(() => {
    if (!promptState) return
    const next: Record<string, string> = {}
    for (const f of promptState.fields) next[f.key] = f.defaultValue ?? ''
    setValues(next)
  }, [promptState])

  const submitPrompt = (e: React.FormEvent) => {
    e.preventDefault()
    if (!promptState) return
    for (const f of promptState.fields) {
      if (f.required && !(values[f.key] || '').trim()) return
    }
    closePrompt(values)
  }

  return (
    <>
      <StudioModal
        open={Boolean(promptState)}
        title={promptState?.title || ''}
        subtitle={promptState?.subtitle}
        onClose={() => closePrompt(null)}
      >
        {promptState && (
          <form onSubmit={submitPrompt} style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
            {promptState.fields.map((f, idx) => (
              <div key={f.key}>
                <label style={{ display: 'block', fontSize: 11, fontWeight: 600, color: 'var(--color-ink-muted)', marginBottom: 4 }}>
                  {f.label}
                </label>
                {f.type === 'select' ? (
                  <select
                    className="cinnabar-select"
                    style={{ width: '100%' }}
                    value={values[f.key] ?? ''}
                    onChange={(e) => setValues((v) => ({ ...v, [f.key]: e.target.value }))}
                  >
                    {(f.options || []).map((o) => (
                      <option key={o.value} value={o.value}>{o.label}</option>
                    ))}
                  </select>
                ) : f.type === 'textarea' ? (
                  <textarea
                    rows={3}
                    autoFocus={idx === 0}
                    className="cinnabar-textarea"
                    style={{ width: '100%', resize: 'vertical' }}
                    placeholder={f.placeholder}
                    value={values[f.key] ?? ''}
                    onChange={(e) => setValues((v) => ({ ...v, [f.key]: e.target.value }))}
                  />
                ) : (
                  <input
                    autoFocus={idx === 0}
                    className="cinnabar-input"
                    style={{ width: '100%' }}
                    placeholder={f.placeholder}
                    value={values[f.key] ?? ''}
                    onChange={(e) => setValues((v) => ({ ...v, [f.key]: e.target.value }))}
                  />
                )}
              </div>
            ))}
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 4 }}>
              <button type="button" className="btn-ghost" onClick={() => closePrompt(null)}>Cancel</button>
              <button type="submit" className="btn-cinnabar">{promptState.confirmText}</button>
            </div>
          </form>
        )}
      </StudioModal>

      <StudioModal
        open={Boolean(confirmState)}
        title={confirmState?.title || ''}
        onClose={() => closeConfirm(false)}
      >
        {confirmState && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            <p style={{ margin: 0, fontSize: 13, lineHeight: 1.55, color: 'var(--color-ink-muted)' }}>
              {confirmState.message}
            </p>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button type="button" className="btn-ghost" onClick={() => closeConfirm(false)}>
                {confirmState.cancelText}
              </button>
              <button
                type="button"
                className="btn-cinnabar"
                style={confirmState.destructive ? { background: 'var(--color-crimson)' } : undefined}
                onClick={() => closeConfirm(true)}
              >
                {confirmState.confirmText}
              </button>
            </div>
          </div>
        )}
      </StudioModal>

      {toasts.length > 0 && (
        <div style={{ position: 'fixed', right: 16, bottom: 44, zIndex: 2400, display: 'flex', flexDirection: 'column', gap: 8, pointerEvents: 'none' }}>
          {toasts.map((t) => (
            <div
              key={t.id}
              onClick={() => dismissToast(t.id)}
              style={{
                pointerEvents: 'auto',
                cursor: 'pointer',
                minWidth: 240,
                maxWidth: 360,
                background: 'var(--color-surface)',
                border: '1px solid var(--color-border)',
                borderLeft: `4px solid ${TONE_COLOR[t.tone]}`,
                borderRadius: 8,
                padding: '0.6rem 0.85rem',
                boxShadow: '0 12px 28px rgba(0,0,0,0.45)',
                color: 'var(--color-ink)',
                fontSize: 12,
              }}
            >
              <strong style={{ display: 'block', marginBottom: t.message ? 2 : 0 }}>{t.title}</strong>
              {t.message && <span style={{ color: 'var(--color-ink-muted)', fontSize: 11.5 }}>{t.message}</span>}
            </div>
          ))}
        </div>
      )}
    </>
  )
}
