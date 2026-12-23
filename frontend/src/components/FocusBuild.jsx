// "Je construis en me concentrant": an SVT object assembles itself piece by piece while a focus
// session runs (progress 0 → 1). Each piece has its name, so the student also revises the structure.
const TAU = Math.PI * 2

function dnaPieces() {
  const pairs = ['A-T', 'G-C', 'T-A', 'C-G', 'G-C', 'A-T', 'T-A', 'G-C', 'C-G', 'A-T', 'G-C', 'T-A', 'A-T', 'C-G', 'G-C', 'T-A']
  const col = { A: '#34d399', T: '#f59e0b', G: '#818cf8', C: '#818cf8' }
  return pairs.map((pair, i) => {
    const y = 20 + i * 16
    const ph = (i / 8) * Math.PI
    const x1 = 120 + 60 * Math.sin(ph); const x2 = 120 - 60 * Math.sin(ph)
    const mid = (x1 + x2) / 2
    const [b1, b2] = pair.split('-')
    return {
      label: `Paire ${b1}–${b2} (${pair === 'A-T' || pair === 'T-A' ? '2' : '3'} liaisons H)`,
      el: (
        <g>
          <line x1={x1} y1={y} x2={mid} y2={y} stroke={col[b1]} strokeWidth="5" strokeLinecap="round" />
          <line x1={mid} y1={y} x2={x2} y2={y} stroke={col[b2]} strokeWidth="5" strokeLinecap="round" />
          <circle cx={x1} cy={y} r="5" className="fb-sugar" /><circle cx={x2} cy={y} r="5" className="fb-sugar" />
          {i > 0 && <>
            <line x1={120 + 60 * Math.sin(((i - 1) / 8) * Math.PI)} y1={y - 16} x2={x1} y2={y} className="fb-backbone" />
            <line x1={120 - 60 * Math.sin(((i - 1) / 8) * Math.PI)} y1={y - 16} x2={x2} y2={y} className="fb-backbone" />
          </>}
        </g>
      ),
    }
  })
}

function cellPieces() {
  const mito = (x, y, r) => (
    <g transform={`translate(${x} ${y}) rotate(${r})`}>
      <ellipse rx="16" ry="8" className="fb-mito" />
      <path d="M-10,0 q3,-6 6,0 t6,0 t6,0" className="fb-cristae" />
    </g>
  )
  return [
    { label: 'Membrane plasmique', el: <ellipse cx="120" cy="140" rx="105" ry="115" className="fb-membrane" /> },
    { label: 'Hyaloplasme (cytoplasme)', el: <ellipse cx="120" cy="140" rx="101" ry="111" className="fb-cyto" /> },
    { label: 'Enveloppe nucléaire', el: <circle cx="120" cy="135" r="38" className="fb-nucleus" /> },
    { label: 'Nucléole', el: <circle cx="128" cy="128" r="11" className="fb-nucleolus" /> },
    { label: 'Chromatine (ADN)', el: <path d="M100,130 q8,-12 16,0 t16,0 M104,148 q6,-8 12,0 t12,0" className="fb-chromatin" /> },
    { label: 'Réticulum endoplasmique', el: <path d="M160,110 q20,10 0,20 q-20,10 0,20 q20,10 0,20" className="fb-er" /> },
    { label: 'Appareil de Golgi', el: <g className="fb-golgi"><path d="M60,200 q25,-12 50,0" /><path d="M62,208 q23,-10 46,0" /><path d="M66,216 q19,-8 38,0" /></g> },
    { label: 'Mitochondrie (respiration)', el: mito(70, 90, -20) },
    { label: 'Mitochondrie', el: mito(175, 200, 30) },
    { label: 'Mitochondrie', el: mito(60, 150, 70) },
    { label: 'Ribosomes (synthèse des protéines)', el: <g className="fb-ribo">{[...Array(14)].map((_, i) => <circle key={i} cx={150 + 30 * Math.cos(i)} cy={170 + 40 * Math.sin(i * 1.7)} r="2.2" />)}</g> },
    { label: 'Centrosome', el: <g className="fb-centro"><rect x="110" y="205" width="12" height="4" /><rect x="124" y="199" width="4" height="12" /></g> },
  ]
}

function mountainPieces() {
  return [
    { label: 'Manteau', el: <rect x="0" y="210" width="240" height="70" className="fb-mantle" /> },
    { label: 'Lithosphère océanique', el: <path d="M0,170 L95,170 L150,250 L135,262 L80,185 L0,185 Z" className="fb-ocean" /> },
    { label: 'Plaque continentale', el: <path d="M95,165 L240,165 L240,205 L150,205 Z" className="fb-conti" /> },
    { label: 'Fosse océanique', el: <path d="M86,170 l9,10 l9,-10" className="fb-line" /> },
    { label: 'Sédiments plissés', el: <path d="M110,165 q10,-14 20,0 t20,0 t20,0" className="fb-folds" /> },
    { label: 'Prisme d’accrétion', el: <path d="M95,165 L120,150 L135,165 Z" className="fb-prism" /> },
    { label: 'Chaîne de montagnes : relief', el: <path d="M120,165 L150,120 L170,140 L190,100 L215,145 L240,130 L240,165 Z" className="fb-relief" /> },
    { label: 'Racine crustale', el: <path d="M150,205 q40,40 80,0" className="fb-root" /> },
    { label: 'Magma (fusion partielle)', el: <g className="fb-magma"><circle cx="150" cy="215" r="6" /><circle cx="160" cy="195" r="5" /><circle cx="168" cy="178" r="4" /></g> },
    { label: 'Volcans (magmatisme)', el: <path d="M164,108 l6,-12 l6,12" className="fb-volcano" /> },
    { label: 'Foyers des séismes (plan de Benioff)', el: <g className="fb-quake">{[[110, 190], [125, 210], [138, 232]].map(([x, y]) => <circle key={x} cx={x} cy={y} r="3.5" />)}</g> },
  ]
}

function mitoPieces() {
  return [
    { label: 'Membrane externe', el: <ellipse cx="120" cy="140" rx="105" ry="60" className="fb-mito-out" /> },
    { label: 'Espace intermembranaire', el: <ellipse cx="120" cy="140" rx="98" ry="53" className="fb-mito-ims" /> },
    { label: 'Membrane interne', el: <ellipse cx="120" cy="140" rx="92" ry="47" className="fb-mito-in" /> },
    { label: 'Matrice (cycle de Krebs)', el: <ellipse cx="120" cy="140" rx="90" ry="45" className="fb-mito-matrix" /> },
    ...[0, 1, 2, 3, 4, 5].map((i) => ({
      label: 'Crête mitochondriale (chaîne respiratoire)',
      el: <path d={`M${50 + i * 28},${i % 2 ? 187 : 93} v${i % 2 ? -32 : 32}`} className="fb-crest" />,
    })),
    { label: 'ATP synthase', el: <g className="fb-atpase">{[60, 116, 172].map((x) => <circle key={x} cx={x + 6} cy="110" r="4" />)}</g> },
    { label: 'ADN mitochondrial', el: <circle cx="140" cy="150" r="9" className="fb-mtdna" /> },
    { label: 'ATP produit !', el: <text x="120" y="232" textAnchor="middle" className="fb-atp">ATP ✦ ATP ✦ ATP</text> },
  ]
}

export const BUILDS = {
  adn: { label: 'Double hélice d’ADN', make: dnaPieces },
  cellule: { label: 'Cellule animale', make: cellPieces },
  montagne: { label: 'Chaîne de montagnes (subduction)', make: mountainPieces },
  mito: { label: 'Mitochondrie', make: mitoPieces },
}

export default function FocusBuild({ kind, progress, broken = false }) {
  const pieces = (BUILDS[kind] || BUILDS.adn).make()
  const n = pieces.length
  const done = Math.min(n, progress * n)
  const shown = Math.floor(done)
  const current = pieces[Math.min(n - 1, shown)]
  return (
    <figure className={`fb ${broken ? 'broken' : ''} ${progress >= 1 ? 'complete' : ''}`} style={{ margin: 0 }}>
      <svg viewBox="0 0 240 280" className="fb-svg" role="img" aria-label={`${BUILDS[kind]?.label} : ${shown} pièce(s) sur ${n}`}>
        {pieces.map((p, i) => (i < shown || (i === shown && done > shown)) && (
          <g key={i} style={{ opacity: i < shown ? 1 : done - shown }} className="fb-piece">{p.el}</g>
        ))}
        {progress >= 1 && [...Array(10)].map((_, i) => <circle key={`s${i}`} className="fb-spark" cx={120 + 100 * Math.cos((i / 10) * TAU)} cy={140 + 110 * Math.sin((i / 10) * TAU)} r="3" style={{ animationDelay: `${i * 0.08}s` }} />)}
      </svg>
      <figcaption className="faint" aria-live="polite">
        {progress >= 1 ? `✨ ${BUILDS[kind]?.label} terminée : bravo !` : progress > 0 ? `En construction : ${current.label}` : 'Lancez la session : la construction commence.'}
      </figcaption>
    </figure>
  )
}
