// Explorateur tectonique: les trois contextes de formation des chaînes de montagnes récentes
// (subduction, obduction, collision), coupes schématiques interactives et exemples du programme.
import { useState } from 'react'
import { ToolHeader } from '../../components/workspace'

const C = { oc: '#475569', cont: '#d6b98c', mantle: '#fca5a5', asth: '#fecaca', sed: '#fde68a', water: '#bae6fd', ophio: '#166534', magma: '#ef4444' }

const TYPES = {
  subduction: {
    title: 'Subduction', ar: 'الطمر',
    def: 'Plongement d’une lithosphère océanique (dense, âgée et froide) sous une autre lithosphère, au niveau d’une fosse océanique.',
    examples: [['Andes (Amérique du Sud)', 'Plaque Nazca sous la plaque sud-américaine : fosse Pérou-Chili, cordillère, volcanisme andésitique.'], ['Japon', 'Lithosphère pacifique plongeant sous un arc insulaire : fosse, arc volcanique, mer marginale.']],
    indices: [['Tectoniques', 'fosse océanique, prisme d’accrétion, plan de Wadati-Benioff (foyers jusqu’à ≈ 700 km), failles inverses'], ['Magmatiques', 'volcanisme explosif andésitique, plutons de granodiorite (fusion partielle du manteau hydraté)'], ['Métamorphiques', 'métamorphisme HP-BT de la plaque plongeante : schiste vert → schiste bleu (glaucophane) → éclogite (grenat, jadéite)'], ['Géophysiques', 'anomalies thermiques et gravimétriques, flux de chaleur faible à la fosse et élevé sous l’arc']],
    parts: {
      fosse: ['Fosse océanique', 'Dépression profonde où la plaque océanique commence à plonger.'],
      prisme: ['Prisme d’accrétion', 'Sédiments raclés et empilés par des failles inverses contre la plaque chevauchante.'],
      benioff: ['Foyers sismiques (plan de Benioff)', 'Séismes dans la plaque plongeante rigide : leur profondeur augmente quand on s’éloigne de la fosse.'],
      arc: ['Volcanisme andésitique', 'La déshydratation de la plaque plongeante libère de l’eau qui abaisse le solidus de la péridotite du manteau sus-jacent : fusion partielle et magma.'],
      eclogite: ['Métamorphisme HP-BT', 'La plaque plongeante s’enfonce rapidement et reste froide : faciès schiste bleu puis éclogite.'],
    },
  },
  obduction: {
    title: 'Obduction', ar: 'الحجب',
    def: 'Charriage d’une portion de lithosphère océanique par-dessus une marge continentale : on retrouve alors un fragment de plancher océanique (ophiolite) sur le continent.',
    examples: [['Oman (ophiolite de Semail)', 'Lithosphère océanique de la Téthys charriée sur la marge arabe à la fin du Crétacé.'], ['Alpes (Chenaillet)', 'Fragment d’ophiolite témoin de l’ancien océan alpin (Téthys ligure), conservé sur la chaîne.']],
    indices: [['Ophiolite (de haut en bas)', 'sédiments marins profonds, basaltes en coussins (pillow-lavas), complexe filonien, gabbros, péridotites'], ['Tectoniques', 'contact anormal chevauchant de la lithosphère océanique sur la marge continentale'], ['Métamorphiques', 'semelle métamorphique de haute température à la base de la nappe ophiolitique']],
    parts: {
      ophio: ['Nappe ophiolitique', 'Lithosphère océanique charriée : on y lit la structure complète d’un plancher océanique.'],
      marge: ['Marge continentale', 'Bordure du continent recouverte par la nappe.'],
      contact: ['Contact anormal', 'Surface de chevauchement : des roches plus anciennes / océaniques reposent sur des roches continentales.'],
    },
  },
  collision: {
    title: 'Collision', ar: 'الاصطدام',
    def: 'Affrontement de deux lithosphères continentales après la disparition par subduction de l’océan qui les séparait.',
    examples: [['Himalaya', 'Collision de l’Inde avec l’Eurasie depuis ≈ 50 Ma : grands chevauchements, croûte épaissie (≈ 70 km), suture à ophiolites de l’Indus-Tsangpo, granites d’anatexie.'], ['Alpes', 'Collision de la plaque apulienne (africaine) avec la marge européenne : plis, failles inverses, nappes de charriage, ophiolites, roches de haute pression exhumées.']],
    indices: [['Tectoniques', 'plis, failles inverses, chevauchements et nappes de charriage : raccourcissement et épaississement'], ['Racine crustale', 'Moho abaissé sous la chaîne (épaississement de la croûte)'], ['Suture ophiolitique', 'reste de l’océan disparu entre les deux continents'], ['Métamorphiques et magmatiques', 'métamorphisme régional, anatexie et granites d’anatexie dans la croûte épaissie']],
    parts: {
      suture: ['Suture ophiolitique', 'Ligne de jonction des deux continents, jalonnée de restes de lithosphère océanique.'],
      nappes: ['Chevauchements et nappes', 'Écailles de croûte empilées les unes sur les autres par des failles inverses à faible pendage.'],
      racine: ['Racine crustale', 'La croûte épaissie s’enfonce dans le manteau : le Moho est plus profond sous la chaîne.'],
      granite: ['Anatexie', 'Dans la croûte épaissie et réchauffée, fusion partielle → migmatites et granites.'],
    },
  },
}

function Hot({ id, sel, setSel, x, y, children }) {
  const active = sel === id
  return (
    <g role="button" tabIndex={0} onClick={() => setSel(id)} onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && setSel(id)} style={{ cursor: 'pointer' }} aria-pressed={active}>
      {children}
      <circle cx={x} cy={y} r="13" fill={active ? '#0891b2' : '#0f172a'} stroke="#fff" strokeWidth="2" />
      <text x={x} y={y + 4.5} textAnchor="middle" fontSize="13" fontWeight="700" fill="#fff">?</text>
    </g>
  )
}

function Section({ type, sel, setSel }) {
  const common = { sel, setSel }
  if (type === 'subduction') return (
    <svg viewBox="0 0 900 420" className="geo-svg" role="img" aria-label="Coupe schématique d’une zone de subduction">
      <rect width="900" height="420" fill="#fff" />
      <rect x="0" y="0" width="900" height="420" fill={C.asth} />
      <path d="M0 110 H380 L420 130 Q520 230 700 420 H560 Q430 260 380 175 L0 175Z" fill={C.oc} />
      <path d="M0 95 H380 L420 130 L380 110 H0Z" fill={C.water} />
      <path d="M420 130 Q480 90 560 70 L900 60 V200 L760 230 Q600 220 470 170Z" fill={C.cont} />
      <path d="M560 70 L620 30 L650 70Z" fill="#78716c" />
      <path d="M615 60 Q605 150 560 230" stroke={C.magma} strokeWidth="5" fill="none" strokeDasharray="8 6" />
      <path d="M400 120 L440 112 L460 140 L430 150Z" fill={C.sed} />
      {[[440, 150], [480, 185], [520, 220], [560, 255], [600, 290], [640, 330], [680, 370]].map(([x, y]) => <circle key={x} cx={x} cy={y} r="5" fill="#facc15" stroke="#854d0e" />)}
      <text x="60" y="150" fontSize="15" fill="#fff" fontWeight="600">Lithosphère océanique</text>
      <text x="700" y="120" fontSize="15" fill="#422006" fontWeight="600">Lithosphère continentale</text>
      <text x="120" y="320" fontSize="15" fill="#7f1d1d">Asthénosphère</text>
      <path d="M200 135 h80" stroke="#fff" strokeWidth="3" markerEnd="url(#ar)" />
      <defs><marker id="ar" markerWidth="8" markerHeight="8" refX="6" refY="4" orient="auto"><path d="M0 0 L8 4 L0 8Z" fill="#fff" /></marker></defs>
      <Hot id="fosse" x={410} y={100} {...common} />
      <Hot id="prisme" x={440} y={160} {...common} />
      <Hot id="benioff" x={610} y={270} {...common} />
      <Hot id="arc" x={630} y={20} {...common} />
      <Hot id="eclogite" x={560} y={360} {...common} />
    </svg>
  )
  if (type === 'obduction') return (
    <svg viewBox="0 0 900 420" className="geo-svg" role="img" aria-label="Coupe schématique d’une obduction">
      <rect width="900" height="420" fill={C.asth} />
      <path d="M0 140 H900 V260 H0Z" fill={C.cont} />
      <path d="M0 260 H900 V330 H0Z" fill={C.mantle} />
      <path d="M0 140 L520 60 L700 80 L760 140 L520 150 L0 175Z" fill={C.ophio} />
      <path d="M0 140 L520 60 L700 80" stroke="#052e16" strokeWidth="2" fill="none" />
      {[0, 1, 2].map((i) => <path key={i} d={`M${60 + i * 150} ${130 - i * 18} l140 -20`} stroke="#86efac" strokeWidth="2" strokeDasharray="6 5" />)}
      <path d="M0 175 L520 150 L760 140" stroke="#dc2626" strokeWidth="3.5" fill="none" />
      <text x="160" y="125" fontSize="15" fill="#fff" fontWeight="600">Nappe ophiolitique (lithosphère océanique)</text>
      <text x="320" y="215" fontSize="15" fill="#422006" fontWeight="600">Croûte continentale (marge)</text>
      <text x="380" y="300" fontSize="14" fill="#7f1d1d">Manteau lithosphérique</text>
      <Hot id="ophio" x={560} y={95} {...common} />
      <Hot id="marge" x={800} y={190} {...common} />
      <Hot id="contact" x={600} y={150} {...common} />
    </svg>
  )
  return (
    <svg viewBox="0 0 900 420" className="geo-svg" role="img" aria-label="Coupe schématique d’une chaîne de collision">
      <rect width="900" height="420" fill={C.asth} />
      <path d="M0 120 Q250 115 330 90 Q450 20 570 90 Q650 115 900 120 V200 Q700 210 600 330 Q450 390 330 320 Q250 210 0 200Z" fill={C.cont} />
      <path d="M0 200 Q250 210 330 320 Q450 390 600 330 Q700 210 900 200 V270 H0Z" fill={C.mantle} opacity="0.85" />
      {[[300, 120, 420, 60], [360, 150, 480, 80], [520, 150, 600, 95]].map(([a, b, c, d], i) => <path key={i} d={`M${a} ${b + 40} Q${(a + c) / 2} ${b} ${c} ${d}`} stroke="#dc2626" strokeWidth="3" fill="none" />)}
      <path d="M455 45 Q470 140 500 240" stroke={C.ophio} strokeWidth="9" fill="none" />
      <ellipse cx="420" cy="230" rx="45" ry="28" fill="#fda4af" stroke="#881337" />
      <text x="40" y="165" fontSize="15" fill="#422006" fontWeight="600">Continent A</text>
      <text x="760" y="165" fontSize="15" fill="#422006" fontWeight="600">Continent B</text>
      <text x="330" y="365" fontSize="13" fill="#7f1d1d">Moho abaissé</text>
      <Hot id="suture" x={480} y={130} {...common} />
      <Hot id="nappes" x={380} y={95} {...common} />
      <Hot id="racine" x={460} y={330} {...common} />
      <Hot id="granite" x={420} y={230} {...common} />
    </svg>
  )
}

export default function Tectonics() {
  const [type, setType] = useState('subduction')
  const [sel, setSel] = useState(null)
  const T = TYPES[type]
  const part = sel && T.parts[sel]
  return (
    <div className="tool-shell">
      <ToolHeader icon="map" title="Explorateur tectonique">Les chaînes de montagnes récentes du programme : cliquez sur les « ? » des coupes schématiques pour explorer chaque structure.</ToolHeader>
      <div className="chip-row" role="tablist">{Object.entries(TYPES).map(([k, t]) => <button key={k} role="tab" aria-selected={type === k} className={`chip ${type === k ? 'active' : ''}`} onClick={() => { setType(k); setSel(null) }}>{t.title} · <span lang="ar">{t.ar}</span></button>)}</div>
      <div className="split">
        <div className="stack">
          <div className="canvas-wrap"><Section type={type} sel={sel} setSel={setSel} /></div>
          <div className={`alert ${part ? 'alert-ok' : 'alert-info'}`} aria-live="polite" style={{ color: 'var(--text)' }}>
            {part ? <><strong>{part[0]} : </strong>{part[1]}</> : 'Cliquez sur un « ? » pour afficher l’explication.'}
          </div>
          <p className="faint" style={{ margin: 0 }}>Coupe schématique, non à l’échelle.</p>
        </div>
        <div className="stack">
          <section className="card stack" style={{ gap: '0.5rem' }}>
            <h2 className="section-title" style={{ margin: 0 }}>{T.title}</h2>
            <p style={{ margin: 0 }}>{T.def}</p>
          </section>
          <section className="card stack" style={{ gap: '0.5rem' }}>
            <h3 className="section-title" style={{ margin: 0, fontSize: '1rem' }}>Indices</h3>
            {T.indices.map(([k, v]) => <p key={k} style={{ margin: 0, fontSize: '0.9rem' }}><strong>{k} :</strong> {v}</p>)}
          </section>
          <section className="card stack" style={{ gap: '0.5rem' }}>
            <h3 className="section-title" style={{ margin: 0, fontSize: '1rem' }}>Exemples</h3>
            {T.examples.map(([k, v]) => <p key={k} style={{ margin: 0, fontSize: '0.9rem' }}><strong>{k} :</strong> {v}</p>)}
          </section>
        </div>
      </div>
      <section className="card" style={{ overflowX: 'auto' }}>
        <h2 className="section-title">Comparer les trois contextes</h2>
        <table className="table">
          <thead><tr><th /><th>Subduction</th><th>Obduction</th><th>Collision</th></tr></thead>
          <tbody>
            <tr><th>Lithosphères</th><td>océanique sous océanique ou continentale</td><td>océanique charriée sur continentale</td><td>continentale contre continentale</td></tr>
            <tr><th>Témoin clé</th><td>plan de Benioff, volcanisme andésitique</td><td>ophiolite complète sur le continent</td><td>suture ophiolitique, nappes, racine crustale</td></tr>
            <tr><th>Métamorphisme</th><td>HP-BT (schiste bleu, éclogite)</td><td>semelle métamorphique</td><td>régional, anatexie</td></tr>
            <tr><th>Exemples</th><td>Andes, Japon</td><td>Oman</td><td>Himalaya, Alpes</td></tr>
          </tbody>
        </table>
      </section>
    </div>
  )
}
