export const MAX_BYTES = 600 * 1024 * 1024 // largest single model we try to open on a phone
export const MAX_ZIP_BYTES = 1024 * 1024 * 1024 // largest ZIP we read (it is streamed, not loaded whole)

export function formatBytes(n: number): string {
  if (!Number.isFinite(n) || n < 0) return '0 B'
  if (n < 1024) return `${n} B`
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`
  return `${(n / 1024 / 1024).toFixed(2)} MB`
}

export function formatNumber(n: number): string {
  return new Intl.NumberFormat('en-US').format(n)
}

/** Binary glTF files start with the ASCII bytes "glTF". */
export function hasGlbMagic(buf: ArrayBuffer): boolean {
  if (buf.byteLength < 12) return false
  const b = new Uint8Array(buf, 0, 4)
  return b[0] === 0x67 && b[1] === 0x6c && b[2] === 0x54 && b[3] === 0x46
}

export type FileCheck = { ok: true } | { ok: false; reason: string }

/** Validates a single .glb before it is handed to the 3D loader. */
export async function checkModelFile(file: Blob & { name: string }): Promise<FileCheck> {
  if (file.size === 0) return { ok: false, reason: 'This file is empty.' }
  if (file.size > MAX_BYTES)
    return { ok: false, reason: `This file is ${formatBytes(file.size)}. The limit is ${formatBytes(MAX_BYTES)}.` }
  if (!/\.glb$/i.test(file.name))
    return { ok: false, reason: 'Only .glb files are supported. Export your model as GLB (binary glTF).' }
  const head = await file.slice(0, 12).arrayBuffer()
  if (!hasGlbMagic(head))
    return { ok: false, reason: 'This file is not a valid GLB. Re-export it from your 3D tool.' }
  return { ok: true }
}
