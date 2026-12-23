// Laboratoire scientifique (v7): hub, protocol library and the student's experimental results.
// The existing pages (manipulations, simulations, 3D models, animations, schemas) are unchanged
// and reached from the hub / workspace tabs.
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, Navigate, useSearchParams } from 'react-router-dom'
import Icon from '../components/Icon'
import { printImagesAsPdf, ToolHeader, useSciItems } from '../components/workspace'
import { api } from '../lib/api'
import { useAuth } from '../lib/auth'
import { PROTOCOL_UNITS, PROTOCOLS } from '../lib/protocols'
import { LaboHub } from './Hubs'
import './pages.css'

// /app/laboratoire used to be the 3D models page: keep old links (?modele=dna) working.
export function LaboHome() {
  const [params] = useSearchParams()
  if (params.get('modele')) return <Navigate to={`/app/laboratoire/3d?${params}`} replace />
  return <LaboHub />
}

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))

function protocolHtml(p) {
  const list = (a, tag = 'ul') => `<${tag}>${a.map((x) => `<li>${esc(x)}</li>`).join('')}</${tag}>`
  return `<p><b>Unité :</b> ${esc(p.unit)}</p><h3>Objectif</h3><p>${esc(p.objective)}</p><h3>Matériel</h3>${list(p.materials)}
<h3>Étapes</h3>${list(p.steps, 'ol')}<h3>Observations attendues</h3>${list(p.expected)}<h3>Interprétation scientifique</h3><p>${esc(p.interpretation)}</p>
<h3>Sécurité</h3><p>${esc(p.safety)}</p><p style="font-size:9pt;color:#555">Protocole type des manuels scolaires ; le protocole de votre professeur fait foi.</p>`
}

export function Protocols() {
  const [params, setParams] = useSearchParams()
  const [unit, setUnit] = useState('')
  const [q, setQ] = useState('')
  const list = useMemo(() => PROTOCOLS.filter((p) => (!unit || p.unit === unit) &&
    (!q || `${p.title} ${p.objective} ${p.materials.join(' ')}`.toLowerCase().includes(q.toLowerCase()))), [unit, q])
  const current = PROTOCOLS.find((p) => p.id === params.get('p')) || list[0]
  return (
    <div className="tool-shell">
      <ToolHeader icon="clipboard" title="Protocoles expérimentaux">
        Les expériences du programme 2BAC SVT : objectif, matériel, étapes, observations attendues et interprétation.
      </ToolHeader>
      <div className="row">
        <input className="input" style={{ maxWidth: 320 }} placeholder="Rechercher (ex. levures, ADN, granite)…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Rechercher un protocole" />
        <div className="chip-row">
          <button className="chip" aria-pressed={!unit} onClick={() => setUnit('')}>Tous</button>
          {PROTOCOL_UNITS.map((u) => <button key={u} className="chip" aria-pressed={unit === u} onClick={() => setUnit(u)}>{u}</button>)}
        </div>
      </div>
      <div className="split" style={{ gridTemplateColumns: 'minmax(240px, 320px) minmax(0, 1fr)' }}>
        <nav className="card stack" style={{ gap: '0.3rem' }} aria-label="Protocoles">
          {list.map((p) => (
            <button key={p.id} className={`btn btn-sm btn-ghost ${current?.id === p.id ? 'active' : ''}`} style={{ justifyContent: 'flex-start', whiteSpace: 'normal', textAlign: 'start', borderColor: current?.id === p.id ? 'var(--border-strong)' : undefined }} onClick={() => setParams({ p: p.id })}>
              <span><span className="faint">{p.unit}</span><br />{p.title}</span>
            </button>
          ))}
          {!list.length && <p className="faint">Aucun protocole ne correspond.</p>}
        </nav>
        {current && (
          <article className="card stack" style={{ gap: '1rem' }}>
            <div>
              <span className="eyebrow">{current.unit}</span>
              <h2 style={{ margin: '0.3rem 0 0.1rem' }}>{current.title}</h2>
              <p className="ar faint" dir="rtl" lang="ar" style={{ margin: 0 }}>{current.title_ar}</p>
            </div>
            <section><h3 className="section-title">🎯 Objectif</h3><p style={{ margin: 0 }}>{current.objective}</p></section>
            <section><h3 className="section-title">🧰 Matériel</h3><ul className="check-list">{current.materials.map((m) => <li key={m}>{m}</li>)}</ul></section>
            <section><h3 className="section-title">🧪 Étapes</h3><ol className="steps-list">{current.steps.map((m) => <li key={m}>{m}</li>)}</ol></section>
            <section><h3 className="section-title">👁 Observations attendues</h3><ul className="check-list">{current.expected.map((m) => <li key={m}>{m}</li>)}</ul></section>
            <section className="alert alert-info"><strong>Interprétation scientifique : </strong>{current.interpretation}</section>
            <section className="alert alert-warn"><strong>Sécurité : </strong>{current.safety}</section>
            <div className="row">
              {current.lab && <Link className="btn btn-sm btn-primary" to={current.lab}><Icon name="flask" size={16} /> Faire l’expérience simulée</Link>}
              <Link className="btn btn-sm" to={`/app/atelier-scientifique/carnet?protocole=${current.id}`}><Icon name="notebook" size={16} /> Remplir mon carnet de labo</Link>
              <button className="btn btn-sm" onClick={() => printImagesAsPdf(current.title, [], protocolHtml(current))}><Icon name="print" size={16} /> Imprimer / PDF</button>
            </div>
            <p className="faint" style={{ margin: 0 }}>Protocole type des manuels scolaires ; quantités indicatives. Le protocole de votre professeur fait foi.</p>
          </article>
        )}
      </div>
    </div>
  )
}

// ------------------------------------------------------------------ results
const EMPTY_RESULT = { title: '', experiment: '', source: 'Manipulation simulée', conditions: '', measures: '', observations: '', interpretation: '' }

/** Button placed under a manipulation/simulation: saves the computed result shown on screen. */
export function SaveResultButton({ title, containerRef, source = 'Manipulation simulée' }) {
  const { user } = useAuth()
  const [state, setState] = useState(null)
  if (!user) return null
  const save = async () => {
    const box = containerRef?.current
    const shown = box ? [...box.querySelectorAll('.alert, [aria-live]')].map((n) => n.textContent.trim()).filter(Boolean) : []
    const measures = [...new Set(shown)].join('\n').slice(0, 4000)
    setState('busy')
    try {
      await api.post('/api/sci-items', { kind: 'result', title: `${title} — ${new Date().toLocaleString()}`.slice(0, 200), data: { ...EMPTY_RESULT, experiment: title, source, measures } })
      setState('ok')
    } catch { setState('err') }
  }
  return (
    <div className="row no-print" style={{ gap: '0.5rem' }}>
      <button className="btn btn-sm" onClick={save} disabled={state === 'busy'}><Icon name="results" size={16} /> Enregistrer ce résultat</button>
      {state === 'ok' && <span className="faint">Enregistré · <Link to="/app/laboratoire/resultats">voir mes résultats</Link></span>}
      {state === 'err' && <span className="faint" style={{ color: 'var(--red)' }}>Échec de l’enregistrement.</span>}
    </div>
  )
}

export function Results() {
  const { user } = useAuth()
  const { items, reload } = useSciItems('result')
  const [form, setForm] = useState(null)
  const [msg, setMsg] = useState(null)
  const top = useRef(null)
  useEffect(() => { if (form) top.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }) }, [form?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  if (!user) return <div className="stack"><ToolHeader icon="results" title="Résultats expérimentaux" /><div className="alert alert-info"><Link to="/connexion">Connectez-vous</Link> pour enregistrer et retrouver vos résultats expérimentaux.</div></div>
  const open = async (id) => { const { item } = await api.get(`/api/sci-items/${id}`); setForm({ id: item.id, title: item.title, ...EMPTY_RESULT, ...item.data }) }
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value })
  const save = async (e) => {
    e.preventDefault()
    const { id, title, ...data } = form
    try {
      const r = id ? await api.patch(`/api/sci-items/${id}`, { title, data }) : await api.post('/api/sci-items', { kind: 'result', title: title || data.experiment || 'Résultat', data })
      setForm({ id: r.item.id, title: r.item.title, ...r.item.data }); setMsg('Enregistré.'); reload()
    } catch (err) { setMsg(err.message) }
  }
  const remove = async () => { if (!window.confirm('Supprimer ce résultat ?')) return; await api.del(`/api/sci-items/${form.id}`); setForm(null); reload() }
  const exportPdf = () => {
    const rows = [['Expérience', form.experiment], ['Source', form.source], ['Conditions', form.conditions], ['Mesures / résultats', form.measures], ['Observations', form.observations], ['Interprétation', form.interpretation]]
    printImagesAsPdf(form.title || 'Résultat expérimental', [], `<table>${rows.map(([k, v]) => `<tr><th style="width:28%;text-align:left">${esc(k)}</th><td style="text-align:left;white-space:pre-wrap">${esc(v)}</td></tr>`).join('')}</table>`)
  }
  return (
    <div className="tool-shell" ref={top}>
      <ToolHeader icon="results" title="Résultats expérimentaux"
        actions={<button className="btn btn-sm btn-primary" onClick={() => { setForm({ ...EMPTY_RESULT, source: 'TP en classe' }); setMsg(null) }}>+ Nouveau résultat</button>}>
        Vos résultats enregistrés depuis les manipulations et expériences simulées, ou saisis après un TP en classe.
      </ToolHeader>
      <div className="split" style={{ gridTemplateColumns: 'minmax(240px, 320px) minmax(0, 1fr)' }}>
        <aside className="card stack" style={{ gap: '0.35rem' }}>
          {items.length ? items.map((it) => (
            <button key={it.id} className={`btn btn-sm btn-ghost ${form?.id === it.id ? 'active' : ''}`} style={{ justifyContent: 'flex-start', whiteSpace: 'normal', textAlign: 'start' }} onClick={() => { open(it.id); setMsg(null) }}>
              <span>{it.title}<br /><span className="faint">{new Date(it.updated_at).toLocaleDateString()}</span></span>
            </button>
          )) : <p className="faint" style={{ margin: 0 }}>Aucun résultat. Dans <Link to="/app/manipulations">Manipulations</Link> ou <Link to="/app/simulations">Expériences</Link>, cliquez sur « Enregistrer ce résultat ».</p>}
        </aside>
        {form ? (
          <form className="card stack" onSubmit={save}>
            <label className="field">Titre<input className="input" value={form.title} onChange={set('title')} maxLength={200} /></label>
            <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))' }}>
              <label className="field">Expérience<input className="input" value={form.experiment} onChange={set('experiment')} /></label>
              <label className="field">Source
                <select className="input" value={form.source} onChange={set('source')}>
                  {['Manipulation simulée', 'Expérience simulée', 'TP en classe', 'Document (manuel, BAC)'].map((s) => <option key={s}>{s}</option>)}
                </select>
              </label>
            </div>
            <label className="field">Conditions expérimentales<textarea className="textarea" style={{ minHeight: 70 }} value={form.conditions} onChange={set('conditions')} placeholder="Température, quantités, témoin…" /></label>
            <label className="field">Mesures / résultats<textarea className="textarea" value={form.measures} onChange={set('measures')} /></label>
            <label className="field">Observations<textarea className="textarea" style={{ minHeight: 80 }} value={form.observations} onChange={set('observations')} /></label>
            <label className="field">Interprétation<textarea className="textarea" style={{ minHeight: 80 }} value={form.interpretation} onChange={set('interpretation')} /></label>
            {form.source.includes('simulée') && <p className="faint" style={{ margin: 0 }}>Résultat produit par une simulation pédagogique (règles du cours), pas par une mesure réelle.</p>}
            <div className="row">
              <button className="btn btn-primary btn-sm" type="submit">Enregistrer</button>
              {form.id && <button className="btn btn-sm" type="button" onClick={exportPdf}>Imprimer / PDF</button>}
              {form.id && <button className="btn btn-sm btn-ghost btn-danger" type="button" onClick={remove}>Supprimer</button>}
              {msg && <span className="faint" role="status">{msg}</span>}
            </div>
          </form>
        ) : <div className="empty"><Icon name="results" size={36} /><p>Choisissez un résultat ou créez-en un nouveau.</p></div>}
      </div>
    </div>
  )
}
