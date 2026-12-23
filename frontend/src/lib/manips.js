// Interactive lab manipulations (2BAC SVT). Results are computed by simple rules taken from the
// course (what each reagent does), so a student who skips or swaps a step sees the consequence.
// These are teaching simulations, not measurements. Self-check: node tools/check-manips.mjs

// =========================================================================== DNA from a banana
// Each action: id, label, why (shown after), and quantity options for some reagents.
export const DNA_ACTIONS = {
  ecraser: { label: 'Écraser la banane dans un mortier', icon: '🍌' },
  sel: { label: 'Ajouter de l’eau salée (NaCl)', icon: '🧂', amounts: { peu: 'une pincée', bon: '1 cuillère à café', trop: '5 cuillères à soupe' } },
  detergent: { label: 'Ajouter du liquide vaisselle (détergent)', icon: '🧴', amounts: { peu: '2 gouttes', bon: '1 cuillère à café', trop: 'un demi-verre' } },
  ananas: { label: 'Ajouter du jus d’ananas frais (protéases)', icon: '🍍' },
  chauffer: { label: 'Bain-marie à 60 °C pendant 10 min', icon: '♨' },
  filtrer: { label: 'Filtrer (filtre à café)', icon: '☕' },
  alcool_froid: { label: 'Verser de l’alcool glacé doucement le long de la paroi', icon: '🧊' },
  alcool_tiede: { label: 'Verser de l’alcool à température ambiante', icon: '🍶' },
  agiter: { label: 'Agiter fortement le tube', icon: '🌀' },
}

// steps: [{ id, amount? }] in the order done. Returns yield 0..100, purity, aspect and explanations.
export function dnaResult(steps) {
  const at = (id) => steps.findIndex((s) => s.id === id)
  const has = (id) => at(id) !== -1
  const amount = (id) => steps.find((s) => s.id === id)?.amount
  const alc = [at('alcool_froid'), at('alcool_tiede')].filter((i) => i !== -1)
  const alcAt = alc.length ? Math.min(...alc) : -1
  const before = (id) => has(id) && (alcAt === -1 || at(id) < alcAt)
  const notes = []
  let y = 100
  let purity = 'bonne'
  let filaments = 'longs'

  if (alcAt === -1) {
    return { yield: 0, purity: '—', filaments: 'aucun', visible: false, notes: [
      { ok: false, text: 'Pas d’alcool : l’ADN reste dissous dans l’eau. L’ADN est soluble dans l’eau salée mais insoluble dans l’alcool : c’est l’alcool qui le fait précipiter en filaments blancs.' }] }
  }
  if (!before('ecraser')) { y *= 0.25; notes.push({ ok: false, text: 'Banane non écrasée avant : la plupart des cellules restent entières, peu d’ADN est libéré.' }) }
  else notes.push({ ok: true, text: 'Écraser casse les parois et sépare les cellules : plus de cellules au contact des réactifs.' })

  if (!before('detergent')) { y *= 0.12; notes.push({ ok: false, text: 'Sans détergent : membrane plasmique et enveloppe nucléaire (bicouches de lipides) restent intactes, l’ADN reste enfermé dans le noyau.' }) }
  else if (amount('detergent') === 'peu') { y *= 0.55; notes.push({ ok: false, text: 'Trop peu de détergent : une partie seulement des membranes est dissoute.' }) }
  else if (amount('detergent') === 'trop') { y *= 0.85; purity = 'moyenne'; notes.push({ ok: false, text: 'Beaucoup trop de détergent : énormément de mousse qui gêne la filtration et salit la pelote.' }) }
  else notes.push({ ok: true, text: 'Le détergent dissout les lipides des membranes : l’ADN sort du noyau.' })

  if (!before('sel')) { y *= 0.4; filaments = 'fins et dispersés'; notes.push({ ok: false, text: 'Sans sel : les groupements phosphate de l’ADN (chargés −) se repoussent, les molécules ne s’agrègent pas en pelote. Le sel (Na⁺) neutralise ces charges.' }) }
  else if (amount('sel') === 'peu') { y *= 0.7; notes.push({ ok: false, text: 'Trop peu de sel : les charges de l’ADN ne sont neutralisées qu’en partie.' }) }
  else if (amount('sel') === 'trop') { purity = 'moyenne'; notes.push({ ok: false, text: 'Beaucoup trop de sel : il précipite lui aussi avec l’alcool (cristaux blancs mêlés à l’ADN).' }) }
  else notes.push({ ok: true, text: 'Le sel neutralise les charges négatives de l’ADN : les molécules s’agrègent.' })

  if (has('detergent') && has('sel') && has('ecraser') && at('ecraser') > Math.max(at('detergent'), at('sel'))) {
    y *= 0.8; notes.push({ ok: false, text: 'Ordre inhabituel : on écrase d’abord, puis on ajoute le tampon (eau salée + détergent) pour que tout le broyat en profite.' })
  }
  if (!before('filtrer')) { purity = 'mauvaise'; notes.push({ ok: false, text: 'Pas de filtration avant l’alcool : les débris de pulpe et de parois se mêlent aux filaments d’ADN.' }) }
  else notes.push({ ok: true, text: 'La filtration retire les débris cellulaires (parois, amidon, fibres).' })

  if (before('ananas')) { if (purity === 'bonne') purity = 'très bonne'; y *= 1.05; notes.push({ ok: true, text: 'Bonus : les protéases de l’ananas digèrent les protéines (histones) liées à l’ADN, la pelote est plus pure.' }) }
  if (before('chauffer')) { y *= 1.05; notes.push({ ok: true, text: 'Bonus : 60 °C dénature les enzymes (DNases) qui coupent l’ADN. Pas plus chaud, sinon l’ADN se dénature.' }) }

  if (alc.length && at('alcool_tiede') !== -1 && (at('alcool_froid') === -1 || at('alcool_tiede') < at('alcool_froid'))) {
    y *= 0.6; notes.push({ ok: false, text: 'Alcool à température ambiante : la précipitation est plus faible. L’alcool glacé rend l’ADN encore moins soluble.' })
  } else notes.push({ ok: true, text: 'L’alcool glacé versé doucement forme une couche au-dessus : l’ADN précipite à l’interface.' })

  if (has('agiter') && at('agiter') > alcAt) { y *= 0.55; filaments = 'courts et cassés'; notes.push({ ok: false, text: 'Agiter après l’alcool mélange les deux phases et casse les longues molécules d’ADN : filaments courts.' }) }

  y = Math.max(0, Math.min(100, Math.round(y)))
  return { yield: y, purity, filaments, visible: y >= 8, notes }
}

// =========================================================================== yeasts (ExAO)
export const TEMP_FACTOR = { 5: 0.15, 20: 0.55, 35: 1, 60: 0 }
// Conditions: { air: bool (aerated start), glucose: 'debut'|'t5'|'aucun', temp }
// Returns O2 (mg/L), CO2 (relative) and ethanol (relative) curves over 20 min, and end tests.
export function yeastRun({ air, glucose, temp }) {
  const f = TEMP_FACTOR[temp] ?? 0
  let o2 = air ? 8 : 0
  let co2 = 0.3
  let eth = 0
  const O2 = [[0, o2]]; const CO2 = [[0, co2]]; const ETH = [[0, eth]]
  const dt = 0.25
  for (let t = dt; t <= 20 + 1e-9; t += dt) {
    const sugar = glucose === 'debut' || (glucose === 't5' && t >= 5)
    const resp = (sugar ? 0.55 : 0.04) * f              // mg O2 / L / min
    if (o2 > 0.05) {
      const used = Math.min(o2, resp * dt)
      o2 -= used
      co2 += used * 0.9                                  // QR = 1: as much CO2 released as O2 used (scaled units)
    } else if (sugar && f > 0) {
      co2 += 0.18 * f * dt                               // fermentation: CO2 + ethanol, no O2 used
      eth += 0.18 * f * dt
    }
    const tt = Math.round(t * 100) / 100
    O2.push([tt, Math.max(0, o2)]); CO2.push([tt, co2]); ETH.push([tt, eth])
  }
  return {
    O2, CO2, ETH,
    limewater: co2 > 1.2,          // eau de chaux troublée
    ethanol: eth > 0.3,            // dichromate de potassium : orange → vert
    fermented: eth > 0.3,
    respired: air && O2.at(-1)[1] < 7.5,
    dead: f === 0,
  }
}

// =========================================================================== muscle (myogramme)
export const THRESHOLD_V = 1.5
export const MAX_V = 6
export const recruitment = (v) => (v < THRESHOLD_V ? 0 : Math.min(1, (v - THRESHOLD_V) / (MAX_V - THRESHOLD_V) * 0.85 + 0.15))
const TWITCH_PEAK = 0.04   // s, contraction phase
const LATENCY = 0.01       // s
const twitch = (t) => (t <= 0 ? 0 : (t / TWITCH_PEAK) * Math.exp(1 - t / TWITCH_PEAK))
export function myogram({ volts, hz, seconds = 1, fatigue = false }) {
  const A = recruitment(volts)
  const stims = []
  if (hz > 0) for (let s = 0.05; s < seconds; s += 1 / hz) stims.push(s)
  const pts = []
  const Tmax = 3.6
  const dt = 0.002
  for (let t = 0; t <= seconds + 1e-9; t += dt) {
    let sum = 0
    for (const [i, s] of stims.entries()) {
      if (s > t) break
      const tired = fatigue ? Math.max(0.15, 1 - i / (stims.length * 1.4)) : 1
      sum += A * tired * twitch(t - s - LATENCY)
    }
    pts.push([Math.round(t * 1000), Tmax * Math.tanh(sum / Tmax)])
  }
  const kind = A === 0 ? 'aucune réponse (intensité sous le seuil)'
    : hz <= 4 ? 'secousses musculaires isolées'
      : hz < 25 ? 'tétanos imparfait (fusion incomplète des secousses)'
        : 'tétanos parfait (fusion complète : plateau)'
  return { pts, stims, A, kind }
}

// =========================================================================== blood groups
export const GROUPS = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-']
export function agglutinates(group, serum) {
  const abo = group.replace(/[+-]/, '')
  if (serum === 'anti-A') return abo.includes('A')
  if (serum === 'anti-B') return abo.includes('B')
  if (serum === 'anti-D') return group.endsWith('+')
  return false
}

// =========================================================================== Ouchterlony
export const ANTIGENS = {
  albH: { label: 'Albumine humaine', radius: 0.55 },
  ova: { label: 'Ovalbumine (œuf)', radius: 0.42 },
  hb: { label: 'Hémoglobine humaine', radius: 0.5 },
  eau: { label: 'Eau physiologique (témoin)', radius: 0 },
}
export const SERA = {
  'anti-albH': { label: 'Sérum de lapin immunisé contre l’albumine humaine', targets: ['albH'] },
  'anti-ova': { label: 'Sérum de lapin immunisé contre l’ovalbumine', targets: ['ova'] },
  mix: { label: 'Sérum de lapin immunisé contre l’albumine humaine ET l’ovalbumine', targets: ['albH', 'ova'] },
  temoin: { label: 'Sérum de lapin non immunisé (témoin)', targets: [] },
}
// wells: array of 6 antigen ids (or null). Returns arcs and the relation between neighbouring wells.
export function ouchterlony(serum, wells) {
  const t = SERA[serum]?.targets || []
  const arcs = wells.map((ag, i) => (ag && t.includes(ag) ? { well: i, ag, radius: ANTIGENS[ag].radius } : null)).filter(Boolean)
  const pairs = []
  for (let i = 0; i < 6; i++) {
    const j = (i + 1) % 6
    const a = wells[i]; const b = wells[j]
    if (!a || !b) continue
    const pa = t.includes(a); const pb = t.includes(b)
    if (pa && pb) pairs.push({ i, j, relation: a === b ? 'identité (arcs fusionnés)' : 'non-identité (arcs croisés)' })
  }
  return { arcs, pairs }
}

// =========================================================================== Meselson & Stahl
// Bands after centrifugation in a CsCl gradient. density: 1 = ¹⁵N/¹⁵N (lourd), 0.5 = hybride, 0 = ¹⁴N/¹⁴N (léger).
export const REPLICATION_MODELS = { semi: 'semi-conservatif', conservatif: 'conservatif', dispersif: 'dispersif' }
export function meselsonBands(model, g) {
  if (g === 0) return [{ density: 1, fraction: 1 }]
  const k = 1 / 2 ** g
  if (model === 'conservatif') return [{ density: 1, fraction: k }, { density: 0, fraction: 1 - k }]
  if (model === 'dispersif') return [{ density: k, fraction: 1 }]
  return g === 1 ? [{ density: 0.5, fraction: 1 }] : [{ density: 0.5, fraction: 2 * k }, { density: 0, fraction: 1 - 2 * k }]
}

// =========================================================================== hemoglobin electrophoresis
// pH 8,6: both migrate towards +, HbS less (Glu6 → Val6 removes a negative charge).
export const HB_MIGRATION = { A: 0.72, S: 0.52 }
export const hbBands = (genotype) => [...new Set(genotype.split(''))].map((h) => ({ hb: h, x: HB_MIGRATION[h] }))
export const hbPhenotype = (g) => (g === 'SS' ? 'drépanocytaire (malade)' : g === 'AS' ? 'porteur sain (hétérozygote)' : 'sain (homozygote)')

// =========================================================================== Benioff plane
// Earthquake foci along a slab dipping at `angle` degrees from the trench (x = 0, z = 0).
export function benioffFoci(seed, angle) {
  let s = seed >>> 0 || 1
  const r = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 2 ** 32 }
  const t = Math.tan((angle * Math.PI) / 180)
  const xmax = Math.min(680, 380 / t)            // keep the foci above 400 km depth
  return Array.from({ length: 12 }, (_, i) => {
    const x = Math.round(15 + (i * (xmax - 15)) / 11 + (r() - 0.5) * 10)
    return { x: Math.max(5, x), z: Math.max(5, Math.round(Math.max(5, x) * t + (r() - 0.5) * 24)) }
  })
}
export function fitAngle(foci) {
  // least squares through the origin (trench): z = a x
  const a = foci.reduce((s, f) => s + f.x * f.z, 0) / foci.reduce((s, f) => s + f.x * f.x, 0)
  return (Math.atan(a) * 180) / Math.PI
}

// =========================================================================== microscope (mitose)
export const MITOSIS_PHASES = ['interphase', 'prophase', 'métaphase', 'anaphase', 'télophase']
