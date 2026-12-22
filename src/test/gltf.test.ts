import { describe, it, expect } from 'vitest'
import { createResolver, rewriteGltf, listExternalUris, normalizePath, TRANSPARENT_PNG } from '../lib/gltfRewrite'

describe('path helpers', () => {
  it('normalises dots, slashes and parents', () => {
    expect(normalizePath('./a//b/../c.png')).toBe('a/c.png')
    expect(normalizePath('..\\x\\y')).toBe('x/y')
  })
})

describe('resolver', () => {
  const paths = ['model/scene.gltf', 'model/buffers/scene.bin', 'model/tex/Body Color.PNG', 'other/tex/Face.png']
  it('resolves relative, encoded and case-different names', () => {
    const r = createResolver(paths, 'model')
    expect(r('buffers/scene.bin')).toBe('model/buffers/scene.bin')
    expect(r('tex/Body%20Color.png')).toBe('model/tex/Body Color.PNG')
    expect(r('./tex/body color.png')).toBe('model/tex/Body Color.PNG')
  })
  it('falls back to a unique file name, and returns null when unknown or ambiguous', () => {
    const r = createResolver(paths, 'model')
    expect(r('textures/Face.png')).toBe('other/tex/Face.png')
    expect(r('nothing.png')).toBeNull()
    const dup = createResolver(['a/x.png', 'b/x.png'], '')
    expect(dup('x.png')).toBeNull()
  })
})

describe('rewriteGltf', () => {
  const doc = (extra: object = {}) => JSON.stringify({
    asset: { version: '2.0' },
    buffers: [{ uri: 'a.bin', byteLength: 4 }, { uri: 'data:application/octet-stream;base64,AAAA', byteLength: 3 }],
    images: [{ uri: 'tex/c.png' }, { uri: 'gone.png' }, { bufferView: 0, mimeType: 'image/png' }],
    ...extra,
  })
  it('lists only relative references', () => {
    expect(listExternalUris(doc())).toEqual(['a.bin', 'tex/c.png', 'gone.png'])
  })
  it('swaps in resolved URLs, keeps data URIs and stubs missing images', () => {
    const known: Record<string, string> = { 'a.bin': 'blob:1', 'tex/c.png': 'blob:2' }
    const out = rewriteGltf(doc(), (u) => known[u] ?? null)
    const j = JSON.parse(out.json)
    expect(j.buffers[0].uri).toBe('blob:1')
    expect(j.buffers[1].uri).toMatch(/^data:/)
    expect(j.images[0].uri).toBe('blob:2')
    expect(j.images[1].uri).toBe(TRANSPARENT_PNG)
    expect(out.missingImages).toEqual(['gone.png'])
    expect(out.missingBuffers).toEqual([])
  })
  it('reports missing buffers and rejects bad input', () => {
    expect(rewriteGltf(doc(), () => null).missingBuffers).toEqual(['a.bin'])
    expect(() => rewriteGltf('{not json', () => null)).toThrow(/JSON/)
    expect(() => rewriteGltf(JSON.stringify({ asset: { version: '1.0' } }), () => null)).toThrow(/2\.0/)
  })
})
