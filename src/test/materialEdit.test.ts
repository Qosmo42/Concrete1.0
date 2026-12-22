import { describe, it, expect } from 'vitest'
import { applyMaterialEdit, applyWireframe, materialKeys, pruneEdits, snapshotMaterial, type EditableMaterial } from '../lib/materialEdit'

function color(hex: string) {
  const c = { hex: hex.replace('#', ''), getHexString() { return this.hex }, set(v: string) { this.hex = v.replace('#', '') } }
  return c
}
function fakeMaterial(extra: Record<string, unknown> = {}): EditableMaterial {
  return {
    color: color('#336699'), emissive: color('#000000'), emissiveIntensity: 1, roughness: 0.5, metalness: 0.2,
    opacity: 1, transparent: false, wireframe: false, needsUpdate: false, ...extra,
  } as EditableMaterial
}

describe('material editing', () => {
  it('snapshots original values', () => {
    const base = snapshotMaterial(fakeMaterial({ map: {} }))
    expect(base.color).toBe('#336699')
    expect(base.roughness).toBe(0.5)
    expect(base.slots).toEqual(['map'])
  })
  it('applies edits and restores originals when the edit is removed', () => {
    const m = fakeMaterial()
    const base = snapshotMaterial(m)
    applyMaterialEdit(m, base, { color: '#ff0000', emissive: '#00ff00', emissiveIntensity: 3, roughness: 0.9, metalness: 1, opacity: 0.4 })
    expect(m.color?.getHexString()).toBe('ff0000')
    expect(m.emissive?.getHexString()).toBe('00ff00')
    expect(m.emissiveIntensity).toBe(3)
    expect(m.roughness).toBe(0.9)
    expect(m.metalness).toBe(1)
    expect(m.opacity).toBe(0.4)
    expect(m.transparent).toBe(true)
    applyMaterialEdit(m, base, undefined)
    expect(m.color?.getHexString()).toBe('336699')
    expect(m.roughness).toBe(0.5)
    expect(m.opacity).toBe(1)
    expect(m.transparent).toBe(false)
  })
  it('clamps values and tolerates materials without PBR fields', () => {
    const m = fakeMaterial()
    applyMaterialEdit(m, snapshotMaterial(m), { roughness: 7, emissiveIntensity: 99 })
    expect(m.roughness).toBe(1)
    expect(m.emissiveIntensity).toBe(5)
    const basic = { color: color('#ffffff'), opacity: 1, transparent: false, needsUpdate: false } as EditableMaterial
    expect(() => applyMaterialEdit(basic, snapshotMaterial(basic), { roughness: 0.2, emissive: '#fff' })).not.toThrow()
  })
  it('defaults roughness/metalness to 1 when a map is newly assigned', () => {
    const m = fakeMaterial({ roughness: 0.2, metalness: 0 })
    const base = snapshotMaterial(m)
    applyMaterialEdit(m, base, undefined, ['roughnessMap', 'metalnessMap'])
    expect(m.roughness).toBe(1)
    expect(m.metalness).toBe(1)
    applyMaterialEdit(m, base, { roughness: 0.3 }, ['roughnessMap'])
    expect(m.roughness).toBe(0.3)
  })
  it('toggles wireframe', () => {
    const m = fakeMaterial()
    applyWireframe(m, true)
    expect(m.wireframe).toBe(true)
    applyWireframe(m, false)
    expect(m.wireframe).toBe(false)
  })
  it('creates unique keys and prunes empty edits', () => {
    expect(materialKeys(['Skin', 'Skin', '', 'Hair', ' '])).toEqual(['Skin', 'Skin~2', 'material-3', 'Hair', 'material-5'])
    expect(pruneEdits({ A: { color: '#fff', roughness: undefined }, B: {} })).toEqual({ A: { color: '#fff' } })
  })
})
