// Pure genetics helpers (2BAC SVT): gametes, crosses, échiquiers, statistics, genetic code.
// No UI here, so the logic can be checked on its own (see tools/check-genetics.mjs).

// --------------------------------------------------------------------------- fractions & stats
export function gcd(a, b) { return b ? gcd(b, a % b) : Math.abs(a) }

export function ratioLabel(values) {
  // [0.75, 0.25] -> "3 : 1" when exact small integers exist, else percentages
  for (const d of [2, 4, 8, 16, 32, 64]) {
    const ints = values.map((v) => v * d)
    if (ints.every((x) => Math.abs(x - Math.round(x)) < 1e-9)) {
      const r = ints.map(Math.round)
      const g = r.reduce((x, y) => gcd(x, y))
      return r.map((x) => x / g).join(' : ')
    }
  }
  return values.map((v) => `${(v * 100).toFixed(1)} %`).join(' / ')
}

/** χ² with a goodness-of-fit test against expected proportions. */
export function chiSquare(observed, proportions) {
  const n = observed.reduce((a, b) => a + b, 0)
  const expected = proportions.map((p) => p * n)
  const terms = observed.map((o, i) => ((o - expected[i]) ** 2) / expected[i])
  return { n, expected, terms, chi2: terms.reduce((a, b) => a + b, 0), ddl: observed.length - 1 }
}

// χ² critical values at α = 5 % (ddl 1..6)
export const CHI2_5 = { 1: 3.84, 2: 5.99, 3: 7.81, 4: 9.49, 5: 11.07, 6: 12.59 }

// --------------------------------------------------------------------------- crosses
// A gene: { up: 'A', low: 'a', codominant: false }. An individual for 1 or 2 genes is a pair of
// haplotypes (chromosomes), e.g. ['AB', 'ab'] (cis) or ['Ab', 'aB'] (trans). For sex-linked
// (X) genes, males carry one allele and 'Y'.

/** Gametes with frequencies. linked=false: independent assortment; linked=true: r = recombination rate. */
export function gametes(ind, { linked = false, r = 0 } = {}) {
  const [h1, h2] = ind
  const out = new Map()
  const add = (g, f) => f > 0 && out.set(g, (out.get(g) || 0) + f)
  if (h1.length === 1) { add(h1, 0.5); add(h2, 0.5) }
  else if (!linked) {
    for (const a of new Set([h1[0], h2[0]])) {
      for (const b of new Set([h1[1], h2[1]])) {
        const fa = (h1[0] === a) + (h2[0] === a)
        const fb = (h1[1] === b) + (h2[1] === b)
        add(a + b, (fa / 2) * (fb / 2))
      }
    }
  } else {
    add(h1, (1 - r) / 2); add(h2, (1 - r) / 2)
    add(h1[0] + h2[1], r / 2); add(h2[0] + h1[1], r / 2)
  }
  return [...out.entries()].map(([g, f]) => ({ g, f })).sort((x, y) => y.f - x.f || (x.g < y.g ? -1 : x.g > y.g ? 1 : 0))
}

function geneTrait(a, b, gene) {
  // a, b: alleles at one locus ('Y' = no allele, males for X-linked)
  if (b === 'Y') return a === gene.up ? gene.up : gene.low
  if (gene.codominant) return a === b ? a : `${gene.up}${gene.low}`
  return a === gene.up || b === gene.up ? gene.up : gene.low
}

/** Phenotype label "[A b]" of a zygote made of two gametes. */
export function phenotype(g1, g2, genes) {
  if (g1 === 'Y') [g1, g2] = [g2, g1]
  const parts = genes.map((gene, i) => geneTrait(g1[i] ?? g1, g2[i] ?? g2, gene))
  return `[${parts.join(' ')}]`
}

export function genotypeLabel(g1, g2, { linked, sexLinked }) {
  if (sexLinked) {
    const xs = [g1, g2].filter((g) => g !== 'Y')
    const hasY = g1 === 'Y' || g2 === 'Y'
    if (hasY) return `X${xs[0]}//Y`
    const [a, b] = xs.sort()
    return `X${a}//X${b}`
  }
  const pair = (a, b) => (a <= b ? `${a}//${b}` : `${b}//${a}`)     // dominant (uppercase) written first
  if (g1.length === 1) return pair(g1, g2)
  return linked ? pair(g1, g2) : `${pair(g1[0], g2[0])} ${pair(g1[1], g2[1])}`
}

/** Full cross: gametes of each parent, échiquier cells, phenotype proportions. */
export function cross(p1, p2, genes, opts = {}) {
  const { sexLinked = false } = opts
  const ga = sexLinked ? gametesSex(p1) : gametes(p1, opts)
  const gb = sexLinked ? gametesSex(p2) : gametes(p2, opts)
  const cells = ga.map((a) => gb.map((b) => ({
    f: a.f * b.f, genotype: genotypeLabel(a.g, b.g, opts),
    phenotype: (sexLinked ? (a.g === 'Y' || b.g === 'Y' ? '♂ ' : '♀ ') : '') + phenotype(a.g, b.g, genes),
  })))
  const phen = new Map()
  cells.flat().forEach((c) => phen.set(c.phenotype, (phen.get(c.phenotype) || 0) + c.f))
  const phenotypes = [...phen.entries()].map(([p, f]) => ({ p, f })).sort((x, y) => y.f - x.f || (x.p < y.p ? -1 : x.p > y.p ? 1 : 0))
  return { ga, gb, cells, phenotypes, ratio: ratioLabel(phenotypes.map((x) => x.f)) }
}

function gametesSex(ind) {
  return gametes(ind)   // one locus: each "chromosome" (allele or 'Y') goes to half of the gametes
}

// --------------------------------------------------------------------------- genetic code
const CODE = {
  UUU: 'Phe', UUC: 'Phe', UUA: 'Leu', UUG: 'Leu', CUU: 'Leu', CUC: 'Leu', CUA: 'Leu', CUG: 'Leu',
  AUU: 'Ile', AUC: 'Ile', AUA: 'Ile', AUG: 'Met', GUU: 'Val', GUC: 'Val', GUA: 'Val', GUG: 'Val',
  UCU: 'Ser', UCC: 'Ser', UCA: 'Ser', UCG: 'Ser', CCU: 'Pro', CCC: 'Pro', CCA: 'Pro', CCG: 'Pro',
  ACU: 'Thr', ACC: 'Thr', ACA: 'Thr', ACG: 'Thr', GCU: 'Ala', GCC: 'Ala', GCA: 'Ala', GCG: 'Ala',
  UAU: 'Tyr', UAC: 'Tyr', UAA: 'STOP', UAG: 'STOP', CAU: 'His', CAC: 'His', CAA: 'Gln', CAG: 'Gln',
  AAU: 'Asn', AAC: 'Asn', AAA: 'Lys', AAG: 'Lys', GAU: 'Asp', GAC: 'Asp', GAA: 'Glu', GAG: 'Glu',
  UGU: 'Cys', UGC: 'Cys', UGA: 'STOP', UGG: 'Trp', CGU: 'Arg', CGC: 'Arg', CGA: 'Arg', CGG: 'Arg',
  AGU: 'Ser', AGC: 'Ser', AGA: 'Arg', AGG: 'Arg', GGU: 'Gly', GGC: 'Gly', GGA: 'Gly', GGG: 'Gly',
}
export const GENETIC_CODE = CODE

const COMP = { A: 'U', T: 'A', C: 'G', G: 'C' }
export const cleanDna = (s) => (s || '').toUpperCase().replace(/[^ACGT]/g, '')

/** mRNA from a DNA strand. strand='transcrit': mRNA is complementary; 'non-transcrit': same with U. */
export function transcribe(dna, strand = 'transcrit') {
  const d = cleanDna(dna)
  return strand === 'transcrit' ? [...d].map((b) => COMP[b]).join('') : d.replace(/T/g, 'U')
}

/** Translate mRNA codon by codon; fromStart: begin at the first AUG; stops at the first STOP. */
export function translate(mrna, { fromStart = true } = {}) {
  let i = fromStart ? mrna.indexOf('AUG') : 0
  if (i < 0) return { start: -1, codons: [], protein: [] }
  const codons = []
  for (; i + 3 <= mrna.length; i += 3) {
    const c = mrna.slice(i, i + 3)
    codons.push({ codon: c, aa: CODE[c], at: i })
    if (CODE[c] === 'STOP') break
  }
  return { start: fromStart ? mrna.indexOf('AUG') : 0, codons, protein: codons.filter((c) => c.aa !== 'STOP').map((c) => c.aa) }
}

/** Compare a normal and a mutated DNA strand (same strand type) and name the mutation. */
export function compareMutation(normal, mutated, strand = 'transcrit') {
  const a = cleanDna(normal); const b = cleanDna(mutated)
  const pa = translate(transcribe(a, strand)); const pb = translate(transcribe(b, strand))
  let type
  if (a.length !== b.length) {
    type = (Math.abs(a.length - b.length) % 3 === 0)
      ? `${a.length > b.length ? 'Délétion' : 'Insertion'} de ${Math.abs(a.length - b.length)} nucléotide(s) : multiple de 3, le cadre de lecture est conservé`
      : `${a.length > b.length ? 'Délétion' : 'Insertion'} : décalage du cadre de lecture, tous les acides aminés suivants peuvent changer`
  } else {
    const diffs = [...a].map((x, i) => (x !== b[i] ? i : -1)).filter((i) => i >= 0)
    if (!diffs.length) type = 'Aucune différence'
    else {
      const same = pa.protein.join('-') === pb.protein.join('-')
      const stopEarly = pb.protein.length < pa.protein.length
      type = `Substitution (${diffs.length} nucléotide(s)) : ` + (same ? 'mutation silencieuse, la protéine est identique (code génétique redondant)'
        : stopEarly ? 'mutation non-sens, un codon STOP apparaît : protéine raccourcie'
          : 'mutation faux-sens, un acide aminé est remplacé')
    }
  }
  return { a: pa, b: pb, type }
}

// --------------------------------------------------------------------------- seeded random
export function rng(seed) {
  let s = seed >>> 0 || 1
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 2 ** 32 }
}
export const randInt = (r, lo, hi) => lo + Math.floor(r() * (hi - lo + 1))
