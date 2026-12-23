// v13: "save to my library" and "report a problem" buttons, shared by lessons, PDFs, videos, exams.
import { useEffect, useState } from 'react'
import { api } from '../../lib/api'
import { useAuth } from '../../lib/auth'

export const REPORT_CATEGORIES = [
  ['wrong_answer', 'Réponse incorrecte'], ['broken_pdf', 'PDF défectueux'], ['broken_video', 'Vidéo défectueuse'],
  ['scientific_error', 'Erreur scientifique'], ['translation_error', 'Erreur de traduction'], ['other', 'Autre'],
]

export function SaveButton({ type, id, initial, small = true }) {
  const { user } = useAuth()
  const [saved, setSaved] = useState(Boolean(initial))
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState(null)
  useEffect(() => {
    if (initial !== undefined || !user) return
    let off = false
    api.get(`/api/me/saved?type=${type}`).then((d) => { if (!off) setSaved(d.items.some((i) => i.id === Number(id))) }).catch(() => {})
    return () => { off = true }
  }, [type, id, initial, user])
  if (!user) return null
  const toggle = async () => {
    setBusy(true); setErr(null)
    try {
      if (saved) await api.del(`/api/me/saved/${type}/${id}`)
      else await api.post('/api/me/saved', { type, id })
      setSaved(!saved)
    } catch (e) { setErr(e.message) } finally { setBusy(false) }
  }
  return (
    <button type="button" className={`btn ${small ? 'btn-sm' : ''} ${saved ? 'btn-primary' : 'btn-ghost'}`} onClick={toggle} disabled={busy}
      aria-pressed={saved} title={err || (saved ? 'Retirer de ma bibliothèque' : 'Enregistrer dans ma bibliothèque')}>
      {saved ? '★ Enregistré' : '☆ Enregistrer'}
    </button>
  )
}

export function ReportButton({ targetType, targetId, label, defaultCategory = 'other', small = true }) {
  const { user } = useAuth()
  const [open, setOpen] = useState(false)
  const [category, setCategory] = useState(defaultCategory)
  const [message, setMessage] = useState('')
  const [state, setState] = useState({ busy: false, done: false, error: null })
  if (!user) return null
  const send = async (e) => {
    e.preventDefault()
    setState({ busy: true, done: false, error: null })
    try {
      await api.post('/api/reports', { category, target_type: targetType, target_id: targetId, target_label: label, message })
      setState({ busy: false, done: true, error: null }); setMessage('')
    } catch (err) { setState({ busy: false, done: false, error: err.message }) }
  }
  return (
    <>
      <button type="button" className={`btn btn-ghost ${small ? 'btn-sm' : ''}`} onClick={() => { setOpen(true); setState({ busy: false, done: false, error: null }) }}>⚑ Signaler</button>
      {open && (
        <div className="modal" role="dialog" aria-modal="true" aria-labelledby="report-title" onMouseDown={() => setOpen(false)}>
          <form className="card stack modal-body" style={{ width: 'min(480px,100%)' }} onSubmit={send} onMouseDown={(e) => e.stopPropagation()}>
            <h2 id="report-title" style={{ margin: 0, fontSize: '1.1rem' }}>Signaler un problème</h2>
            {label && <p className="muted" style={{ margin: 0 }}>{label}</p>}
            {state.done ? (
              <>
                <div className="alert alert-ok">Merci ! Votre signalement a été transmis à l’équipe. Vous serez notifié quand il sera traité.</div>
                <button type="button" className="btn" onClick={() => setOpen(false)}>Fermer</button>
              </>
            ) : (
              <>
                <label className="field">Type
                  <select className="select" value={category} onChange={(e) => setCategory(e.target.value)}>
                    {REPORT_CATEGORIES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                  </select>
                </label>
                <label className="field">Description
                  <textarea className="textarea" rows={4} value={message} onChange={(e) => setMessage(e.target.value)} required minLength={5}
                    placeholder="Ex. : la réponse de la question 3 est fausse, page 4 illisible…" />
                </label>
                {state.error && <div className="alert alert-error">{state.error}</div>}
                <div className="row" style={{ justifyContent: 'flex-end', gap: '.5rem' }}>
                  <button type="button" className="btn btn-ghost" onClick={() => setOpen(false)}>Annuler</button>
                  <button className="btn btn-primary" disabled={state.busy}>{state.busy ? 'Envoi…' : 'Envoyer'}</button>
                </div>
              </>
            )}
          </form>
        </div>
      )}
    </>
  )
}

/** Records one view of a content item (the server de-duplicates within 30 minutes). */
export function useTrackView(type, id) {
  useEffect(() => {
    if (!id) return
    api.post('/api/content/view', { type, id: Number(id) }).catch(() => {})
  }, [type, id])
}
