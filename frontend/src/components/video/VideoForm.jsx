// Add or edit a lesson video: YouTube / Vimeo link, or an uploaded file (with optional lighter
// version, thumbnail and subtitles). Teachers' videos go to an admin for review before students see them.
import { useEffect, useRef, useState } from 'react'
import { api } from '../../lib/api'
import { useSubjects } from '../../lib/subjects'
import './video.css'

const toSec = (v) => {
  const s = String(v || '').trim()
  if (!s) return ''
  const parts = s.split(':').map(Number)
  if (parts.some((n) => !Number.isFinite(n))) return null
  return parts.reduce((a, n) => a * 60 + n, 0)
}
const toLabel = (s) => (s ? `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}` : '')

function upload(url, form, onPct) {
  return new Promise((resolve, reject) => {
    const x = new XMLHttpRequest()
    x.open('POST', url); x.withCredentials = true; x.setRequestHeader('X-SVT-Request', '1')
    x.upload.onprogress = (e) => e.lengthComputable && onPct(Math.round((e.loaded / e.total) * 100))
    x.onload = () => {
      let d = {}
      try { d = JSON.parse(x.responseText) } catch { /* not JSON */ }
      if (x.status >= 200 && x.status < 300) resolve(d)
      else reject(new Error(d.error || (x.status === 413 ? 'Fichier trop volumineux.' : `Envoi refusé (${x.status}).`)))
    }
    x.onerror = () => reject(new Error('Connexion interrompue pendant l’envoi.'))
    x.send(form)
  })
}

export default function VideoForm({ video, lessonId, subject = '', onSaved, onCancel }) {
  const editing = Boolean(video)
  const { subjects, branches, current } = useSubjects()
  const [meta, setMeta] = useState(null)
  const [f, setF] = useState(() => ({
    kind: video?.provider === 'file' ? 'file' : 'link',
    link: !video || video.provider === 'file' ? '' : video.provider === 'youtube' ? `https://www.youtube.com/watch?v=${video.external_id}` : `https://vimeo.com/${video.external_id}`,
    title: video?.title || '', description: video?.description || '', lesson_id: video?.lesson_id || lessonId || '',
    source_id: video?.source_id || '', author: video?.author || '', source_url: video?.provider === 'file' ? video?.source_url || '' : '',
    license: video?.license || '', allow_download: video?.allow_download ?? true, duration: toLabel(video?.duration),
    language: video?.language || 'fr', level: video?.level || '2BAC', position: video?.position || 0,
    subject: video?.subject || subject || current || 'svt', difficulty: String(video?.difficulty || 2), branches: video?.branches || [],
  }))
  const toggleBranch = (slug) => setF((x) => ({ ...x, branches: x.branches.includes(slug) ? x.branches.filter((b) => b !== slug) : [...x.branches, slug] }))
  const [file, setFile] = useState(null)
  const [sd, setSd] = useState(null)
  const [thumb, setThumb] = useState(null)
  const [subs, setSubs] = useState(null)
  const [subLang, setSubLang] = useState('fr')
  const [pct, setPct] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const probe = useRef(null)
  useEffect(() => { api.get('/api/videos/meta').then(setMeta).catch((e) => setError(e.message)) }, [])

  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }))
  const isLink = f.kind === 'link'
  const licenses = (meta?.licenses || []).filter((l) => (isLink ? !['own'].includes(l.id) : !['youtube', 'vimeo'].includes(l.id)))
  const lic = meta?.licenses.find((l) => l.id === f.license)
  const pickFile = (fl) => {
    setFile(fl)
    if (!fl) return
    if (!f.title) setF((x) => ({ ...x, title: fl.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ') }))
    const url = URL.createObjectURL(fl)                // read the duration locally, nothing is sent
    const v = document.createElement('video'); v.preload = 'metadata'; probe.current = v
    v.onloadedmetadata = () => { if (Number.isFinite(v.duration)) setF((x) => ({ ...x, duration: toLabel(v.duration) })); URL.revokeObjectURL(url) }
    v.onerror = () => URL.revokeObjectURL(url)
    v.src = url
  }
  const pickSource = (e) => {
    const id = e.target.value
    const src = meta?.sources.find((s) => String(s.id) === id)
    setF((x) => ({ ...x, source_id: id, author: x.author || src?.name || '', license: x.license || src?.default_license || '' }))
  }

  const submit = async (e, status = 'publish') => {
    e?.preventDefault()
    setError(null)
    const duration = toSec(f.duration)
    if (duration === null) { setError('Durée : écrivez par exemple 12:30.'); return }
    if (!isLink && !editing && !file) { setError('Choisissez le fichier vidéo (MP4 ou WebM).'); return }
    const body = {
      title: f.title, description: f.description, lesson_id: f.lesson_id || null, source_id: f.source_id || null, author: f.author,
      source_url: isLink ? undefined : f.source_url, license: f.license || (isLink ? (f.link.includes('vimeo') ? 'vimeo' : 'youtube') : 'own'),
      allow_download: !isLink && f.allow_download, duration: duration || undefined, language: f.language, level: f.level, position: Number(f.position) || 0,
      subject: f.subject, difficulty: Number(f.difficulty), branches: f.branches,
    }
    if (isLink) { body.link = f.link; if (!editing) body.status = status } else body.provider = 'file'
    setBusy(true)
    try {
      let v = editing ? (await api.patch(`/api/videos/${video.id}`, body)).video : (await api.post('/api/videos', body)).video
      if (file) {
        const fd = new FormData(); fd.append('file', file); if (duration) fd.append('duration', String(duration))
        setPct(0); v = (await upload(`/api/videos/${v.id}/file`, fd, setPct)).video
      }
      if (sd) { const fd = new FormData(); fd.append('file', sd); setPct(0); v = (await upload(`/api/videos/${v.id}/file?quality=sd`, fd, setPct)).video }
      if (thumb) { const fd = new FormData(); fd.append('file', thumb); v = (await upload(`/api/videos/${v.id}/thumbnail`, fd, () => {})).video }
      if (subs) { const fd = new FormData(); fd.append('file', subs); fd.append('lang', subLang); v = (await upload(`/api/videos/${v.id}/subtitles`, fd, () => {})).video }
      const needsStatus = editing ? (status === 'draft' || ['draft', 'rejected'].includes(v.status)) : !isLink
      if (needsStatus) v = (await api.patch(`/api/videos/${v.id}`, { status })).video
      onSaved?.(v)
    } catch (err) { setError(err.message) } finally { setBusy(false); setPct(null) }
  }
  const removeSub = async (lang) => {
    try { const r = await api.del(`/api/videos/${video.id}/subtitles/${lang}`); onSaved?.(r.video, true) } catch (err) { setError(err.message) }
  }

  if (!meta) return <div className="card">{error ? <div className="alert alert-error">{error}</div> : <span className="spinner" />}</div>
  return (
    <form className="card stack" onSubmit={submit}>
      <strong>{editing ? 'Modifier la vidéo' : 'Ajouter une vidéo'}</strong>
      {!editing && (
        <div className="chip-row" role="radiogroup" aria-label="Type">
          <button type="button" role="radio" aria-checked={isLink} className={`chip ${isLink ? 'active' : ''}`} onClick={() => setF({ ...f, kind: 'link', license: '' })}>🔗 Lien YouTube / Vimeo</button>
          <button type="button" role="radio" aria-checked={!isLink} className={`chip ${!isLink ? 'active' : ''}`} onClick={() => setF({ ...f, kind: 'file', license: 'own' })}>⬆ Ma vidéo (fichier)</button>
        </div>)}
      {isLink
        ? <label className="field">Lien de la vidéo<input className="input" value={f.link} onChange={set('link')} placeholder="https://www.youtube.com/watch?v=…" required={!editing} inputMode="url" /></label>
        : <div className="vf-grid">
          <label className="field">Fichier vidéo (MP4 ou WebM){editing && video.has_file ? ' — remplacer' : ''}<input className="input" type="file" accept="video/mp4,video/webm,video/quicktime" onChange={(e) => pickFile(e.target.files[0])} /></label>
          <label className="field">Version légère (facultatif, pour les données mobiles)<input className="input" type="file" accept="video/mp4,video/webm" onChange={(e) => setSd(e.target.files[0])} /></label>
        </div>}
      {!isLink && <p className="faint" style={{ margin: 0 }}>N’envoyez que des vidéos dont vous êtes l’auteur ou que vous avez le droit de diffuser. Pas de vidéo téléchargée depuis YouTube.</p>}
      <label className="field">Titre<input className="input" value={f.title} maxLength={200} onChange={set('title')} required /></label>
      <label className="field">Description<textarea className="input" rows={3} maxLength={5000} value={f.description} onChange={set('description')} placeholder="Ce que la vidéo explique, à quel moment du cours la regarder…" /></label>
      <div className="vf-grid">
        <label className="field">Matière<select className="input" value={f.subject} onChange={set('subject')}>
          {subjects.map((s) => <option key={s.slug} value={s.slug}>{s.name}</option>)}</select></label>
        <label className="field">Difficulté<select className="input" value={f.difficulty} onChange={set('difficulty')}>
          <option value="1">Bases</option><option value="2">Niveau BAC</option><option value="3">Approfondi</option></select></label>
      </div>
      {branches.length > 0 && (
        <fieldset className="field vf-branches">
          <legend>Filières concernées (aucune = toutes)</legend>
          <div className="chip-row">
            {branches.filter((b) => b.subjects.includes(f.subject)).map((b) => (
              <button key={b.slug} type="button" aria-pressed={f.branches.includes(b.slug)} className={`chip ${f.branches.includes(b.slug) ? 'active' : ''}`} onClick={() => toggleBranch(b.slug)}>{b.name}</button>
            ))}
          </div>
        </fieldset>
      )}
      <p className="faint" style={{ margin: 0 }}>Si vous choisissez une leçon, la matière suit automatiquement celle de la leçon.</p>
      <div className="vf-grid">
        <label className="field">Leçon<select className="input" value={f.lesson_id} onChange={set('lesson_id')}>
          <option value="">— Aucune (vidéo générale) —</option>
          {meta.lessons.map((l) => <option key={l.id} value={l.id}>{l.chapter ? `${l.chapter} › ` : ''}{l.title}</option>)}</select></label>
        <label className="field">Source<select className="input" value={f.source_id} onChange={pickSource}>
          <option value="">— Autre / enseignant —</option>
          {meta.sources.map((s) => <option key={s.id} value={s.id}>{s.name}{s.trusted ? '' : ' (non vérifiée)'}</option>)}</select></label>
        <label className="field">Auteur affiché<input className="input" value={f.author} maxLength={160} onChange={set('author')} placeholder="Prof. … ou nom de la chaîne" /></label>
        <label className="field">Licence<select className="input" value={f.license} onChange={set('license')}>
          <option value="">{isLink ? 'Licence standard de la plateforme' : '— choisir —'}</option>
          {licenses.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}</select></label>
        <label className="field">Durée (min:s)<input className="input" value={f.duration} onChange={set('duration')} placeholder="12:30" /></label>
        <label className="field">Langue<select className="input" value={f.language} onChange={set('language')}>
          {meta.languages.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}</select></label>
        <label className="field">Niveau<input className="input" value={f.level} maxLength={40} onChange={set('level')} /></label>
        <label className="field">Ordre dans la leçon<input className="input" type="number" min={0} max={999} value={f.position} onChange={set('position')} /></label>
      </div>
      {!isLink && <label className="field">Lien vers l’original (facultatif)<input className="input" value={f.source_url} onChange={set('source_url')} placeholder="https://…" inputMode="url" /></label>}
      {!isLink && <label className="row"><input type="checkbox" checked={f.allow_download} onChange={set('allow_download')} disabled={lic && !lic.download} />
        Autoriser le téléchargement{lic && !lic.download ? ' (impossible avec cette licence)' : ''}</label>}
      <div className="vf-grid">
        <label className="field">Miniature (facultatif)<input className="input" type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => setThumb(e.target.files[0])} /></label>
        {!isLink && <label className="field">Sous-titres .vtt / .srt (facultatif)
          <span className="row"><select className="input" style={{ maxWidth: 130 }} value={subLang} onChange={(e) => setSubLang(e.target.value)}>
            {meta.languages.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}</select>
            <input className="input" type="file" accept=".vtt,.srt,text/vtt" onChange={(e) => setSubs(e.target.files[0])} /></span></label>}
      </div>
      {editing && video.subtitles?.length > 0 && <p className="faint" style={{ margin: 0 }}>Sous-titres : {video.subtitles.map((s) => <button key={s.lang} type="button" className="btn btn-ghost btn-sm" onClick={() => removeSub(s.lang)}>{s.label} ✕</button>)}</p>}
      {pct != null && <div className="vf-progress" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}><i style={{ width: `${pct}%` }} /></div>}
      {error && <div className="alert alert-error">{error}</div>}
      <div className="row">
        <button className="btn btn-primary" disabled={busy}>{busy ? <span className="spinner" /> : editing ? 'Enregistrer' : 'Envoyer'}</button>
        {!editing && <button type="button" className="btn" disabled={busy} onClick={(e) => submit(e, 'draft')}>Garder en brouillon</button>}
        {onCancel && <button type="button" className="btn btn-ghost" onClick={onCancel}>Annuler</button>}
      </div>
    </form>
  )
}
