import {
  BACKGROUNDS, ENV_PRESETS, PARTICLE_PRESETS, RANGES, clamp,
  type EnvPreset, type MaterialEdit, type ParticlePreset,
} from './constants'
import { pruneEdits } from './materialEdit'

export interface Look {
  app: 'model-studio'
  version: 1
  scene: { env: EnvPreset; exposure: number; shadows: boolean; grid: boolean; autoRotate: boolean; background: string }
  bloom: { on: boolean; strength: number; radius: number; threshold: number }
  wireframe: boolean
  particles: { preset: ParticlePreset; count: number; size: number; speed: number; color: string }
  materials: Record<string, MaterialEdit>
}

export type LookResult = { ok: true; look: Look } | { ok: false; reason: string }

const HEX = /^#[0-9a-f]{6}$/i
type Obj = Record<string, unknown>
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v)
const num = (v: unknown, fallback: number, r: readonly [number, number]) =>
  typeof v === 'number' ? clamp(v, r[0], r[1]) : fallback
const bool = (v: unknown, fallback: boolean) => (typeof v === 'boolean' ? v : fallback)
const hex = (v: unknown, fallback: string) => (typeof v === 'string' && HEX.test(v) ? v.toLowerCase() : fallback)

export const DEFAULT_LOOK: Look = {
  app: 'model-studio', version: 1,
  scene: { env: 'studio', exposure: 1, shadows: true, grid: true, autoRotate: false, background: BACKGROUNDS[0].value },
  bloom: { on: false, strength: 0.6, radius: 0.4, threshold: 0.9 },
  wireframe: false,
  particles: { preset: 'off', count: 400, size: 0.06, speed: 1, color: '#ffe9a8' },
  materials: {},
}

/** Reads a saved look file. Unknown or out-of-range values are replaced by safe ones; garbage is rejected. */
export function parseLook(text: string): LookResult {
  let raw: unknown
  try { raw = JSON.parse(text) } catch { return { ok: false, reason: 'This file is not valid JSON.' } }
  if (!isObj(raw) || raw.app !== 'model-studio')
    return { ok: false, reason: 'This is not a Model Studio look file.' }
  if (raw.version !== 1) return { ok: false, reason: 'This look file is from a newer version of Model Studio.' }

  const d = DEFAULT_LOOK
  const s = isObj(raw.scene) ? raw.scene : {}
  const b = isObj(raw.bloom) ? raw.bloom : {}
  const p = isObj(raw.particles) ? raw.particles : {}
  const env = ENV_PRESETS.includes(s.env as EnvPreset) ? (s.env as EnvPreset) : d.scene.env
  const preset = PARTICLE_PRESETS.some((x) => x.id === p.preset) ? (p.preset as ParticlePreset) : d.particles.preset

  const materials: Record<string, MaterialEdit> = {}
  if (isObj(raw.materials)) {
    for (const [key, v] of Object.entries(raw.materials).slice(0, 200)) {
      if (!isObj(v)) continue
      const e: MaterialEdit = {}
      if (typeof v.color === 'string' && HEX.test(v.color)) e.color = v.color.toLowerCase()
      if (typeof v.emissive === 'string' && HEX.test(v.emissive)) e.emissive = v.emissive.toLowerCase()
      if (typeof v.emissiveIntensity === 'number') e.emissiveIntensity = clamp(v.emissiveIntensity, ...RANGES.emissiveIntensity)
      if (typeof v.roughness === 'number') e.roughness = clamp(v.roughness, ...RANGES.unit)
      if (typeof v.metalness === 'number') e.metalness = clamp(v.metalness, ...RANGES.unit)
      if (typeof v.opacity === 'number') e.opacity = clamp(v.opacity, ...RANGES.opacity)
      materials[key] = e
    }
  }

  return {
    ok: true,
    look: {
      app: 'model-studio', version: 1,
      scene: {
        env,
        exposure: num(s.exposure, d.scene.exposure, RANGES.exposure),
        shadows: bool(s.shadows, d.scene.shadows),
        grid: bool(s.grid, d.scene.grid),
        autoRotate: bool(s.autoRotate, d.scene.autoRotate),
        background: hex(s.background, d.scene.background),
      },
      bloom: {
        on: bool(b.on, d.bloom.on),
        strength: num(b.strength, d.bloom.strength, RANGES.bloomStrength),
        radius: num(b.radius, d.bloom.radius, RANGES.bloomRadius),
        threshold: num(b.threshold, d.bloom.threshold, RANGES.bloomThreshold),
      },
      wireframe: bool(raw.wireframe, d.wireframe),
      particles: {
        preset,
        count: Math.round(num(p.count, d.particles.count, RANGES.particleCount)),
        size: num(p.size, d.particles.size, RANGES.particleSize),
        speed: num(p.speed, d.particles.speed, RANGES.particleSpeed),
        color: hex(p.color, d.particles.color),
      },
      materials,
    },
  }
}

export function serializeLook(look: Look): string {
  return JSON.stringify({ ...look, materials: pruneEdits(look.materials) }, null, 2)
}

/** The store fields a look is made of (the whole store satisfies this). */
export interface LookSource {
  env: EnvPreset; exposure: number; shadows: boolean; grid: boolean; autoRotate: boolean; background: string
  bloom: boolean; bloomStrength: number; bloomRadius: number; bloomThreshold: number
  wireframe: boolean
  particles: Look['particles']
  materialEdits: Record<string, MaterialEdit>
}

export function buildLook(s: LookSource): Look {
  return {
    app: 'model-studio', version: 1,
    scene: { env: s.env, exposure: s.exposure, shadows: s.shadows, grid: s.grid, autoRotate: s.autoRotate, background: s.background },
    bloom: { on: s.bloom, strength: s.bloomStrength, radius: s.bloomRadius, threshold: s.bloomThreshold },
    wireframe: s.wireframe,
    particles: { ...s.particles },
    materials: s.materialEdits,
  }
}
