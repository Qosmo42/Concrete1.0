// Convertisseur d'unités du programme 2BAC SVT + calculs de conversion fréquents
// (taille réelle au microscope, g/L ↔ mol/L, profondeur ↔ pression/température).
import { useState } from 'react'
import { ToolHeader } from '../../components/workspace'
import { fmt, num } from '../../lib/plot'

// factor = value of 1 unit in the base unit of the category
const CATS = {
  longueur: { label: 'Longueur', units: { km: 1e3, m: 1, cm: 1e-2, mm: 1e-3, 'µm': 1e-6, nm: 1e-9, 'Å': 1e-10 }, hint: 'Cellule ≈ 10-100 µm ; mitochondrie ≈ 1-2 µm ; sarcomère ≈ 2-3 µm ; ADN : 3,4 nm par tour d’hélice (10 pb).' },
  volume: { label: 'Volume', units: { 'm³': 1e3, L: 1, 'dm³': 1, dL: 0.1, cL: 1e-2, mL: 1e-3, 'cm³': 1e-3, 'µL': 1e-6 } },
  masse: { label: 'Masse', units: { t: 1e6, kg: 1e3, g: 1, mg: 1e-3, 'µg': 1e-6, ng: 1e-9, pg: 1e-12 }, hint: 'Quantité d’ADN par noyau souvent donnée en pg (picogrammes).' },
  temps: { label: 'Temps', units: { 'Ma (million d’années)': 3.15576e13, an: 3.15576e7, j: 86400, h: 3600, min: 60, s: 1, ms: 1e-3 }, hint: '1 an = 365,25 j.' },
  energie: { label: 'Énergie', units: { kJ: 1e3, J: 1, kcal: 4184, cal: 4.184 }, hint: 'Hydrolyse de l’ATP ≈ 30,5 kJ/mol ; oxydation complète du glucose ≈ 2860 kJ/mol.' },
  concentration: { label: 'Concentration molaire', units: { 'mol/L': 1, 'mmol/L': 1e-3, 'µmol/L': 1e-6, 'nmol/L': 1e-9 } },
  massique: { label: 'Concentration massique', units: { 'g/L': 1, 'mg/mL': 1, 'mg/L': 1e-3, 'g/dL': 10, 'mg/dL': 1e-2 }, hint: 'Glycémie normale à jeun ≈ 0,7 à 1,1 g/L (70-110 mg/dL).' },
  pression: { label: 'Pression', units: { GPa: 1e9, MPa: 1e6, kbar: 1e8, bar: 1e5, atm: 101325, kPa: 1e3, Pa: 1 }, hint: 'Diagrammes P-T du métamorphisme : souvent en kbar ou GPa (1 GPa = 10 kbar).' },
  vitesse: { label: 'Vitesse', units: { 'cm/an': 1 / 3.15576e9, 'mm/an': 1 / 3.15576e10, 'km/Ma': 1 / 3.15576e10, 'm/s': 1, 'km/h': 1 / 3.6 }, hint: 'Vitesse des plaques : quelques cm/an. 1 mm/an = 1 km/Ma.' },
}
const TEMP = ['°C', 'K']

function Converter() {
  const [cat, setCat] = useState('longueur')
  const units = Object.keys(CATS[cat]?.units || {})
  const [from, setFrom] = useState('µm')
  const [value, setValue] = useState('1')
  const v = num(value)
  const isTemp = cat === 'temperature'
  const uList = isTemp ? TEMP : units
  const f = uList.includes(from) ? from : uList[0]
  const conv = (u) => {
    if (isTemp) return f === u ? v : f === '°C' ? v + 273.15 : v - 273.15
    return (v * CATS[cat].units[f]) / CATS[cat].units[u]
  }
  return (
    <section className="card stack">
      <div className="chip-row" role="tablist" aria-label="Grandeur">
        {[...Object.entries(CATS).map(([k, c]) => [k, c.label]), ['temperature', 'Température']].map(([k, l]) => (
          <button key={k} role="tab" aria-selected={cat === k} className={`chip ${cat === k ? 'active' : ''}`} onClick={() => { setCat(k); setFrom(k === 'temperature' ? '°C' : Object.keys(CATS[k].units)[1] || Object.keys(CATS[k].units)[0]) }}>{l}</button>
        ))}
      </div>
      <div className="row">
        <input className="input" style={{ maxWidth: 200, fontSize: '1.1rem' }} inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value)} aria-label="Valeur" />
        <select className="input" style={{ maxWidth: 220 }} value={f} onChange={(e) => setFrom(e.target.value)} aria-label="Unité de départ">{uList.map((u) => <option key={u}>{u}</option>)}</select>
      </div>
      {Number.isFinite(v) ? (
        <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(170px, 1fr))', gap: '0.5rem' }}>
          {uList.filter((u) => u !== f).map((u) => <div key={u} className="kpi"><strong>{fmt(conv(u), 5)}</strong><span>{u}</span></div>)}
        </div>
      ) : <p className="faint">Saisissez un nombre.</p>}
      {CATS[cat]?.hint && <p className="faint" style={{ margin: 0 }}>{CATS[cat].hint}</p>}
    </section>
  )
}

function Microscope() {
  const [measured, setMeasured] = useState('25')
  const [mUnit, setMUnit] = useState('mm')
  const [g, setG] = useState('400')
  const real = (num(measured) * CATS.longueur.units[mUnit]) / num(g)
  return (
    <section className="card stack">
      <h2 className="section-title" style={{ margin: 0 }}>Taille réelle au microscope</h2>
      <p className="muted" style={{ margin: 0 }}>Taille réelle = taille mesurée sur l’image ÷ grossissement.</p>
      <div className="row">
        <label className="field">Taille mesurée<input className="input" inputMode="decimal" value={measured} onChange={(e) => setMeasured(e.target.value)} /></label>
        <label className="field">Unité<select className="input" value={mUnit} onChange={(e) => setMUnit(e.target.value)}>{['cm', 'mm'].map((u) => <option key={u}>{u}</option>)}</select></label>
        <label className="field">Grossissement (×)<input className="input" inputMode="decimal" value={g} onChange={(e) => setG(e.target.value)} /></label>
      </div>
      {Number.isFinite(real) && real > 0 && (
        <ol className="steps-list">
          <li>Conversion : {measured} {mUnit} = {fmt(real * num(g) * 1e6, 5)} µm</li>
          <li>Taille réelle = {fmt(real * num(g) * 1e6, 5)} ÷ {g} = <strong>{fmt(real * 1e6, 4)} µm</strong> ({fmt(real * 1e9, 4)} nm)</li>
        </ol>
      )}
    </section>
  )
}

const MOLAR = [['Glucose C₆H₁₂O₆', 180], ['Saccharose C₁₂H₂₂O₁₁', 342], ['Éthanol C₂H₅OH', 46], ['Acide pyruvique C₃H₄O₃', 88], ['Acide lactique C₃H₆O₃', 90], ['NaCl', 58.5], ['O₂', 32], ['CO₂', 44]]
function Molar() {
  const [m, setM] = useState('180')
  const [cm, setCm] = useState('1')
  const c = num(cm) / num(m)
  return (
    <section className="card stack">
      <h2 className="section-title" style={{ margin: 0 }}>Concentration massique ↔ molaire</h2>
      <p className="muted" style={{ margin: 0 }}>C (mol/L) = Cm (g/L) ÷ M (g/mol).</p>
      <div className="row">
        <label className="field">Substance
          <select className="input" value={m} onChange={(e) => setM(e.target.value)}>{MOLAR.map(([n, v]) => <option key={n} value={v}>{n} — {v} g/mol</option>)}<option value="">Autre…</option></select>
        </label>
        <label className="field">M (g/mol)<input className="input" inputMode="decimal" value={m} onChange={(e) => setM(e.target.value)} /></label>
        <label className="field">Cm (g/L)<input className="input" inputMode="decimal" value={cm} onChange={(e) => setCm(e.target.value)} /></label>
      </div>
      {Number.isFinite(c) && <p style={{ margin: 0 }}>C = {cm} ÷ {m} = <strong>{fmt(c, 4)} mol/L</strong> = {fmt(c * 1000, 4)} mmol/L</p>}
    </section>
  )
}

function Depth() {
  const [z, setZ] = useState('20')
  const [rho, setRho] = useState('2700')
  const [grad, setGrad] = useState('30')
  const [t0, setT0] = useState('15')
  const p = num(rho) * 9.81 * num(z) * 1000
  const t = num(t0) + num(grad) * num(z)
  return (
    <section className="card stack">
      <h2 className="section-title" style={{ margin: 0 }}>Profondeur → pression et température</h2>
      <p className="muted" style={{ margin: 0 }}>Pression lithostatique P = ρ·g·h ; température T = T₀ + gradient × profondeur. Ordres de grandeur pour lire un diagramme P-T.</p>
      <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: '0.6rem' }}>
        <label className="field">Profondeur (km)<input className="input" inputMode="decimal" value={z} onChange={(e) => setZ(e.target.value)} /></label>
        <label className="field">Masse volumique ρ (kg/m³)<input className="input" inputMode="decimal" value={rho} onChange={(e) => setRho(e.target.value)} /></label>
        <label className="field">Gradient (°C/km)<input className="input" inputMode="decimal" value={grad} onChange={(e) => setGrad(e.target.value)} /></label>
        <label className="field">T en surface (°C)<input className="input" inputMode="decimal" value={t0} onChange={(e) => setT0(e.target.value)} /></label>
      </div>
      {Number.isFinite(p) && Number.isFinite(t) && (
        <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: '0.5rem' }}>
          <div className="kpi"><strong>{fmt(p / 1e8, 3)} kbar</strong><span>pression ({fmt(p / 1e9, 3)} GPa)</span></div>
          <div className="kpi"><strong>{fmt(t, 4)} °C</strong><span>température</span></div>
        </div>
      )}
      <p className="faint" style={{ margin: 0 }}>Gradient ≈ 30 °C/km en moyenne dans la croûte continentale ; plus faible (≈ 10 °C/km) dans une zone de subduction (métamorphisme HP-BT), plus fort près d’une intrusion.</p>
    </section>
  )
}

export default function Units() {
  return (
    <div className="tool-shell">
      <ToolHeader icon="swap" title="Convertisseur d’unités">Les unités et conversions rencontrées en 2BAC SVT, avec les calculs fréquents des exercices.</ToolHeader>
      <Converter />
      <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 380px), 1fr))', alignItems: 'start' }}>
        <Microscope /><Molar /><Depth />
      </div>
    </div>
  )
}
