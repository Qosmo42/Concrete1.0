// v10.2 — Aide & support : FAQ consultable et demandes d’aide à l’administration.
import { useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Empty, ErrorState, Loading } from '../components/States'
import SupportThread, { StatusBadge } from '../components/SupportThread'
import { api } from '../lib/api'
import { useFetch } from '../lib/useFetch'
import './pages.css'

function Faq() {
  const { data, error, loading, reload } = useFetch('/api/support/faq')
  const [q, setQ] = useState('')
  const [cat, setCat] = useState('')
  const rows = useMemo(() => {
    const term = q.trim().toLowerCase()
    return (data?.faq || []).filter((r) => (!cat || r.cat === cat) && (!term || `${r.q} ${r.a}`.toLowerCase().includes(term)))
  }, [data, q, cat])
  if (loading && !data) return <Loading />
  if (error) return <ErrorState error={error} onRetry={reload} />
  const used = [...new Set(data.faq.map((r) => r.cat))]
  return (
    <section className="stack">
      <div className="row" style={{ gap: '.6rem', flexWrap: 'wrap' }}>
        <input className="input" style={{ flex: '1 1 220px' }} type="search" placeholder="Rechercher dans l’aide…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Rechercher dans la FAQ" />
        <select className="select" style={{ flex: '0 1 220px' }} value={cat} onChange={(e) => setCat(e.target.value)} aria-label="Catégorie">
          <option value="">Toutes les catégories</option>
          {used.map((c) => <option key={c} value={c}>{data.categories[c] || c}</option>)}
        </select>
      </div>
      {rows.length ? (
        <div className="faq-list">
          {rows.map((r, i) => (
            <details key={i} className="card faq-item">
              <summary><span>{r.q}</span><span className="faint faq-cat">{data.categories[r.cat]}</span></summary>
              <p dir="auto">{r.a}</p>
            </details>
          ))}
        </div>
      ) : <Empty icon="🔎">Aucune réponse ne correspond. Posez votre question à l’administration ci-dessous.</Empty>}
    </section>
  )
}

function NewTicket({ categories, onCreated }) {
  const [form, setForm] = useState({ subject: '', category: 'technique', body: '' })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value })
  const submit = async (e) => {
    e.preventDefault(); setBusy(true); setError(null)
    try { const d = await api.post('/api/support/tickets', form); onCreated(d.ticket.id) } catch (err) { setError(err.message) } finally { setBusy(false) }
  }
  return (
    <form className="card stack" onSubmit={submit}>
      <h2 style={{ margin: 0 }}>Nouvelle demande</h2>
      <div className="form-grid">
        <label className="field">Titre<input className="input" value={form.subject} onChange={set('subject')} maxLength={160} required placeholder="Ex. : la vidéo du chapitre 3 ne se lance pas" /></label>
        <label className="field">Catégorie
          <select className="select" value={form.category} onChange={set('category')}>
            {Object.entries(categories).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </label>
      </div>
      <label className="field">Votre message<textarea className="textarea" rows={4} dir="auto" value={form.body} onChange={set('body')} maxLength={4000} required placeholder="Décrivez le problème : la page, ce que vous avez fait, votre appareil (téléphone, PC)…" /></label>
      <p className="faint" style={{ margin: 0 }}>Ne mettez jamais votre mot de passe dans un message.</p>
      {error && <div className="alert alert-error">{error}</div>}
      <div><button className="btn btn-primary" disabled={busy}>Envoyer la demande</button></div>
    </form>
  )
}

function Tickets() {
  const [params, setParams] = useSearchParams()
  const open = Number(params.get('ticket')) || null
  const { data, error, loading, reload } = useFetch('/api/support/tickets')
  const [creating, setCreating] = useState(false)
  if (loading && !data) return <Loading />
  if (error) return <ErrorState error={error} onRetry={reload} />
  const pick = (id) => { setCreating(false); setParams({ onglet: 'demandes', ticket: String(id) }) }
  return (
    <div className="support-grid">
      <aside className="stack">
        <button className="btn btn-primary" onClick={() => { setCreating(true); setParams({ onglet: 'demandes' }) }}>＋ Nouvelle demande</button>
        {data.tickets.length ? data.tickets.map((t) => (
          <button key={t.id} className={`card support-row ${open === t.id && !creating ? 'active' : ''}`} onClick={() => pick(t.id)}>
            <span className="row" style={{ justifyContent: 'space-between', gap: '.5rem' }}><strong>{t.subject}</strong><StatusBadge status={t.status} /></span>
            <span className="faint">{t.category_label} · {new Date(t.updated_at).toLocaleDateString('fr-FR')}</span>
          </button>
        )) : <p className="faint">Aucune demande pour l’instant.</p>}
      </aside>
      <section className="card">
        {creating || (!open && !data.tickets.length)
          ? <NewTicket categories={data.categories} onCreated={(id) => { reload(); pick(id) }} />
          : open ? <SupportThread key={open} id={open} onChanged={reload} />
            : <p className="faint" style={{ margin: 0 }}>Choisissez une demande, ou ouvrez-en une nouvelle.</p>}
      </section>
    </div>
  )
}

export default function Aide() {
  const [params, setParams] = useSearchParams()
  const tab = params.get('onglet') === 'demandes' || params.get('ticket') ? 'demandes' : 'faq'
  return (
    <div className="stack" style={{ gap: '1.1rem' }}>
      <header className="page-head">
        <h1>Aide & support</h1>
        <p className="muted">Les réponses aux questions fréquentes, et un fil direct avec l’administration quand vous êtes bloqué.</p>
      </header>
      <div className="tabs" role="tablist">
        <button role="tab" aria-selected={tab === 'faq'} className={`btn btn-sm ${tab === 'faq' ? 'btn-primary' : 'btn-ghost'}`} onClick={() => setParams({})}>❓ Questions fréquentes</button>
        <button role="tab" aria-selected={tab === 'demandes'} className={`btn btn-sm ${tab === 'demandes' ? 'btn-primary' : 'btn-ghost'}`} onClick={() => setParams({ onglet: 'demandes' })}>🛟 Mes demandes</button>
      </div>
      {tab === 'faq' ? <Faq /> : <Tickets />}
    </div>
  )
}
