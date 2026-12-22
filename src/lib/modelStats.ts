import * as THREE from 'three'

export interface ModelStats {
  meshes: number
  vertices: number
  triangles: number
  materials: number
  textures: number
  bones: number
  animations: { name: string; duration: number }[]
  size: { x: number; y: number; z: number }
}

const TEXTURE_KEYS = [
  'map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap', 'aoMap', 'alphaMap', 'bumpMap', 'envMap',
] as const

export function computeStats(root: THREE.Object3D, clips: THREE.AnimationClip[]): ModelStats {
  let meshes = 0, vertices = 0, triangles = 0
  const materials = new Set<THREE.Material>()
  const textures = new Set<THREE.Texture>()
  const bones = new Set<THREE.Bone>()

  root.traverse((o) => {
    if ((o as THREE.Bone).isBone) bones.add(o as THREE.Bone)
    const m = o as THREE.Mesh
    if (!m.isMesh) return
    meshes++
    const pos = m.geometry.getAttribute('position')
    const count = pos ? pos.count : 0
    vertices += count
    triangles += m.geometry.index ? m.geometry.index.count / 3 : count / 3
    const mats = Array.isArray(m.material) ? m.material : [m.material]
    for (const mat of mats) {
      if (!mat) continue
      materials.add(mat)
      for (const key of TEXTURE_KEYS) {
        const t = (mat as unknown as Record<string, unknown>)[key]
        if (t && (t as THREE.Texture).isTexture) textures.add(t as THREE.Texture)
      }
    }
  })

  const box = new THREE.Box3().setFromObject(root)
  const s = box.isEmpty() ? new THREE.Vector3() : box.getSize(new THREE.Vector3())

  return {
    meshes, vertices, triangles: Math.round(triangles),
    materials: materials.size, textures: textures.size, bones: bones.size,
    animations: clips.map((c) => ({ name: c.name, duration: c.duration })),
    size: { x: s.x, y: s.y, z: s.z },
  }
}

/** Scale + offset so the model is ~2 units tall/wide, centred on X/Z, resting on y = 0. */
export function computeFit(root: THREE.Object3D, target = 2) {
  const box = new THREE.Box3().setFromObject(root)
  if (box.isEmpty()) return { scale: 1, offset: new THREE.Vector3(), height: 1, radius: 0.5 }
  const size = box.getSize(new THREE.Vector3())
  const max = Math.max(size.x, size.y, size.z) || 1
  const scale = target / max
  const center = box.getCenter(new THREE.Vector3())
  const offset = new THREE.Vector3(-center.x * scale, -box.min.y * scale, -center.z * scale)
  return { scale, offset, height: size.y * scale, radius: (Math.max(size.x, size.z) * scale) / 2 }
}

/** Every distinct material on the model, in scene order, with its name. */
export function collectMaterials(root: THREE.Object3D): { mat: THREE.Material; name: string }[] {
  const seen = new Set<THREE.Material>()
  const out: { mat: THREE.Material; name: string }[] = []
  root.traverse((o) => {
    const m = o as THREE.Mesh
    if (!m.isMesh) return
    for (const mat of Array.isArray(m.material) ? m.material : [m.material]) {
      if (mat && !seen.has(mat)) { seen.add(mat); out.push({ mat, name: mat.name }) }
    }
  })
  return out
}
