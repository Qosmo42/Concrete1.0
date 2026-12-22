import { describe, it, expect, vi } from 'vitest'
import * as THREE from 'three'
import {
  HEAVY_MODEL_BYTES, VERY_HEAVY_MODEL_BYTES, HEAVY_TRIANGLES,
  computeRenderProfile, disposeObject3D, tuneModelTextures,
} from '../lib/perf'

describe('computeRenderProfile', () => {
  it('uses balanced settings for small models on GPU', () => {
    const p = computeRenderProfile({
      bytes: 2 * 1024 * 1024,
      triangles: 10_000,
      mode: 'auto',
      fullscreen: false,
      devicePixelRatio: 3,
      isSoftwareGl: false,
    })
    expect(p.isHeavy).toBe(false)
    expect(p.isVeryHeavy).toBe(false)
    expect(p.dpr).toBe(2)
    expect(p.contactShadowFrames).toBe(1) // never re-render shadow map every frame
    expect(p.bloomSamples).toBe(4)
  })

  it('activates smooth optimizations automatically for 50MB+ and 100MB+ files', () => {
    const heavy = computeRenderProfile({
      bytes: HEAVY_MODEL_BYTES,
      triangles: 50_000,
      mode: 'auto',
      fullscreen: false,
      devicePixelRatio: 3,
      isSoftwareGl: false,
    })
    expect(heavy.isHeavy).toBe(true)
    expect(heavy.isVeryHeavy).toBe(false)
    expect(heavy.dpr).toBeLessThanOrEqual(1.25)
    expect(heavy.bloomSamples).toBe(0)
    expect(heavy.bloomScale).toBe(0.5)
    expect(heavy.contactShadowResolution).toBe(256)

    const huge = computeRenderProfile({
      bytes: VERY_HEAVY_MODEL_BYTES + 25 * 1024 * 1024,
      triangles: 900_000,
      mode: 'auto',
      fullscreen: true,
      devicePixelRatio: 3,
      isSoftwareGl: false,
    })
    expect(huge.isHeavy).toBe(true)
    expect(huge.isVeryHeavy).toBe(true)
    expect(huge.dpr).toBe(1)
    expect(huge.contactShadowResolution).toBe(128)
    expect(huge.antialias).toBe(false)
  })

  it('respects triangle threshold and manual smooth/high modes', () => {
    const triHeavy = computeRenderProfile({
      bytes: 10 * 1024 * 1024,
      triangles: HEAVY_TRIANGLES,
      mode: 'auto',
      fullscreen: false,
      devicePixelRatio: 2,
      isSoftwareGl: false,
    })
    expect(triHeavy.isHeavy).toBe(true)

    const high = computeRenderProfile({
      bytes: VERY_HEAVY_MODEL_BYTES,
      triangles: 800_000,
      mode: 'high',
      fullscreen: true,
      devicePixelRatio: 3,
      isSoftwareGl: false,
    })
    expect(high.dpr).toBe(2)
    expect(high.bloomSamples).toBe(4)

    const smooth = computeRenderProfile({
      bytes: 1000,
      triangles: 100,
      mode: 'smooth',
      fullscreen: false,
      devicePixelRatio: 2,
      isSoftwareGl: false,
    })
    expect(smooth.bloomSamples).toBe(0)
    expect(smooth.dpr).toBeLessThanOrEqual(1.25)
  })

  it('caps rendering cost on software WebGL without dropping scene features', () => {
    const sw = computeRenderProfile({
      bytes: 1024,
      triangles: 100,
      mode: 'high',
      fullscreen: true,
      devicePixelRatio: 3,
      isSoftwareGl: true,
    })
    expect(sw.dpr).toBe(1)
    expect(sw.antialias).toBe(false)
    expect(sw.bloomSamples).toBe(0)
    expect(sw.contactShadowFrames).toBe(1)
  })
})

describe('GPU cleanup and texture tuning', () => {
  it('disposes shared geometries, materials, and textures exactly once each', () => {
    const geom = new THREE.BoxGeometry(1, 1, 1)
    const tex = new THREE.Texture()
    const mat = new THREE.MeshStandardMaterial({ map: tex })
    const gSpy = vi.spyOn(geom, 'dispose')
    const mSpy = vi.spyOn(mat, 'dispose')
    const tSpy = vi.spyOn(tex, 'dispose')

    const root = new THREE.Group()
    root.add(new THREE.Mesh(geom, mat))
    root.add(new THREE.Mesh(geom, mat)) // shared refs

    const counts = disposeObject3D(root)
    expect(counts).toEqual({ geometries: 1, materials: 1, textures: 1 })
    expect(gSpy).toHaveBeenCalledTimes(1)
    expect(mSpy).toHaveBeenCalledTimes(1)
    expect(tSpy).toHaveBeenCalledTimes(1)
  })

  it('caps texture anisotropy to the profile limit', () => {
    const tex = new THREE.Texture()
    tex.anisotropy = 16
    const mat = new THREE.MeshStandardMaterial({ map: tex })
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), mat)
    tuneModelTextures(mesh, 4)
    expect(tex.anisotropy).toBe(4)
    tuneModelTextures(mesh, 2)
    expect(tex.anisotropy).toBe(2)
    disposeObject3D(mesh)
  })
})
