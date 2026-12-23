// Boîte à outils BAC: échiquier de croisement, calculs générés, code génétique & mutations, méthode.
import { useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { cross, GENETIC_CODE, compareMutation, transcribe, translate, cleanDna } from '../lib/genetics'
import { CALC_KINDS, checkAnswer } from '../lib/calcs'
import { METHOD_VERBS, EXAM_DEFAULT } from '../lib/method'
import MatchGame from '../components/MatchGame'
import { MORE_TOOLS } from './ToolsMore'
import './pages.css'
import './tools.css'

function frac(f) {
  for (const d of [1, 2, 4, 8, 16, 32, 64]) {
    const n = f * d
    if (Math.abs(n - Math.round(n)) < 1e-9) return Math.round(n) === 0 ? '0' : d === 1 ? String(Math.round(n)) : `${Math.round(n)}/${d}`
  }
  return `${(f * 100).toFixed(1)} %`
}

// --------------------------------------------------------------------------- échiquier
const MODES = [
  ['mono', 'Monohybridisme'],
  ['di', 'Dihybridisme : gènes indépendants'],
  ['lie', 'Dihybridisme : gènes liés'],
  ['sexe', 'Hérédité liée au sexe (X)'],
]

function Echiquier() {
  const [mode, setMode] = useState('mono')
  const [l1, setL1] = useState('A'); const [l2, setL2] = useState('B')
  const [co1, setCo1] = useState(false); const [co2, setCo2] = useState(false)
  const [r, setR] = useState(20)
  const [n, setN] = useState(160)
  const [p1, setP1] = useState(['A', 'a']); const [p2, setP2] = useState(['A', 'a'])
  const L1 = (l1 || 'A').slice(0, 1); const L2 = (l2 || 'B').slice(0, 1)
  const g1 = { up: L1.toUpperCase(), low: L1.toLowerCase(), codominant: co1 }
  const g2 = { up: L2.toUpperCase(), low: L2.toLowerCase(), codominant: co2 }
  const two = mode === 'di' || mode === 'lie'
  const map = (h) => [...h].map((c, i) => (c === 'Y' ? 'Y' : (i === 0 ? g1 : g2)[c === c.toUpperCase() ? 'up' : 'low'])).join('')
  const P1 = p1.map(map); const P2 = p2.map(map)
  const result = useMemo(() => cross(P1, P2, two ? [g1, g2] : [g1], { linked: mode === 'lie', r: r / 100, sexLinked: mode === 'sexe' }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [JSON.stringify([P1, P2, g1, g2, mode, r])])

  const setMode2 = (m) => {
    setMode(m)
    if (m === 'mono') { setP1(['A', 'a']); setP2(['A', 'a']) }
    if (m === 'di' || m === 'lie') { setP1(['AB', 'ab']); setP2(['AB', 'ab']) }
    if (m === 'sexe') { setP1(['A', 'a']); setP2(['a', 'Y']) }
  }
  const haplos = two ? ['AB', 'Ab', 'aB', 'ab'] : ['A', 'a']
  const label = (h) => map(h)
  const Parent = ({ title, value, set, male }) => (
    <fieldset className="card stack tool-parent">
      <legend>{title}</legend>
      <div className="row">
        {[0, 1].map((i) => (
          <label key={i} className="field" style={{ minWidth: '6rem' }}>{mode === 'sexe' ? (i === 0 ? 'Chromosome X' : male ? 'Chromosome Y' : 'Chromosome X') : `Chromosome ${i + 1}`}
            {mode === 'sexe' && male && i === 1 ? <input className="input" value="Y" disabled /> : (
              <select className="input" value={value[i]} onChange={(e) => { const v = [...value]; v[i] = e.target.value; set(v) }}>
                {haplos.map((h) => <option key={h} value={h}>{mode === 'sexe' ? `X${label(h)}` : label(h)}</option>)}
              </select>
            )}
          </label>
        ))}
      </div>
      <span className="faint">Génotype : {mode === 'sexe' ? (male ? `X${label(value[0])}//Y` : `X${label(value[0])}//X${label(value[1])}`) : mode === 'di' ? `${label(value[0])[0]}//${label(value[1])[0]} ${label(value[0])[1]}//${label(value[1])[1]}` : `${label(value[0])}//${label(value[1])}`}</span>
    </fieldset>
  )
  const presets = two
    ? [['F1 × F1', () => { setP1(['AB', 'ab']); setP2(['AB', 'ab']) }], ['Test-cross (F1 × double récessif)', () => { setP1(['AB', 'ab']); setP2(['ab', 'ab']) }],
      ['F1 trans × double récessif', () => { setP1(['Ab', 'aB']); setP2(['ab', 'ab']) }]]
    : mode === 'sexe'
      ? [['♀ hétérozygote × ♂ récessif', () => { setP1(['A', 'a']); setP2(['a', 'Y']) }], ['♀ récessive × ♂ dominant', () => { setP1(['a', 'a']); setP2(['A', 'Y']) }]]
      : [['F1 × F1', () => { setP1(['A', 'a']); setP2(['A', 'a']) }], ['Test-cross', () => { setP1(['A', 'a']); setP2(['a', 'a']) }]]

  return (
    <div className="stack">
      <div className="row">{MODES.map(([k, l]) => <button key={k} className={`btn btn-sm ${mode === k ? 'btn-primary' : ''}`} onClick={() => setMode2(k)}>{l}</button>)}</div>
      <div className="row tool-genes">
        <label className="field">Gène 1 (lettre)<input className="input" value={L1} maxLength={1} onChange={(e) => setL1(e.target.value.replace(/[^a-z]/gi, ''))} /></label>
        <label className="row" style={{ gap: '0.3rem' }}><input type="checkbox" checked={co1} onChange={(e) => setCo1(e.target.checked)} /> codominance</label>
        {two && <>
          <label className="field">Gène 2 (lettre)<input className="input" value={L2} maxLength={1} onChange={(e) => setL2(e.target.value.replace(/[^a-z]/gi, ''))} /></label>
          <label className="row" style={{ gap: '0.3rem' }}><input type="checkbox" checked={co2} onChange={(e) => setCo2(e.target.checked)} /> codominance</label>
        </>}
        {mode === 'lie' && <label className="field">Recombinés (%) = distance (cM)<input className="input" type="number" min={0} max={50} value={r} onChange={(e) => setR(Math.min(50, Math.max(0, +e.target.value)))} /></label>}
        <label className="field">Descendants<input className="input" type="number" min={1} max={100000} value={n} onChange={(e) => setN(Math.max(1, +e.target.value))} /></label>
      </div>
      <div className="row">{presets.map(([l, f]) => <button key={l} className="btn btn-sm btn-ghost" onClick={f}>{l}</button>)}</div>
      <div className="grid tool-parents">
        <Parent title={mode === 'sexe' ? 'Parent 1 : femelle ♀' : 'Parent 1'} value={p1} set={setP1} />
        <Parent title={mode === 'sexe' ? 'Parent 2 : mâle ♂' : 'Parent 2'} value={p2} set={setP2} male={mode === 'sexe'} />
      </div>

      <section className="card stack">
        <h3 style={{ margin: 0 }}>Gamètes</h3>
        <div className="grid tool-parents">
          {[result.ga, result.gb].map((gs, i) => (
            <div key={i}><strong>Parent {i + 1}</strong> : {gs.map((g) => <span key={g.g} className="badge" style={{ marginInlineEnd: '0.3rem' }}>{mode === 'sexe' && g.g !== 'Y' ? `X${g.g}` : g.g} ({frac(g.f)})</span>)}</div>
          ))}
        </div>
        {mode === 'lie' && <p className="faint" style={{ margin: 0 }}>Gènes liés : gamètes parentaux (1 − r)/2 chacun, recombinés r/2 chacun (crossing-over en prophase I).</p>}
        {mode === 'di' && <p className="faint" style={{ margin: 0 }}>Gènes indépendants : toutes les combinaisons sont équiprobables (brassage interchromosomique en anaphase I).</p>}
      </section>

      <section className="card stack">
        <h3 style={{ margin: 0 }}>Échiquier de croisement</h3>
        <div className="heat-wrap">
          <table className="tool-grid">
            <thead><tr><th scope="col">♀ \ ♂</th>{result.gb.map((g) => <th key={g.g} scope="col">{mode === 'sexe' && g.g !== 'Y' ? `X${g.g}` : g.g}<br /><small>{frac(g.f)}</small></th>)}</tr></thead>
            <tbody>
              {result.ga.map((a, i) => (
                <tr key={a.g}>
                  <th scope="row">{mode === 'sexe' ? `X${a.g}` : a.g}<br /><small>{frac(a.f)}</small></th>
                  {result.cells[i].map((c, j) => <td key={j}><strong>{c.phenotype}</strong><br /><span className="faint">{c.genotype}</span><br /><small>{frac(c.f)}</small></td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="card stack">
        <h3 style={{ margin: 0 }}>Résultat : {result.ratio}</h3>
        <table className="table">
          <thead><tr><th scope="col">Phénotype</th><th scope="col">Proportion</th><th scope="col">Effectif attendu sur {n}</th></tr></thead>
          <tbody>{result.phenotypes.map((p) => <tr key={p.p}><td>{p.p}</td><td>{frac(p.f)}</td><td>{Math.round(p.f * n * 10) / 10}</td></tr>)}</tbody>
        </table>
      </section>
    </div>
  )
}

// --------------------------------------------------------------------------- generated calculations
function Calculs() {
  const [kind, setKind] = useState(CALC_KINDS[0].id)
  const [seed, setSeed] = useState(() => Math.floor(Math.random() * 1e9))
  const [given, setGiven] = useState({})
  const [checked, setChecked] = useState(false)
  const [showCorr, setShowCorr] = useState(false)
  const ex = useMemo(() => CALC_KINDS.find((k) => k.id === kind).make(seed), [kind, seed])
  const fresh = (k = kind) => { setKind(k); setSeed(Math.floor(Math.random() * 1e9)); setGiven({}); setChecked(false); setShowCorr(false) }
  const score = ex.answers.filter((a) => checkAnswer(given[a.key] ?? '', a)).length
  return (
    <div className="stack">
      <div className="row">{CALC_KINDS.map((k) => <button key={k.id} className={`btn btn-sm ${kind === k.id ? 'btn-primary' : ''}`} onClick={() => fresh(k.id)}>{k.label}</button>)}</div>
      <article className="card stack">
        <h3 style={{ margin: 0 }}>{ex.title}</h3>
        <p style={{ margin: 0 }}>{ex.statement}</p>
        {ex.answers.map((a) => {
          const ok = checked ? checkAnswer(given[a.key] ?? '', a) === true : null
          return (
            <label key={a.key} className="field">{a.label}
              <span className="row">
                <input className="input" style={{ maxWidth: '10rem' }} inputMode="decimal" value={given[a.key] || ''}
                  onChange={(e) => { setGiven({ ...given, [a.key]: e.target.value }); setChecked(false) }} aria-invalid={ok === false} />
                {ok === true && <span className="good">✓ juste</span>}
                {ok === false && <span className="bad">✗ attendu : {String(a.value).replace('.', ',')}</span>}
              </span>
            </label>
          )
        })}
        <div className="row">
          <button className="btn btn-primary" onClick={() => setChecked(true)}>Vérifier</button>
          <button className="btn" onClick={() => setShowCorr((v) => !v)}>{showCorr ? 'Masquer' : 'Voir'} la correction détaillée</button>
          <button className="btn btn-ghost" onClick={() => fresh()}>🔄 Nouvel exercice (nouveaux nombres)</button>
          {checked && <span className="badge badge-cyan">{score}/{ex.answers.length}</span>}
        </div>
        {showCorr && <ol className="stack tool-correction">{ex.correction.map((c, i) => <li key={i}>{c}</li>)}</ol>}
      </article>
      <p className="faint">Arrondis acceptés : 3 décimales pour les fréquences, 2 pour le χ² et les distances. Virgule ou point.</p>
    </div>
  )
}

// --------------------------------------------------------------------------- genetic code
function CodeGenetique() {
  const [dna, setDna] = useState('TACGGTCTTAGCAAAATT')
  const [strand, setStrand] = useState('transcrit')
  const [mut, setMut] = useState('')
  const mrna = transcribe(dna, strand)
  const t = translate(mrna)
  const cmp = cleanDna(mut) ? compareMutation(dna, mut, strand) : null
  const table = useMemo(() => {
    const b = ['U', 'C', 'A', 'G']
    return b.map((x) => b.map((z) => b.map((y) => `${x}${y}${z}`)))
  }, [])
  return (
    <div className="stack">
      <div className="card stack">
        <label className="field">Séquence d’ADN
          <input className="input mono" value={dna} onChange={(e) => setDna(e.target.value.toUpperCase())} spellCheck={false} />
        </label>
        <div className="row">
          {[['transcrit', 'C’est le brin transcrit (matrice)'], ['non-transcrit', 'C’est le brin non transcrit (codant)']].map(([k, l]) => (
            <label key={k} className="row" style={{ gap: '0.3rem' }}><input type="radio" name="strand" checked={strand === k} onChange={() => setStrand(k)} /> {l}</label>
          ))}
        </div>
        <div><strong>ARNm</strong> : <span className="mono">{mrna.match(/.{1,3}/g)?.join(' ') || '—'}</span></div>
        <div><strong>Protéine</strong> (à partir du 1er AUG) : {t.start < 0 ? <span className="faint">aucun codon AUG</span> : t.codons.map((c) => (
          <span key={c.at} className={`badge ${c.aa === 'STOP' ? 'badge-red' : ''}`} style={{ marginInlineEnd: '0.25rem' }}>{c.codon} → {c.aa}</span>
        ))}</div>
      </div>
      <div className="card stack">
        <strong>Comparer avec un allèle muté</strong>
        <input className="input mono" value={mut} onChange={(e) => setMut(e.target.value.toUpperCase())} placeholder="Collez la séquence mutée (même brin)" spellCheck={false} />
        {cmp && <>
          <div className="alert">{cmp.type}</div>
          <div>Normale : {cmp.a.protein.join('-') || '—'}</div>
          <div>Mutée : {cmp.b.protein.join('-') || '—'}</div>
        </>}
      </div>
      <details className="card"><summary><strong>Tableau du code génétique</strong></summary>
        <div className="heat-wrap">
          <table className="tool-code">
            <tbody>{table.map((row, i) => row.map((cells, j) => (
              <tr key={`${i}${j}`}>{cells.map((c) => <td key={c} className={GENETIC_CODE[c] === 'STOP' ? 'stop' : c === 'AUG' ? 'start' : ''}><span className="mono">{c}</span> {GENETIC_CODE[c]}</td>)}</tr>
            )))}</tbody>
          </table>
        </div>
      </details>
    </div>
  )
}

// --------------------------------------------------------------------------- method
function Methode() {
  const [parts, setParts] = useState(EXAM_DEFAULT.parts)
  const [total, setTotal] = useState(EXAM_DEFAULT.minutes)
  const [reading, setReading] = useState(10); const [review, setReview] = useState(10)
  const pts = parts.reduce((s, p) => s + (+p.points || 0), 0)
  const work = Math.max(0, total - reading - review)
  let clock = reading
  const hm = (m) => `${Math.floor(m / 60)}h${String(Math.round(m % 60)).padStart(2, '0')}`
  return (
    <div className="stack">
      <section className="card stack">
        <h3 style={{ margin: 0 }}>Verbes de consigne : ce que le correcteur attend</h3>
        <div className="grid tool-verbs">
          {METHOD_VERBS.map((v) => (
            <article key={v.verb} className="card stack" style={{ gap: '0.3rem' }}>
              <strong>{v.verb}</strong>
              <span>{v.means}</span>
              <span className="faint">Exemple : {v.example}</span>
              {v.trap && <span className="bad" style={{ fontSize: '0.85rem' }}>Piège : {v.trap}</span>}
            </article>
          ))}
        </div>
      </section>
      <section className="card stack">
        <h3 style={{ margin: 0 }}>Gestion du temps le jour de l’examen</h3>
        <p className="faint" style={{ margin: 0 }}>Répartissez le temps au prorata des points. Modifiez la durée et le barème selon votre sujet.</p>
        <div className="row">
          <label className="field">Durée (min)<input className="input" type="number" value={total} onChange={(e) => setTotal(+e.target.value)} /></label>
          <label className="field">Lecture du sujet (min)<input className="input" type="number" value={reading} onChange={(e) => setReading(+e.target.value)} /></label>
          <label className="field">Relecture (min)<input className="input" type="number" value={review} onChange={(e) => setReview(+e.target.value)} /></label>
        </div>
        <table className="table">
          <thead><tr><th scope="col">Partie</th><th scope="col">Points</th><th scope="col">Temps conseillé</th><th scope="col">À finir vers</th></tr></thead>
          <tbody>
            {parts.map((p, i) => {
              const m = pts ? (work * (+p.points || 0)) / pts : 0
              clock += m
              return (
                <tr key={i}>
                  <td><input className="input" value={p.name} onChange={(e) => setParts(parts.map((x, k) => (k === i ? { ...x, name: e.target.value } : x)))} aria-label="Nom de la partie" /></td>
                  <td><input className="input" style={{ width: '5rem' }} type="number" value={p.points} onChange={(e) => setParts(parts.map((x, k) => (k === i ? { ...x, points: e.target.value } : x)))} aria-label="Points" /></td>
                  <td>{Math.round(m)} min</td>
                  <td>{hm(clock)} après le début</td>
                </tr>
              )
            })}
          </tbody>
        </table>
        <div className="row">
          <button className="btn btn-sm" onClick={() => setParts([...parts, { name: `Exercice ${parts.length}`, points: 3 }])}>+ Partie</button>
          {parts.length > 1 && <button className="btn btn-sm btn-ghost" onClick={() => setParts(parts.slice(0, -1))}>− Partie</button>}
          <span className="faint">Total : {pts} points · environ {pts ? Math.round((work / pts) * 10) / 10 : 0} min par point</span>
        </div>
      </section>
    </div>
  )
}

const TABS = [['echiquier', '🧬 Échiquier de croisement', Echiquier], ['calculs', '🧮 Calculs (nombres nouveaux)', Calculs],
  ['code', '🔤 Code génétique et mutations', CodeGenetique], ...MORE_TOOLS, ['relier', '🔗 Jeu : relier', MatchGame], ['methode', '🎯 Méthode BAC', Methode]]

export default function Tools() {
  const [params, setParams] = useSearchParams()
  const tab = TABS.find((t) => t[0] === params.get('outil')) || TABS[0]
  const Comp = tab[2]
  return (
    <div className="stack" style={{ maxWidth: 1100 }}>
      <div>
        <h1 style={{ margin: 0 }}>Outils BAC</h1>
        <p className="muted">Pour s’entraîner sur ce qui revient au BAC : croisements, arbres généalogiques, calculs, énergie, génie génétique, méiose, métamorphisme et méthode de rédaction. Tout fonctionne sans connexion.</p>
      </div>
      <div className="tabs" role="tablist">
        {TABS.map(([k, l]) => <button key={k} role="tab" aria-selected={tab[0] === k} className={`btn btn-sm ${tab[0] === k ? 'btn-primary' : ''}`} onClick={() => setParams({ outil: k })}>{l}</button>)}
      </div>
      <Comp />
    </div>
  )
}
