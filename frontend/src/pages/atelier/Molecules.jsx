// Molécules 3D : vraies structures de la Protein Data Bank (RCSB, via le serveur), choisies pour le 2BAC SVT.
import { Component, lazy, Suspense, useEffect, useMemo, useState } from 'react'
import { ToolHeader } from '../../components/workspace'
import { parsePdb, summary } from '../../lib/pdb'
import './sciences.css'

const PdbViewer = lazy(() => import('../../three/PdbViewer'))

const CATALOG = [
  { id: '1BNA', name: 'ADN double hélice', unit: 'Information génétique', note: 'Deux brins antiparallèles enroulés ; les bases complémentaires (A–T en rouge/jaune, G–C en vert/bleu) se font face au centre.' },
  { id: '1AOI', name: 'Nucléosome', unit: 'Information génétique', note: 'L’ADN s’enroule autour d’un octamère d’histones : premier niveau de condensation de la chromatine.' },
  { id: '1EHZ', name: 'ARN de transfert', unit: 'Expression de l’information', note: 'Forme en L de l’ARNt : l’anticodon à une extrémité, l’acide aminé fixé à l’autre.' },
  { id: '1ERI', name: 'Enzyme de restriction EcoRI + ADN', unit: 'Génie génétique', note: 'L’enzyme reconnaît la séquence GAATTC et coupe l’ADN : outil de base du génie génétique.' },
  { id: '4HHB', name: 'Hémoglobine', unit: 'Protéines', note: 'Quatre chaînes (2 α, 2 β), chacune avec un hème (fer) qui fixe le dioxygène.' },
  { id: '2HBS', name: 'Hémoglobine S (drépanocytose)', unit: 'Mutations', note: 'Une seule mutation (Glu → Val en position 6 de la chaîne β) change la protéine : les molécules s’agrègent.' },
  { id: '2MYS', name: 'Tête de myosine', unit: 'Contraction musculaire', note: 'Le moteur moléculaire : la tête de myosine hydrolyse l’ATP et tire sur l’actine.' },
  { id: '1J6Z', name: 'Actine', unit: 'Contraction musculaire', note: 'Monomère d’actine avec son ADP : il s’assemble en filaments fins du sarcomère.' },
  { id: '1IGT', name: 'Anticorps (IgG)', unit: 'Immunologie', note: 'Forme en Y : deux chaînes lourdes, deux chaînes légères, deux sites de fixation de l’antigène.' },
  { id: '1MBN', name: 'Myoglobine', unit: 'Muscle', note: 'Réserve de dioxygène du muscle : une seule chaîne repliée en hélices autour d’un hème.' },
]
const STYLES = [['backbone', 'Squelette'], ['spheres', 'Atomes'], ['balls', 'Boules']]
const COLORS = [['type', 'Bases / chaînes'], ['chain', 'Par chaîne'], ['element', 'Éléments']]

class Boundary extends Component {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  render() { return this.state.failed ? <div className="mol-empty">La 3D n’est pas disponible sur cet appareil (WebGL).</div> : this.props.children }
}

export default function Molecules() {
  const [pick, setPick] = useState(CATALOG[0])
  const [custom, setCustom] = useState('')
  const [atoms, setAtoms] = useState(null)
  const [error, setError] = useState(null)
  const [style, setStyle] = useState('backbone')
  const [color, setColor] = useState('type')
  const [spin, setSpin] = useState(true)

  useEffect(() => {
    let live = true
    setAtoms(null); setError(null)
    fetch(`/api/sciences/pdb/${pick.id}`, { credentials: 'same-origin', headers: { 'X-SVT-Request': '1' } })
      .then(async (r) => {
        if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || `Erreur ${r.status}`)
        return r.text()
      })
      .then((t) => { if (live) setAtoms(parsePdb(t)) })
      .catch((e) => { if (live) setError(e.message === 'Failed to fetch' ? 'Serveur injoignable.' : e.message) })
    return () => { live = false }
  }, [pick])

  const info = useMemo(() => (atoms ? summary(atoms) : null), [atoms])
  const openCustom = (e) => {
    e.preventDefault()
    const id = custom.trim().toUpperCase()
    if (/^[1-9][A-Z0-9]{3}$/.test(id)) setPick(CATALOG.find((c) => c.id === id) || { id, name: `Structure ${id}`, unit: 'PDB' })
    else setError('Identifiant PDB : 4 caractères, par exemple 1BNA.')
  }

  return (
    <div className="stack sci-tool" dir="ltr" lang="fr">
      <ToolHeader icon="dna" title="Molécules 3D">
        Vraies structures mesurées par les chercheurs (Protein Data Bank). Faites tourner avec le doigt ou la souris, pincez pour zoomer.
      </ToolHeader>
      <div className="mol-layout">
        <aside className="card mol-list" aria-label="Molécules du programme">
          {CATALOG.map((c) => (
            <button key={c.id} className={`mol-item ${pick.id === c.id ? 'active' : ''}`} onClick={() => setPick(c)} aria-pressed={pick.id === c.id}>
              <strong>{c.name}</strong><span>{c.unit} · {c.id}</span>
            </button>
          ))}
          <form className="mol-custom" onSubmit={openCustom}>
            <input className="input" value={custom} onChange={(e) => setCustom(e.target.value)} placeholder="Autre code PDB (ex. 1HHO)" maxLength={4} aria-label="Code PDB" />
            <button className="btn btn-sm">Ouvrir</button>
          </form>
        </aside>
        <section className="card mol-stage-card">
          <div className="mol-stage">
            {atoms && atoms.length > 0 && (
              <Boundary key={pick.id}>
                <Suspense fallback={<div className="mol-empty"><span className="spinner" /></div>}>
                  <PdbViewer atoms={atoms} style={style} color={color} spin={spin} />
                </Suspense>
              </Boundary>
            )}
            {!atoms && !error && <div className="mol-empty"><span className="spinner" /><span>Chargement de {pick.id}…</span></div>}
            {error && <div className="mol-empty">{error}</div>}
          </div>
          <div className="mol-controls">
            <div className="seg" role="group" aria-label="Représentation">{STYLES.map(([k, l]) => <button key={k} className={style === k ? 'active' : ''} aria-pressed={style === k} onClick={() => setStyle(k)}>{l}</button>)}</div>
            <div className="seg" role="group" aria-label="Couleurs">{COLORS.map(([k, l]) => <button key={k} className={color === k ? 'active' : ''} aria-pressed={color === k} onClick={() => setColor(k)}>{l}</button>)}</div>
            <label className="row mol-spin"><input type="checkbox" checked={spin} onChange={(e) => setSpin(e.target.checked)} /> Rotation</label>
          </div>
          <div className="mol-info">
            <h2>{pick.name} <small className="faint">{pick.id}</small></h2>
            {pick.note && <p>{pick.note}</p>}
            {info && <p className="faint">{info.atoms.toLocaleString('fr')} atomes · {info.chains} chaîne{info.chains > 1 ? 's' : ''} · {info.residues.toLocaleString('fr')} {info.nucleic && !info.protein ? 'nucléotides' : 'résidus'}</p>}
            {color !== 'chain' && info?.nucleic && (
              <div className="quake-legend"><span><i style={{ background: '#ef4444' }} />A</span><span><i style={{ background: '#facc15' }} />T / U</span><span><i style={{ background: '#22c55e' }} />G</span><span><i style={{ background: '#3b82f6' }} />C</span></div>
            )}
            {color === 'element' && (
              <div className="quake-legend"><span><i style={{ background: '#9ca3af' }} />C</span><span><i style={{ background: '#3b82f6' }} />N</span><span><i style={{ background: '#ef4444' }} />O</span><span><i style={{ background: '#facc15' }} />S</span><span><i style={{ background: '#f97316' }} />P</span><span><i style={{ background: '#b45309' }} />Fe</span></div>
            )}
          </div>
        </section>
      </div>
      <p className="faint sci-credit">Structures : RCSB Protein Data Bank (rcsb.org), données libres CC0.</p>
    </div>
  )
}
