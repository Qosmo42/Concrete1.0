// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js'
import { autoRig } from '../lib/autorig'

const model = () =>
  new THREE.Group().add(new THREE.Mesh(new THREE.BoxGeometry(1, 2, 0.3, 8, 16, 2), new THREE.MeshStandardMaterial()))

describe('autoRig', () => {
  it('skins every vertex with normalised weights', () => {
    const { root, skeleton, clips } = autoRig(model())
    expect(skeleton.bones).toHaveLength(16)
    expect(clips.map((c) => c.name)).toEqual(['Idle', 'Wave', 'Explain', 'Walk'])
    const w = (root.children[1] as THREE.SkinnedMesh).geometry.getAttribute('skinWeight')
    for (let i = 0; i < w.count; i++) {
      expect(w.getX(i) + w.getY(i) + w.getZ(i) + w.getW(i)).toBeCloseTo(1, 4)
    }
  })

  it('exports a GLB with animations', async () => {
    const { root, clips } = autoRig(model())
    const glb = (await new GLTFExporter().parseAsync(root, { binary: true, animations: clips })) as ArrayBuffer
    expect(new DataView(glb).getUint32(0, true)).toBe(0x46546c67)
  })

  it('refuses a model that already has bones', () => {
    expect(() => autoRig(autoRig(model()).root)).toThrow(/already/)
  })

  it('refuses a model with zero height', () => {
    const flat = new THREE.Group().add(new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial()))
    expect(() => autoRig(flat)).toThrow(/zero height/)
  })
})
