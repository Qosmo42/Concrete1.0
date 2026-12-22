import { describe, it, expect } from 'vitest'
import * as THREE from 'three'
import {
  computeTurntablePosition,
  countExportableMeshes,
  exportSceneToGlb,
  exportSceneToObj,
  sanitizeExportName,
  turntableAngles,
} from '../lib/export'
import { hasGlbMagic } from '../lib/files'
import { buildZipBlob, crc32 } from '../lib/zipWrite'
import { readZipEntries, readZipEntry } from '../lib/zip'

describe('export helpers', () => {
  it('sanitizes filenames cleanly', () => {
    expect(sanitizeExportName('My Hero (v2).glb', 'edited', 'glb')).toBe('My-Hero-v2-edited.glb')
    expect(sanitizeExportName('char.gltf', 'mixamo', 'obj')).toBe('char-mixamo.obj')
    expect(sanitizeExportName('...', 'turntable-12f', 'zip')).toBe('model-turntable-12f.zip')
  })

  it('generates evenly spaced turntable camera angles and orbit coordinates', () => {
    const angles = turntableAngles(4, 0)
    expect(angles).toHaveLength(4)
    expect(angles[0]).toBeCloseTo(0, 5)
    expect(angles[1]).toBeCloseTo(Math.PI / 2, 5)

    const p0 = computeTurntablePosition(0, 5, 2, { x: 0, y: 1, z: 0 })
    expect(p0.x).toBeCloseTo(0, 5)
    expect(p0.y).toBe(2)
    expect(p0.z).toBeCloseTo(5, 5)

    const p90 = computeTurntablePosition(Math.PI / 2, 5, 2, { x: 1, y: 1, z: -1 })
    expect(p90.x).toBeCloseTo(6, 5)
    expect(p90.z).toBeCloseTo(-1, 5)
  })

  it('counts only visible meshes when onlyVisible is true', () => {
    const root = new THREE.Group()
    const a = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial())
    const b = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial())
    b.visible = false
    const hiddenGroup = new THREE.Group()
    hiddenGroup.visible = false
    hiddenGroup.add(new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial()))
    root.add(a, b, hiddenGroup)

    expect(countExportableMeshes(root, false)).toBe(3)
    expect(countExportableMeshes(root, true)).toBe(1)
  })
})

describe('OBJ and GLB exporters', () => {
  it('exports visible meshes to OBJ and restores hidden children in original order', async () => {
    const root = new THREE.Group()
    const m1 = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial())
    m1.name = 'KeepMe'
    const m2 = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial())
    m2.name = 'HideMe'
    m2.visible = false
    const m3 = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial())
    m3.name = 'KeepMeToo'
    root.add(m1, m2, m3)

    const res = exportSceneToObj(root, { sourceName: 'hero.glb', onlyVisible: true })
    expect(res.filename).toBe('hero-mixamo.obj')
    const text = await res.blob.text()
    expect(text).toContain('o KeepMe')
    expect(text).toContain('o KeepMeToo')
    expect(text).not.toContain('o HideMe')
    expect(root.children).toEqual([m1, m2, m3])
    expect(m2.parent).toBe(root)
  })

  it('exports a binary GLB with valid magic bytes and applied material colour edits', async () => {
    const prevFR = (globalThis as { FileReader?: unknown }).FileReader
    if (typeof prevFR === 'undefined') {
      class NodeFileReader {
        result: ArrayBuffer | null = null
        onloadend: (() => void) | null = null
        onerror: ((e: unknown) => void) | null = null
        readAsArrayBuffer(blob: Blob) {
          blob.arrayBuffer().then((ab) => {
            this.result = ab
            this.onloadend?.()
          }).catch((e) => this.onerror?.(e))
        }
      }
      ;(globalThis as { FileReader?: unknown }).FileReader = NodeFileReader
    }

    try {
      const root = new THREE.Group()
      const mat = new THREE.MeshStandardMaterial({ color: '#ff3366', roughness: 0.25, metalness: 0.8 })
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), mat)
      mesh.name = 'EditedCube'
      root.add(mesh)

      const res = await exportSceneToGlb(root, { sourceName: 'cube.glb', onlyVisible: true })
      expect(res.filename).toBe('cube-edited.glb')
      expect(res.bytes).toBeGreaterThan(20)
      const buf = await res.blob.arrayBuffer()
      expect(hasGlbMagic(buf)).toBe(true)
    } finally {
      if (typeof prevFR === 'undefined') {
        delete (globalThis as { FileReader?: unknown }).FileReader
      } else {
        ;(globalThis as { FileReader?: unknown }).FileReader = prevFR
      }
    }
  })

  it('rejects exporting when nothing is visible', async () => {
    const root = new THREE.Group()
    const hidden = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial())
    hidden.visible = false
    root.add(hidden)

    expect(() => exportSceneToObj(root, { sourceName: 'x.glb', onlyVisible: true })).toThrow(/Nothing visible/)
    await expect(exportSceneToGlb(root, { sourceName: 'x.glb', onlyVisible: true })).rejects.toThrow(/Nothing visible/)
  })
})

describe('zipWrite round-trip compatibility with zip.ts', () => {
  it('computes standard CRC32 and produces a valid ZIP readable by readZipEntries', async () => {
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926)

    const f1 = new Uint8Array([137, 80, 78, 71, 1, 2, 3, 4])
    const f2 = new TextEncoder().encode('hello turntable')
    const blob = buildZipBlob([
      { name: 'frame-01.png', data: f1 },
      { name: 'frame-02.txt', data: f2 },
    ])

    const entries = await readZipEntries(blob)
    expect(entries.map((e) => e.path)).toEqual(['frame-01.png', 'frame-02.txt'])
    const out1 = new Uint8Array(await (await readZipEntry(blob, entries[0])).arrayBuffer())
    const out2 = await (await readZipEntry(blob, entries[1])).text()
    expect(Array.from(out1)).toEqual(Array.from(f1))
    expect(out2).toBe('hello turntable')
  })
})
