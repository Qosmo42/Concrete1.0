// Accessible confirmation dialog. With `typeToConfirm`, the user must type an exact value
// (used for irreversible actions such as deleting an account).
import { useEffect, useRef, useState } from 'react'

export default function ConfirmDialog({ title, message, confirmLabel = 'Confirmer', danger, typeToConfirm, onConfirm, onCancel }) {
  const [typed, setTyped] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const first = useRef(null)
  useEffect(() => {
    first.current?.focus()
    const onKey = (e) => e.key === 'Escape' && onCancel()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onCancel])
  const ok = !typeToConfirm || typed === typeToConfirm
  const run = async () => {
    setBusy(true); setError(null)
    try { await onConfirm(typed) } catch (err) { setError(err.message); setBusy(false) }
  }
  return (
    <div className="modal" role="alertdialog" aria-modal="true" aria-labelledby="confirm-title">
      <div className="card stack modal-body" style={{ width: 'min(480px, 100%)' }}>
        <h2 id="confirm-title" style={{ margin: 0, fontSize: '1.15rem' }}>{title}</h2>
        <div className="muted">{message}</div>
        {typeToConfirm && (
          <label className="field">Saisissez <strong>{typeToConfirm}</strong> pour confirmer
            <input ref={first} className="input" value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" />
          </label>
        )}
        {error && <div className="alert alert-error">{error}</div>}
        <div className="row" style={{ justifyContent: 'flex-end' }}>
          <button ref={typeToConfirm ? null : first} className="btn" onClick={onCancel}>Annuler</button>
          <button className={`btn ${danger ? 'btn-danger-solid' : 'btn-primary'}`} disabled={!ok || busy} onClick={run}>{confirmLabel}</button>
        </div>
      </div>
    </div>
  )
}
