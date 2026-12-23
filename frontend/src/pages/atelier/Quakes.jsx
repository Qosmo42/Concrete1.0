// Séismes en direct (USGS, via le serveur) : carte du monde, couleur = profondeur, taille = magnitude,
// et une coupe profondeur / longitude qui fait apparaître le plan de Benioff des zones de subduction.
import { useEffect, useMemo, useState } from 'react'
import { ToolHeader } from '../../components/workspace'
import { api } from '../../lib/api'
import { LAND } from './worldLand'
import './sciences.css'

const FEEDS = [
  { id: 'day:2.5', label: '24 h · M2,5+' },
  { id: 'week:4.5', label: '7 jours · M4,5+' },
  { id: 'month:4.5', label: '30 jours · M4,5+' },
  { id: 'month:significant', label: '30 jours · majeurs' },
]
// [lon min, lat max, width, height] in degrees; `cut` = direction of the depth section
const REGIONS = {
  monde: { label: 'Monde', box: [-180, 90, 360, 180] },
  maroc: { label: 'Maroc et Méditerranée', box: [-20, 48, 52, 22], note: 'Collision Afrique-Eurasie : séismes surtout superficiels (Rif, Atlas, Alboran).' },
  andes: { label: 'Andes (subduction)', box: [-85, 5, 25, 45], cut: 'lon', note: 'La plaque Nazca plonge vers l’est sous l’Amérique du Sud : les séismes sont de plus en plus profonds vers l’est.' },
  japon: { label: 'Japon (subduction)', box: [125, 48, 25, 23], cut: 'lon', note: 'La plaque Pacifique plonge vers l’ouest : profondeur croissante vers le continent (plan de Benioff).' },
  himalaya: { label: 'Himalaya (collision)', box: [65, 42, 40, 22], note: 'Collision Inde-Asie : séismes nombreux mais peu profonds, croûte épaissie.' },
  indonesie: { label: 'Indonésie', box: [92, 10, 40, 22], cut: 'lat', note: 'Subduction de la plaque indo-australienne vers le nord sous la Sonde.' },
}
const depthColor = (d) => (d < 70 ? '#f97316' : d < 300 ? '#eab308' : '#3b82f6')
const ago = (t) => {
  const m = Math.round((Date.now() - t) / 60000)
  if (m < 60) return `il y a ${m} min`
  if (m < 48 * 60) return `il y a ${Math.round(m / 60)} h`
  return `il y a ${Math.round(m / 1440)} j`
}

export default function Quakes() {
  const [feed, setFeed] = useState('week:4.5')
  const [region, setRegion] = useState('monde')
  const [data, setData] = useState(null)
  const [error, setError] = useState(null)
  const [sel, setSel] = useState(null)

  useEffect(() => {
    const [periode, niveau] = feed.split(':')
    let live = true
    setError(null)
    api.get(`/api/sciences/seismes?periode=${periode}&niveau=${niveau}`)
      .then((d) => { if (live) { setData(d); setSel(null) } })
      .catch((e) => { if (live) setError(e.message) })
    return () => { live = false }
  }, [feed])

  const R = REGIONS[region]
  const [x0, y0, w, h] = R.box
  const inBox = (q) => q.lon >= x0 && q.lon <= x0 + w && q.lat <= y0 && q.lat >= y0 - h
  const items = useMemo(() => data?.items || [], [data])
  const visible = useMemo(() => items.filter(inBox), [items, region]) // eslint-disable-line react-hooks/exhaustive-deps
  const scale = w / 360
  const dotK = Math.min(1, Math.max(0.14, scale * 1.8))
  const stats = useMemo(() => {
    const s = { n: visible.length, sup: 0, int: 0, deep: 0, max: null }
    for (const q of visible) {
      if (q.depth < 70) s.sup++; else if (q.depth < 300) s.int++; else s.deep++
      if (!s.max || q.mag > s.max.mag) s.max = q
    }
    return s
  }, [visible])

  return (
    <div className="stack sci-tool" dir="ltr" lang="fr">
      <ToolHeader icon="map" title="Séismes en direct">
        Données réelles de l’USGS, mises à jour toutes les 5 minutes. Couleur = profondeur du foyer, taille = magnitude.
      </ToolHeader>

      <div className="chip-row" role="tablist" aria-label="Période">
        {FEEDS.map((f) => <button key={f.id} role="tab" aria-selected={feed === f.id} className={`chip ${feed === f.id ? 'active' : ''}`} onClick={() => setFeed(f.id)}>{f.label}</button>)}
      </div>
      <div className="chip-row" aria-label="Région">
        {Object.entries(REGIONS).map(([k, r]) => <button key={k} className={`chip ${region === k ? 'active' : ''}`} aria-pressed={region === k} onClick={() => { setRegion(k); setSel(null) }}>{r.label}</button>)}
      </div>

      {error && <div className="alert alert-error" role="alert">{error}</div>}
      {data?.stale && <div className="alert">Le service sismique ne répond pas : dernières données connues affichées.</div>}

      <section className="card quake-card">
        <div className="quake-map-wrap">
          <svg className="quake-map" viewBox={`${x0 + 180} ${90 - y0} ${w} ${h}`} preserveAspectRatio="xMidYMid meet" style={{ aspectRatio: `${Math.min(2, Math.max(1.1, w / h))}` }} role="img" aria-label={`Carte des séismes : ${R.label}`}>
            <rect x="0" y="0" width="360" height="180" className="quake-sea" />
            {[...Array(11)].map((_, i) => <line key={`v${i}`} x1={i * 36} x2={i * 36} y1="0" y2="180" className="quake-grid" strokeWidth={0.3 * scale} />)}
            {[...Array(5)].map((_, i) => <line key={`h${i}`} y1={i * 36 + 18} y2={i * 36 + 18} x1="0" x2="360" className="quake-grid" strokeWidth={0.3 * scale} />)}
            <path d={LAND} className="quake-land" strokeWidth={0.35 * scale} />
            {[...visible].sort((a, b) => b.depth - a.depth).map((q) => (
              <circle key={q.id} cx={q.lon + 180} cy={90 - q.lat} r={Math.max(0.35, (q.mag - 3) * 0.38) * dotK}
                fill={depthColor(q.depth)} className={`quake-dot ${sel?.id === q.id ? 'sel' : ''}`} strokeWidth={0.12 * dotK}
                onClick={() => setSel(q)} tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && setSel(q)}>
                <title>{`M${q.mag} · ${q.depth} km · ${q.place}`}</title>
              </circle>
            ))}
          </svg>
          {!data && !error && <div className="quake-loading"><span className="spinner" /></div>}
        </div>
        <div className="quake-legend">
          <span><i style={{ background: '#f97316' }} />Superficiel &lt; 70 km</span>
          <span><i style={{ background: '#eab308' }} />Intermédiaire 70–300 km</span>
          <span><i style={{ background: '#3b82f6' }} />Profond &gt; 300 km</span>
        </div>
      </section>

      {sel && (
        <section className="card quake-sel">
          <div>
            <strong>M {sel.mag.toLocaleString('fr')}</strong> · {sel.place || 'Lieu inconnu'}
            <div className="muted">Profondeur {sel.depth.toLocaleString('fr')} km · {new Date(sel.time).toLocaleString()} ({ago(sel.time)}){sel.tsunami ? ' · alerte tsunami' : ''}</div>
          </div>
          <button className="btn btn-sm btn-ghost" onClick={() => setSel(null)}>Fermer</button>
        </section>
      )}

      <div className="sci-grid">
        <section className="card stack">
          <h2 className="section-title" style={{ margin: 0 }}>{R.label}</h2>
          <div className="quake-stats">
            <div><b>{stats.n}</b><span>séismes</span></div>
            <div><b>{stats.sup}</b><span>superficiels</span></div>
            <div><b>{stats.int}</b><span>intermédiaires</span></div>
            <div><b>{stats.deep}</b><span>profonds</span></div>
          </div>
          {stats.max && <p className="muted" style={{ margin: 0 }}>Le plus fort : M {stats.max.mag.toLocaleString('fr')} ({stats.max.place}, {ago(stats.max.time)}).</p>}
          {R.note && <p className="sci-note">{R.note}</p>}
          {region === 'monde' && <p className="sci-note">Les séismes dessinent les limites des plaques. Choisissez une zone de subduction (Andes, Japon) pour voir la coupe des foyers.</p>}
        </section>
        {R.cut && <DepthSection items={visible} region={R} />}
        {!R.cut && (
          <section className="card stack">
            <h2 className="section-title" style={{ margin: 0 }}>Derniers séismes</h2>
            <ul className="quake-list">
              {visible.slice(0, 12).map((q) => (
                <li key={q.id}><button className="link-row" onClick={() => setSel(q)}>
                  <span className="quake-mag" style={{ background: depthColor(q.depth) }}>{q.mag.toFixed(1)}</span>
                  <span className="grow">{q.place || '—'}<small className="faint">{q.depth} km · {ago(q.time)}</small></span>
                </button></li>
              ))}
              {data && !visible.length && <li className="muted">Aucun séisme dans cette zone pour cette période.</li>}
            </ul>
          </section>
        )}
      </div>
      <p className="faint sci-credit">Source : U.S. Geological Survey (domaine public). Fond de carte : Natural Earth.</p>
    </div>
  )
}

// Depth (y, downwards) against longitude or latitude (x): the Wadati-Benioff plane of a subduction zone.
function DepthSection({ items, region }) {
  const [x0, y0, w, h] = region.box
  const byLon = region.cut === 'lon'
  const W = 320, H = 190, P = 30
  const maxD = 700
  const X = (q) => P + ((byLon ? q.lon - x0 : y0 - q.lat) / (byLon ? w : h)) * (W - P - 8)
  const Y = (d) => 10 + (d / maxD) * (H - 30)
  return (
    <section className="card stack">
      <h2 className="section-title" style={{ margin: 0 }}>Coupe : profondeur des foyers</h2>
      <svg viewBox={`0 0 ${W} ${H}`} className="quake-section" role="img" aria-label="Profondeur des séismes selon la position">
        {[0, 100, 300, 500, 700].map((d) => (
          <g key={d}><line x1={P} x2={W - 8} y1={Y(d)} y2={Y(d)} className="quake-grid" /><text x={P - 4} y={Y(d) + 3} textAnchor="end" className="quake-axis">{d}</text></g>
        ))}
        <text x={W / 2} y={H - 4} textAnchor="middle" className="quake-axis">{byLon ? 'Ouest  →  Est (longitude)' : 'Nord  →  Sud (latitude)'}</text>
        <text x={8} y={H / 2} transform={`rotate(-90 8 ${H / 2})`} textAnchor="middle" className="quake-axis">km</text>
        {items.map((q) => <circle key={q.id} cx={X(q)} cy={Y(q.depth)} r={Math.max(1.6, q.mag - 2.5)} fill={depthColor(q.depth)} fillOpacity="0.8" />)}
      </svg>
      <p className="sci-note" style={{ margin: 0 }}>Si les points s’alignent sur une pente, c’est le plan de Benioff : la trace de la plaque océanique qui plonge dans le manteau.</p>
    </section>
  )
}
