/** Helpers to open a .gltf (JSON + separate .bin/textures) from a ZIP or a multi-file pick. */

export const TRANSPARENT_PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='

export function normalizePath(p: string): string {
  const out: string[] = []
  for (const part of p.replace(/\\/g, '/').split('/')) {
    if (!part || part === '.') continue
    if (part === '..') { out.pop(); continue }
    out.push(part)
  }
  return out.join('/')
}

export function dirname(p: string): string {
  const i = p.lastIndexOf('/')
  return i < 0 ? '' : p.slice(0, i)
}

export function basename(p: string): string {
  const i = p.lastIndexOf('/')
  return i < 0 ? p : p.slice(i + 1)
}

function safeDecode(s: string): string {
  try { return decodeURIComponent(s) } catch { return s }
}

/**
 * Builds a function that maps a URI written inside a .gltf to one of the available file paths.
 * Tries the exact relative path first (case-insensitive), then a unique file-name match.
 */
export function createResolver(paths: string[], baseDir: string): (uri: string) => string | null {
  const exact = new Map<string, string>()
  const byName = new Map<string, string[]>()
  for (const p of paths) {
    const key = normalizePath(p).toLowerCase()
    exact.set(key, p)
    const b = basename(key)
    byName.set(b, [...(byName.get(b) ?? []), p])
  }
  return (uri: string) => {
    const decoded = safeDecode(uri.split('#')[0].split('?')[0])
    const rel = normalizePath(baseDir ? `${baseDir}/${decoded}` : decoded).toLowerCase()
    const hit = exact.get(rel) ?? exact.get(normalizePath(decoded).toLowerCase())
    if (hit) return hit
    const same = byName.get(basename(rel))
    return same && same.length === 1 ? same[0] : null
  }
}

export interface GltfRewriteResult {
  json: string
  missingBuffers: string[]
  missingImages: string[]
}

interface UriHolder { uri?: unknown }
interface GltfJson { asset?: { version?: unknown }; buffers?: UriHolder[]; images?: UriHolder[] }

const isExternal = (uri: string) => /^(data:|blob:|https?:|\/\/)/i.test(uri)

/** Relative file references inside a .gltf (buffers and images). */
export function listExternalUris(text: string): string[] {
  let doc: GltfJson
  try { doc = JSON.parse(text) as GltfJson } catch { return [] }
  const out: string[] = []
  for (const h of [...(doc?.buffers ?? []), ...(doc?.images ?? [])])
    if (typeof h.uri === 'string' && !isExternal(h.uri)) out.push(h.uri)
  return out
}

/**
 * Points every external buffer/image URI at a resolved URL. Missing images are replaced with a
 * transparent pixel so the model still opens; missing buffers cannot be recovered and are reported.
 */
export function rewriteGltf(text: string, resolve: (uri: string) => string | null): GltfRewriteResult {
  let doc: GltfJson
  try { doc = JSON.parse(text) as GltfJson } catch { throw new Error('This .gltf file is not valid JSON.') }
  if (!doc || typeof doc !== 'object' || !doc.asset || String(doc.asset.version ?? '')[0] !== '2')
    throw new Error('Only glTF 2.0 files are supported.')
  const missingBuffers: string[] = []
  const missingImages: string[] = []
  for (const b of doc.buffers ?? []) {
    if (typeof b.uri !== 'string' || isExternal(b.uri)) continue
    const url = resolve(b.uri)
    if (url) b.uri = url
    else missingBuffers.push(b.uri)
  }
  for (const im of doc.images ?? []) {
    if (typeof im.uri !== 'string' || isExternal(im.uri)) continue
    const url = resolve(im.uri)
    if (url) im.uri = url
    else { missingImages.push(im.uri); im.uri = TRANSPARENT_PNG }
  }
  return { json: JSON.stringify(doc), missingBuffers, missingImages }
}
