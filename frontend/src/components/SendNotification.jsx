// Teachers and admins: write a notification to a class, one student (or, admin, everyone), now or later.
import { useEffect, useState } from 'react'
import { api } from '../lib/api'

const pad = (n) => String(n).padStart(2, '0')
const localInput = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`

export default function SendNotification() {
  const [info, setInfo] = useState(null)
  const [q, setQ] = useState('')
  const [form, setForm] = useState({ audience: '', title: '', body: '', link: '', when: 'now', send_at: '' })
  const [items, setItems] = useState([])
  const [msg, setMsg] = useState(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    const t = setTimeout(() => api.get(`/api/notifications/recipients?q=${encodeURIComponent(q)}`).then(setInfo).catch((e) => setMsg({ error: e.message })), 250)
    return () => clearTimeout(t)
  }, [q])
  const loadItems = () => api.get('/api/notifications/scheduled').then((d) => setItems(d.items)).catch(() => {})
  useEffect(() => { loadItems() }, [])
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }))

  const send = async (e) => {
    e.preventDefault(); setBusy(true); setMsg(null)
    try {
      const body = { audience: form.audience, title: form.title, body: form.body, link: form.link }
      if (form.when === 'later') body.send_at = new Date(form.send_at).toISOString()
      const r = await api.post('/api/notifications/send', body)
      setMsg({ ok: r.scheduled ? `Programmée pour le ${new Date(r.item.send_at).toLocaleString('fr-FR')}.` : `Envoyée à ${r.item.recipients} personne(s).` })
      setForm((f) => ({ ...f, title: '', body: '', link: '' })); loadItems()
    } catch (err) { setMsg({ error: err.message }) } finally { setBusy(false) }
  }
  const cancel = async (id) => { await api.del(`/api/notifications/scheduled/${id}`).catch((e) => setMsg({ error: e.message })); loadItems() }

  if (!info) return <div className="card"><div className="spinner" /></div>
  const noTarget = !info.admin && info.classes.length === 0
  return (
    <div className="stack">
      <form className="card stack" onSubmit={send}>
        <h2 className="section-title" style={{ margin: 0 }}>✉️ Envoyer une notification</h2>
        {noTarget && <div className="alert alert-info">Créez d’abord une classe : vous pourrez écrire à ses élèves.</div>}
        <label className="field">Destinataires
          <select className="select" value={form.audience} onChange={set('audience')} required>
            <option value="">Choisir…</option>
            {info.admin && <optgroup label="Groupes">
              <option value="all">Tout le monde</option><option value="students">Tous les élèves</option>
              <option value="staff">Professeurs et administration</option></optgroup>}
            {info.classes.length > 0 && <optgroup label="Classes">
              {info.classes.map((c) => <option key={c.id} value={`class:${c.id}`}>{c.name} ({c.students} élèves)</option>)}</optgroup>}
            {info.users.length > 0 && <optgroup label="Une personne">
              {info.users.map((u) => <option key={u.id} value={`user:${u.id}`}>{u.name}{u.class_name ? ` · ${u.class_name}` : ''}</option>)}</optgroup>}
          </select></label>
        <input className="input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="🔍 Chercher une personne par nom…" aria-label="Chercher une personne" />
        <label className="field">Titre <input className="input" value={form.title} onChange={set('title')} maxLength={160} required minLength={3} placeholder="Ex. N’oubliez pas le TP de demain" /></label>
        <label className="field">Message <textarea className="input" rows={3} value={form.body} onChange={set('body')} maxLength={500} /></label>
        <label className="field">Lien dans le site (facultatif) <input className="input" value={form.link} onChange={set('link')} maxLength={300} placeholder="/app/classes" pattern="/.*" title="Commence par /" /></label>
        <div className="row" style={{ flexWrap: 'wrap', gap: '1rem' }}>
          <label className="row" style={{ gap: '.4rem' }}><input type="radio" checked={form.when === 'now'} onChange={() => setForm((f) => ({ ...f, when: 'now' }))} />Maintenant</label>
          <label className="row" style={{ gap: '.4rem' }}><input type="radio" checked={form.when === 'later'}
            onChange={() => setForm((f) => ({ ...f, when: 'later', send_at: f.send_at || localInput(new Date(Date.now() + 3600e3)) }))} />Plus tard</label>
          {form.when === 'later' && <input className="input" style={{ width: 'auto' }} type="datetime-local" value={form.send_at} onChange={set('send_at')} required min={localInput(new Date())} />}
        </div>
        {msg?.ok && <div className="alert alert-ok">{msg.ok}</div>}
        {msg?.error && <div className="alert alert-error">{msg.error}</div>}
        <button className="btn btn-primary" disabled={busy || !form.audience || form.title.trim().length < 3}>
          {busy ? <span className="spinner" /> : form.when === 'later' ? 'Programmer' : 'Envoyer'}</button>
      </form>
      {items.length > 0 && (
        <section className="card stack">
          <h2 className="section-title" style={{ margin: 0 }}>Mes envois</h2>
          <ul className="notif-sent">
            {items.map((i) => (
              <li key={i.id}>
                <span><strong>{i.title}</strong> <span className="faint">→ {i.audience_label}</span><br />
                  <small className="faint">{i.status === 'scheduled' ? `⏳ prévue le ${new Date(i.send_at).toLocaleString('fr-FR')}`
                    : i.status === 'cancelled' ? '✕ annulée' : `✓ envoyée le ${new Date(i.sent_at).toLocaleString('fr-FR')} · ${i.recipients} destinataire(s)`}</small></span>
                {i.status === 'scheduled' && <button className="btn btn-ghost btn-sm" onClick={() => cancel(i.id)}>Annuler</button>}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}
