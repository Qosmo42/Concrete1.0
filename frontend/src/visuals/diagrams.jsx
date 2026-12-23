// Schematic diagrams for the labelling workshop (viewBox 600 × 400).
// Each target has `point` (the structure) and `zone` (where the label goes); a leader line joins them.
// Simplified teaching diagrams, not to scale.

const S = { stroke: '#94a3b8', strokeWidth: 2, fill: 'none' }

function Mitochondrie() {
  const innerY = (x, sign) => 200 + sign * 100 * Math.sqrt(Math.max(0, 1 - ((x - 300) / 210) ** 2))
  const folds = []
  for (let x = 140; x <= 460; x += 64) {
    const top = innerY(x, -1)
    const bot = innerY(x + 32, 1)
    folds.push(<path key={`t${x}`} d={`M${x - 8} ${top} L${x - 8} ${top + 58} Q${x} ${top + 70} ${x + 8} ${top + 58} L${x + 8} ${top}`} fill="#0f172a" stroke="#818cf8" strokeWidth="3" />)
    if (x + 32 < 470) folds.push(<path key={`b${x}`} d={`M${x + 24} ${bot} L${x + 24} ${bot - 58} Q${x + 32} ${bot - 70} ${x + 40} ${bot - 58} L${x + 40} ${bot}`} fill="#0f172a" stroke="#818cf8" strokeWidth="3" />)
  }
  return (
    <g>
      <ellipse cx="300" cy="200" rx="232" ry="122" fill="#0f172a" stroke="#38bdf8" strokeWidth="4" />
      <ellipse cx="300" cy="200" rx="210" ry="100" fill="#134e4a" fillOpacity="0.55" stroke="#818cf8" strokeWidth="3" />
      {folds}
      {[[230, 200], [370, 195], [300, 230]].map(([x, y]) => <circle key={x} cx={x} cy={y} r="3" fill="#a5f3fc" />)}
    </g>
  )
}

function Sarcomere() {
  const actinY = [150, 190, 230, 270]
  const myoY = [170, 210, 250]
  return (
    <g>
      {[80, 520].map((x) => <line key={x} x1={x} x2={x} y1="120" y2="300" stroke="#f8fafc" strokeWidth="5" />)}
      {actinY.map((y) => (
        <g key={y}>
          <line x1="80" x2="240" y1={y} y2={y} stroke="#38bdf8" strokeWidth="3" />
          <line x1="360" x2="520" y1={y} y2={y} stroke="#38bdf8" strokeWidth="3" />
        </g>
      ))}
      {myoY.map((y) => (
        <g key={y}>
          <line x1="170" x2="430" y1={y} y2={y} stroke="#f472b6" strokeWidth="9" strokeLinecap="round" />
          {[180, 200, 220, 380, 400, 420].map((x) => <line key={x} x1={x} x2={x + (x < 300 ? -6 : 6)} y1={y} y2={y - 8} stroke="#f472b6" strokeWidth="2" />)}
        </g>
      ))}
      <path d="M170 318 v8 h260 v-8" {...S} />
      <path d="M80 318 v8 h90 v-8" {...S} />
      <path d="M240 102 v-8 h120 v8" {...S} />
    </g>
  )
}

function Adn() {
  const rungs = [90, 150, 210, 270, 330]
  const pairs = [['A', 'T'], ['G', 'C'], ['T', 'A'], ['C', 'G'], ['A', 'T']]
  const col = { A: '#34D399', T: '#F59E0B', G: '#818cf8', C: '#818CF8' }
  return (
    <g>
      {[200, 400].map((x) => <line key={x} x1={x} x2={x} y1="70" y2="350" stroke="#475569" strokeWidth="3" />)}
      {rungs.map((y, i) => (
        <g key={y}>
          {[200, 400].map((x) => <polygon key={x} points={`${x},${y - 12} ${x + 11},${y - 4} ${x + 7},${y + 10} ${x - 7},${y + 10} ${x - 11},${y - 4}`} fill="#fbbf24" />)}
          {[200, 400].map((x) => <circle key={`p${x}`} cx={x} cy={y + 30} r="8" fill="#f87171" />)}
          <rect x="212" y={y - 8} width="78" height="16" rx="3" fill={col[pairs[i][0]]} />
          <rect x="310" y={y - 8} width="78" height="16" rx="3" fill={col[pairs[i][1]]} />
          <line x1="290" x2="310" y1={y - 3} y2={y - 3} stroke="#e2e8f0" strokeDasharray="3 3" />
          <line x1="290" x2="310" y1={y + 3} y2={y + 3} stroke="#e2e8f0" strokeDasharray="3 3" />
          <text x="251" y={y + 4} textAnchor="middle" fill="#0f172a" fontSize="11" fontWeight="700">{pairs[i][0]}</text>
          <text x="349" y={y + 4} textAnchor="middle" fill="#0f172a" fontSize="11" fontWeight="700">{pairs[i][1]}</text>
        </g>
      ))}
      <rect x="302" y="258" width="122" height="52" rx="8" fill="none" stroke="#e2e8f0" strokeDasharray="5 4" />
    </g>
  )
}

function Anticorps() {
  return (
    <g strokeLinecap="round" fill="none">
      <path d="M290 370 L290 220 L160 80" stroke="#60a5fa" strokeWidth="12" />
      <path d="M310 370 L310 220 L440 80" stroke="#60a5fa" strokeWidth="12" />
      <path d="M236 196 L130 92" stroke="#a78bfa" strokeWidth="10" />
      <path d="M364 196 L470 92" stroke="#a78bfa" strokeWidth="10" />
      <path d="M160 80 L190 112" stroke="#f472b6" strokeWidth="13" />
      <path d="M130 92 L158 120" stroke="#f472b6" strokeWidth="11" />
      <path d="M440 80 L410 112" stroke="#f472b6" strokeWidth="13" />
      <path d="M470 92 L442 120" stroke="#f472b6" strokeWidth="11" />
      <line x1="290" x2="310" y1="232" y2="232" stroke="#facc15" strokeWidth="4" />
      <line x1="290" x2="310" y1="246" y2="246" stroke="#facc15" strokeWidth="4" />
      <line x1="226" x2="244" y1="166" y2="184" stroke="#facc15" strokeWidth="3" transform="rotate(90 235 175)" />
      <line x1="356" x2="374" y1="166" y2="184" stroke="#facc15" strokeWidth="3" transform="rotate(90 365 175)" />
    </g>
  )
}

function Subduction() {
  const dip = (35 * Math.PI) / 180
  const end = [330 + 300 * Math.cos(dip), 140 + 300 * Math.sin(dip)]
  return (
    <g>
      <rect x="0" y="0" width="600" height="400" fill="#7c2d12" opacity="0.25" />
      <rect x="0" y="100" width="330" height="40" fill="#1d4ed8" opacity="0.45" />
      <path d={`M0 140 L330 140 L${end[0]} ${end[1]} L${end[0] - 30 * Math.sin(dip)} ${end[1] + 30 * Math.cos(dip)} L320 170 L0 170 Z`} fill="#475569" />
      <path d="M330 140 L360 104 L600 96 L600 210 L470 215 L380 182 Z" fill="#a16207" />
      <path d="M455 102 L470 70 L485 101 Z" fill="#78350f" />
      <circle cx="470" cy="62" r="7" fill="#f97316" />
      <path d="M470 102 Q462 170 474 245" stroke="#f97316" strokeWidth="4" fill="none" strokeDasharray="6 5" />
      {[[380, 186], [420, 214], [460, 242], [500, 270], [540, 298]].map(([x, y]) => <circle key={x} cx={x} cy={y} r="5" fill="#ef4444" />)}
      <path d="M60 155 l50 0 m-10 -7 l10 7 l-10 7" stroke="#facc15" strokeWidth="3" fill="none" />
    </g>
  )
}

export const DIAGRAM_DEFS = {
  mitochondrie: {
    draw: Mitochondrie,
    targets: [
      { id: 'ext', label: 'Membrane externe', point: [70, 210], zone: [62, 120] },
      { id: 'int', label: 'Membrane interne', point: [509, 205], zone: [540, 120] },
      { id: 'esp', label: 'Espace intermembranaire', point: [300, 89], zone: [300, 30] },
      { id: 'cre', label: 'Crête mitochondriale', point: [204, 150], zone: [150, 370] },
      { id: 'mat', label: 'Matrice', point: [330, 215], zone: [440, 370] },
    ],
  },
  sarcomere: {
    draw: Sarcomere,
    targets: [
      { id: 'z', label: 'Strie Z', point: [520, 125], zone: [545, 60] },
      { id: 'act', label: 'Filament d’actine', point: [120, 150], zone: [110, 60] },
      { id: 'myo', label: 'Filament de myosine', point: [420, 250], zone: [545, 250] },
      { id: 'h', label: 'Zone H', point: [300, 94], zone: [330, 40] },
      { id: 'a', label: 'Bande A', point: [300, 326], zone: [330, 370] },
      { id: 'i', label: 'Bande I', point: [125, 326], zone: [110, 370] },
    ],
  },
  adn: {
    draw: Adn,
    targets: [
      { id: 'p', label: 'Groupement phosphate', point: [192, 120], zone: [80, 120] },
      { id: 's', label: 'Désoxyribose', point: [190, 210], zone: [80, 210] },
      { id: 'b', label: 'Base azotée', point: [250, 150], zone: [300, 30] },
      { id: 'h', label: 'Liaisons hydrogène', point: [300, 330], zone: [300, 380] },
      { id: 'n', label: 'Nucléotide', point: [424, 284], zone: [525, 284] },
    ],
  },
  anticorps: {
    draw: Anticorps,
    targets: [
      { id: 'lourde', label: 'Chaîne lourde', point: [290, 330], zone: [150, 330] },
      { id: 'legere', label: 'Chaîne légère', point: [440, 120], zone: [545, 190] },
      { id: 'site', label: 'Site de fixation de l’antigène', point: [150, 95], zone: [150, 30] },
      { id: 'const', label: 'Région constante', point: [310, 320], zone: [460, 330] },
      { id: 'pont', label: 'Pont disulfure', point: [310, 239], zone: [460, 260] },
    ],
  },
  subduction: {
    draw: Subduction,
    targets: [
      { id: 'lo', label: 'Lithosphère océanique', point: [150, 160], zone: [120, 230] },
      { id: 'fosse', label: 'Fosse océanique', point: [332, 140], zone: [300, 40] },
      { id: 'lc', label: 'Lithosphère continentale', point: [540, 150], zone: [520, 370] },
      { id: 'asth', label: 'Asthénosphère', point: [220, 320], zone: [110, 370] },
      { id: 'volcan', label: 'Volcan (magmatisme)', point: [470, 72], zone: [545, 40] },
      { id: 'seismes', label: 'Foyers des séismes', point: [460, 242], zone: [320, 300] },
    ],
  },
}
