import { describe, it, expect } from 'vitest'
import { derived, solve, type Values } from './ohm'

const near = (a: number, b: number) => expect(a).toBeCloseTo(b, 6)
const ok = (r: ReturnType<typeof solve>) => { if (!r.ok) throw new Error(r.error); return r.v }

describe('single phase', () => {
  it('U,I -> P,R', () => { const v = ok(solve('single', { U: 230, I: 10 })); near(v.P, 2300); near(v.Z, 23) })
  it('U,P -> I (cos φ)', () => { const v = ok(solve('single', { U: 230, P: 2300 }, 0.5)); near(v.I, 20) })
  it('U,R -> I', () => { near(ok(solve('single', { U: 230, Z: 23 })).I, 10) })
  it('I,R -> U,P', () => { const v = ok(solve('single', { I: 10, Z: 23 })); near(v.U, 230); near(v.P, 2300) })
  it('P,R -> U,I', () => { const v = ok(solve('single', { P: 2300, Z: 23 })); near(v.I, 10); near(v.U, 230) })
  it('I,P -> U', () => near(ok(solve('single', { I: 10, P: 2300 })).U, 230))
})
describe('three-phase', () => {
  it('delta: 400 V, 10 A line -> P=√3·U·I, phase current I/√3, Z=√3·U/I', () => {
    const v = ok(solve('delta', { U: 400, I: 10 })); near(v.P, Math.sqrt(3) * 4000); near(v.Z, Math.sqrt(3) * 40)
    near(derived('delta', v, 1).Iph, 10 / Math.sqrt(3)); near(derived('delta', v, 1).Uph, 400)
  })
  it('wye: 400 V, 10 A line -> phase voltage 230.9 V, Z = U/(√3·I) = 23.09, neutral 0', () => {
    const v = ok(solve('wye', { U: 400, I: 10 })); near(v.Z, 400 / (Math.sqrt(3) * 10))
    const d = derived('wye', v, 1); near(d.Uph, 400 / Math.sqrt(3)); near(d.Iph, 10); expect(d.neutralA).toBe(0)
    near(v.P, 3 * d.Uph * d.Iph)  // 3 phases x U_ph x I_ph
  })
  it('wye and delta of the same resistors differ by 3x in power', () => {
    const w = ok(solve('wye', { U: 400, Z: 20 })), d = ok(solve('delta', { U: 400, Z: 20 })); near(d.P / w.P, 3)
  })
  it('round trip for every pair, every system', () => {
    for (const s of ['single', 'delta', 'wye'] as const) {
      const base = ok(solve(s, { U: 400, I: 16 }), ) as Values
      for (const pair of [['U', 'P'], ['U', 'Z'], ['I', 'P'], ['I', 'Z'], ['P', 'Z']] as const) {
        const r = ok(solve(s, { [pair[0]]: base[pair[0]], [pair[1]]: base[pair[1]] }))
        for (const k of ['U', 'I', 'P', 'Z'] as const) near(r[k], base[k])
      }
    }
  })
})
describe('validation', () => {
  it('needs exactly two values, positive numbers, cos in (0,1]', () => {
    expect(solve('single', { U: 230 })).toEqual({ ok: false, error: 'count' })
    expect(solve('single', { U: 230, I: 1, P: 5 })).toEqual({ ok: false, error: 'count' })
    expect(solve('single', { U: -1, I: 1 })).toEqual({ ok: false, error: 'bad' })
    expect(solve('single', { U: 230, I: 1 }, 1.2)).toEqual({ ok: false, error: 'bad' })
    expect(solve('single', { U: 230, I: 0 })).toEqual({ ok: false, error: 'bad' })
  })
})
