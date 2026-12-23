// Pedigree (arbre généalogique) exercises for "Génétique humaine" (2BAC SVT).
// A family is simulated under one mode of transmission, then every mode is checked by exhaustive
// search: a mode is "compatible" if some genotype for each person explains all phenotypes.
// Only families where exactly one mode is compatible are kept, so the answer is never ambiguous.
import { rng, randInt } from './genetics.js'

export const MODES = {
  AR: 'Autosomique récessif',
  AD: 'Autosomique dominant',
  XR: 'Lié au chromosome X, récessif',
  XD: 'Lié au chromosome X, dominant',
}

// genotype = number of disease alleles (autosomal 0..2; X: female 0..2, male 0..1)
const options = (mode, sex) => (mode[0] === 'X' && sex === 'M' ? [0, 1] : [0, 1, 2])
export function affected(mode, sex, g) {
  if (mode === 'AR') return g === 2
  if (mode === 'AD') return g >= 1
  if (mode === 'XR') return sex === 'M' ? g === 1 : g === 2
  return g >= 1 // XD
}
const gives = (g) => (g === 0 ? [0] : g === 2 ? [1] : [0, 1]) // alleles a parent with g can pass on
export function childPossible(mode, mother, father, sex, g) {
  if (mode[0] === 'X') {
    if (sex === 'M') return gives(mother).includes(g)
    return gives(mother).some((a) => a + father === g)
  }
  return gives(mother).some((a) => gives(father).some((b) => a + b === g))
}

// people: [{ id, sex: 'M'|'F', affected, mother?, father?, spouse? }] in generation order (parents first).
// spouse = married into the family; the exercise states they do not carry the allele.
export function compatible(mode, people) {
  const byId = Object.fromEntries(people.map((p) => [p.id, p]))
  const geno = {}
  const fits = (p, g) => {
    if (affected(mode, p.sex, g) !== p.affected) return false
    if (p.spouse && g !== 0) return false // hypothesis given in the exercise: spouses do not carry the allele
    if (p.mother == null) return true
    return childPossible(mode, geno[p.mother], geno[p.father], p.sex, g)
  }
  const solve = (i) => {
    if (i === people.length) return true
    const p = people[i]
    for (const g of options(mode, p.sex)) {
      if (!fits(p, g)) continue
      geno[p.id] = g
      if (solve(i + 1)) return true
    }
    delete geno[p.id]
    return false
  }
  void byId
  return solve(0)
}

function sample(r, mode, sex, mother, father) {
  const pick = (arr) => arr[Math.floor(r() * arr.length)]
  if (mode[0] === 'X') return sex === 'M' ? pick(gives(mother)) : pick(gives(mother)) + father
  return pick(gives(mother)) + pick(gives(father))
}
function founder(r, mode, sex, carrierRate) {
  if (mode[0] === 'X' && sex === 'M') return r() < carrierRate / 2 ? 1 : 0
  const x = r()
  return x < carrierRate ? 1 : x < carrierRate * 1.08 ? 2 : 0
}

// Family shape: I-1 x I-2 -> 4 children (gen II); two of them have a spouse and 2-3 children (gen III).
function simulate(r, mode) {
  const people = []
  const add = (p) => { people.push(p); return p }
  const carrier = mode[1] === 'R' ? 0.6 : 0.35
  const gI1 = founder(r, mode, 'M', carrier); const gI2 = founder(r, mode, 'F', carrier)
  const geno = {}
  const mk = (id, sex, g, mother, father, gen, spouse = false) => {
    geno[id] = g
    return add({ id, sex, affected: affected(mode, sex, g), mother, father, gen, spouse })
  }
  mk('I-1', 'M', gI1, null, null, 1); mk('I-2', 'F', gI2, null, null, 1)
  let n3 = 0
  const kids = []
  for (let k = 1; k <= 4; k++) {
    const sex = r() < 0.5 ? 'M' : 'F'
    kids.push(mk(`II-${k}`, sex, sample(r, mode, sex, gI2, gI1), 'I-2', 'I-1', 2))
  }
  const couples = []
  let n2 = 4
  for (const k of [kids[0], kids[2]]) {
    const ssex = k.sex === 'M' ? 'F' : 'M'
    const sid = `II-${++n2}`
    // spouses from outside the family do not carry the allele (stated as a hypothesis in the exercise)
    mk(sid, ssex, 0, null, null, 2, true)
    couples.push(k.sex === 'F' ? [k.id, sid] : [sid, k.id])
  }
  for (const [m, f] of couples) {
    const n = randInt(r, 2, 3)
    for (let k = 0; k < n; k++) {
      const sex = r() < 0.5 ? 'M' : 'F'
      mk(`III-${++n3}`, sex, sample(r, mode, sex, geno[m], geno[f]), m, f, 3)
    }
  }
  return { people, couples: [['I-2', 'I-1'], ...couples] }
}

// Clue explaining why a mode is excluded (shown after answering).
export function clue(mode, people) {
  const byId = Object.fromEntries(people.map((p) => [p.id, p]))
  for (const c of people.filter((p) => p.mother)) {
    const m = byId[c.mother]; const f = byId[c.father]
    if (mode === 'AD' && c.affected && !m.affected && !f.affected) return `${c.id} est atteint(e) alors que ses deux parents sont sains : l’allèle morbide ne peut pas être dominant.`
    if (mode === 'XD' && c.affected && !m.affected && !f.affected) return `${c.id} est atteint(e) alors que ses deux parents sont sains : l’allèle morbide ne peut pas être dominant.`
    if (mode === 'XD' && f.affected && c.sex === 'F' && !c.affected) return `Le père ${f.id} est atteint et sa fille ${c.id} est saine : impossible si l’allèle est dominant et porté par X (le père donne son X à ses filles).`
    if (mode === 'XD' && c.sex === 'M' && c.affected && !m.affected) return `Le garçon ${c.id} est atteint alors que sa mère ${m.id} est saine : il a reçu son X de sa mère, impossible si l’allèle est dominant lié à X.`
    if (mode === 'XR' && c.sex === 'F' && c.affected && !f.affected) return `La fille ${c.id} est atteinte alors que son père ${f.id} est sain : impossible si l’allèle est récessif lié à X (elle devrait recevoir X morbide de son père).`
    if (mode === 'XR' && m.affected && c.sex === 'M' && !c.affected) return `La mère ${m.id} est atteinte et son fils ${c.id} est sain : impossible si l’allèle est récessif lié à X (le fils reçoit l’X de sa mère).`
    if (mode === 'AR' && c.affected && (m.spouse || f.spouse)) return `${c.id} est atteint(e) alors qu’un de ses parents (${m.spouse ? m.id : f.id}) ne porte pas l’allèle : impossible si l’allèle est récessif et autosomique (il en faut deux).`
    if (mode === 'XR' && c.sex === 'F' && c.affected && f.spouse) return `La fille ${c.id} est atteinte alors que son père ${f.id} ne porte pas l’allèle : impossible si récessif lié à X.`
    if (mode === 'AR' && m.affected && f.affected && !c.affected) return `${m.id} et ${f.id} sont atteints (donc a//a si récessif) et ont un enfant sain ${c.id} : impossible si l’allèle est récessif.`
    if (mode === 'XR' && m.affected && f.affected && !c.affected) return `Les deux parents de ${c.id} sont atteints et l’enfant est sain : impossible si l’allèle est récessif.`
  }
  return 'Aucune répartition des génotypes ne permet d’expliquer tous les phénotypes de cet arbre avec ce mode.'
}

export function makePedigree(seed) {
  const r = rng(Math.imul(seed >>> 0, 2654435761) ^ 0x9e3779b9)
  for (let k = 0; k < 4; k++) r() // the first values of a small seed are too similar
  const order = ['AR', 'AD', 'XR', 'XD']
  const first = order[Math.floor(r() * 3)] // X-dominant is never the only possible mode in such small families
  for (let tries = 0; tries < 1600; tries++) {
    const mode = tries < 1200 ? first : order[Math.floor(r() * 3)]
    const fam = simulate(r, mode)
    const sick = fam.people.filter((p) => p.affected).length
    if (sick < 2 || sick > fam.people.length - 3) continue
    const ok = order.filter((m) => compatible(m, fam.people))
    if (ok.length === 1 && ok[0] === mode) return { ...fam, mode }
  }
  return null
}
