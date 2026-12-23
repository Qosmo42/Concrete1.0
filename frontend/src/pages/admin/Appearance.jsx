// Administration → Apparence: change the site's name, texts, colours and switches, with a live
// preview of the real site in an iframe (draft settings are posted to it; nothing is saved
// until "Enregistrer").
import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from '../../lib/api'
import { SITE_DEFAULTS, useSite } from '../../lib/site'

const PAGES = [['/app', 'Tableau de bord'], ['/', 'Page d’accueil publique'], ['/app/cours', 'Cours'], ['/app/laboratoire', 'Laboratoire'], ['/app/atelier-scientifique', 'Atelier'], ['/connexion', 'Connexion']]
const PRESETS = [
  ['Cyan (défaut)', '#818cf8', '#6366f1', '#060b18'],
  ['Turquoise', '#2dd4bf', '#0ea5e9', '#051316'],
  ['Émeraude', '#34d399', '#14b8a6', '#06120e'],
  ['Saphir', '#60a5fa', '#818cf8', '#070b1d'],
  ['Violet', '#a78bfa', '#f472b6', '#0d0a1a'],
  ['Ambre', '#fbbf24', '#f97316', '#120d05'],
]

function Text({ k, label, form, set, area, max }) {
  const v = form[k] ?? ''
  return (
    <label className="field">{label} <span className="faint" style={{ float: 'inline-end' }}>{v.length}/{max}</span>
      {area
        ? <textarea className="textarea" style={{ minHeight: 70 }} maxLength={max} value={v} onChange={(e) => set(k, e.target.value)} />
        : <input className="input" maxLength={max} value={v} onChange={(e) => set(k, e.target.value)} />}
    </label>
  )
}

function Color({ k, label, form, set }) {
  return (
    <label className="field">{label}
      <span className="color-field">
        <input type="color" value={form[k]} onChange={(e) => set(k, e.target.value)} aria-label={label} />
        <input className="input mono" value={form[k]} maxLength={7} onChange={(e) => set(k, e.target.value)} style={{ maxWidth: 120 }} />
      </span>
    </label>
  )
}

function Toggle({ k, label, hint, form, set }) {
  return (
    <label className="row" style={{ gap: '0.6rem', alignItems: 'flex-start', flexWrap: 'nowrap' }}>
      <input type="checkbox" checked={!!form[k]} onChange={(e) => set(k, e.target.checked)} style={{ marginTop: '0.3rem' }} />
      <span><strong style={{ fontSize: '0.9rem' }}>{label}</strong>{hint && <><br /><span className="faint">{hint}</span></>}</span>
    </label>
  )
}

export default function Appearance() {
  const { site, setSite } = useSite()
  const [form, setForm] = useState(site)
  const [saved, setSaved] = useState(site)
  const [page, setPage] = useState('/app')
  const [mobile, setMobile] = useState(false)
  const [msg, setMsg] = useState(null)
  const [busy, setBusy] = useState(false)
  const frame = useRef(null)

  useEffect(() => { api.get('/api/site').then((d) => { setForm(d.site); setSaved(d.site) }).catch(() => {}) }, [])

  const push = useCallback((draft) => {
    frame.current?.contentWindow?.postMessage({ type: 'svt-site-preview', site: draft }, window.location.origin)
  }, [])
  useEffect(() => { push(form) }, [form, push])
  useEffect(() => {
    const onReady = (e) => { if (e.origin === window.location.origin && e.data?.type === 'svt-site-preview-ready') push(form) }
    window.addEventListener('message', onReady)
    return () => window.removeEventListener('message', onReady)
  }, [form, push])

  const set = (k, v) => { setForm((f) => ({ ...f, [k]: v })); setMsg(null) }
  const dirty = JSON.stringify(form) !== JSON.stringify(saved)
  const valid = /^#[0-9a-f]{6}$/i.test(form.accent) && /^#[0-9a-f]{6}$/i.test(form.accent_2) && /^#[0-9a-f]{6}$/i.test(form.bg) && form.brand_name.trim()

  const save = async () => {
    setBusy(true)
    try {
      const { site: s } = await api.put('/api/admin/site', form)
      setForm(s); setSaved(s); setSite(s)
      localStorage.setItem('svtai.site', JSON.stringify(s))
      setMsg({ ok: true, text: 'Enregistré : le site est mis à jour pour tout le monde.' })
    } catch (e) { setMsg({ ok: false, text: e.message }) } finally { setBusy(false) }
  }
  const reset = async () => {
    if (!window.confirm('Revenir à l’apparence d’origine (nom, textes, couleurs) ?')) return
    const { site: s } = await api.post('/api/admin/site/reset')
    setForm(s); setSaved(s); setSite(s)
    localStorage.setItem('svtai.site', JSON.stringify(s))
    setMsg({ ok: true, text: 'Apparence d’origine rétablie.' })
  }
  const p = { form, set }

  return (
    <div className="stack">
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <div>
          <h1 style={{ margin: 0 }}>Apparence du site</h1>
          <p className="muted" style={{ margin: 0 }}>Modifiez le nom, les textes, les couleurs et les options : l’aperçu se met à jour en direct. Rien n’est publié avant « Enregistrer ».</p>
        </div>
        <div className="row">
          {dirty && <span className="badge badge-amber">Modifications non enregistrées</span>}
          <button className="btn btn-sm" onClick={() => setForm(saved)} disabled={!dirty}>Annuler</button>
          <button className="btn btn-sm btn-primary" onClick={save} disabled={!dirty || !valid || busy}>{busy ? 'Enregistrement…' : 'Enregistrer'}</button>
        </div>
      </div>
      {msg && <div className={`alert ${msg.ok ? 'alert-ok' : 'alert-error'}`} role="status">{msg.text}</div>}
      <div className="appearance">
        <div className="appearance-form">
          <fieldset>
            <legend>Identité</legend>
            <Text k="brand_name" label="Nom du site" max={40} {...p} />
            <Text k="brand_sub" label="Sous-titre du logo" max={60} {...p} />
            <Text k="tagline" label="Slogan" max={120} {...p} />
            <Text k="credits_1" label="Crédits (ligne 1)" max={80} {...p} />
            <Text k="credits_2" label="Crédits (ligne 2)" max={80} {...p} />
          </fieldset>
          <fieldset>
            <legend>Textes</legend>
            <Text k="hero_title" label="Titre de la page d’accueil publique" max={120} {...p} />
            <Text k="hero_subtitle" label="Sous-titre de la page d’accueil publique" max={220} area {...p} />
            <Text k="home_welcome" label="Message de bienvenue (tableau de bord)" max={90} {...p} />
            <Text k="home_subtitle" label="Sous-titre du tableau de bord" max={160} {...p} />
            <Text k="announcement" label="Annonce affichée en haut de toutes les pages (vide = aucune)" max={240} area {...p} />
            <label className="field">Style de l’annonce
              <select className="input" value={form.announcement_level} onChange={(e) => set('announcement_level', e.target.value)}>
                <option value="info">Information</option><option value="ok">Bonne nouvelle</option><option value="warn">Important</option>
              </select>
            </label>
          </fieldset>
          <fieldset>
            <legend>Couleurs et style</legend>
            <div className="preset-row" role="group" aria-label="Palettes">
              {PRESETS.map(([name, a, b, bg]) => (
                <button key={name} type="button" className="preset" title={name} aria-label={name}
                  style={{ background: `linear-gradient(135deg, ${a}, ${b})`, boxShadow: `inset 0 0 0 4px ${bg}` }}
                  onClick={() => setForm((f) => ({ ...f, accent: a, accent_2: b, bg }))} />
              ))}
            </div>
            <Color k="accent" label="Couleur principale" {...p} />
            <Color k="accent_2" label="Couleur secondaire" {...p} />
            <Color k="bg" label="Fond (thème sombre)" {...p} />
            <label className="field">Arrondi des cartes : {form.radius}px
              <input type="range" min="6" max="26" value={form.radius} onChange={(e) => set('radius', Number(e.target.value))} />
            </label>
            <label className="field">Police des titres
              <select className="input" value={form.font_display} onChange={(e) => set('font_display', e.target.value)}>
                {['Space Grotesk', 'Inter', 'Georgia', 'system-ui'].map((f) => <option key={f}>{f}</option>)}
              </select>
            </label>
            <label className="field">Effets et animations
              <select className="input" value={form.effects} onChange={(e) => set('effects', e.target.value)}>
                <option value="off">Aucun (plus rapide sur les vieux téléphones)</option>
                <option value="subtle">Discrets (recommandé)</option>
                <option value="rich">Riches (relief 3D plus marqué)</option>
              </select>
            </label>
            <Toggle k="glass" label="Effet verre (glassmorphism)" hint="Désactiver si les pages sont lentes sur certains appareils." {...p} />
          </fieldset>
          <fieldset>
            <legend>Fonctions</legend>
            <Toggle k="show_ai" label="Afficher l’assistant IA" hint="Bouton « Assistant » et outils IA des leçons. Masquer ne supprime rien." {...p} />
            <Toggle k="show_mascot" label="Afficher la mascotte Nucléo" {...p} />
          </fieldset>
          <button className="btn btn-sm btn-ghost btn-danger" onClick={reset}>Rétablir l’apparence d’origine</button>
          <p className="faint" style={{ margin: 0 }}>Valeurs d’origine : « {SITE_DEFAULTS.brand_name} », {SITE_DEFAULTS.accent}. Chaque enregistrement est inscrit au journal d’audit.</p>
        </div>
        <div className="preview-pane">
          <div className="preview-bar">
            <select className="input" style={{ maxWidth: 260 }} value={page} onChange={(e) => setPage(e.target.value)} aria-label="Page à prévisualiser">
              {PAGES.map(([to, l]) => <option key={to} value={to}>{l}</option>)}
            </select>
            <div className="chip-row">
              <button className="chip" aria-pressed={!mobile} onClick={() => setMobile(false)}>🖥 Ordinateur</button>
              <button className="chip" aria-pressed={mobile} onClick={() => setMobile(true)}>📱 Téléphone</button>
            </div>
          </div>
          <div className={`preview-frame-wrap ${mobile ? 'mobile' : ''}`}>
            <iframe ref={frame} key={page} title="Aperçu du site" src={`${page}${page.includes('?') ? '&' : '?'}preview=1`} onLoad={() => push(form)} />
          </div>
          <p className="faint" style={{ margin: 0 }}>Aperçu en direct du vrai site, avec votre compte. Vous pouvez y naviguer.</p>
        </div>
      </div>
    </div>
  )
}
