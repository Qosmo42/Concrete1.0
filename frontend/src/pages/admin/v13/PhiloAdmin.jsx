// v13: administration de la philosophie — méthodologies, fiches philosophes (positions sourcées),
// dictionnaire des concepts, grilles de correction, textes et citations avec leur source, consignes IA.
// Rien n'est « vérifié » tant qu'un professeur n'a pas coché « relu ».
import { useEffect, useState } from 'react'
import { api } from '../../../lib/api'
import { useAuth } from '../../../lib/auth'
import { useFetch } from '../../../lib/useFetch'
import ConfirmDialog from '../../../components/ConfirmDialog'
import { ErrorState, Loading } from '../../../components/States'

const TABS = [['methods', 'Méthodologies'], ['philosophers', 'Philosophes'], ['concepts', 'Concepts'], ['rubrics', 'Grilles de correction'], ['texts', 'Textes & citations'], ['prompt', 'Consignes IA']]

export default function PhiloAdmin() {
  const { data, error, reload } = useFetch('/api/admin/philo/overview')
  const [tab, setTab] = useState('methods')
  const [msg, setMsg] = useState(null)
  const run = async (fn, ok = 'Enregistré.') => { setMsg(null); try { await fn(); setMsg({ ok: true, text: ok }); reload(); return true } catch (e) { setMsg({ text: e.message }); return false } }
  if (error) return <ErrorState error={error} onRetry={reload} />
  if (!data) return <Loading />
  const unreviewed = data.philosophers.filter((p) => !p.reviewed).length + data.concepts.filter((c) => !c.reviewed).length + data.methods.filter((m) => !m.reviewed).length
  return (
    <div className="stack">
      <header><h1 style={{ margin: 0 }}>Philosophie — administration</h1><p className="muted" style={{ margin: '.2rem 0 0' }}>{unreviewed} élément(s) de départ pas encore relus par un professeur. Les fiches de départ sont des résumés établis (pas des citations) : vérifiez-les et cochez « relu ».</p></header>
      <div className="v13-tabs">{TABS.map(([k, l]) => <button key={k} className={`btn btn-sm ${tab === k ? 'btn-primary' : ''}`} onClick={() => setTab(k)}>{l}</button>)}</div>
      {msg && <div className={`alert ${msg.ok ? 'alert-ok' : 'alert-error'}`}>{msg.text}</div>}
      <div className="philo" style={{ direction: 'ltr' }}>
        {tab === 'methods' && data.methods.map((m) => <MethodEditor key={m.id} m={m} run={run} />)}
        {tab === 'philosophers' && <Philosophers list={data.philosophers} run={run} />}
        {tab === 'concepts' && <Concepts list={data.concepts} run={run} />}
        {tab === 'rubrics' && <Rubrics list={data.rubrics} types={data.types} run={run} />}
        {tab === 'texts' && <Texts list={data.texts} philosophers={data.philosophers} run={run} />}
        {tab === 'prompt' && <PromptEditor prompt={data.prompt} run={run} />}
      </div>
    </div>
  )
}

const lines = (arr, fn) => arr.map(fn).join('\n')

function MethodEditor({ m, run }) {
  const [f, setF] = useState(() => ({ name_ar: m.name_ar, name_fr: m.name_fr, description_ar: m.description_ar, ai_instructions: m.ai_instructions, enabled: m.enabled, reviewed: m.reviewed,
    steps: lines(m.steps, (s) => `${s.title_ar}${s.guidance_ar ? ` | ${s.guidance_ar}` : ''}`), cues: m.cues.join('\n') }))
  const save = () => run(() => api.put(`/api/admin/philo/methods/${m.id}`, { ...f,
    steps: f.steps.split('\n').filter((l) => l.trim()).map((l) => { const [t, g = ''] = l.split('|'); return { title_ar: t.trim(), guidance_ar: g.trim() } }),
    cues: f.cues.split('\n').map((c) => c.trim()).filter(Boolean) }), 'Méthodologie enregistrée (version précédente conservée).')
  return (
    <details className="card" style={{ marginBottom: '.6rem' }}>
      <summary><strong dir="rtl">{m.name_ar}</strong> <span className="muted">· {m.name_fr}</span> {!m.reviewed && <span className="unverified">● non relue</span>}</summary>
      <div className="stack" style={{ marginTop: '.5rem' }}>
        <div className="row" style={{ gap: '.5rem', flexWrap: 'wrap' }}>
          <label className="field" style={{ flex: 1 }}>Nom (arabe)<input className="input" dir="rtl" value={f.name_ar} onChange={(e) => setF({ ...f, name_ar: e.target.value })} /></label>
          <label className="field" style={{ flex: 1 }}>Nom (français)<input className="input" value={f.name_fr} onChange={(e) => setF({ ...f, name_fr: e.target.value })} /></label>
        </div>
        <label className="field">Description<textarea className="textarea" dir="rtl" rows={2} value={f.description_ar} onChange={(e) => setF({ ...f, description_ar: e.target.value })} /></label>
        <label className="field">Étapes (une par ligne : « titre | consigne »)<textarea className="textarea" dir="rtl" rows={8} value={f.steps} onChange={(e) => setF({ ...f, steps: e.target.value })} /></label>
        <label className="field">Indices de détection (une expression par ligne)<textarea className="textarea" dir="rtl" rows={3} value={f.cues} onChange={(e) => setF({ ...f, cues: e.target.value })} /></label>
        <label className="field">Consignes supplémentaires pour l’IA<textarea className="textarea" dir="rtl" rows={3} value={f.ai_instructions} onChange={(e) => setF({ ...f, ai_instructions: e.target.value })} /></label>
        <label className="check-line"><input type="checkbox" checked={f.enabled} onChange={(e) => setF({ ...f, enabled: e.target.checked })} /> Active</label>
        <label className="check-line"><input type="checkbox" checked={f.reviewed} onChange={(e) => setF({ ...f, reviewed: e.target.checked })} /> Relue par un professeur</label>
        <button className="btn btn-primary btn-sm" onClick={save}>Enregistrer</button>
      </div>
    </details>
  )
}

const EMPTY_P = { name_ar: '', name_fr: '', era: '', bio_ar: '', bio_fr: '', positions: [], concepts: '', sources: '', exam_refs: '', published: true, reviewed: false }

function Philosophers({ list, run }) {
  const [sel, setSel] = useState(null)
  const [f, setF] = useState(null)
  const [del, setDel] = useState(false)
  useEffect(() => {
    if (sel === 'new') setF(structuredClone(EMPTY_P))
    else if (sel) { const p = list.find((x) => x.id === sel); setF({ ...p, concepts: p.concepts.join(', '), sources: p.sources.join('\n'), exam_refs: p.exam_refs.join('\n') }) }
  }, [sel, list])
  const save = async () => {
    const body = { ...f, sources: f.sources.split('\n').filter(Boolean), exam_refs: f.exam_refs.split('\n').filter(Boolean) }
    if (await run(() => (sel === 'new' ? api.post('/api/admin/philo/philosophers', body) : api.put(`/api/admin/philo/philosophers/${sel}`, body)))) setSel(null)
  }
  return (
    <div className="v13-two">
      <section className="card stack">
        <button className="btn btn-sm btn-primary" onClick={() => setSel('new')}>+ Philosophe</button>
        <ul className="v13-list">{list.map((p) => (
          <li key={p.id}><button className="pdf-hit" onClick={() => setSel(p.id)}><strong dir="rtl">{p.name_ar}</strong> <span className="muted">{p.name_fr}</span> {p.reviewed ? <span className="badge badge-green">relu</span> : <span className="unverified">● non relu</span>} {!p.published && <span className="badge">masqué</span>}</button></li>
        ))}</ul>
      </section>
      {f && (
        <section className="card stack">
          <div className="row" style={{ gap: '.5rem', flexWrap: 'wrap' }}>
            <label className="field" style={{ flex: 1 }}>Nom (arabe)<input className="input" dir="rtl" value={f.name_ar} onChange={(e) => setF({ ...f, name_ar: e.target.value })} /></label>
            <label className="field" style={{ flex: 1 }}>Nom (français)<input className="input" value={f.name_fr} onChange={(e) => setF({ ...f, name_fr: e.target.value })} /></label>
            <label className="field">Époque<input className="input" value={f.era} onChange={(e) => setF({ ...f, era: e.target.value })} /></label>
          </div>
          <label className="field">Biographie (arabe)<textarea className="textarea" dir="rtl" rows={2} value={f.bio_ar} onChange={(e) => setF({ ...f, bio_ar: e.target.value })} /></label>
          <strong>Positions (résumées, pas de fausse citation)</strong>
          {f.positions.map((p, i) => (
            <div key={i} className="designer-block">
              <div className="row" style={{ gap: '.4rem' }}>
                <input className="input" dir="rtl" placeholder="المفهوم" value={p.concept} onChange={(e) => { const n = [...f.positions]; n[i] = { ...p, concept: e.target.value }; setF({ ...f, positions: n }) }} />
                <input className="input" dir="rtl" placeholder="المجزوءة" value={p.module_ar} onChange={(e) => { const n = [...f.positions]; n[i] = { ...p, module_ar: e.target.value }; setF({ ...f, positions: n }) }} />
                <button className="btn btn-sm btn-ghost" onClick={() => setF({ ...f, positions: f.positions.filter((_, j) => j !== i) })} aria-label="Retirer">✕</button>
              </div>
              <textarea className="textarea" dir="rtl" rows={2} placeholder="الموقف" value={p.position_ar} onChange={(e) => { const n = [...f.positions]; n[i] = { ...p, position_ar: e.target.value }; setF({ ...f, positions: n }) }} />
              <input className="input" placeholder="Position (français, facultatif)" value={p.position_fr || ''} onChange={(e) => { const n = [...f.positions]; n[i] = { ...p, position_fr: e.target.value }; setF({ ...f, positions: n }) }} />
            </div>
          ))}
          <button className="btn btn-sm" onClick={() => setF({ ...f, positions: [...f.positions, { concept: '', module_ar: '', position_ar: '', position_fr: '' }] })}>+ Position</button>
          <label className="field">Concepts clés (virgules)<input className="input" dir="rtl" value={f.concepts} onChange={(e) => setF({ ...f, concepts: e.target.value })} /></label>
          <label className="field">Œuvres / sources (une par ligne)<textarea className="textarea" rows={2} value={f.sources} onChange={(e) => setF({ ...f, sources: e.target.value })} /></label>
          <label className="field">Apparitions dans des examens (une par ligne)<textarea className="textarea" rows={2} value={f.exam_refs} onChange={(e) => setF({ ...f, exam_refs: e.target.value })} /></label>
          <label className="check-line"><input type="checkbox" checked={f.published} onChange={(e) => setF({ ...f, published: e.target.checked })} /> Visible par les élèves</label>
          <label className="check-line"><input type="checkbox" checked={f.reviewed} onChange={(e) => setF({ ...f, reviewed: e.target.checked })} /> Relu et validé par un professeur</label>
          <div className="v13-row-actions">
            <button className="btn btn-primary btn-sm" onClick={save}>Enregistrer</button>
            {sel !== 'new' && <button className="btn btn-sm btn-ghost" style={{ color: 'var(--red)' }} onClick={() => setDel(true)}>Supprimer</button>}
          </div>
          {del && <ConfirmDialog danger title="Supprimer ce philosophe ?" message="Sa fiche sera supprimée (une version est conservée dans l’historique)." onCancel={() => setDel(false)}
            onConfirm={async () => { await run(() => api.del(`/api/admin/philo/philosophers/${sel}`), 'Supprimé.'); setDel(false); setSel(null) }} />}
        </section>
      )}
    </div>
  )
}

function Concepts({ list, run }) {
  const [edit, setEdit] = useState(null)
  const [q, setQ] = useState('')
  const shown = list.filter((c) => `${c.term_ar} ${c.term_fr} ${c.module_ar}`.toLowerCase().includes(q.toLowerCase()))
  const save = async () => {
    const body = { ...edit, related: edit.related_text ?? edit.related?.join(', ') }
    if (await run(() => (edit.id ? api.put(`/api/admin/philo/concepts/${edit.id}`, body) : api.post('/api/admin/philo/concepts', body)))) setEdit(null)
  }
  return (
    <div className="v13-two">
      <section className="card stack">
        <div className="row" style={{ gap: '.4rem' }}><input className="input" placeholder="Filtrer…" value={q} onChange={(e) => setQ(e.target.value)} /><button className="btn btn-sm btn-primary" onClick={() => setEdit({ term_ar: '', term_fr: '', module_ar: '', definition_ar: '', definition_fr: '', related: [], reviewed: false })}>+ Concept</button></div>
        <ul className="v13-list">{shown.map((c) => <li key={c.id}><button className="pdf-hit" onClick={() => setEdit(c)}><strong dir="rtl">{c.term_ar}</strong> <span className="muted">{c.term_fr} · {c.module_ar}</span> {!c.reviewed && <span className="unverified">●</span>}</button></li>)}</ul>
      </section>
      {edit && (
        <section className="card stack">
          <div className="row" style={{ gap: '.4rem', flexWrap: 'wrap' }}>
            <label className="field">Terme (arabe)<input className="input" dir="rtl" value={edit.term_ar} onChange={(e) => setEdit({ ...edit, term_ar: e.target.value })} /></label>
            <label className="field">Terme (français)<input className="input" value={edit.term_fr} onChange={(e) => setEdit({ ...edit, term_fr: e.target.value })} /></label>
            <label className="field">Module<input className="input" dir="rtl" value={edit.module_ar} onChange={(e) => setEdit({ ...edit, module_ar: e.target.value })} /></label>
          </div>
          <label className="field">Définition (arabe)<textarea className="textarea" dir="rtl" rows={3} value={edit.definition_ar} onChange={(e) => setEdit({ ...edit, definition_ar: e.target.value })} /></label>
          <label className="field">Définition (français)<textarea className="textarea" rows={2} value={edit.definition_fr} onChange={(e) => setEdit({ ...edit, definition_fr: e.target.value })} /></label>
          <label className="field">Concepts liés (virgules)<input className="input" dir="rtl" value={edit.related_text ?? edit.related.join(', ')} onChange={(e) => setEdit({ ...edit, related_text: e.target.value })} /></label>
          <label className="check-line"><input type="checkbox" checked={edit.reviewed} onChange={(e) => setEdit({ ...edit, reviewed: e.target.checked })} /> Relu</label>
          <div className="v13-row-actions">
            <button className="btn btn-primary btn-sm" onClick={save}>Enregistrer</button>
            {edit.id && <button className="btn btn-sm btn-ghost" style={{ color: 'var(--red)' }} onClick={() => run(() => api.del(`/api/admin/philo/concepts/${edit.id}`), 'Supprimé.').then(() => setEdit(null))}>Supprimer</button>}
          </div>
        </section>
      )}
    </div>
  )
}

function Rubrics({ list, types, run }) {
  const [edit, setEdit] = useState(null)
  const total = edit ? edit.criteria.reduce((s, c) => s + Number(c.points || 0), 0) : 0
  const save = async () => { if (await run(() => (edit.id ? api.put(`/api/admin/philo/rubrics/${edit.id}`, edit) : api.post('/api/admin/philo/rubrics', edit)))) setEdit(null) }
  return (
    <div className="v13-two">
      <section className="card stack">
        <button className="btn btn-sm btn-primary" onClick={() => setEdit({ name: '', question_types: [], criteria: [{ key: 'c1', label_ar: '', label_fr: '', points: 4, guidance_ar: '' }], is_default: false, reviewed: false, note: '' })}>+ Grille</button>
        <ul className="v13-list">{list.map((r) => <li key={r.id}><button className="pdf-hit" onClick={() => setEdit(structuredClone(r))}><strong>{r.name}</strong> <span className="muted">/{r.total}</span> {r.is_default && <span className="badge">par défaut</span>} {!r.reviewed && <span className="unverified">● non relue</span>}</button></li>)}</ul>
        <p className="muted" style={{ fontSize: '.8rem', margin: 0 }}>La note proposée par l’IA n’est jamais une note officielle ; vérifiez la grille par rapport au cadre de référence en vigueur.</p>
      </section>
      {edit && (
        <section className="card stack">
          <label className="field">Nom<input className="input" value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} /></label>
          <div className="v13-tabs">{Object.entries(types).map(([k, [ar]]) => { const on = edit.question_types.includes(k); return <button key={k} className={`btn btn-sm ${on ? 'btn-primary' : 'btn-ghost'}`} onClick={() => setEdit({ ...edit, question_types: on ? edit.question_types.filter((x) => x !== k) : [...edit.question_types, k] })}>{ar}</button> })}</div>
          <span className="muted" style={{ fontSize: '.8rem' }}>Aucun type sélectionné = tous les types.</span>
          {edit.criteria.map((c, i) => (
            <div key={i} className="designer-block">
              <div className="row" style={{ gap: '.4rem' }}>
                <input className="input" dir="rtl" placeholder="المعيار" value={c.label_ar} onChange={(e) => { const n = [...edit.criteria]; n[i] = { ...c, label_ar: e.target.value }; setEdit({ ...edit, criteria: n }) }} />
                <input className="input" placeholder="Critère (FR)" value={c.label_fr} onChange={(e) => { const n = [...edit.criteria]; n[i] = { ...c, label_fr: e.target.value }; setEdit({ ...edit, criteria: n }) }} />
                <input className="input" type="number" step={0.25} style={{ width: '5rem' }} value={c.points} onChange={(e) => { const n = [...edit.criteria]; n[i] = { ...c, points: Number(e.target.value) }; setEdit({ ...edit, criteria: n }) }} aria-label="Points" />
                <button className="btn btn-sm btn-ghost" onClick={() => setEdit({ ...edit, criteria: edit.criteria.filter((_, j) => j !== i) })} aria-label="Retirer">✕</button>
              </div>
              <input className="input" dir="rtl" placeholder="توجيه للتصحيح" value={c.guidance_ar || ''} onChange={(e) => { const n = [...edit.criteria]; n[i] = { ...c, guidance_ar: e.target.value }; setEdit({ ...edit, criteria: n }) }} />
            </div>
          ))}
          <div className="row" style={{ justifyContent: 'space-between' }}><button className="btn btn-sm" onClick={() => setEdit({ ...edit, criteria: [...edit.criteria, { key: `c${edit.criteria.length + 1}`, label_ar: '', label_fr: '', points: 2, guidance_ar: '' }] })}>+ Critère</button><strong>Total : {total}</strong></div>
          <label className="field">Note<textarea className="textarea" rows={2} value={edit.note} onChange={(e) => setEdit({ ...edit, note: e.target.value })} /></label>
          <label className="check-line"><input type="checkbox" checked={edit.is_default} onChange={(e) => setEdit({ ...edit, is_default: e.target.checked })} /> Grille par défaut</label>
          <label className="check-line"><input type="checkbox" checked={edit.reviewed} onChange={(e) => setEdit({ ...edit, reviewed: e.target.checked })} /> Relue par un professeur</label>
          <div className="v13-row-actions">
            <button className="btn btn-primary btn-sm" onClick={save}>Enregistrer</button>
            {edit.id && <button className="btn btn-sm btn-ghost" style={{ color: 'var(--red)' }} onClick={() => run(() => api.del(`/api/admin/philo/rubrics/${edit.id}`), 'Supprimée.').then(() => setEdit(null))}>Supprimer</button>}
          </div>
        </section>
      )}
    </div>
  )
}

function Texts({ list, philosophers, run }) {
  const [edit, setEdit] = useState(null)
  const save = async () => { if (await run(() => (edit.id ? api.put(`/api/admin/philo/texts/${edit.id}`, edit) : api.post('/api/admin/philo/texts', edit)))) setEdit(null) }
  return (
    <div className="v13-two">
      <section className="card stack">
        <button className="btn btn-sm btn-primary" onClick={() => setEdit({ kind: 'text', content: '', source: '', author_id: '', concept: '', thesis_ar: '', question_ar: '', published: true })}>+ Texte ou citation</button>
        {list.length === 0 ? <p className="muted">Aucun texte. Ajoutez des textes d’examens ou de manuels avec leur source exacte : ils alimentent les exercices « تحديد الأطروحة » et la simulation.</p> :
          <ul className="v13-list">{list.map((t) => <li key={t.id}><button className="pdf-hit" onClick={() => setEdit({ ...t, author_id: t.author_id || '' })}><span className="badge">{t.kind === 'quote' ? 'قولة' : 'نص'}</span> <span dir="rtl">{t.content.slice(0, 70)}…</span> <span className="muted">{t.author}</span></button></li>)}</ul>}
      </section>
      {edit && (
        <section className="card stack">
          <div className="row" style={{ gap: '.4rem', flexWrap: 'wrap' }}>
            <label className="field">Type<select className="select" value={edit.kind} onChange={(e) => setEdit({ ...edit, kind: e.target.value })}><option value="text">Texte</option><option value="quote">Citation (قولة)</option></select></label>
            <label className="field">Auteur<select className="select" value={edit.author_id} onChange={(e) => setEdit({ ...edit, author_id: e.target.value })}><option value="">—</option>{philosophers.map((p) => <option key={p.id} value={p.id}>{p.name_ar}</option>)}</select></label>
            <label className="field">Concept<input className="input" dir="rtl" value={edit.concept} onChange={(e) => setEdit({ ...edit, concept: e.target.value })} /></label>
          </div>
          <label className="field">Contenu<textarea className="textarea" dir="rtl" rows={7} value={edit.content} onChange={(e) => setEdit({ ...edit, content: e.target.value })} /></label>
          <label className="field">Source exacte (ouvrage, page, ou examen national + année) {edit.kind === 'quote' && '— obligatoire'}<input className="input" value={edit.source} onChange={(e) => setEdit({ ...edit, source: e.target.value })} /></label>
          <label className="field">Consigne<input className="input" dir="rtl" value={edit.question_ar} onChange={(e) => setEdit({ ...edit, question_ar: e.target.value })} placeholder="حلل النص وناقشه" /></label>
          <label className="field">Thèse attendue (référence du professeur)<textarea className="textarea" dir="rtl" rows={2} value={edit.thesis_ar} onChange={(e) => setEdit({ ...edit, thesis_ar: e.target.value })} /></label>
          <label className="check-line"><input type="checkbox" checked={edit.published} onChange={(e) => setEdit({ ...edit, published: e.target.checked })} /> Visible par les élèves</label>
          <div className="v13-row-actions">
            <button className="btn btn-primary btn-sm" onClick={save}>Enregistrer</button>
            {edit.id && <button className="btn btn-sm btn-ghost" style={{ color: 'var(--red)' }} onClick={() => run(() => api.del(`/api/admin/philo/texts/${edit.id}`), 'Supprimé.').then(() => setEdit(null))}>Supprimer</button>}
          </div>
        </section>
      )}
    </div>
  )
}

function PromptEditor({ prompt, run }) {
  const { can } = useAuth()
  const [text, setText] = useState(prompt.text)
  return (
    <section className="card stack">
      <strong>{prompt.title}</strong>
      <p className="muted" style={{ margin: 0, fontSize: '.85rem' }}>Ces règles sont ajoutées à chaque requête du tuteur de philosophie (pas d’invention de citation, attribution exacte, distinction position de l’auteur / interprétation, signalement de l’incertitude).</p>
      <textarea className="textarea" dir="rtl" rows={12} value={text} onChange={(e) => setText(e.target.value)} readOnly={!can('ai.configure')} />
      {can('ai.configure') ? <div className="v13-row-actions">
        <button className="btn btn-primary btn-sm" onClick={() => run(() => api.put('/api/admin/ai/prompts/philo_system', { text }))}>Enregistrer</button>
        {prompt.customized && <button className="btn btn-sm btn-ghost" onClick={() => run(() => api.put('/api/admin/ai/prompts/philo_system', { text: '' }), 'Texte d’origine rétabli.')}>Réinitialiser</button>}
      </div> : <p className="muted">Modification réservée aux comptes qui gèrent l’IA.</p>}
    </section>
  )
}
