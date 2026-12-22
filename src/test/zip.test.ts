import { describe, it, expect } from 'vitest'
import { readZipEntries, readZipEntry } from '../lib/zip'
import { buildZip } from './helpers/zipBuilder'

const enc = new TextEncoder()
const sample = enc.encode('hello zip '.repeat(500))
const small = enc.encode('abc')

describe('zip reader', () => {
  it('lists and extracts stored and deflated entries', async () => {
    const zip = new Blob([buildZip([
      { name: 'a/big.txt', data: sample, method: 8 },
      { name: 'small.txt', data: small, method: 0 },
    ]) as BlobPart])
    const entries = await readZipEntries(zip)
    expect(entries.map((e) => e.path)).toEqual(['a/big.txt', 'small.txt'])
    expect(entries[0].size).toBe(sample.length)
    expect(entries[0].compressedSize).toBeLessThan(sample.length)
    expect(await (await readZipEntry(zip, entries[0])).text()).toBe('hello zip '.repeat(500))
    expect(await (await readZipEntry(zip, entries[1])).text()).toBe('abc')
  })

  it('reads a ZIP64 directory', async () => {
    const zip = new Blob([buildZip([
      { name: 'one.bin', data: sample, method: 8 },
      { name: 'two.bin', data: small, method: 0 },
    ], { zip64: true }) as BlobPart])
    const entries = await readZipEntries(zip)
    expect(entries).toHaveLength(2)
    expect(entries[1].path).toBe('two.bin')
    expect(await (await readZipEntry(zip, entries[0])).text()).toBe('hello zip '.repeat(500))
    expect(await (await readZipEntry(zip, entries[1])).text()).toBe('abc')
  })

  it('rejects files that are not zips', async () => {
    await expect(readZipEntries(new Blob([new Uint8Array(100)]))).rejects.toThrow(/ZIP/)
    await expect(readZipEntries(new Blob(['x']))).rejects.toThrow(/ZIP/)
  })

  it('refuses password protected entries', async () => {
    const zip = new Blob([buildZip([{ name: 's.txt', data: small, method: 0, flags: 1 }]) as BlobPart])
    const [entry] = await readZipEntries(zip)
    expect(entry.encrypted).toBe(true)
    await expect(readZipEntry(zip, entry)).rejects.toThrow(/password/)
  })

  it('detects a size mismatch after unzipping', async () => {
    const zip = new Blob([buildZip([{ name: 'a.txt', data: sample, method: 8 }]) as BlobPart])
    const [entry] = await readZipEntries(zip)
    await expect(readZipEntry(zip, { ...entry, size: entry.size + 1 })).rejects.toThrow(/damaged/)
  })
})
