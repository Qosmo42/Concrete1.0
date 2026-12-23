// More BAC tools: pedigrees, energy balance and QR, restriction enzymes and gel, DNA quantity in
// mitosis / meiosis, P-T diagram of metamorphism. Everything is computed in the browser (free, offline).
import { useMemo, useState } from 'react'
import { MODES as PED_MODES, makePedigree, clue, compatible } from '../lib/pedigree'
import { rng, randInt } from '../lib/genetics'
import {
  respirationBalance, RESPIRATION_STEPS, FERMENTATION_ATP, ATP_KJ, GLUCOSE_KJ, GLUCOSE_G_PER_MOL, yieldPercent, qr, qrSubstrate,
  ENZYMES, cutPositions, fragments, migration, divisionTable, aluminosilicate, facies, gradient, BOUNDARIES, TRIPLE, WET_SOLIDUS, KM_PER_GPA,
} from '../lib/svtcalc'

const fr = (x, d = 2) => (Number.isFinite(x) ? x.toFixed(d).replace('.', ',').replace(/,?0+$/, (m) => (m.startsWith(',') ? '' : m)) : '—')
const newSeed = () => Math.floor(Math.random() * 1e9)
const near = (a, b, tol) => Number.isFinite(a) && Math.abs(a - b) <= tol
const num = (s) => Number(String(s).replace(',', '.').trim())

// =========================================================================== pedigree
function PedigreeSvg({ fam }) {
  const W = 640; const S = 26; const rowY = [40, 140, 240]
  const pos = {}
  // gen I centred; gen II: children then spouses placed next to their partner; gen III under their parents
  pos['I-1'] = { x: W / 2 - 40, y: rowY[0] }; pos['I-2'] = { x: W / 2 + 40, y: rowY[0] }
  const kids = fam.people.filter((p) => p.mother === 'I-2')
  const spouses = fam.people.filter((p) => p.spouse)
  const order = []
  kids.forEach((k, i) => {
    order.push(k.id)
    if (i === 0 || i === 2) order.push(spouses[i === 0 ? 0 : 1].id)
  })
  const step = W / (order.length + 1)
  order.forEach((id, i) => { pos[id] = { x: step * (i + 1), y: rowY[1] } })
  const g3 = fam.people.filter((p) => p.id.startsWith('III-'))
  const cw = W / (g3.length + 1)
  g3.forEach((p, i) => { pos[p.id] = { x: cw * (i + 1), y: rowY[2] } })
  const lines = []
  for (const [m, f] of fam.couples) {
    const a = pos[m]; const b = pos[f]
    const mid = { x: (a.x + b.x) / 2, y: a.y }
    lines.push(<line key={`c${m}`} x1={a.x} y1={a.y} x2={b.x} y2={b.y} />)
    const ch = fam.people.filter((p) => p.mother === m)
    if (!ch.length) continue
    const xs = ch.map((c) => pos[c.id].x)
    const yBar = a.y + 50
    lines.push(<line key={`d${m}`} x1={mid.x} y1={mid.y} x2={mid.x} y2={yBar} />)
    lines.push(<line key={`h${m}`} x1={Math.min(mid.x, ...xs)} y1={yBar} x2={Math.max(mid.x, ...xs)} y2={yBar} />)
    ch.forEach((c) => lines.push(<line key={`k${c.id}`} x1={pos[c.id].x} y1={yBar} x2={pos[c.id].x} y2={pos[c.id].y - S / 2} />))
  }
  return (
    <svg viewBox={`0 0 ${W} 300`} className="ped-svg" role="img" aria-label="Arbre généalogique : carrés = hommes, cercles = femmes, symboles pleins = personnes atteintes">
      <g className="ped-lines">{lines}</g>
      {fam.people.map((p) => {
        const { x, y } = pos[p.id]
        const cls = `ped-person ${p.affected ? 'sick' : ''}`
        return (
          <g key={p.id}>
            {p.sex === 'M'
              ? <rect className={cls} x={x - S / 2} y={y - S / 2} width={S} height={S} />
              : <circle className={cls} cx={x} cy={y} r={S / 2} />}
            <text className="ped-label" x={x} y={y + S / 2 + 14} textAnchor="middle">{p.id}{p.spouse ? '*' : ''}</text>
          </g>
        )
      })}
    </svg>
  )
}

function Pedigree() {
  const [seed, setSeed] = useState(newSeed)
  const fam = useMemo(() => makePedigree(seed), [seed])
  const [pick, setPick] = useState(null)
  if (!fam) return <button className="btn" onClick={() => setSeed(newSeed())}>Nouvel arbre</button>
  const spouses = fam.people.filter((p) => p.spouse).map((p) => p.id)
  const next = () => { setSeed(newSeed()); setPick(null) }
  return (
    <div className="stack">
      <section className="card stack">
        <h2 className="section-title" style={{ margin: 0 }}>Arbre généalogique : trouver le mode de transmission</h2>
        <p className="muted" style={{ margin: 0 }}>Un nouvel arbre à chaque fois, construit en simulant une vraie transmission. Symboles pleins = atteints. Hypothèse de l’énoncé : les personnes marquées * ({spouses.join(', ')}) viennent d’une autre famille et ne portent pas l’allèle morbide.</p>
        <PedigreeSvg fam={fam} />
        <div className="ped-legend faint"><span className="ped-key sq" /> homme <span className="ped-key ci" /> femme <span className="ped-key sq sick" /> atteint(e)</div>
        <fieldset className="stack" style={{ border: 0, padding: 0, margin: 0 }}>
          <legend style={{ fontWeight: 600, marginBottom: '0.4rem' }}>Quel mode de transmission explique cet arbre ?</legend>
          <div className="row" style={{ flexWrap: 'wrap' }}>
            {Object.entries(PED_MODES).map(([k, label]) => (
              <button key={k} className={`btn btn-sm ${pick === k ? (k === fam.mode ? 'btn-primary' : 'btn-danger') : ''}`} onClick={() => setPick(k)} aria-pressed={pick === k}>{label}</button>
            ))}
          </div>
        </fieldset>
        {pick && (
          <div className={`alert ${pick === fam.mode ? 'alert-success' : 'alert-error'}`} role="status">
            {pick === fam.mode ? '✅ Juste : ' : `❌ Non, c’est « ${PED_MODES[fam.mode]} ». `}
            Raisonnement par élimination :
            <ul style={{ margin: '0.4rem 0 0', paddingInlineStart: '1.2rem' }}>
              {Object.keys(PED_MODES).filter((m) => m !== fam.mode).map((m) => (
                <li key={m}><strong>{PED_MODES[m]}</strong> : {compatible(m, fam.people) ? 'possible aussi' : clue(m, fam.people)}</li>
              ))}
              <li><strong>{PED_MODES[fam.mode]}</strong> : c’est le seul mode qui permet d’écrire un génotype pour chaque personne.</li>
            </ul>
          </div>
        )}
        <div><button className="btn" onClick={next}>🔄 Nouvel arbre</button></div>
      </section>
    </div>
  )
}

// =========================================================================== energy
function Energie() {
  const b = respirationBalance()
  const [grams, setGrams] = useState('90')
  const g = num(grams)
  const mol = g / GLUCOSE_G_PER_MOL
  const [seed, setSeed] = useState(newSeed)
  const ex = useMemo(() => {
    const r = rng(seed)
    const kinds = [[1, 'glucides'], [0.71, 'lipides'], [0.8, 'protides']]
    const [q] = kinds[randInt(r, 0, 2)]
    const o2 = randInt(r, 120, 480)
    return { o2, co2: Math.round(o2 * q) }
  }, [seed])
  const [ans, setAns] = useState('')
  const [shown, setShown] = useState(false)
  const real = qr(ex.co2, ex.o2)
  return (
    <div className="stack">
      <section className="card stack">
        <h2 className="section-title" style={{ margin: 0 }}>Bilan énergétique d’une molécule de glucose</h2>
        <table className="table tool-grid">
          <thead><tr><th>Étape</th><th>ATP direct</th><th>NADH,H⁺</th><th>FADH₂</th></tr></thead>
          <tbody>
            {RESPIRATION_STEPS.map((s) => <tr key={s.step}><th scope="row">{s.step}</th><td>{s.atp}</td><td>{s.nadh}</td><td>{s.fadh2}</td></tr>)}
            <tr><th scope="row">Chaîne respiratoire (crêtes) : 3 ATP par NADH, 2 par FADH₂</th><td colSpan={3}>{b.nadh} × 3 + {b.fadh2} × 2 = <strong>{b.chain} ATP</strong></td></tr>
          </tbody>
        </table>
        <div className="grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(16rem, 100%), 1fr))', gap: '0.8rem' }}>
          <div className="card">
            <strong>Respiration</strong>
            <p style={{ margin: '0.3rem 0' }}>{b.atp} + {b.chain} = <strong>{b.total} ATP</strong></p>
            <p className="muted" style={{ margin: 0 }}>Rendement = {b.total} × {fr(ATP_KJ, 1)} / {GLUCOSE_KJ} ≈ <strong>{fr(yieldPercent(b.total), 1)} %</strong></p>
          </div>
          <div className="card">
            <strong>Fermentation (lactique ou alcoolique)</strong>
            <p style={{ margin: '0.3rem 0' }}>Glycolyse seule : <strong>{FERMENTATION_ATP} ATP</strong></p>
            <p className="muted" style={{ margin: 0 }}>Rendement = {FERMENTATION_ATP} × {fr(ATP_KJ, 1)} / {GLUCOSE_KJ} ≈ <strong>{fr(yieldPercent(FERMENTATION_ATP), 1)} %</strong></p>
          </div>
        </div>
        <p className="faint" style={{ margin: 0, fontSize: '0.85rem' }}>Valeurs du manuel marocain (38 ATP). Certains documents comptent 36 ATP quand le NADH de la glycolyse entre par la navette glycérol-phosphate : lisez toujours les données de l’énoncé.</p>
        <label className="field" style={{ maxWidth: '22rem' }}>Masse de glucose oxydée (g)
          <input className="input" inputMode="decimal" value={grams} onChange={(e) => setGrams(e.target.value)} />
        </label>
        {Number.isFinite(mol) && mol > 0 && (
          <p style={{ margin: 0 }}>
            {fr(g, 2)} g = {fr(mol, 3)} mol de glucose → respiration : <strong>{fr(mol * b.total, 2)} mol d’ATP</strong> ({fr(mol * b.total * ATP_KJ, 1)} kJ utilisables) ;
            fermentation : <strong>{fr(mol * FERMENTATION_ATP, 3)} mol d’ATP</strong>.
          </p>
        )}
      </section>
      <section className="card stack">
        <h2 className="section-title" style={{ margin: 0 }}>Quotient respiratoire (QR = CO₂ rejeté / O₂ consommé)</h2>
        <p style={{ margin: 0 }}>Un organisme consomme <strong>{ex.o2} mL d’O₂</strong> et rejette <strong>{ex.co2} mL de CO₂</strong>. Calculez le QR (2 décimales).</p>
        <div className="row">
          <input className="input" style={{ maxWidth: '8rem' }} inputMode="decimal" aria-label="Votre QR" value={ans} onChange={(e) => setAns(e.target.value)} />
          <button className="btn btn-primary btn-sm" onClick={() => setShown(true)} disabled={!ans.trim()}>Vérifier</button>
          <button className="btn btn-sm" onClick={() => { setSeed(newSeed()); setAns(''); setShown(false) }}>Nouveaux nombres</button>
        </div>
        {shown && (
          <div className={`alert ${near(num(ans), real, 0.011) ? 'alert-success' : 'alert-error'}`} role="status">
            QR = {ex.co2} / {ex.o2} = <strong>{fr(real, 2)}</strong> → le substrat oxydé est surtout {qrSubstrate(real)}.
          </div>
        )}
      </section>
    </div>
  )
}

// =========================================================================== electrophoresis
function randomDna(seed) {
  const r = rng(seed)
  const L = randInt(r, 1400, 2400)
  const arr = Array.from({ length: L }, () => 'ACGT'[Math.floor(r() * 4)])
  for (const name of Object.keys(ENZYMES)) {
    const k = randInt(r, 0, 2)
    for (let i = 0; i < k; i++) {
      const at = randInt(r, 40, L - 50)
      ENZYMES[name].site.split('').forEach((c, j) => { arr[at + j] = c })
    }
  }
  return arr.join('')
}
const LADDER = [3000, 2000, 1500, 1000, 750, 500, 250, 100]

function Gel({ lanes }) {
  const H = 260; const top = 20
  const laneW = 70
  return (
    <svg viewBox={`0 0 ${laneW * (lanes.length + 1) + 60} ${H + 40}`} className="gel-svg" role="img" aria-label="Gel d’électrophorèse : les petits fragments migrent plus loin">
      <rect className="gel-bg" x="50" y="0" width={laneW * (lanes.length + 1)} height={H + 30} rx="8" />
      <text className="gel-txt" x="20" y={top + 4} textAnchor="middle">−</text>
      <text className="gel-txt" x="20" y={H + top} textAnchor="middle">+</text>
      {[{ name: 'Marqueur', sizes: LADDER }, ...lanes].map((l, i) => {
        const x = 50 + laneW * i + 12
        return (
          <g key={l.name}>
            <rect className="gel-well" x={x} y={top - 12} width={laneW - 24} height="6" />
            {l.sizes.map((s, j) => {
              const y = top + migration(s) * H
              return (
                <g key={j}>
                  <rect className={i === 0 ? 'gel-ladder' : 'gel-band'} x={x} y={y - 2} width={laneW - 24} height="4" rx="1" />
                  {i === 0 && <text className="gel-txt small" x={x - 4} y={y + 3} textAnchor="end">{s}</text>}
                </g>
              )
            })}
            <text className="gel-txt" x={x + (laneW - 24) / 2} y={H + top + 22} textAnchor="middle">{l.name}</text>
          </g>
        )
      })}
    </svg>
  )
}

function Electrophorese() {
  const [seed, setSeed] = useState(newSeed)
  const dna = useMemo(() => randomDna(seed), [seed])
  const [sel, setSel] = useState(['EcoRI'])
  const [guess, setGuess] = useState('')
  const [shown, setShown] = useState(false)
  const frs = fragments(dna, sel)
  const cuts = cutPositions(dna, sel)
  const toggle = (n) => { setSel((s) => (s.includes(n) ? s.filter((x) => x !== n) : [...s, n])); setShown(false); setGuess('') }
  const lanes = sel.length ? [{ name: sel.join('+'), sizes: frs }] : []
  const marked = useMemo(() => {
    const ranges = []
    for (const n of sel) for (let i = dna.indexOf(ENZYMES[n].site); i !== -1; i = dna.indexOf(ENZYMES[n].site, i + 1)) ranges.push([i, i + 6, n])
    ranges.sort((a, b) => a[0] - b[0])
    const out = []; let last = 0
    ranges.forEach(([a, b, n], k) => { if (a < last) return; out.push(dna.slice(last, a)); out.push(<mark key={k} title={n}>{dna.slice(a, b)}</mark>); last = b })
    out.push(dna.slice(last))
    return out
  }, [dna, sel])
  return (
    <div className="stack">
      <section className="card stack">
        <h2 className="section-title" style={{ margin: 0 }}>Enzymes de restriction et électrophorèse (génie génétique)</h2>
        <p className="muted" style={{ margin: 0 }}>Un fragment d’ADN linéaire de <strong>{dna.length} pb</strong>. Choisissez une ou plusieurs enzymes : les sites reconnus sont surlignés, le gel se construit.</p>
        <div className="row" style={{ flexWrap: 'wrap' }}>
          {Object.entries(ENZYMES).map(([n, e]) => (
            <button key={n} className={`btn btn-sm ${sel.includes(n) ? 'btn-primary' : ''}`} aria-pressed={sel.includes(n)} onClick={() => toggle(n)}>
              {n} <span className="mono">{e.site.slice(0, e.cut)}↓{e.site.slice(e.cut)}</span>
            </button>
          ))}
          <button className="btn btn-sm btn-ghost" onClick={() => { setSeed(newSeed()); setShown(false); setGuess('') }}>🔄 Autre ADN</button>
        </div>
        <div className="dna-box mono" tabIndex={0} role="region" aria-label="Séquence du brin codant 5'→3'">{marked}</div>
        {sel.length > 0 && (
          <div className="row" style={{ flexWrap: 'wrap', alignItems: 'flex-start', gap: '1.2rem' }}>
            <Gel lanes={lanes} />
            <div className="stack" style={{ flex: 1, minWidth: '14rem' }}>
              <label className="field">Combien de fragments obtient-on ?
                <input className="input" inputMode="numeric" style={{ maxWidth: '6rem' }} value={guess} onChange={(e) => setGuess(e.target.value)} />
              </label>
              <div><button className="btn btn-sm btn-primary" disabled={!guess.trim()} onClick={() => setShown(true)}>Vérifier</button></div>
              {shown && (
                <div className={`alert ${num(guess) === frs.length ? 'alert-success' : 'alert-error'}`} role="status">
                  {cuts.length} site(s) de coupure sur un ADN linéaire → <strong>{frs.length} fragment(s)</strong> : {frs.join(' pb, ')} pb
                  (somme = {frs.reduce((a, b) => a + b, 0)} pb). Les plus petits migrent le plus loin vers le pôle +.
                </div>
              )}
            </div>
          </div>
        )}
      </section>
    </div>
  )
}

// =========================================================================== DNA quantity
function DivisionAdn() {
  const [kind, setKind] = useState('meiose')
  const [n2, setN2] = useState(4)
  const rows = divisionTable(kind, n2)
  const [seed, setSeed] = useState(newSeed)
  const q = useMemo(() => {
    const fixed = rows.filter((r) => typeof r.q === 'number')
    return fixed[Math.floor(rng(seed)() * fixed.length)]
  }, [seed, rows])
  const [a, setA] = useState({ chromosomes: '', chromatides: '', q: '' })
  const [shown, setShown] = useState(false)
  // curve points: one segment per phase
  const W = 620; const H = 170; const pad = 34
  const vals = rows.map((r) => (typeof r.q === 'number' ? r.q : null))
  const stepX = (W - pad * 2) / rows.length
  const y = (v) => H - 20 - (v / 2) * (H - 50)
  let d = ''
  rows.forEach((r, i) => {
    const x0 = pad + i * stepX; const x1 = x0 + stepX
    if (vals[i] === null) { d += `${i ? 'L' : 'M'}${x0},${y(1)} L${x1},${y(2)} `; return }
    d += `${i ? 'L' : 'M'}${x0},${y(vals[i])} L${x1},${y(vals[i])} `
  })
  const ok = shown && Number(a.chromosomes) === q.chromosomes && Number(a.chromatides) === q.chromatides && near(num(a.q), q.q, 0.001)
  return (
    <div className="stack">
      <section className="card stack">
        <h2 className="section-title" style={{ margin: 0 }}>Quantité d’ADN, chromosomes et chromatides</h2>
        <div className="row" style={{ flexWrap: 'wrap' }}>
          <button className={`btn btn-sm ${kind === 'mitose' ? 'btn-primary' : ''}`} onClick={() => { setKind('mitose'); setShown(false) }}>Mitose</button>
          <button className={`btn btn-sm ${kind === 'meiose' ? 'btn-primary' : ''}`} onClick={() => { setKind('meiose'); setShown(false) }}>Méiose</button>
          <label className="row faint" style={{ gap: '0.4rem' }}>2n =
            <select className="input" style={{ width: 'auto' }} value={n2} onChange={(e) => { setN2(Number(e.target.value)); setShown(false) }}>
              {[4, 6, 8, 46].map((v) => <option key={v} value={v}>{v}</option>)}
            </select>
          </label>
        </div>
        <svg viewBox={`0 0 ${W} ${H}`} className="adn-svg" role="img" aria-label={`Courbe de la quantité d’ADN par cellule pendant la ${kind}`}>
          {[0.5, 1, 2].map((v) => (
            <g key={v}><line className="adn-grid" x1={pad} x2={W - pad} y1={y(v)} y2={y(v)} /><text className="adn-txt" x={pad - 6} y={y(v) + 4} textAnchor="end">{v === 0.5 ? 'Q/2' : v === 1 ? 'Q' : '2Q'}</text></g>
          ))}
          <path className="adn-curve" d={d} />
          {rows.map((r, i) => <text key={r.phase} className="adn-txt small" x={pad + i * stepX + stepX / 2} y={H - 4} textAnchor="middle">{i + 1}</text>)}
        </svg>
        <div style={{ overflowX: 'auto' }}>
          <table className="table tool-grid">
            <thead><tr><th>#</th><th>Phase</th><th>Chromosomes / cellule</th><th>Chromatides / chromosome</th><th>ADN / cellule</th></tr></thead>
            <tbody>{rows.map((r, i) => <tr key={r.phase}><td>{i + 1}</td><th scope="row">{r.phase}</th><td>{r.chromosomes}</td><td>{r.chromatides}</td><td>{typeof r.q === 'number' ? (r.q === 0.5 ? 'Q/2' : r.q === 1 ? 'Q' : '2Q') : 'Q → 2Q'}</td></tr>)}</tbody>
          </table>
        </div>
      </section>
      <section className="card stack">
        <h2 className="section-title" style={{ margin: 0 }}>Entraînement</h2>
        <p style={{ margin: 0 }}>Cellule à 2n = {n2}, <strong>{q.phase}</strong> de la {kind === 'meiose' ? 'méiose' : 'mitose'} :</p>
        <div className="row" style={{ flexWrap: 'wrap' }}>
          <label className="field">Chromosomes<input className="input" inputMode="numeric" style={{ width: '6rem' }} value={a.chromosomes} onChange={(e) => setA({ ...a, chromosomes: e.target.value })} /></label>
          <label className="field">Chromatides / chromosome<input className="input" inputMode="numeric" style={{ width: '6rem' }} value={a.chromatides} onChange={(e) => setA({ ...a, chromatides: e.target.value })} /></label>
          <label className="field">ADN (en Q : 0,5 / 1 / 2)<input className="input" inputMode="decimal" style={{ width: '6rem' }} value={a.q} onChange={(e) => setA({ ...a, q: e.target.value })} /></label>
        </div>
        <div className="row">
          <button className="btn btn-sm btn-primary" onClick={() => setShown(true)}>Vérifier</button>
          <button className="btn btn-sm" onClick={() => { setSeed(newSeed()); setShown(false); setA({ chromosomes: '', chromatides: '', q: '' }) }}>Autre phase</button>
        </div>
        {shown && (
          <div className={`alert ${ok ? 'alert-success' : 'alert-error'}`} role="status">
            {ok ? '✅ Juste.' : '❌ À revoir.'} {q.phase} : {q.chromosomes} chromosomes à {q.chromatides} chromatide(s), ADN = {q.q === 0.5 ? 'Q/2' : q.q === 1 ? 'Q' : '2Q'}.
          </div>
        )}
      </section>
    </div>
  )
}

// =========================================================================== P-T diagram
const TMIN = 200; const TMAX = 900; const PMAX = 1.6
function Metamorphisme() {
  const [pt, setPt] = useState({ T: 380, P: 0.9 })
  const W = 560; const H = 360; const L = 52; const B = 40
  const x = (T) => L + ((T - TMIN) / (TMAX - TMIN)) * (W - L - 12)
  const y = (P) => 10 + (P / PMAX) * (H - B - 10) // pressure grows downward, like depth
  const path = (fn, t0, t1) => { let d = ''; for (let T = t0; T <= t1; T += 5) { const P = fn(T); if (P >= 0 && P <= PMAX) d += `${d ? 'L' : 'M'}${x(T)},${y(P)} ` } return d }
  const sol = WET_SOLIDUS.filter(([P]) => P <= PMAX).map(([P, T], i) => `${i ? 'L' : 'M'}${x(T)},${y(P)}`).join(' ')
  const click = (e) => {
    const svg = e.currentTarget
    const pnt = svg.createSVGPoint(); pnt.x = e.clientX; pnt.y = e.clientY
    const p = pnt.matrixTransform(svg.getScreenCTM().inverse())
    const T = TMIN + ((p.x - L) / (W - L - 12)) * (TMAX - TMIN)
    const P = ((p.y - 10) / (H - B - 10)) * PMAX
    if (T >= TMIN && T <= TMAX && P >= 0.01 && P <= PMAX) setPt({ T: Math.round(T), P: Math.round(P * 100) / 100 })
  }
  const g = gradient(pt.T, pt.P)
  return (
    <div className="stack">
      <section className="card stack">
        <h2 className="section-title" style={{ margin: 0 }}>Diagramme pression-température du métamorphisme</h2>
        <p className="muted" style={{ margin: 0 }}>Cliquez dans le diagramme (ou réglez les curseurs) : minéral du groupe Al₂SiO₅ stable, faciès, profondeur et gradient géothermique.</p>
        <div className="row" style={{ alignItems: 'flex-start', flexWrap: 'wrap', gap: '1rem' }}>
          <svg viewBox={`0 0 ${W} ${H}`} className="pt-svg" onClick={click} role="img" aria-label="Diagramme P-T : domaines de l’andalousite, du disthène et de la sillimanite, et courbe de fusion du granite hydraté">
            <rect className="pt-bg" x={L} y="10" width={W - L - 12} height={H - B - 10} />
            {[200, 400, 600, 800].map((T) => <g key={T}><line className="pt-grid" x1={x(T)} x2={x(T)} y1="10" y2={H - B} /><text className="pt-txt" x={x(T)} y={H - B + 16} textAnchor="middle">{T}</text></g>)}
            {[0, 0.4, 0.8, 1.2, 1.6].map((P) => <g key={P}><line className="pt-grid" x1={L} x2={W - 12} y1={y(P)} y2={y(P)} /><text className="pt-txt" x={L - 6} y={y(P) + 4} textAnchor="end">{String(P).replace('.', ',')}</text></g>)}
            <text className="pt-txt" x={(W + L) / 2} y={H - 4} textAnchor="middle">Température (°C)</text>
            <text className="pt-txt" x="12" y={H / 2} textAnchor="middle" transform={`rotate(-90 12 ${H / 2})`}>Pression (GPa)</text>
            <path className="pt-line" d={path(BOUNDARIES.andKy, TMIN, TRIPLE.T)} />
            <path className="pt-line" d={path(BOUNDARIES.kySil, TRIPLE.T, TMAX)} />
            <path className="pt-line" d={path(BOUNDARIES.andSil, TRIPLE.T, TMAX)} />
            <path className="pt-solidus" d={sol} />
            <text className="pt-lab" x={x(300)} y={y(0.12)}>Andalousite</text>
            <text className="pt-lab" x={x(330)} y={y(0.85)}>Disthène</text>
            <text className="pt-lab" x={x(660)} y={y(0.42)}>Sillimanite</text>
            <text className="pt-lab sol" x={x(700)} y={y(1.35)}>fusion du granite hydraté →</text>
            <line className="pt-grad" x1={x(TMIN)} y1={y(TMIN / (10 * KM_PER_GPA))} x2={x(560)} y2={y(560 / (10 * KM_PER_GPA))} />
            <text className="pt-lab small" x={x(560) + 4} y={y(1.6) - 4}>10 °C/km (subduction)</text>
            <line className="pt-grad" x1={x(TMIN)} y1={y(TMIN / (30 * KM_PER_GPA))} x2={x(900)} y2={y(900 / (30 * KM_PER_GPA))} />
            <text className="pt-lab small" x={x(640)} y={y(640 / (30 * KM_PER_GPA)) + 16}>30 °C/km (collision)</text>
            <circle className="pt-dot" cx={x(pt.T)} cy={y(pt.P)} r="7" />
          </svg>
          <div className="stack" style={{ flex: 1, minWidth: '15rem' }}>
            <label className="field">Température : {pt.T} °C
              <input type="range" min={TMIN} max={TMAX} value={pt.T} onChange={(e) => setPt({ ...pt, T: Number(e.target.value) })} />
            </label>
            <label className="field">Pression : {fr(pt.P)} GPa (≈ {Math.round(pt.P * KM_PER_GPA)} km)
              <input type="range" min="0.02" max={PMAX} step="0.01" value={pt.P} onChange={(e) => setPt({ ...pt, P: Number(e.target.value) })} />
            </label>
            <table className="table tool-grid">
              <tbody>
                <tr><th scope="row">Al₂SiO₅ stable</th><td><strong>{aluminosilicate(pt.T, pt.P)}</strong></td></tr>
                <tr><th scope="row">Faciès</th><td>{facies(pt.T, pt.P)}</td></tr>
                <tr><th scope="row">Profondeur</th><td>≈ {Math.round(g.km)} km</td></tr>
                <tr><th scope="row">Gradient</th><td>≈ {Math.round(g.g)} °C/km : {g.kind}</td></tr>
              </tbody>
            </table>
            <p className="faint" style={{ margin: 0, fontSize: '0.82rem' }}>Limites approximatives (diagrammes simplifiés des manuels ; point triple ≈ 500 °C et 0,37 GPa). Au BAC, utilisez toujours le diagramme donné dans l’énoncé.</p>
          </div>
        </div>
      </section>
    </div>
  )
}

export const MORE_TOOLS = [
  ['arbre', '🌳 Arbres généalogiques', Pedigree],
  ['energie', '⚡ Bilan énergétique et QR', Energie],
  ['gel', '🧪 Restriction et électrophorèse', Electrophorese],
  ['adn', '📈 ADN : mitose et méiose', DivisionAdn],
  ['pt', '🏔 Diagramme P-T (métamorphisme)', Metamorphisme],
]
