import { describe, it, expect } from 'vitest'
import { createParticleField, fade, hexToRgb, setTint, stepParticles } from '../lib/particles'
import type { ParticlePreset } from '../lib/constants'

function seeded(seed = 7) {
  let s = seed
  return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646 }
}
const bounds = { height: 2, radius: 0.5 }
const presets: Exclude<ParticlePreset, 'off'>[] = ['sparkles', 'aura', 'embers', 'snow']

describe('particles', () => {
  it('parses hex colours', () => {
    expect(hexToRgb('#ff0000')).toEqual([1, 0, 0])
    expect(hexToRgb('nope')).toEqual([1, 1, 1])
  })
  it('fades in and out over a life', () => {
    expect(fade(0, 2)).toBeCloseTo(0, 5)
    expect(fade(1, 2)).toBeCloseTo(1, 5)
    expect(fade(2, 2)).toBeCloseTo(0, 5)
    expect(fade(5, 1e9)).toBe(1)
  })
  for (const preset of presets) {
    it(`${preset}: stays finite, near the model, and moves`, () => {
      const f = createParticleField(preset, 200, bounds, seeded())
      const before = Float32Array.from(f.positions)
      for (let i = 0; i < 600; i++) stepParticles(f, 1 / 30)
      let moved = 0
      for (let i = 0; i < f.positions.length; i++) {
        expect(Number.isFinite(f.positions[i])).toBe(true)
        if (f.positions[i] !== before[i]) moved++
      }
      expect(moved).toBeGreaterThan(f.positions.length / 2)
      for (let i = 0; i < f.count; i++) {
        const x = f.positions[i * 3], y = f.positions[i * 3 + 1], z = f.positions[i * 3 + 2]
        expect(Math.hypot(x, z)).toBeLessThan(bounds.radius * 4 + 1)
        expect(y).toBeGreaterThanOrEqual(-0.5)
        expect(y).toBeLessThan(bounds.height * 2.5)
      }
      for (const c of f.colors) { expect(c).toBeGreaterThanOrEqual(0); expect(c).toBeLessThanOrEqual(1) }
    })
  }
  it('ignores non-positive steps and applies a tint', () => {
    const f = createParticleField('sparkles', 10, bounds, seeded())
    const snap = Float32Array.from(f.positions)
    stepParticles(f, 0); stepParticles(f, -1); stepParticles(f, NaN)
    expect([...f.positions]).toEqual([...snap])
    setTint(f, '#ff0000')
    for (let i = 0; i < f.count; i++) { expect(f.colors[i * 3 + 1]).toBe(0); expect(f.colors[i * 3 + 2]).toBe(0) }
  })
})
