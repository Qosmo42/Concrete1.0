import type { ParticlePreset } from './constants'

export interface Bounds { height: number; radius: number }

export interface ParticleField {
  preset: Exclude<ParticlePreset, 'off'>
  count: number
  height: number
  radius: number
  positions: Float32Array
  colors: Float32Array
  age: Float32Array
  life: Float32Array
  phase: Float32Array
  /** linear RGB multiplier, 0..1 each */
  tint: [number, number, number]
  time: number
  rand: () => number
}

export function hexToRgb(hex: string): [number, number, number] {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim())
  if (!m) return [1, 1, 1]
  const n = parseInt(m[1], 16)
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]
}

const TAU = Math.PI * 2

function spawn(f: ParticleField, i: number, initial: boolean) {
  const r = f.rand
  const p = f.positions
  const R = Math.max(f.radius, 0.2)
  const H = Math.max(f.height, 0.2)
  f.age[i] = initial ? r() * 3 : 0
  f.phase[i] = r() * TAU
  switch (f.preset) {
    case 'sparkles': {
      const a = r() * TAU, d = R * (0.4 + r() * 1.1)
      p[i * 3] = Math.cos(a) * d; p[i * 3 + 1] = r() * H * 1.1; p[i * 3 + 2] = Math.sin(a) * d
      f.life[i] = 1.6 + r() * 2.2
      break
    }
    case 'aura': {
      p[i * 3] = 0; p[i * 3 + 1] = r() * H; p[i * 3 + 2] = 0
      f.life[i] = 3 + r() * 3
      break
    }
    case 'embers': {
      const a = r() * TAU, d = R * r() * 1.1
      p[i * 3] = Math.cos(a) * d; p[i * 3 + 1] = initial ? r() * H : r() * 0.1; p[i * 3 + 2] = Math.sin(a) * d
      f.life[i] = 1 + r() * 1.6
      break
    }
    case 'snow': {
      const a = r() * TAU, d = R * 3 * Math.sqrt(r())
      p[i * 3] = Math.cos(a) * d; p[i * 3 + 1] = initial ? r() * H * 1.7 : H * 1.7; p[i * 3 + 2] = Math.sin(a) * d
      f.life[i] = 1e9
      break
    }
  }
}

export function createParticleField(
  preset: Exclude<ParticlePreset, 'off'>, count: number, bounds: Bounds,
  rand: () => number = Math.random,
): ParticleField {
  const n = Math.max(1, Math.floor(count))
  const f: ParticleField = {
    preset, count: n, height: bounds.height, radius: bounds.radius,
    positions: new Float32Array(n * 3), colors: new Float32Array(n * 3),
    age: new Float32Array(n), life: new Float32Array(n), phase: new Float32Array(n),
    tint: [1, 1, 1], time: 0, rand,
  }
  for (let i = 0; i < n; i++) spawn(f, i, true)
  writeColors(f)
  return f
}

/** Fade in and out over a particle's life (0..1..0). */
export function fade(age: number, life: number): number {
  if (!(life > 0) || life > 1e8) return 1
  const t = Math.min(1, Math.max(0, age / life))
  return Math.sin(t * Math.PI)
}

function writeColors(f: ParticleField) {
  for (let i = 0; i < f.count; i++) {
    const k = fade(f.age[i], f.life[i])
    f.colors[i * 3] = f.tint[0] * k
    f.colors[i * 3 + 1] = f.tint[1] * k
    f.colors[i * 3 + 2] = f.tint[2] * k
  }
}

/** Advances every particle by dt seconds. Caller multiplies dt by its speed setting. */
export function stepParticles(f: ParticleField, dt: number) {
  if (!(dt > 0)) return
  f.time += dt
  const p = f.positions
  const R = Math.max(f.radius, 0.2)
  const H = Math.max(f.height, 0.2)
  for (let i = 0; i < f.count; i++) {
    f.age[i] += dt
    if (f.age[i] >= f.life[i]) { spawn(f, i, false); continue }
    const ph = f.phase[i]
    const ix = i * 3
    switch (f.preset) {
      case 'sparkles':
        p[ix] += Math.sin(f.time * 1.3 + ph) * 0.05 * dt
        p[ix + 1] += (0.12 + 0.1 * Math.sin(ph)) * dt
        p[ix + 2] += Math.cos(f.time * 1.1 + ph) * 0.05 * dt
        break
      case 'aura': {
        const t = f.age[i]
        const ang = ph + t * (0.9 + 0.3 * Math.sin(ph * 3))
        const rad = R * (1.05 + 0.18 * Math.sin(t * 1.4 + ph))
        p[ix] = Math.cos(ang) * rad
        p[ix + 1] = (p[ix + 1] + (0.28 + 0.08 * Math.cos(ph)) * dt) % (H * 1.05)
        p[ix + 2] = Math.sin(ang) * rad
        break
      }
      case 'embers':
        p[ix] += Math.sin(f.time * 2 + ph) * 0.12 * dt
        p[ix + 1] += (0.45 + 0.25 * Math.sin(ph * 2)) * dt
        p[ix + 2] += Math.cos(f.time * 1.7 + ph) * 0.12 * dt
        break
      case 'snow':
        p[ix] += Math.sin(f.time * 0.8 + ph) * 0.15 * dt
        p[ix + 1] -= (0.35 + 0.15 * Math.cos(ph)) * dt
        p[ix + 2] += Math.cos(f.time * 0.7 + ph) * 0.15 * dt
        if (p[ix + 1] < 0) spawn(f, i, false)
        break
    }
  }
  writeColors(f)
}

export function setTint(f: ParticleField, hex: string) {
  f.tint = hexToRgb(hex)
  writeColors(f)
}
