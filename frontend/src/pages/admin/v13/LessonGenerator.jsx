// v13: rédaction longue de leçons en plusieurs étapes — plan, puis section par section (chaque
// section reçoit le plan + un résumé des sections précédentes pour éviter les répétitions),
// vérification qualité, assemblage en une leçon NON publiée à relire.
import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { api } from '../../../lib/api'
import { useSubjects } from '../../../lib/subjects'
import { useFetch } from '../../../lib/useFetch'
import ChapterPicker from '../../../components/ChapterPicker'
import ConfirmDialog from '../../../components/ConfirmDialog'
import Markdown from '../../../components/Markdown'
import { Empty, ErrorState, Loading } from '../../../components/States'
import { fmtDate } from './Overview'

export default function LessonGenerator() {
  const [params, setParams] = useSearchParams()
  const id = params.get('job')
  return id ? <Job id={id} onBack={() => setParams({})} /> : <Jobs open={(j) => setParams({ job: j })} />
}

function Jobs({ open }) {
  const { data, error, reload } = useFetch('/api/admin/lesson-gen')
  const { subjects, current } = useSubjects()
  const docs = useFetch('/api/admin/documents')
  const [f, setF] = useState({ title: '', subject: current, chapter_id: '', language: 'fr', level: '2BAC', instructions: '', source_text: '', source_document_id: '', mode: 'default' })
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState(null)
  const create = async () => {
    setBusy(true); setErr(null)
    try {
      const r = await api.post('/api/admin/lesson-gen', { ...f, use_default_outline: f.mode === 'default', ai_outline: f.mode === 'ai', source_document_id: f.source_document_id || undefined, chapter_id: f.chapter_id || undefined })
      open(r.job.id)
    } catch (e) { setErr(e.message) } finally { setBusy(false) }
  }
  return (
    <div className="stack">
      <header><h1 style={{ margin: 0 }}>Générateur de leçons longues</h1><p className="muted" style={{ margin: '.2rem 0 0' }}>Plan détaillé (16 sections par défaut : objectifs, prérequis, définitions, explications, exemples, schémas, expériences, erreurs fréquentes, méthodes, exercices corrigés, préparation BAC, résumé, flashcards…), rédaction section par section, contrôle qualité, puis assemblage en brouillon.</p></header>
      <section className="card stack">
        <h2 style={{ margin: 0, fontSize: '1.05rem' }}>Nouvelle leçon</h2>
        <div className="row" style={{ gap: '.5rem', flexWrap: 'wrap' }}>
          <label className="field" style={{ flex: '1 1 260px' }}>Titre<input className="input" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="La consommation de la matière organique et le flux d’énergie" /></label>
          <label className="field">Matière<select className="select" value={f.subject} onChange={(e) => setF({ ...f, subject: e.target.value, chapter_id: '' })}>{subjects.map((s) => <option key={s.slug} value={s.slug}>{s.name}</option>)}</select></label>
          <label className="field">Chapitre<ChapterPicker value={f.chapter_id} subject={f.subject} allLabel="— à choisir plus tard —" onChange={(v) => setF({ ...f, chapter_id: v })} /></label>
          <label className="field">Langue<select className="select" value={f.language} onChange={(e) => setF({ ...f, language: e.target.value })}><option value="fr">Français</option><option value="ar">العربية</option><option value="en">English</option></select></label>
          <label className="field">Niveau<input className="input" value={f.level} onChange={(e) => setF({ ...f, level: e.target.value })} /></label>
          <label className="field">Plan<select className="select" value={f.mode} onChange={(e) => setF({ ...f, mode: e.target.value })}><option value="default">Plan type (16 sections)</option><option value="ai">Plan proposé par l’IA</option></select></label>
        </div>
        <label className="field">Consignes (ton, programme officiel, points à couvrir)<textarea className="textarea" rows={2} value={f.instructions} onChange={(e) => setF({ ...f, instructions: e.target.value })} /></label>
        <details><summary>Source (facultatif) : texte ou PDF de la bibliothèque — l’IA s’y appuie</summary>
          <select className="select" value={f.source_document_id} onChange={(e) => setF({ ...f, source_document_id: e.target.value })} style={{ marginTop: '.4rem' }}>
            <option value="">— aucun PDF —</option>{(docs.data?.documents || []).filter((d) => d.status === 'ready').map((d) => <option key={d.id} value={d.id}>{d.title}</option>)}
          </select>
          <textarea className="textarea" rows={4} placeholder="…ou collez un texte source (cours, notes)" value={f.source_text} onChange={(e) => setF({ ...f, source_text: e.target.value })} />
        </details>
        <button className="btn btn-primary" disabled={busy || f.title.trim().length < 3} onClick={create}>{busy ? 'Création…' : 'Créer le plan'}</button>
        {err && <div className="alert alert-error">{err}</div>}
      </section>
      {error ? <ErrorState error={error} onRetry={reload} /> : !data ? <Loading /> : data.jobs.length === 0 ? <Empty icon="📚">Aucun projet de leçon.</Empty> : (
        <ul className="v13-list card">{data.jobs.map((j) => (
          <li key={j.id}><button className="pdf-hit" onClick={() => open(j.id)}><strong>{j.title}</strong> <span className="muted">· {j.subject} · {j.section_count} sections · {j.status === 'assembled' ? 'assemblée' : 'en cours'} · {fmtDate(j.updated_at)}</span></button></li>
        ))}</ul>
      )}
    </div>
  )
}

function Job({ id, onBack }) {
  const { data, error } = useFetch(`/api/admin/lesson-gen/${id}`)
  const [job, setJob] = useState(null)
  const [open, setOpen] = useState(null)
  const [drafts, setDrafts] = useState({})
  const [busy, setBusy] = useState({})
  const [msg, setMsg] = useState(null)
  const [outlineEdit, setOutlineEdit] = useState(null)
  const [partial, setPartial] = useState(null)
  const [del, setDel] = useState(false)
  const [runAll, setRunAll] = useState(false)
  const j = job || data?.job
  if (error) return <ErrorState error={error} />
  if (!j) return <Loading />
  const gen = async (key) => {
    setBusy((b) => ({ ...b, [key]: true })); setMsg(null)
    try { const r = await api.post(`/api/admin/lesson-gen/${id}/sections/${key}/generate`, {}); setJob(r.job); return true } catch (e) { setMsg({ text: e.message }); return false } finally { setBusy((b) => ({ ...b, [key]: false })) }
  }
  const generateMissing = async () => {
    setRunAll(true)
    for (const o of j.outline) {
      if ((job || j).sections[o.key]?.content) continue
      if (!(await gen(o.key))) break
    }
    setRunAll(false)
  }
  const saveSection = async (key) => { try { const r = await api.put(`/api/admin/lesson-gen/${id}/sections/${key}`, { content: drafts[key] }); setJob(r.job); setDrafts((d) => ({ ...d, [key]: undefined })) } catch (e) { setMsg({ text: e.message }) } }
  const assemble = async (force = false) => {
    setMsg(null)
    try { const r = await api.post(`/api/admin/lesson-gen/${id}/assemble`, { force }); setJob(r.job); setPartial(null); setMsg({ ok: true, text: `Leçon assemblée (${r.words} mots), non publiée : relisez-la dans Programme & leçons.`, lesson: r.lesson.id }) } catch (e) {
      if (e.status === 409) setPartial(true); else setMsg({ text: e.message })
    }
  }
  const saveOutline = async () => {
    try {
      const outline = outlineEdit.split('\n').map((l) => l.trim()).filter(Boolean).map((l) => { const [title, goal = ''] = l.split('|'); return { title: title.trim(), goal: goal.trim() } })
      const r = await api.put(`/api/admin/lesson-gen/${id}/outline`, { outline }); setJob(r.job); setOutlineEdit(null)
    } catch (e) { setMsg({ text: e.message }) }
  }
  const done = j.outline.filter((o) => j.sections[o.key]?.content).length
  const words = Object.values(j.sections).reduce((s, x) => s + (x.words || 0), 0)
  return (
    <div className="stack">
      <header className="card row" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: '.5rem' }}>
        <div><button className="btn btn-sm btn-ghost" onClick={onBack}>← Projets</button> <strong>{j.title}</strong> <span className="muted">· {done}/{j.outline.length} sections · {words} mots {j.has_source && '· avec source'}</span></div>
        <div className="v13-row-actions">
          <button className="btn btn-sm" disabled={runAll} onClick={generateMissing}>{runAll ? 'Rédaction en cours…' : '✨ Rédiger les sections manquantes'}</button>
          <button className="btn btn-sm" onClick={async () => { const r = await api.post(`/api/admin/lesson-gen/${id}/check`); setJob({ ...j, issues: r.issues }) }}>Vérifier</button>
          <button className="btn btn-primary btn-sm" onClick={() => assemble(false)}>Assembler la leçon</button>
          <button className="btn btn-sm btn-ghost" style={{ color: 'var(--red)' }} onClick={() => setDel(true)}>Supprimer</button>
        </div>
      </header>
      <div className="pdf-progress"><span style={{ width: `${(100 * done) / Math.max(1, j.outline.length)}%` }} /></div>
      {msg && <div className={`alert ${msg.ok ? 'alert-ok' : 'alert-error'}`}>{msg.text} {msg.lesson && <Link to={`/app/cours/${msg.lesson}`} target="_blank">Aperçu</Link>} {msg.lesson && <Link to={`/imprimer/lecon/${msg.lesson}`} target="_blank">· PDF A4</Link>}</div>}
      {partial && <div className="alert alert-warn row" style={{ justifyContent: 'space-between' }}><span>Des sections sont vides.</span><button className="btn btn-sm" onClick={() => assemble(true)}>Assembler quand même</button></div>}
      {j.issues.length > 0 && <details className="card" open><summary><strong>Contrôle qualité ({j.issues.length})</strong></summary><ul>{j.issues.map((i, n) => <li key={n} className={i.level === 'error' ? '' : 'muted'}>{i.level === 'error' ? '⛔' : i.level === 'warn' ? '⚠️' : 'ℹ️'} {i.message}</li>)}</ul></details>}
      <section className="card stack">
        <div className="row" style={{ justifyContent: 'space-between' }}><h2 style={{ margin: 0, fontSize: '1.05rem' }}>Plan</h2>
          {outlineEdit == null ? <button className="btn btn-sm" onClick={() => setOutlineEdit(j.outline.map((o) => `${o.title}${o.goal ? ` | ${o.goal}` : ''}`).join('\n'))}>Modifier le plan</button>
            : <span className="v13-row-actions"><button className="btn btn-sm btn-primary" onClick={saveOutline}>Enregistrer</button><button className="btn btn-sm btn-ghost" onClick={() => setOutlineEdit(null)}>Annuler</button></span>}
        </div>
        {outlineEdit != null && <><textarea className="textarea" rows={14} value={outlineEdit} onChange={(e) => setOutlineEdit(e.target.value)} /><p className="muted" style={{ margin: 0, fontSize: '.8rem' }}>Une section par ligne : « Titre | objectif ». Les sections déjà rédigées gardent leur texte si le titre ne change pas.</p></>}
        {j.outline.map((o, n) => {
          const s = j.sections[o.key]
          const editing = drafts[o.key] !== undefined
          return (
            <article key={o.key} className="designer-block">
              <div className="row" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: '.4rem' }}>
                <button className="pdf-hit" style={{ width: 'auto' }} onClick={() => setOpen(open === o.key ? null : o.key)}><strong>{n + 1}. {o.title}</strong> {s?.content ? <span className="badge badge-green">{s.words} mots</span> : <span className="badge">vide</span>} {s?.status === 'edited' && <span className="badge">modifiée</span>}</button>
                <span className="v13-row-actions">
                  <button className="btn btn-sm" disabled={busy[o.key] || runAll} onClick={() => gen(o.key)}>{busy[o.key] ? 'Rédaction…' : s?.content ? 'Régénérer' : 'Rédiger'}</button>
                  {s?.content && <button className="btn btn-sm btn-ghost" onClick={() => { setOpen(o.key); setDrafts((d) => ({ ...d, [o.key]: s.content })) }}>Modifier</button>}
                </span>
              </div>
              {o.goal && <span className="muted" style={{ fontSize: '.8rem' }}>{o.goal}</span>}
              {open === o.key && (editing ? (
                <><textarea className="textarea" rows={16} value={drafts[o.key]} onChange={(e) => setDrafts((d) => ({ ...d, [o.key]: e.target.value }))} />
                  <span className="v13-row-actions"><button className="btn btn-sm btn-primary" onClick={() => saveSection(o.key)}>Enregistrer</button><button className="btn btn-sm btn-ghost" onClick={() => setDrafts((d) => ({ ...d, [o.key]: undefined }))}>Annuler</button></span></>
              ) : s?.content ? <div dir={j.language === 'ar' ? 'rtl' : 'ltr'}><Markdown>{s.content}</Markdown><p className="muted" style={{ fontSize: '.75rem' }}>{s.model}</p></div> : null)}
            </article>
          )
        })}
      </section>
      {del && <ConfirmDialog danger title="Supprimer ce projet ?" message="Le projet et ses sections seront supprimés. Une leçon déjà assemblée n’est pas touchée." onCancel={() => setDel(false)}
        onConfirm={async () => { await api.del(`/api/admin/lesson-gen/${id}`); onBack() }} />}
    </div>
  )
}
