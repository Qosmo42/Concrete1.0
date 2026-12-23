// v10.2 — Aide & support (administration) : demandes des utilisateurs et FAQ modifiable.
import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import Icon from '../../components/Icon'
import { ErrorState, Loading } from '../../components/States'
import SupportThread, { StatusBadge } from '../../components/SupportThread'
import { api } from '../../lib/api'
import { useFetch } from '../../lib/useFetch'
import '../pages.css'

const FILTERS = [['open', 'En attente'], ['answered', 'Répondues'], ['closed', 'Clôturées'], ['', 'Toutes']]
const ROLE = { student: 'Élève', professor: 'Professeur', admin: 'Admin', super_admin: 'Super admin' }

function Tickets() {
  const [params, setParams] = useSearchParams()
  const status = params.has('etat') ? params.get('etat') : 'open'
  const open = Number(params.get('ticket')) || null
  const { data, error, loading, reload } = useFetch(`/api/admin/support/tickets${status ? `?status=${status}` : ''}`)
  if (loading && !data) return <Loading />
  if (error) return <ErrorState error={error} onRetry={reload} />
  const go = (next) => setParams({ ...Object.fromEntries(params), ...next })
  return (
    <>
      <div className="adm-stats">
        <div className="adm-stat anim-pop"><span>En attente</span><strong className={data.counts.open ? 'text-warn' : ''}>{data.counts.open}</strong><small>à traiter</small></div>
        <div className="adm-stat anim-pop"><span>Répondues</span><strong>{data.counts.answered}</strong><small>en attente de l’utilisateur</small></div>
        <div className="adm-stat anim-pop"><span>Clôturées</span><strong>{data.counts.closed}</strong><small>réglées</small></div>
      </div>
      <div className="tabs" role="tablist">
        {FILTERS.map(([k, label]) => (
          <button key={k || 'all'} role="tab" aria-selected={status === k} className={`btn btn-sm ${status === k ? 'btn-primary' : 'btn-ghost'}`} onClick={() => setParams({ etat: k })}>
            {label}{k ? ` (${data.counts[k]})` : ''}
          </button>
        ))}
      </div>
      <div className="support-grid">
        <aside className="stack">
          {data.tickets.length ? data.tickets.map((t) => (
            <button key={t.id} className={`card support-row ${open === t.id ? 'active' : ''}`} onClick={() => go({ ticket: String(t.id) })}>
              <span className="row" style={{ justifyContent: 'space-between', gap: '.5rem' }}><strong>{t.subject}</strong><StatusBadge status={t.status} /></span>
              <span className="faint">{t.user?.name} · {ROLE[t.user?.role] || ''} · {t.category_label}</span>
              <span className="faint">{new Date(t.updated_at).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })} · {t.count} message(s)</span>
            </button>
          )) : <p className="faint">Aucune demande ici.</p>}
        </aside>
        <section className="adm-card" style={{ padding: '1.1rem' }}>
          {open ? <SupportThread key={open} id={open} staff onChanged={reload} /> : <p className="faint" style={{ margin: 0 }}>Choisissez une demande à gauche.</p>}
        </section>
      </div>
    </>
  )
}

function FaqEditor() {
  const { data, error, loading, reload } = useFetch('/api/support/faq')
  const [rows, setRows] = useState(null)
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState(null)
  useEffect(() => { if (data) setRows(data.faq) }, [data])
  if (loading && !data) return <Loading />
  if (error) return <ErrorState error={error} onRetry={reload} />
  if (!rows) return <Loading />
  const set = (i, k, v) => setRows((r) => r.map((x, j) => (j === i ? { ...x, [k]: v } : x)))
  const move = (i, d) => setRows((r) => { const n = [...r]; const [x] = n.splice(i, 1); n.splice(i + d, 0, x); return n })
  const save = async () => {
    setBusy(true); setNote(null)
    try { const d = await api.put('/api/admin/support/faq', { faq: rows }); setRows(d.faq); setNote({ ok: true, text: `${d.faq.length} question(s) enregistrée(s).` }) } catch (e) { setNote({ ok: false, text: e.message }) } finally { setBusy(false) }
  }
  return (
    <section className="adm-card anim-pop">
      <div className="adm-card-head"><h2><Icon name="list" size={18} /> Questions fréquentes</h2><span className="faint">{rows.length} question(s)</span></div>
      <div className="adm-card-body stack">
        {rows.map((r, i) => (
          <div key={i} className="faq-edit">
            <div className="form-grid">
              <label className="field">Question<input className="input" dir="auto" value={r.q} maxLength={300} onChange={(e) => set(i, 'q', e.target.value)} /></label>
              <label className="field">Catégorie
                <select className="select" value={r.cat} onChange={(e) => set(i, 'cat', e.target.value)}>
                  {Object.entries(data.categories).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
              </label>
            </div>
            <label className="field">Réponse<textarea className="textarea" dir="auto" rows={3} maxLength={3000} value={r.a} onChange={(e) => set(i, 'a', e.target.value)} /></label>
            <div className="row" style={{ gap: '.4rem' }}>
              <button className="btn btn-ghost btn-sm" disabled={i === 0} onClick={() => move(i, -1)} aria-label="Monter">↑</button>
              <button className="btn btn-ghost btn-sm" disabled={i === rows.length - 1} onClick={() => move(i, 1)} aria-label="Descendre">↓</button>
              <button className="btn btn-ghost btn-sm btn-danger" onClick={() => setRows((x) => x.filter((_, j) => j !== i))}>Supprimer</button>
            </div>
          </div>
        ))}
        {note && <div className={`alert ${note.ok ? 'alert-ok' : 'alert-error'}`}>{note.text}</div>}
      </div>
      <div className="adm-card-foot">
        <button className="btn btn-sm" onClick={() => setRows((r) => [...r, { q: '', a: '', cat: 'autre' }])}>＋ Ajouter une question</button>
        <button className="btn btn-primary btn-sm" disabled={busy} onClick={save}>Enregistrer la FAQ</button>
      </div>
    </section>
  )
}

export default function Support() {
  const [params, setParams] = useSearchParams()
  const tab = params.get('vue') === 'faq' ? 'faq' : 'demandes'
  return (
    <div className="adm-page">
      <div className="adm-head">
        <div>
          <h1>Aide & support</h1>
          <p className="muted">Les demandes envoyées depuis « Aide & support » par les élèves et les professeurs, et la FAQ qu’ils consultent.</p>
        </div>
        <div className="row" style={{ gap: '.4rem' }}>
          <button className={`btn btn-sm ${tab === 'demandes' ? 'btn-primary' : 'btn-ghost'}`} onClick={() => setParams({})}>Demandes</button>
          <button className={`btn btn-sm ${tab === 'faq' ? 'btn-primary' : 'btn-ghost'}`} onClick={() => setParams({ vue: 'faq' })}>FAQ</button>
        </div>
      </div>
      {tab === 'faq' ? <FaqEditor /> : <Tickets />}
    </div>
  )
}
