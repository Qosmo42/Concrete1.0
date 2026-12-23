// Échelle des temps géologiques (âges de la Commission internationale de stratigraphie, arrondis)
// avec les repères utiles au programme : orogenèses, ouverture/fermeture d'océans, crises biologiques.
import { useState } from 'react'
import { ToolHeader } from '../../components/workspace'

// [name, start Ma, end Ma, colour (ICS-like)]
const ERAS = [
  { name: 'Précambrien', start: 4600, end: 538.8, color: '#f9a8d4', periods: [] },
  { name: 'Paléozoïque (ère primaire)', start: 538.8, end: 251.9, color: '#99c08d', periods: [['Cambrien', 538.8, 485.4, '#7fa056'], ['Ordovicien', 485.4, 443.8, '#009270'], ['Silurien', 443.8, 419.2, '#b3e1b6'], ['Dévonien', 419.2, 358.9, '#cb8c37'], ['Carbonifère', 358.9, 298.9, '#67a599'], ['Permien', 298.9, 251.9, '#f04028']] },
  { name: 'Mésozoïque (ère secondaire)', start: 251.9, end: 66, color: '#67c5ca', periods: [['Trias', 251.9, 201.4, '#812b92'], ['Jurassique', 201.4, 145, '#34b2c9'], ['Crétacé', 145, 66, '#7fc64e']] },
  { name: 'Cénozoïque (tertiaire et quaternaire)', start: 66, end: 0, color: '#f2f91d', periods: [['Paléogène', 66, 23.03, '#fd9a52'], ['Néogène', 23.03, 2.58, '#ffe619'], ['Quaternaire', 2.58, 0, '#f9f97f']] },
]

const EVENTS = [
  [4600, 'Formation de la Terre'],
  [380, 'Orogenèse hercynienne (varisque) du Dévonien au Permien : chaîne de la Meseta marocaine, plissement de la couverture paléozoïque de l’Anti-Atlas, formation de la Pangée', 'Orogenèse'],
  [252, 'Crise biologique Permien-Trias (la plus grande extinction)', 'Crise'],
  [200, 'Ouverture de l’Atlantique central (début du Jurassique), rifting et bassins atlasiques', 'Océan'],
  [150, 'Océan alpin (Téthys ligure) ouvert entre Europe et Afrique', 'Océan'],
  [90, 'Obduction de l’ophiolite d’Oman (fin du Crétacé)', 'Obduction'],
  [66, 'Crise Crétacé-Paléogène (disparition des dinosaures non aviens)', 'Crise'],
  [50, 'Début de la collision Inde-Eurasie (Himalaya)', 'Collision'],
  [35, 'Collision alpine (Alpes) ; structuration du Rif et surrection du Haut Atlas au Cénozoïque', 'Orogenèse'],
  [0, 'Actuel : subduction active des Andes et du Japon', 'Subduction'],
]

export default function Timescale() {
  const [sel, setSel] = useState(3)
  const [linear, setLinear] = useState(false)
  const era = ERAS[sel]
  const total = 4600
  const within = (e) => e[0] <= era.start && e[0] >= era.end
  return (
    <div className="tool-shell">
      <ToolHeader icon="clock" title="Échelle des temps géologiques">Ères et périodes (âges en millions d’années, Ma) et repères des chaînes de montagnes étudiées en 2BAC.</ToolHeader>
      <label className="row faint" style={{ gap: '0.35rem' }}><input type="checkbox" checked={linear} onChange={(e) => setLinear(e.target.checked)} /> Longueurs proportionnelles aux durées</label>
      <div className="card stack" style={{ gap: '0.4rem' }}>
        <div style={{ display: 'flex', height: linear ? 54 : 'auto', gap: 4, flexWrap: linear ? 'nowrap' : 'wrap' }}>
          {ERAS.map((e, i) => (
            <button key={e.name} className="era-bar" aria-pressed={sel === i} onClick={() => setSel(i)}
              style={{ background: e.color, flex: linear ? `${Math.max(0.6, ((e.start - e.end) / total) * 100)} 1 0` : '1 1 200px', minWidth: 0, overflow: 'hidden', whiteSpace: 'nowrap', textOverflow: 'ellipsis' }}>
              {e.name}<br /><span style={{ fontWeight: 400 }}>{e.start} → {e.end} Ma</span>
            </button>
          ))}
        </div>
        {linear && <p className="faint" style={{ margin: 0 }}>À l’échelle, le Précambrien occupe près de 90 % de l’histoire de la Terre.</p>}
      </div>
      <div className="split">
        <section className="card stack">
          <h2 className="section-title" style={{ margin: 0 }}>{era.name}</h2>
          <p className="muted" style={{ margin: 0 }}>De {era.start} à {era.end} Ma, soit {Math.round((era.start - era.end) * 10) / 10} millions d’années.</p>
          {era.periods.length > 0 && (
            <div className="timeline">
              {era.periods.map(([n, s, e, c]) => (
                <div key={n} className="timeline-row">
                  <span className="faint">{s} – {e} Ma</span>
                  <div className="era-bar" style={{ background: c, cursor: 'default', color: ['#812b92', '#009270', '#f04028'].includes(c) ? '#fff' : '#0b1220' }}>{n}</div>
                </div>
              ))}
            </div>
          )}
          <h3 className="section-title" style={{ margin: '0.4rem 0 0', fontSize: '1rem' }}>Repères pendant cette ère</h3>
          {EVENTS.filter(within).length ? (
            <ul className="check-list">{EVENTS.filter(within).map(([a, t, k]) => <li key={t}><strong>{a} Ma</strong>{k ? ` · ${k}` : ''} — {t}</li>)}</ul>
          ) : <p className="faint">Pas de repère du programme sur cette ère.</p>}
        </section>
        <section className="card stack" style={{ gap: '0.5rem' }}>
          <h2 className="section-title" style={{ margin: 0, fontSize: '1rem' }}>Tous les repères</h2>
          {EVENTS.map(([a, t]) => <p key={t} style={{ margin: 0, fontSize: '0.88rem' }}><span className="badge">{a} Ma</span> {t}</p>)}
          <p className="faint" style={{ margin: 0 }}>Âges arrondis d’après l’échelle de la Commission internationale de stratigraphie ; les dates des orogenèses sont des ordres de grandeur (elles s’étalent sur des dizaines de millions d’années).</p>
        </section>
      </div>
    </div>
  )
}
