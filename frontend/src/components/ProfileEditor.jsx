// Customise my profile with a live preview. The server validates every value against its catalogue.
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../lib/api'
import { useAuth } from '../lib/auth'
import ProfileCard, { THEME_COLORS } from './ProfileCard'

// A premium item (Ilmova Points reward) can be chosen only once owned; the server checks it again.
const locked = (it) => it.cost > 0 && !it.owned
const optLabel = (it) => (locked(it) ? `🔒 ${it.label} · ${it.cost} pts` : it.cost ? `⭐ ${it.label}` : it.label)

const SECTION_LABELS = { about: 'À propos', stats: 'Statistiques', badges: 'Badges', subjects: 'Chapitres favoris', classes: 'Classes' }
const STAT_LABELS = { streak: 'Série', lessons: 'Leçons', exercises: 'Exercices', quizzes: 'QCM', average: 'Moyenne', hours: 'Heures', badges: 'Badges', points: 'Points et niveau' }
const VIS = { public: 'Tous les membres', classmates: 'Mes camarades et professeurs', private: 'Seulement moi et les professeurs' }

export default function ProfileEditor() {
  const { refresh } = useAuth()
  const [profile, setProfile] = useState(null)
  const [cat, setCat] = useState(null)
  const [draft, setDraft] = useState(null)
  const [msg, setMsg] = useState(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    Promise.all([api.get('/api/profile/me'), api.get('/api/profile/catalog')]).then(([p, c]) => {
      setProfile(p.profile); setCat(c); setDraft({ ...p.profile.customization, bio: p.profile.bio, visibility: p.profile.visibility })
    }).catch((e) => setMsg({ type: 'error', text: e.message }))
  }, [])
  if (!profile || !cat || !draft) return msg ? <div className="alert alert-error">{msg.text}</div> : <span className="spinner" />
  const set = (k, v) => setDraft({ ...draft, [k]: v })
  const preview = { ...profile, bio: draft.bio, customization: draft }
  const move = (i, d) => { const s = [...draft.sections]; [s[i], s[i + d]] = [s[i + d], s[i]]; set('sections', s) }
  const toggle = (k) => set('hidden_stats', draft.hidden_stats.includes(k) ? draft.hidden_stats.filter((x) => x !== k) : [...draft.hidden_stats, k])
  const save = async () => {
    setBusy(true); setMsg(null)
    try { const r = await api.patch('/api/profile/customization', draft); setProfile(r.profile); setMsg({ type: 'ok', text: 'Profil enregistré.' }) }
    catch (e) { setMsg({ type: 'error', text: e.message }) } finally { setBusy(false) }
  }
  const upload = async (kind, file) => {
    if (!file) return
    const fd = new FormData(); fd.append('file', file)
    try { const r = await api.upload(`/api/profile/${kind}`, fd); setProfile(r.profile); refresh() } catch (e) { setMsg({ type: 'error', text: e.message }) }
  }
  const remove = async (kind) => { const r = await api.del(`/api/profile/${kind}`); setProfile(r.profile); refresh() }

  return (
    <div className="pf-editor">
      <div className="pf-editor-form card stack">
        <h2 className="section-title" style={{ margin: 0 }}>🎨 Personnaliser mon profil</h2>
        <div className="row" style={{ flexWrap: 'wrap' }}>
          <label className="btn btn-sm">📷 Photo<input type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(e) => upload('photo', e.target.files[0])} /></label>
          {profile.photo_url && <button className="btn btn-sm btn-ghost" onClick={() => remove('photo')}>Retirer la photo</button>}
          <label className="btn btn-sm">🖼 Couverture<input type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(e) => upload('cover', e.target.files[0])} /></label>
          {profile.cover_url && <button className="btn btn-sm btn-ghost" onClick={() => remove('cover')}>Retirer la couverture</button>}
        </div>
        <label className="field">Bio (400 caractères)<textarea className="textarea" rows={3} maxLength={400} value={draft.bio || ''} onChange={(e) => set('bio', e.target.value)} /></label>
        <fieldset className="pf-fieldset"><legend>Thème</legend>
          <div className="pf-swatches">{cat.themes.map((th) => (
            <button key={th.id} type="button" className={`pf-swatch ${draft.theme === th.id ? 'is-on' : ''} ${locked(th) ? 'is-locked' : ''}`} aria-pressed={draft.theme === th.id}
              disabled={locked(th)} style={{ background: `linear-gradient(135deg, ${(THEME_COLORS[th.id] || th.colors).join(', ')})` }}
              onClick={() => set('theme', th.id)} title={locked(th) ? `${th.label} : ${th.cost} points dans la boutique` : th.label}>
              <span>{locked(th) ? `🔒 ${th.cost}` : th.cost ? `⭐ ${th.label}` : th.label}</span></button>
          ))}</div>
          {cat.balance !== null && cat.balance !== undefined && (
            <p className="faint" style={{ margin: '.4rem 0 0', fontSize: '.85rem' }}>🔒 = récompense Ilmova Points. Solde : <strong>{cat.balance}</strong> points · <Link to="/app/points#boutique">Ouvrir la boutique</Link></p>
          )}
        </fieldset>
        <div className="form-grid">
          <label className="field">Couleur d’accent<input type="color" className="input pf-color" value={draft.accent} onChange={(e) => set('accent', e.target.value)} /></label>
          <label className="field">Cadre de la photo<select className="select" value={draft.frame} onChange={(e) => set('frame', e.target.value)}>{cat.frames.map((f) => <option key={f.id} value={f.id} disabled={locked(f)}>{optLabel(f)}</option>)}</select></label>
          <label className="field">Animation de fond<select className="select" value={draft.background} onChange={(e) => set('background', e.target.value)}>{cat.backgrounds.map((f) => <option key={f.id} value={f.id} disabled={locked(f)}>{optLabel(f)}</option>)}</select></label>
          <label className="field">Décoration à côté du nom<select className="select" value={draft.decoration || 'none'} onChange={(e) => set('decoration', e.target.value)}>{(cat.decorations || []).map((f) => <option key={f.id} value={f.id} disabled={locked(f)}>{optLabel(f)}</option>)}</select></label>
          <label className="field">Affichage des badges<select className="select" value={draft.badge_layout} onChange={(e) => set('badge_layout', e.target.value)}>
            <option value="grid">Grille</option><option value="row">Ligne</option><option value="showcase">Vitrine</option></select></label>
          <label className="field">Qui peut voir mon profil<select className="select" value={draft.visibility} onChange={(e) => set('visibility', e.target.value)}>{cat.visibility.map((v) => <option key={v} value={v}>{VIS[v]}</option>)}</select></label>
        </div>
        <fieldset className="pf-fieldset"><legend>Ordre des sections</legend>
          <ol className="pf-order">{draft.sections.map((s, i) => (
            <li key={s}><span>{SECTION_LABELS[s]}</span>
              <button type="button" className="btn btn-sm btn-ghost" disabled={i === 0} onClick={() => move(i, -1)} aria-label="Monter">↑</button>
              <button type="button" className="btn btn-sm btn-ghost" disabled={i === draft.sections.length - 1} onClick={() => move(i, 1)} aria-label="Descendre">↓</button></li>
          ))}</ol>
        </fieldset>
        <fieldset className="pf-fieldset"><legend>Statistiques masquées aux autres</legend>
          <div className="row" style={{ flexWrap: 'wrap' }}>{cat.stats.map((k) => (
            <label key={k} className="row" style={{ gap: '0.3rem' }}><input type="checkbox" checked={draft.hidden_stats.includes(k)} onChange={() => toggle(k)} />{STAT_LABELS[k]}</label>
          ))}</div>
        </fieldset>
        {msg && <div className={`alert alert-${msg.type}`} role="status">{msg.text}</div>}
        <div className="row"><button className="btn btn-primary" disabled={busy} onClick={save}>Enregistrer</button>
          <Link className="btn btn-ghost" to={`/app/u/${profile.username}`}>Voir ma page publique</Link></div>
      </div>
      <div className="pf-editor-preview"><ProfileCard profile={preview} /></div>
    </div>
  )
}
