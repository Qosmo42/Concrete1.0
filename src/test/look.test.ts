import { describe, it, expect } from 'vitest'
import { DEFAULT_LOOK, parseLook, serializeLook, type Look } from '../lib/look'
import { zoomDistance } from '../lib/view'

describe('look files', () => {
  it('round-trips a look', () => {
    const look: Look = {
      ...DEFAULT_LOOK,
      bloom: { on: true, strength: 1.2, radius: 0.5, threshold: 0.7 },
      wireframe: true,
      particles: { preset: 'embers', count: 300, size: 0.08, speed: 1.5, color: '#ff7a2e' },
      materials: { Skin: { color: '#aa5533', emissiveIntensity: 2 }, Empty: {} },
    }
    const res = parseLook(serializeLook(look))
    expect(res.ok).toBe(true)
    if (!res.ok) return
    expect(res.look.bloom).toEqual(look.bloom)
    expect(res.look.particles).toEqual(look.particles)
    expect(res.look.materials).toEqual({ Skin: { color: '#aa5533', emissiveIntensity: 2 } })
    expect(res.look.wireframe).toBe(true)
  })
  it('clamps out-of-range values and drops bad ones', () => {
    const res = parseLook(JSON.stringify({
      app: 'model-studio', version: 1,
      scene: { env: 'moon', exposure: 99, background: 'red' },
      bloom: { on: 'yes', strength: -4 },
      particles: { preset: 'lasers', count: 999999 },
      materials: { A: { roughness: 5, color: 'nope', opacity: 0 }, B: 7 },
    }))
    expect(res.ok).toBe(true)
    if (!res.ok) return
    expect(res.look.scene.env).toBe('studio')
    expect(res.look.scene.exposure).toBe(2.5)
    expect(res.look.scene.background).toBe(DEFAULT_LOOK.scene.background)
    expect(res.look.bloom.on).toBe(false)
    expect(res.look.bloom.strength).toBe(0)
    expect(res.look.particles.preset).toBe('off')
    expect(res.look.particles.count).toBe(1500)
    expect(res.look.materials.A).toEqual({ roughness: 1, opacity: 0.05 })
    expect(res.look.materials.B).toBeUndefined()
  })
  it('rejects other files', () => {
    expect(parseLook('nope').ok).toBe(false)
    expect(parseLook('{"app":"other"}').ok).toBe(false)
    expect(parseLook('{"app":"model-studio","version":2}').ok).toBe(false)
  })
})

describe('zoomDistance', () => {
  it('moves closer or farther and respects limits', () => {
    expect(zoomDistance(5, 'in', 0.3, 20)).toBeLessThan(5)
    expect(zoomDistance(5, 'out', 0.3, 20)).toBeGreaterThan(5)
    expect(zoomDistance(0.31, 'in', 0.3, 20)).toBe(0.3)
    expect(zoomDistance(19.9, 'out', 0.3, 20)).toBe(20)
  })
})

describe('buildLook', () => {
  it('captures the store fields and survives a save/load round trip', async () => {
    const { buildLook } = await import('../lib/look')
    const look = buildLook({
      env: 'sunset', exposure: 1.4, shadows: false, grid: true, autoRotate: true, background: '#000000',
      bloom: true, bloomStrength: 1, bloomRadius: 0.3, bloomThreshold: 0.8, wireframe: false,
      particles: { preset: 'snow', count: 200, size: 0.05, speed: 1, color: '#ffffff' },
      materialEdits: { Skin: { roughness: 0.4 } },
    })
    const res = parseLook(serializeLook(look))
    expect(res.ok).toBe(true)
    if (res.ok) expect(res.look).toEqual(look)
  })
})
