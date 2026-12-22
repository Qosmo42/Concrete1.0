import { TEXTURE_SLOTS, clamp, RANGES, type MaterialEdit, type TextureSlot } from './constants'

/** The subset of a three.js material this module touches (kept structural so it is easy to test). */
export interface ColorLike { getHexString(): string; set(v: string): unknown }
export interface EditableMaterial {
  name?: string
  color?: ColorLike
  emissive?: ColorLike
  emissiveIntensity?: number
  roughness?: number
  metalness?: number
  opacity: number
  transparent: boolean
  wireframe?: boolean
  needsUpdate: boolean
}

/** Snapshot of a material's own values, taken once when the model loads. */
export interface MaterialBase {
  color: string
  emissive: string
  emissiveIntensity: number
  roughness: number | null
  metalness: number | null
  opacity: number
  transparent: boolean
  slots: TextureSlot[]
}

export interface MaterialInfo extends MaterialBase { key: string; name: string }

const hex = (c?: ColorLike) => (c ? `#${c.getHexString()}` : '#ffffff')

export function snapshotMaterial(m: EditableMaterial): MaterialBase {
  const rec = m as unknown as Record<string, unknown>
  return {
    color: hex(m.color),
    emissive: m.emissive ? hex(m.emissive) : '#000000',
    emissiveIntensity: typeof m.emissiveIntensity === 'number' ? m.emissiveIntensity : 1,
    roughness: typeof m.roughness === 'number' ? m.roughness : null,
    metalness: typeof m.metalness === 'number' ? m.metalness : null,
    opacity: m.opacity,
    transparent: m.transparent,
    slots: TEXTURE_SLOTS.filter((s) => !!rec[s]),
  }
}

/** Unique, stable keys: the material name, or "name~2" when several share it. */
export function materialKeys(names: string[]): string[] {
  const seen = new Map<string, number>()
  return names.map((n, i) => {
    const base = n.trim() || `material-${i + 1}`
    const c = (seen.get(base) ?? 0) + 1
    seen.set(base, c)
    return c === 1 ? base : `${base}~${c}`
  })
}

/**
 * Writes edited values (or the original ones where there is no edit) into the material.
 * `assigned` lists slots that now hold an image: for roughness/metalness the scalar then defaults to 1,
 * which is how glTF treats a factor that sits next to a texture.
 */
export function applyMaterialEdit(
  m: EditableMaterial, base: MaterialBase, edit: MaterialEdit | undefined, assigned: TextureSlot[] = [],
) {
  const e = edit ?? {}
  if (m.color) m.color.set(e.color ?? base.color)
  if (m.emissive) m.emissive.set(e.emissive ?? base.emissive)
  if (typeof m.emissiveIntensity === 'number')
    m.emissiveIntensity = clamp(e.emissiveIntensity ?? base.emissiveIntensity, ...RANGES.emissiveIntensity)
  if (typeof m.roughness === 'number') {
    const fallback = assigned.includes('roughnessMap') && !base.slots.includes('roughnessMap') ? 1 : (base.roughness ?? 1)
    m.roughness = clamp(e.roughness ?? fallback, ...RANGES.unit)
  }
  if (typeof m.metalness === 'number') {
    const fallback = assigned.includes('metalnessMap') && !base.slots.includes('metalnessMap') ? 1 : (base.metalness ?? 0)
    m.metalness = clamp(e.metalness ?? fallback, ...RANGES.unit)
  }
  const opacity = clamp(e.opacity ?? base.opacity, ...RANGES.opacity)
  const transparent = opacity < 1 ? true : base.transparent
  if (m.opacity !== opacity) m.opacity = opacity
  if (m.transparent !== transparent) { m.transparent = transparent; m.needsUpdate = true }
}

export function applyWireframe(m: EditableMaterial, on: boolean) {
  if (m.wireframe !== undefined && m.wireframe !== on) m.wireframe = on
}

/** Drops empty edits so saved looks stay small. */
export function pruneEdits(edits: Record<string, MaterialEdit>): Record<string, MaterialEdit> {
  const out: Record<string, MaterialEdit> = {}
  for (const [k, v] of Object.entries(edits)) {
    const clean = Object.fromEntries(Object.entries(v).filter(([, x]) => x !== undefined)) as MaterialEdit
    if (Object.keys(clean).length) out[k] = clean
  }
  return out
}
