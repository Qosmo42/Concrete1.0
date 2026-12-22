import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { computeStats, computeFit } from '../lib/modelStats'
import { formatBytes, hasGlbMagic, checkModelFile, MAX_BYTES } from '../lib/files'
import { useStore } from '../store'

function loadDemo() {
  const buf = readFileSync(new URL('../../public/demo.glb', import.meta.url))
  const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength)
  return new Promise<import('three/examples/jsm/loaders/GLTFLoader.js').GLTF>((res, rej) =>
    new GLTFLoader().parse(ab as ArrayBuffer, '', res, rej))
}

describe('demo.glb parsing and stats', () => {
  it('reports real geometry, material and animation data', async () => {
    const gltf = await loadDemo()
    const s = computeStats(gltf.scene, gltf.animations)
    expect(s.meshes).toBe(1)
    expect(s.vertices).toBe(24)
    expect(s.triangles).toBe(12)
    expect(s.materials).toBe(1)
    expect(s.animations.map((a) => a.name)).toEqual(['Spin', 'Bob'])
    expect(s.animations[0].duration).toBe(4)
    expect(s.size.x).toBeCloseTo(1, 5)
  })
  it('fits the model to 2 units and rests it on the ground', async () => {
    const gltf = await loadDemo()
    const fit = computeFit(gltf.scene)
    expect(fit.scale).toBeCloseTo(2, 5)
    expect(fit.height).toBeCloseTo(2, 5)
    gltf.scene.scale.setScalar(fit.scale)
    gltf.scene.position.copy(fit.offset)
    gltf.scene.updateMatrixWorld(true)
    const { Box3 } = await import('three')
    const box = new Box3().setFromObject(gltf.scene)
    expect(box.min.y).toBeCloseTo(0, 5)
    expect((box.min.x + box.max.x) / 2).toBeCloseTo(0, 5)
  })
})

describe('file validation', () => {
  const glb = new Uint8Array([0x67, 0x6c, 0x54, 0x46, 2, 0, 0, 0, 12, 0, 0, 0])
  it('formats sizes', () => {
    expect(formatBytes(512)).toBe('512 B')
    expect(formatBytes(2048)).toBe('2.0 KB')
    expect(formatBytes(5 * 1024 * 1024)).toBe('5.00 MB')
  })
  it('detects GLB magic bytes', () => {
    expect(hasGlbMagic(glb.buffer)).toBe(true)
    expect(hasGlbMagic(new Uint8Array(12).buffer)).toBe(false)
  })
  it('accepts a valid glb and rejects bad files', async () => {
    expect((await checkModelFile(new File([glb], 'a.glb'))).ok).toBe(true)
    const wrongExt = await checkModelFile(new File([glb], 'a.fbx'))
    expect(wrongExt.ok).toBe(false)
    const fake = await checkModelFile(new File([new Uint8Array(20)], 'a.glb'))
    expect(fake.ok).toBe(false)
    expect((await checkModelFile(new File([], 'a.glb'))).ok).toBe(false)
    expect(MAX_BYTES).toBeGreaterThan(1024 * 1024)
  })
})

describe('store', () => {
  it('resets model state when the source changes', () => {
    const st = useStore.getState()
    st.setClips(['Run', 'Idle'])
    expect(useStore.getState().activeClip).toBe('Run')
    st.setSource({ url: 'x.glb', name: 'x.glb', bytes: 1, revoke: false })
    expect(useStore.getState().clipNames).toEqual([])
    expect(useStore.getState().loading).toBe(true)
    st.setSource(null)
    expect(useStore.getState().source).toBeNull()
  })
})
