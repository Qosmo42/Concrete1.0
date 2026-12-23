// Auto-generated calculation exercises (new numbers each time), with step-by-step corrections.
import { CHI2_5, chiSquare, randInt, rng } from './genetics.js'

const r2 = (x) => Math.round(x * 100) / 100
const r3 = (x) => Math.round(x * 1000) / 1000

function hwCodominant(seed) {
  const r = rng(seed)
  const n = randInt(r, 20, 90) * 10
  const p = 0.3 + r() * 0.5
  const mm = Math.round(n * p * p + (r() - 0.5) * n * 0.03)
  const nn = Math.round(n * (1 - p) ** 2 + (r() - 0.5) * n * 0.03)
  const mn = n - mm - nn
  const P = (2 * mm + mn) / (2 * n); const Q = 1 - P
  return {
    title: 'Groupes sanguins MN : fréquences alléliques',
    statement: `Dans une population de ${n} personnes, on compte ${mm} personnes [M], ${mn} personnes [MN] et ${nn} personnes [N]. Les allèles M et N sont codominants.`,
    answers: [
      { key: 'p', label: 'Fréquence de l’allèle M : p =', value: r3(P), tol: 0.006 },
      { key: 'q', label: 'Fréquence de l’allèle N : q =', value: r3(Q), tol: 0.006 },
      { key: 'emn', label: 'Effectif [MN] attendu si la population est à l’équilibre de Hardy-Weinberg =', value: Math.round(2 * P * Q * n), tol: 2 },
    ],
    correction: [
      'Codominance : chaque phénotype révèle le génotype. Les [M] sont M//M, les [MN] sont M//N, les [N] sont N//N.',
      `p = f(M) = (2 × ${mm} + ${mn}) / (2 × ${n}) = ${2 * mm + mn} / ${2 * n} ≈ ${r3(P)}`,
      `q = f(N) = 1 − p ≈ ${r3(Q)} (vérification : (2 × ${nn} + ${mn}) / ${2 * n} ≈ ${r3((2 * nn + mn) / (2 * n))})`,
      `À l’équilibre : f(M//N) = 2pq = ${r3(2 * P * Q)}, donc effectif attendu = 2pq × ${n} ≈ ${Math.round(2 * P * Q * n)} (observé : ${mn}).`,
      'Des effectifs observés proches des effectifs attendus sont en faveur de l’équilibre de Hardy-Weinberg.',
    ],
  }
}

function hwRecessive(seed) {
  const r = rng(seed)
  const d = [2500, 4000, 10000, 16000, 25000, 40000][randInt(r, 0, 5)]
  const disease = ['la mucoviscidose', 'la phénylcétonurie', 'l’albinisme'][randInt(r, 0, 2)]
  const q = Math.sqrt(1 / d); const p = 1 - q
  return {
    title: 'Maladie récessive autosomale : fréquence des porteurs',
    statement: `Dans une population à l’équilibre de Hardy-Weinberg, ${disease}, due à un allèle récessif autosomal m, touche 1 personne sur ${d.toLocaleString('fr-FR')}.`,
    answers: [
      { key: 'q', label: 'Fréquence de l’allèle m : q =', value: r3(q), tol: 0.0015 },
      { key: 'p', label: 'Fréquence de l’allèle normal N : p =', value: r3(p), tol: 0.0015 },
      { key: 'h', label: 'Fréquence des porteurs sains N//m (2pq), en % =', value: r2(200 * p * q), tol: 0.06 },
    ],
    correction: [
      `Les malades sont m//m : f(m//m) = q² = 1/${d}.`,
      `q = √(1/${d}) = 1/${Math.round(Math.sqrt(d))} ≈ ${r3(q)}`,
      `p = 1 − q ≈ ${r3(p)}`,
      `Porteurs sains (hétérozygotes) : 2pq ≈ ${r3(2 * p * q)}, soit environ ${r2(200 * p * q)} % : environ 1 personne sur ${Math.round(1 / (2 * p * q))}.`,
      'Remarque : les porteurs sains sont bien plus nombreux que les malades : l’allèle se maintient « caché » chez les hétérozygotes.',
    ],
  }
}

function testCross(seed) {
  const r = rng(seed)
  const linked = r() < 0.6
  const n = randInt(r, 40, 120) * 10
  const rec = linked ? randInt(r, 8, 30) / 100 : 0.5
  const par = Math.round((n * (1 - rec)) / 2 + (r() - 0.5) * n * 0.02)
  const par2 = Math.round((n * (1 - rec)) / 2 + (r() - 0.5) * n * 0.02)
  const re1 = Math.round((n * rec) / 2 + (r() - 0.5) * n * 0.02)
  const re2 = n - par - par2 - re1
  const obs = [par, par2, re1, re2]
  const chi = chiSquare(obs, [0.25, 0.25, 0.25, 0.25])
  const pct = (100 * (re1 + re2)) / n
  return {
    title: 'Croisement test (test-cross) chez la drosophile',
    statement: `On croise des femelles F1 [b+ vg+] (double hétérozygotes) avec des mâles [b vg] (double récessifs). On obtient ${n} descendants : ${par} [b+ vg+], ${par2} [b vg], ${re1} [b+ vg] et ${re2} [b vg+].`,
    answers: [
      { key: 'chi', label: 'Valeur du χ² en comparant à la répartition 1 : 1 : 1 : 1 =', value: r2(chi.chi2), tol: Math.max(0.05, chi.chi2 * 0.01) },
      { key: 'indep', label: 'Les gènes sont-ils indépendants ? (1 = oui, 0 = non)', value: chi.chi2 < CHI2_5[3] ? 1 : 0, tol: 0 },
      ...(chi.chi2 >= CHI2_5[3] ? [{ key: 'd', label: 'Distance entre les deux gènes, en cM =', value: r2(pct), tol: 0.15 }] : []),
    ],
    correction: [
      `Hypothèse de gènes indépendants : 4 phénotypes équiprobables, effectif théorique ${n} / 4 = ${r2(n / 4)} chacun.`,
      `χ² = Σ (observé − théorique)² / théorique = ${chi.terms.map((t) => r2(t)).join(' + ')} = ${r2(chi.chi2)}`,
      `ddl = 4 classes − 1 = 3 ; valeur seuil (α = 5 %) = ${CHI2_5[3]}.`,
      chi.chi2 < CHI2_5[3]
        ? `χ² = ${r2(chi.chi2)} < 7,81 : les écarts sont dus au hasard. Répartition 1:1:1:1 : les deux gènes sont indépendants (brassage interchromosomique).`
        : `χ² = ${r2(chi.chi2)} > 7,81 : on rejette l’hypothèse. Deux phénotypes parentaux majoritaires et deux recombinés minoritaires : les gènes sont liés, les recombinés viennent du crossing-over (brassage intrachromosomique).`,
      ...(chi.chi2 >= CHI2_5[3] ? [`% de recombinés = (${re1} + ${re2}) / ${n} × 100 ≈ ${r2(pct)} %, donc distance ≈ ${r2(pct)} cM (1 % de recombinés = 1 cM).`] : []),
    ],
  }
}

export const CALC_KINDS = [
  { id: 'hw', label: 'Hardy-Weinberg (codominance)', make: hwCodominant },
  { id: 'hwr', label: 'Porteurs d’une maladie récessive', make: hwRecessive },
  { id: 'tc', label: 'Test-cross : χ² et distance génétique', make: testCross },
]

export function checkAnswer(given, expected) {
  const v = parseFloat(String(given).replace(',', '.').replace('%', ''))
  if (Number.isNaN(v)) return null
  return Math.abs(v - expected.value) <= expected.tol + 1e-9
}
