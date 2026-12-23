// Calculations for the new BAC tools (all deterministic, checked by tools/check-svtcalc.mjs).

// ---------------------------------------------------------------- energy (chapitres 1 et 2)
export const ATP_KJ = 30.5          // kJ/mol libérés par l’hydrolyse d’une mole d’ATP
export const GLUCOSE_KJ = 2860      // kJ/mol libérés par l’oxydation complète d’une mole de glucose
export const GLUCOSE_G_PER_MOL = 180

// Bilan de la respiration cellulaire pour 1 glucose (valeurs du manuel : 3 ATP / NADH, 2 ATP / FADH₂)
export const RESPIRATION_STEPS = [
  { step: 'Glycolyse (hyaloplasme)', atp: 2, nadh: 2, fadh2: 0 },
  { step: 'Pyruvate → acétyl-CoA (matrice)', atp: 0, nadh: 2, fadh2: 0 },
  { step: 'Cycle de Krebs (matrice), 2 tours', atp: 2, nadh: 6, fadh2: 2 },
]
export function respirationBalance() {
  const t = RESPIRATION_STEPS.reduce((a, s) => ({ atp: a.atp + s.atp, nadh: a.nadh + s.nadh, fadh2: a.fadh2 + s.fadh2 }), { atp: 0, nadh: 0, fadh2: 0 })
  const chain = t.nadh * 3 + t.fadh2 * 2
  return { ...t, chain, total: t.atp + chain }
}
export const FERMENTATION_ATP = 2
export const yieldPercent = (atp) => (100 * atp * ATP_KJ) / GLUCOSE_KJ

export function qr(co2, o2) { return o2 > 0 ? co2 / o2 : NaN }
export function qrSubstrate(q) {
  if (!Number.isFinite(q)) return null
  if (q > 0.95 && q < 1.05) return 'des glucides (QR ≈ 1)'
  if (q >= 0.76 && q <= 0.85) return 'des protides (QR ≈ 0,8)'
  if (q >= 0.66 && q < 0.76) return 'des lipides (QR ≈ 0,7)'
  if (q >= 1.05) return 'QR > 1 : production de CO₂ sans O₂ en plus (fermentation associée, ou mise en réserve de glucides en lipides)'
  return 'un mélange de nutriments (valeur intermédiaire)'
}

// ---------------------------------------------------------------- génie génétique : restriction
export const ENZYMES = {
  EcoRI: { site: 'GAATTC', cut: 1 },
  BamHI: { site: 'GGATCC', cut: 1 },
  HindIII: { site: 'AAGCTT', cut: 1 },
  SmaI: { site: 'CCCGGG', cut: 3 },
}
export function cutPositions(seq, names) {
  const cuts = new Set()
  for (const n of names) {
    const { site, cut } = ENZYMES[n]
    for (let i = seq.indexOf(site); i !== -1; i = seq.indexOf(site, i + 1)) cuts.add(i + cut)
  }
  return [...cuts].sort((a, b) => a - b)
}
export function fragments(seq, names) {
  const pos = [0, ...cutPositions(seq, names), seq.length]
  const out = []
  for (let i = 1; i < pos.length; i++) out.push(pos[i] - pos[i - 1])
  return out
}
// migration (0 = puits, 1 = bas du gel): proportional to -log10(size) between 50 and 3000 pb
export function migration(size) {
  const lo = Math.log10(50); const hi = Math.log10(3000)
  return Math.min(1, Math.max(0, (hi - Math.log10(size)) / (hi - lo)))
}

// ---------------------------------------------------------------- mitose / méiose : quantité d’ADN
// q = quantité d’ADN par cellule en unités Q (cellule 2n en G1 = 1); chromatids per chromosome
export function divisionTable(kind, n2) {
  const n = n2 / 2
  if (kind === 'mitose') {
    return [
      { phase: 'Interphase G1', chromosomes: n2, chromatides: 1, q: 1 },
      { phase: 'Interphase S (réplication)', chromosomes: n2, chromatides: '1 → 2', q: '1 → 2' },
      { phase: 'Interphase G2', chromosomes: n2, chromatides: 2, q: 2 },
      { phase: 'Prophase', chromosomes: n2, chromatides: 2, q: 2 },
      { phase: 'Métaphase', chromosomes: n2, chromatides: 2, q: 2 },
      { phase: 'Anaphase', chromosomes: 2 * n2, chromatides: 1, q: 2 },
      { phase: 'Télophase (chaque cellule fille)', chromosomes: n2, chromatides: 1, q: 1 },
    ]
  }
  return [
    { phase: 'Interphase G1', chromosomes: n2, chromatides: 1, q: 1 },
    { phase: 'Interphase S (réplication)', chromosomes: n2, chromatides: '1 → 2', q: '1 → 2' },
    { phase: 'Prophase I', chromosomes: n2, chromatides: 2, q: 2 },
    { phase: 'Métaphase I', chromosomes: n2, chromatides: 2, q: 2 },
    { phase: 'Anaphase I', chromosomes: n2, chromatides: 2, q: 2 },
    { phase: 'Télophase I (chaque cellule)', chromosomes: n, chromatides: 2, q: 1 },
    { phase: 'Prophase II', chromosomes: n, chromatides: 2, q: 1 },
    { phase: 'Métaphase II', chromosomes: n, chromatides: 2, q: 1 },
    { phase: 'Anaphase II', chromosomes: n2, chromatides: 1, q: 1 },
    { phase: 'Télophase II (chaque gamète)', chromosomes: n, chromatides: 1, q: 0.5 },
  ]
}

// ---------------------------------------------------------------- métamorphisme : diagramme P-T
// Approximate textbook boundaries (Holdaway 1971 triple point ≈ 500 °C, 0,37 GPa). P in GPa, T in °C.
export const TRIPLE = { T: 504, P: 0.37 }
const andKy = (T) => TRIPLE.P + (T - TRIPLE.T) * 0.00108
const kySil = (T) => TRIPLE.P + (T - TRIPLE.T) * 0.00198
const andSil = (T) => TRIPLE.P + (T - TRIPLE.T) * -0.00147
export const BOUNDARIES = { andKy, kySil, andSil }
export function aluminosilicate(T, P) {
  if (T <= TRIPLE.T) return P > andKy(T) ? 'disthène' : 'andalousite'
  if (P > kySil(T)) return 'disthène'
  return P > andSil(T) ? 'sillimanite' : 'andalousite'
}
// solidus du granite hydraté (fusion partielle commençante), points du manuel, interpolés
export const WET_SOLIDUS = [[0.05, 800], [0.1, 750], [0.2, 700], [0.35, 670], [0.5, 660], [0.8, 650], [1.2, 645], [2.0, 640]]
export function solidusT(P) {
  const pts = WET_SOLIDUS
  if (P <= pts[0][0]) return pts[0][1]
  for (let i = 1; i < pts.length; i++) {
    if (P <= pts[i][0]) {
      const [p0, t0] = pts[i - 1]; const [p1, t1] = pts[i]
      return t0 + ((P - p0) / (p1 - p0)) * (t1 - t0)
    }
  }
  return pts[pts.length - 1][1]
}
export const KM_PER_GPA = 35 // ordre de grandeur pour la croûte (1 GPa ≈ 35 km)
export function facies(T, P) {
  if (T >= solidusT(P)) return 'fusion partielle (anatexie) : début de granitisation'
  if (P >= 1.2 && T >= 450) return 'faciès éclogite'
  if (P >= 0.6 && T < 450) return 'faciès schistes bleus'
  if (P < 0.2 && T >= 450) return 'faciès cornéennes (métamorphisme de contact)'
  if (T < 300) return 'diagenèse / très faible métamorphisme'
  if (T < 500) return 'faciès schistes verts'
  if (T < 700) return 'faciès amphibolite'
  return 'faciès granulite'
}
export function gradient(T, P) {
  const km = P * KM_PER_GPA
  const g = km > 0 ? T / km : Infinity
  const kind = g < 15 ? 'faible : haute pression, basse température (zone de subduction)'
    : g <= 35 ? 'moyen : métamorphisme régional (zone de collision)'
      : 'fort : basse pression, haute température (contact avec un magma)'
  return { km, g, kind }
}
