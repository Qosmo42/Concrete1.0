export type EnvPreset = 'studio' | 'city' | 'sunset' | 'dawn' | 'warehouse' | 'forest'
export const ENV_PRESETS: EnvPreset[] = ['studio', 'city', 'sunset', 'dawn', 'warehouse', 'forest']

export const BACKGROUNDS = [
  { id: 'graphite', label: 'Graphite', value: '#141824' },
  { id: 'black', label: 'Black', value: '#000000' },
  { id: 'grey', label: 'Grey', value: '#8a93a6' },
  { id: 'white', label: 'White', value: '#f2f4f8' },
] as const

export type ParticlePreset = 'off' | 'sparkles' | 'aura' | 'embers' | 'snow'
export const PARTICLE_PRESETS: { id: ParticlePreset; label: string; color: string }[] = [
  { id: 'off', label: 'Off', color: '#ffffff' },
  { id: 'sparkles', label: 'Sparkles', color: '#ffe9a8' },
  { id: 'aura', label: 'Aura', color: '#7c5cff' },
  { id: 'embers', label: 'Embers', color: '#ff7a2e' },
  { id: 'snow', label: 'Snow', color: '#ffffff' },
]

export type TextureSlot = 'map' | 'normalMap' | 'roughnessMap' | 'metalnessMap' | 'emissiveMap' | 'aoMap'
export const TEXTURE_SLOTS: TextureSlot[] = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap', 'aoMap']
export const SLOT_LABELS: Record<TextureSlot, string> = {
  map: 'Base colour', normalMap: 'Normal', roughnessMap: 'Roughness',
  metalnessMap: 'Metalness', emissiveMap: 'Emissive', aoMap: 'Occlusion',
}
/** Colour data textures are sRGB; everything else is linear data. */
export const SRGB_SLOTS: TextureSlot[] = ['map', 'emissiveMap']

/** User edits for one material. A missing field means "keep the model's own value". */
export interface MaterialEdit {
  color?: string
  emissive?: string
  emissiveIntensity?: number
  roughness?: number
  metalness?: number
  opacity?: number
}

export const RANGES = {
  exposure: [0.2, 2.5],
  bloomStrength: [0, 2],
  bloomRadius: [0, 1],
  bloomThreshold: [0, 1.5],
  particleCount: [50, 1500],
  particleSize: [0.02, 0.2],
  particleSpeed: [0.2, 3],
  emissiveIntensity: [0, 5],
  unit: [0, 1],
  opacity: [0.05, 1],
} as const

export function clamp(n: number, min: number, max: number): number {
  if (!Number.isFinite(n)) return min
  return Math.min(max, Math.max(min, n))
}
