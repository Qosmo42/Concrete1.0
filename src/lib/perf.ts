import * as THREE from 'three'

export type QualityMode = 'auto' | 'smooth' | 'high'

export const HEAVY_MODEL_BYTES = 50 * 1024 * 1024 // 50 MB: start easing GPU cost
export const VERY_HEAVY_MODEL_BYTES = 100 * 1024 * 1024 // 100 MB: aggressive smoothing
export const HEAVY_TRIANGLES = 250_000
export const VERY_HEAVY_TRIANGLES = 750_000

export interface RenderProfile {
  dpr: number
  maxAnisotropy: number
  contactShadowFrames: number
  contactShadowResolution: number
  bloomSamples: number
  bloomScale: number
  antialias: boolean
  isHeavy: boolean
  isVeryHeavy: boolean
  label: string
}

export interface ProfileInput {
  bytes: number
  triangles: number
  mode: QualityMode
  fullscreen: boolean
  devicePixelRatio: number
  isSoftwareGl: boolean
}

/**
 * Decides safe GPU settings so 100 MB+ models stay responsive, especially in full screen on phones.
 * Does not change geometry or scene contents — only pixel cost, shadow re-baking, and MSAA.
 */
export function computeRenderProfile(input: ProfileInput): RenderProfile {
  const { bytes, triangles, mode, fullscreen, isSoftwareGl } = input
  const rawDpr = Number.isFinite(input.devicePixelRatio) && input.devicePixelRatio > 0 ? input.devicePixelRatio : 1

  const isVeryHeavy = bytes >= VERY_HEAVY_MODEL_BYTES || triangles >= VERY_HEAVY_TRIANGLES
  const isHeavy = isVeryHeavy || bytes >= HEAVY_MODEL_BYTES || triangles >= HEAVY_TRIANGLES
  const smooth = mode === 'smooth' || (mode === 'auto' && isHeavy)

  if (isSoftwareGl) {
    return {
      dpr: 1,
      maxAnisotropy: 1,
      contactShadowFrames: 1,
      contactShadowResolution: 256,
      bloomSamples: 0,
      bloomScale: 0.5,
      antialias: false,
      isHeavy,
      isVeryHeavy,
      label: 'Smooth (software GL)',
    }
  }

  if (mode === 'high') {
    return {
      dpr: Math.min(rawDpr, 2),
      maxAnisotropy: 8,
      contactShadowFrames: 1,
      contactShadowResolution: 512,
      bloomSamples: 4,
      bloomScale: 1,
      antialias: true,
      isHeavy,
      isVeryHeavy,
      label: 'High quality',
    }
  }

  if (smooth) {
    const cap = isVeryHeavy ? (fullscreen ? 1 : 1.15) : (fullscreen ? 1.15 : 1.25)
    return {
      dpr: Math.min(rawDpr, cap),
      maxAnisotropy: isVeryHeavy ? 2 : 4,
      contactShadowFrames: 1,
      contactShadowResolution: isVeryHeavy ? 128 : 256,
      bloomSamples: 0,
      bloomScale: 0.5,
      antialias: !isVeryHeavy,
      isHeavy,
      isVeryHeavy,
      label: isVeryHeavy ? 'Smooth (large file)' : 'Smooth',
    }
  }

  return {
    dpr: Math.min(rawDpr, fullscreen ? 1.75 : 2),
    maxAnisotropy: 8,
    contactShadowFrames: 1,
    contactShadowResolution: 512,
    bloomSamples: 4,
    bloomScale: fullscreen ? 0.75 : 1,
    antialias: true,
    isHeavy,
    isVeryHeavy,
    label: 'Balanced',
  }
}

let cachedSoftwareGl: boolean | null = null

/** Detects software WebGL renderers (SwiftShader/llvmpipe/WARP) by GPU string, never user agent. */
export function detectSoftwareGl(): boolean {
  if (cachedSoftwareGl !== null) return cachedSoftwareGl
  if (typeof document === 'undefined') {
    cachedSoftwareGl = false
    return false
  }
  try {
    const canvas = document.createElement('canvas')
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl')
    if (!gl) {
      cachedSoftwareGl = true
      return true
    }
    const ext = gl.getExtension('WEBGL_debug_renderer_info')
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER
    const gpu = String(gl.getParameter(param) ?? '')
    gl.getExtension('WEBGL_lose_context')?.loseContext()
    cachedSoftwareGl = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu)
    return cachedSoftwareGl
  } catch {
    cachedSoftwareGl = false
    return false
  }
}

const TEX_SLOTS = [
  'map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap',
  'aoMap', 'alphaMap', 'bumpMap', 'displacementMap', 'lightMap', 'envMap',
] as const

/** Safely frees GPU memory for every unique geometry, material, and texture under a Three.js object. */
export function disposeObject3D(root: THREE.Object3D): { geometries: number; materials: number; textures: number } {
  const geometries = new Set<THREE.BufferGeometry>()
  const materials = new Set<THREE.Material>()
  const textures = new Set<THREE.Texture>()

  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh
    if (mesh.geometry && typeof mesh.geometry.dispose === 'function') {
      geometries.add(mesh.geometry)
    }
    if (mesh.material) {
      const list = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
      for (const mat of list) {
        if (!mat) continue
        materials.add(mat)
        const rec = mat as unknown as Record<string, unknown>
        for (const slot of TEX_SLOTS) {
          const val = rec[slot]
          if (val && typeof (val as THREE.Texture).dispose === 'function') {
            textures.add(val as THREE.Texture)
          }
        }
      }
    }
  })

  textures.forEach((t) => t.dispose())
  materials.forEach((m) => m.dispose())
  geometries.forEach((g) => g.dispose())

  return { geometries: geometries.size, materials: materials.size, textures: textures.size }
}

/** Caps texture anisotropy on loaded models to avoid bandwidth stalls on large scenes. */
export function tuneModelTextures(root: THREE.Object3D, maxAnisotropy: number): void {
  const cap = Math.max(1, Math.floor(maxAnisotropy))
  const seen = new Set<THREE.Texture>()
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh
    if (!mesh.isMesh || !mesh.material) return
    const list = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
    for (const mat of list) {
      if (!mat) continue
      const rec = mat as unknown as Record<string, unknown>
      for (const slot of TEX_SLOTS) {
        const tex = rec[slot] as THREE.Texture | undefined
        if (tex && tex.isTexture && !seen.has(tex)) {
          seen.add(tex)
          if (tex.anisotropy > cap) tex.anisotropy = cap
          if (tex.generateMipmaps === false && cap <= 2) tex.minFilter = THREE.LinearFilter
        }
      }
    }
  })
}

/** Lets the browser paint the loading state before running heavy synchronous work. */
export function yieldToUI(): Promise<void> {
  return new Promise((resolve) => {
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(() => setTimeout(resolve, 0))
    } else {
      setTimeout(resolve, 0)
    }
  })
}
