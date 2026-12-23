// v13: concepteur d'examens A4 (mise en page devoir/BAC marocain). Un seul contenu, trois documents :
// sujet élève, corrigé détaillé, barème. Versions, relecture/publication, IA optionnelle, envoi vers l'Espace BAC.
import { useCallback, useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { api } from '../../../lib/api'
import { useAuth } from '../../../lib/auth'
import { useSubjects } from '../../../lib/subjects'
import { useFetch } from '../../../lib/useFetch'
import ConfirmDialog from '../../../components/ConfirmDialog'
import ExamPaperView, { FitA4, paperPoints } from '../../../components/v13/ExamPaperView'
import { Empty, ErrorState, Loading } from '../../../components/States'
import { fmtDate } from './Overview'

const TYPES = { devoir: 'Devoir surveillé', controle: 'Contrôle continu', blanc: 'Examen blanc', national: 'Modèle national', regional: 'Modèle régional', entrainement: 'Entraînement' }
const STATUS = { draft: ['Brouillon', 'badge-amber'], review: ['En relecture', 'badge-cyan'], published: ['Publié', 'badge-green'], archived: ['Archivé', ''] }

export default function ExamDesigner() {
  const [params, setParams] = useSearchParams()
  const id = params.get('id')
  return id ? <Editor id={id} onBack={() => setParams({})} /> : <PaperList open={(pid) => setParams({ id: pid })} />
}

function PaperList({ open }) {
  const { subjects } = useSubjects()
  const { can } = useAuth()
  const [subject, setSubject] = useState('')
  const [status, setStatus] = useState('')
  const { data, error, reload } = useFetch(`/api/admin/exam-papers?${new URLSearchParams({ ...(subject && { subject }), ...(status && { status }) })}`)
  const [gen, setGen] = useState(false)
  const [tpl, setTpl] = useState(false)
  const [err, setErr] = useState(null)
  const create = async () => { try { const r = await api.post('/api/admin/exam-papers', { title: 'Nouvel examen', ...(subject && { subject }) }); open(r.paper.id) } catch (e) { setErr(e.message) } }
  const importJson = async (file) => {
    setErr(null)
    try { const r = await api.post('/api/admin/exam-papers/import', JSON.parse(await file.text())); open(r.paper.id) } catch (e) { setErr(e instanceof SyntaxError ? 'Fichier JSON invalide.' : e.message) }
  }
  return (
    <div className="stack">
      <header className="row" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: '.5rem' }}>
        <div><h1 style={{ margin: 0 }}>Concepteur d’examens A4</h1><p className="muted" style={{ margin: '.2rem 0 0' }}>Devoirs, contrôles, examens blancs. Export PDF A4 : sujet, corrigé détaillé, barème.</p></div>
        <div className="v13-row-actions">
          {can('content.manage_all') && <button className="btn btn-sm" onClick={() => setTpl(!tpl)}>Modèle d’en-tête</button>}
          <label className="btn btn-sm">Importer JSON<input type="file" accept="application/json,.json" hidden onChange={(e) => e.target.files[0] && importJson(e.target.files[0])} /></label>
          {can('ai.generate') && <button className="btn btn-sm" onClick={() => setGen(!gen)}>✨ Générer avec l’IA</button>}
          <button className="btn btn-primary btn-sm" onClick={create}>+ Nouvel examen</button>
        </div>
      </header>
      {err && <div className="alert alert-error">{err}</div>}
      {tpl && <TemplateEditor onClose={() => setTpl(false)} />}
      {gen && <Generator onDone={(pid) => open(pid)} />}
      <div className="v13-tabs">
        <select className="select" style={{ width: 'auto' }} value={subject} onChange={(e) => setSubject(e.target.value)}><option value="">Toutes matières</option>{subjects.map((s) => <option key={s.slug} value={s.slug}>{s.name}</option>)}</select>
        <select className="select" style={{ width: 'auto' }} value={status} onChange={(e) => setStatus(e.target.value)}><option value="">Tous statuts</option>{Object.entries(STATUS).map(([k, [l]]) => <option key={k} value={k}>{l}</option>)}</select>
      </div>
      {error ? <ErrorState error={error} onRetry={reload} /> : !data ? <Loading /> : data.papers.length === 0 ? <Empty icon="📝">Aucun examen. Créez-en un ou générez un brouillon avec l’IA.</Empty> : (
        <div className="card" style={{ overflowX: 'auto' }}>
          <table className="table">
            <thead><tr><th>Titre</th><th>Matière</th><th>Type</th><th>Année</th><th>Points</th><th>Statut</th><th>Modifié</th><th /></tr></thead>
            <tbody>{data.papers.map((p) => (
              <tr key={p.id}>
                <td><button className="pdf-hit" style={{ padding: 0 }} onClick={() => open(p.id)}><strong>{p.title}</strong></button>{p.origin === 'ai' && <span className="badge badge-amber" style={{ marginInlineStart: 4 }}>IA</span>}</td>
                <td>{p.subject}</td><td>{TYPES[p.exam_type]}</td><td>{p.year || '—'}</td><td>{p.total_points}</td>
                <td><span className={`badge ${STATUS[p.status][1]}`}>{STATUS[p.status][0]}</span></td>
                <td className="muted">{fmtDate(p.updated_at)}</td>
                <td><button className="btn btn-sm" onClick={() => open(p.id)}>Ouvrir</button></td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
    </div>
  )
}

function TemplateEditor({ onClose }) {
  const { data, error } = useFetch('/api/admin/exam-template')
  const [t, setT] = useState(null)
  const [msg, setMsg] = useState(null)
  useEffect(() => { if (data) setT(data.template) }, [data])
  if (error) return <ErrorState error={error} />
  if (!t) return <Loading />
  const save = async () => { try { await api.put('/api/admin/exam-template', t); setMsg('Modèle enregistré : il s’applique aux nouveaux examens.') } catch (e) { setMsg(e.message) } }
  return (
    <section className="card stack">
      <div className="row" style={{ justifyContent: 'space-between' }}><h2 style={{ margin: 0, fontSize: '1.05rem' }}>Modèle d’en-tête et de mise en page</h2><button className="btn btn-sm btn-ghost" onClick={onClose}>Fermer</button></div>
      <div className="v13-two">
        {[['institution', 'Institution'], ['institution_ar', 'Institution (arabe)'], ['academy', 'Académie / direction'], ['school', 'Établissement'], ['teacher', 'Professeur par défaut'], ['footer', 'Pied de page']].map(([k, l]) => (
          <label key={k} className="field">{l}<input className="input" value={t[k] || ''} onChange={(e) => setT({ ...t, [k]: e.target.value })} dir="auto" /></label>
        ))}
        <label className="field">Taille du texte (pt)<input className="input" type="number" min={9} max={14} value={t.font_size} onChange={(e) => setT({ ...t, font_size: Number(e.target.value) })} /></label>
        <label className="field">Couleur des parties<input className="input" type="color" value={t.accent} onChange={(e) => setT({ ...t, accent: e.target.value })} /></label>
        <label className="field">Couleur des exercices<input className="input" type="color" value={t.exercise_color} onChange={(e) => setT({ ...t, exercise_color: e.target.value })} /></label>
        <label className="check-line"><input type="checkbox" checked={t.show_points_in_paper} onChange={(e) => setT({ ...t, show_points_in_paper: e.target.checked })} /> Afficher les points dans le sujet</label>
      </div>
      <label className="field">Consignes par défaut<textarea className="textarea" rows={2} value={t.instructions} onChange={(e) => setT({ ...t, instructions: e.target.value })} /></label>
      <button className="btn btn-primary btn-sm" onClick={save}>Enregistrer le modèle</button>
      {msg && <div className="alert">{msg}</div>}
    </section>
  )
}

function Generator({ onDone }) {
  const { subjects, current } = useSubjects()
  const [g, setG] = useState({ title: '', subject: current, level: '2BAC', branch: '', exam_type: 'devoir', language: 'fr', duration_minutes: 120, points: 20, chapter_ids: [], instructions: '' })
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState(null)
  const programme = useFetch(`/api/programme?subject=${g.subject}`)
  const chapters = [...(programme.data?.units || []).flatMap((u) => u.chapters), ...(programme.data?.other_chapters || [])]
  const run = async () => {
    setBusy(true); setErr(null)
    try { const r = await api.post('/api/admin/exam-papers/generate', g); onDone(r.paper.id) } catch (e) { setErr(e.message) } finally { setBusy(false) }
  }
  return (
    <section className="card stack">
      <h2 style={{ margin: 0, fontSize: '1.05rem' }}>Générer un brouillon avec l’IA</h2>
      <p className="muted" style={{ margin: 0, fontSize: '.85rem' }}>Le résultat est un brouillon à relire et corriger : il n’est jamais publié automatiquement.</p>
      <div className="row" style={{ gap: '.5rem', flexWrap: 'wrap' }}>
        <label className="field" style={{ flex: '1 1 240px' }}>Titre<input className="input" value={g.title} onChange={(e) => setG({ ...g, title: e.target.value })} placeholder="Devoir 1 — Semestre 1" /></label>
        <label className="field">Matière<select className="select" value={g.subject} onChange={(e) => setG({ ...g, subject: e.target.value, chapter_ids: [] })}>{subjects.map((s) => <option key={s.slug} value={s.slug}>{s.name}</option>)}</select></label>
        <label className="field">Type<select className="select" value={g.exam_type} onChange={(e) => setG({ ...g, exam_type: e.target.value })}>{Object.entries(TYPES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
        <label className="field">Langue<select className="select" value={g.language} onChange={(e) => setG({ ...g, language: e.target.value })}><option value="fr">Français</option><option value="ar">العربية</option><option value="en">English</option></select></label>
        <label className="field">Niveau<input className="input" value={g.level} onChange={(e) => setG({ ...g, level: e.target.value })} /></label>
        <label className="field">Filière<input className="input" value={g.branch} onChange={(e) => setG({ ...g, branch: e.target.value })} placeholder="pc, svt…" /></label>
        <label className="field">Durée (min)<input className="input" type="number" value={g.duration_minutes} onChange={(e) => setG({ ...g, duration_minutes: Number(e.target.value) })} /></label>
        <label className="field">Total (pts)<input className="input" type="number" value={g.points} onChange={(e) => setG({ ...g, points: Number(e.target.value) })} /></label>
      </div>
      {chapters.length > 0 && <div className="v13-tabs">{chapters.map((c) => (
        <button key={c.id} className={`btn btn-sm ${g.chapter_ids.includes(c.id) ? 'btn-primary' : 'btn-ghost'}`} onClick={() => setG({ ...g, chapter_ids: g.chapter_ids.includes(c.id) ? g.chapter_ids.filter((x) => x !== c.id) : [...g.chapter_ids, c.id] })}>{c.title}</button>
      ))}</div>}
      <label className="field">Consignes pour l’IA<textarea className="textarea" rows={2} value={g.instructions} onChange={(e) => setG({ ...g, instructions: e.target.value })} placeholder="Ex. : partie I restitution 8 pts, partie II raisonnement 12 pts avec documents chiffrés…" /></label>
      <button className="btn btn-primary" disabled={busy} onClick={run}>{busy ? 'Génération… (jusqu’à 1 minute)' : 'Générer'}</button>
      {err && <div className="alert alert-error">{err}</div>}
    </section>
  )
}

// ---------------------------------------------------------------- editor
const blankQ = () => ({ text: '', points: 1, answer: '', marking: '' })
const blankEx = (n) => ({ title: `Exercice ${n}`, intro: '', page_break_before: false, documents: [], questions: [blankQ()] })

function Editor({ id, onBack }) {
  const { can } = useAuth()
  const { subjects } = useSubjects()
  const { data, error, reload } = useFetch(`/api/admin/exam-papers/${id}`)
  const [paper, setPaper] = useState(null)
  const [dirty, setDirty] = useState(false)
  const [mode, setMode] = useState('sujet')
  const [msg, setMsg] = useState(null)
  const [busy, setBusy] = useState('')
  const [del, setDel] = useState(false)
  const [revs, setRevs] = useState(null)
  useEffect(() => { if (data) { setPaper(data.paper); setDirty(false) } }, [data])
  const set = useCallback((fn) => { setPaper((p) => { const n = structuredClone(p); fn(n); return n }); setDirty(true) }, [])
  useEffect(() => {
    const warn = (e) => { if (dirty) { e.preventDefault(); e.returnValue = '' } }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])
  if (error) return <ErrorState error={error} />
  if (!paper) return <Loading />
  const edit = data.can_edit
  const d = paper.data
  const act = async (label, fn) => { setBusy(label); setMsg(null); try { await fn() } catch (e) { setMsg({ text: e.message }) } finally { setBusy('') } }
  const save = (note = 'Enregistrement') => act('save', async () => {
    const r = await api.put(`/api/admin/exam-papers/${id}`, { title: paper.title, subject: paper.subject, branch: paper.branch, level: paper.level, session: paper.session, year: paper.year || '', exam_type: paper.exam_type, language: paper.language, duration_minutes: paper.duration_minutes, data: paper.data, note })
    setPaper(r.paper); setDirty(false); setMsg({ ok: true, text: 'Enregistré (une version a été conservée).' })
  })
  const status = (st) => act('status', async () => { if (dirty) await save(); await api.post(`/api/admin/exam-papers/${id}/status`, { status: st }); reload(); setMsg({ ok: true, text: `Statut : ${STATUS[st][0]}` }) })
  const upImage = (pi, ei, di, file) => act('img', async () => { const fd = new FormData(); fd.append('file', file); const r = await api.upload('/api/admin/exam-images', fd); set((p) => { p.data.parts[pi].exercises[ei].documents[di].image = r.url }) })
  const exportJson = () => {
    const blob = new Blob([JSON.stringify({ paper: { ...paper, id: undefined } }, null, 2)], { type: 'application/json' })
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: `examen-${id}.json` }); a.click(); URL.revokeObjectURL(a.href)
  }
  const openPrint = (m) => { if (dirty) { setMsg({ text: 'Enregistrez avant d’imprimer.' }); return } window.open(`/imprimer/examen/${id}?mode=${m}`, '_blank', 'noopener') }
  let exCount = 0
  return (
    <div className="stack">
      <header className="card row" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: '.5rem', position: 'sticky', top: 0, zIndex: 4 }}>
        <div className="row" style={{ gap: '.5rem' }}>
          <button className="btn btn-sm btn-ghost" onClick={() => (!dirty || window.confirm('Quitter sans enregistrer ?')) && onBack()}>← Examens</button>
          <strong>{paper.title}</strong><span className={`badge ${STATUS[paper.status][1]}`}>{STATUS[paper.status][0]}</span>
          <span className="muted">{paperPoints(d)} pts</span>{dirty && <span className="badge badge-amber">non enregistré</span>}
        </div>
        <div className="v13-row-actions">
          {edit && <button className="btn btn-primary btn-sm" disabled={!!busy} onClick={() => save()}>{busy === 'save' ? '…' : '💾 Enregistrer'}</button>}
          <button className="btn btn-sm" onClick={() => openPrint('sujet')}>🖨 Sujet</button>
          <button className="btn btn-sm" onClick={() => openPrint('corrige')}>🖨 Corrigé</button>
          <button className="btn btn-sm" onClick={() => openPrint('bareme')}>🖨 Barème</button>
          {edit && paper.status !== 'review' && paper.status !== 'published' && <button className="btn btn-sm" onClick={() => status('review')}>Envoyer en relecture</button>}
          {edit && can('content.publish') && paper.status !== 'published' && <button className="btn btn-sm" onClick={() => status('published')}>Publier</button>}
          {edit && paper.status === 'published' && <button className="btn btn-sm" onClick={() => status('draft')}>Dépublier</button>}
          {edit && paper.status === 'published' && can('content.publish') && <button className="btn btn-sm" onClick={() => act('bac', async () => { const r = await api.post(`/api/admin/exam-papers/${id}/to-bac`); setMsg({ ok: true, text: `Disponible dans l’Espace BAC (examen #${r.bac_exam_id}).` }); reload() })}>→ Espace BAC</button>}
          <details style={{ position: 'relative' }}>
            <summary className="btn btn-sm">⋯</summary>
            <div className="card stack" style={{ position: 'absolute', insetInlineEnd: 0, zIndex: 5, minWidth: 230, gap: '.3rem' }}>
              {can('ai.generate') && edit && <button className="btn btn-sm" onClick={() => act('ai', async () => { const r = await api.post(`/api/admin/exam-papers/${id}/generate-correction`); setPaper(r.paper); setMsg({ ok: true, text: `Corrigé IA ajouté à ${r.filled} question(s) : relisez-le.` }) })}>{busy === 'ai' ? '…' : '✨ Rédiger le corrigé (IA)'}</button>}
              <button className="btn btn-sm" onClick={() => act('dup', async () => { const r = await api.post(`/api/admin/exam-papers/${id}/duplicate`); window.location.search = `?id=${r.paper.id}` })}>Dupliquer</button>
              <button className="btn btn-sm" onClick={() => act('rev', async () => setRevs((await api.get(`/api/admin/exam-papers/${id}/revisions`)).revisions))}>Historique des versions</button>
              <button className="btn btn-sm" onClick={exportJson}>Exporter JSON</button>
              <Link className="btn btn-sm" to={`/app/examens/${id}`} target="_blank">Vue élève</Link>
              {edit && <button className="btn btn-sm" style={{ color: 'var(--red)' }} onClick={() => setDel(true)}>Supprimer</button>}
            </div>
          </details>
        </div>
      </header>
      {msg && <div className={`alert ${msg.ok ? 'alert-ok' : 'alert-error'}`}>{msg.text}</div>}
      {revs && (
        <section className="card stack">
          <div className="row" style={{ justifyContent: 'space-between' }}><strong>Versions</strong><button className="btn btn-sm btn-ghost" onClick={() => setRevs(null)}>Fermer</button></div>
          {revs.length === 0 ? <p className="muted">Aucune version.</p> : <ul className="v13-list">{revs.map((r) => (
            <li key={r.id}><span>{fmtDate(r.created_at)} · {r.note} · {r.author || ''}</span>
              {edit && <button className="btn btn-sm" onClick={() => act('restore', async () => { const x = await api.post(`/api/admin/exam-papers/${id}/revisions/${r.id}/restore`); setPaper(x.paper); setDirty(false); setRevs(null); setMsg({ ok: true, text: 'Version restaurée.' }) })}>Restaurer</button>}</li>
          ))}</ul>}
        </section>
      )}
      <div className="designer">
        <div className="designer-pane stack">
          <fieldset className="designer-block" disabled={!edit}>
            <legend><strong>Informations</strong></legend>
            <label className="field">Titre<input className="input" value={paper.title} onChange={(e) => set((p) => { p.title = e.target.value; p.data.header.title = e.target.value })} /></label>
            <div className="row" style={{ gap: '.4rem', flexWrap: 'wrap' }}>
              <label className="field">Matière<select className="select" value={paper.subject} onChange={(e) => set((p) => { p.subject = e.target.value })}>{subjects.map((s) => <option key={s.slug} value={s.slug}>{s.name}</option>)}</select></label>
              <label className="field">Type<select className="select" value={paper.exam_type} onChange={(e) => set((p) => { p.exam_type = e.target.value })}>{Object.entries(TYPES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
              <label className="field">Langue<select className="select" value={paper.language} onChange={(e) => set((p) => { p.language = e.target.value; p.data.settings.rtl = e.target.value === 'ar' })}><option value="fr">Français</option><option value="ar">العربية</option><option value="en">English</option></select></label>
              <label className="field">Niveau<input className="input" value={paper.level} onChange={(e) => set((p) => { p.level = e.target.value })} /></label>
              <label className="field">Filière<input className="input" value={paper.branch} onChange={(e) => set((p) => { p.branch = e.target.value })} /></label>
              <label className="field">Session<input className="input" value={paper.session} onChange={(e) => set((p) => { p.session = e.target.value })} placeholder="normale" /></label>
              <label className="field">Année<input className="input" type="number" value={paper.year || ''} onChange={(e) => set((p) => { p.year = e.target.value })} /></label>
              <label className="field">Durée (min)<input className="input" type="number" value={paper.duration_minutes} onChange={(e) => set((p) => { p.duration_minutes = Number(e.target.value); p.data.header.duration_label = `${e.target.value} min` })} /></label>
            </div>
          </fieldset>
          <fieldset className="designer-block" disabled={!edit}>
            <legend><strong>En-tête du sujet</strong></legend>
            <div className="row" style={{ gap: '.4rem', flexWrap: 'wrap' }}>
              {[['subject_label', 'Matière (affichée)'], ['level_label', 'Niveau'], ['branch_label', 'Filière'], ['session_label', 'Semestre / session'], ['year_label', 'Année'], ['teacher', 'Professeur'], ['duration_label', 'Durée'], ['coefficient', 'Coefficient'], ['institution', 'Institution'], ['academy', 'Académie'], ['school', 'Établissement'], ['subtitle', 'Sous-titre']].map(([k, l]) => (
                <label key={k} className="field" style={{ flex: '1 1 150px' }}>{l}<input className="input" value={d.header[k] || ''} onChange={(e) => set((p) => { p.data.header[k] = e.target.value })} dir="auto" /></label>
              ))}
            </div>
            <label className="field">Consignes<textarea className="textarea" rows={2} value={d.instructions} onChange={(e) => set((p) => { p.data.instructions = e.target.value })} /></label>
            <label className="field">Pied de page<input className="input" value={d.footer} onChange={(e) => set((p) => { p.data.footer = e.target.value })} /></label>
            <label className="check-line"><input type="checkbox" checked={d.settings.show_correction_after_submit} onChange={(e) => set((p) => { p.data.settings.show_correction_after_submit = e.target.checked })} /> Montrer le corrigé à l’élève après qu’il a rendu sa copie</label>
          </fieldset>
          {d.parts.map((part, pi) => (
            <fieldset key={pi} className="designer-block" disabled={!edit}>
              <div className="row" style={{ gap: '.4rem' }}>
                <input className="input" style={{ fontWeight: 700, color: 'var(--red)' }} value={part.title} onChange={(e) => set((p) => { p.data.parts[pi].title = e.target.value })} aria-label="Titre de la partie" />
                <Mover list="parts" i={pi} n={d.parts.length} set={set} />
              </div>
              {part.exercises.map((ex, ei) => {
                exCount += 1
                return (
                  <div key={ei} className="designer-block">
                    <div className="row" style={{ gap: '.4rem' }}>
                      <input className="input" style={{ fontWeight: 700, color: 'var(--green)' }} value={ex.title} onChange={(e) => set((p) => { p.data.parts[pi].exercises[ei].title = e.target.value })} aria-label="Titre de l’exercice" />
                      <Mover list="exercises" pi={pi} i={ei} n={part.exercises.length} set={set} />
                    </div>
                    <textarea className="textarea" rows={2} placeholder="Énoncé / mise en situation (Markdown, formules $…$)" value={ex.intro} onChange={(e) => set((p) => { p.data.parts[pi].exercises[ei].intro = e.target.value })} />
                    <label className="check-line"><input type="checkbox" checked={ex.page_break_before} onChange={(e) => set((p) => { p.data.parts[pi].exercises[ei].page_break_before = e.target.checked })} /> Nouvelle page avant cet exercice</label>
                    {ex.documents.map((doc, di) => (
                      <div key={di} className="designer-block">
                        <div className="row" style={{ gap: '.4rem', flexWrap: 'wrap' }}>
                          <select className="select" style={{ width: 'auto' }} value={doc.kind} onChange={(e) => set((p) => { p.data.parts[pi].exercises[ei].documents[di].kind = e.target.value })}><option value="text">Texte</option><option value="table">Tableau</option><option value="image">Image / schéma</option></select>
                          <input className="input" style={{ flex: 1 }} placeholder="Légende (ex. : Document 01)" value={doc.caption} onChange={(e) => set((p) => { p.data.parts[pi].exercises[ei].documents[di].caption = e.target.value })} />
                          <label className="field" style={{ width: '6rem' }}>Largeur %<input className="input" type="number" min={20} max={100} value={doc.width} onChange={(e) => set((p) => { p.data.parts[pi].exercises[ei].documents[di].width = Number(e.target.value) })} /></label>
                          <button type="button" className="btn btn-sm btn-ghost" onClick={() => set((p) => { p.data.parts[pi].exercises[ei].documents.splice(di, 1) })} aria-label="Retirer le document">✕</button>
                        </div>
                        {doc.kind === 'image' && <input type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => e.target.files[0] && upImage(pi, ei, di, e.target.files[0])} />}
                        <textarea className="textarea" rows={doc.kind === 'table' ? 4 : 2} placeholder={doc.kind === 'table' ? '| Temps (min) | 0 | 5 |\n|---|---|---|\n| O₂ (mg/L) | 8 | 6 |' : 'Texte du document (facultatif pour une image)'} value={doc.content} onChange={(e) => set((p) => { p.data.parts[pi].exercises[ei].documents[di].content = e.target.value })} />
                      </div>
                    ))}
                    <strong style={{ fontSize: '.85rem' }}>Questions</strong>
                    {ex.questions.map((q, qi) => (
                      <div key={qi} className="designer-block">
                        <div className="designer-q">
                          <textarea className="textarea" rows={2} placeholder={`Question ${qi + 1}`} value={q.text} onChange={(e) => set((p) => { p.data.parts[pi].exercises[ei].questions[qi].text = e.target.value })} />
                          <label className="field">pts<input className="input" type="number" min={0} step={0.25} value={q.points} onChange={(e) => set((p) => { p.data.parts[pi].exercises[ei].questions[qi].points = Number(e.target.value) })} /></label>
                          <div className="stack" style={{ gap: '.2rem' }}>
                            <Mover list="questions" pi={pi} ei={ei} i={qi} n={ex.questions.length} set={set} />
                          </div>
                        </div>
                        <details><summary className="muted" style={{ fontSize: '.8rem' }}>Corrigé & barème {q.answer ? '✓' : ''}</summary>
                          <textarea className="textarea" rows={3} placeholder="Corrigé détaillé" value={q.answer} onChange={(e) => set((p) => { p.data.parts[pi].exercises[ei].questions[qi].answer = e.target.value })} />
                          <textarea className="textarea" rows={2} placeholder="Barème : critères (ex. : 0,5 pt définition ; 0,5 pt exemple)" value={q.marking} onChange={(e) => set((p) => { p.data.parts[pi].exercises[ei].questions[qi].marking = e.target.value })} />
                        </details>
                      </div>
                    ))}
                    <div className="v13-row-actions">
                      <button type="button" className="btn btn-sm" onClick={() => set((p) => { p.data.parts[pi].exercises[ei].questions.push(blankQ()) })}>+ Question</button>
                      <button type="button" className="btn btn-sm" onClick={() => set((p) => { p.data.parts[pi].exercises[ei].documents.push({ kind: 'text', caption: `Document ${String(ex.documents.length + 1).padStart(2, '0')}`, content: '', image: '', width: 80 }) })}>+ Document</button>
                    </div>
                  </div>
                )
              })}
              <button type="button" className="btn btn-sm" onClick={() => set((p) => { p.data.parts[pi].exercises.push(blankEx(exCount + 1)) })}>+ Exercice</button>
            </fieldset>
          ))}
          {edit && <button className="btn" onClick={() => set((p) => { p.data.parts.push({ title: `${['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII'][p.data.parts.length] || p.data.parts.length + 1}- Nouvelle partie`, exercises: [blankEx(1)] }) })}>+ Partie</button>}
        </div>
        <div className="designer-pane stack">
          <div className="v13-tabs">{[['sujet', 'Sujet'], ['corrige', 'Corrigé'], ['bareme', 'Barème']].map(([k, l]) => <button key={k} className={`btn btn-sm ${mode === k ? 'btn-primary' : ''}`} onClick={() => setMode(k)}>{l}</button>)}</div>
          <div className="a4-stack" style={{ background: '#d1d5db', borderRadius: 12, padding: '1rem', overflow: 'auto' }}>
            <FitA4><ExamPaperView paper={paper} template={data.template} mode={mode} /></FitA4>
          </div>
        </div>
      </div>
      {del && <ConfirmDialog danger title="Supprimer cet examen ?" typeToConfirm="SUPPRIMER" confirmLabel="Supprimer"
        message="Le contenu reste récupérable par un administrateur dans l’historique des versions." onCancel={() => setDel(false)}
        onConfirm={async () => { await api.del(`/api/admin/exam-papers/${id}`, { confirm: 'SUPPRIMER' }); onBack() }} />}
    </div>
  )
}

function Mover({ list, pi, ei, i, n, set }) {
  const arr = (p) => (list === 'parts' ? p.data.parts : list === 'exercises' ? p.data.parts[pi].exercises : p.data.parts[pi].exercises[ei].questions)
  const move = (dir) => set((p) => { const a = arr(p); const j = i + dir; if (j < 0 || j >= a.length) return; [a[i], a[j]] = [a[j], a[i]] })
  return (
    <span className="row" style={{ gap: '.15rem' }}>
      <button type="button" className="btn btn-sm btn-ghost" disabled={i === 0} onClick={() => move(-1)} aria-label="Monter">↑</button>
      <button type="button" className="btn btn-sm btn-ghost" disabled={i === n - 1} onClick={() => move(1)} aria-label="Descendre">↓</button>
      <button type="button" className="btn btn-sm btn-ghost" onClick={() => set((p) => { arr(p).splice(i, 1) })} aria-label="Supprimer">✕</button>
    </span>
  )
}
