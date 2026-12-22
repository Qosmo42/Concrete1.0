import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolveObjectURL } from 'node:buffer'
import { prepareModel } from '../lib/bundle'
import { buildZip } from './helpers/zipBuilder'

const demo = new Uint8Array(readFileSync(new URL('../../public/demo.glb', import.meta.url)))
const enc = new TextEncoder()
const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3])
const zipFile = (name: string, entries: Parameters<typeof buildZip>[0]) => new File([buildZip(entries) as BlobPart], name)

async function blobOf(url: string): Promise<Blob> {
  const b = resolveObjectURL(url)
  if (!b) throw new Error('blob url not found')
  return b as unknown as Blob
}

describe('prepareModel', () => {
  it('opens a plain .glb', async () => {
    const m = await prepareModel([new File([demo as BlobPart], 'hero.glb')])
    expect(m.name).toBe('hero.glb')
    expect(m.bytes).toBe(demo.length)
    expect(m.assets).toEqual([])
    expect((await blobOf(m.url)).size).toBe(demo.length)
  })

  it('opens a ZIP: picks the glb, ignores junk, lists images as assets', async () => {
    const m = await prepareModel([zipFile('pack.zip', [
      { name: 'pack/hero.glb', data: demo, method: 8 },
      { name: 'pack/tex/Hero_BaseColor.png', data: png, method: 0 },
      { name: 'pack/tex/Hero_Normal.png', data: png, method: 0 },
      { name: '__MACOSX/pack/._hero.glb', data: png, method: 0 },
      { name: 'pack/readme.txt', data: enc.encode('x'), method: 0 },
    ])])
    expect(m.name).toBe('hero.glb')
    expect(m.assets.map((a) => a.name)).toEqual(['Hero_BaseColor.png', 'Hero_Normal.png'])
    expect((await blobOf(m.url)).size).toBe(demo.length)
    expect(m.notice).toContain('from pack.zip')
    expect(m.notice).toContain('2 images')
  })

  it('opens a .gltf from a ZIP and rewrites its file references', async () => {
    const gltf = JSON.stringify({
      asset: { version: '2.0' },
      buffers: [{ uri: 'bin/model.bin', byteLength: 4 }],
      images: [{ uri: 'tex/My%20Skin.png' }],
    })
    const m = await prepareModel([zipFile('g.zip', [
      { name: 'm/model.gltf', data: enc.encode(gltf), method: 8 },
      { name: 'm/bin/model.bin', data: new Uint8Array(4), method: 0 },
      { name: 'm/tex/My Skin.png', data: png, method: 0 },
    ])])
    const json = JSON.parse(await (await blobOf(m.url)).text())
    expect(json.buffers[0].uri).toMatch(/^blob:/)
    expect(json.images[0].uri).toMatch(/^blob:/)
    expect(m.extraUrls.length).toBe(2)
    expect(m.url).not.toBe(json.buffers[0].uri)
  })

  it('opens a .gltf picked together with its .bin and images (no ZIP)', async () => {
    const gltf = JSON.stringify({ asset: { version: '2.0' }, buffers: [{ uri: 'a.bin', byteLength: 4 }], images: [{ uri: 'c.png' }] })
    const m = await prepareModel([
      new File([gltf], 'a.gltf'), new File([new Uint8Array(4)], 'a.bin'), new File([png as BlobPart], 'c.png'),
    ])
    const json = JSON.parse(await (await blobOf(m.url)).text())
    expect(json.buffers[0].uri).toMatch(/^blob:/)
    expect(m.assets.map((a) => a.name)).toEqual(['c.png'])
  })

  it('explains the common failures', async () => {
    await expect(prepareModel([])).rejects.toThrow(/No file/)
    await expect(prepareModel([zipFile('a.zip', [{ name: 'x/model.fbx', data: png }])])).rejects.toThrow(/model\.fbx.*GLB/)
    await expect(prepareModel([zipFile('a.zip', [{ name: 'notes.txt', data: png }])])).rejects.toThrow(/No \.glb/)
    await expect(prepareModel([new File([new Uint8Array(40)], 'bad.zip')])).rejects.toThrow(/ZIP/)
    await expect(prepareModel([new File([new Uint8Array(40)], 'bad.glb')])).rejects.toThrow(/not a valid GLB/)
    await expect(prepareModel([zipFile('a.zip', []), zipFile('b.zip', [])])).rejects.toThrow(/one ZIP/)
    const gltf = JSON.stringify({ asset: { version: '2.0' }, buffers: [{ uri: 'lost.bin', byteLength: 4 }] })
    await expect(prepareModel([zipFile('a.zip', [{ name: 'a.gltf', data: enc.encode(gltf) }])])).rejects.toThrow(/lost\.bin/)
  })

  it('warns when a texture is missing but still opens', async () => {
    const gltf = JSON.stringify({ asset: { version: '2.0' }, buffers: [{ uri: 'a.bin', byteLength: 4 }], images: [{ uri: 'nope.png' }] })
    const m = await prepareModel([zipFile('a.zip', [
      { name: 'a.gltf', data: enc.encode(gltf) }, { name: 'a.bin', data: new Uint8Array(4), method: 0 },
    ])])
    expect(m.notice).toContain('missing')
  })
})
