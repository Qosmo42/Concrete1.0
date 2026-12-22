/**
 * Minimal zero-dependency ZIP writer (stored method 0) for bundling exported PNG turntable frames.
 * Round-trip compatible with src/lib/zip.ts.
 */
export interface ZipWriteEntry {
  name: string
  data: Uint8Array
}

let crcTable: Uint32Array | null = null

function getCrcTable(): Uint32Array {
  if (crcTable) return crcTable
  const table = new Uint32Array(256)
  for (let i = 0; i < 256; i++) {
    let c = i
    for (let j = 0; j < 8; j++) {
      c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1)
    }
    table[i] = c >>> 0
  }
  crcTable = table
  return table
}

export function crc32(data: Uint8Array): number {
  const table = getCrcTable()
  let crc = 0xffffffff
  for (let i = 0; i < data.length; i++) {
    crc = table[(crc ^ data[i]) & 0xff] ^ (crc >>> 8)
  }
  return (crc ^ 0xffffffff) >>> 0
}

function writeU16(view: DataView, offset: number, val: number) {
  view.setUint16(offset, val & 0xffff, true)
}

function writeU32(view: DataView, offset: number, val: number) {
  view.setUint32(offset, val >>> 0, true)
}

/** Creates a valid ZIP Uint8Array from an array of named byte entries. */
export function buildZipBytes(entries: ZipWriteEntry[]): Uint8Array {
  const encoder = new TextEncoder()
  const localParts: Uint8Array[] = []
  const centralParts: Uint8Array[] = []
  let offset = 0

  for (const entry of entries) {
    const cleanName = entry.name.replace(/\\/g, '/').replace(/^\/+/, '')
    const nameBytes = encoder.encode(cleanName)
    const crc = crc32(entry.data)
    const size = entry.data.byteLength

    // Local file header (30 bytes + name)
    const local = new Uint8Array(30 + nameBytes.length)
    const lv = new DataView(local.buffer)
    writeU32(lv, 0, 0x04034b50) // signature
    writeU16(lv, 4, 20) // version needed
    writeU16(lv, 6, 0x0800) // UTF-8 flag
    writeU16(lv, 8, 0) // method: store
    writeU16(lv, 10, 0) // time
    writeU16(lv, 12, 0) // date
    writeU32(lv, 14, crc)
    writeU32(lv, 18, size)
    writeU32(lv, 22, size)
    writeU16(lv, 26, nameBytes.length)
    writeU16(lv, 28, 0) // extra length
    local.set(nameBytes, 30)

    localParts.push(local, entry.data)

    // Central directory header (46 bytes + name)
    const cen = new Uint8Array(46 + nameBytes.length)
    const cv = new DataView(cen.buffer)
    writeU32(cv, 0, 0x02014b50) // signature
    writeU16(cv, 4, 20) // version made by
    writeU16(cv, 6, 20) // version needed
    writeU16(cv, 8, 0x0800) // UTF-8 flag
    writeU16(cv, 10, 0) // method: store
    writeU16(cv, 12, 0) // time
    writeU16(cv, 14, 0) // date
    writeU32(cv, 16, crc)
    writeU32(cv, 20, size)
    writeU32(cv, 24, size)
    writeU16(cv, 28, nameBytes.length)
    writeU16(cv, 30, 0) // extra
    writeU16(cv, 32, 0) // comment
    writeU16(cv, 34, 0) // disk start
    writeU16(cv, 36, 0) // internal attrs
    writeU32(cv, 38, 0) // external attrs
    writeU32(cv, 42, offset)
    cen.set(nameBytes, 46)

    centralParts.push(cen)
    offset += local.byteLength + size
  }

  const cdOffset = offset
  const cdSize = centralParts.reduce((s, p) => s + p.byteLength, 0)

  const eocd = new Uint8Array(22)
  const ev = new DataView(eocd.buffer)
  writeU32(ev, 0, 0x06054b50)
  writeU16(ev, 4, 0)
  writeU16(ev, 6, 0)
  writeU16(ev, 8, entries.length)
  writeU16(ev, 10, entries.length)
  writeU32(ev, 12, cdSize)
  writeU32(ev, 16, cdOffset)
  writeU16(ev, 20, 0)

  const totalLen = cdOffset + cdSize + eocd.byteLength
  const out = new Uint8Array(totalLen)
  let pos = 0
  for (const p of localParts) { out.set(p, pos); pos += p.byteLength }
  for (const p of centralParts) { out.set(p, pos); pos += p.byteLength }
  out.set(eocd, pos)
  return out
}

export function buildZipBlob(entries: ZipWriteEntry[]): Blob {
  const bytes = buildZipBytes(entries)
  return new Blob([bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer], {
    type: 'application/zip',
  })
}
