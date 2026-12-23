// v9.2 — Import / export JSON + AI generator.
// Paste or upload JSON (or let the AI draft it), see EXACTLY what will be created, then import.
import { useRef, useState } from 'react'
import Icon from '../../components/Icon'
import { api } from '../../lib/api'
import { useAuth } from '../../lib/auth'
import { useFetch } from '../../lib/useFetch'

const TYPES = { chapter: 'Chapitre', lesson: 'Leçon', question: 'Question', exercise: 'Exercice', term: 'Terme' }
const PLURAL = { chapter: 'Chapitres', lesson: 'Leçons', question: 'Questions', exercise: 'Exercices', term: 'Termes' }
const ACTION = { create: ['pill-ok', 'à créer'], update: ['pill-info', 'à mettre à jour'], skip: ['pill-plain', 'ignoré'], error: ['pill-bad', 'erreur'] }

const SNIPPET = `{
  "format": "svt-ai",
  "chapters": [{
    "title": "Titre du chapitre",
    "domain": "biologie",
    "lessons": [{
      "title": "Titre de la leçon",
      "summary": "Résumé court…",
      "content": "### 1. Partie\\nTexte en **Markdown**…",
      "key_points": ["Idée 1", "Idée 2"],
      "questions": [{
        "prompt": "La réplication de l'ADN est :",
        "choices": ["conservative", "semi-conservative", "dispersive"],
        "answer": "B",
        "explanation": "…"
      }],
      "exercises": [{ "title": "…", "statement": "…", "correction": "…" }],
      "terms": [{ "term_fr": "Gène", "term_ar": "مورثة", "definition": "…" }]
    }]
  }],
  "lessons": [{ "chapter": "Titre d'un chapitre existant", "title": "…", "content": "…" }]
}`

function Preview({ result, filter, setFilter }) {
  const items = result.items.filter((i) => filter === 'all' || (filter === 'problems' ? i.action === 'error' || i.warnings.length : i.action === filter))
  return (
    <div className="stack" style={{ gap: '.8rem' }}>
      <div className="imp-summary">
        {Object.entries(result.summary).map(([type, s]) => (
          <div key={type} className="imp-sum">
            <strong>{PLURAL[type]}</strong>
            <div>
              {s.create > 0 && <span className="pill pill-ok">{s.create} à créer</span>}
              {s.update > 0 && <span className="pill pill-info">{s.update} mis à jour</span>}
              {s.skip > 0 && <span className="pill pill-plain">{s.skip} ignoré(s)</span>}
              {s.error > 0 && <span className="pill pill-bad">{s.error} erreur(s)</span>}
            </div>
          </div>
        ))}
      </div>
      <div className="seg" role="group" aria-label="Filtrer">
        {[['all', `Tout (${result.items.length})`], ['create', 'À créer'], ['update', 'Mises à jour'], ['problems', 'Erreurs & avertissements']].map(([k, l]) => (
          <button key={k} aria-pressed={filter === k} onClick={() => setFilter(k)}>{l}</button>
        ))}
      </div>
      <ul className="imp-items">
        {items.map((it, n) => {
          const [cls, label] = ACTION[it.action]
          return (
            <li key={`${it.path}-${n}`} className={it.action === 'error' ? 'is-error' : ''}>
              <span className="imp-type">{TYPES[it.type]}</span>
              <span className={`pill ${cls}`}>{label}</span>
              <div className="imp-main">
                <span dir="auto">{it.title || '—'}</span>
                {it.parent && <small>dans « {it.parent} »</small>}
                {it.errors.map((e) => <span key={e} className="imp-err">✗ {e}</span>)}
                {it.warnings.map((w) => <span key={w} className="imp-warn">⚠ {w}</span>)}
                <small><code>{it.path}</code></small>
              </div>
            </li>
          )
        })}
        {!items.length && <li className="faint">Rien dans ce filtre.</li>}
      </ul>
    </div>
  )
}

function ImportPanel({ text, setText }) {
  const { can } = useAuth()
  const [file, setFile] = useState(null)
  const [over, setOver] = useState(false)
  const [opts, setOpts] = useState({ on_duplicate: 'skip', publish: false, skip_invalid: false })
  const [result, setResult] = useState(null)
  const [filter, setFilter] = useState('all')
  const [busy, setBusy] = useState(null)
  const [msg, setMsg] = useState(null)
  const fileRef = useRef()

  const body = () => {
    // Always sent as a file: no size limit problem for big pasted JSON.
    const fd = new FormData()
    fd.append('file', file || new Blob([text], { type: 'application/json' }), file?.name || 'colle.json')
    Object.entries(opts).forEach(([k, v]) => fd.append(k, String(v)))
    return fd
  }
  const analyse = async () => {
    setBusy('preview'); setMsg(null); setResult(null)
    try { setResult(await api.upload('/api/admin/import/preview', body())); setFilter('all') } catch (e) { setMsg({ type: 'error', text: e.message }) } finally { setBusy(null) }
  }
  const doImport = async () => {
    setBusy('import'); setMsg(null)
    try {
      const r = await api.upload('/api/admin/import', body())
      setMsg({ type: 'ok', text: `Import terminé : ${r.written} élément(s) enregistré(s).${opts.publish ? ' Ils sont vérifiés et publiés.' : ' Ils sont en brouillon (non vérifiés) : relisez-les puis publiez-les dans « Programme & leçons ».'}` })
      setResult(null)
    } catch (e) { setMsg({ type: 'error', text: e.message }) } finally { setBusy(null) }
  }
  const pick = (f) => {
    if (!f) return
    setFile(f); setResult(null)
    if (f.size < 400_000) f.text().then(setText).catch(() => {})
  }
  const ready = file || text.trim()
  const writes = result?.writes || 0

  return (
    <div className="adm-grid-2">
      <section className="adm-card">
        <div className="adm-card-head"><h2><Icon name="code" size={18} /> Contenu à importer</h2>
          <a className="btn btn-sm btn-ghost" href="/api/admin/import/example"><Icon name="download" size={16} /> Fichier d’exemple</a></div>
        <div className="adm-card-body">
          <label className={`dropzone ${over ? 'is-over' : ''}`} onDragOver={(e) => { e.preventDefault(); setOver(true) }} onDragLeave={() => setOver(false)}
            onDrop={(e) => { e.preventDefault(); setOver(false); pick(e.dataTransfer.files[0]) }}>
            <Icon name="upload" size={26} />
            <strong>{file ? file.name : 'Déposez un fichier .json ici'}</strong>
            <span className="faint">{file ? `${Math.round(file.size / 1024)} Ko · cliquez pour en choisir un autre` : 'ou cliquez pour le choisir (15 Mo max.)'}</span>
            <input ref={fileRef} type="file" accept=".json,application/json" onChange={(e) => pick(e.target.files[0])} />
          </label>
          <label className="field">… ou collez le JSON
            <textarea className="textarea code-area" spellCheck={false} dir="ltr" value={text} placeholder={SNIPPET}
              onChange={(e) => { setText(e.target.value); setFile(null); setResult(null); if (fileRef.current) fileRef.current.value = '' }} />
          </label>
          <fieldset className="stack" style={{ border: 0, padding: 0, margin: 0, gap: '.5rem' }}>
            <legend className="faint" style={{ marginBottom: '.4rem' }}>Si un élément du même titre existe déjà</legend>
            <div className="radio-cards">
              {[['skip', 'Ignorer', 'Recommandé : rien n’est écrasé'], ['update', 'Mettre à jour', 'Remplace le texte (repasse en non vérifié)'], ['create', 'Créer un doublon', 'Garde les deux']].map(([v, l, h]) => (
                <label key={v} className="radio-card"><input type="radio" name="dup" checked={opts.on_duplicate === v} onChange={() => { setOpts({ ...opts, on_duplicate: v }); setResult(null) }} /><span>{l}<small>{h}</small></span></label>
              ))}
            </div>
          </fieldset>
          <label className="check-line"><input type="checkbox" checked={opts.publish} onChange={(e) => { setOpts({ ...opts, publish: e.target.checked }); setResult(null) }} />
            <span>Marquer comme vérifié et publier tout de suite<small className="faint" style={{ display: 'block' }}>Seulement si vous avez relu ce contenu : votre nom apparaîtra comme vérificateur.{!can('content.manage_all') && ' Les nouveaux chapitres restent réservés aux administrateurs.'}</small></span></label>
        </div>
        <div className="adm-card-foot">
          <button className="btn btn-primary" disabled={!ready || busy} onClick={analyse}>{busy === 'preview' ? <><span className="spinner" /> Analyse…</> : <><Icon name="search" size={16} /> Analyser (aperçu)</>}</button>
        </div>
      </section>

      <section className="adm-card">
        <div className="adm-card-head"><h2><Icon name="eye" size={18} /> Aperçu avant import</h2>
          {result && <span className={`pill ${result.error_count ? 'pill-bad' : 'pill-ok'}`}>{result.error_count ? `${result.error_count} erreur(s)` : 'Aucune erreur'}</span>}</div>
        <div className="adm-card-body">
          {msg && <div className={`alert alert-${msg.type}`} role="status">{msg.text}</div>}
          {!result && !msg && (
            <div className="stack faint" style={{ gap: '.5rem' }}>
              <p style={{ margin: 0 }}>Cliquez sur « Analyser » : rien n’est enregistré tant que vous n’avez pas confirmé l’import.</p>
              <ul style={{ margin: 0, paddingInlineStart: '1.1rem' }}>
                <li>« answer » accepte une lettre (<code>"B"</code>), plusieurs (<code>["A","C"]</code>), un indice (<code>1</code>) ou <code>true/false</code> pour un vrai/faux.</li>
                <li>Un chapitre existant est retrouvé par son titre (majuscules et accents ignorés).</li>
                <li>Questions, exercices et termes placés dans une leçon y sont rattachés automatiquement.</li>
              </ul>
            </div>
          )}
          {result && <Preview result={result} filter={filter} setFilter={setFilter} />}
        </div>
        {result && (
          <div className="adm-card-foot">
            {result.error_count > 0 && <label className="check-line" style={{ marginInlineEnd: 'auto' }}><input type="checkbox" checked={opts.skip_invalid} onChange={(e) => setOpts({ ...opts, skip_invalid: e.target.checked })} /><span>Importer quand même les éléments valides</span></label>}
            <button className="btn btn-primary" disabled={!writes || busy || (result.error_count > 0 && !opts.skip_invalid)} onClick={doImport}>
              {busy === 'import' ? <><span className="spinner" /> Import…</> : <><Icon name="check" size={16} /> Importer {writes} élément(s)</>}
            </button>
          </div>
        )}
      </section>
    </div>
  )
}

function GeneratorPanel({ onDraft }) {
  const chapters = useFetch('/api/admin/chapters')
  const docs = useFetch('/api/admin/documents')
  const [f, setF] = useState({ source: 'topic', topic: '', chapter: '', lesson_id: '', document_id: '', lessons: 1, questions: 5, exercises: 1, arabic: true })
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState(null)
  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value })
  const lessons = chapters.data ? chapters.data.chapters.flatMap((c) => c.lessons.map((l) => ({ ...l, chapter: c.title }))) : []
  const run = async (e) => {
    e.preventDefault(); setBusy(true); setErr(null)
    const body = { topic: f.topic, chapter: f.chapter, lessons: Number(f.lessons), questions: Number(f.questions), exercises: Number(f.exercises), arabic: f.arabic }
    if (f.source === 'lesson') { body.lesson_id = Number(f.lesson_id); body.lessons = 0 }
    if (f.source === 'document') body.document_id = Number(f.document_id)
    try {
      const r = await api.post('/api/admin/import/generate', body)
      onDraft(JSON.stringify(r.data, null, 2), r.model)
    } catch (e2) { setErr(e2.message) } finally { setBusy(false) }
  }
  return (
    <form className="adm-card" onSubmit={run}>
      <div className="adm-card-head"><h2><Icon name="sparkle" size={18} /> Générer avec l’IA</h2><span className="pill pill-warn">brouillon à relire</span></div>
      <div className="adm-card-body">
        <p className="faint" style={{ margin: 0 }}>L’IA (OpenRouter, Gemini ou votre autre fournisseur) rédige des leçons, QCM, exercices et termes au format d’import.
          Le résultat s’ouvre dans l’aperçu : vous le relisez et le corrigez avant d’importer. Il arrive toujours comme « non vérifié ».</p>
        <div className="seg" role="group" aria-label="Source">
          {[['topic', 'À partir d’un sujet'], ['lesson', 'QCM d’une leçon existante'], ['document', 'À partir d’un document']].map(([k, l]) => (
            <button type="button" key={k} aria-pressed={f.source === k} onClick={() => setF({ ...f, source: k })}>{l}</button>
          ))}
        </div>
        <div className="form-grid">
          {f.source === 'lesson' ? (
            <label className="field">Leçon *<select className="select" required value={f.lesson_id} onChange={set('lesson_id')}>
              <option value="">— Choisir —</option>{lessons.map((l) => <option key={l.id} value={l.id}>{l.chapter} · {l.title}</option>)}</select></label>
          ) : (
            <>
              {f.source === 'document' && <label className="field">Document *<select className="select" required value={f.document_id} onChange={set('document_id')}>
                <option value="">— Choisir —</option>{(docs.data?.documents || []).filter((d) => d.status === 'ready').map((d) => <option key={d.id} value={d.id}>{d.title}</option>)}</select></label>}
              <label className="field">Chapitre * (existant ou nouveau)
                <input className="input" required list="gen-chapters" value={f.chapter} onChange={set('chapter')} placeholder="Ex. : Information génétique" />
                <datalist id="gen-chapters">{(chapters.data?.chapters || []).map((c) => <option key={c.id} value={c.title} />)}</datalist>
              </label>
            </>
          )}
        </div>
        {f.source !== 'lesson' && <label className="field">Sujet et consignes{f.source === 'topic' && ' *'}
          <textarea className="textarea" rows={3} required={f.source === 'topic'} value={f.topic} onChange={set('topic')} placeholder="Ex. : Le brassage interchromosomique et intrachromosomique pendant la méiose, avec l’exemple de la drosophile." /></label>}
        <div className="form-grid">
          {f.source !== 'lesson' && <label className="field">Leçons<input className="input" type="number" min={1} max={4} value={f.lessons} onChange={set('lessons')} /></label>}
          <label className="field">Questions par leçon<input className="input" type="number" min={0} max={15} value={f.questions} onChange={set('questions')} /></label>
          <label className="field">Exercices par leçon<input className="input" type="number" min={0} max={3} value={f.exercises} onChange={set('exercises')} /></label>
        </div>
        <label className="check-line"><input type="checkbox" checked={f.arabic} onChange={set('arabic')} /><span>Ajouter l’arabe, la darija et des termes du dictionnaire</span></label>
        {err && <div className="alert alert-error">{err}</div>}
      </div>
      <div className="adm-card-foot">
        <button className="btn btn-primary" disabled={busy}>{busy ? <><span className="spinner" /> Rédaction en cours (jusqu’à 1 min)…</> : <><Icon name="sparkle" size={16} /> Générer le brouillon</>}</button>
      </div>
    </form>
  )
}

function ExportPanel() {
  const { data } = useFetch('/api/admin/chapters')
  const [sel, setSel] = useState([])
  const [inc, setInc] = useState({ lessons: true, questions: true, exercises: true, terms: true })
  const href = `/api/admin/export?include=${Object.keys(inc).filter((k) => inc[k]).join(',')}${sel.length ? `&chapters=${sel.join(',')}` : ''}`
  const toggle = (id) => setSel((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]))
  return (
    <section className="adm-card">
      <div className="adm-card-head"><h2><Icon name="download" size={18} /> Exporter en JSON</h2></div>
      <div className="adm-card-body">
        <p className="faint" style={{ margin: 0 }}>Sauvegarde, partage avec un collègue ou modification en masse : le fichier exporté se réimporte tel quel (même format).</p>
        <div className="row" style={{ gap: '1rem' }}>
          {Object.keys(inc).map((k) => <label key={k} className="check-line"><input type="checkbox" checked={inc[k]} onChange={(e) => setInc({ ...inc, [k]: e.target.checked })} /><span>{PLURAL[k.slice(0, -1)]}</span></label>)}
        </div>
        <div className="stack" style={{ gap: '.3rem', maxHeight: 300, overflowY: 'auto' }}>
          <span className="faint">Chapitres ({sel.length ? `${sel.length} sélectionné(s)` : 'tous'})</span>
          {(data?.chapters || []).map((c) => <label key={c.id} className="check-line"><input type="checkbox" checked={sel.includes(c.id)} onChange={() => toggle(c.id)} /><span>{c.title} <small className="faint">· {c.lessons.length} leçon(s)</small></span></label>)}
        </div>
      </div>
      <div className="adm-card-foot"><a className="btn btn-primary" href={href}><Icon name="download" size={16} /> Télécharger le JSON</a></div>
    </section>
  )
}

export default function ImportExport() {
  const [tab, setTab] = useState('import')
  const [text, setText] = useState('')
  const [note, setNote] = useState(null)
  return (
    <div className="adm-page">
      <header className="adm-head">
        <div>
          <h1>Import / export JSON</h1>
          <p>Ajoutez des dizaines de leçons, QCM, exercices et termes en une fois : collez du JSON, envoyez un fichier, ou laissez l’IA rédiger un brouillon.</p>
        </div>
        <div className="seg" role="tablist">
          {[['import', 'Importer'], ['ai', '✨ Générer avec l’IA'], ['export', 'Exporter']].map(([k, l]) => (
            <button key={k} role="tab" aria-selected={tab === k} aria-pressed={tab === k} onClick={() => setTab(k)}>{l}</button>
          ))}
        </div>
      </header>
      {note && tab === 'import' && <div className="alert alert-ok">{note}</div>}
      {tab === 'import' && <ImportPanel text={text} setText={setText} />}
      {tab === 'ai' && <GeneratorPanel onDraft={(json, model) => { setText(json); setNote(`Brouillon rédigé par ${model}. Relisez-le ci-dessous (vous pouvez le modifier), puis cliquez sur « Analyser ».`); setTab('import') }} />}
      {tab === 'export' && <ExportPanel />}
    </div>
  )
}
