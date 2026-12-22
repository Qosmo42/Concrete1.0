/**
 * Minimal ZIP reader that works on a File/Blob without loading it all into memory.
 * Supports stored + deflate entries and ZIP64. Uses the browser's native DecompressionStream.
 */
export class ZipError extends Error {}

export interface ZipEntry {
  path: string
  size: number
  compressedSize: number
  method: number
  offset: number
  encrypted: boolean
  isDir: boolean
}

const SIG_EOCD = 0x06054b50
const SIG_EOCD64 = 0x06064b50
const SIG_LOC64 = 0x07064b50
const SIG_CEN = 0x02014b50
const SIG_LOCAL = 0x04034b50
const MAX_ENTRIES = 100_000
const MAX_DIRECTORY_BYTES = 64 * 1024 * 1024

const u16 = (v: DataView, o: number) => v.getUint16(o, true)
const u32 = (v: DataView, o: number) => v.getUint32(o, true)
const u64 = (v: DataView, o: number) => Number(v.getBigUint64(o, true))

export function cleanPath(p: string): string {
  return p.replace(/\\/g, '/').replace(/^\/+/, '')
}

export async function readZipEntries(file: Blob): Promise<ZipEntry[]> {
  const bad = () => new ZipError('This ZIP file is damaged or not a real ZIP. Re-create it and try again.')
  const size = file.size
  if (size < 22) throw bad()
  const tailLen = Math.min(size, 22 + 65535)
  const tailStart = size - tailLen
  const tail = new DataView(await file.slice(tailStart).arrayBuffer())
  let eocd = -1
  for (let i = tailLen - 22; i >= 0; i--) {
    if (u32(tail, i) === SIG_EOCD) { eocd = i; break }
  }
  if (eocd < 0) throw bad()

  let total = u16(tail, eocd + 10)
  let cdSize = u32(tail, eocd + 12)
  let cdOffset = u32(tail, eocd + 16)
  if (total === 0xffff || cdSize === 0xffffffff || cdOffset === 0xffffffff) {
    const eocdAbs = tailStart + eocd
    if (eocdAbs >= 20) {
      const loc = new DataView(await file.slice(eocdAbs - 20, eocdAbs).arrayBuffer())
      if (u32(loc, 0) === SIG_LOC64) {
        const z64Off = u64(loc, 8)
        const z = new DataView(await file.slice(z64Off, z64Off + 56).arrayBuffer())
        if (z.byteLength < 56 || u32(z, 0) !== SIG_EOCD64) throw bad()
        total = u64(z, 32)
        cdSize = u64(z, 40)
        cdOffset = u64(z, 48)
      }
    }
  }
  if (total > MAX_ENTRIES || cdSize > MAX_DIRECTORY_BYTES || cdOffset + cdSize > size) throw bad()

  const cd = new DataView(await file.slice(cdOffset, cdOffset + cdSize).arrayBuffer())
  const decoder = new TextDecoder('utf-8')
  const entries: ZipEntry[] = []
  let pos = 0
  for (let n = 0; n < total; n++) {
    if (pos + 46 > cd.byteLength || u32(cd, pos) !== SIG_CEN) throw bad()
    const flags = u16(cd, pos + 8)
    const method = u16(cd, pos + 10)
    let compressedSize = u32(cd, pos + 20)
    let uncompressedSize = u32(cd, pos + 24)
    const nameLen = u16(cd, pos + 28)
    const extraLen = u16(cd, pos + 30)
    const commentLen = u16(cd, pos + 32)
    let offset = u32(cd, pos + 42)
    const nameStart = pos + 46
    if (nameStart + nameLen + extraLen + commentLen > cd.byteLength) throw bad()
    const path = cleanPath(decoder.decode(new Uint8Array(cd.buffer, cd.byteOffset + nameStart, nameLen)))

    // ZIP64 extra field replaces any 0xFFFFFFFF value, in this fixed order.
    let ex = nameStart + nameLen
    const exEnd = ex + extraLen
    while (ex + 4 <= exEnd) {
      const id = u16(cd, ex)
      const len = u16(cd, ex + 2)
      if (id === 0x0001) {
        let p = ex + 4
        if (uncompressedSize === 0xffffffff) { uncompressedSize = u64(cd, p); p += 8 }
        if (compressedSize === 0xffffffff) { compressedSize = u64(cd, p); p += 8 }
        if (offset === 0xffffffff) { offset = u64(cd, p) }
      }
      ex += 4 + len
    }
    entries.push({
      path, size: uncompressedSize, compressedSize, method, offset,
      encrypted: (flags & 1) !== 0, isDir: path.endsWith('/'),
    })
    pos = nameStart + nameLen + extraLen + commentLen
  }
  return entries
}

/** Returns the uncompressed bytes of one entry as a Blob. */
export async function readZipEntry(file: Blob, entry: ZipEntry): Promise<Blob> {
  if (entry.encrypted) throw new ZipError(`"${entry.path}" is password protected. Remove the password and try again.`)
  const hdr = new DataView(await file.slice(entry.offset, entry.offset + 30).arrayBuffer())
  if (hdr.byteLength < 30 || u32(hdr, 0) !== SIG_LOCAL)
    throw new ZipError(`"${entry.path}" is damaged inside the ZIP.`)
  const start = entry.offset + 30 + u16(hdr, 26) + u16(hdr, 28)
  const raw = file.slice(start, start + entry.compressedSize)
  if (entry.method === 0) return raw
  if (entry.method !== 8)
    throw new ZipError(`"${entry.path}" uses an unsupported ZIP compression. Re-zip it with normal (deflate) compression.`)
  if (typeof DecompressionStream === 'undefined')
    throw new ZipError('This browser cannot unzip files. Update Chrome, or unzip the file first and open the .glb inside.')
  const out = await new Response(raw.stream().pipeThrough(new DecompressionStream('deflate-raw'))).blob()
  if (out.size !== entry.size) throw new ZipError(`"${entry.path}" is damaged (size mismatch after unzipping).`)
  return out
}
