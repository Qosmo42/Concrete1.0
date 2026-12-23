// More lab manipulations: Meselson & Stahl, hemoglobin electrophoresis, Benioff plane, virtual microscope.
import { useMemo, useState } from 'react'
import { REPLICATION_MODELS, meselsonBands, hbBands, hbPhenotype, benioffFoci, fitAngle, MITOSIS_PHASES } from '../lib/manips'

const NOTE = 'Simulation pédagogique : les résultats sont calculés à partir des règles du cours, ce ne sont pas des mesures réelles.'
const pct = (f) => `${Math.round(f * 100)} %`

// =========================================================================== Meselson & Stahl
function CsClTube({ bands, label }) {
  return (
    <figure className="ms-tube" style={{ margin: 0 }}>
      <svg viewBox="0 0 60 200" role="img" aria-label={`${label} : ${bands.map((b) => `${pct(b.fraction)} ${b.density === 1 ? 'lourd' : b.density === 0 ? 'léger' : b.density === 0.5 ? 'hybride' : 'intermédiaire'}`).join(', ')}`}>
        <path d="M12,6 v160 a18,18 0 0 0 36,0 v-160" className="ms-glass" />
        {bands.map((b, i) => {
          const y = 40 + (b.density) * 110  // heavy = lower
          return <rect key={i} x="14" y={y - 3} width="32" height={3 + 6 * b.fraction} rx="2" className="ms-band" />
        })}
      </svg>
      <figcaption className="faint">{label}</figcaption>
    </figure>
  )
}
export function MeselsonLab() {
  const [gen, setGen] = useState(0)
  const [hyp, setHyp] = useState('conservatif')
  const [shown, setShown] = useState(false)
  const real = meselsonBands('semi', gen)
  const pred = meselsonBands(hyp, gen)
  const match = JSON.stringify(real) === JSON.stringify(pred)
  return (
    <section className="card stack">
      <h2 className="section-title" style={{ margin: 0 }}>Expérience de Meselson et Stahl</h2>
      <p className="muted" style={{ margin: 0 }}>Des bactéries cultivées longtemps sur ¹⁵N (ADN lourd) sont transférées sur ¹⁴N. Après chaque génération, on extrait l’ADN et on le centrifuge dans un gradient de CsCl : l’ADN lourd descend plus bas.</p>
      <div className="row" style={{ flexWrap: 'wrap', gap: '1rem', alignItems: 'flex-end' }}>
        <label className="field">Générations sur ¹⁴N
          <select className="input" value={gen} onChange={(e) => { setGen(Number(e.target.value)); setShown(false) }}>
            {[0, 1, 2, 3].map((g) => <option key={g} value={g}>{g === 0 ? 'Génération 0 (avant transfert)' : `Génération ${g}`}</option>)}
          </select>
        </label>
        <label className="field">Mon hypothèse
          <select className="input" value={hyp} onChange={(e) => { setHyp(e.target.value); setShown(false) }}>
            {Object.entries(REPLICATION_MODELS).map(([k, v]) => <option key={k} value={k}>Réplication {v}</option>)}
          </select>
        </label>
        <button className="btn btn-primary btn-sm" onClick={() => setShown(true)}>🧪 Centrifuger</button>
      </div>
      <div className="row" style={{ gap: '2rem', flexWrap: 'wrap' }}>
        <CsClTube bands={pred} label={`Prévu si ${REPLICATION_MODELS[hyp]}`} />
        {shown && <CsClTube bands={real} label="Résultat de l’expérience" />}
        <div className="faint ms-legend"><div>↑ léger (¹⁴N/¹⁴N)</div><div>hybride (¹⁵N/¹⁴N)</div><div>↓ lourd (¹⁵N/¹⁵N)</div></div>
      </div>
      {shown && (
        <div className={`alert ${match ? 'alert-success' : 'alert-error'}`} role="status">
          {gen === 0 ? 'Avant le transfert, tout l’ADN est lourd : les trois hypothèses prévoient la même chose. Passez à la génération 1.'
            : match ? `Le résultat est compatible avec l’hypothèse ${REPLICATION_MODELS[hyp]}.${hyp === 'semi' ? ' Chaque molécule fille garde un brin de la molécule mère et en fabrique un nouveau.' : ''}`
              : `Le résultat contredit l’hypothèse ${REPLICATION_MODELS[hyp]} : ${hyp === 'conservatif' ? 'à la génération 1 on n’observe ni bande lourde ni bande légère, une seule bande hybride.' : 'à la génération 2 on observe deux bandes (hybride et légère), pas une seule bande intermédiaire.'}`}
        </div>
      )}
      <p className="faint" style={{ margin: 0, fontSize: '0.82rem' }}>{NOTE}</p>
    </section>
  )
}

// =========================================================================== hemoglobin electrophoresis
const FAMILY = ['Père', 'Mère', 'Enfant 1', 'Enfant 2']
function familyGenotypes() {
  const pick = (g) => g[Math.floor(Math.random() * 2)]
  const dad = ['AS', 'AS', 'AA', 'AS'][Math.floor(Math.random() * 4)]
  const mum = ['AS', 'AS', 'AS', 'AA'][Math.floor(Math.random() * 4)]
  const kid = () => [pick(dad), pick(mum)].sort().join('')
  return [dad, mum, kid(), kid()]
}
export function HemoglobinLab() {
  const [fam, setFam] = useState(familyGenotypes)
  const [ran, setRan] = useState(false)
  const [ans, setAns] = useState(['', '', '', ''])
  const [checked, setChecked] = useState(false)
  const H = 220
  return (
    <section className="card stack">
      <h2 className="section-title" style={{ margin: 0 }}>Électrophorèse de l’hémoglobine : la drépanocytose</h2>
      <p className="muted" style={{ margin: 0 }}>Une mutation du gène de la chaîne β (codon 6 : GAG → GTG, acide glutamique → valine) donne l’hémoglobine S. Elle a une charge négative de moins : à pH 8,6 elle migre moins loin vers le pôle +. Déposez le sang de la famille et lancez la migration.</p>
      <div className="row" style={{ flexWrap: 'wrap', gap: '1.2rem', alignItems: 'flex-start' }}>
        <svg viewBox={`0 0 ${70 * 6} ${H + 30}`} className="gel-svg wide" role="img" aria-label={ran ? 'Gel après migration' : 'Gel avant migration'}>
          <rect className="gel-bg" x="0" y="0" width={70 * 6} height={H} rx="8" />
          <text className="gel-txt" x="8" y="16">−</text><text className="gel-txt" x="8" y={H - 8}>+</text>
          {['HbA (témoin)', 'HbS (témoin)', ...FAMILY].map((name, i) => {
            const bands = i === 0 ? hbBands('A') : i === 1 ? hbBands('S') : hbBands(fam[i - 2])
            const x = 18 + i * 68
            return (
              <g key={name}>
                <rect className="gel-well" x={x} y="22" width="48" height="6" />
                {ran && bands.map((b) => <rect key={b.hb} className={b.hb === 'S' ? 'gel-band hbs' : 'gel-band'} x={x} y={28 + b.x * (H - 40)} width="48" height="6" rx="2" />)}
                <text className="gel-txt small" x={x + 24} y={H + 16} textAnchor="middle">{name}</text>
              </g>
            )
          })}
        </svg>
        <div className="stack" style={{ gap: '0.4rem', minWidth: '15rem' }}>
          <button className="btn btn-primary btn-sm" onClick={() => setRan(true)}>⚡ Lancer la migration</button>
          {ran && FAMILY.map((n, i) => (
            <label key={n} className="field">{n} : génotype
              <select className="input" value={ans[i]} onChange={(e) => { setAns(ans.map((a, j) => (j === i ? e.target.value : a))); setChecked(false) }}>
                <option value="">—</option><option value="AA">HbA/HbA</option><option value="AS">HbA/HbS</option><option value="SS">HbS/HbS</option>
              </select>
            </label>
          ))}
          {ran && <div className="row"><button className="btn btn-sm" disabled={ans.some((a) => !a)} onClick={() => setChecked(true)}>Vérifier</button><button className="btn btn-sm btn-ghost" onClick={() => { setFam(familyGenotypes()); setRan(false); setAns(['', '', '', '']); setChecked(false) }}>Autre famille</button></div>}
        </div>
      </div>
      {checked && (
        <div className={`alert ${ans.every((a, i) => a === fam[i]) ? 'alert-success' : 'alert-error'}`} role="status">
          {FAMILY.map((n, i) => `${n} : ${fam[i].split('').map((h) => `Hb${h}`).join('/')} → ${hbPhenotype(fam[i])}`).join(' ; ')}.
          {' '}Une seule bande = homozygote ; deux bandes = hétérozygote (les deux allèles s’expriment : codominance au niveau moléculaire).
        </div>
      )}
      <p className="faint" style={{ margin: 0, fontSize: '0.82rem' }}>{NOTE}</p>
    </section>
  )
}

// =========================================================================== Benioff plane
export function BenioffLab() {
  const [seed, setSeed] = useState(() => Math.floor(Math.random() * 1e6))
  const angle = useMemo(() => 25 + (seed % 36), [seed])
  const foci = useMemo(() => benioffFoci(seed, angle), [seed, angle])
  const [placed, setPlaced] = useState([])
  const [guess, setGuess] = useState(30)
  const [checked, setChecked] = useState(false)
  // same scale on both axes (0,72 px per km), so the angle you see is the real dip
  const K = 0.72; const L = 46; const T = 20; const W = L + 700 * K + 10; const H = T + 400 * K + 30
  const X = (x) => L + x * K
  const Z = (z) => T + z * K
  const real = fitAngle(foci)
  const slope = Math.tan((guess * Math.PI) / 180)
  const lineEnd = slope * 700 > 400 ? [400 / slope, 400] : [700, slope * 700]
  return (
    <section className="card stack">
      <h2 className="section-title" style={{ margin: 0 }}>Localiser le plan de Benioff (zone de subduction)</h2>
      <p className="muted" style={{ margin: 0 }}>Placez les foyers des séismes enregistrés (distance à la fosse, profondeur), puis inclinez la droite pour qu’elle passe au mieux par les foyers. L’angle obtenu est le pendage du plan de Benioff.</p>
      <div className="row" style={{ flexWrap: 'wrap', gap: '1rem', alignItems: 'flex-start' }}>
        <div style={{ maxHeight: '20rem', overflow: 'auto' }} tabIndex={0} role="region" aria-label="Tableau des séismes">
          <table className="table tool-grid">
            <thead><tr><th>#</th><th>Distance (km)</th><th>Profondeur (km)</th><th /></tr></thead>
            <tbody>{foci.map((f, i) => (
              <tr key={i}><td>{i + 1}</td><td>{f.x}</td><td>{f.z}</td>
                <td><button className="btn btn-sm" disabled={placed.includes(i)} onClick={() => setPlaced([...placed, i])}>{placed.includes(i) ? '✓' : 'Placer'}</button></td></tr>
            ))}</tbody>
          </table>
          <button className="btn btn-sm btn-ghost" onClick={() => setPlaced(foci.map((_, i) => i))}>Tout placer</button>
        </div>
        <svg viewBox={`0 0 ${W} ${H}`} className="pt-svg" role="img" aria-label={`Coupe : ${placed.length} foyers placés, droite inclinée à ${guess}°`}>
          <rect className="pt-bg" x={L} y={T} width={700 * K} height={400 * K} />
          {[0, 200, 400, 600].map((v) => <text key={`x${v}`} className="pt-txt" x={X(v)} y={T - 6} textAnchor="middle">{v}</text>)}
          {[0, 100, 200, 300, 400].map((v) => <text key={`z${v}`} className="pt-txt" x={L - 6} y={Z(v) + 4} textAnchor="end">{v}</text>)}
          <text className="pt-txt" x={(W + L) / 2} y={H - 8} textAnchor="middle">Distance à la fosse (km) → continent</text>
          <text className="pt-txt" x="12" y={H / 2} textAnchor="middle" transform={`rotate(-90 12 ${H / 2})`}>Profondeur (km)</text>
          <line x1={X(0)} y1={Z(0)} x2={X(lineEnd[0])} y2={Z(lineEnd[1])} className="pt-solidus" />
          {placed.map((i) => <circle key={i} cx={X(foci[i].x)} cy={Z(foci[i].z)} r="5" className="pt-dot" />)}
          <text className="pt-lab small" x={X(0) + 4} y={Z(0) + 14}>fosse</text>
        </svg>
      </div>
      <div className="row" style={{ flexWrap: 'wrap', gap: '1rem', alignItems: 'flex-end' }}>
        <label className="field sim-slider">Inclinaison de la droite : <strong>{guess}°</strong>
          <input type="range" min="10" max="80" value={guess} onChange={(e) => { setGuess(Number(e.target.value)); setChecked(false) }} />
        </label>
        <button className="btn btn-primary btn-sm" disabled={placed.length < 6} onClick={() => setChecked(true)}>Vérifier mon angle</button>
        <button className="btn btn-sm btn-ghost" onClick={() => { setSeed(Math.floor(Math.random() * 1e6)); setPlaced([]); setChecked(false) }}>Autre zone</button>
      </div>
      {placed.length < 6 && <p className="faint" style={{ margin: 0 }}>Placez au moins 6 foyers pour vérifier.</p>}
      {checked && (
        <div className={`alert ${Math.abs(guess - real) <= 5 ? 'alert-success' : 'alert-error'}`} role="status">
          Pendage calculé avec tous les foyers : <strong>≈ {Math.round(real)}°</strong> (votre droite : {guess}°).
          {' '}Les foyers sont de plus en plus profonds en allant vers le continent : la lithosphère océanique plonge sous la plaque chevauchante (subduction).
          {' '}{real < 35 ? 'Pendage faible : subduction plutôt de type chilien (plaque jeune, peu dense).' : real > 50 ? 'Pendage fort : subduction plutôt de type Mariannes (plaque ancienne et dense).' : 'Pendage moyen.'}
        </div>
      )}
      <p className="faint" style={{ margin: 0, fontSize: '0.82rem' }}>{NOTE}</p>
    </section>
  )
}

// =========================================================================== virtual microscope
function CellDraw({ phase, size = 60 }) {
  const c = size / 2
  const chrom = (x, y, rot, k) => <rect key={k} x={x - 1.5} y={y - 5} width="3" height="10" rx="1.5" className="mic-chrom" transform={`rotate(${rot} ${x} ${y})`} />
  const body = <rect x="2" y="2" width={size - 4} height={size - 4} rx="6" className="mic-cell" />
  if (phase === 'interphase') return <>{body}<circle cx={c} cy={c} r="12" className="mic-nucleus" /><circle cx={c + 3} cy={c - 2} r="3" className="mic-nucleolus" /></>
  if (phase === 'prophase') return <>{body}<circle cx={c} cy={c} r="13" className="mic-nucleus faint-n" />{[[-6, -4, 20], [5, -6, -30], [-3, 6, 70], [7, 5, 10]].map(([dx, dy, r], i) => chrom(c + dx, c + dy, r, i))}</>
  if (phase === 'métaphase') return <>{body}{[-9, -3, 3, 9].map((dy, i) => chrom(c, c + dy, 90, i))}<line x1="6" y1={c} x2="14" y2={c} className="mic-spindle" /><line x1={size - 14} y1={c} x2={size - 6} y2={c} className="mic-spindle" /></>
  if (phase === 'anaphase') return <>{body}{[-9, -3, 3, 9].map((dy, i) => chrom(c - 11, c + dy, 70, `a${i}`))}{[-9, -3, 3, 9].map((dy, i) => chrom(c + 11, c + dy, 110, `b${i}`))}</>
  return <>{body}<line x1={c} y1="2" x2={c} y2={size - 2} className="mic-plate" /><circle cx={c - 14} cy={c} r="9" className="mic-nucleus" /><circle cx={c + 14} cy={c} r="9" className="mic-nucleus" /></>
}
function makeField() {
  // in a root tip, most cells are in interphase (the longest phase)
  const weights = [['interphase', 7], ['prophase', 3], ['métaphase', 2], ['anaphase', 1], ['télophase', 2]]
  const bag = weights.flatMap(([p, w]) => Array(w).fill(p))
  const cells = Array.from({ length: 15 }, () => bag[Math.floor(Math.random() * bag.length)])
  for (const p of MITOSIS_PHASES) if (!cells.includes(p)) cells[Math.floor(Math.random() * 15)] = p
  return cells
}
export function MicroscopeLab() {
  const [cells, setCells] = useState(makeField)
  const [zoom, setZoom] = useState(100)
  const [sel, setSel] = useState(null)
  const [answers, setAnswers] = useState({})
  const big = zoom === 400
  const S = big ? 110 : 60
  const good = Object.entries(answers).filter(([i, p]) => cells[i] === p).length
  return (
    <section className="card stack">
      <h2 className="section-title" style={{ margin: 0 }}>Microscope : mitose dans une racine d’oignon</h2>
      <p className="muted" style={{ margin: 0 }}>Observez la lame (méristème coloré au carmin acétique). Cliquez sur une cellule, puis donnez sa phase. Grossissez pour mieux voir les chromosomes.</p>
      <div className="row" style={{ flexWrap: 'wrap' }}>
        {[100, 400].map((z) => <button key={z} className={`btn btn-sm ${zoom === z ? 'btn-primary' : ''}`} aria-pressed={zoom === z} onClick={() => setZoom(z)}>Objectif ×{z / 10} (×{z})</button>)}
        <button className="btn btn-sm btn-ghost" onClick={() => { setCells(makeField()); setAnswers({}); setSel(null) }}>Autre lame</button>
      </div>
      <div className={`mic-field ${big ? 'big' : ''}`}>
        {cells.map((p, i) => (
          <button key={i} className={`mic-btn ${sel === i ? 'sel' : ''} ${answers[i] ? (answers[i] === p ? 'ok' : 'ko') : ''}`} onClick={() => setSel(i)} aria-label={`Cellule ${i + 1}${answers[i] ? ` : vous avez répondu ${answers[i]}` : ''}`}>
            <svg viewBox={`0 0 ${60} ${60}`} width={S} height={S} aria-hidden="true"><CellDraw phase={p} /></svg>
          </button>
        ))}
      </div>
      {sel !== null && (
        <div className="row" style={{ flexWrap: 'wrap' }} role="group" aria-label={`Phase de la cellule ${sel + 1}`}>
          <strong>Cellule {sel + 1} :</strong>
          {MITOSIS_PHASES.map((p) => <button key={p} className="btn btn-sm" onClick={() => { setAnswers({ ...answers, [sel]: p }); setSel(null) }}>{p}</button>)}
        </div>
      )}
      <div className="alert" role="status">
        {Object.keys(answers).length} cellule(s) identifiée(s), {good} juste(s).
        {Object.keys(answers).length >= 5 && ' Remarquez : la plupart des cellules sont en interphase, c’est la phase la plus longue du cycle cellulaire.'}
        {Object.entries(answers).some(([i, p]) => cells[i] !== p) && ' Cases rouges : à revoir (métaphase = chromosomes alignés sur la plaque équatoriale ; anaphase = deux lots qui migrent vers les pôles).'}
      </div>
      <p className="faint" style={{ margin: 0, fontSize: '0.82rem' }}>Dessins schématiques de cellules, pas de vraies photos de lame.</p>
    </section>
  )
}
