import { describe, expect, it } from 'vitest'
import {
  buildInflatedMeshFromMask,
  computeDistanceField,
  computeForegroundMask,
} from '../lib/imageToMesh'

function makeSolidBgWithSquare(w: number, h: number): Uint8ClampedArray {
  const rgba = new Uint8ClampedArray(w * h * 4)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4
      const inside = x >= 2 && x < w - 2 && y >= 2 && y < h - 2
      rgba[i] = inside ? 220 : 250
      rgba[i + 1] = inside ? 70 : 250
      rgba[i + 2] = inside ? 60 : 250
      rgba[i + 3] = 255
    }
  }
  return rgba
}

function makeAlphaSprite(w: number, h: number): Uint8ClampedArray {
  const rgba = new Uint8ClampedArray(w * h * 4)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4
      const inside = x >= 3 && x < w - 3 && y >= 1 && y < h - 1
      rgba[i] = 80
      rgba[i + 1] = 180
      rgba[i + 2] = 240
      rgba[i + 3] = inside ? 255 : 0
    }
  }
  return rgba
}

describe('imageToMesh (in-browser 3D silhouette inflation)', () => {
  it('removes solid border background via flood-fill and keeps interior subject', () => {
    const rgba = makeSolidBgWithSquare(10, 10)
    const mask = computeForegroundMask(10, 10, rgba, true, 25)
    expect(mask[0]).toBe(0) // corner background removed
    expect(mask[5 * 10 + 5]).toBe(1) // center character kept
  })

  it('uses alpha channel directly when transparency exists', () => {
    const rgba = makeAlphaSprite(10, 10)
    const mask = computeForegroundMask(10, 10, rgba, true, 25)
    expect(mask[0]).toBe(0)
    expect(mask[5 * 10 + 5]).toBe(1)
  })

  it('computes strictly higher distance at center of foreground than near edge', () => {
    const rgba = makeSolidBgWithSquare(12, 12)
    const mask = computeForegroundMask(12, 12, rgba, true, 25)
    const dist = computeDistanceField(12, 12, mask)
    expect(dist[0]).toBe(0)
    expect(dist[6 * 12 + 6]).toBeGreaterThan(dist[2 * 12 + 2])
  })

  it('builds a closed, grounded, upright UV-mapped 3D mesh with finite normals', () => {
    const rgba = makeSolidBgWithSquare(10, 12)
    const res = buildInflatedMeshFromMask(10, 12, rgba, { depth: 0.16, relief: 0.2 })
    expect(res.vertices).toBeGreaterThan(0)
    expect(res.triangles).toBeGreaterThan(0)
    expect(res.maskedPixels).toBeGreaterThan(0)

    const bbox = res.geometry.boundingBox!
    expect(bbox.min.y).toBeCloseTo(0, 4)
    expect(bbox.max.y).toBeCloseTo(2, 1)
    expect(bbox.max.z).toBeGreaterThan(0)
    expect(bbox.min.z).toBeLessThan(0)

    const normals = res.geometry.getAttribute('normal')
    for (let i = 0; i < normals.count; i++) {
      expect(Number.isFinite(normals.getX(i))).toBe(true)
      expect(Number.isFinite(normals.getY(i))).toBe(true)
      expect(Number.isFinite(normals.getZ(i))).toBe(true)
    }

    const pos = res.geometry.getAttribute('position')
    const uvs = res.geometry.getAttribute('uv')
    let topV = -1
    let bottomV = -1
    for (let i = 0; i < pos.count; i++) {
      if (Math.abs(pos.getY(i) - bbox.max.y) < 1e-4) topV = uvs.getY(i)
      if (Math.abs(pos.getY(i) - bbox.min.y) < 1e-4) bottomV = uvs.getY(i)
    }
    // For GLTFExporter (flipY = false), top of character must map closer to v = 0 than bottom.
    expect(topV).toBeGreaterThanOrEqual(0)
    expect(bottomV).toBeLessThanOrEqual(1)
    expect(topV).toBeLessThan(bottomV)

    res.geometry.dispose()
  })

  it('rejects invalid dimensions or mismatched buffer length', () => {
    expect(() => buildInflatedMeshFromMask(1, 1, new Uint8ClampedArray(4))).toThrow()
    expect(() => buildInflatedMeshFromMask(4, 4, new Uint8ClampedArray(8))).toThrow()
  })
})
