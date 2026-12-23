// Calculateur génétique (saisie libre, étapes affichées). Complète les « Outils BAC »
// (échiquier et exercices générés) sans les dupliquer : ici l'élève entre SES données.
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ToolHeader } from '../../components/workspace'
import { chiSquare, CHI2_5, ratioLabel } from '../../lib/genetics'
import { fmt, num } from '../../lib/plot'

const frac = (p) => {
  for (const d of [1, 2, 4, 8, 16, 32, 64, 128, 256]) { const n = p * d; if (Math.abs(n - Math.round(n)) < 1e-9) return d === 1 ? String(Math.round(n)) : `${Math.round(n)}/${d}` }
  return fmt(p, 4)
}

// ------------------------------------------------------------------ product rule
const GENOS = ['AA', 'Aa', 'aa']
function geneProbs(g1, g2, codominant) {
  const gam = (g) => [g[0], g[1]]
  const out = {}
  gam(g1).forEach((a) => gam(g2).forEach((b) => { const k = [a, b].sort().join(''); out[k] = (out[k] || 0) + 0.25 }))
  const pheno = codominant ? { '[A]': out.AA || 0, '[Aa] intermédiaire': out.Aa || 0, '[a]': out.aa || 0 } : { '[A] dominant': (out.AA || 0) + (out.Aa || 0), '[a] récessif': out.aa || 0 }
  return { geno: out, pheno }
}
const rename = (s, L) => s.replace(/A/g, L.toUpperCase()).replace(/a/g, L.toLowerCase())

function Product() {
  const [genes, setGenes] = useState([
    { L: 'A', p1: 'Aa', p2: 'Aa', co: false, target: 'pheno:[A] dominant' },
    { L: 'B', p1: 'Aa', p2: 'aa', co: false, target: 'geno:aa' },
  ])
  const [n, setN] = useState('400')
  const set = (i, patch) => setGenes(genes.map((g, k) => (k === i ? { ...g, ...patch } : g)))
  const rows = genes.map((g) => {
    const r = geneProbs(g.p1, g.p2, g.co)
    const [kind, key] = g.target.split(':')
    const p = g.target === 'any' ? 1 : kind === 'geno' ? r.geno[key] || 0 : r.pheno[key] || 0
    return { g, r, p }
  })
  const total = rows.reduce((a, r) => a * r.p, 1)
  return (
    <section className="card stack">
      <p className="muted" style={{ margin: 0 }}>Gènes indépendants (sur des chromosomes différents) : la probabilité d’une combinaison est le <strong>produit</strong> des probabilités de chaque gène.</p>
      <div style={{ overflowX: 'auto' }}>
        <table className="table">
          <thead><tr><th>Gène</th><th>Parent 1</th><th>Parent 2</th><th>Codominance</th><th>Je cherche</th><th>Probabilité</th><th /></tr></thead>
          <tbody>
            {rows.map(({ g, r, p }, i) => (
              <tr key={i}>
                <td><input className="input" style={{ width: 56 }} maxLength={1} value={g.L} onChange={(e) => set(i, { L: e.target.value.replace(/[^a-z]/i, '').slice(0, 1) || g.L })} aria-label="Lettre du gène" /></td>
                {['p1', 'p2'].map((k) => <td key={k}><select className="input" value={g[k]} onChange={(e) => set(i, { [k]: e.target.value })} aria-label={k}>{GENOS.map((x) => <option key={x} value={x}>{rename(x, g.L)}</option>)}</select></td>)}
                <td><input type="checkbox" checked={g.co} onChange={(e) => set(i, { co: e.target.checked, target: 'any' })} aria-label="Codominance" /></td>
                <td>
                  <select className="input" value={g.target} onChange={(e) => set(i, { target: e.target.value })} aria-label="Cible">
                    <option value="any">peu importe</option>
                    <optgroup label="Génotype">{GENOS.map((x) => <option key={x} value={`geno:${x}`}>{rename(x, g.L)}</option>)}</optgroup>
                    <optgroup label="Phénotype">{Object.keys(r.pheno).map((x) => <option key={x} value={`pheno:${x}`}>{rename(x.split(' ')[0], g.L)} {x.split(' ').slice(1).join(' ')}</option>)}</optgroup>
                  </select>
                </td>
                <td className="mono"><strong>{frac(p)}</strong></td>
                <td>{genes.length > 1 && <button className="tbtn" onClick={() => setGenes(genes.filter((_, k) => k !== i))} aria-label="Retirer le gène">✕</button>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {genes.length < 4 && <button className="btn btn-sm" style={{ justifySelf: 'start' }} onClick={() => setGenes([...genes, { L: 'CDEF'[genes.length - 1] || 'D', p1: 'Aa', p2: 'Aa', co: false, target: 'any' }])}>+ Gène</button>}
      <h3 className="section-title" style={{ margin: 0 }}>Étapes</h3>
      <ol className="steps-list">
        {rows.map(({ g, r, p }, i) => (
          <li key={i}>
            Gène {g.L} : {rename(g.p1, g.L)} × {rename(g.p2, g.L)} → gamètes {[...new Set(g.p1)].map((x) => rename(x, g.L)).join(', ')} × {[...new Set(g.p2)].map((x) => rename(x, g.L)).join(', ')} ;
            descendance {Object.entries(r.geno).map(([k, v]) => `${frac(v)} ${rename(k, g.L)}`).join(' + ')} ; probabilité cherchée = <strong>{frac(p)}</strong>
          </li>
        ))}
        <li>Règle du produit : {rows.map((r) => frac(r.p)).join(' × ')} = <strong>{frac(total)}</strong> ({fmt(total * 100, 3)} %)</li>
        <li>
          Effectif attendu sur <input className="input" style={{ width: 90, display: 'inline-block', padding: '0.2rem 0.4rem' }} inputMode="numeric" value={n} onChange={(e) => setN(e.target.value)} aria-label="Effectif total" /> descendants :
          {' '}{frac(total)} × {n} = <strong>{fmt(total * num(n), 4)}</strong>
        </li>
      </ol>
      <p className="faint" style={{ margin: 0 }}>Nombre de types de gamètes d’un parent = 2ⁿ (n = nombre de gènes à l’état hétérozygote). Gènes liés : utilisez l’onglet « Distance génétique » ou l’échiquier des <Link to="/app/outils?outil=echiquier">Outils BAC</Link>.</p>
    </section>
  )
}

// ------------------------------------------------------------------ chi-square
const RATIOS = { '3:1': [3, 1], '1:1': [1, 1], '1:2:1': [1, 2, 1], '9:3:3:1': [9, 3, 3, 1], '1:1:1:1': [1, 1, 1, 1], '2:1 (létal)': [2, 1] }
function Chi2() {
  const [ratio, setRatio] = useState('9:3:3:1')
  const [custom, setCustom] = useState('')
  const [obs, setObs] = useState(['315', '108', '101', '32'])
  const parts = ratio === 'custom' ? custom.split(/[:;,\s]+/).map(num).filter((x) => x > 0) : RATIOS[ratio]
  const k = parts.length
  const values = Array.from({ length: k }, (_, i) => num(obs[i] ?? ''))
  const ok = k >= 2 && values.every((v) => Number.isFinite(v) && v >= 0) && values.some((v) => v > 0)
  const sum = parts.reduce((a, b) => a + b, 0)
  const res = ok ? chiSquare(values, parts.map((p) => p / sum)) : null
  const crit = res ? CHI2_5[res.ddl] : null
  return (
    <section className="card stack">
      <p className="muted" style={{ margin: 0 }}>Test du χ² de conformité : les effectifs observés sont-ils conformes aux proportions théoriques (risque 5 %) ?</p>
      <div className="row">
        <label className="field">Proportions théoriques
          <select className="input" value={ratio} onChange={(e) => setRatio(e.target.value)}>{Object.keys(RATIOS).map((r) => <option key={r}>{r}</option>)}<option value="custom">Autres…</option></select>
        </label>
        {ratio === 'custom' && <label className="field">Proportions (ex. 9:3:4)<input className="input" value={custom} onChange={(e) => setCustom(e.target.value)} /></label>}
      </div>
      <div className="row">
        {Array.from({ length: k }, (_, i) => (
          <label key={i} className="field" style={{ width: 120 }}>Classe {i + 1} ({parts[i]})
            <input className="input" inputMode="numeric" value={obs[i] ?? ''} onChange={(e) => { const o = [...obs]; o[i] = e.target.value; setObs(o) }} />
          </label>
        ))}
      </div>
      {res && (
        <>
          <table className="table">
            <thead><tr><th>Classe</th><th>Observé (O)</th><th>Attendu (A = N × p)</th><th>(O − A)² / A</th></tr></thead>
            <tbody>{values.map((o, i) => <tr key={i}><td>{i + 1}</td><td>{o}</td><td>{res.n} × {parts[i]}/{sum} = {fmt(res.expected[i], 4)}</td><td>{fmt(res.terms[i], 4)}</td></tr>)}</tbody>
          </table>
          <ol className="steps-list">
            <li>N = {res.n} ; χ² = Σ (O − A)² / A = <strong>{fmt(res.chi2, 4)}</strong></li>
            <li>Degrés de liberté = nombre de classes − 1 = {res.ddl} ; valeur seuil (α = 5 %) = {crit ?? '—'}</li>
            <li>{crit == null ? 'Seuil non tabulé ici.' : res.chi2 < crit
              ? <>χ² calculé ({fmt(res.chi2, 3)}) &lt; {crit} : les écarts sont dus au hasard, <strong>les résultats sont conformes</strong> aux proportions {ratioLabel(parts.map((p) => p / sum))}.</>
              : <>χ² calculé ({fmt(res.chi2, 3)}) ≥ {crit} : <strong>les résultats ne sont pas conformes</strong> à l’hypothèse (risque d’erreur 5 %).</>}</li>
          </ol>
          {res.expected.some((e) => e < 5) && <div className="alert alert-warn">Un effectif attendu est inférieur à 5 : le test du χ² est peu fiable.</div>}
        </>
      )}
    </section>
  )
}

// ------------------------------------------------------------------ genetic distance
function Distance() {
  const [counts, setCounts] = useState({ p1: '412', p2: '398', r1: '92', r2: '98' })
  const [d, setD] = useState('20')
  const v = Object.fromEntries(Object.entries(counts).map(([k, x]) => [k, num(x)]))
  const total = v.p1 + v.p2 + v.r1 + v.r2
  const rec = v.r1 + v.r2
  const r = num(d) / 100
  return (
    <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 360px), 1fr))', alignItems: 'start' }}>
      <section className="card stack">
        <h2 className="section-title" style={{ margin: 0 }}>Test-cross → distance entre deux gènes liés</h2>
        <div className="grid" style={{ gridTemplateColumns: '1fr 1fr', gap: '0.5rem' }}>
          {[['p1', 'Parental 1'], ['p2', 'Parental 2'], ['r1', 'Recombiné 1'], ['r2', 'Recombiné 2']].map(([k, l]) => (
            <label key={k} className="field">{l}<input className="input" inputMode="numeric" value={counts[k]} onChange={(e) => setCounts({ ...counts, [k]: e.target.value })} /></label>
          ))}
        </div>
        {total > 0 && (
          <ol className="steps-list">
            <li>Phénotypes recombinés (les moins nombreux) : {fmt(rec)} sur {fmt(total)} descendants.</li>
            <li>Taux de recombinaison = {fmt(rec)} / {fmt(total)} × 100 = <strong>{fmt((rec / total) * 100, 4)} %</strong></li>
            <li>Distance génétique = <strong>{fmt((rec / total) * 100, 4)} cMg</strong> (1 % de recombinés = 1 centimorgan).</li>
          </ol>
        )}
        {rec > Math.min(v.p1, v.p2) && <div className="alert alert-warn">Les « recombinés » sont plus nombreux qu’un phénotype parental : vérifiez la saisie (les phénotypes parentaux sont majoritaires).</div>}
      </section>
      <section className="card stack">
        <h2 className="section-title" style={{ margin: 0 }}>Distance → gamètes d’un double hétérozygote</h2>
        <label className="field">Distance (cMg)<input className="input" inputMode="decimal" value={d} onChange={(e) => setD(e.target.value)} /></label>
        {r >= 0 && r <= 0.5 ? (
          <ol className="steps-list">
            <li>Gamètes recombinés : {fmt(r * 100, 3)} % au total, soit {fmt((r / 2) * 100, 3)} % chacun.</li>
            <li>Gamètes parentaux : {fmt((1 - r) * 100, 3)} % au total, soit <strong>{fmt(((1 - r) / 2) * 100, 3)} %</strong> chacun.</li>
            <li>Test-cross attendu sur 1000 descendants : {fmt(((1 - r) / 2) * 1000, 4)} / {fmt(((1 - r) / 2) * 1000, 4)} / {fmt((r / 2) * 1000, 4)} / {fmt((r / 2) * 1000, 4)}.</li>
          </ol>
        ) : <p className="faint">La distance doit être comprise entre 0 et 50 cMg.</p>}
      </section>
    </div>
  )
}

// ------------------------------------------------------------------ Hardy-Weinberg
function HardyWeinberg() {
  const [c, setC] = useState({ AA: '360', Aa: '480', aa: '160' })
  const [f, setF] = useState('1/2500')
  const n = num(c.AA) + num(c.Aa) + num(c.aa)
  const p = (2 * num(c.AA) + num(c.Aa)) / (2 * n)
  const q = 1 - p
  const exp = [p * p * n, 2 * p * q * n, q * q * n]
  const obs = [num(c.AA), num(c.Aa), num(c.aa)]
  const chi = exp.reduce((s, e, i) => s + ((obs[i] - e) ** 2) / e, 0)
  const fv = f.includes('/') ? num(f.split('/')[0]) / num(f.split('/')[1]) : num(f)
  const qq = Math.sqrt(fv)
  return (
    <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 360px), 1fr))', alignItems: 'start' }}>
      <section className="card stack">
        <h2 className="section-title" style={{ margin: 0 }}>Effectifs des génotypes → fréquences et équilibre</h2>
        <div className="row">{['AA', 'Aa', 'aa'].map((k) => <label key={k} className="field" style={{ width: 110 }}>{k}<input className="input" inputMode="numeric" value={c[k]} onChange={(e) => setC({ ...c, [k]: e.target.value })} /></label>)}</div>
        {n > 0 && Number.isFinite(p) && (
          <ol className="steps-list">
            <li>N = {fmt(n)} ; f(A) = p = (2 × {c.AA} + {c.Aa}) / (2 × {fmt(n)}) = <strong>{fmt(p, 4)}</strong> ; f(a) = q = 1 − p = <strong>{fmt(q, 4)}</strong></li>
            <li>Effectifs attendus à l’équilibre : p²N = {fmt(exp[0], 4)} ; 2pqN = {fmt(exp[1], 4)} ; q²N = {fmt(exp[2], 4)}</li>
            <li>χ² = {fmt(chi, 4)} ; ddl = 3 − 1 − 1 = 1 (une fréquence estimée) ; seuil 3,84.</li>
            <li>{chi < 3.84 ? <>La population <strong>est en équilibre</strong> de Hardy-Weinberg (risque 5 %).</> : <>La population <strong>n’est pas en équilibre</strong> de Hardy-Weinberg (risque 5 %).</>}</li>
          </ol>
        )}
      </section>
      <section className="card stack">
        <h2 className="section-title" style={{ margin: 0 }}>Fréquence d’une maladie récessive → porteurs</h2>
        <label className="field">Fréquence des malades (q²), ex. 1/2500 ou 0,0004<input className="input" value={f} onChange={(e) => setF(e.target.value)} /></label>
        {fv > 0 && fv < 1 && (
          <ol className="steps-list">
            <li>Population supposée en équilibre : q² = {fmt(fv, 4)} → q = √q² = <strong>{fmt(qq, 4)}</strong></li>
            <li>p = 1 − q = {fmt(1 - qq, 4)}</li>
            <li>Porteurs sains (hétérozygotes) : 2pq = <strong>{fmt(2 * (1 - qq) * qq, 4)}</strong>, soit environ 1 personne sur {fmt(1 / (2 * (1 - qq) * qq), 3)}.</li>
          </ol>
        )}
      </section>
    </div>
  )
}

const TABS = [['produit', 'Probabilités (gènes indépendants)', Product], ['chi2', 'Test du χ²', Chi2], ['distance', 'Distance génétique', Distance], ['hw', 'Hardy-Weinberg', HardyWeinberg]]

export default function GeneticsCalc() {
  const [tab, setTab] = useState('produit')
  const Comp = TABS.find((t) => t[0] === tab)[2]
  return (
    <div className="tool-shell">
      <ToolHeader icon="dna" title="Calculateur génétique">Entrez vos propres données d’exercice : chaque calcul est détaillé étape par étape, comme sur une copie.</ToolHeader>
      <div className="chip-row" role="tablist">{TABS.map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} className={`chip ${tab === k ? 'active' : ''}`} onClick={() => setTab(k)}>{l}</button>)}</div>
      <Comp />
    </div>
  )
}
