// Admin: lesson videos. Review teachers' videos, see every video by status, manage sources.
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../../lib/api'
import '../../components/video/video.css'

const STATUS = { published: '✅ Publiée', pending: '⏳ À vérifier', rejected: '❌ Refusée', draft: '📝 Brouillon' }

function Sources({ meta }) {
  const [rows, setRows] = useState(null)
  const [error, setError] = useState(null)
  const [form, setForm] = useState(null)
  const load = () => api.get('/api/video-sources').then((d) => setRows(d.sources)).catch((e) => setError(e.message))
  useEffect(() => { load() }, [])
  const save = async (e) => {
    e.preventDefault(); setError(null)
    try {
      if (form.id) await api.patch(`/api/video-sources/${form.id}`, form)
      else await api.post('/api/video-sources', form)
      setForm(null); load()
    } catch (err) { setError(err.message) }
  }
  const remove = async (s) => {
    if (!window.confirm(`Supprimer la source « ${s.name} » ? Les ${s.videos} vidéo(s) restent, sans source.`)) return
    try { await api.del(`/api/video-sources/${s.id}`); load() } catch (err) { setError(err.message) }
  }
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value })
  return (
    <section className="card stack">
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <strong>Sources</strong>
        {!form && <button className="btn btn-sm btn-primary" onClick={() => setForm({ name: '', kind: 'youtube', website: '', default_license: 'youtube', trusted: true, notes: '' })}>＋ Source</button>}
      </div>
      <p className="faint" style={{ margin: 0 }}>Chaînes, institutions et enseignants dont viennent les vidéos. Une source « non vérifiée » est signalée aux enseignants dans le formulaire.</p>
      {form && (
        <form className="stack" onSubmit={save}>
          <div className="vf-grid">
            <label className="field">Nom<input className="input" value={form.name} maxLength={120} onChange={set('name')} required /></label>
            <label className="field">Type<select className="input" value={form.kind} onChange={set('kind')}>
              {Object.entries(meta?.source_kinds || {}).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
            <label className="field">Site<input className="input" value={form.website} onChange={set('website')} placeholder="https://…" /></label>
            <label className="field">Licence par défaut<select className="input" value={form.default_license} onChange={set('default_license')}>
              {(meta?.licenses || []).map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}</select></label>
          </div>
          <label className="field">Notes<input className="input" value={form.notes} maxLength={500} onChange={set('notes')} placeholder="Autorisation obtenue le…, contact…" /></label>
          <label className="row"><input type="checkbox" checked={form.trusted} onChange={set('trusted')} />Source vérifiée et fiable</label>
          <div className="row"><button className="btn btn-primary btn-sm">Enregistrer</button><button type="button" className="btn btn-ghost btn-sm" onClick={() => setForm(null)}>Annuler</button></div>
        </form>
      )}
      {error && <div className="alert alert-error">{error}</div>}
      {!rows ? <span className="spinner" /> : rows.length === 0 ? <p className="faint">Aucune source.</p> : (
        <div className="table-wrap"><table className="live-report">
          <thead><tr><th>Nom</th><th>Type</th><th>Licence</th><th>Vidéos</th><th /></tr></thead>
          <tbody>{rows.map((s) => (
            <tr key={s.id}>
              <td>{s.website ? <a href={s.website} target="_blank" rel="noopener noreferrer">{s.name}</a> : s.name}{s.trusted ? '' : ' ⚠'}</td>
              <td>{meta?.source_kinds?.[s.kind] || s.kind}</td><td>{s.default_license}</td><td>{s.videos}</td>
              <td className="row" style={{ gap: '.3rem' }}><button className="btn btn-sm" onClick={() => setForm(s)}>Modifier</button><button className="btn btn-sm btn-ghost" onClick={() => remove(s)}>Supprimer</button></td>
            </tr>))}</tbody>
        </table></div>
      )}
    </section>
  )
}

export default function AdminVideos() {
  const [tab, setTab] = useState('review')
  const [data, setData] = useState(null)
  const [meta, setMeta] = useState(null)
  const [error, setError] = useState(null)
  const [status, setStatus] = useState('')
  const load = () => {
    setData(null)
    api.get(`/api/videos?scope=${tab === 'review' ? 'review' : 'all'}`).then(setData).catch((e) => setError(e.message))
  }
  useEffect(() => { if (tab !== 'sources') load() }, [tab]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { api.get('/api/videos/meta').then(setMeta).catch(() => {}) }, [])
  const review = async (v, decision) => {
    const note = decision === 'reject' ? window.prompt('Motif du refus (envoyé à l’enseignant) :', '') : ''
    if (note === null) return
    try { await api.post(`/api/videos/${v.id}/review`, { decision, note }); load() } catch (e) { setError(e.message) }
  }
  const rows = (data?.videos || []).filter((v) => !status || v.status === status)
  return (
    <div className="stack">
      <h1>🎬 Vidéos des cours</h1>
      <div className="chip-row" role="tablist">
        {[['review', `À vérifier${data?.pending ? ` (${data.pending})` : ''}`], ['all', 'Toutes les vidéos'], ['sources', 'Sources']].map(([k, l]) => (
          <button key={k} role="tab" aria-selected={tab === k} className={`chip ${tab === k ? 'active' : ''}`} onClick={() => setTab(k)}>{l}</button>))}
        <Link className="btn btn-sm" to="/app/videos?ajouter=1">＋ Ajouter une vidéo</Link>
      </div>
      {error && <div className="alert alert-error">{error}</div>}
      {tab === 'sources' ? <Sources meta={meta} /> : (
        <section className="card stack">
          {tab === 'all' && <select className="input" style={{ maxWidth: 220 }} value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Statut">
            <option value="">Tous les statuts</option>{Object.entries(STATUS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>}
          {!data ? <span className="spinner" /> : rows.length === 0 ? <p className="faint">{tab === 'review' ? 'Aucune vidéo en attente. 🎉' : 'Aucune vidéo.'}</p> : (
            <div className="table-wrap"><table className="live-report">
              <thead><tr><th>Vidéo</th><th>Leçon</th><th>Auteur</th><th>Statut</th><th /></tr></thead>
              <tbody>{rows.map((v) => (
                <tr key={v.id}>
                  <td><Link to={`/app/videos/${v.id}`}>{v.title}</Link><br /><small className="faint">{v.provider === 'file' ? 'Fichier' : v.provider} · {v.duration_label || '—'}</small></td>
                  <td>{v.lesson?.title || '—'}</td><td>{v.author}</td><td>{STATUS[v.status]}</td>
                  <td className="row" style={{ gap: '.3rem' }}>
                    {v.status !== 'published' && <button className="btn btn-sm btn-primary" onClick={() => review(v, 'publish')}>Publier</button>}
                    {v.status !== 'rejected' && <button className="btn btn-sm btn-ghost" onClick={() => review(v, 'reject')}>{v.status === 'published' ? 'Retirer' : 'Refuser'}</button>}
                  </td>
                </tr>))}</tbody>
            </table></div>
          )}
        </section>
      )}
    </div>
  )
}
