import { deflateRawSync } from 'node:zlib'

const CRC_TABLE = (() => {
  const t = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    t[n] = c >>> 0
  }
  return t
})()
export function crc32(b: Uint8Array): number {
  let c = 0xffffffff
  for (const x of b) c = CRC_TABLE[(c ^ x) & 255] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

export interface BuildEntry { name: string; data: Uint8Array; method?: 0 | 8; flags?: number }

/** Test-only ZIP writer (stored or deflate, optional ZIP64 directory). */
export function buildZip(entries: BuildEntry[], opts: { zip64?: boolean } = {}): Uint8Array {
  const enc = new TextEncoder()
  const chunks: Uint8Array[] = []
  const central: Uint8Array[] = []
  let offset = 0
  const push = (c: Uint8Array) => { chunks.push(c); offset += c.length }

  for (const e of entries) {
    const method = e.method ?? 8
    const name = enc.encode(e.name)
    const body = method === 8 ? new Uint8Array(deflateRawSync(e.data)) : e.data
    const crc = crc32(e.data)
    const flags = e.flags ?? 0
    const local = new DataView(new ArrayBuffer(30))
    local.setUint32(0, 0x04034b50, true); local.setUint16(4, 20, true); local.setUint16(6, flags, true)
    local.setUint16(8, method, true); local.setUint32(14, crc, true)
    local.setUint32(18, body.length, true); local.setUint32(22, e.data.length, true)
    local.setUint16(26, name.length, true)
    const localOffset = offset
    push(new Uint8Array(local.buffer)); push(name); push(body)

    const extra = opts.zip64 ? new Uint8Array(28) : new Uint8Array(0)
    if (opts.zip64) {
      const x = new DataView(extra.buffer)
      x.setUint16(0, 1, true); x.setUint16(2, 24, true)
      x.setBigUint64(4, BigInt(e.data.length), true)
      x.setBigUint64(12, BigInt(body.length), true)
      x.setBigUint64(20, BigInt(localOffset), true)
    }
    const cen = new DataView(new ArrayBuffer(46))
    cen.setUint32(0, 0x02014b50, true); cen.setUint16(4, 45, true); cen.setUint16(6, 20, true)
    cen.setUint16(8, flags, true); cen.setUint16(10, method, true); cen.setUint32(16, crc, true)
    cen.setUint32(20, opts.zip64 ? 0xffffffff : body.length, true)
    cen.setUint32(24, opts.zip64 ? 0xffffffff : e.data.length, true)
    cen.setUint16(28, name.length, true); cen.setUint16(30, extra.length, true)
    cen.setUint32(42, opts.zip64 ? 0xffffffff : localOffset, true)
    central.push(new Uint8Array(cen.buffer), name, extra)
  }

  const cdOffset = offset
  for (const c of central) push(c)
  const cdSize = offset - cdOffset

  if (opts.zip64) {
    const z = new DataView(new ArrayBuffer(56))
    z.setUint32(0, 0x06064b50, true); z.setBigUint64(4, 44n, true)
    z.setUint16(12, 45, true); z.setUint16(14, 45, true)
    z.setBigUint64(24, BigInt(entries.length), true); z.setBigUint64(32, BigInt(entries.length), true)
    z.setBigUint64(40, BigInt(cdSize), true); z.setBigUint64(48, BigInt(cdOffset), true)
    const z64Offset = offset
    push(new Uint8Array(z.buffer))
    const loc = new DataView(new ArrayBuffer(20))
    loc.setUint32(0, 0x07064b50, true); loc.setBigUint64(8, BigInt(z64Offset), true); loc.setUint32(16, 1, true)
    push(new Uint8Array(loc.buffer))
  }
  const eocd = new DataView(new ArrayBuffer(22))
  eocd.setUint32(0, 0x06054b50, true)
  eocd.setUint16(8, opts.zip64 ? 0xffff : entries.length, true)
  eocd.setUint16(10, opts.zip64 ? 0xffff : entries.length, true)
  eocd.setUint32(12, opts.zip64 ? 0xffffffff : cdSize, true)
  eocd.setUint32(16, opts.zip64 ? 0xffffffff : cdOffset, true)
  push(new Uint8Array(eocd.buffer))

  const out = new Uint8Array(offset)
  let p = 0
  for (const c of chunks) { out.set(c, p); p += c.length }
  return out
}
