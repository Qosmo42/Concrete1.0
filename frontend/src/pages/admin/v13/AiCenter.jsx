// v13: centre de contrôle IA — interrupteurs par fonction, personnalité, consignes par matière,
// quotas quotidiens par rôle, réglages de génération, prompts modifiables, journal des requêtes.
// Les clés API restent côté serveur (page Intégrations) et ne sont jamais renvoyées au navigateur.
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../../../lib/api'
import { useFetch } from '../../../lib/useFetch'
import { ErrorState, Loading } from '../../../components/States'
import { fmtDate } from './Overview'

export default function AiCenter() {
  const [tab, setTab] = useState('control')
  return (
    <div className="stack">
      <header><h1 style={{ margin: 0 }}>Centre IA</h1><p className="muted" style={{ margin: '.2rem 0 0' }}>Fonctions, comportement, limites, prompts et journal. Clés des fournisseurs : <Link to="/admin/integrations">Intégrations & API</Link> · modèles : <Link to="/admin/ia">IA & utilisation</Link>.</p></header>
      <div className="v13-tabs">{[['control', 'Réglages'], ['prompts', 'Prompts'], ['logs', 'Journal des requêtes']].map(([k, l]) => <button key={k} className={`btn btn-sm ${tab === k ? 'btn-primary' : ''}`} onClick={() => setTab(k)}>{l}</button>)}</div>
      {tab === 'control' && <Control />}
      {tab === 'prompts' && <Prompts />}
      {tab === 'logs' && <Logs />}
    </div>
  )
}

function Control() {
  const { data, error } = useFetch('/api/admin/ai/control')
  const [c, setC] = useState(null)
  const [msg, setMsg] = useState(null)
  useEffect(() => { if (data) setC(data.control) }, [data])
  if (error) return <ErrorState error={error} />
  if (!c) return <Loading />
  const save = async () => { setMsg(null); try { const r = await api.put('/api/admin/ai/control', c); setC(r.control); setMsg({ ok: true, text: 'Réglages enregistrés.' }) } catch (e) { setMsg({ text: e.message }) } }
  const setIn = (k, kk, v) => setC({ ...c, [k]: { ...c[k], [kk]: v } })
  return (
    <div className="stack">
      <section className="card stack">
        <h2 style={{ margin: 0, fontSize: '1.05rem' }}>Fournisseurs</h2>
        <p style={{ margin: 0 }}>{data.configured ? '✅ Au moins un fournisseur IA est configuré.' : '⚠️ Aucun fournisseur IA configuré : les fonctions IA répondront « indisponible ».'}</p>
        <ul className="v13-list">{data.providers.map((p) => <li key={p.key}><span>{p.label}</span><span className={p.configured ? 'badge badge-green' : 'badge'}>{p.configured ? 'clé enregistrée' : 'non configuré'}</span></li>)}</ul>
      </section>
      <section className="card stack">
        <h2 style={{ margin: 0, fontSize: '1.05rem' }}>Fonctions activées</h2>
        {Object.entries(data.features).map(([k, label]) => (
          <label key={k} className="check-line"><input type="checkbox" checked={c.features[k] !== false} onChange={(e) => setIn('features', k, e.target.checked)} /> {label}</label>
        ))}
      </section>
      <section className="card stack">
        <h2 style={{ margin: 0, fontSize: '1.05rem' }}>Personnalité & consignes</h2>
        <label className="field">Personnalité du tuteur<textarea className="textarea" rows={3} value={c.personality} onChange={(e) => setC({ ...c, personality: e.target.value })} /></label>
        {Object.keys(c.subject_instructions).map((s) => (
          <label key={s} className="field">Consignes — {s}<textarea className="textarea" rows={2} value={c.subject_instructions[s]} onChange={(e) => setIn('subject_instructions', s, e.target.value)} dir="auto" /></label>
        ))}
      </section>
      <section className="card stack">
        <h2 style={{ margin: 0, fontSize: '1.05rem' }}>Requêtes par jour et par compte (0 = illimité)</h2>
        <div className="row" style={{ gap: '.5rem', flexWrap: 'wrap' }}>{Object.keys(c.daily_limits).map((r) => (
          <label key={r} className="field">{data.roles[r] || r}<input className="input" type="number" min={0} value={c.daily_limits[r]} onChange={(e) => setIn('daily_limits', r, Number(e.target.value))} /></label>
        ))}</div>
      </section>
      <section className="card stack">
        <h2 style={{ margin: 0, fontSize: '1.05rem' }}>Génération</h2>
        <div className="row" style={{ gap: '.5rem', flexWrap: 'wrap' }}>
          <label className="field">Leçons : sections max<input className="input" type="number" value={c.lesson_gen.max_sections} onChange={(e) => setIn('lesson_gen', 'max_sections', Number(e.target.value))} /></label>
          <label className="field">Leçons : jetons par section<input className="input" type="number" value={c.lesson_gen.section_tokens} onChange={(e) => setIn('lesson_gen', 'section_tokens', Number(e.target.value))} /></label>
          <label className="field">Leçons : langue par défaut<select className="select" value={c.lesson_gen.default_language} onChange={(e) => setIn('lesson_gen', 'default_language', e.target.value)}><option value="fr">FR</option><option value="ar">AR</option><option value="en">EN</option></select></label>
          <label className="field">Examens : durée par défaut<input className="input" type="number" value={c.exam_gen.default_duration} onChange={(e) => setIn('exam_gen', 'default_duration', Number(e.target.value))} /></label>
          <label className="field">Examens : total par défaut<input className="input" type="number" value={c.exam_gen.default_points} onChange={(e) => setIn('exam_gen', 'default_points', Number(e.target.value))} /></label>
          <label className="field">Examens : jetons max<input className="input" type="number" value={c.exam_gen.max_tokens} onChange={(e) => setIn('exam_gen', 'max_tokens', Number(e.target.value))} /></label>
        </div>
      </section>
      <button className="btn btn-primary" onClick={save}>Enregistrer</button>
      {msg && <div className={`alert ${msg.ok ? 'alert-ok' : 'alert-error'}`}>{msg.text}</div>}
    </div>
  )
}

function Prompts() {
  const { data, error, reload } = useFetch('/api/admin/ai/prompts')
  const [edit, setEdit] = useState({})
  const [msg, setMsg] = useState(null)
  if (error) return <ErrorState error={error} />
  if (!data) return <Loading />
  const save = async (key, text) => { setMsg(null); try { await api.put(`/api/admin/ai/prompts/${key}`, { text }); setEdit({ ...edit, [key]: undefined }); setMsg({ ok: true, text: 'Prompt enregistré.' }); reload() } catch (e) { setMsg({ text: e.message }) } }
  return (
    <div className="stack">
      <p className="muted" style={{ margin: 0 }}>Les mots entre accolades ({'{title}'}, {'{subject}'}…) sont remplis par le serveur : ils doivent rester. « Réinitialiser » revient au texte d’origine.</p>
      {msg && <div className={`alert ${msg.ok ? 'alert-ok' : 'alert-error'}`}>{msg.text}</div>}
      {data.prompts.map((p) => (
        <section key={p.key} className="card stack">
          <div className="row" style={{ justifyContent: 'space-between' }}><strong>{p.title}</strong>{p.customized && <span className="badge badge-amber">personnalisé</span>}</div>
          <textarea className="textarea" rows={7} value={edit[p.key] ?? p.text} onChange={(e) => setEdit({ ...edit, [p.key]: e.target.value })} dir="auto" />
          <div className="v13-row-actions">
            <button className="btn btn-sm btn-primary" disabled={edit[p.key] === undefined} onClick={() => save(p.key, edit[p.key])}>Enregistrer</button>
            {p.customized && <button className="btn btn-sm btn-ghost" onClick={() => save(p.key, '')}>Réinitialiser</button>}
          </div>
        </section>
      ))}
    </div>
  )
}

function Logs() {
  const [f, setF] = useState({ status: '', feature: '', page: 1 })
  const { data, error } = useFetch(`/api/admin/ai/logs?${new URLSearchParams({ ...(f.status && { status: f.status }), ...(f.feature && { feature: f.feature }), page: f.page })}`)
  if (error) return <ErrorState error={error} />
  if (!data) return <Loading />
  return (
    <div className="stack">
      <div className="v13-tabs">
        <select className="select" style={{ width: 'auto' }} value={f.status} onChange={(e) => setF({ ...f, status: e.target.value, page: 1 })}><option value="">Tous statuts</option><option value="ok">OK</option><option value="error">Erreurs</option><option value="fallback">Repli</option></select>
        <select className="select" style={{ width: 'auto' }} value={f.feature} onChange={(e) => setF({ ...f, feature: e.target.value, page: 1 })}><option value="">Toutes fonctions</option>{['tutor', 'philo_tutor', 'lesson_gen', 'exam_gen', 'exercise_gen'].map((k) => <option key={k} value={k}>{k}</option>)}</select>
      </div>
      <section className="card" style={{ overflowX: 'auto' }}>
        <h2 style={{ margin: '0 0 .4rem', fontSize: '1rem' }}>Sur 30 jours</h2>
        <table className="table"><thead><tr><th>Fonction</th><th>Statut</th><th>Requêtes</th><th>Jetons (estimés)</th></tr></thead>
          <tbody>{data.stats.map((s, i) => <tr key={i}><td>{s.feature || 'tutor'}</td><td>{s.status}</td><td>{s.requests}</td><td>{s.tokens.toLocaleString('fr-FR')}</td></tr>)}</tbody></table>
      </section>
      <section className="card" style={{ overflowX: 'auto' }}>
        <table className="table"><thead><tr><th>Date</th><th>Fonction</th><th>Compte</th><th>Modèle</th><th>Latence</th><th>Statut</th></tr></thead>
          <tbody>{data.items.map((r) => (
            <tr key={r.id}><td>{fmtDate(r.created_at)}</td><td>{r.feature}</td><td>{r.user || '—'}</td><td style={{ fontSize: '.78rem' }}>{r.model || '—'}</td><td>{r.latency_ms ? `${r.latency_ms} ms` : '—'}</td>
              <td title={r.error || ''}>{r.status === 'error' ? <span className="badge badge-red">erreur</span> : r.status}</td></tr>
          ))}</tbody></table>
        <div className="row" style={{ justifyContent: 'space-between', marginTop: '.5rem' }}>
          <span className="muted">{data.total} requêtes</span>
          <span className="v13-row-actions"><button className="btn btn-sm" disabled={f.page <= 1} onClick={() => setF({ ...f, page: f.page - 1 })}>‹</button><button className="btn btn-sm" disabled={f.page * 50 >= data.total} onClick={() => setF({ ...f, page: f.page + 1 })}>›</button></span>
        </div>
      </section>
    </div>
  )
}
