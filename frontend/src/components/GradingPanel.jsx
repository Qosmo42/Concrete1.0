// v10.1 — Correction d'une copie : barème par critère (ou note /20), commentaires réutilisables,
// « renvoyer pour correction ». Utilisé dans la page du devoir et dans la boîte de correction.
import { useEffect, useState } from 'react'
import { api } from '../lib/api'

let bankCache = null
async function loadBank() {
  if (!bankCache) bankCache = api.get('/api/sci-items?kind=comment&full=1').then((d) => d.items).catch(() => [])
  return bankCache
}

export default function GradingPanel({ submission: s, rubric = [], onSaved }) {
  const [scores, setScores] = useState(() => Object.fromEntries(rubric.map((_, i) => [i, s.rubric?.[i] ?? ''])))
  const [grade, setGrade] = useState(s.grade ?? '')
  const [feedback, setFeedback] = useState(s.feedback ?? '')
  const [bank, setBank] = useState([])
  const [msg, setMsg] = useState(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => { loadBank().then(setBank) }, [])

  const total = rubric.reduce((t, c) => t + c.points, 0)
  const filled = rubric.length && rubric.every((_, i) => scores[i] !== '' && scores[i] != null)
  const sum = rubric.reduce((t, _, i) => t + (parseFloat(String(scores[i]).replace(',', '.')) || 0), 0)
  const preview = rubric.length ? (filled ? ((20 * sum) / total).toFixed(2) : null) : null

  const save = async (returnIt = false) => {
    setBusy(true); setMsg(null)
    try {
      const body = { feedback, return_for_revision: returnIt }
      if (rubric.length) body.rubric = scores
      else body.grade = grade
      await api.post(`/api/submissions/${s.id}/grade`, body)
      setMsg({ ok: true, text: returnIt ? 'Renvoyé à l’élève pour correction.' : 'Correction enregistrée.' })
      onSaved?.()
    } catch (e) { setMsg({ ok: false, text: e.message }) } finally { setBusy(false) }
  }
  const remember = async () => {
    const text = feedback.trim()
    if (!text || bank.some((b) => (b.data?.text || b.title) === text)) return
    const r = await api.post('/api/sci-items', { kind: 'comment', title: text.slice(0, 200), data: { text } }).catch(() => null)
    if (r) { bankCache = null; setBank(await loadBank()) }
  }
  const forget = async (b) => { await api.del(`/api/sci-items/${b.id}`).catch(() => {}); bankCache = null; setBank(await loadBank()) }
  const insert = (t) => setFeedback((f) => (f.trim() ? `${f.trim()}\n${t}` : t))

  return (
    <div className="grading stack">
      {s.text && <div className="grading-answer"><strong>Réponse de l’élève</strong><p>{s.text}</p></div>}
      {s.file_url && <a className="btn btn-sm" href={s.file_url} target="_blank" rel="noreferrer">📄 {s.file_name}</a>}
      {rubric.length > 0 ? (
        <div className="rubric-grid">
          {rubric.map((c, i) => (
            <label key={c.label} className="rubric-row">
              <span>{c.label}</span>
              <span className="row" style={{ gap: '.3rem', flexWrap: 'nowrap' }}>
                <input className="input" inputMode="decimal" value={scores[i]} aria-label={`${c.label}, sur ${c.points}`}
                  onChange={(e) => setScores({ ...scores, [i]: e.target.value })} style={{ width: '5rem' }} />
                <small className="faint">/ {c.points}</small>
              </span>
            </label>
          ))}
          <div className="rubric-total"><span>Total</span><strong>{sum} / {total}{preview && total !== 20 ? ` → ${preview} / 20` : ''}</strong></div>
        </div>
      ) : (
        <label className="field" style={{ width: '9rem' }}>Note /20<input className="input" inputMode="decimal" value={grade} onChange={(e) => setGrade(e.target.value)} /></label>
      )}
      <label className="field">Commentaire
        <textarea className="input" rows={3} value={feedback} onChange={(e) => setFeedback(e.target.value)} dir="auto" />
      </label>
      {bank.length > 0 && (
        <div className="comment-bank" aria-label="Commentaires enregistrés">
          {bank.map((b) => (
            <span key={b.id} className="comment-chip">
              <button type="button" onClick={() => insert(b.data?.text || b.title)} title="Ajouter au commentaire">{(b.data?.text || b.title).slice(0, 60)}</button>
              <button type="button" className="x" onClick={() => forget(b)} aria-label="Supprimer ce commentaire enregistré">×</button>
            </span>
          ))}
        </div>
      )}
      <div className="row">
        <button className="btn btn-sm btn-primary" disabled={busy} onClick={() => save(false)}>Enregistrer la correction</button>
        <button className="btn btn-sm" disabled={busy || !feedback.trim()} onClick={() => save(true)} title="L’élève pourra compléter et rendre à nouveau">↩ Renvoyer pour correction</button>
        <button className="btn btn-sm btn-ghost" disabled={!feedback.trim()} onClick={remember} title="Réutiliser ce commentaire pour d’autres copies">☆ Garder ce commentaire</button>
        {msg && <span className={msg.ok ? 'text-ok' : 'text-bad'}>{msg.text}</span>}
      </div>
    </div>
  )
}
