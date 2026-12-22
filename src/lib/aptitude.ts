// Unlimited aptitude practice: every question is computed, so the answer is always exact.
import type { Question } from './types'

export function rng(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
type R = () => number
const int = (r: R, lo: number, hi: number) => lo + Math.floor(r() * (hi - lo + 1))
const pick = <T,>(r: R, xs: T[]) => xs[Math.floor(r() * xs.length)]
const fmt = (n: number) => (Number.isInteger(n) ? n.toLocaleString('en-IN') : n.toFixed(2))

function mcq(r: R, topic: string, q: string, ans: number | string, wrong: (number | string)[], explain: string, unit = ''): Question {
  const a = typeof ans === 'number' ? fmt(ans) : ans
  const ds: string[] = []
  for (const w of wrong) {
    const s = typeof w === 'number' ? fmt(w) : w
    if (s !== a && !ds.includes(s) && !(typeof w === 'number' && w <= 0)) ds.push(s)
    if (ds.length === 3) break
  }
  let k = 1
  while (ds.length < 3) {
    const base = typeof ans === 'number' ? ans : 0
    const s = typeof ans === 'number' ? fmt(base + k * (Number.isInteger(base) ? Math.max(1, Math.round(Math.abs(base) * 0.1)) : 0.5)) : `${a}${k}`
    if (s !== a && !ds.includes(s)) ds.push(s)
    k++
  }
  const opts = [...ds, a]
  for (let i = opts.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1))
    ;[opts[i], opts[j]] = [opts[j], opts[i]]
  }
  return {
    id: `apt:${topic}:${Math.floor(r() * 1e9)}`,
    kind: 'mcq', q, options: opts, answer: opts.indexOf(a), source: 'aptitude', gen: topic,
    answerSource: 'calculated', explain: explain + (unit ? ` ${unit}` : ''),
  }
}

const GENERATORS: Record<string, (r: R) => Question> = {
  percentage(r) {
    const N = int(r, 4, 40) * 25
    const x = pick(r, [4, 8, 12, 15, 20, 25, 30, 35, 40, 45, 60, 75])
    const a = (x * N) / 100
    return mcq(r, 'percentage', `What is ${x}% of ${fmt(N)}?`, a, [a + 25, a - 25, (x * N) / 10, a * 2].map((v) => +v.toFixed(2)), `${x}/100 × ${N} = ${fmt(a)}`)
  },
  successive(r) {
    const a = pick(r, [10, 20, 25, 30, 40])
    const b = pick(r, [-10, -20, 10, 20, -25])
    const net = a + b + (a * b) / 100
    const s = (n: number) => `${n > 0 ? '+' : ''}${fmt(n)}%`
    return mcq(r, 'successive', `A price is changed by ${s(a)} and then by ${s(b)}. What is the net change?`, s(net), [s(a + b), s(net + 2), s(-net), s(a - b)],
      `Net = a + b + ab/100 = ${a} + (${b}) + (${a}×${b})/100 = ${fmt(net)}%`)
  },
  simpleInterest(r) {
    const P = int(r, 2, 40) * 500
    const R_ = int(r, 2, 12)
    const N = int(r, 2, 6)
    const si = (P * N * R_) / 100
    return mcq(r, 'si', `Find the simple interest on ₹${fmt(P)} at ${R_}% per annum for ${N} years.`, si, [si + 100, si - 100, (P * R_) / 100, si * 1.1].map(Math.round),
      `SI = PNR/100 = ${P}×${N}×${R_}/100 = ₹${fmt(si)}`)
  },
  compoundInterest(r) {
    const R_ = pick(r, [5, 10, 20])
    const P = int(r, 1, 20) * 1000
    const A = P * (1 + R_ / 100) ** 2
    const ci = Math.round(A - P)
    const si = (P * 2 * R_) / 100
    return mcq(r, 'ci', `Find the compound interest on ₹${fmt(P)} at ${R_}% per annum for 2 years (compounded yearly).`, ci, [si, ci + (P * R_) / 100, Math.round(ci * 0.9), ci + 50],
      `A = P(1 + R/100)² = ${P}×(${1 + R_ / 100})² = ${fmt(Math.round(A))}; CI = A − P = ₹${fmt(ci)}`)
  },
  ciMinusSi(r) {
    const R_ = pick(r, [5, 10, 20])
    const P = int(r, 1, 30) * 400
    const d = (P * R_ * R_) / 10000
    return mcq(r, 'cisi', `The difference between CI and SI on ₹${fmt(P)} for 2 years at ${R_}% per annum is:`, d, [d * 2, d + 10, (P * R_) / 100, d / 2],
      `CI − SI = P(R/100)² = ${P}×(${R_}/100)² = ₹${fmt(d)}`)
  },
  hcfLcm(r) {
    const h = pick(r, [2, 3, 4, 5, 6, 7, 8, 9, 12, 14, 15])
    const pairs = [[2, 3], [3, 4], [2, 5], [3, 5], [4, 5], [5, 6], [3, 7], [4, 7], [5, 8], [7, 9]]
    const [x, y] = pick(r, pairs)
    const a = h * x
    const b = h * y
    if (r() < 0.5) {
      return mcq(r, 'hcf', `Find the HCF of ${a} and ${b}.`, h, [h * 2, x * y, Math.max(1, h - 1), h * x], `${a} = ${h}×${x}, ${b} = ${h}×${y}; ${x} and ${y} have no common factor, so HCF = ${h}.`)
    }
    const l = h * x * y
    return mcq(r, 'lcm', `Find the LCM of ${a} and ${b}.`, l, [a * b, l * 2, h * x, l + h], `LCM = HCF × x × y = ${h}×${x}×${y} = ${l} (check: LCM × HCF = ${a}×${b}).`)
  },
  ratio(r) {
    const a = int(r, 1, 7)
    const b = int(r, 1, 7)
    if (a === b) return GENERATORS.ratio(r)
    const k = int(r, 10, 60)
    const N = (a + b) * k
    return mcq(r, 'ratio', `Divide ₹${fmt(N)} between A and B in the ratio ${a}:${b}. What is A's share?`, a * k, [b * k, N / 2, a * k + k, (a * N) / b].map(Math.round),
      `A's share = ${a}/(${a}+${b}) × ${N} = ₹${fmt(a * k)}`)
  },
  average(r) {
    const n = 5
    const avg = int(r, 20, 80)
    const xs = Array.from({ length: n - 1 }, () => avg + int(r, -15, 15))
    xs.push(avg * n - xs.reduce((s, v) => s + v, 0))
    return mcq(r, 'average', `Find the average of ${xs.join(', ')}.`, avg, [avg + 1, avg - 2, avg + 3, Math.round((avg * n) / (n - 1))], `Sum = ${avg * n}; average = ${avg * n}/${n} = ${avg}`)
  },
  timeWork(r) {
    const [a, b] = pick(r, [[12, 24], [10, 15], [20, 30], [6, 12], [18, 9], [12, 6], [30, 60], [24, 8], [15, 30], [40, 60], [21, 42], [36, 12]])
    const T = (a * b) / (a + b)
    return mcq(r, 'work', `A can finish a work in ${a} days and B in ${b} days. In how many days can they finish it together?`, T, [(a + b) / 2, Math.min(a, b) - 1, T + 2, Math.abs(a - b)],
      `Together = ab/(a+b) = ${a}×${b}/${a + b} = ${fmt(T)} days`, '')
  },
  speed(r) {
    const v = int(r, 2, 12) * 18
    const ms = (v * 5) / 18
    return mcq(r, 'speed', `Convert ${v} km/h into metres per second.`, ms, [(v * 18) / 5, ms + 5, v / 3.6 + 2, ms * 2].map((x) => Math.round(x)), `${v} × 5/18 = ${ms} m/s`)
  },
  apTerm(r) {
    const a = int(r, -5, 20)
    const d = pick(r, [2, 3, 4, 5, 6, 7, -3, -4])
    const n = int(r, 8, 30)
    const tn = a + (n - 1) * d
    return mcq(r, 'ap', `Find the ${n}th term of the AP ${a}, ${a + d}, ${a + 2 * d}, …`, tn, [a + n * d, tn + d, tn - d, a * n], `tₙ = a + (n−1)d = ${a} + ${n - 1}×${d} = ${tn}`)
  },
  apSum(r) {
    const a = int(r, 1, 15)
    const d = int(r, 1, 6)
    const n = pick(r, [10, 12, 15, 20, 25])
    const S = (n / 2) * (2 * a + (n - 1) * d)
    return mcq(r, 'apsum', `Find the sum of the first ${n} terms of the AP ${a}, ${a + d}, ${a + 2 * d}, …`, S, [S + n, (n / 2) * (a + a + n * d), S - d * n, n * a], `Sₙ = n/2[2a + (n−1)d] = ${n}/2 × [${2 * a} + ${(n - 1) * d}] = ${S}`)
  },
  series(r) {
    const kind = int(r, 0, 3)
    let xs: number[] = []
    let nx = 0
    let why = ''
    if (kind === 0) {
      const a = int(r, 1, 20); const d = int(r, 2, 9)
      xs = [0, 1, 2, 3, 4].map((i) => a + i * d); nx = a + 5 * d; why = `add ${d} each time`
    } else if (kind === 1) {
      const a = int(r, 1, 5); const k = pick(r, [2, 3])
      xs = [0, 1, 2, 3, 4].map((i) => a * k ** i); nx = a * k ** 5; why = `multiply by ${k}`
    } else if (kind === 2) {
      const s = int(r, 1, 6)
      xs = [0, 1, 2, 3, 4].map((i) => (s + i) ** 2); nx = (s + 5) ** 2; why = `squares of ${s}, ${s + 1}, …`
    } else {
      const a = int(r, 2, 10)
      xs = [a]; let d = 1
      for (let i = 1; i < 5; i++) { xs.push(xs[i - 1] + d); d += 1 }
      nx = xs[4] + d; why = 'differences increase by 1 (1, 2, 3, 4, …)'
    }
    return mcq(r, 'series', `Find the next number: ${xs.join(', ')}, ?`, nx, [nx + 1, nx - 2, nx + (xs[4] - xs[3]), nx * 2], `Pattern: ${why}.`)
  },
  bodmas(r) {
    const c = int(r, 2, 9); const e = pick(r, [2, 3, 4, 5]); const d = e * int(r, 2, 12)
    const a = int(r, 10, 60); const b = int(r, 2, 9)
    const val = a + b * c - d / e
    const leftToRight = ((a + b) * c - d) / e
    return mcq(r, 'bodmas', `Simplify: ${a} + ${b} × ${c} − ${d} ÷ ${e}`, val, [leftToRight, a + b * c - d, (a + b) * c - d / e].map((x) => +x.toFixed(2)),
      `Do × and ÷ first: ${b}×${c} = ${b * c}, ${d}÷${e} = ${d / e}; then ${a} + ${b * c} − ${d / e} = ${val}`)
  },
  roots(r) {
    if (r() < 0.5) {
      const n = int(r, 11, 35)
      return mcq(r, 'sqrt', `Find √${n * n}.`, n, [n + 1, n - 1, n + 2, Math.round(n * 1.5)], `${n} × ${n} = ${n * n}`)
    }
    const n = int(r, 4, 15)
    return mcq(r, 'cbrt', `Find ∛${n ** 3}.`, n, [n + 1, n - 1, n + 2, n * 2], `${n} × ${n} × ${n} = ${n ** 3}`)
  },
  indices(r) {
    const base = pick(r, [2, 3, 5])
    const m = int(r, 2, 6); const n = int(r, 1, 5); const p = int(r, 1, m + n - 1)
    const exp = m + n - p
    return mcq(r, 'indices', `Simplify: ${base}^${m} × ${base}^${n} ÷ ${base}^${p}`, `${base}^${exp}`, [`${base}^${m * n - p}`, `${base}^${m + n + p}`, `${base}^${exp + 1}`],
      `aᵐ × aⁿ ÷ aᵖ = a^(m+n−p) = ${base}^${exp}`)
  },
  profit(r) {
    const CP = int(r, 4, 60) * 25
    const pct = pick(r, [5, 10, 12, 15, 20, 25, 30, 40])
    const SP = CP * (1 + pct / 100)
    return mcq(r, 'profit', `An article bought for ₹${fmt(CP)} is sold for ₹${fmt(SP)}. Find the profit percent.`, `${pct}%`, [`${pct + 5}%`, `${Math.round(((SP - CP) / SP) * 100)}%`, `${pct - 5 > 0 ? pct - 5 : pct + 10}%`],
      `Profit% = (SP − CP)/CP × 100 = ${fmt(SP - CP)}/${CP} × 100 = ${pct}%`)
  },
  cylinder(r) {
    const rr = pick(r, [7, 14, 21]); const h = int(r, 2, 20)
    const V = (22 / 7) * rr * rr * h
    return mcq(r, 'cylinder', `Find the volume of a cylinder of radius ${rr} cm and height ${h} cm (π = 22/7).`, V, [2 * (22 / 7) * rr * h, V / 3, V + 154, (22 / 7) * rr * h].map(Math.round),
      `V = πr²h = 22/7 × ${rr}² × ${h} = ${fmt(V)} cm³`)
  },
  coding(r) {
    const words = ['CAT', 'DOG', 'SUN', 'BOOK', 'TREE', 'LAMP', 'RIVER', 'MANGO', 'PEN', 'STAR']
    const k = pick(r, [1, 2, 3, -1])
    const w1 = pick(r, words); let w2 = pick(r, words)
    while (w2 === w1) w2 = pick(r, words)
    const enc = (w: string, s: number) => w.split('').map((ch) => String.fromCharCode(((ch.charCodeAt(0) - 65 + s + 26) % 26) + 65)).join('')
    const ans = enc(w2, k)
    return mcq(r, 'coding', `If ${w1} is written as ${enc(w1, k)}, how is ${w2} written in that code?`, ans, [enc(w2, k + 1), enc(w2, -k), enc(w2, k).split('').reverse().join('')],
      `Each letter is shifted ${k > 0 ? 'forward' : 'back'} by ${Math.abs(k)}.`)
  },
}

export const APTITUDE_TOPICS: { id: string; label: string }[] = [
  { id: 'bodmas', label: 'Simplification (BODMAS)' },
  { id: 'roots', label: 'Squares, cubes & roots' },
  { id: 'indices', label: 'Laws of indices' },
  { id: 'percentage', label: 'Percentage' },
  { id: 'successive', label: 'Successive % change' },
  { id: 'profit', label: 'Profit & loss' },
  { id: 'simpleInterest', label: 'Simple interest' },
  { id: 'compoundInterest', label: 'Compound interest' },
  { id: 'ciMinusSi', label: 'CI − SI' },
  { id: 'hcfLcm', label: 'HCF & LCM' },
  { id: 'ratio', label: 'Ratio & proportion' },
  { id: 'average', label: 'Averages' },
  { id: 'timeWork', label: 'Time & work' },
  { id: 'speed', label: 'Speed & distance' },
  { id: 'apTerm', label: 'AP: n-th term' },
  { id: 'apSum', label: 'AP: sum' },
  { id: 'series', label: 'Number series' },
  { id: 'cylinder', label: 'Mensuration' },
  { id: 'coding', label: 'Alphabet coding' },
]

export function aptitudeQuestions(n: number, seed: number, topics?: string[]): Question[] {
  const r = rng(seed)
  const ids = topics && topics.length ? topics : Object.keys(GENERATORS)
  const out: Question[] = []
  for (let i = 0; i < n; i++) out.push(GENERATORS[ids[i % ids.length]](r))
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}
