// Créateur d'images IA : une description → une illustration (service gratuit appelé par le serveur).
import { useEffect, useState } from 'react'
import { ToolHeader } from '../../components/workspace'
import Icon from '../../components/Icon'
import { api } from '../../lib/api'
import './sciences.css'

const STYLES = [
  ['schema', 'Schéma de cours'],
  ['dessin', 'Dessin au crayon'],
  ['3d', 'Rendu 3D'],
  ['realiste', 'Photo réaliste'],
]
const IDEAS = [
  'une mitochondrie coupée en deux, crêtes et matrice visibles',
  'une fibre musculaire striée avec ses myofibrilles',
  'une cellule en anaphase de mitose',
  'une chaîne de montagnes formée par collision de deux plaques',
  'une zone de subduction avec fosse océanique et volcans',
  'un lymphocyte attaquant une bactérie',
]

export default function ImageCreator() {
  const [cfg, setCfg] = useState(null)
  const [items, setItems] = useState([])
  const [prompt, setPrompt] = useState('')
  const [style, setStyle] = useState('schema')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [view, setView] = useState(null)
  const [notice, setNotice] = useState(null)

  useEffect(() => {
    api.get('/api/sciences/config').then(setCfg).catch((e) => setError(e.message))
    api.get('/api/sciences/images').then((d) => setItems(d.items)).catch(() => {})
  }, [])

  const left = cfg ? Math.max(0, cfg.image_daily_limit - cfg.image_used_today) : null
  const submit = async (e) => {
    e?.preventDefault()
    if (busy || prompt.trim().length < 3) return
    setBusy(true); setError(null); setNotice(null)
    try {
      const d = await api.post('/api/sciences/images', { prompt: prompt.trim(), style })
      setItems((l) => [d.item, ...l])
      setView(d.item)
      if (d.notice) setNotice(d.notice)
      setCfg((c) => c && { ...c, image_used_today: d.used_today })
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }
  const remove = async (it) => {
    try {
      await api.del(`/api/sciences/images/${it.id}`)
      setItems((l) => l.filter((x) => x.id !== it.id))
      if (view?.id === it.id) setView(null)
    } catch (err) { setError(err.message) }
  }

  if (cfg && !cfg.image_provider) {
    return (
      <div className="stack sci-tool" dir="ltr" lang="fr">
        <ToolHeader icon="image" title="Créateur d’images IA" />
        <div className="alert">Le créateur d’images n’est pas activé sur ce serveur. L’administrateur peut l’activer dans le fichier .env (IMAGE_GEN_PROVIDER).</div>
      </div>
    )
  }

  return (
    <div className="stack sci-tool" dir="ltr" lang="fr">
      <ToolHeader icon="image" title="Créateur d’images IA">
        Décrivez une illustration pour vos fiches et exposés. Les images de l’IA peuvent contenir des erreurs scientifiques : vérifiez toujours avec le cours.
      </ToolHeader>

      <form className="card stack img-form" onSubmit={submit}>
        <label className="field">Description
          <textarea className="input" rows={3} maxLength={400} value={prompt} onChange={(e) => setPrompt(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) submit(e) }}
            placeholder="Ex. une coupe de feuille montrant les chloroplastes" />
        </label>
        <div className="chip-row" aria-label="Idées">
          {IDEAS.map((i) => <button type="button" key={i} className="chip" onClick={() => setPrompt(i)}>{i}</button>)}
        </div>
        <div className="img-form-foot">
          <div className="seg" role="group" aria-label="Style">{STYLES.map(([k, l]) => <button type="button" key={k} className={style === k ? 'active' : ''} aria-pressed={style === k} onClick={() => setStyle(k)}>{l}</button>)}</div>
          <span className="faint">{left != null && `${left} image${left > 1 ? 's' : ''} restante${left > 1 ? 's' : ''} aujourd’hui`}</span>
          <button className="btn btn-primary" disabled={busy || prompt.trim().length < 3 || left === 0}>
            {busy ? <><span className="spinner" /> Création…</> : <><Icon name="image" size={17} /> Créer l’image</>}
          </button>
        </div>
        {busy && <p className="faint" style={{ margin: 0 }}>Cela prend en général 5 à 30 secondes.</p>}
        {error && <div className="alert alert-error" role="alert">{error}</div>}
        {notice && <div className="alert" role="status">{notice}</div>}
        <p className="faint" style={{ margin: 0 }}>Astuce : décrivez en français ou en anglais (l’arabe est moins bien compris par le modèle).</p>
      </form>

      {view && (
        <section className="card img-view">
          <img src={view.url} alt={view.prompt} />
          <div className="img-view-bar">
            <p>{view.prompt}</p>
            <div className="row">
              <a className="btn btn-sm" href={`${view.url}?download=1`} download><Icon name="arrowDown" size={16} /> Télécharger</a>
              <button className="btn btn-sm btn-ghost" onClick={() => setView(null)}>Fermer</button>
            </div>
          </div>
        </section>
      )}

      {items.length > 0 && (
        <section className="stack">
          <h2 className="section-title" style={{ margin: 0 }}>Mes images</h2>
          <div className="img-grid">
            {items.map((it) => (
              <figure key={it.id} className="img-tile">
                <button className="img-thumb" onClick={() => setView(it)} aria-label={`Agrandir : ${it.prompt}`}><img src={it.url} alt="" loading="lazy" /></button>
                <figcaption>
                  <span title={it.prompt}>{it.prompt}</span>
                  <button className="sci-icon-btn" onClick={() => remove(it)} aria-label="Supprimer l’image"><Icon name="trash" size={16} /></button>
                </figcaption>
              </figure>
            ))}
          </div>
        </section>
      )}
      <p className="faint sci-credit">Images créées par {cfg?.image_provider === 'cloudflare' ? 'Cloudflare Workers AI (FLUX.1 schnell)' : 'Pollinations (FLUX)'}. Elles restent privées : vous seul les voyez.</p>
    </div>
  )
}
