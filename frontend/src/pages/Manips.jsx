// Laboratoire interactif : the student chooses the steps and reagents; the result follows from the
// rules of the course (lib/manips.js). Simulations for understanding, not real measurements.
import { useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { LineChart } from '../visuals/simulations'
import {
  DNA_ACTIONS, dnaResult, yeastRun, myogram, THRESHOLD_V, GROUPS, agglutinates, ANTIGENS, SERA, ouchterlony,
} from '../lib/manips'
import './pages.css'
import './tools.css'
import './manips.css'
import { SaveResultButton } from './Labo'
import { MeselsonLab, HemoglobinLab, BenioffLab, MicroscopeLab } from './Manips2'

const NOTE = 'Simulation pédagogique : les résultats sont calculés à partir des règles du cours, ce ne sont pas des mesures réelles.'

// =========================================================================== DNA extraction
function Tube({ steps, result }) {
  const ids = steps.map((s) => s.id)
  const alcohol = ids.includes('alcool_froid') || ids.includes('alcool_tiede')
  const crushed = ids.includes('ecraser')
  const filtered = ids.includes('filtrer')
  const foam = steps.some((s) => s.id === 'detergent' && s.amount === 'trop')
  const liquid = ids.some((i) => ['sel', 'detergent', 'ananas'].includes(i))
  const n = result?.visible ? Math.round(result.yield / 9) + 2 : 0
  const short = result?.filaments === 'courts et cassés'
  const strands = Array.from({ length: n }, (_, i) => {
    const x = 70 + ((i * 37) % 60)
    const len = short ? 10 : 26 + ((i * 13) % 18)
    return <path key={i} className="tube-dna" d={`M${x},${118 - (i % 3) * 6} q6,-${len / 2} -2,-${len} q-6,-${len / 3} 3,-${len / 1.4}`} />
  })
  return (
    <svg viewBox="0 0 200 260" className="tube-svg" role="img" aria-label={result ? `Tube : ${result.visible ? `pelote d’ADN visible, filaments ${result.filaments}` : 'aucun ADN visible'}` : 'Tube à essai'}>
      <path className="tube-glass" d="M60,20 v200 a40,40 0 0 0 80,0 v-200" />
      {(liquid || crushed) && <path className={`tube-liquid ${crushed && !filtered ? 'pulp' : ''}`} d="M62,130 v90 a38,38 0 0 0 76,0 v-90 z" />}
      {crushed && !filtered && Array.from({ length: 14 }, (_, i) => <circle key={i} className="tube-debris" cx={70 + ((i * 23) % 60)} cy={150 + ((i * 17) % 80)} r={2 + (i % 3)} />)}
      {foam && <rect className="tube-foam" x="62" y="112" width="76" height="18" rx="6" />}
      {alcohol && <rect className="tube-alcohol" x="62" y="60" width="76" height={foam ? 52 : 70} />}
      {strands}
      <line className="tube-rim" x1="52" y1="20" x2="148" y2="20" />
    </svg>
  )
}

function DnaLab() {
  const [steps, setSteps] = useState([])
  const [amounts, setAmounts] = useState({ sel: 'bon', detergent: 'bon' })
  const [observed, setObserved] = useState(false)
  const result = useMemo(() => (observed ? dnaResult(steps) : null), [observed, steps])
  const add = (id) => {
    if (steps.some((s) => s.id === id)) return
    setSteps([...steps, { id, amount: amounts[id] }]); setObserved(false)
  }
  return (
    <section className="card stack">
      <h2 className="section-title" style={{ margin: 0 }}>Extraction de l’ADN de la banane</h2>
      <p className="muted" style={{ margin: 0 }}>C’est vous qui choisissez : les étapes, l’ordre et les quantités. Puis observez le tube. Une erreur ? Le résultat change et on vous explique pourquoi.</p>
      <div className="manip-layout">
        <div className="stack" style={{ gap: '0.5rem' }}>
          <strong>Paillasse</strong>
          {Object.entries(DNA_ACTIONS).map(([id, a]) => {
            const done = steps.some((s) => s.id === id)
            return (
              <div key={id} className="manip-action">
                <button className="btn btn-sm" disabled={done} onClick={() => add(id)} aria-label={`${a.label}${a.amounts ? ` (${a.amounts[amounts[id]]})` : ''}`}>
                  <span aria-hidden="true">{a.icon}</span> {a.label}{done ? ' ✓' : ''}
                </button>
                {a.amounts && !done && (
                  <select className="input manip-amount" value={amounts[id]} aria-label={`Quantité : ${a.label}`} onChange={(e) => setAmounts({ ...amounts, [id]: e.target.value })}>
                    {Object.entries(a.amounts).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                  </select>
                )}
              </div>
            )
          })}
        </div>
        <div className="stack" style={{ alignItems: 'center', gap: '0.5rem' }}>
          <Tube steps={steps} result={result} />
          <div className="row" style={{ flexWrap: 'wrap', justifyContent: 'center' }}>
            <button className="btn btn-primary btn-sm" disabled={!steps.length} onClick={() => setObserved(true)}>🔍 Observer le tube</button>
            <button className="btn btn-sm" disabled={!steps.length} onClick={() => { setSteps(steps.slice(0, -1)); setObserved(false) }}>↶ Annuler</button>
            <button className="btn btn-sm btn-ghost" onClick={() => { setSteps([]); setObserved(false) }}>Recommencer</button>
          </div>
        </div>
        <div className="stack" style={{ gap: '0.5rem' }}>
          <strong>Mon protocole</strong>
          {steps.length === 0 ? <p className="faint" style={{ margin: 0 }}>Aucune étape pour l’instant.</p> : (
            <ol className="manip-steps">{steps.map((s) => <li key={s.id}>{DNA_ACTIONS[s.id].label}{s.amount && DNA_ACTIONS[s.id].amounts ? ` : ${DNA_ACTIONS[s.id].amounts[s.amount]}` : ''}</li>)}</ol>
          )}
        </div>
      </div>
      {result && (
        <div className="stack" role="status" style={{ gap: '0.5rem' }}>
          <div className="row" style={{ flexWrap: 'wrap', gap: '1rem' }}>
            <span>Quantité d’ADN récupérée : <strong>{result.yield} %</strong></span>
            <span>Pureté : <strong>{result.purity}</strong></span>
            <span>Filaments : <strong>{result.filaments}</strong></span>
          </div>
          <div className="manip-meter" aria-hidden="true"><span style={{ width: `${result.yield}%` }} /></div>
          <ul className="manip-notes">{result.notes.map((n, i) => <li key={i} className={n.ok ? 'ok' : 'ko'}>{n.ok ? '✓' : '✗'} {n.text}</li>)}</ul>
        </div>
      )}
    </section>
  )
}

// =========================================================================== yeasts
function YeastLab() {
  const [air, setAir] = useState(true)
  const [glucose, setGlucose] = useState('t5')
  const [temp, setTemp] = useState(35)
  const [run, setRun] = useState(null)
  const [tests, setTests] = useState({})
  const start = () => { setRun(yeastRun({ air, glucose, temp })); setTests({}) }
  return (
    <section className="card stack">
      <h2 className="section-title" style={{ margin: 0 }}>Levures : respiration ou fermentation ? (ExAO)</h2>
      <p className="muted" style={{ margin: 0 }}>Suspension de levures dans un bioréacteur fermé, avec sondes O₂ et CO₂. Choisissez les conditions, lancez 20 minutes d’enregistrement, puis faites les tests.</p>
      <div className="row" style={{ flexWrap: 'wrap', gap: '1rem', alignItems: 'flex-end' }}>
        <label className="field">Milieu
          <select className="input" value={air ? 'air' : 'ana'} onChange={(e) => setAir(e.target.value === 'air')}>
            <option value="air">Aéré (riche en O₂)</option><option value="ana">Sans O₂ (anaérobie)</option>
          </select>
        </label>
        <label className="field">Glucose
          <select className="input" value={glucose} onChange={(e) => setGlucose(e.target.value)}>
            <option value="debut">Dès le début</option><option value="t5">Injecté à t = 5 min</option><option value="aucun">Pas de glucose</option>
          </select>
        </label>
        <label className="field">Température
          <select className="input" value={temp} onChange={(e) => setTemp(Number(e.target.value))}>
            {[5, 20, 35, 60].map((t) => <option key={t} value={t}>{t} °C</option>)}
          </select>
        </label>
        <button className="btn btn-primary" onClick={start}>▶ Lancer l’enregistrement</button>
      </div>
      {run && (
        <>
          <div className="manip-charts">
            <div><strong>O₂ dissous (mg/L)</strong><LineChart series={[{ name: 'O₂', points: run.O2, color: '#818cf8' }]} xMax={20} yMax={9} xLabel="Temps (min)" yLabel="O₂ (mg/L)" markers={glucose === 't5' ? [{ x: 5, label: 'glucose' }] : []} height={220} /></div>
            <div><strong>CO₂ et éthanol (unités relatives)</strong><LineChart series={[{ name: 'CO₂', points: run.CO2, color: '#f472b6' }, { name: 'éthanol', points: run.ETH, color: '#a3e635' }]} xMax={20} yMax={Math.max(4, Math.ceil(Math.max(run.CO2.at(-1)[1], run.ETH.at(-1)[1])))} xLabel="Temps (min)" yLabel="CO₂ / éthanol" markers={glucose === 't5' ? [{ x: 5, label: 'glucose' }] : []} height={220} /></div>
          </div>
          <p className="faint" style={{ margin: 0 }}><span style={{ color: '#f472b6' }}>━</span> CO₂ <span style={{ color: '#a3e635' }}>━</span> éthanol</p>
          <div className="row" style={{ flexWrap: 'wrap' }}>
            <button className="btn btn-sm" onClick={() => setTests({ ...tests, chaux: true })}>🧪 Test à l’eau de chaux</button>
            <button className="btn btn-sm" onClick={() => setTests({ ...tests, dichro: true })}>🧪 Test au dichromate de potassium</button>
          </div>
          {tests.chaux && <div className="alert" role="status">Eau de chaux : <strong>{run.limewater ? 'elle se trouble → du CO₂ a été dégagé' : 'reste limpide → pas (ou très peu) de CO₂'}</strong>.</div>}
          {tests.dichro && <div className="alert" role="status">Dichromate : <strong>{run.ethanol ? 'orange → vert : présence d’éthanol' : 'reste orange : pas d’éthanol'}</strong>.</div>}
          <div className="alert alert-success" role="status">
            {run.dead ? 'À 60 °C les enzymes des levures sont dénaturées : aucune activité, ni respiration ni fermentation.'
              : glucose === 'aucun' ? 'Sans glucose, les levures n’ont presque pas de substrat : activité très faible.'
                : run.respired && run.fermented ? 'Respiration d’abord (O₂ consommé, CO₂ rejeté), puis quand l’O₂ est épuisé les levures passent à la fermentation alcoolique (CO₂ + éthanol, sans O₂).'
                  : run.respired ? `Respiration cellulaire : O₂ consommé et CO₂ rejeté (QR ≈ 1 avec le glucose)${temp < 35 ? ' ; plus lente à basse température.' : '.'}`
                    : run.fermented ? 'Fermentation alcoolique : sans O₂, le glucose est dégradé en éthanol + CO₂ (2 ATP seulement par glucose).'
                      : 'Activité très faible dans ces conditions.'}
          </div>
        </>
      )}
      <p className="faint" style={{ margin: 0, fontSize: '0.82rem' }}>{NOTE}</p>
    </section>
  )
}

// =========================================================================== muscle
function MuscleLab() {
  const [volts, setVolts] = useState(5)
  const [hz, setHz] = useState(1)
  const [fatigue, setFatigue] = useState(false)
  const seconds = fatigue ? 3 : 1
  const r = useMemo(() => myogram({ volts, hz, seconds, fatigue }), [volts, hz, seconds, fatigue])
  return (
    <section className="card stack">
      <h2 className="section-title" style={{ margin: 0 }}>Muscle gastrocnémien de grenouille : myogramme</h2>
      <p className="muted" style={{ margin: 0 }}>Réglez l’intensité et la fréquence des stimulations électriques : secousse isolée, tétanos imparfait, tétanos parfait, recrutement des fibres et fatigue.</p>
      <div className="row" style={{ flexWrap: 'wrap', gap: '1.2rem' }}>
        <label className="field sim-slider">Intensité : <strong>{volts.toFixed(1).replace('.', ',')} V</strong> (seuil {String(THRESHOLD_V).replace('.', ',')} V)
          <input type="range" min="0" max="8" step="0.5" value={volts} onChange={(e) => setVolts(Number(e.target.value))} />
        </label>
        <label className="field sim-slider">Fréquence : <strong>{hz} stimulation(s) / s</strong>
          <input type="range" min="1" max="60" step="1" value={hz} onChange={(e) => setHz(Number(e.target.value))} />
        </label>
        <label className="row" style={{ gap: '0.4rem' }}><input type="checkbox" checked={fatigue} onChange={(e) => setFatigue(e.target.checked)} /> Stimulation prolongée (fatigue)</label>
      </div>
      <LineChart series={[{ name: 'tension', points: r.pts, color: '#818cf8' }]} xMax={seconds * 1000} yMax={4} xLabel="Temps (ms)" yLabel="Amplitude"
        markers={r.stims.length <= 6 ? r.stims.map((s, i) => ({ x: Math.round(s * 1000), label: i === 0 ? 'stimulation' : '' })) : []} />
      <div className="alert alert-success" role="status">
        <strong>{r.kind[0].toUpperCase() + r.kind.slice(1)}.</strong>{' '}
        {r.A > 0 && r.A < 1 && 'Toutes les fibres ne sont pas recrutées : augmentez l’intensité pour une amplitude plus grande. '}
        {hz <= 4 && r.A > 0 && 'Chaque secousse montre un temps de latence (~10 ms), une phase de contraction (~40 ms) puis une phase de relâchement plus longue. '}
        {hz > 4 && r.A > 0 && 'Les secousses s’ajoutent avant le relâchement complet (sommation). '}
        {fatigue && r.A > 0 && 'Avec la fatigue, l’amplitude diminue : les réserves d’ATP et de phosphocréatine baissent.'}
      </div>
      <p className="faint" style={{ margin: 0, fontSize: '0.82rem' }}>{NOTE}</p>
    </section>
  )
}

// =========================================================================== blood groups
const SERUMS = ['anti-A', 'anti-B', 'anti-D']
function Drop({ serum, group }) {
  const clump = serum && agglutinates(group, serum)
  const dots = Array.from({ length: 40 }, (_, i) => {
    const a = i * 2.39996; const rr = 8 + 26 * Math.sqrt((i + 0.5) / 40)
    let x = 50 + rr * Math.cos(a); let y = 50 + rr * Math.sin(a)
    if (clump) { const c = i % 4; x = [36, 62, 44, 60][c] + (x - 50) * 0.25; y = [38, 40, 62, 62][c] + (y - 50) * 0.25 }
    return <circle key={i} cx={x} cy={y} r="2.6" className="blood-cell" />
  })
  return (
    <svg viewBox="0 0 100 100" className="drop-svg" role="img" aria-label={serum ? `${serum} : ${clump ? 'agglutination' : 'pas d’agglutination'}` : 'Goutte de sang sans sérum'}>
      <circle cx="50" cy="50" r="46" className="drop-well" />
      {dots}
    </svg>
  )
}
function BloodLab() {
  const [group, setGroup] = useState(() => GROUPS[Math.floor(Math.random() * GROUPS.length)])
  const [wells, setWells] = useState([null, null, null])
  const [answer, setAnswer] = useState('')
  const [checked, setChecked] = useState(false)
  const reset = () => { setGroup(GROUPS[Math.floor(Math.random() * GROUPS.length)]); setWells([null, null, null]); setAnswer(''); setChecked(false) }
  return (
    <section className="card stack">
      <h2 className="section-title" style={{ margin: 0 }}>Déterminer un groupe sanguin (marqueurs du soi)</h2>
      <p className="muted" style={{ margin: 0 }}>Trois gouttes du sang d’un patient inconnu. Ajoutez un sérum dans chaque goutte : les anticorps agglutinent les hématies qui portent l’antigène correspondant.</p>
      <div className="blood-plate">
        {wells.map((s, i) => (
          <div key={i} className="stack" style={{ alignItems: 'center', gap: '0.3rem' }}>
            <Drop serum={s} group={group} />
            <select className="input" value={s || ''} aria-label={`Sérum de la goutte ${i + 1}`} onChange={(e) => setWells(wells.map((w, j) => (j === i ? e.target.value || null : w)))}>
              <option value="">Goutte {i + 1} : choisir un sérum</option>
              {SERUMS.map((x) => <option key={x} value={x}>Sérum {x}</option>)}
            </select>
          </div>
        ))}
      </div>
      <div className="row" style={{ flexWrap: 'wrap' }}>
        <label className="field">Groupe du patient
          <select className="input" value={answer} onChange={(e) => { setAnswer(e.target.value); setChecked(false) }}>
            <option value="">—</option>{GROUPS.map((g) => <option key={g} value={g}>{g.replace('+', ' Rh+').replace('-', ' Rh−')}</option>)}
          </select>
        </label>
        <button className="btn btn-primary btn-sm" disabled={!answer} onClick={() => setChecked(true)}>Vérifier</button>
        <button className="btn btn-sm" onClick={reset}>Nouveau patient</button>
      </div>
      {checked && (
        <div className={`alert ${answer === group ? 'alert-success' : 'alert-error'}`} role="status">
          {answer === group ? '✅ Juste. ' : `❌ Non : ce patient est ${group.replace('+', ' Rh+').replace('-', ' Rh−')}. `}
          Ses hématies portent {['A', 'B'].filter((x) => group.includes(x)).map((x) => `l’antigène ${x}`).join(' et ') || 'ni l’antigène A ni l’antigène B'}
          {group.endsWith('+') ? ' et l’antigène D (Rhésus +)' : ', pas d’antigène D (Rhésus −)'}.
        </div>
      )}
      <p className="faint" style={{ margin: 0, fontSize: '0.82rem' }}>{NOTE}</p>
    </section>
  )
}

// =========================================================================== Ouchterlony
function OuchterlonyLab() {
  const [serum, setSerum] = useState('mix')
  const [wells, setWells] = useState(['albH', 'albH', 'ova', 'hb', 'ova', 'eau'])
  const [done, setDone] = useState(false)
  const res = useMemo(() => ouchterlony(serum, wells), [serum, wells])
  const C = 150; const R = 95
  const ang = (i) => (-90 + i * 60) * (Math.PI / 180)
  const pt = (i, d) => [C + d * Math.cos(ang(i)), C + d * Math.sin(ang(i))]
  // A precipitation line is an arc around the antigen well, between that well and S. Lines of
  // neighbouring wells meet: they join (identity) or cross and keep going (non-identity).
  const rho = (ag) => R * (0.5 + 0.25 * ANTIGENS[ag].radius)
  const meet = (i, j) => { // intersection of the two circles, the point nearer to S
    const [x1, y1] = pt(i, R); const [x2, y2] = pt(j, R)
    const r1 = rho(wells[i]); const r2 = wells[j] ? rho(wells[j]) : r1
    const d = Math.hypot(x2 - x1, y2 - y1)
    const a = (r1 * r1 - r2 * r2 + d * d) / (2 * d); const h = Math.sqrt(Math.max(0, r1 * r1 - a * a))
    const mx = x1 + (a * (x2 - x1)) / d; const my = y1 + (a * (y2 - y1)) / d
    const c1 = [mx + (h * (y2 - y1)) / d, my - (h * (x2 - x1)) / d]; const c2 = [mx - (h * (y2 - y1)) / d, my + (h * (x2 - x1)) / d]
    return Math.hypot(c1[0] - C, c1[1] - C) < Math.hypot(c2[0] - C, c2[1] - C) ? c1 : c2
  }
  const relation = (i, j) => res.pairs.find((p) => (p.i === i && p.j === j) || (p.i === j && p.j === i))?.relation
  const arcFor = (i) => {
    const [cx, cy] = pt(i, R); const r = rho(wells[i])
    const base = Math.atan2(C - cy, C - cx)
    const lim = (j) => {
      const [mx, my] = meet(i, j)
      let t = Math.atan2(my - cy, mx - cx)
      while (t - base > Math.PI) t -= 2 * Math.PI
      while (t - base < -Math.PI) t += 2 * Math.PI
      const rel = relation(i, j)
      if (!rel) return base + (t - base) * 0.7           // alone on this side: a shorter arc
      return rel.startsWith('identité') ? t : t + Math.sign(t - base) * 0.3   // join, or cross and go on
    }
    const ends = [lim((i + 5) % 6), lim((i + 1) % 6)].sort((x, y) => x - y)
    const a0 = ends[0]; const a1 = ends[1]
    const p0 = [cx + r * Math.cos(a0), cy + r * Math.sin(a0)]; const p1 = [cx + r * Math.cos(a1), cy + r * Math.sin(a1)]
    return `M${p0[0]},${p0[1]} A${r},${r} 0 0 1 ${p1[0]},${p1[1]}`
  }
  return (
    <section className="card stack">
      <h2 className="section-title" style={{ margin: 0 }}>Test d’Ouchterlony (immunodiffusion en gélose)</h2>
      <p className="muted" style={{ margin: 0 }}>Placez un sérum dans le puits central et des antigènes autour, puis incubez 24 h : un arc blanc de précipitation apparaît là où anticorps et antigène spécifiques se rencontrent (complexe immun).</p>
      <div className="manip-layout two">
        <svg viewBox="0 0 300 300" className="ouch-svg" role="img" aria-label={done ? `${res.arcs.length} arc(s) de précipitation` : 'Boîte de gélose avant incubation'}>
          <circle cx={C} cy={C} r="140" className="ouch-gel" />
          <circle cx={C} cy={C} r="16" className="ouch-well center" />
          <text x={C} y={C + 4} textAnchor="middle" className="ouch-txt">S</text>
          {wells.map((w, i) => { const [x, y] = pt(i, R); return <g key={i}><circle cx={x} cy={y} r="16" className="ouch-well" /><text x={x} y={y + 4} textAnchor="middle" className="ouch-txt">{i + 1}</text></g> })}
          {done && res.arcs.map((a) => <path key={a.well} className="ouch-arc" d={arcFor(a.well)} />)}
        </svg>
        <div className="stack" style={{ gap: '0.5rem' }}>
          <label className="field">Puits central (S)
            <select className="input" value={serum} onChange={(e) => { setSerum(e.target.value); setDone(false) }}>
              {Object.entries(SERA).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
            </select>
          </label>
          <div className="ouch-wells">
            {wells.map((w, i) => (
              <label key={i} className="field">Puits {i + 1}
                <select className="input" value={w || ''} onChange={(e) => { setWells(wells.map((x, j) => (j === i ? e.target.value || null : x))); setDone(false) }}>
                  <option value="">vide</option>{Object.entries(ANTIGENS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
                </select>
              </label>
            ))}
          </div>
          <div><button className="btn btn-primary btn-sm" onClick={() => setDone(true)}>⏱ Incuber 24 h</button></div>
        </div>
      </div>
      {done && (
        <div className="alert alert-success" role="status">
          {res.arcs.length === 0 ? 'Aucun arc : le sérum ne contient pas d’anticorps contre ces antigènes (spécificité de la réponse immunitaire).'
            : `Arcs devant les puits ${res.arcs.map((a) => a.well + 1).join(', ')} : le sérum contient des anticorps spécifiques de ${[...new Set(res.arcs.map((a) => ANTIGENS[a.ag].label.toLowerCase()))].join(' et ')}.`}
          {res.pairs.length > 0 && <> Puits voisins : {res.pairs.map((p) => `${p.i + 1}-${p.j + 1} ${p.relation}`).join(' ; ')}.</>}
          {' '}Pas d’arc devant l’eau physiologique ni devant les antigènes non reconnus.
        </div>
      )}
      <p className="faint" style={{ margin: 0, fontSize: '0.82rem' }}>{NOTE}</p>
    </section>
  )
}

const LABS = [
  ['adn', '🍌 Extraction de l’ADN', DnaLab, 'Information génétique'],
  ['levures', '🍞 Levures : respiration / fermentation', YeastLab, 'Libération de l’énergie'],
  ['muscle', '💪 Myogramme', MuscleLab, 'Muscle strié squelettique'],
  ['sang', '🩸 Groupes sanguins', BloodLab, 'Le soi et le non-soi'],
  ['ouchterlony', '🧫 Test d’Ouchterlony', OuchterlonyLab, 'Moyens de défense'],
  ['meselson', '⚖️ Meselson et Stahl', MeselsonLab, 'Notion de l’information génétique'],
  ['hemoglobine', '🔬 Hémoglobine et drépanocytose', HemoglobinLab, 'Expression de l’information génétique, génétique humaine'],
  ['microscope', '🔭 Microscope : mitose', MicroscopeLab, 'Notion de l’information génétique (cycle cellulaire)'],
  ['benioff', '🌋 Plan de Benioff', BenioffLab, 'Chaînes de montagnes récentes (subduction)'],
]

export default function Manips() {
  const [params, setParams] = useSearchParams()
  const lab = LABS.find((l) => l[0] === params.get('manip')) || LABS[0]
  const Comp = lab[2]
  const box = useRef(null)
  return (
    <div className="stack" style={{ maxWidth: 1150 }}>
      <div>
        <h1 style={{ margin: 0 }}>Laboratoire : manipulations</h1>
        <p className="muted">Faites les expériences du programme vous-même : vous choisissez les réactifs, les quantités et l’ordre, et le résultat suit les règles du cours. Chapitre : <strong>{lab[3]}</strong>.</p>
      </div>
      <div className="tabs" role="tablist">
        {LABS.map(([k, l]) => <button key={k} role="tab" aria-selected={lab[0] === k} className={`btn btn-sm ${lab[0] === k ? 'btn-primary' : ''}`} onClick={() => setParams({ manip: k })}>{l}</button>)}
      </div>
      <div ref={box}><Comp key={lab[0]} /></div>
      <SaveResultButton title={lab[1].replace(/^\S+\s/, '')} containerRef={box} />
    </div>
  )
}
