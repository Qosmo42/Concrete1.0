export type System = 'single' | 'delta' | 'wye'
export type Key = 'U' | 'I' | 'P' | 'Z'
const R3 = Math.sqrt(3)

/** a: P = a·U·I·cosφ (U, I = line values).  c: Z = c·U/I, with Z the impedance of ONE phase of the load. */
export const factors = (s: System) => (s === 'single' ? { a: 1, c: 1 } : s === 'delta' ? { a: R3, c: R3 } : { a: R3, c: 1 / R3 })

export interface Values { U: number; I: number; P: number; Z: number }
export type Solved = { ok: true; v: Values; computed: Key[] } | { ok: false; error: 'count' | 'bad' }

/** Solve from exactly two known quantities among U (V), I (A), P (W), Z (Ω). */
export function solve(system: System, known: Partial<Values>, cos = 1): Solved {
  const keys = (Object.keys(known) as Key[]).filter(k => known[k] !== undefined)
  if (!(cos > 0 && cos <= 1) || keys.some(k => !(known[k]! > 0) || !Number.isFinite(known[k]!))) return { ok: false, error: 'bad' }
  if (keys.length !== 2) return { ok: false, error: 'count' }
  const { a, c } = factors(system), g = a * cos
  let { U, I, P, Z } = known
  const has = (x: Key, y: Key) => keys.includes(x) && keys.includes(y)
  if (has('U', 'I')) { /* nothing to derive first */ }
  else if (has('U', 'P')) I = P! / (g * U!)
  else if (has('U', 'Z')) I = (c * U!) / Z!
  else if (has('I', 'P')) U = P! / (g * I!)
  else if (has('I', 'Z')) U = (Z! * I!) / c
  else { I = Math.sqrt((P! * c) / (g * Z!)); U = (Z! * I) / c }          // P and Z
  P = g * U! * I!; Z = (c * U!) / I!
  return { ok: true, v: { U: U!, I: I!, P, Z }, computed: (['U', 'I', 'P', 'Z'] as Key[]).filter(k => !keys.includes(k)) }
}

export function derived(system: System, v: Values, cos: number) {
  const S = (system === 'single' ? 1 : R3) * v.U * v.I
  return {
    S, Q: S * Math.sqrt(1 - cos * cos),
    Uph: system === 'wye' ? v.U / R3 : v.U,
    Iph: system === 'delta' ? v.I / R3 : v.I,
    neutralA: system === 'wye' ? 0 : undefined,   // balanced load
  }
}
