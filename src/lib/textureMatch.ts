import type { TextureSlot } from './constants'

export interface Classified { name: string; slots: TextureSlot[]; stem: string }

const KEYWORDS: { slots: TextureSlot[]; words: string[] }[] = [
  { slots: ['aoMap', 'roughnessMap', 'metalnessMap'], words: ['orm', 'arm'] },
  { slots: ['normalMap'], words: ['normal', 'normalgl', 'normaldx', 'nrm', 'nor', 'nrml'] },
  { slots: ['emissiveMap'], words: ['emissive', 'emission', 'emit', 'glow'] },
  { slots: ['aoMap'], words: ['ao', 'occlusion', 'ambientocclusion', 'occ'] },
  { slots: ['roughnessMap'], words: ['roughness', 'rough', 'rgh'] },
  { slots: ['metalnessMap'], words: ['metallic', 'metalness', 'metal'] },
  { slots: ['map'], words: ['basecolor', 'basecolour', 'albedo', 'diffuse', 'diff', 'color', 'colour', 'col', 'base', 'bc'] },
]
const FILLER = new Set(['tex', 'texture', 'textures', 'img', 'image', 'map', 'png', 'jpg', 'jpeg', 'webp', 'gl', 'dx', 'srgb', 'raw'])

function words(fileName: string): string[] {
  const noExt = fileName.replace(/^.*[\\/]/, '').replace(/\.[a-z0-9]+$/i, '')
  return noExt.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean)
}

export const normalizeName = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '')

/** Which material slot(s) an image file is meant for, judged from its file name. */
export function classifyTexture(fileName: string): Classified | null {
  const segs = words(fileName)
  const has = (w: string) => segs.includes(w)
  let slots: TextureSlot[] | null = null
  let used: string[] = []

  if (has('metallic') && has('roughness') || has('metal') && has('rough') || (has('metallic') && has('rough'))) {
    slots = ['roughnessMap', 'metalnessMap']
    used = ['metallic', 'metal', 'roughness', 'rough']
  } else {
    for (const k of KEYWORDS) {
      const hit = k.words.find((w) => has(w))
      if (hit) { slots = k.slots; used = k.words; break }
    }
  }
  if (!slots) return null
  const stem = segs.filter((s) => !used.includes(s) && !FILLER.has(s) && !/^\d+k$/.test(s)).join('')
  return { name: fileName, slots, stem }
}

export interface MatForMatch { key: string; name: string; has: TextureSlot[] }
export type Assignment = Record<string, Partial<Record<TextureSlot, string>>>

/**
 * Chooses which image goes into which empty material slot, using file names only.
 * With several materials an image is used only when its name matches a material name.
 * A lone, unlabelled image is treated as base colour when there is a single material.
 */
export function autoAssign(materials: MatForMatch[], imageNames: string[]): Assignment {
  const sorted = [...imageNames].sort((a, b) => a.localeCompare(b))
  const classified = sorted.map((n) => ({ n, c: classifyTexture(n) }))
  const labelled = classified.flatMap((x) => (x.c ? [x.c] : []))
  const unlabelled = classified.filter((x) => !x.c).map((x) => x.n)
  const result: Assignment = {}

  for (const m of materials) {
    const norm = normalizeName(m.name)
    let pool = labelled.filter((c) => c.stem && norm && (norm.includes(c.stem) || c.stem.includes(norm)))
    if (pool.length === 0 && materials.length === 1) pool = labelled
    if (pool.length === 0 && materials.length > 1) {
      // Generic names such as "BaseColor.png" only fit when no material-specific image exists for anyone.
      const anySpecific = labelled.some((c) => c.stem && materials.some((o) => {
        const on = normalizeName(o.name)
        return on && (on.includes(c.stem) || c.stem.includes(on))
      }))
      if (!anySpecific) pool = labelled.filter((c) => !c.stem)
    }
    const out: Partial<Record<TextureSlot, string>> = {}
    for (const c of pool) {
      for (const slot of c.slots) {
        if (!m.has.includes(slot) && !out[slot]) out[slot] = c.name
      }
    }
    if (!out.map && !m.has.includes('map') && materials.length === 1 && unlabelled.length === 1 && !labelled.some((c) => c.slots.includes('map')))
      out.map = unlabelled[0]
    if (Object.keys(out).length) result[m.key] = out
  }
  return result
}
