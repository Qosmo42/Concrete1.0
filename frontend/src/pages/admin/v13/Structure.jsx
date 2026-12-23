// v13: structure pédagogique — niveaux, matières (création, ordre, description, suppression sûre),
// filières, unités par semestre. Les chapitres et leçons se gèrent dans « Programme & leçons ».
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../../../lib/api'
import { useFetch } from '../../../lib/useFetch'
import ConfirmDialog from '../../../components/ConfirmDialog'
import { ErrorState, Loading } from '../../../components/States'

export default function Structure() {
  const subjects = useFetch('/api/subjects?all=1')
  const branches = useFetch('/api/branches?all=1')
  const levels = useFetch('/api/admin/levels')
  const [msg, setMsg] = useState(null)
  const run = async (fn, ok) => { setMsg(null); try { const r = await fn(); setMsg({ ok: true, text: r?.message || ok }); subjects.reload(); branches.reload(); levels.reload() } catch (e) { setMsg({ text: e.message }) } }
  if (subjects.error) return <ErrorState error={subjects.error} />
  if (!subjects.data || !branches.data || !levels.data) return <Loading />
  return (
    <div className="stack">
      <header><h1 style={{ margin: 0 }}>Structure pédagogique</h1><p className="muted" style={{ margin: '.2rem 0 0' }}>Niveaux → matières → filières → unités (semestres) → chapitres → leçons. Couleurs, icônes et visibilité des matières : <Link to="/admin/matieres">Matières & filières</Link> · chapitres et leçons : <Link to="/admin/programme">Programme & leçons</Link>.</p></header>
      {msg && <div className={`alert ${msg.ok ? 'alert-ok' : 'alert-error'}`}>{msg.text}</div>}
      <Levels levels={levels.data.levels} run={run} />
      <Subjects list={subjects.data.subjects} branches={branches.data.branches} levels={levels.data.levels} run={run} />
      <NewBranch subjects={subjects.data.subjects} run={run} />
      <Units subjects={subjects.data.subjects} levels={levels.data.levels} />
    </div>
  )
}

function Levels({ levels, run }) {
  const [text, setText] = useState(levels.join(', '))
  return (
    <section className="card stack">
      <h2 style={{ margin: 0, fontSize: '1.05rem' }}>Niveaux</h2>
      <input className="input" value={text} onChange={(e) => setText(e.target.value)} />
      <button className="btn btn-sm" style={{ justifySelf: 'start' }} onClick={() => run(() => api.put('/api/admin/levels', { levels: text.split(',').map((x) => x.trim()).filter(Boolean) }), 'Niveaux enregistrés.')}>Enregistrer</button>
    </section>
  )
}

function Subjects({ list, branches, levels, run }) {
  const [order, setOrder] = useState(list.map((s) => s.slug))
  const [form, setForm] = useState({ slug: '', name: '', name_ar: '', color: '#0EA5A4', description: '', levels: ['2BAC'], branches: [] })
  const [details, setDetails] = useState(null)
  const [del, setDel] = useState(null)
  useEffect(() => setOrder(list.map((s) => s.slug)), [list])
  const bySlug = Object.fromEntries(list.map((s) => [s.slug, s]))
  const move = (i, d) => { const o = [...order]; const j = i + d; if (j < 0 || j >= o.length) return; [o[i], o[j]] = [o[j], o[i]]; setOrder(o) }
  return (
    <section className="card stack">
      <h2 style={{ margin: 0, fontSize: '1.05rem' }}>Matières</h2>
      <ul className="v13-list">{order.map((slug, i) => { const s = bySlug[slug]; if (!s) return null; return (
        <li key={slug}>
          <span><span className="v13-dot ok" style={{ background: s.color, display: 'inline-block', marginInlineEnd: 6 }} />{s.name} <span className="muted">({slug})</span> {!s.active && <span className="badge">masquée</span>}</span>
          <span className="v13-row-actions">
            <button className="btn btn-sm btn-ghost" onClick={() => move(i, -1)} aria-label="Monter">↑</button>
            <button className="btn btn-sm btn-ghost" onClick={() => move(i, 1)} aria-label="Descendre">↓</button>
            <button className="btn btn-sm" onClick={() => setDetails({ slug, description: s.description || '', levels: (s.levels || []).join(', ') })}>Description & niveaux</button>
            <button className="btn btn-sm btn-ghost" style={{ color: 'var(--red)' }} onClick={() => api.get(`/api/admin/subjects/${slug}/usage`).then((r) => setDel({ slug, name: s.name, usage: r.usage }))}>Supprimer…</button>
          </span>
        </li>) })}</ul>
      <button className="btn btn-sm" style={{ justifySelf: 'start' }} onClick={() => run(() => api.put('/api/admin/subjects/order', { order }), 'Ordre enregistré.')}>Enregistrer l’ordre</button>
      {details && (
        <div className="designer-block">
          <strong>{bySlug[details.slug]?.name}</strong>
          <textarea className="textarea" rows={3} value={details.description} onChange={(e) => setDetails({ ...details, description: e.target.value })} placeholder="Description affichée aux élèves" />
          <input className="input" value={details.levels} onChange={(e) => setDetails({ ...details, levels: e.target.value })} placeholder="Niveaux (virgules)" />
          <span className="v13-row-actions"><button className="btn btn-sm btn-primary" onClick={() => run(() => api.patch(`/api/admin/subjects/${details.slug}/details`, { description: details.description, levels: details.levels }), 'Matière mise à jour.').then(() => setDetails(null))}>Enregistrer</button><button className="btn btn-sm btn-ghost" onClick={() => setDetails(null)}>Annuler</button></span>
        </div>
      )}
      <details className="designer-block"><summary><strong>+ Nouvelle matière</strong></summary>
        <div className="row" style={{ gap: '.5rem', flexWrap: 'wrap', marginTop: '.5rem' }}>
          <label className="field">Identifiant<input className="input" value={form.slug} onChange={(e) => setForm({ ...form, slug: e.target.value })} placeholder="histoire-geo" /></label>
          <label className="field" style={{ flex: 1 }}>Nom<input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
          <label className="field">Nom (arabe)<input className="input" dir="rtl" value={form.name_ar} onChange={(e) => setForm({ ...form, name_ar: e.target.value })} /></label>
          <label className="field">Couleur<input className="input" type="color" value={form.color} onChange={(e) => setForm({ ...form, color: e.target.value })} /></label>
        </div>
        <textarea className="textarea" rows={2} placeholder="Description" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
        <div className="v13-tabs">{levels.map((l) => <button key={l} className={`btn btn-sm ${form.levels.includes(l) ? 'btn-primary' : 'btn-ghost'}`} onClick={() => setForm({ ...form, levels: form.levels.includes(l) ? form.levels.filter((x) => x !== l) : [...form.levels, l] })}>{l}</button>)}</div>
        <div className="v13-tabs">{branches.map((b) => <button key={b.slug} className={`btn btn-sm ${form.branches.includes(b.slug) ? 'btn-primary' : 'btn-ghost'}`} onClick={() => setForm({ ...form, branches: form.branches.includes(b.slug) ? form.branches.filter((x) => x !== b.slug) : [...form.branches, b.slug] })}>{b.name}</button>)}</div>
        <button className="btn btn-sm btn-primary" onClick={() => run(() => api.post('/api/admin/subjects', form), 'Matière créée.')}>Créer la matière</button>
      </details>
      {del && <ConfirmDialog danger title={`Supprimer « ${del.name} » ?`} typeToConfirm={del.slug} confirmLabel="Confirmer"
        message={Object.values(del.usage).some(Boolean)
          ? `Cette matière contient du contenu (${Object.entries(del.usage).filter(([, n]) => n).map(([k, n]) => `${n} ${k}`).join(', ')}). Elle sera seulement MASQUÉE : rien ne sera supprimé.`
          : 'Matière vide : elle sera supprimée.'}
        onCancel={() => setDel(null)} onConfirm={async () => { await run(() => api.del(`/api/admin/subjects/${del.slug}`, { confirm: del.slug }), 'Matière supprimée.'); setDel(null) }} />}
    </section>
  )
}

function NewBranch({ subjects, run }) {
  const [b, setB] = useState({ slug: '', name: '', name_ar: '', track: '', subjects: [] })
  return (
    <details className="card"><summary><strong>+ Nouvelle filière</strong></summary>
      <div className="row" style={{ gap: '.5rem', flexWrap: 'wrap', marginTop: '.5rem' }}>
        <label className="field">Identifiant<input className="input" value={b.slug} onChange={(e) => setB({ ...b, slug: e.target.value })} placeholder="sm-c" /></label>
        <label className="field" style={{ flex: 1 }}>Nom<input className="input" value={b.name} onChange={(e) => setB({ ...b, name: e.target.value })} /></label>
        <label className="field">Nom (arabe)<input className="input" dir="rtl" value={b.name_ar} onChange={(e) => setB({ ...b, name_ar: e.target.value })} /></label>
        <label className="field">Pôle<input className="input" value={b.track} onChange={(e) => setB({ ...b, track: e.target.value })} placeholder="sciences" /></label>
      </div>
      <div className="v13-tabs">{subjects.map((s) => <button key={s.slug} className={`btn btn-sm ${b.subjects.includes(s.slug) ? 'btn-primary' : 'btn-ghost'}`} onClick={() => setB({ ...b, subjects: b.subjects.includes(s.slug) ? b.subjects.filter((x) => x !== s.slug) : [...b.subjects, s.slug] })}>{s.name}</button>)}</div>
      <button className="btn btn-sm btn-primary" onClick={() => run(() => api.post('/api/admin/branches', b), 'Filière créée.')}>Créer la filière</button>
    </details>
  )
}

function Units({ subjects, levels }) {
  const [subject, setSubject] = useState(subjects[0]?.slug || 'svt')
  const { data, error, reload } = useFetch(`/api/admin/units?subject=${subject}`)
  const [form, setForm] = useState({ title: '', title_ar: '', semester: '', level: levels[0] || '2BAC' })
  const [msg, setMsg] = useState(null)
  const run = async (fn) => { setMsg(null); try { await fn(); reload() } catch (e) { setMsg(e.message) } }
  return (
    <section className="card stack">
      <div className="row" style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
        <h2 style={{ margin: 0, fontSize: '1.05rem' }}>Unités & semestres</h2>
        <select className="select" style={{ width: 'auto' }} value={subject} onChange={(e) => setSubject(e.target.value)}>{subjects.map((s) => <option key={s.slug} value={s.slug}>{s.name}</option>)}</select>
      </div>
      {msg && <div className="alert alert-error">{msg}</div>}
      {error ? <ErrorState error={error} /> : !data ? <Loading /> : (
        <ul className="v13-list">{data.units.map((u) => (
          <li key={u.id}>
            <span>{u.title} <span className="muted">· {u.chapter_count} chapitre(s) · {u.level}</span></span>
            <span className="v13-row-actions">
              <select className="select" style={{ width: 'auto' }} value={u.semester || ''} onChange={(e) => run(() => api.patch(`/api/admin/units/${u.id}`, { semester: e.target.value }))} aria-label="Semestre">
                <option value="">Sans semestre</option><option value="1">Semestre 1</option><option value="2">Semestre 2</option>
              </select>
              <button className={`btn btn-sm ${u.published ? 'btn-primary' : ''}`} onClick={() => run(() => api.patch(`/api/admin/units/${u.id}`, { published: !u.published }))}>{u.published ? 'Publiée' : 'Publier'}</button>
              <button className="btn btn-sm btn-ghost" disabled={u.chapter_count > 0} title={u.chapter_count ? 'Contient des chapitres' : ''} onClick={() => run(() => api.del(`/api/admin/units/${u.id}`))}>Supprimer</button>
            </span>
          </li>
        ))}</ul>
      )}
      <div className="row" style={{ gap: '.5rem', flexWrap: 'wrap' }}>
        <input className="input" style={{ flex: '1 1 220px' }} placeholder="Titre de l’unité" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
        <input className="input" style={{ flex: '1 1 160px' }} dir="rtl" placeholder="العنوان" value={form.title_ar} onChange={(e) => setForm({ ...form, title_ar: e.target.value })} />
        <select className="select" style={{ width: 'auto' }} value={form.semester} onChange={(e) => setForm({ ...form, semester: e.target.value })}><option value="">Sans semestre</option><option value="1">S1</option><option value="2">S2</option></select>
        <select className="select" style={{ width: 'auto' }} value={form.level} onChange={(e) => setForm({ ...form, level: e.target.value })}>{levels.map((l) => <option key={l}>{l}</option>)}</select>
        <button className="btn btn-sm btn-primary" disabled={!form.title.trim()} onClick={() => run(async () => { await api.post('/api/admin/units', { ...form, subject }); setForm({ ...form, title: '', title_ar: '' }) })}>+ Unité</button>
      </div>
    </section>
  )
}
