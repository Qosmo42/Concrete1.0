import * as THREE from 'three'
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js'

export interface ImageToMeshOptions {
  /** Grid resolution along longest image side (24–112). */
  resolution?: number
  /** Half-thickness scale relative to normalized height (0.04–0.32). */
  depth?: number
  /** Background colour removal sensitivity when image has no transparency (0–100). */
  bgTolerance?: number
  /** Enable automatic edge-sampled background removal. */
  removeBackground?: boolean
  /** Subtle luminance bump strength (0–0.4). */
  relief?: number
}

export interface InflatedMeshData {
  width: number
  height: number
  vertices: number
  triangles: number
  maskedPixels: number
  geometry: THREE.BufferGeometry
}

export interface GeneratedMeshResult {
  blob: Blob
  filename: string
  vertices: number
  triangles: number
  maskedPixels: number
}

/**
 * Extracts a binary foreground mask from RGBA pixels.
 * Uses the alpha channel if the image already has transparency; otherwise
 * flood-fills from the four border edges using average corner colour.
 */
export function computeForegroundMask(
  width: number,
  height: number,
  rgba: Uint8ClampedArray,
  removeBackground: boolean,
  tolerance: number,
): Uint8Array {
  const total = width * height
  const mask = new Uint8Array(total)

  if (!removeBackground) {
    mask.fill(1)
    return mask
  }

  let transparentCount = 0
  for (let i = 0; i < total; i++) {
    if (rgba[i * 4 + 3] < 200) transparentCount++
  }

  // Image already contains real alpha transparency — trust alpha channel.
  if (transparentCount > total * 0.04) {
    for (let i = 0; i < total; i++) {
      mask[i] = rgba[i * 4 + 3] >= 120 ? 1 : 0
    }
    return mask
  }

  // Sample border corners to estimate background colour.
  const samples: number[] = []
  const pushPixel = (x: number, y: number) => {
    const idx = (y * width + x) * 4
    samples.push(idx)
  }
  pushPixel(0, 0)
  pushPixel(width - 1, 0)
  pushPixel(0, height - 1)
  pushPixel(width - 1, height - 1)
  if (width > 2) {
    pushPixel(Math.floor(width / 2), 0)
    pushPixel(Math.floor(width / 2), height - 1)
  }

  let bgR = 0
  let bgG = 0
  let bgB = 0
  for (const idx of samples) {
    bgR += rgba[idx]
    bgG += rgba[idx + 1]
    bgB += rgba[idx + 2]
  }
  bgR /= samples.length
  bgG /= samples.length
  bgB /= samples.length

  const distThreshold = Math.max(8, tolerance * 2.1)
  const bg = new Uint8Array(total)
  const queue = new Int32Array(total)
  let head = 0
  let tail = 0

  const isBgLike = (p: number) => {
    const i = p * 4
    if (rgba[i + 3] < 120) return true
    const dr = rgba[i] - bgR
    const dg = rgba[i + 1] - bgG
    const db = rgba[i + 2] - bgB
    return Math.hypot(dr, dg, db) <= distThreshold
  }

  const enqueue = (x: number, y: number) => {
    const p = y * width + x
    if (bg[p] || !isBgLike(p)) return
    bg[p] = 1
    queue[tail++] = p
  }

  for (let x = 0; x < width; x++) {
    enqueue(x, 0)
    enqueue(x, height - 1)
  }
  for (let y = 0; y < height; y++) {
    enqueue(0, y)
    enqueue(width - 1, y)
  }

  while (head < tail) {
    const p = queue[head++]
    const x = p % width
    const y = (p - x) / width
    if (x > 0) enqueue(x - 1, y)
    if (x < width - 1) enqueue(x + 1, y)
    if (y > 0) enqueue(x, y - 1)
    if (y < height - 1) enqueue(x, y + 1)
  }

  let fgCount = 0
  for (let i = 0; i < total; i++) {
    if (!bg[i]) {
      mask[i] = 1
      fgCount++
    }
  }
  // Safety fallback: if threshold wiped nearly everything, keep full frame.
  if (fgCount < total * 0.02) mask.fill(1)
  return mask
}

/** Fast two-pass Chamfer distance transform for smooth pillow-like 3D inflation. */
export function computeDistanceField(width: number, height: number, mask: Uint8Array): Float32Array {
  const total = width * height
  const dist = new Float32Array(total)
  const inf = width + height + 10

  for (let i = 0; i < total; i++) dist[i] = mask[i] ? inf : 0

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x
      let d = dist[i]
      if (d === 0) continue
      if (x > 0) d = Math.min(d, dist[i - 1] + 1)
      if (y > 0) d = Math.min(d, dist[i - width] + 1)
      if (x > 0 && y > 0) d = Math.min(d, dist[i - width - 1] + 1.414)
      if (x < width - 1 && y > 0) d = Math.min(d, dist[i - width + 1] + 1.414)
      dist[i] = d
    }
  }

  for (let y = height - 1; y >= 0; y--) {
    for (let x = width - 1; x >= 0; x--) {
      const i = y * width + x
      let d = dist[i]
      if (d === 0) continue
      if (x < width - 1) d = Math.min(d, dist[i + 1] + 1)
      if (y < height - 1) d = Math.min(d, dist[i + width] + 1)
      if (x < width - 1 && y < height - 1) d = Math.min(d, dist[i + width + 1] + 1.414)
      if (x > 0 && y < height - 1) d = Math.min(d, dist[i + width - 1] + 1.414)
      dist[i] = d
    }
  }

  return dist
}

/**
 * Pure geometry builder (Node-testable) turning an RGBA pixel grid into a
 * watertight, UV-mapped, smoothly inflated 3D BufferGeometry standing upright on Y=0.
 */
export function buildInflatedMeshFromMask(
  width: number,
  height: number,
  rgba: Uint8ClampedArray,
  options: ImageToMeshOptions = {},
): InflatedMeshData {
  if (width < 2 || height < 2) throw new Error('Image grid must be at least 2×2 pixels.')
  if (rgba.length !== width * height * 4) throw new Error('RGBA buffer length does not match dimensions.')

  const depth = Math.max(0.03, Math.min(0.35, options.depth ?? 0.14))
  const relief = Math.max(0, Math.min(0.4, options.relief ?? 0.18))
  const tolerance = Math.max(0, Math.min(100, options.bgTolerance ?? 26))
  const removeBackground = options.removeBackground ?? true

  const mask = computeForegroundMask(width, height, rgba, removeBackground, tolerance)
  const dist = computeDistanceField(width, height, mask)

  let maxDist = 0
  let maskedPixels = 0
  let minY = height
  let maxY = 0
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x
      if (mask[i]) {
        maskedPixels++
        if (dist[i] > maxDist) maxDist = dist[i]
        if (y < minY) minY = y
        if (y > maxY) maxY = y
      }
    }
  }
  if (maxDist <= 0) maxDist = 1
  if (minY > maxY) { minY = 0; maxY = height - 1 }

  // Normalize character height to 2.0 world units, grounded at Y = 0.
  const spanY = Math.max(1, maxY - minY + 1)
  const unit = 2.0 / spanY
  const halfW = (width - 1) * unit * 0.5
  const baseY = (height - 1 - maxY) * unit

  const gw = width + 1
  const gh = height + 1
  const cornerCount = gw * gh

  const sampleHeight = (cx: number, cy: number): number => {
    let sumD = 0
    let sumL = 0
    let count = 0
    for (let dy = -1; dy <= 0; dy++) {
      for (let dx = -1; dx <= 0; dx++) {
        const px = cx + dx
        const py = cy + dy
        if (px < 0 || py < 0 || px >= width || py >= height) continue
        const p = py * width + px
        if (!mask[p]) continue
        const nd = Math.min(1, dist[p] / maxDist)
        const lum = (rgba[p * 4] * 0.299 + rgba[p * 4 + 1] * 0.587 + rgba[p * 4 + 2] * 0.114) / 255
        sumD += Math.pow(nd, 0.55)
        sumL += lum
        count++
      }
    }
    if (count === 0) return 0
    const inflate = sumD / count
    const micro = (sumL / count - 0.5) * relief
    return Math.max(0.015, inflate * depth * 2 + micro * depth)
  }

  // Build front (0..cornerCount-1) and back (cornerCount..2*cornerCount-1) vertices.
  const positions = new Float32Array(cornerCount * 2 * 3)
  const uvs = new Float32Array(cornerCount * 2 * 2)

  for (let cy = 0; cy < gh; cy++) {
    for (let cx = 0; cx < gw; cx++) {
      const idx = cy * gw + cx
      const x = cx * unit - halfW
      const y = Math.max(0, (height - cy) * unit - baseY)
      const z = sampleHeight(cx, cy)
      const u = cx / width
      const v = cy / height

      // Front
      positions[idx * 3] = x
      positions[idx * 3 + 1] = y
      positions[idx * 3 + 2] = z
      uvs[idx * 2] = u
      uvs[idx * 2 + 1] = v

      // Back (mirrored depth)
      const b = cornerCount + idx
      positions[b * 3] = x
      positions[b * 3 + 1] = y
      positions[b * 3 + 2] = -z
      uvs[b * 2] = u
      uvs[b * 2 + 1] = v
    }
  }

  const indices: number[] = []
  const isSolid = (x: number, y: number) =>
    x >= 0 && y >= 0 && x < width && y < height && mask[y * width + x] === 1

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (!isSolid(x, y)) continue
      const a = y * gw + x
      const b = a + 1
      const c = a + gw
      const d = c + 1

      // Front (+Z)
      indices.push(a, c, b, b, c, d)
      // Back (-Z)
      const ba = cornerCount + a
      const bb = cornerCount + b
      const bc = cornerCount + c
      const bd = cornerCount + d
      indices.push(ba, bb, bc, bb, bd, bc)

      // Perimeter side walls stitching front to back for a closed 3D silhouette
      if (!isSolid(x, y - 1)) indices.push(a, b, ba, b, bb, ba) // top
      if (!isSolid(x, y + 1)) indices.push(c, bc, d, d, bc, bd) // bottom
      if (!isSolid(x - 1, y)) indices.push(a, ba, c, c, ba, bc) // left
      if (!isSolid(x + 1, y)) indices.push(b, d, bb, d, bd, bb) // right
    }
  }

  // Compact away unreferenced background vertices so the exported GLB stays
  // small and bounding boxes / Auto-Rig measure the exact character silhouette.
  const totalRawVerts = cornerCount * 2
  const remap = new Int32Array(totalRawVerts).fill(-1)
  let usedCount = 0
  for (let i = 0; i < indices.length; i++) {
    const oldIdx = indices[i]
    if (remap[oldIdx] === -1) remap[oldIdx] = usedCount++
    indices[i] = remap[oldIdx]
  }

  const compactPositions = new Float32Array(usedCount * 3)
  const compactUvs = new Float32Array(usedCount * 2)
  for (let oldIdx = 0; oldIdx < totalRawVerts; oldIdx++) {
    const newIdx = remap[oldIdx]
    if (newIdx === -1) continue
    compactPositions[newIdx * 3] = positions[oldIdx * 3]
    compactPositions[newIdx * 3 + 1] = positions[oldIdx * 3 + 1]
    compactPositions[newIdx * 3 + 2] = positions[oldIdx * 3 + 2]
    compactUvs[newIdx * 2] = uvs[oldIdx * 2]
    compactUvs[newIdx * 2 + 1] = uvs[oldIdx * 2 + 1]
  }

  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(compactPositions, 3))
  geometry.setAttribute('uv', new THREE.BufferAttribute(compactUvs, 2))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  geometry.computeBoundingBox()
  geometry.computeBoundingSphere()

  return {
    width,
    height,
    vertices: usedCount,
    triangles: indices.length / 3,
    maskedPixels,
    geometry,
  }
}

async function loadImageElement(file: File): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(file)
  try {
    return await new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image()
      img.onload = () => resolve(img)
      img.onerror = () => reject(new Error('Could not decode this image file.'))
      img.src = url
    })
  } finally {
    URL.revokeObjectURL(url)
  }
}

/**
 * Browser-only Image -> textured 3D GLB generator.
 * Works immediately on GitHub Pages and mobile devices with zero server/GPU needed.
 */
export async function generateInBrowser3D(
  file: File,
  options: ImageToMeshOptions = {},
): Promise<GeneratedMeshResult> {
  const img = await loadImageElement(file)
  const maxRes = Math.max(24, Math.min(112, Math.round(options.resolution ?? 72)))
  const scale = maxRes / Math.max(img.naturalWidth || 1, img.naturalHeight || 1)
  const gw = Math.max(8, Math.round((img.naturalWidth || maxRes) * scale))
  const gh = Math.max(8, Math.round((img.naturalHeight || maxRes) * scale))

  // Sample grid pixels for geometry & background masking.
  const gridCanvas = document.createElement('canvas')
  gridCanvas.width = gw
  gridCanvas.height = gh
  const gCtx = gridCanvas.getContext('2d')
  if (!gCtx) throw new Error('Canvas 2D context is not available.')
  gCtx.drawImage(img, 0, 0, gw, gh)
  const rgba = gCtx.getImageData(0, 0, gw, gh).data

  const built = buildInflatedMeshFromMask(gw, gh, rgba, options)

  // Keep a crisp texture (max 1024px) baked directly into the exported GLB.
  const texMax = 1024
  const texScale = Math.min(1, texMax / Math.max(img.naturalWidth || 1, img.naturalHeight || 1))
  const texCanvas = document.createElement('canvas')
  texCanvas.width = Math.max(16, Math.round((img.naturalWidth || 512) * texScale))
  texCanvas.height = Math.max(16, Math.round((img.naturalHeight || 512) * texScale))
  const tCtx = texCanvas.getContext('2d')
  if (!tCtx) throw new Error('Could not prepare texture canvas.')
  tCtx.drawImage(img, 0, 0, texCanvas.width, texCanvas.height)

  const texture = new THREE.CanvasTexture(texCanvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.flipY = false
  texture.needsUpdate = true

  const material = new THREE.MeshStandardMaterial({
    name: 'CharacterMat',
    map: texture,
    roughness: 0.72,
    metalness: 0.05,
    side: THREE.DoubleSide,
  })

  const mesh = new THREE.Mesh(built.geometry, material)
  mesh.name = file.name.replace(/\.[^.]+$/, '') || 'Character'

  const group = new THREE.Group()
  group.name = 'GeneratedCharacter'
  group.add(mesh)

  try {
    const exporter = new GLTFExporter()
    const glb = (await exporter.parseAsync(group, { binary: true, animations: [] })) as ArrayBuffer
    const base = (file.name.replace(/\.[^.]+$/, '').replace(/[^a-zA-Z0-9_-]+/g, '_') || 'character').slice(0, 48)
    return {
      blob: new Blob([glb], { type: 'model/gltf-binary' }),
      filename: `${base}-3d.glb`,
      vertices: built.vertices,
      triangles: built.triangles,
      maskedPixels: built.maskedPixels,
    }
  } finally {
    built.geometry.dispose()
    texture.dispose()
    material.dispose()
  }
}
